import type {
  BudgetCheckResult,
  ContentToSwPortMessage,
  ContextPair,
  DisplayMode,
  ExtensionSettings,
  PageTranslationState,
  StylePresetId,
  SwToContentPortMessage,
  TabStatusSnapshot,
  TargetLanguage,
  TranslationItem,
} from '../types';
import { extractTranslatableBlocks, type ExtractedBlock } from './dom-extractor';
import { stripMarkupTokens } from './inline-markup';
import { LosslessPageRenderer, type PolishableBlockInfo } from './renderer';

export interface PageControllerCallbacks {
  onStatusChange?: (status: TabStatusSnapshot) => void;
  onBudgetUpdate?: (budget: BudgetCheckResult) => void;
  onError?: (code: string, message: string) => void;
}

const VIEWPORT_FLUSH_DEBOUNCE_MS = 100;
const MUTATION_DEBOUNCE_MS = 500;
/** Round 4 proven progressive batching: 3 blocks first for ~1-2s first paint, then 10 blocks */
const FIRST_BATCH_DISPATCH = 3;
const SUBSEQUENT_BATCH_DISPATCH = 10;

/**
 * Coordinates DOM extraction (with Reader Focus filtering), viewport-prioritized progressive
 * batching (3 -> 10), read-only sliding context across batches, live SSE streaming updates,
 * 1-click Quality paragraph polish, and lossless rendering.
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
  private queuedIds = new Set<string>();
  private viewportQueue: ExtractedBlock[] = [];
  private inFlightRequests = new Map<string, ExtractedBlock[]>();
  private inFlightPolishes = new Map<
    string,
    { blockId: string; resolve: () => void; reject: (err: Error) => void }
  >();
  private slidingContext: ContextPair[] = [];
  private dispatchedBatches = 0;
  private totalBlocks = 0;
  private lastErrorMessage?: string;

  private intersectionObserver: IntersectionObserver | null = null;
  private mutationObserver: MutationObserver | null = null;
  private flushTimer: number | null = null;
  private mutationTimer: number | null = null;
  private reqCounter = 0;

  private selectionResolvers = new Map<
    string,
    {
      resolve: (res: { translatedText: string; fromCache: boolean }) => void;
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

  getStatus(): TabStatusSnapshot {
    return {
      state: this.state,
      displayMode: this.displayMode,
      translatedBlocks: this.renderer.getTranslatedCount(),
      totalBlocks: this.totalBlocks,
      errorMessage: this.lastErrorMessage,
    };
  }

  private emitStatus(): void {
    this.callbacks.onStatusChange?.(this.getStatus());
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
      for (const [, blocks] of this.inFlightRequests) {
        for (const b of blocks) {
          this.renderer.clearLoading(b.id);
        }
      }
      this.inFlightRequests.clear();
      for (const [, pending] of this.inFlightPolishes) {
        this.renderer.setPolishing(pending.blockId, false);
        pending.reject(new Error('Connection closed'));
      }
      this.inFlightPolishes.clear();
    });

    this.port = port;
    return port;
  }

  private handlePortMessage(msg: SwToContentPortMessage): void {
    // Live incremental paragraph streaming (SSE) — renders each paragraph as soon as it finishes
    if (msg.type === 'STREAM_ITEM') {
      this.renderer.renderTranslation(msg.item.id, msg.item.translatedText);
      this.emitStatus();
      return;
    }

    if (msg.type === 'BATCH_RESULT') {
      const blocks = this.inFlightRequests.get(msg.requestId) ?? [];
      this.inFlightRequests.delete(msg.requestId);

      const translatedMap = new Map<string, string>();
      for (const item of msg.results) {
        this.renderer.renderTranslation(item.id, item.translatedText);
        translatedMap.set(item.id, item.translatedText);
      }
      for (const b of blocks) {
        if (!translatedMap.has(b.id)) {
          this.renderer.clearLoading(b.id);
        }
      }

      // Update rolling read-only sliding context (last 2 clean paragraphs) for the next batch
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

      // Dispatch next queued batch now that slidingContext and Prompt Cache are warm
      if (this.viewportQueue.length > 0 && this.state !== 'idle') {
        this.flushViewportQueue();
      } else {
        this.updateCompletionState();
        this.emitStatus();
      }
      return;
    }

    if (msg.type === 'POLISH_RESULT') {
      const pending = this.inFlightPolishes.get(msg.requestId);
      this.inFlightPolishes.delete(msg.requestId);
      this.renderer.renderTranslation(msg.blockId, msg.translatedText, { polished: true });
      this.callbacks.onBudgetUpdate?.(msg.budget);
      pending?.resolve();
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

    if (msg.type === 'BATCH_ERROR') {
      const polishPending = this.inFlightPolishes.get(msg.requestId);
      if (polishPending) {
        this.inFlightPolishes.delete(msg.requestId);
        this.renderer.setPolishing(polishPending.blockId, false);
        if (msg.budget) this.callbacks.onBudgetUpdate?.(msg.budget);
        this.callbacks.onError?.(msg.code, msg.message);
        polishPending.reject(new Error(msg.message));
        return;
      }

      const resolver = this.selectionResolvers.get(msg.requestId);
      if (resolver) {
        this.selectionResolvers.delete(msg.requestId);
        resolver.reject(new Error(msg.message));
        return;
      }

      const blocks = this.inFlightRequests.get(msg.requestId) ?? [];
      this.inFlightRequests.delete(msg.requestId);
      for (const b of blocks) {
        this.renderer.clearLoading(b.id);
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
        priorContext: this.slidingContext,
      };
      port.postMessage(message);
    });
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
    this.dispatchedBatches = 0;

    this.renderer.setDisplayMode(this.displayMode);
    this.state = 'translating';

    this.setupObservers();
    this.scanAndObserve(document.body);
    this.emitStatus();
  }

  stopAndRestore(): void {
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

    this.pendingBlocks.clear();
    this.queuedIds.clear();
    this.viewportQueue = [];
    this.inFlightRequests.clear();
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
      };
      port.postMessage(message);
    });
  }

  private setupObservers(): void {
    this.disconnectObservers();

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          const blockId = el.getAttribute('data-cl-observe-id');
          if (!blockId) continue;

          this.intersectionObserver?.unobserve(el);
          el.removeAttribute('data-cl-observe-id');

          const block = this.pendingBlocks.get(blockId);
          if (block && !this.queuedIds.has(block.id)) {
            this.pendingBlocks.delete(blockId);
            this.queuedIds.add(block.id);
            this.viewportQueue.push(block);
            added = true;
          }
        }
        if (added) {
          this.scheduleFlush();
        }
      },
      {
        rootMargin: '600px 0px 800px 0px',
        threshold: 0.01,
      },
    );

    this.mutationObserver = new MutationObserver((mutations) => {
      if (this.state === 'idle') return;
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

      if (hasRelevantNodes) {
        if (this.mutationTimer !== null) window.clearTimeout(this.mutationTimer);
        this.mutationTimer = window.setTimeout(() => {
          this.mutationTimer = null;
          if (this.state !== 'idle') {
            this.scanAndObserve(document.body);
          }
        }, MUTATION_DEBOUNCE_MS);
      }
    });

    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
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
    });

    if (blocks.length === 0) {
      this.updateCompletionState();
      this.emitStatus();
      return;
    }

    for (const block of blocks) {
      if (block.element.hasAttribute('data-cl-observe-id')) continue;
      this.totalBlocks += 1;
      this.pendingBlocks.set(block.id, block);
      block.element.setAttribute('data-cl-observe-id', block.id);
      this.intersectionObserver?.observe(block.element);
    }

    this.emitStatus();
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
    if (this.viewportQueue.length === 0) return;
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
      priorContext: this.slidingContext.length > 0 ? this.slidingContext : undefined,
    };
    port.postMessage(message);

    this.emitStatus();
  }
}
