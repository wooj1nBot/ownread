import type {
  BudgetCheckResult,
  ContentToSwPortMessage,
  ContextPair,
  DisplayMode,
  ExtensionSettings,
  PageTranslationState,
  ProviderId,
  StylePresetId,
  SwToContentPortMessage,
  TabStatusSnapshot,
  TargetLanguage,
  TranslationItem,
} from '../types';
import {
  extractPageSummaryText,
  extractSingleBlockFromTarget,
  extractTranslatableBlocks,
  type ExtractedBlock,
} from './dom-extractor';
import { stripMarkupTokens } from './inline-markup';
import { LosslessPageRenderer, type PolishableBlockInfo } from './renderer';

export interface PageControllerCallbacks {
  onStatusChange?: (status: TabStatusSnapshot) => void;
  onBudgetUpdate?: (budget: BudgetCheckResult) => void;
  onFallbackProvider?: (provider: ProviderId) => void;
  onError?: (code: string, message: string) => void;
}

const VIEWPORT_FLUSH_DEBOUNCE_MS = 100;
const MUTATION_DEBOUNCE_MS = 450;
/** Round 4 proven progressive batching: 3 blocks first for ~1-2s first paint, then 10 blocks */
const FIRST_BATCH_DISPATCH = 3;
const SUBSEQUENT_BATCH_DISPATCH = 10;

/**
 * Coordinates DOM extraction (with Reader Focus filtering), viewport-prioritized progressive
 * batching (3 -> 10), read-only sliding context across batches, live SSE streaming updates,
 * SPA route-change cleanup, 1-click error retry, and 1-click Quality paragraph polish.
 */
export class PageTranslationController {
  private readonly renderer: LosslessPageRenderer;
  private readonly callbacks: PageControllerCallbacks;

  private port: chrome.runtime.Port | null = null;
  private state: PageTranslationState = 'idle';
  private displayMode: DisplayMode = 'bilingual';
  private targetLang: TargetLanguage = 'ko';
  private stylePreset: StylePresetId = 'natural';
  private readerFocusMode = true;

  private pendingBlocks = new Map<string, ExtractedBlock>();
  private pendingByElement = new Map<HTMLElement, ExtractedBlock[]>();
  private claimedNodes = new WeakSet<Node>();
  private queuedIds = new Set<string>();
  private viewportQueue: ExtractedBlock[] = [];
  private failedBlocks: ExtractedBlock[] = [];
  private inFlightRequests = new Map<string, ExtractedBlock[]>();
  private inFlightSingleBlocks = new Map<string, ExtractedBlock>();
  private inFlightPolishes = new Map<
    string,
    { blockId: string; resolve: () => void; reject: (err: Error) => void }
  >();
  private slidingContext: ContextPair[] = [];
  private dispatchedBatches = 0;
  private totalBlocks = 0;
  private lastHref = '';
  private lastErrorMessage?: string;

  private intersectionObserver: IntersectionObserver | null = null;
  private mutationObserver: MutationObserver | null = null;
  private flushTimer: number | null = null;
  private mutationTimer: number | null = null;
  private reqCounter = 0;

  private readonly onPopState = () => {
    if (this.state !== 'idle') {
      this.handleSpaNavigationIfNeeded();
    }
  };

  private selectionResolvers = new Map<
    string,
    {
      resolve: (res: { translatedText: string; fromCache: boolean }) => void;
      reject: (err: Error) => void;
    }
  >();

  private explainResolvers = new Map<
    string,
    {
      resolve: (res: { explanation: string; fromCache: boolean }) => void;
      reject: (err: Error) => void;
    }
  >();

  private speechResolvers = new Map<
    string,
    {
      resolve: (res: {
        engine: 'gemini' | 'fallback';
        audioBase64?: string;
        mimeType?: string;
        fromCache?: boolean;
      }) => void;
      reject: (err: Error) => void;
    }
  >();

  private summaryResolvers = new Map<
    string,
    {
      resolve: (res: { summary: string; fromCache: boolean }) => void;
      reject: (err: Error) => void;
    }
  >();

  constructor(callbacks: PageControllerCallbacks = {}) {
    this.callbacks = callbacks;
    this.renderer = new LosslessPageRenderer(document);
  }

  getPolishableBlock(blockId: string): PolishableBlockInfo | null {
    return this.renderer.getPolishableBlock(blockId);
  }

