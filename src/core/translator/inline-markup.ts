import type { TargetLanguage } from '../types';

export interface LiveInlineSlot {
  id: number;
  /** Outermost live DOM element represented by `<tN>` */
  liveEl: HTMLElement;
  /** Innermost live container where translated children live (equals liveEl unless single-child chain coalesced) */
  contentHost: HTMLElement;
}

export interface LiveOpaqueSlot {
  id: number;
  /** Live original opaque element (`<code>`, `<svg>`, `<img>`, etc.) */
  liveEl: HTMLElement;
  /** True for visual media (`<svg>`, `<img>`, `<picture>`, `<video>`, `<canvas>`) not duplicated in Bilingual mode */
  isMedia: boolean;
}

export interface ContainerChildSnapshot {
  parent: Node;
  children: ChildNode[];
}

export interface SerializedBlock {
  /** Text with XML inline placeholders (<t0>...</t0>, <c1/>) ready to send to an LLM */
  markedText: string;
  /** Plain text without placeholders (for language detection / sliding context) */
  plainText: string;
  /** Saved clones of inline elements keyed by placeholder index (ID-stripped, for Bilingual rendering) */
  inlineElements: Map<number, HTMLElement>;
  /** Saved clones of opaque elements (<code>, <kbd>, etc.) keyed by placeholder index (ID-stripped) */
  opaqueElements: Map<number, HTMLElement>;
  /** Live original inline elements for zero-reparent in-place Replace mode */
  inlineSlots: Map<number, LiveInlineSlot>;
  /** Live original opaque elements for zero-reparent in-place Replace mode */
  opaqueSlots: Map<number, LiveOpaqueSlot>;
  /** Snapshot of every original TextNode value touched by this run (for 0ms lossless restore) */
  origTextValues: Map<Text, string>;
  /** Snapshot of original childNodes order for every container touched by this run */
  origContainerChildren: ContainerChildSnapshot[];
  /** Whether the run contains live <br> elements */
  hasBr: boolean;
}

export type TranslatedAstNode =
  | { kind: 'text'; text: string }
  | { kind: 'slot'; id: number; children: TranslatedAstNode[] }
  | { kind: 'opaque'; id: number };

const WRAPPABLE_INLINE_TAGS = new Set([
  'A',
  'STRONG',
  'B',
  'EM',
  'I',
  'MARK',
  'U',
  'S',
  'DEL',
  'INS',
  'SMALL',
  'ABBR',
  'Q',
  'CITE',
  'TIME',
  'DATA',
]);

export const MEDIA_OPAQUE_TAGS = new Set([
  'SVG',
  'IMG',
  'PICTURE',
  'VIDEO',
  'AUDIO',
  'CANVAS',
]);

export const TEXT_OPAQUE_TAGS = new Set([
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'MATH',
  'SUB',
  'SUP',
]);

const OPAQUE_INLINE_TAGS = new Set([...TEXT_OPAQUE_TAGS, ...MEDIA_OPAQUE_TAGS]);

const IGNORED_INLINE_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

// Matches XML placeholders (<t0>, </t0>, <c1/>, <c1>, </c1>) and legacy bracket placeholders ([[t0]], [[/t0]], [[c1]])
const ALL_PLACEHOLDER_REGEX = /<(?:\/?[tc]\d+\/?)>|\[\[(?:\/?[tc]\d+)\]\]/g;
const XML_PLACEHOLDER_REGEX = /<(\/?)([tc])(\d+)(\/?)>/g;

/**
 * Removes all inline markup placeholders so clean prose can be used for sliding context or heuristics.
 */
export function stripMarkupTokens(text: string): string {
  return text.replace(ALL_PLACEHOLDER_REGEX, '').replace(/\s+/g, ' ').trim();
}

export interface MarkupSanitizeResult {
  sanitizedText: string;
  rawOk: boolean;
  sanitizedOk: boolean;
  extraTagsStripped: number;
  missingRequiredTags: number;
}

function normalizeXmlToken(slash: string, kind: string, id: string): string {
  if (kind === 'c') {
    return slash ? '' : `<c${id}/>`;
  }
  return slash ? `</t${id}>` : `<t${id}>`;
}

