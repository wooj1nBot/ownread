import type { DisplayMode } from '../types';
import { getComputedDisplay, type ExtractedBlock } from './dom-extractor';
import {
  deserializeBlockMarkup,
  parseTranslatedAst,
  validateLiveReplaceAst,
  type TranslatedAstNode,
} from './inline-markup';
import { PAGE_TRANSLATION_CSS } from './page-styles';

const STYLE_ELEMENT_ID = 'ownread-page-styles';
const MIN_CHARS_FOR_POLISH = 40;

interface RenderedRecord {
  block: ExtractedBlock;
  translationEl: HTMLElement | null;
  loadingEl: HTMLElement | null;
  insertedNodes: Node[];
  appliedInPlace: boolean;
  appliedMode: DisplayMode | null;
  lastRenderedText: string | null;
  lastLang?: string;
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

/**
 * Dual-Mode Zero-Reparent DOM Renderer (v2):
 * - NEVER reparents or hides original website children inside an `origWrapper` (eliminates
 *   React/Next.js `NotFoundError: removeChild` crashes & preserves CSS `>` child combinators).
 * - **Replace mode:** Mutates existing live `Text` nodes and live inline DOM slots (`<a>`,
 *   styled `<span>`, `<strong>`, `<code>`, `<br>`) in-place — preserving React Fibers, event
 *   listeners, classes, Flexbox/Grid geometry, and typography with 0ms lossless restoration.
 * - **Bilingual mode:** Injects selector-safe custom `<ownread-tr>` elements with layout-aware
 *   placement, clean typography for headings/tables/centered text, auto-degrade to safe in-place
 *   replace on tight UI slots (`nowrap`/`ellipsis`/fixed height), and zero duplicate `<svg>`/`<img>`.
 */
export class LosslessPageRenderer {
  private readonly doc: Document;
  private readonly records = new Map<string, RenderedRecord>();
  private readonly nodeToBlockId = new WeakMap<Node, string>();
  private readonly elementBlockIds = new Map<HTMLElement, Set<string>>();
  private readonly styledShadowRoots = new WeakSet<ShadowRoot>();
  private sharedShadowSheet: CSSStyleSheet | null = null;
  private mode: DisplayMode = 'bilingual';

  constructor(doc: Document = document) {
    this.doc = doc;
  }

  ensureStyles(targetEl?: HTMLElement): void {
    // Inject CSP-exempt adoptedStyleSheets inside Open Shadow DOM roots (Reddit, YouTube, etc.)
    if (targetEl && typeof ShadowRoot !== 'undefined') {
      const rootNode = targetEl.getRootNode?.();
      if (rootNode instanceof ShadowRoot && !this.styledShadowRoots.has(rootNode)) {
        this.styledShadowRoots.add(rootNode);
        try {
          if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in rootNode) {
            if (!this.sharedShadowSheet) {
              const sheet = new CSSStyleSheet();
              sheet.replaceSync(PAGE_TRANSLATION_CSS);
              this.sharedShadowSheet = sheet;
            }
            rootNode.adoptedStyleSheets = [...rootNode.adoptedStyleSheets, this.sharedShadowSheet];
          }
        } catch {
          // Ignore environments without constructable stylesheets
        }
      }
    }