  findTranslatedBlockAt(target: EventTarget | null): string | null {
    return this.renderer.findBlockIdFromTarget(target);
  }

  private claimBlockNodes(block: ExtractedBlock): void {
    for (const n of block.nodes) {
      this.claimedNodes.add(n);
    }
  }

  private unclaimBlockNodes(block: ExtractedBlock): void {
    for (const n of block.nodes) {
      this.claimedNodes.delete(n);
    }
  }

  getStatus(): TabStatusSnapshot {
    const translatedBlocks = this.renderer.getTranslatedCount();
    const totalBlocks = Math.max(translatedBlocks, this.totalBlocks);
    return {
      state: this.state,
      displayMode: this.displayMode,
      translatedBlocks,
      totalBlocks,
      errorMessage: this.lastErrorMessage,
    };
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange?.(this.getStatus());
  }

  private recountTotalBlocks(): void {
    this.renderer.pruneDisconnected();

    for (const [id, block] of this.pendingBlocks) {
      if (!block.element.isConnected) {
        this.unclaimBlockNodes(block);
        this.pendingBlocks.delete(id);
      }
    }
    for (const [el, list] of this.pendingByElement) {
      if (!el.isConnected) {
        this.pendingByElement.delete(el);
      } else {
        const alive = list.filter((b) => this.pendingBlocks.has(b.id));
        if (alive.length === 0) {
          this.pendingByElement.delete(el);
        } else {
          this.pendingByElement.set(el, alive);
        }
      }
    }
    this.viewportQueue = this.viewportQueue.filter((b) => {
      if (!b.element.isConnected) {
        this.unclaimBlockNodes(b);
        return false;
      }
      return true;
    });
    this.failedBlocks = this.failedBlocks.filter((b) => {
      if (!b.element.isConnected) {
        this.unclaimBlockNodes(b);
        return false;
      }
      return true;
    });

    let inFlightCount = 0;
    for (const blocks of this.inFlightRequests.values()) {
      for (const b of blocks) {
        if (b.element.isConnected) inFlightCount += 1;
      }
    }

    const activeRendered = this.renderer.getActiveRecordCount();
    this.totalBlocks =
      activeRendered + this.pendingBlocks.size + this.viewportQueue.length + this.failedBlocks.length;
    if (this.totalBlocks < inFlightCount) {
      this.totalBlocks = inFlightCount;
    }
  }

  private ensurePort(): chrome.runtime.Port {
    if (this.port) return this.port;

    const port = chrome.runtime.connect({ name: 'ownread-translate' });
    port.onMessage.addListener((msg: SwToContentPortMessage) => {
      this.handlePortMessage(msg);
    });
    port.onDisconnect.addListener(() => {
      this.port = null;
      for (const [, pending] of this.selectionResolvers) {
        pending.reject(new Error('Connection closed'));
      }
      this.selectionResolvers.clear();
      for (const [, pending] of this.explainResolvers) {
        pending.reject(new Error('Connection closed'));
      }
      this.explainResolvers.clear();
      for (const [, pending] of this.speechResolvers) {
        pending.resolve({ engine: 'fallback' });
      }
      this.speechResolvers.clear();
      for (const [, pending] of this.summaryResolvers) {
        pending.reject(new Error('Connection closed'));
      }
      this.summaryResolvers.clear();
      const hadInFlightBatches = this.inFlightRequests.size > 0;
      for (const [, blocks] of this.inFlightRequests) {
        for (const b of blocks) {
          this.renderer.clearLoading(b.id);
          this.queuedIds.delete(b.id);
          if (b.element.isConnected) {
            this.claimBlockNodes(b);
            this.failedBlocks.push(b);
          } else {
            this.unclaimBlockNodes(b);
          }
        }
      }
      this.inFlightRequests.clear();
      for (const [, block] of this.inFlightSingleBlocks) {
        this.renderer.clearLoading(block.id);
        this.unclaimBlockNodes(block);
      }
      this.inFlightSingleBlocks.clear();
      for (const [, pending] of this.inFlightPolishes) {
        this.renderer.setPolishing(pending.blockId, false);
        pending.reject(new Error('Connection closed'));
      }
      this.inFlightPolishes.clear();
      if (hadInFlightBatches && this.state !== 'idle') {
        this.lastErrorMessage = 'Connection closed';
        this.state = 'error';
        this.callbacks.onError?.('NETWORK', 'Connection closed');
        this.emitStatus();
      }
    });

    this.port = port;
    return port;
  }