/**
 * Zero-cost, 0ms deterministic client-side tag sanitizer proven in Round 4:
 * - Normalizes `<c1>` -> `<c1/>` when an LLM omits the self-closing slash.
 * - Strips any hallucinated extra `<tN>` / `</tN>` / `<cN/>` tokens that do not exist in `source`
 *   while preserving the translated text inside.
 * - Validates opening/closing nesting order so inverted tags (`</t0>text<t0>`) trigger repair.
 */
export function sanitizeTranslatedMarkup(
  source: string,
  translated: string,
): MarkupSanitizeResult {
  const srcQuota = new Map<string, number>();
  XML_PLACEHOLDER_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = XML_PLACEHOLDER_REGEX.exec(source)) !== null) {
    const norm = normalizeXmlToken(m[1] ?? '', m[2] ?? '', m[3] ?? '');
    if (norm) {
      srcQuota.set(norm, (srcQuota.get(norm) ?? 0) + 1);
    }
  }

  const remaining = new Map(srcQuota);
  let extraTagsStripped = 0;

  XML_PLACEHOLDER_REGEX.lastIndex = 0;
  const sanitizedText = translated.replace(
    XML_PLACEHOLDER_REGEX,
    (_full, slash: string, kind: string, id: string) => {
      const norm = normalizeXmlToken(slash ?? '', kind ?? '', id ?? '');
      if (!norm) {
        extraTagsStripped += 1;
        return '';
      }
      const left = remaining.get(norm) ?? 0;
      if (left > 0) {
        remaining.set(norm, left - 1);
        return norm;
      }
      extraTagsStripped += 1;
      return '';
    },
  );

  let missingRequiredTags = 0;
  for (const left of remaining.values()) {
    missingRequiredTags += left;
  }

  // Validate opening/closing nesting order for <tN>...</tN> so inverted tags (</t0>text<t0>)
  // are caught and routed to single-item repair instead of rendering broken links.
  const openStack: string[] = [];
  let unbalancedTags = 0;
  XML_PLACEHOLDER_REGEX.lastIndex = 0;
  let seq: RegExpExecArray | null;
  while ((seq = XML_PLACEHOLDER_REGEX.exec(sanitizedText)) !== null) {
    const slash = seq[1] ?? '';
    const kind = seq[2] ?? '';
    const id = seq[3] ?? '';
    if (kind !== 't') continue;
    if (!slash) {
      openStack.push(id);
    } else {
      const top = openStack.length > 0 ? openStack[openStack.length - 1] : null;
      if (top === id) {
        openStack.pop();
      } else {
        unbalancedTags += 1;
      }
    }
  }
  unbalancedTags += openStack.length;

  const totalStructuralErrors = missingRequiredTags + unbalancedTags;

  return {
    sanitizedText: sanitizedText.replace(/[ \t]{2,}/g, ' ').trim(),
    rawOk: extraTagsStripped === 0 && totalStructuralErrors === 0,
    sanitizedOk: totalStructuralErrors === 0,
    extraTagsStripped,
    missingRequiredTags: totalStructuralErrors,
  };
}

/**
 * Zero-cost detector for rare LLM multilingual script glitches across all supported target languages
 * (e.g. stray Simplified Hanja `该` or Japanese Kana `ィ` in Korean, Hangul in Japanese/Chinese,
 * or CJK characters leaking into Latin-script translations when absent from source).
 */
export function hasForeignScriptLeak(
  source: string,
  translated: string,
  targetLang: TargetLanguage,
): boolean {
  const cleanSrc = stripMarkupTokens(source);
  const cleanDst = stripMarkupTokens(translated);
  if (!cleanDst) return false;

  const hangulRe = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;
  const kanaRe = /[\u3040-\u309F\u30A0-\u30FF]/;
  const cjkRe = /[\u4E00-\u9FFF]/;

  const leaked = (re: RegExp): boolean => re.test(cleanDst) && !re.test(cleanSrc);

  switch (targetLang) {
    case 'ko':
      return leaked(kanaRe) || leaked(cjkRe);
    case 'ja':
      return leaked(hangulRe);
    case 'zh-CN':
    case 'zh-TW':
      return leaked(hangulRe) || leaked(kanaRe);
    default:
      // Non-CJK target languages (en, es, fr, de, pt, it, ru, vi, th, id, ar, hi)
      return leaked(hangulRe) || leaked(kanaRe) || leaked(cjkRe);
  }
}