    // In browser extension runtime, top-level CSS is injected via chrome.scripting.insertCSS (CSP-exempt).
    // Only fall back to a light-DOM <style> tag in unit-test / non-extension environments.
    if (typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id)) return;
    if (this.doc.getElementById(STYLE_ELEMENT_ID)) return;
    try {
      const style = this.doc.createElement('style');
      style.id = STYLE_ELEMENT_ID;
      style.textContent = PAGE_TRANSLATION_CSS;
      (this.doc.head ?? this.doc.documentElement).appendChild(style);
    } catch {
      // Ignore style injection errors in restricted DOM environments
    }
  }

  setDisplayMode(mode: DisplayMode): void {
    const changed = this.mode !== mode;
    this.mode = mode;
    this.doc.documentElement.setAttribute('data-cl-mode', mode);

    if (!changed) return;
    // Instant 0ms live switch between Bilingual (<ownread-tr>) and Replace (live in-place DOM)
    for (const record of this.records.values()) {
      if (record.lastRenderedText !== null && record.block.element.isConnected) {
        this.applyRenderedOutput(record, record.lastRenderedText, {
          polished: record.polished,
          lang: record.lastLang,
        });
      }
    }
  }

  getDisplayMode(): DisplayMode {
    return this.mode;
  }

  markLoading(block: ExtractedBlock): void {
    this.ensureStyles(block.element);
    if (this.records.has(block.id)) return;
    if (block.nodes.some((n) => this.nodeToBlockId.has(n))) return;

    this.doc.documentElement.setAttribute('data-cl-mode', this.mode);

    const el = block.element;
    if (!el.hasAttribute('data-cl-block-id')) {
      el.setAttribute('data-cl-block-id', block.id);
    }

    for (const n of block.nodes) {
      this.nodeToBlockId.set(n, block.id);
    }
    let set = this.elementBlockIds.get(el);
    if (!set) {
      set = new Set();
      this.elementBlockIds.set(el, set);
    }
    set.add(block.id);

    const loadingEl = this.doc.createElement('ownread-dot');
    loadingEl.className = 'cl-loading-indicator';
    loadingEl.setAttribute('data-cl-translation', 'loading');
    loadingEl.setAttribute('aria-hidden', 'true');

    const lastNode = block.nodes[block.nodes.length - 1];
    if (lastNode && lastNode.parentNode === el) {
      el.insertBefore(loadingEl, lastNode.nextSibling);
    } else {
      el.appendChild(loadingEl);
    }

    const disp = getComputedDisplay(el);
    const isInline =
      disp === 'inline' ||
      disp === 'inline-block' ||
      disp === 'inline-flex' ||
      disp === 'inline-grid' ||
      (!disp && (el.tagName.toUpperCase() === 'A' || el.tagName.toUpperCase() === 'SPAN'));

    this.records.set(block.id, {
      block,
      translationEl: null,
      loadingEl,
      insertedNodes: [],
      appliedInPlace: false,
      appliedMode: null,
      lastRenderedText: null,
      isInline,
      polished: false,
      polishing: false,
    });
  }

  renderTranslation(
    blockId: string,
    translatedMarkedText: string,
    options?: { polished?: boolean; lang?: string },
  ): boolean {
    const record = this.records.get(blockId);
    if (!record) return false;

    const isPolished = options?.polished ?? record.polished;
    const nextLang = options?.lang ?? record.lastLang;
    if (
      record.appliedMode === this.mode &&
      record.lastRenderedText === translatedMarkedText &&
      record.polished === isPolished &&
      record.lastLang === nextLang
    ) {
      return true;
    }

    if (record.loadingEl) {
      record.loadingEl.remove();
      record.loadingEl = null;
    }

    this.applyRenderedOutput(record, translatedMarkedText, {
      polished: isPolished,
      lang: nextLang,
    });
    return true;
  }

  private applyRenderedOutput(
    record: RenderedRecord,
    translatedMarkedText: string,
    options: { polished: boolean; lang?: string },
  ): void {
    this.revertVisualMutation(record);

    // Tight UI slots (nowrap, ellipsis, fixed-height overflow:hidden, buttons) auto-degrade
    // to safe zero-mutation in-place Replace even when Bilingual mode is active!
    const effectiveMode: DisplayMode =
      this.mode === 'bilingual' && record.block.tightLayout ? 'replace' : this.mode;

    if (effectiveMode === 'replace') {
      const applied = this.applyReplaceInPlace(record, translatedMarkedText);
      if (!applied) {
        // LLM dropped / inverted / hallucinated tags: never leave the original text behind in Replace
        // mode. Keep every live element connected and pour the whole translation into the dominant
        // text node instead (links/badges stay in place, just emptied).
        this.revertVisualMutation(record);
        const flattened = this.applyFlattenedReplace(record, translatedMarkedText);
        if (!flattened) {
          this.revertVisualMutation(record);
          this.applyBilingual(record, translatedMarkedText, options);
        }
      }
    } else {
      this.applyBilingual(record, translatedMarkedText, options);
    }

    record.appliedMode = this.mode;
    record.lastRenderedText = translatedMarkedText;
    record.lastLang = options.lang;
    record.polished = options.polished;
    if (options.polished) record.polishing = false;
  }

  private applyReplaceInPlace(record: RenderedRecord, translatedMarkedText: string): boolean {
    const { block } = record;
    const { serialized } = block;

    // Fast path: pure text run (no <tN> or <cN/> slots) -> pure Text.nodeValue mutation! 0 DOM edits!
    if (serialized.inlineSlots.size === 0 && serialized.opaqueSlots.size === 0) {
      const cleanText = translatedMarkedText.replace(/<[^>]+>/g, '');
      record.appliedInPlace = true;

      if (serialized.hasBr) {
        this.applyPlainReplacePreservingBr(record, cleanText);
        return true;
      }

      const liveTexts = Array.from(serialized.origTextValues.keys()).filter((t) => t.isConnected);
      const primary =
        liveTexts.find((t) => (serialized.origTextValues.get(t) ?? '').trim().length > 0) ??
        liveTexts[0];
      if (!primary) return false;

      for (const tn of liveTexts) {
        if (tn === primary) {
          const orig = serialized.origTextValues.get(tn) ?? '';
          const lead = orig.match(/^\s*/)?.[0] ?? '';
          const trail = orig.match(/\s*$/)?.[0] ?? '';
          tn.nodeValue = `${lead}${cleanText}${trail}`;
        } else {
          tn.nodeValue = '';
        }
      }
      return true;
    }

    // Rich inline run: parse AST & pre-validate before touching any DOM node
    const ast = parseTranslatedAst(translatedMarkedText);
    if (!validateLiveReplaceAst(block.element, ast, serialized)) {
      return false;
    }

    record.appliedInPlace = true;

    // Blank all original text nodes (leaving every node connected & parented for React safety)
    for (const tn of serialized.origTextValues.keys()) {
      if (tn.isConnected) tn.nodeValue = '';
    }

    const reconcileContainer = (
      container: Node,
      astNodes: TranslatedAstNode[],
      boundaryAfter: ChildNode | null,
    ) => {
      const reusableTexts = Array.from(container.childNodes).filter(
        (n): n is Text => n.nodeType === Node.TEXT_NODE && serialized.origTextValues.has(n as Text),
      );
      const reusableBrs = Array.from(container.childNodes).filter(
        (n): n is HTMLElement =>
          n.nodeType === Node.ELEMENT_NODE && (n as HTMLElement).tagName.toUpperCase() === 'BR',
      );
      let reuseTextIdx = 0;
      let reuseBrIdx = 0;

      const allocText = (val: string): Text => {
        if (reuseTextIdx < reusableTexts.length) {
          const tn = reusableTexts[reuseTextIdx++]!;
          tn.nodeValue = val;
          return tn;
        }
        const tn = this.doc.createTextNode(val);
        record.insertedNodes.push(tn);
        return tn;
      };

      const allocBr = (): HTMLElement => {
        if (reuseBrIdx < reusableBrs.length) {
          return reusableBrs[reuseBrIdx++]!;
        }
        const br = this.doc.createElement('br');
        record.insertedNodes.push(br);
        return br;
      };

      const desiredNodes: Node[] = [];
      for (const item of astNodes) {
        if (item.kind === 'text') {
          if (!item.text) continue;
          const lines = item.text.split('\n');
          lines.forEach((line, idx) => {
            if (line) desiredNodes.push(allocText(line));
            if (idx < lines.length - 1) {
              desiredNodes.push(allocBr());
            }
          });
        } else if (item.kind === 'slot') {
          const slot = serialized.inlineSlots.get(item.id)!;
          reconcileContainer(slot.contentHost, item.children, null);
          desiredNodes.push(slot.liveEl);
        } else if (item.kind === 'opaque') {
          const op = serialized.opaqueSlots.get(item.id)!;
          desiredNodes.push(op.liveEl);
        }
      }

      // Place desired nodes right before `boundaryAfter` while touching ONLY out-of-order nodes
      let cursorRef: Node | null =
        boundaryAfter && boundaryAfter.parentNode === container ? boundaryAfter : null;
      for (let i = desiredNodes.length - 1; i >= 0; i--) {
        const node = desiredNodes[i]!;
        if (node.parentNode === container && node.nextSibling === cursorRef) {
          cursorRef = node;
          continue;
        }
        container.insertBefore(node, cursorRef);
        cursorRef = node;
      }
    };

    const lastRunNode = block.nodes[block.nodes.length - 1];
    const boundaryAfter =
      lastRunNode && lastRunNode.parentNode === block.element ? lastRunNode.nextSibling : null;
    reconcileContainer(block.element, ast, boundaryAfter);
    return true;
  }

  /**
   * Tag-agnostic Replace fallback: writes the full translated sentence into the longest original text
   * node of the run and blanks the others, touching zero element nodes (React/Vue safe, lossless restore).
   */
  private applyFlattenedReplace(record: RenderedRecord, translatedMarkedText: string): boolean {
    const { serialized } = record.block;
    const cleanText = translatedMarkedText.replace(/<[^>]+>/g, '').replace(/\[\[\/?[tc]\d+\]\]/g, '');
    if (!cleanText.trim()) return false;

    if (serialized.hasBr) {
      record.appliedInPlace = true;
      this.applyPlainReplacePreservingBr(record, cleanText);
      return true;
    }

    const liveTexts = Array.from(serialized.origTextValues.keys()).filter((t) => t.isConnected);
    if (liveTexts.length === 0) return false;
    let primary: Text | null = null;
    let bestLen = -1;
    for (const tn of liveTexts) {
      const len = (serialized.origTextValues.get(tn) ?? '').trim().length;
      if (len > bestLen) {
        bestLen = len;
        primary = tn;
      }
    }
    if (!primary) return false;

    record.appliedInPlace = true;
    const singleLine = cleanText.replace(/\s+/g, ' ').trim();
    for (const tn of liveTexts) {
      if (tn === primary) {
        const orig = serialized.origTextValues.get(tn) ?? '';
        const lead = orig.match(/^\s*/)?.[0] ?? '';
        const trail = orig.match(/\s*$/)?.[0] ?? '';
        tn.nodeValue = `${lead}${singleLine}${trail}`;
      } else {
        tn.nodeValue = '';
      }
    }
    return true;
  }

  private applyPlainReplacePreservingBr(record: RenderedRecord, cleanText: string): void {
    const { serialized } = record.block;
    // Partition origTextValues into segments separated by <br> nodes
    const segments: Text[][] = [[]];
    const walkSeg = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE && serialized.origTextValues.has(node as Text)) {
        segments[segments.length - 1]!.push(node as Text);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.tagName.toUpperCase() === 'BR') {
          segments.push([]);
          return;
        }
        for (const c of Array.from(el.childNodes)) walkSeg(c);
      }
    };
    for (const n of record.block.nodes) walkSeg(n);

    const nonEmptySegs = segments.filter((seg) => seg.length > 0);
    const lines = cleanText.split(/\n+/).map((s) => s.trim()).filter(Boolean);

    for (const tn of serialized.origTextValues.keys()) {
      if (tn.isConnected) tn.nodeValue = '';
    }

    if (nonEmptySegs.length === 0) return;

    if (lines.length <= nonEmptySegs.length) {
      lines.forEach((line, idx) => {
        const seg = nonEmptySegs[idx]!;
        const primary =
          seg.find((t) => (serialized.origTextValues.get(t) ?? '').trim().length > 0) ?? seg[0]!;
        primary.nodeValue = line;
      });
    } else {
      for (let i = 0; i < nonEmptySegs.length; i++) {
        const seg = nonEmptySegs[i]!;
        const primary =
          seg.find((t) => (serialized.origTextValues.get(t) ?? '').trim().length > 0) ?? seg[0]!;
        if (i === nonEmptySegs.length - 1) {
          primary.nodeValue = lines.slice(i).join(' ');
        } else {
          primary.nodeValue = lines[i]!;
        }
      }
    }
  }

  private applyBilingual(
    record: RenderedRecord,
    translatedMarkedText: string,
    options: { polished: boolean; lang?: string },
  ): void {
    const { block, isInline } = record;
    this.ensureStyles(block.element);

    const translationEl = this.doc.createElement('ownread-tr');
    const baseClass = isInline ? 'cl-tr-inline' : 'cl-tr-block';
    translationEl.className = block.cleanVisual ? `${baseClass} cl-tr-clean` : baseClass;
    translationEl.setAttribute('data-cl-translation', 'done');
    translationEl.setAttribute('data-cl-for-block', block.id);
    translationEl.setAttribute('translate', 'no');
    translationEl.setAttribute('dir', 'auto');
    if (options.lang) {
      translationEl.setAttribute('lang', options.lang);
    }
    if (options.polished) {
      translationEl.setAttribute('data-cl-polished', 'true');
    }

    if (block.shouldUnclamp) {
      (block.unclampEl ?? block.element).setAttribute('data-cl-unclamp', 'true');
    }

    // Pure translated text + cloned inline links/styled spans/code ONLY — never duplicate <svg>/<img>!
    // When the whole run is ONE live wrapper (`<h3><a class="title">…</a></h3>`), render inside that
    // wrapper so the translation inherits its exact typography, color and link target.
    let markup = translatedMarkedText;
    let host: Node = block.element;
    let insertAfter: Node | null = block.nodes[block.nodes.length - 1] ?? null;
    const meaningful = block.nodes.filter(
      (n) => !(n.nodeType === Node.TEXT_NODE && !(n.nodeValue ?? '').trim()),
    );
    const whole = translatedMarkedText.match(/^\s*<t(\d+)>([\s\S]*)<\/t\1>\s*$/);
    if (whole && meaningful.length === 1) {
      const slot = block.serialized.inlineSlots.get(Number(whole[1]));
      if (slot && slot.liveEl === meaningful[0] && slot.contentHost.isConnected) {
        markup = whole[2] ?? '';
        host = slot.contentHost;
        insertAfter = null;
      }
    }

    const frag = deserializeBlockMarkup(markup, block.serialized, this.doc, {
      skipMedia: true,
    });
    translationEl.appendChild(frag);

    // Insert right after the run's last node (for mixed containers like `<li>Intro <ul>...</ul></li>`,
    // this places the translation cleanly right BEFORE the child `<ul>`!)
    if (insertAfter && insertAfter.parentNode === host) {
      host.insertBefore(translationEl, insertAfter.nextSibling);
    } else {
      host.appendChild(translationEl);
    }

    record.translationEl = translationEl;
  }

  private revertVisualMutation(record: RenderedRecord): void {
    if (record.translationEl) {
      record.translationEl.remove();
      record.translationEl = null;
    }
    if (record.block.shouldUnclamp) {
      const target = record.block.unclampEl ?? record.block.element;
      // Another translated sibling run may still need the same ancestor unclamped
      const stillNeeded = Array.from(this.records.values()).some(
        (r) =>
          r !== record &&
          r.translationEl &&
          (r.block.unclampEl ?? r.block.element) === target,
      );
      if (!stillNeeded) target.removeAttribute('data-cl-unclamp');
    }
    for (const node of record.insertedNodes) {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
    record.insertedNodes = [];

    if (record.appliedInPlace) {
      const { origContainerChildren, origTextValues } = record.block.serialized;
      // Restore exact original child order for every touched container (defensively skipping detached nodes)
      for (const snap of origContainerChildren) {
        if (!snap.parent.isConnected) continue;
        // Re-anchor in reverse order before the first node following our snapshot if still attached
        const liveSnap = snap.children.filter((c) => c.parentNode === snap.parent);
        if (liveSnap.length > 1) {
          let isOrdered = true;
          for (let i = 0; i < liveSnap.length - 1; i++) {
            const a = liveSnap[i]!;
            const b = liveSnap[i + 1]!;
            if (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) {
              isOrdered = false;
              break;
            }
          }
          if (!isOrdered) {
            // Find the rightmost node in current DOM order so `anchorAfter` is strictly outside `liveSnap`
            const rightmost = liveSnap.reduce((max, node) =>
              max.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING ? node : max,
            );
            let cursor: Node | null = rightmost.nextSibling;
            for (let i = liveSnap.length - 1; i >= 0; i--) {
              const child = liveSnap[i]!;
              if (child.parentNode === snap.parent && child.nextSibling !== cursor) {
                snap.parent.insertBefore(child, cursor);
              }
              cursor = child;
            }
          }
        }
      }
      for (const [tn, origVal] of origTextValues) {
        if (tn.isConnected) {
          tn.nodeValue = origVal;
        }
      }
      record.appliedInPlace = false;
    }
  }

  setPolishing(blockId: string, loading: boolean): void {
    const record = this.records.get(blockId);
    if (!record) return;
    record.polishing = loading;
  }

  /**
   * Resolves a translated block ID from any hovered/clicked DOM node (works in both
   * Bilingual `<ownread-tr>` mode and in-place Replace mode, including mixed containers).
   */
  findBlockIdFromTarget(target: EventTarget | null): string | null {
    if (!target || typeof Node === 'undefined') return null;

    if (target instanceof HTMLElement) {
      const trEl = target.closest?.('[data-cl-translation="done"]') as HTMLElement | null;
      const forBlock = trEl?.getAttribute('data-cl-for-block');
      if (forBlock && this.records.has(forBlock)) return forBlock;
    }

    let cur: Node | null = target instanceof Node ? target : null;
    for (let depth = 0; cur && depth < 10; depth++) {
      const byNode = this.nodeToBlockId.get(cur);
      if (byNode && this.records.has(byNode)) return byNode;
      if (cur instanceof HTMLElement) {
        const set = this.elementBlockIds.get(cur);
        if (set && set.size > 0) {
          for (const id of set) {
            if (this.records.has(id)) return id;
          }
        }
        const attrId = cur.getAttribute('data-cl-block-id');
        if (attrId && this.records.has(attrId)) return attrId;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  /**
   * Returns metadata for a translated block eligible for 1-click floating Shadow DOM polish.
   */
  getPolishableBlock(blockId: string): PolishableBlockInfo | null {
    const record = this.records.get(blockId);
    const anchorEl = record?.translationEl ?? (record?.appliedInPlace ? record.block.element : null);
    if (
      !record ||
      record.isInline ||
      !anchorEl ||
      !record.lastRenderedText ||
      record.block.serialized.plainText.length < MIN_CHARS_FOR_POLISH
    ) {
      return null;
    }
    return {
      blockId,
      element: record.block.element,
      translationEl: anchorEl,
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
    if (!record.translationEl && !record.appliedInPlace) {
      this.cleanupRecordTracking(record);
      this.records.delete(blockId);
    }
  }

  hasBlock(blockId: string): boolean {
    return this.records.has(blockId);
  }

  restoreBlock(blockId: string, keepMode = false): boolean {
    const record = this.records.get(blockId);
    if (!record) return false;
    this.unwrapRecord(record);
    this.records.delete(blockId);
    if (!keepMode && this.records.size === 0) {
      this.doc.documentElement.removeAttribute('data-cl-mode');
    }
    return true;
  }

  restoreAll(): void {
    for (const record of this.records.values()) {
      this.unwrapRecord(record);
    }
    this.records.clear();
    this.elementBlockIds.clear();
    this.doc.documentElement.removeAttribute('data-cl-mode');
    this.doc.getElementById(STYLE_ELEMENT_ID)?.remove();
  }

  getTranslatedCount(): number {
    let count = 0;
    for (const record of this.records.values()) {
      if ((record.translationEl || record.appliedInPlace) && record.block.element.isConnected) {
        count++;
      }
    }
    return count;
  }

  /**
   * Removes records whose DOM elements were unmounted by SPA route transitions
   * so progress counters stay accurate. Returns the number of pruned records.
   */
  pruneDisconnected(): number {
    let pruned = 0;
    for (const [id, record] of this.records) {
      if (!record.block.element.isConnected) {
        this.cleanupRecordTracking(record);
        this.records.delete(id);
        pruned += 1;
      }
    }
    return pruned;
  }

  getActiveRecordCount(): number {
    let count = 0;
    for (const record of this.records.values()) {
      if (record.block.element.isConnected) count++;
    }
    return count;
  }

  private cleanupRecordTracking(record: RenderedRecord): void {
    const { block } = record;
    for (const n of block.nodes) {
      if (this.nodeToBlockId.get(n) === block.id) {
        this.nodeToBlockId.delete(n);
      }
    }
    const set = this.elementBlockIds.get(block.element);
    if (set) {
      set.delete(block.id);
      if (set.size === 0) {
        this.elementBlockIds.delete(block.element);
        block.element.removeAttribute('data-cl-block-id');
      } else if (block.element.getAttribute('data-cl-block-id') === block.id) {
        const nextId = set.values().next().value;
        if (nextId) block.element.setAttribute('data-cl-block-id', nextId);
      }
    } else if (block.element.getAttribute('data-cl-block-id') === block.id) {
      block.element.removeAttribute('data-cl-block-id');
    }
  }

  private unwrapRecord(record: RenderedRecord): void {
    record.loadingEl?.remove();
    record.loadingEl = null;
    this.revertVisualMutation(record);
    this.cleanupRecordTracking(record);
  }
}