  private handlePortMessage(msg: SwToContentPortMessage): void {
    if (msg.type === 'STREAM_ITEM') {
      if (this.inFlightSingleBlocks.has(msg.requestId)) {
        this.renderer.renderTranslation(msg.item.id, msg.item.translatedText, {
          lang: this.targetLang,
        });
        if (this.state !== 'idle') this.emitStatus();
        return;
      }
      if (!this.inFlightRequests.has(msg.requestId)) return;
      this.renderer.renderTranslation(msg.item.id, msg.item.translatedText, {
        lang: this.targetLang,
      });
      this.emitStatus();
      return;
    }

    if (msg.type === 'BATCH_RESULT') {
      const singleBlock = this.inFlightSingleBlocks.get(msg.requestId);
      if (singleBlock) {
        this.inFlightSingleBlocks.delete(msg.requestId);
        const match = msg.results.find((r) => r.id === singleBlock.id);
        if (match) {
          this.renderer.renderTranslation(singleBlock.id, match.translatedText, {
            lang: this.targetLang,
          });
        } else {
          this.renderer.clearLoading(singleBlock.id);
          this.unclaimBlockNodes(singleBlock);
        }
        this.callbacks.onBudgetUpdate?.(msg.budget);
        if (this.state !== 'idle') {
          this.recountTotalBlocks();
          this.emitStatus();
        }
        return;
      }

      const blocks = this.inFlightRequests.get(msg.requestId);
      if (!blocks) return;
      this.inFlightRequests.delete(msg.requestId);

      const translatedMap = new Map<string, string>();
      for (const item of msg.results) {
        this.renderer.renderTranslation(item.id, item.translatedText, {
          lang: this.targetLang,
        });
        translatedMap.set(item.id, item.translatedText);
      }
      for (const b of blocks) {
        if (!translatedMap.has(b.id)) {
          this.renderer.clearLoading(b.id);
          this.unclaimBlockNodes(b);
        }
      }

      const nextContext: ContextPair[] = blocks
        .slice(-2)
        .map((b) => ({
          source: b.serialized.plainText,
          translation: stripMarkupTokens(translatedMap.get(b.id) ?? ''),
        }))
        .filter((p) => p.source.length > 0 && p.translation.length > 0);
      if (nextContext.length > 0) {
        this.slidingContext = nextContext;
      }

      this.callbacks.onBudgetUpdate?.(msg.budget);
      if (msg.fallbackProvider) {
        this.callbacks.onFallbackProvider?.(msg.fallbackProvider);
      }
      this.recountTotalBlocks();

      if (this.viewportQueue.length > 0 && this.state !== 'idle' && this.state !== 'error') {
        this.flushViewportQueue();
      } else {
        this.updateCompletionState();
        this.emitStatus();
      }
      return;
    }

    if (msg.type === 'POLISH_RESULT') {
      const pending = this.inFlightPolishes.get(msg.requestId);
      if (!pending) return;
      this.inFlightPolishes.delete(msg.requestId);
      this.renderer.renderTranslation(msg.blockId, msg.translatedText, {
        polished: true,
        lang: this.targetLang,
      });
      this.callbacks.onBudgetUpdate?.(msg.budget);
      pending.resolve();
      return;
    }

    if (msg.type === 'SELECTION_RESULT') {
      const resolver = this.selectionResolvers.get(msg.requestId);
      if (resolver) {
        this.selectionResolvers.delete(msg.requestId);
        resolver.resolve({
          translatedText: msg.translatedText,
          fromCache: msg.fromCache,
        });
      }
      this.callbacks.onBudgetUpdate?.(msg.budget);
      return;
    }

    if (msg.type === 'EXPLAIN_RESULT') {
      const resolver = this.explainResolvers.get(msg.requestId);
      if (resolver) {
        this.explainResolvers.delete(msg.requestId);
        resolver.resolve({
          explanation: msg.explanation,
          fromCache: msg.fromCache,
        });
      }
      this.callbacks.onBudgetUpdate?.(msg.budget);
      return;
    }

    if (msg.type === 'SPEECH_RESULT') {
      const resolver = this.speechResolvers.get(msg.requestId);
      if (resolver) {
        this.speechResolvers.delete(msg.requestId);
        resolver.resolve({
          engine: msg.engine,
          audioBase64: msg.audioBase64,
          mimeType: msg.mimeType,
          fromCache: msg.fromCache,
        });
      }
      if (msg.budget) {
        this.callbacks.onBudgetUpdate?.(msg.budget);
      }
      return;
    }

    if (msg.type === 'SUMMARY_RESULT') {
      const resolver = this.summaryResolvers.get(msg.requestId);
      if (resolver) {
        this.summaryResolvers.delete(msg.requestId);
        resolver.resolve({
          summary: msg.summary,
          fromCache: msg.fromCache,
        });
      }
      this.callbacks.onBudgetUpdate?.(msg.budget);
      return;
    }

    if (msg.type === 'BATCH_ERROR') {
      const summaryResolver = this.summaryResolvers.get(msg.requestId);
      if (summaryResolver) {
        this.summaryResolvers.delete(msg.requestId);
        if (msg.budget) this.callbacks.onBudgetUpdate?.(msg.budget);
        summaryResolver.reject(new Error(msg.message));
        return;
      }

      const polishPending = this.inFlightPolishes.get(msg.requestId);
      if (polishPending) {
        this.inFlightPolishes.delete(msg.requestId);
        this.renderer.setPolishing(polishPending.blockId, false);
        if (msg.budget) this.callbacks.onBudgetUpdate?.(msg.budget);
        this.callbacks.onError?.(msg.code, msg.message);
        polishPending.reject(new Error(msg.message));
        return;
      }

      const explainResolver = this.explainResolvers.get(msg.requestId);
      if (explainResolver) {
        this.explainResolvers.delete(msg.requestId);
        if (msg.budget) this.callbacks.onBudgetUpdate?.(msg.budget);
        explainResolver.reject(new Error(msg.message));
        return;
      }

      const resolver = this.selectionResolvers.get(msg.requestId);
      if (resolver) {
        this.selectionResolvers.delete(msg.requestId);
        resolver.reject(new Error(msg.message));
        return;
      }

      const singleBlock = this.inFlightSingleBlocks.get(msg.requestId);
      if (singleBlock) {
        this.inFlightSingleBlocks.delete(msg.requestId);
        this.renderer.clearLoading(singleBlock.id);
        this.unclaimBlockNodes(singleBlock);
        if (msg.budget) this.callbacks.onBudgetUpdate?.(msg.budget);
        this.callbacks.onError?.(msg.code, msg.message);
        return;
      }

      const blocks = this.inFlightRequests.get(msg.requestId);
      if (!blocks) return;
      this.inFlightRequests.delete(msg.requestId);
      for (const b of blocks) {
        this.renderer.clearLoading(b.id);
        this.queuedIds.delete(b.id);
        if (b.element.isConnected) {
          this.claimBlockNodes(b);
          this.failedBlocks.push(b);
        } else {
          this.unclaimBlockNodes(b);
        }
      }

      this.lastErrorMessage = msg.message;
      this.state = 'error';
      if (msg.budget) {
        this.callbacks.onBudgetUpdate?.(msg.budget);
      }
      this.callbacks.onError?.(msg.code, msg.message);
      this.emitStatus();
    }
  }