function stripDuplicateIds(el: HTMLElement): void {
  if (el.hasAttribute('id')) {
    el.removeAttribute('id');
  }
  const withIds = el.querySelectorAll?.('[id]');
  if (withIds) {
    for (const node of Array.from(withIds)) {
      node.removeAttribute('id');
    }
  }
}

function isOpaqueInlineElement(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  return (
    OPAQUE_INLINE_TAGS.has(tag) ||
    el.getAttribute('translate') === 'no' ||
    el.classList.contains('notranslate')
  );
}

const VISUAL_STYLE_PROPS = [
  'fontWeight',
  'fontStyle',
  'color',
  'backgroundColor',
  'textDecorationLine',
  'fontFamily',
  'fontSize',
  'verticalAlign',
  'textTransform',
] as const;

function safeComputedStyle(el: Element): CSSStyleDeclaration | null {
  if (typeof window === 'undefined' || !window.getComputedStyle) return null;
  try {
    return window.getComputedStyle(el);
  } catch {
    return null;
  }
}

/**
 * True when an element (typically `<span>`) renders visibly different from its parent (bold, color,
 * background badge, font, etc.). Purely structural wrapper spans (React/Tailwind layout wrappers with
 * classes but identical typography) return false so they stay transparent and LLMs receive fewer tags.
 */
function isVisuallyDistinctFromParent(el: HTMLElement): boolean {
  if (el.getAttribute('style')) return true;
  const parent = el.parentElement;
  const cs = safeComputedStyle(el);
  const ps = parent ? safeComputedStyle(parent) : null;
  if (!cs || !ps) {
    // Non-layout environments (unit tests): fall back to explicit class presence
    return Boolean(el.className);
  }
  for (const prop of VISUAL_STYLE_PROPS) {
    const a = String(cs[prop] ?? '');
    const b = String(ps[prop] ?? '');
    if (a === b) continue;
    if (prop === 'backgroundColor' && (a === 'rgba(0, 0, 0, 0)' || a === 'transparent')) continue;
    // Tiny subpixel font-size differences are layout noise, not emphasis
    if (prop === 'fontSize' && Math.abs(Number.parseFloat(a) - Number.parseFloat(b)) < 0.5) continue;
    return true;
  }
  return false;
}

/** Shadow host whose shadow tree does NOT project light-DOM children (no `<slot>`). */
export function rendersOwnShadowContent(el: HTMLElement): boolean {
  const sr = el.shadowRoot;
  if (!sr) return false;
  try {
    return !sr.querySelector('slot');
  } catch {
    return true;
  }
}

function hasStyledOrInteractiveAttrs(el: HTMLElement): boolean {
  if (el.getAttribute('title') || el.getAttribute('role') || el.hasAttribute('tabindex')) {
    return true;
  }
  return isVisuallyDistinctFromParent(el);
}

/**
 * Detects visually hidden helpers inside a run (`display:none` tooltips/popovers, `visibility:hidden`,
 * screen-reader-only `.sr-only` clips) so they are neither sent to the LLM nor duplicated/revealed.
 */
export function isHiddenInlineHelper(el: HTMLElement): boolean {
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return true;
  if (el.hasAttribute('popover')) return true;
  const cs = safeComputedStyle(el);
  if (!cs) return false;
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
  if (cs.position === 'absolute' || cs.position === 'fixed') {
    const clip = cs.clip ?? '';
    const clipPath = cs.clipPath ?? '';
    if (/rect\(\s*0(px)?[ ,]+0(px)?[ ,]+0(px)?[ ,]+0(px)?\s*\)/.test(clip) || /inset\(\s*50%/.test(clipPath)) {
      return true;
    }
    try {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1 && cs.overflow === 'hidden') return true;
    } catch {
      // ignore
    }
  }
  return false;
}

