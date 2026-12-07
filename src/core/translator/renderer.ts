import type { DisplayMode } from '../types';
import type { ExtractedBlock } from './dom-extractor';
import { deserializeBlockMarkup } from './inline-markup';
import { PAGE_TRANSLATION_CSS } from './page-styles';

const STYLE_ELEMENT_ID = 'ownread-page-styles';
const MIN_CHARS_FOR_POLISH = 40;

interface RenderedRecord {
  block: ExtractedBlock;
  origWrapper: HTMLSpanElement;
  translationEl: HTMLElement | null;
  loadingEl: HTMLElement | null;
  lastRenderedText: string | null;
  isInline: boolean;
  polished: boolean;
  polishing: boolean;
}

export interface PolishableBlockInfo {
  blockId: string;
  element: HTMLElement;
  translationEl: HTMLElement;
  sourceText: string;
  draftText: string;
  polished: boolean;
  polishing: boolean;
}

const INLINE_PARENT_TAGS = new Set(['A', 'SPAN', 'LABEL', 'SUMMARY']);

/**
 * Lossless DOM renderer supporting instant 0ms switching between Bilingual, Replace, and Original,
 * and live SSE streaming updates without injecting any UI buttons inside the article's text flow.
 * Hover actions ("정밀 다듬기") live exclusively in the isolated Shadow DOM overlay.
 */
export class LosslessPageRenderer {
  private readonly doc: Document;
  private readonly records = new Map<string, RenderedRecord>();
  private mode: DisplayMode = 'bilingual';

  constructor(doc: Document = document) {
    this.doc = doc;
  }

  ensureStyles(): void {
    // Fallback style injection for environments without chrome.scripting.insertCSS (e.g. unit tests)
    if (this.doc.getElementById(STYLE_ELEMENT_ID)) return;
    try {
      const style = this.doc.createElement('style');
      style.id = STYLE_ELEMENT_ID;
      style.textContent = PAGE_TRANSLATION_CSS;
      (this.doc.head ?? this.doc.documentElement).appendChild(style);
    } catch {
      // Primary CSS is injected via chrome.scripting.insertCSS (CSP-exempt)
    }
  }

  setDisplayMode(mode: DisplayMode): void {
    this.mode = mode;
    this.doc.documentElement.setAttribute('data-cl-mode', mode);
  }

  getDisplayMode(): DisplayMode {
    return this.mode;
  }

  markLoading(block: ExtractedBlock): void {
    this.ensureStyles();
    if (this.records.has(block.id)) return;

    const el = block.element;
    el.setAttribute('data-cl-block-id', block.id);

    const origWrapper = this.doc.createElement('span');
    origWrapper.setAttribute('data-cl-orig', 'true');
    while (el.firstChild) {
      origWrapper.appendChild(el.firstChild);
    }
    el.appendChild(origWrapper);

    const loadingEl = this.doc.createElement('span');
    loadingEl.className = 'cl-loading-indicator';
    loadingEl.setAttribute('data-cl-translation', 'loading');
    loadingEl.setAttribute('aria-hidden', 'true');
    el.appendChild(loadingEl);

    const isInline = INLINE_PARENT_TAGS.has(block.element.tagName.toUpperCase());

    this.records.set(block.id, {
      block,
      origWrapper,
      translationEl: null,
      loadingEl,
      lastRenderedText: null,
      isInline,
      polished: false,
      polishing: false,
    });
  }

  renderTranslation(
    blockId: string,
    translatedMarkedText: string,
    options?: { polished?: boolean },
  ): boolean {
    const record = this.records.get(blockId);
    if (!record) return false;

    const isPolished = options?.polished ?? record.polished;
    if (
      record.translationEl &&
      record.lastRenderedText === translatedMarkedText &&
      record.polished === isPolished
    ) {
      return true;
    }

    const { block, loadingEl, isInline } = record;
    if (loadingEl) {
      loadingEl.remove();
      record.loadingEl = null;
    }

    if (record.translationEl) {
      record.translationEl.remove();
    }

    const translationEl = this.doc.createElement('span');
    translationEl.className = isInline ? 'cl-translation-inline' : 'cl-translation-block';
    translationEl.setAttribute('data-cl-translation', 'done');
    translationEl.setAttribute('data-cl-for-block', block.id);
    translationEl.setAttribute('translate', 'no');
    if (isPolished) {
      translationEl.setAttribute('data-cl-polished', 'true');
    }

    // Pure translated text + cloned inline links/code ONLY — zero embedded UI buttons
    const frag = deserializeBlockMarkup(translatedMarkedText, block.serialized, this.doc);
    translationEl.appendChild(frag);

    block.element.appendChild(translationEl);
    record.translationEl = translationEl;
    record.lastRenderedText = translatedMarkedText;
    record.polished = isPolished;
    if (isPolished) record.polishing = false;
    return true;
  }

  setPolishing(blockId: string, loading: boolean): void {
    const record = this.records.get(blockId);
    if (!record) return;
    record.polishing = loading;
  }

  /**
   * Returns metadata for a translated block eligible for 1-click floating Shadow DOM polish.
   */
  getPolishableBlock(blockId: string): PolishableBlockInfo | null {
    const record = this.records.get(blockId);
    if (
      !record ||
      record.isInline ||
      !record.translationEl ||
      !record.lastRenderedText ||
      record.block.serialized.plainText.length < MIN_CHARS_FOR_POLISH
    ) {
      return null;
    }
    return {
      blockId,
      element: record.block.element,
      translationEl: record.translationEl,
      sourceText: record.block.serialized.markedText,
      draftText: record.lastRenderedText,
      polished: record.polished,
      polishing: record.polishing,
    };
  }

  clearLoading(blockId: string): void {
    const record = this.records.get(blockId);
    if (!record) return;
    if (record.loadingEl) {
      record.loadingEl.remove();
      record.loadingEl = null;
    }
    if (!record.translationEl) {
      this.unwrapRecord(record);
      this.records.delete(blockId);
    }
  }

  restoreAll(): void {
    for (const record of this.records.values()) {
      this.unwrapRecord(record);
    }
    this.records.clear();
    this.doc.documentElement.removeAttribute('data-cl-mode');
  }

  getTranslatedCount(): number {
    let count = 0;
    for (const record of this.records.values()) {
      if (record.translationEl) count++;
    }
    return count;
  }

  private unwrapRecord(record: RenderedRecord): void {
    const { block, origWrapper, translationEl, loadingEl } = record;
    loadingEl?.remove();
    translationEl?.remove();

    const parent = block.element;
    if (origWrapper.parentNode === parent) {
      while (origWrapper.firstChild) {
        parent.insertBefore(origWrapper.firstChild, origWrapper);
      }
      origWrapper.remove();
    }
    parent.removeAttribute('data-cl-block-id');
  }
}