  async polishBlock(blockId: string): Promise<void> {
    const info = this.renderer.getPolishableBlock(blockId);
    if (!info || info.polished || info.polishing) return;

    this.renderer.setPolishing(blockId, true);
    const port = this.ensurePort();
    const requestId = `polish-${Date.now()}-${++this.reqCounter}`;

    return new Promise((resolve, reject) => {
      this.inFlightPolishes.set(requestId, { blockId, resolve, reject });
      const message: ContentToSwPortMessage = {
        type: 'POLISH_PARAGRAPH',
        requestId,
        blockId,
        sourceText: info.sourceText,
        draftText: info.draftText,
        targetLang: this.targetLang,
        stylePreset: this.stylePreset,
        pageTitle: document.title,
        pageDomain: window.location.hostname,
        priorContext: this.slidingContext,
      };
      port.postMessage(message);
    });
  }

  /**
   * Resumes translation cleanly after a transient network/429/budget error without
   * forcing the user to restore original and re-translate the whole page.
   */
  retryFailed(): void {
    if (this.state === 'idle') return;
    this.lastErrorMessage = undefined;
    this.state = 'translating';

    if (this.failedBlocks.length > 0) {
      const toRetry = this.failedBlocks.splice(0).filter((b) => b.element.isConnected);
      for (const b of toRetry) {
        if (!this.queuedIds.has(b.id)) {
          this.queuedIds.add(b.id);
          this.viewportQueue.unshift(b);
        }
      }
    }

    if (document.body) {
      this.scanAndObserve(document.body);
    }
    if (this.viewportQueue.length > 0) {
      this.flushViewportQueue();
    } else {
      this.updateCompletionState();
      this.emitStatus();
    }
  }