function containsRichInlineDescendant(el: HTMLElement): boolean {
  for (const child of Array.from(el.children)) {
    const childEl = child as HTMLElement;
    const tag = childEl.tagName.toUpperCase();
    if (IGNORED_INLINE_TAGS.has(tag)) continue;
    if (
      isOpaqueInlineElement(childEl) ||
      WRAPPABLE_INLINE_TAGS.has(tag) ||
      (tag === 'SPAN' && hasStyledOrInteractiveAttrs(childEl)) ||
      containsRichInlineDescendant(childEl)
    ) {
      return true;
    }
  }
  return false;
}

function isSlotWorthyInline(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  if (WRAPPABLE_INLINE_TAGS.has(tag)) return true;
  if (tag === 'SPAN' || tag === 'LABEL') {
    if (hasStyledOrInteractiveAttrs(el)) return true;
    // Promote unstyled <span> that wraps child <a>/<strong>/<code> so live parent-child ownership stays exact
    if (containsRichInlineDescendant(el)) return true;
  }
  return false;
}

/**
 * Coalesces single-child inline wrapper chains (e.g. `<span class="a"><span class="b">Hi</span></span>`
 * or `<strong><em>here</em></strong>`) into one `<tN>` placeholder so LLMs receive minimal tags
 * while preserving the entire live nested wrapper chain in the DOM.
 */
function coalesceSingleInlineChain(el: HTMLElement): HTMLElement {
  let cur = el;
  while (cur.childNodes.length === 1 && cur.firstChild?.nodeType === Node.ELEMENT_NODE) {
    const only = cur.firstChild as HTMLElement;
    const tag = only.tagName.toUpperCase();
    if (IGNORED_INLINE_TAGS.has(tag) || isOpaqueInlineElement(only) || tag === 'BR') break;
    if (tag === 'SPAN' || WRAPPABLE_INLINE_TAGS.has(tag)) {
      cur = only;
    } else {
      break;
    }
  }
  return cur;
}

const BILINGUAL_KEEP_ATTRS = new Set(['href', 'title', 'lang', 'dir', 'target', 'rel', 'datetime']);

/**
 * Strips site classes / inline styles / ARIA / data attributes from Bilingual clones so buttons, badges,
 * counters and layout wrappers are never visually duplicated inside `<ownread-tr>`; keeps semantics
 * (link href, emphasis tags) and lets typography inherit from the translation container.
 */
function sanitizeBilingualClone(el: HTMLElement): void {
  for (const attr of Array.from(el.attributes)) {
    if (!BILINGUAL_KEEP_ATTRS.has(attr.name)) el.removeAttribute(attr.name);
  }
}

/**
 * Clones a coalesced wrapper chain shallowly (outermost -> innermost `contentHost`),
 * keeping only semantic tags/attributes, for clean Bilingual rendering inside `<ownread-tr>`.
 */
function cloneInlineChainForBilingual(
  outerEl: HTMLElement,
  contentHost: HTMLElement,
): { outerClone: HTMLElement; innerClone: HTMLElement } {
  const chain: HTMLElement[] = [];
  let cur: HTMLElement | null = contentHost;
  while (cur) {
    chain.unshift(cur);
    if (cur === outerEl) break;
    cur = cur.parentElement;
  }

  let outerClone: HTMLElement | null = null;
  let prevClone: HTMLElement | null = null;
  for (const node of chain) {
    const shallow = node.cloneNode(false) as HTMLElement;
    sanitizeBilingualClone(shallow);
    if (!outerClone) {
      outerClone = shallow;
    } else if (prevClone) {
      prevClone.appendChild(shallow);
    }
    prevClone = shallow;
  }

  return {
    outerClone: outerClone!,
    innerClone: prevClone!,
  };
}

/**
 * Serializes a contiguous slice of inline nodes inside `parent` into deterministic Pre-Order XML
 * placeholders (`<t0>...</t0>`, `<c1/>`), capturing live DOM slot references & original text/child
 * snapshots for zero-reparent in-place Replace mode AND ID-stripped clones for Bilingual mode.
 */
export function serializeNodesMarkup(
  parent: HTMLElement,
  nodes: ChildNode[],
): SerializedBlock {
  const inlineElements = new Map<number, HTMLElement>();
  const opaqueElements = new Map<number, HTMLElement>();
  const inlineSlots = new Map<number, LiveInlineSlot>();
  const opaqueSlots = new Map<number, LiveOpaqueSlot>();
  const origTextValues = new Map<Text, string>();
  const touchedContainers = new Set<Node>([parent]);
  let hasBr = false;
  let nextIdx = 0;

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      const tn = node as Text;
      origTextValues.set(tn, tn.nodeValue ?? '');
      return tn.nodeValue ?? '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (
      IGNORED_INLINE_TAGS.has(tag) ||
      el.hasAttribute('data-cl-translation') ||
      el.hasAttribute('data-cl-root') ||
      tag === 'OWNREAD-TR' ||
      tag === 'OWNREAD-DOT'
    ) {
      return '';
    }

    if (tag === 'BR') {
      hasBr = true;
      return '\n';
    }

    // Hidden tooltips / popovers / sr-only helpers: leave untouched, never send or reveal
    if (isHiddenInlineHelper(el)) {
      return '';
    }

    // Inline custom elements rendering their own Shadow DOM without <slot> (e.g. <faceplate-number> that
    // prints from attributes): their light-DOM text is not what users see, so keep them verbatim.
    if (isOpaqueInlineElement(el) || rendersOwnShadowContent(el)) {
      const idx = nextIdx++;
      const opaqueClone = el.cloneNode(true) as HTMLElement;
      stripDuplicateIds(opaqueClone);
      opaqueElements.set(idx, opaqueClone);
      opaqueSlots.set(idx, {
        id: idx,
        liveEl: el,
        isMedia: MEDIA_OPAQUE_TAGS.has(tag),
      });
      return `<c${idx}/>`;
    }

    if (isSlotWorthyInline(el)) {
      const contentHost = coalesceSingleInlineChain(el);
      // Reserve ID in PRE-ORDER so outer parent always gets a lower <tN> than inner child!
      const idx = nextIdx++;
      touchedContainers.add(contentHost);
      const inner = Array.from(contentHost.childNodes).map(walk).join('');
      if (!inner.trim()) {
        return inner;
      }
      const shallowClone = el.cloneNode(false) as HTMLElement;
      shallowClone.removeAttribute('id');
      inlineElements.set(idx, shallowClone);
      inlineSlots.set(idx, { id: idx, liveEl: el, contentHost });
      return `<t${idx}>${inner}</t${idx}>`;
    }

    // Transparent unstyled wrapper (e.g. bare <span>word</span>, <font>, <bdi>, layout-only custom tags).
    // If it wraps other live slots (<a>, <code>, icons), promote it to a slot so every live element keeps
    // its exact parent during in-place Replace (otherwise reparenting validation must reject the run).
    const reservedIdx = nextIdx++;
    touchedContainers.add(el);
    const innerTransparent = Array.from(el.childNodes).map(walk).join('');
    if (/<[tc]\d+/.test(innerTransparent) && innerTransparent.trim()) {
      // Coalesce `<span><a>Title</a></span>` into ONE placeholder (live chain span -> a) instead of nesting
      const single = innerTransparent.match(/^(\s*)<t(\d+)>([\s\S]*)<\/t\2>(\s*)$/);
      if (single) {
        const innerId = Number(single[2]);
        const innerSlot = inlineSlots.get(innerId);
        const meaningfulKids = Array.from(el.childNodes).filter(
          (n) => !(n.nodeType === Node.TEXT_NODE && !(n.nodeValue ?? '').trim()),
        );
        if (
          innerSlot &&
          innerSlot.liveEl.parentNode === el &&
          meaningfulKids.length === 1 &&
          meaningfulKids[0] === innerSlot.liveEl
        ) {
          inlineSlots.delete(innerId);
          inlineElements.delete(innerId);
          const outerClone = el.cloneNode(false) as HTMLElement;
          outerClone.removeAttribute('id');
          inlineElements.set(reservedIdx, outerClone);
          inlineSlots.set(reservedIdx, {
            id: reservedIdx,
            liveEl: el,
            contentHost: innerSlot.contentHost,
          });
          return `${single[1]}<t${reservedIdx}>${single[3]}</t${reservedIdx}>${single[4]}`;
        }
      }
      const shallowClone = el.cloneNode(false) as HTMLElement;
      shallowClone.removeAttribute('id');
      inlineElements.set(reservedIdx, shallowClone);
      inlineSlots.set(reservedIdx, { id: reservedIdx, liveEl: el, contentHost: el });
      return `<t${reservedIdx}>${innerTransparent}</t${reservedIdx}>`;
    }
    return innerTransparent;
  }

  function walkPlain(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (
      IGNORED_INLINE_TAGS.has(tag) ||
      el.hasAttribute('data-cl-translation') ||
      el.hasAttribute('data-cl-root') ||
      tag === 'OWNREAD-TR' ||
      tag === 'OWNREAD-DOT' ||
      isHiddenInlineHelper(el)
    ) {
      return '';
    }
    if (tag === 'BR') return ' ';
    if (rendersOwnShadowContent(el)) return ' ';
    return Array.from(el.childNodes).map(walkPlain).join('');
  }

  const rawMarked = nodes.map(walk).join('');
  const markedText = rawMarked.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const plainText = nodes.map(walkPlain).join('').replace(/\s+/g, ' ').trim();

  const origContainerChildren: ContainerChildSnapshot[] = Array.from(touchedContainers).map(
    (container) => ({
      parent: container,
      children: Array.from(container.childNodes),
    }),
  );

  return {
    markedText,
    plainText,
    inlineElements,
    opaqueElements,
    inlineSlots,
    opaqueSlots,
    origTextValues,
    origContainerChildren,
    hasBr,
  };
}