  private updateCompletionState(): void {
    if (this.state === 'idle') return;
    if (this.inFlightRequests.size === 0 && this.viewportQueue.length === 0) {
      this.state = 'translated';
    } else {
      this.state = 'translating';
    }
  }

  startPageTranslation(
    settings: Pick<
      ExtensionSettings,
      'displayMode' | 'targetLang' | 'stylePreset' | 'readerFocusMode' | 'uiLang'
    >,
  ): void {
    this.displayMode = settings.displayMode;
    this.targetLang = settings.targetLang;
    this.stylePreset = settings.stylePreset;
    this.readerFocusMode = settings.readerFocusMode ?? true;
    this.lastErrorMessage = undefined;
    this.slidingContext = [];
    this.failedBlocks = [];
    this.dispatchedBatches = 0;
    this.lastHref = window.location.href;

    this.renderer.setDisplayMode(this.displayMode);
    this.state = 'translating';

    window.addEventListener('popstate', this.onPopState);
    this.setupObservers();
    if (document.body) {
      this.scanAndObserve(document.body);
    }
    this.emitStatus();
  }

  /**
   * Immediately re-translates the active page when the user switches target language
   * or style preset in the Popup while translation is already enabled.
   */
  restartWithSettings(
    settings: Pick<
      ExtensionSettings,
      'displayMode' | 'targetLang' | 'stylePreset' | 'readerFocusMode' | 'uiLang'
    >,
  ): void {
    if (this.state === 'idle') return;
    this.stopAndRestore();
    this.startPageTranslation(settings);
  }

  stopAndRestore(): void {
    window.removeEventListener('popstate', this.onPopState);
    this.disconnectObservers();
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.mutationTimer !== null) {
      window.clearTimeout(this.mutationTimer);
      this.mutationTimer = null;
    }

    if (this.port) {
      try {
        const cancelMsg: ContentToSwPortMessage = { type: 'CANCEL_TAB_TRANSLATION' };
        this.port.postMessage(cancelMsg);
      } catch {
        // Ignore disconnected port
      }
    }