/**
 * Convenience wrapper serializing all direct childNodes of a single block element.
 */
export function serializeBlockMarkup(element: HTMLElement): SerializedBlock {
  return serializeNodesMarkup(element, Array.from(element.childNodes));
}

/**
 * Parses translated text containing `<tN>...</tN>` / `<cN/>` (or legacy `[[tN]]`) placeholders
 * into a structured AST for safe live-DOM reconciliation and XSS-safe Bilingual rendering.
 */
export function parseTranslatedAst(translatedMarkedText: string): TranslatedAstNode[] {
  const root: TranslatedAstNode[] = [];
  const stack: Array<{ id: number; children: TranslatedAstNode[] }> = [{ id: -1, children: root }];
  const tokenRegex =
    /(?:<(t)(\d+)>|<(\/t)(\d+)>|<(c)(\d+)\/?>|\[\[(t)(\d+)\]\]|\[\[(\/t)(\d+)\]\]|\[\[(c)(\d+)\]\])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(translatedMarkedText)) !== null) {
    if (match.index > lastIndex) {
      stack[stack.length - 1]!.children.push({
        kind: 'text',
        text: translatedMarkedText.slice(lastIndex, match.index),
      });
    }
    lastIndex = tokenRegex.lastIndex;

    const openIdStr = match[2] ?? match[8];
    const closeIdStr = match[4] ?? match[10];
    const opaqueIdStr = match[6] ?? match[12];

    if (openIdStr !== undefined) {
      const id = Number(openIdStr);
      const node: TranslatedAstNode = { kind: 'slot', id, children: [] };
      stack[stack.length - 1]!.children.push(node);
      stack.push({ id, children: node.children });
    } else if (closeIdStr !== undefined) {
      const id = Number(closeIdStr);
      const revIdx = [...stack].reverse().findIndex((s) => s.id === id);
      if (revIdx !== -1) {
        const targetIndex = stack.length - 1 - revIdx;
        if (targetIndex > 0) {
          stack.splice(targetIndex);
        }
      }
    } else if (opaqueIdStr !== undefined) {
      stack[stack.length - 1]!.children.push({
        kind: 'opaque',
        id: Number(opaqueIdStr),
      });
    }
  }

  if (lastIndex < translatedMarkedText.length) {
    stack[stack.length - 1]!.children.push({
      kind: 'text',
      text: translatedMarkedText.slice(lastIndex),
    });
  }

  return root;
}