    for (const block of this.pendingBlocks.values()) {
      this.unclaimBlockNodes(block);
    }
    for (const block of this.viewportQueue) {
      this.unclaimBlockNodes(block);
    }
    for (const block of this.failedBlocks) {
      this.unclaimBlockNodes(block);
    }
    this.pendingBlocks.clear();
    this.pendingByElement.clear();
    this.claimedNodes = new WeakSet<Node>();
    this.queuedIds.clear();
    this.viewportQueue = [];
    this.failedBlocks = [];
    this.inFlightRequests.clear();
    this.inFlightSingleBlocks.clear();
    for (const [, pending] of this.inFlightPolishes) {
      this.renderer.setPolishing(pending.blockId, false);
      pending.reject(new Error('Translation cancelled'));
    }
    this.inFlightPolishes.clear();
    this.slidingContext = [];
    this.dispatchedBatches = 0;
    this.totalBlocks = 0;
    this.lastErrorMessage = undefined;
    this.renderer.restoreAll();
    this.state = 'idle';
    this.emitStatus();
  }

  setDisplayMode(mode: DisplayMode): void {
    this.displayMode = mode;
    this.renderer.setDisplayMode(mode);
    this.emitStatus();
  }

  async translateSelection(params: {
    text: string;
    targetLang: TargetLanguage;
    stylePreset: StylePresetId;
  }): Promise<{ translatedText: string; fromCache: boolean }> {
    const port = this.ensurePort();
    const requestId = `sel-${Date.now()}-${++this.reqCounter}`;

    return new Promise((resolve, reject) => {
      this.selectionResolvers.set(requestId, { resolve, reject });
      const message: ContentToSwPortMessage = {
        type: 'TRANSLATE_SELECTION',
        requestId,
        text: params.text,
        targetLang: params.targetLang,
        stylePreset: params.stylePreset,
        pageDomain: window.location.hostname,
      };
      port.postMessage(message);
    });
  }

  async explainSelection(params: {
    text: string;
    translatedText?: string;
    targetLang: TargetLanguage;
    pageTitle?: string;
  }): Promise<{ explanation: string; fromCache: boolean }> {
    const port = this.ensurePort();
    const requestId = `exp-${Date.now()}-${++this.reqCounter}`;

    return new Promise((resolve, reject) => {
      this.explainResolvers.set(requestId, { resolve, reject });
      const message: ContentToSwPortMessage = {
        type: 'EXPLAIN_SELECTION',
        requestId,
        text: params.text,
        translatedText: params.translatedText,
        targetLang: params.targetLang,
        pageTitle: params.pageTitle ?? document.title,
      };
      port.postMessage(message);
    });
  }

  async synthesizeSpeech(text: string): Promise<{
    engine: 'gemini' | 'fallback';
    audioBase64?: string;
    mimeType?: string;
    fromCache?: boolean;
  }> {
    const port = this.ensurePort();
    const requestId = `tts-${Date.now()}-${++this.reqCounter}`;

    return new Promise((resolve, reject) => {
      this.speechResolvers.set(requestId, { resolve, reject });
      const message: ContentToSwPortMessage = {
        type: 'SYNTHESIZE_SPEECH',
        requestId,
        text,
      };
      port.postMessage(message);
    });
  }

  async summarizePage(
    targetLang: TargetLanguage,
  ): Promise<{ summary: string; fromCache: boolean }> {
    const content = extractPageSummaryText(document.body);
    if (content.trim().length < 40) {
      throw new Error('SUMMARY_TOO_SHORT');
    }

    const port = this.ensurePort();
    const requestId = `sum-${Date.now()}-${++this.reqCounter}`;

    return new Promise((resolve, reject) => {
      this.summaryResolvers.set(requestId, { resolve, reject });
      const message: ContentToSwPortMessage = {
        type: 'SUMMARIZE_PAGE_CONTENT',
        requestId,
        title: document.title,
        url: window.location.href,
        content,
        targetLang,
      };
      port.postMessage(message);
    });
  }

  /**
   * Hover-to-Translate: translates only the single hovered paragraph (or restores it if
   * already translated) without touching the rest of the page or spending extra tokens.
   */
  toggleSingleBlock(
    target: EventTarget | null,
    settings: Pick<ExtensionSettings, 'displayMode' | 'targetLang' | 'stylePreset'>,
  ): 'translated' | 'restored' | 'skipped' {
    if (!target || typeof Node === 'undefined') return 'skipped';

    const startEl =
      target instanceof HTMLElement
        ? target
        : target instanceof Node
          ? target.parentElement
          : null;
    if (!startEl) return 'skipped';

    this.renderer.pruneDisconnected();

    const existingId = this.renderer.findBlockIdFromTarget(startEl);
    if (existingId && this.renderer.hasBlock(existingId)) {
      this.renderer.restoreBlock(existingId, this.state !== 'idle');
      if (this.state !== 'idle') {
        this.recountTotalBlocks();
        this.emitStatus();
      }
      return 'restored';
    }

    const block = extractSingleBlockFromTarget(startEl, settings.targetLang);
    if (!block) return 'skipped';

    // Detach any overlapping pending/queued/failed run so full-page translation won't duplicate work
    const nodeSet = new Set<Node>(block.nodes);
    const overlaps = (b: ExtractedBlock) =>
      b.element === block.element && b.nodes.some((n) => nodeSet.has(n));

    for (const [id, pending] of this.pendingBlocks) {
      if (overlaps(pending)) {
        this.pendingBlocks.delete(id);
        this.unclaimBlockNodes(pending);
      }
    }
    const pendingEntries = Array.from(this.pendingByElement.entries());
    for (const [observed, list] of pendingEntries) {
      if (!list.some((b) => b.element === block.element)) continue;
      const remaining = list.filter((b) => this.pendingBlocks.has(b.id));
      if (remaining.length === 0) {
        this.pendingByElement.delete(observed);
        this.intersectionObserver?.unobserve(observed);
      } else {
        this.pendingByElement.set(observed, remaining);
      }
    }
    this.viewportQueue = this.viewportQueue.filter((b) => {
      if (overlaps(b)) {
        this.queuedIds.delete(b.id);
        this.unclaimBlockNodes(b);
        return false;
      }
      return true;
    });
    this.failedBlocks = this.failedBlocks.filter((b) => {
      if (overlaps(b)) {
        this.unclaimBlockNodes(b);
        return false;
      }
      return true;
    });

    this.claimBlockNodes(block);
    this.targetLang = settings.targetLang;
    this.stylePreset = settings.stylePreset;
    this.displayMode = settings.displayMode;
    this.renderer.setDisplayMode(settings.displayMode);
    this.renderer.markLoading(block);

    const port = this.ensurePort();
    const requestId = `single-${Date.now()}-${++this.reqCounter}`;
    this.inFlightSingleBlocks.set(requestId, block);

    const message: ContentToSwPortMessage = {
      type: 'TRANSLATE_BATCH',
      requestId,
      items: [{ id: block.id, text: block.serialized.markedText }],
      targetLang: settings.targetLang,
      stylePreset: settings.stylePreset,
      pageTitle: document.title,
      pageDomain: window.location.hostname,
    };
    port.postMessage(message);
    return 'translated';
  }

  /**
   * Resets stale queues, ghost counters, and cross-article sliding context when an SPA
   * (Reddit, X, GitHub, YouTube) navigates to a new URL without a full page reload.
   */
  private handleSpaNavigationIfNeeded(): boolean {
    const currentHref = window.location.href;
    if (currentHref === this.lastHref) return false;

    this.lastHref = currentHref;
    if (this.port) {
      try {
        const cancelMsg: ContentToSwPortMessage = { type: 'CANCEL_TAB_TRANSLATION' };
        this.port.postMessage(cancelMsg);
      } catch {
        // Ignore disconnected port
      }
    }

    for (const blocks of this.inFlightRequests.values()) {
      for (const b of blocks) {
        if (b.element.isConnected) {
          this.renderer.clearLoading(b.id);
        }
      }
    }
    this.inFlightRequests.clear();
    for (const block of this.inFlightSingleBlocks.values()) {
      if (block.element.isConnected) {
        this.renderer.clearLoading(block.id);
      }
    }
    this.inFlightSingleBlocks.clear();
    for (const [, pending] of this.inFlightPolishes) {
      this.renderer.setPolishing(pending.blockId, false);
      pending.reject(new Error('Page navigated'));
    }
    this.inFlightPolishes.clear();
    for (const [el] of this.pendingByElement) {
      this.intersectionObserver?.unobserve(el);
    }
    this.pendingBlocks.clear();
    this.pendingByElement.clear();
    this.claimedNodes = new WeakSet<Node>();
    this.queuedIds.clear();
    this.viewportQueue = [];
    this.failedBlocks = [];
    this.slidingContext = [];
    this.dispatchedBatches = 0;
    this.lastErrorMessage = undefined;
    this.state = 'translating';

    this.recountTotalBlocks();
    if (document.body) {
      this.scanAndObserve(document.body);
    }
    return true;
  }

  private setupObservers(): void {
    this.disconnectObservers();

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          this.intersectionObserver?.unobserve(el);

          const blocksForEl = this.pendingByElement.get(el);
          this.pendingByElement.delete(el);
          if (!blocksForEl || blocksForEl.length === 0) continue;

          for (const block of blocksForEl) {
            this.pendingBlocks.delete(block.id);
            if (block.element.isConnected && !this.queuedIds.has(block.id)) {
              this.queuedIds.add(block.id);
              this.viewportQueue.push(block);
              added = true;
            } else {
              this.unclaimBlockNodes(block);
            }
          }
        }
        if (added && this.state !== 'idle' && this.state !== 'error') {
          this.scheduleFlush();
        }
      },
      {
        rootMargin: '600px 0px 800px 0px',
        threshold: 0.01,
      },
    );

    this.mutationObserver = new MutationObserver((mutations) => {
      if (this.state === 'idle' || this.state === 'error') return;
      let hasRelevantNodes = false;
      for (const m of mutations) {
        for (const node of Array.from(m.addedNodes)) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            if (
              !el.hasAttribute('data-cl-translation') &&
              !el.hasAttribute('data-cl-root') &&
              !el.hasAttribute('data-cl-orig')
            ) {
              hasRelevantNodes = true;
              break;
            }
          }
        }
        if (hasRelevantNodes) break;
      }

      if (hasRelevantNodes || window.location.href !== this.lastHref) {
        if (this.mutationTimer !== null) window.clearTimeout(this.mutationTimer);
        this.mutationTimer = window.setTimeout(() => {
          this.mutationTimer = null;
          if (this.state === 'idle' || this.state === 'error') return;
          if (!this.handleSpaNavigationIfNeeded() && document.body) {
            this.recountTotalBlocks();
            this.scanAndObserve(document.body);
          }
        }, MUTATION_DEBOUNCE_MS);
      }
    });

    if (document.body) {
      this.mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  }

  private disconnectObservers(): void {
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
  }

  private scanAndObserve(root: ParentNode): void {
    const blocks = extractTranslatableBlocks(root, this.targetLang, {
      skipAlreadyMarked: true,
      readerFocusMode: this.readerFocusMode,
      claimedNodes: this.claimedNodes,
    });

    if (blocks.length === 0) {
      this.recountTotalBlocks();
      this.updateCompletionState();
      this.emitStatus();
      return;
    }

    for (const block of blocks) {
      this.claimBlockNodes(block);
      this.pendingBlocks.set(block.id, block);
      const target = this.resolveObserveTarget(block);
      const existingList = this.pendingByElement.get(target);
      if (existingList) {
        existingList.push(block);
      } else {
        this.pendingByElement.set(target, [block]);
        this.intersectionObserver?.observe(target);
      }
    }

    this.recountTotalBlocks();
    this.emitStatus();
  }

  /**
   * IntersectionObserver never fires for box-less elements (`display: contents` wrappers, Shadow hosts
   * without own boxes). Observe the first run element or nearest ancestor that actually renders a box.
   */
  private resolveObserveTarget(block: ExtractedBlock): HTMLElement {
    const hasBox = (el: Element): boolean => {
      try {
        return el.getClientRects().length > 0;
      } catch {
        return true;
      }
    };
    if (hasBox(block.element)) return block.element;
    for (const n of block.nodes) {
      if (n.nodeType === Node.ELEMENT_NODE && hasBox(n as Element)) return n as HTMLElement;
    }
    let cur: Node | null = block.element;
    for (let depth = 0; cur && depth < 12; depth++) {
      const parent: Node | null =
        cur.parentNode instanceof ShadowRoot ? cur.parentNode.host : cur.parentNode;
      if (parent instanceof HTMLElement && hasBox(parent)) return parent;
      cur = parent;
    }
    return block.element;
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.flushViewportQueue();
    }, VIEWPORT_FLUSH_DEBOUNCE_MS);
  }

  /**
   * Dispatches 1 batch at a time (3 blocks first for fast first paint, then 10 blocks)
   * so each batch warms the Prompt Cache and passes clean sliding context to the next.
   */
  private flushViewportQueue(): void {
    if (this.state === 'idle' || this.state === 'error') return;
    this.viewportQueue = this.viewportQueue.filter((b) => b.element.isConnected);
    if (this.viewportQueue.length === 0) {
      this.updateCompletionState();
      this.emitStatus();
      return;
    }
    if (this.inFlightRequests.size > 0) return;

    const port = this.ensurePort();
    const batchSize =
      this.dispatchedBatches === 0 ? FIRST_BATCH_DISPATCH : SUBSEQUENT_BATCH_DISPATCH;
    const batch = this.viewportQueue.splice(0, batchSize);
    this.dispatchedBatches += 1;

    const requestId = `batch-${Date.now()}-${++this.reqCounter}`;
    const items: TranslationItem[] = [];
    for (const block of batch) {
      this.renderer.markLoading(block);
      items.push({ id: block.id, text: block.serialized.markedText });
    }

    this.inFlightRequests.set(requestId, batch);
    this.state = 'translating';

    const message: ContentToSwPortMessage = {
      type: 'TRANSLATE_BATCH',
      requestId,
      items,
      targetLang: this.targetLang,
      stylePreset: this.stylePreset,
      pageTitle: document.title,
      pageDomain: window.location.hostname,
      priorContext: this.slidingContext.length > 0 ? this.slidingContext : undefined,
    };
    port.postMessage(message);

    this.emitStatus();
  }
}