/**
 * Validates before live Replace DOM mutation that:
 * 1. Every original live `<tN>` and `<cN/>` appears exactly once (zero orphaned/deleted live elements!)
 * 2. Every `<tN>` / `<cN/>` remains inside its exact original parent container (zero cross-parent
 *    reparenting and zero inverted-nesting `HierarchyRequestError` cycles).
 */
export function validateLiveReplaceAst(
  rootContainer: Node,
  ast: TranslatedAstNode[],
  serialized: SerializedBlock,
): boolean {
  const seenT = new Set<number>();
  const seenC = new Set<number>();

  const check = (container: Node, nodes: TranslatedAstNode[]): boolean => {
    for (const item of nodes) {
      if (item.kind === 'slot') {
        if (seenT.has(item.id)) return false;
        const slot = serialized.inlineSlots.get(item.id);
        if (!slot) return false;
        if (slot.liveEl.parentNode !== container || slot.liveEl.contains(container)) return false;
        seenT.add(item.id);
        if (!check(slot.contentHost, item.children)) return false;
      } else if (item.kind === 'opaque') {
        if (seenC.has(item.id)) return false;
        const op = serialized.opaqueSlots.get(item.id);
        if (!op) return false;
        if (op.liveEl.parentNode !== container || op.liveEl.contains(container)) return false;
        seenC.add(item.id);
      }
    }
    return true;
  };

  if (!check(rootContainer, ast)) return false;
  if (seenT.size !== serialized.inlineSlots.size) return false;
  if (seenC.size !== serialized.opaqueSlots.size) return false;
  return true;
}

/**
 * Reconstructs a safe DocumentFragment from translated text containing <tN>...</tN> / <cN/>
 * placeholders. Never parses untrusted HTML strings — strictly creates text nodes and clones
 * original DOM elements (100% XSS-safe). When `options.skipMedia` is true (Bilingual mode),
 * visual `<svg>`/`<img>` opaques are omitted so icons/images are never duplicated.
 */
export function deserializeBlockMarkup(
  translatedMarkedText: string,
  serialized: SerializedBlock,
  doc: Document = document,
  options?: { skipMedia?: boolean },
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  const ast = parseTranslatedAst(translatedMarkedText);
  const skipMedia = options?.skipMedia ?? false;

  const appendText = (target: Node, text: string) => {
    if (!text) return;
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      if (line) target.appendChild(doc.createTextNode(line));
      if (idx < lines.length - 1) {
        target.appendChild(doc.createElement('br'));
      }
    });
  };

  const renderNodes = (target: Node, nodes: TranslatedAstNode[]) => {
    for (const item of nodes) {
      if (item.kind === 'text') {
        appendText(target, item.text);
      } else if (item.kind === 'slot') {
        const liveSlot = serialized.inlineSlots?.get(item.id);
        if (liveSlot) {
          const { outerClone, innerClone } = cloneInlineChainForBilingual(
            liveSlot.liveEl,
            liveSlot.contentHost,
          );
          renderNodes(innerClone, item.children);
          target.appendChild(outerClone);
        } else {
          const template = serialized.inlineElements.get(item.id);
          if (template) {
            const clone = template.cloneNode(false) as HTMLElement;
            sanitizeBilingualClone(clone);
            renderNodes(clone, item.children);
            target.appendChild(clone);
          } else {
            renderNodes(target, item.children);
          }
        }
      } else if (item.kind === 'opaque') {
        const liveOp = serialized.opaqueSlots?.get(item.id);
        if (skipMedia && liveOp?.isMedia) {
          continue;
        }
        const template = serialized.opaqueElements.get(item.id);
        if (template) {
          target.appendChild(template.cloneNode(true));
        }
      }
    }
  };

  renderNodes(fragment, ast);
  return fragment;
}
