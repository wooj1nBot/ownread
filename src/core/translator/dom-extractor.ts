import type { TargetLanguage } from '../types';
import {
  isHiddenInlineHelper,
  serializeNodesMarkup,
  type SerializedBlock,
} from './inline-markup';

export interface ExtractedBlock {
  id: string;
  element: HTMLElement;
  /** Exact contiguous inline ChildNodes belonging to this run inside `element` */
  nodes: ChildNode[];
  serialized: SerializedBlock;
  /** True for tight UI slots (nowrap, ellipsis, fixed height, buttons) where Bilingual auto-degrades to safe Replace */
  tightLayout: boolean;
  /** True for headings, table cells, centered/right-aligned or narrow boxes (renders clean bilingual without left bar) */
  cleanVisual: boolean;
  /** True when the block uses `-webkit-line-clamp` without a rigid pixel height (safe to unclamp in bilingual) */
  shouldUnclamp: boolean;
  /** Element whose `-webkit-line-clamp` must be released in Bilingual mode (self or clamp-only ancestor) */
  unclampEl?: HTMLElement;
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'CANVAS',
  'MATH',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'OPTGROUP',
  'DATALIST',
  'IFRAME',
  'AUDIO',
  'VIDEO',
  'OBJECT',
  'EMBED',
  'HEAD',
  'META',
  'LINK',
  'BR',
  'HR',
  'IMG',
  'PICTURE',
  'SOURCE',
  'WBR',
]);

const BLOCK_LEVEL_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIALOG',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HGROUP',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const HEADING_OR_CLEAN_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TD',
  'TH',
  'FIGCAPTION',
  'CAPTION',
  'SUMMARY',
  'DT',
  'LABEL',
]);

const PARAGRAPH_LIKE_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'DD',
  'FIGCAPTION',
  'TD',
  'TH',
]);

const READER_CHROME_TAGS = new Set(['NAV', 'FOOTER', 'ASIDE']);
const READER_CHROME_ROLES = new Set([
  'navigation',
  'contentinfo',
  'complementary',
  'menubar',
  'menu',
  'toolbar',
  'tablist',
]);

const TIGHT_UI_ROLES = new Set([
  'button',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'switch',
]);

const MIN_TEXT_LENGTH = 2;
const MAX_SINGLE_BLOCK_LENGTH = 3_500;

export function getStyleValue(el: HTMLElement, prop: keyof CSSStyleDeclaration): string {
  const inlineVal = el.style ? String(el.style[prop] ?? '').trim().toLowerCase() : '';
  if (inlineVal) return inlineVal;
  if (typeof window === 'undefined' || !window.getComputedStyle) return '';
  try {
    return String(window.getComputedStyle(el)[prop] ?? '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export function getComputedDisplay(el: HTMLElement): string {
  return getStyleValue(el, 'display');
}

export function isBlockElement(el: HTMLElement): boolean {
  const disp = getComputedDisplay(el);
  if (disp) {
    if (disp === 'inline' || disp === 'contents') return false;
    if (
      disp === 'block' ||
      disp === 'list-item' ||
      disp === 'flex' ||
      disp === 'grid' ||
      disp === 'table' ||
      disp === 'table-row' ||
      disp === 'table-row-group' ||
      disp === 'table-header-group' ||
      disp === 'table-footer-group' ||
      disp === 'table-cell' ||
      disp === 'flow-root' ||
      disp === '-webkit-box'
    ) {
      return true;
    }
  }
  return BLOCK_LEVEL_TAGS.has(el.tagName.toUpperCase());
}

export function isFlexOrGridLayout(el: HTMLElement): { isFlexRow: boolean; isGrid: boolean; isFlex: boolean } {
  const disp = getComputedDisplay(el);
  if (disp === 'grid' || disp === 'inline-grid') {
    return { isFlexRow: false, isGrid: true, isFlex: false };
  }
  if (disp === 'flex' || disp === 'inline-flex') {
    const dir = getStyleValue(el, 'flexDirection') || 'row';
    return { isFlexRow: !dir.startsWith('column'), isGrid: false, isFlex: true };
  }
  return { isFlexRow: false, isGrid: false, isFlex: false };
}

function getLineClampCount(el: HTMLElement): number {
  const raw =
    getStyleValue(el, 'webkitLineClamp' as keyof CSSStyleDeclaration) ||
    getStyleValue(el, 'lineClamp' as keyof CSSStyleDeclaration);
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const CONTROL_SELECTOR =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], summary';

function isSingleLineBox(el: HTMLElement): boolean {
  try {
    const h = el.clientHeight;
    if (!h) return false;
    const cs = window.getComputedStyle(el);
    let lh = Number.parseFloat(cs.lineHeight);
    if (!Number.isFinite(lh)) lh = Number.parseFloat(cs.fontSize) * 1.25;
    return Number.isFinite(lh) && lh > 0 && h <= lh * 1.6;
  } catch {
    return false;
  }
}

export function classifyBlockLayout(
  el: HTMLElement,
  plainTextLength: number,
  runNodes?: ChildNode[],
): { tightLayout: boolean; cleanVisual: boolean; shouldUnclamp: boolean; unclampEl?: HTMLElement } {
  const tag = el.tagName.toUpperCase();
  const role = el.getAttribute('role')?.trim().toLowerCase() ?? '';
  const disp = getComputedDisplay(el);
  const ws = getStyleValue(el, 'whiteSpace');
  const to = getStyleValue(el, 'textOverflow');
  const ov = getStyleValue(el, 'overflow') || getStyleValue(el, 'overflowY');
  // NOTE: computed `height` is ALWAYS a resolved pixel value in real browsers, so only the authored
  // inline height and computed `max-height` (which stays `none` unless authored) are trustworthy.
  const inlineH = el.style ? String(el.style.height ?? '').trim().toLowerCase() : '';
  const maxH = getStyleValue(el, 'maxHeight');
  const align = getStyleValue(el, 'textAlign');
  const clampCount = getLineClampCount(el);

  const hasExplicitHeight = Boolean(
    (inlineH && inlineH !== 'auto' && !inlineH.includes('content')) ||
      (maxH && maxH !== 'none'),
  );
  const shouldUnclampSelf = clampCount > 0 && !hasExplicitHeight;
  const clipsOverflow = ov === 'hidden' || ov === 'clip';

  // Ancestor clipping (Reddit `.line-clamp-3 > p`, card previews with max-height): a translation
  // appended inside would be cut off, so release a clamp-only ancestor or swap text in place.
  let unclampEl: HTMLElement | undefined = shouldUnclampSelf ? el : undefined;
  let ancestorClips = false;
  {
    let anc: HTMLElement | null = el.parentElement;
    for (let depth = 0; anc && depth < 3; depth++) {
      const ancClamp = getLineClampCount(anc);
      const ancMaxH = getStyleValue(anc, 'maxHeight');
      const ancOv = getStyleValue(anc, 'overflow') || getStyleValue(anc, 'overflowY');
      const ancInlineH = anc.style ? String(anc.style.height ?? '').trim() : '';
      const ancFixed = (ancMaxH && ancMaxH !== 'none') || (ancInlineH && ancInlineH !== 'auto');
      if (ancClamp > 0) {
        if (ancFixed) ancestorClips = true;
        else unclampEl ??= anc;
        break;
      }
      if ((ancOv === 'hidden' || ancOv === 'clip') && ancFixed) {
        ancestorClips = true;
        break;
      }
      anc = anc.parentElement;
    }
  }
  const shouldUnclamp = Boolean(unclampEl);

  // Layout parent (slotted elements are laid out by their <slot>'s parent inside the Shadow tree)
  const layoutParent = (el.assignedSlot?.parentElement ?? el.parentElement) as HTMLElement | null;
  const parentLayout = layoutParent ? isFlexOrGridLayout(layoutParent) : null;
  const isShortFlexRowItem =
    Boolean(parentLayout && (parentLayout.isFlexRow || parentLayout.isGrid)) &&
    !PARAGRAPH_LIKE_TAGS.has(tag) &&
    plainTextLength < 40;

  let tightLayout = false;
  if (tag === 'BUTTON' || TIGHT_UI_ROLES.has(role) || el.closest(CONTROL_SELECTOR)) {
    tightLayout = true;
  } else if (ws === 'nowrap' || ws === 'pre' || to === 'ellipsis') {
    tightLayout = true;
  } else if (ancestorClips) {
    tightLayout = true;
  } else if (isShortFlexRowItem) {
    // Short meta text inside a horizontal row ("opened 4h ago", badges, credit bars): stacking a
    // translation underneath would break row alignment, so swap in place.
    tightLayout = true;
  } else if (plainTextLength < 20 && !/^H[1-6]$/.test(tag)) {
    // Tiny labels (sidebar links "Readme", bylines, chips): a stacked second line doubles their height
    // for no reading benefit, so swap in place even in Bilingual mode.
    tightLayout = true;
  } else if (clipsOverflow && clampCount === 0 && (hasExplicitHeight || isSingleLineBox(el))) {
    tightLayout = true;
  } else if (
    (disp === 'inline-flex' || (disp === 'flex' && isFlexOrGridLayout(el).isFlexRow)) &&
    plainTextLength < 36
  ) {
    tightLayout = true;
  } else if (disp === 'flex' || disp === 'inline-flex' || disp === 'grid' || disp === 'inline-grid') {
    // Direct text inside a flex/grid container is an anonymous item: a new <ownread-tr> would become an
    // extra flex item / grid cell and break the row, so swap text in place instead.
    tightLayout = true;
  } else if (el.shadowRoot) {
    // Un-slotted light-DOM children of a Shadow host are never rendered
    tightLayout = true;
  } else if (runNodes && runNodes.length === 1 && runNodes[0]!.nodeType === Node.ELEMENT_NODE) {
    // Run made of a single control-like inline element (icon button, badge link)
    const only = runNodes[0] as HTMLElement;
    if (only.matches?.(CONTROL_SELECTOR) || getStyleValue(only, 'whiteSpace') === 'nowrap') {
      tightLayout = true;
    }
  }

  let rectWidth = 0;
  try {
    rectWidth = el.getBoundingClientRect().width;
  } catch {
    rectWidth = 0;
  }

  const cleanVisual =
    HEADING_OR_CLEAN_TAGS.has(tag) ||
    align === 'center' ||
    align === 'right' ||
    align === 'end' ||
    plainTextLength < 28 ||
    (rectWidth > 0 && rectWidth < 220);

  return { tightLayout, cleanVisual, shouldUnclamp, unclampEl };
}

function isEditableAttr(el: HTMLElement): boolean {
  if (el.isContentEditable) return true;
  const ce = el.getAttribute('contenteditable');
  return ce === '' || ce === 'true' || ce === 'plaintext-only';
}

function isStickyTopChrome(el: HTMLElement): boolean {
  const pos = getStyleValue(el, 'position');
  if (pos !== 'fixed' && pos !== 'sticky') return false;
  try {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && rect.height <= 110 && rect.top <= 40) {
      return true;
    }
  } catch {
    // Ignore in non-layout environments
  }
  return false;
}

export function shouldSkipElement(el: HTMLElement, readerFocusMode = false): boolean {
  const upperTag = el.tagName.toUpperCase();
  if (SKIP_TAGS.has(upperTag)) return true;
  if (upperTag === 'OWNREAD-TR' || upperTag === 'OWNREAD-DOT') return true;
  if (readerFocusMode) {
    if (READER_CHROME_TAGS.has(upperTag)) return true;
    const role = el.getAttribute('role')?.trim().toLowerCase();
    if (role && READER_CHROME_ROLES.has(role)) return true;
    if (upperTag === 'HEADER' && isStickyTopChrome(el)) return true;
  }
  if (isEditableAttr(el)) return true;
  if (el.getAttribute('translate') === 'no' || el.classList.contains('notranslate')) return true;
  if (
    el.hasAttribute('data-cl-root') ||
    el.hasAttribute('data-cl-translation') ||
    el.hasAttribute('data-cl-orig')
  ) {
    return true;
  }
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return true;
  return false;
}

function isVisuallyHidden(el: HTMLElement): boolean {
  const disp = getComputedDisplay(el);
  if (disp === 'none') return true;
  const vis = getStyleValue(el, 'visibility');
  return vis === 'hidden' || vis === 'collapse';
}

/**
 * Checks if text is non-linguistic (only numbers, URLs, emails, punctuation, or symbols).
 */
export function isNonTranslatableText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < MIN_TEXT_LENGTH) return true;
  if (/^(https?:\/\/|www\.|mailto:)\S+$/i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  const lettersOnly = trimmed.replace(/[\p{P}\p{S}\p{N}\s]+/gu, '');
  if (lettersOnly.length < 2) return true;
  return false;
}

const TRADITIONAL_ONLY_CHARS =
  /[繁體網頁翻譯語言閱讀軟體網路資電點開關機書學國東車長門風馬鳥魚龍龜邊過還進這為與從將對說請謝讓認變實際當經總給統維續線結網處號見觀覺設試話該詳調論識證議護貝財貨責質購費貿贏轉輕載輸辦達運遠適選部郵都配醫釋量針銀錯鍵鏡防響頂項順須預領題額願飛飯館驗高麵黃齊]/g;

const SIMPLIFIED_ONLY_CHARS =
  /[简体网页翻译语言阅读软件网络资电点开关机书学国东车长门风马鸟鱼龙龟边过还进这为与从将对说请谢让认变实际当经总给统维续线结网处号见观觉设试话该详调论识证议护贝财货责质购费贸赢转轻载输办达运远适选部邮都配医释量针银错键镜防响顶项顺须预领题额愿飞饭馆验体面黄齐]/g;

/**
 * Skips paragraphs already written predominantly in the user's target script
 * to avoid wasting API credits on already-readable blocks.
 */
export function isAlreadyTargetLanguage(text: string, targetLang: TargetLanguage): boolean {
  const letters = text.replace(/[\p{P}\p{S}\p{N}\s]+/gu, '');
  if (letters.length === 0) return true;

  if (targetLang === 'ko') {
    const hangul = (letters.match(/[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/g) ?? []).length;
    return hangul / letters.length >= 0.6;
  }

  if (targetLang === 'ja') {
    const kana = (letters.match(/[\u3040-\u309F\u30A0-\u30FF]/g) ?? []).length;
    const cjk = (letters.match(/[\u4E00-\u9FFF]/g) ?? []).length;
    return kana >= 2 && (kana + cjk) / letters.length >= 0.65;
  }

  if (targetLang === 'zh-CN' || targetLang === 'zh-TW') {
    const cjk = (letters.match(/[\u4E00-\u9FFF]/g) ?? []).length;
    const kana = (letters.match(/[\u3040-\u309F\u30A0-\u30FF]/g) ?? []).length;
    if (kana !== 0 || cjk / letters.length < 0.7) return false;
    const tradCount = (letters.match(TRADITIONAL_ONLY_CHARS) ?? []).length;
    const simpCount = (letters.match(SIMPLIFIED_ONLY_CHARS) ?? []).length;
    if (targetLang === 'zh-CN' && tradCount > simpCount) return false;
    if (targetLang === 'zh-TW' && simpCount > tradCount) return false;
    return true;
  }

  if (targetLang === 'ru') {
    const cyrillic = (letters.match(/[\u0400-\u04FF]/g) ?? []).length;
    return cyrillic / letters.length >= 0.65;
  }

  if (targetLang === 'th') {
    const thai = (letters.match(/[\u0E00-\u0E7F]/g) ?? []).length;
    return thai / letters.length >= 0.65;
  }

  if (targetLang === 'ar') {
    const arabic = (letters.match(/[\u0600-\u06FF]/g) ?? []).length;
    return arabic / letters.length >= 0.65;
  }

  if (targetLang === 'hi') {
    const devanagari = (letters.match(/[\u0900-\u097F]/g) ?? []).length;
    return devanagari / letters.length >= 0.65;
  }

  // For Latin-script target languages (en/es/fr/de/pt/it/vi/id), avoid false positives across European languages
  return false;
}

/**
 * Run boundary = anything that establishes its own block box in the rendered layout. Besides
 * block-level `display`, this includes inline / `display: contents` / unknown custom elements
 * (GitHub `<react-app>`, Reddit `<faceplate-tracker>`, card links `<a><h3/><p/></a>`) that WRAP
 * block-level descendants — browsers split those into anonymous block boxes, so merging them into
 * one inline sentence would glue whole page sections together.
 */
function createBoundaryChecker(): (el: HTMLElement) => boolean {
  const cache = new WeakMap<HTMLElement, boolean>();
  const hasBlockDescendant = (el: HTMLElement, depth: number): boolean => {
    if (depth > 24) return false;
    const kids: Element[] = Array.from(el.children);
    if (el.shadowRoot) kids.push(...Array.from(el.shadowRoot.children));
    for (const k of kids) {
      const kid = k as HTMLElement;
      const tag = kid.tagName.toUpperCase();
      if (tag === 'OWNREAD-TR' || tag === 'OWNREAD-DOT' || tag === 'SLOT') continue;
      if (SKIP_TAGS.has(tag) && tag !== 'PRE') continue;
      if (isBoundary(kid, depth + 1)) return true;
    }
    return false;
  };
  const isBoundary = (el: HTMLElement, depth = 0): boolean => {
    const cached = cache.get(el);
    if (cached !== undefined) return cached;
    const tag = el.tagName.toUpperCase();
    let result: boolean;
    if (tag === 'PRE' || tag === 'TABLE' || tag === 'HR') {
      result = true;
    } else if (isBlockElement(el)) {
      result = true;
    } else {
      result = hasBlockDescendant(el, depth);
    }
    cache.set(el, result);
    return result;
  };
  return (el: HTMLElement) => isBoundary(el, 0);
}

let defaultBoundaryChecker: ((el: HTMLElement) => boolean) | null = null;

function isRunBoundaryElement(el: HTMLElement): boolean {
  // Short-lived checker per call site (layout may change between scans)
  defaultBoundaryChecker ??= createBoundaryChecker();
  return defaultBoundaryChecker(el);
}

function resetBoundaryCache(): void {
  defaultBoundaryChecker = createBoundaryChecker();
}

/**
 * Code-like single tokens (file names, paths, versions, handles): `.github/workflows`, `README.md`,
 * `v1.2.0`, `wooj1nBot`, `snake_case`, `camelCase`.
 */
export function isCodeLikeToken(text: string): boolean {
  const t = text.trim();
  if (!t || /\s/.test(t)) return false;
  if (/[._/\\@#:]/.test(t.replace(/[.:!?]$/, ''))) return true;
  if (/\d/.test(t) && /[A-Za-z]/.test(t)) return true;
  if (/[a-z][A-Z]/.test(t)) return true;
  return false;
}

/**
 * Link whose visible single-token text is literally its URL's last path segment
 * (GitHub file/folder rows, usernames, repo names, topic chips): identifiers, not prose.
 */
function isIdentifierLink(nodes: ChildNode[], plainText: string): boolean {
  const t = plainText.trim();
  if (!t || /\s/.test(t)) return false;
  let anchor: HTMLAnchorElement | null = null;
  const meaningful = nodes.filter(
    (n) => !(n.nodeType === Node.TEXT_NODE && !(n.nodeValue ?? '').trim()),
  );
  if (meaningful.length === 1 && meaningful[0]!.nodeType === Node.ELEMENT_NODE) {
    const el = meaningful[0] as HTMLElement;
    anchor = (el.tagName === 'A' ? el : el.querySelector?.('a')) as HTMLAnchorElement | null;
  }
  if (!anchor) {
    const first = meaningful[0];
    const parentA = (first?.parentElement ?? null)?.closest?.('a') as HTMLAnchorElement | null;
    anchor = parentA;
  }
  const href = anchor?.getAttribute('href');
  if (!href) return false;
  try {
    const url = new URL(href, 'https://x.invalid/');
    const segs = url.pathname.split('/').filter(Boolean);
    const last = decodeURIComponent(segs[segs.length - 1] ?? '').toLowerCase();
    return last.length > 0 && last === t.toLowerCase();
  } catch {
    return false;
  }
}

function trimWhitespaceRun(nodes: ChildNode[]): ChildNode[] {
  let start = 0;
  let end = nodes.length - 1;
  while (
    start <= end &&
    nodes[start]!.nodeType === Node.TEXT_NODE &&
    !(nodes[start]!.nodeValue ?? '').trim()
  ) {
    start++;
  }
  while (
    end >= start &&
    nodes[end]!.nodeType === Node.TEXT_NODE &&
    !(nodes[end]!.nodeValue ?? '').trim()
  ) {
    end--;
  }
  return nodes.slice(start, end + 1);
}

let blockCounter = 0;

/**
 * Extracts unified semantic Inline Formatting Context (IFC) runs from a DOM subtree (including
 * Open Shadow DOM web components like Reddit/YouTube):
 * - Unifies deeply nested inline wrappers (`<div><span><span>...</span></span><a>...</a></div>`)
 *   into 1 coherent sentence instead of shattering them into fragments.
 * - Segments mixed block+inline containers (`<li><strong>Step 1:</strong> Install <pre>...</pre></li>`)
 *   so direct text/inline runs are translated without touching child blocks or leaving untranslated text.
 * - Respects Flexbox horizontal rows and CSS Grid cells so translation never alters column/cell counts.
 */
export function extractTranslatableBlocks(
  root: ParentNode | null,
  targetLang: TargetLanguage,
  options?: {
    skipAlreadyMarked?: boolean;
    readerFocusMode?: boolean;
    claimedNodes?: WeakSet<Node>;
  },
): ExtractedBlock[] {
  if (!root) return [];
  const results: ExtractedBlock[] = [];
  const skipMarked = options?.skipAlreadyMarked ?? true;
  const readerFocusMode = options?.readerFocusMode ?? true;
  const claimedNodes = options?.claimedNodes;

  function flushInlineRun(parent: HTMLElement, rawNodes: ChildNode[]): void {
    const slice = trimWhitespaceRun(rawNodes);
    if (slice.length === 0) return;

    if (claimedNodes && slice.some((n) => claimedNodes.has(n))) {
      return;
    }

    if (skipMarked && parent.hasAttribute('data-cl-block-id')) {
      // Allow additional independent runs in the same mixed container, but never re-extract
      // nodes already owned by a rendered run (tracked via claimedNodes by the controller)
      if (!claimedNodes) return;
    }

    const serialized = serializeNodesMarkup(parent, slice);
    // Translatable prose must exist OUTSIDE opaque <cN/> slots (a lone <code>/<kbd>/icon run costs tokens for nothing)
    const proseOutsideOpaque = serialized.markedText.replace(/<\/?[tc]\d+\/?>/g, ' ');
    if (
      serialized.plainText.length <= MAX_SINGLE_BLOCK_LENGTH &&
      !isNonTranslatableText(serialized.plainText) &&
      !isNonTranslatableText(proseOutsideOpaque) &&
      !isCodeLikeToken(serialized.plainText) &&
      !isIdentifierLink(slice, serialized.plainText) &&
      !isAlreadyTargetLanguage(serialized.plainText, targetLang)
    ) {
      const { tightLayout, cleanVisual, shouldUnclamp, unclampEl } = classifyBlockLayout(
        parent,
        serialized.plainText.length,
        slice,
      );
      const id = `cl-${++blockCounter}`;
      results.push({
        id,
        element: parent,
        nodes: slice,
        serialized,
        tightLayout,
        cleanVisual,
        shouldUnclamp,
        unclampEl,
      });
    }
  }

  function traverse(node: Node): void {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;

    if (shouldSkipElement(el, readerFocusMode)) return;
    if (isVisuallyHidden(el)) return;

    // Traverse Open Shadow DOM (skipping OwnRead's own overlay shadow root)
    if (el.shadowRoot && !el.hasAttribute('data-cl-root')) {
      for (const shadowChild of Array.from(el.shadowRoot.children)) {
        traverse(shadowChild);
      }
    }

    const elChildren = Array.from(el.children) as HTMLElement[];
    const childNodes = Array.from(el.childNodes);
    const { isFlex, isGrid } = isFlexOrGridLayout(el);

    // Flex / Grid container: every element child is a blockified, independent layout item/cell
    // (regardless of count or direction). Direct text becomes anonymous items (swapped in place).
    if (isFlex || isGrid) {
      let currentRun: ChildNode[] = [];
      for (const child of childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const childEl = child as HTMLElement;
          if (isHiddenInlineHelper(childEl) && !isRunBoundaryElement(childEl)) continue;
          flushInlineRun(el, currentRun);
          currentRun = [];
          traverse(child);
        } else {
          currentRun.push(child);
        }
      }
      flushInlineRun(el, currentRun);
      return;
    }

    const hasBoundaryChild = elChildren.some((c) => isRunBoundaryElement(c));

    // Pure Inline Formatting Context (IFC): unify the entire element's inline content as 1 sentence/paragraph
    if (!hasBoundaryChild) {
      if (skipMarked && el.hasAttribute('data-cl-block-id') && !claimedNodes) return;
      flushInlineRun(el, childNodes);
      return;
    }

    // Mixed container (block children + direct text/inline siblings): segment into contiguous inline runs
    // and recursively descend into every block/skipped-boundary child without losing parent text!
    let currentRun: ChildNode[] = [];
    for (const child of childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const childEl = child as HTMLElement;
        const tag = childEl.tagName.toUpperCase();
        if (
          isRunBoundaryElement(childEl) ||
          SKIP_TAGS.has(tag) ||
          shouldSkipElement(childEl, readerFocusMode)
        ) {
          flushInlineRun(el, currentRun);
          currentRun = [];
          if (!SKIP_TAGS.has(tag) && !shouldSkipElement(childEl, readerFocusMode)) {
            traverse(childEl);
          }
        } else {
          currentRun.push(child);
        }
      } else {
        currentRun.push(child);
      }
    }
    flushInlineRun(el, currentRun);
  }

  resetBoundaryCache();
  if (root instanceof HTMLElement) {
    traverse(root);
  } else {
    for (const child of Array.from(root.children)) {
      traverse(child);
    }
  }

  return results;
}

/**
 * Resolves the single best translatable semantic paragraph or inline run under a hovered DOM target
 * (for Hover-to-Translate). Unifies deeply nested spans/links and isolates inline runs inside mixed
 * containers (e.g. `<li>Text <pre>...</pre></li>`) without pulling in child `<pre>`/`<ul>` blocks.
 */
export function extractSingleBlockFromTarget(
  target: EventTarget | null,
  targetLang: TargetLanguage,
): ExtractedBlock | null {
  if (!target || typeof Node === 'undefined') return null;

  let startEl: HTMLElement | null = null;
  if (target instanceof HTMLElement) {
    startEl = target;
  } else if (target instanceof Node && target.parentElement) {
    startEl = target.parentElement;
  }
  if (!startEl) return null;

  if (
    startEl.closest?.(
      '[data-cl-root], input, textarea, select, [contenteditable="true"], [contenteditable=""], pre, code',
    )
  ) {
    return null;
  }

  // Walk up to find the nearest IFC block or mixed container enclosing `startEl`
  let candidateEl: HTMLElement | null = null;
  let mixedRunNodes: ChildNode[] | null = null;
  let cur: HTMLElement | null = startEl;
  let childAnchor: Node = startEl;

  for (let depth = 0; cur && depth < 8; depth++) {
    const tag = cur.tagName.toUpperCase();
    if (tag === 'BODY' || tag === 'HTML') break;
    if (shouldSkipElement(cur, false)) return null;
    if (cur.hasAttribute('data-cl-block-id')) return null;

    if (!isVisuallyHidden(cur) && isBlockElement(cur)) {
      const { isFlexRow, isGrid } = isFlexOrGridLayout(cur);
      const elChildren = Array.from(cur.children) as HTMLElement[];
      const hasBoundary = elChildren.some((c) => isRunBoundaryElement(c));

      if ((isFlexRow || isGrid) && elChildren.length > 1) {
        // Don't merge across multi-cell flex/grid rows; stop here if we already have an inner candidate
        if (candidateEl) break;
        if (childAnchor instanceof HTMLElement && childAnchor !== cur) {
          candidateEl = childAnchor;
          mixedRunNodes = Array.from(childAnchor.childNodes);
        }
        break;
      }

      if (!hasBoundary) {
        candidateEl = cur;
        mixedRunNodes = Array.from(cur.childNodes);
        break;
      }

      // Mixed container: isolate ONLY the contiguous inline run containing `childAnchor`
      const siblings = Array.from(cur.childNodes);
      const anchorIdx = siblings.indexOf(childAnchor as ChildNode);
      if (anchorIdx !== -1) {
        let left = anchorIdx;
        while (left > 0) {
          const prev = siblings[left - 1]!;
          if (prev.nodeType === Node.ELEMENT_NODE && isRunBoundaryElement(prev as HTMLElement)) break;
          left--;
        }
        let right = anchorIdx;
        while (right < siblings.length - 1) {
          const next = siblings[right + 1]!;
          if (next.nodeType === Node.ELEMENT_NODE && isRunBoundaryElement(next as HTMLElement)) break;
          right++;
        }
        const runSlice = trimWhitespaceRun(siblings.slice(left, right + 1));
        if (runSlice.length > 0) {
          candidateEl = cur;
          mixedRunNodes = runSlice;
          break;
        }
      }
      break;
    }

    if (!candidateEl && !isVisuallyHidden(cur) && (cur.textContent?.trim().length ?? 0) >= MIN_TEXT_LENGTH) {
      candidateEl = cur;
      mixedRunNodes = Array.from(cur.childNodes);
    }

    childAnchor = cur;
    cur = cur.parentElement;
  }

  if (!candidateEl || !mixedRunNodes || mixedRunNodes.length === 0) return null;

  const trimmedNodes = trimWhitespaceRun(mixedRunNodes);
  if (trimmedNodes.length === 0) return null;

  const serialized = serializeNodesMarkup(candidateEl, trimmedNodes);
  if (
    serialized.plainText.length > MAX_SINGLE_BLOCK_LENGTH ||
    isNonTranslatableText(serialized.plainText) ||
    isAlreadyTargetLanguage(serialized.plainText, targetLang)
  ) {
    return null;
  }

  const { tightLayout, cleanVisual, shouldUnclamp, unclampEl } = classifyBlockLayout(
    candidateEl,
    serialized.plainText.length,
    trimmedNodes,
  );
  const id = `cl-${++blockCounter}`;
  return {
    id,
    element: candidateEl,
    nodes: trimmedNodes,
    serialized,
    tightLayout,
    cleanVisual,
    shouldUnclamp,
    unclampEl,
  };
}

/**
 * Returns the DOM element that Hover-to-Translate would translate or restore,
 * used to render a brief visual outline hint when holding the hover key.
 */
export function findHoverCandidateElement(
  target: EventTarget | null,
  targetLang: TargetLanguage,
): HTMLElement | null {
  if (!target || typeof Node === 'undefined') return null;
  const startEl =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  if (!startEl) return null;

  const existing = startEl.closest?.('[data-cl-block-id], [data-cl-translation="done"]') as HTMLElement | null;
  if (existing) return existing;

  return extractSingleBlockFromTarget(startEl, targetLang)?.element ?? null;
}

function getVisibleCleanText(el: Element): string {
  let out = '';
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.textContent ?? '';
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      const tag = childEl.tagName.toUpperCase();
      if (
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'TEMPLATE' ||
        tag === 'OWNREAD-TR' ||
        tag === 'OWNREAD-DOT' ||
        childEl.hasAttribute('data-cl-translation') ||
        childEl.hasAttribute('data-cl-root')
      ) {
        continue;
      }
      out += getVisibleCleanText(childEl);
    }
  }
  return out;
}

/**
 * Extracts clean main-body text from the active webpage (including Open Shadow DOM) for 1-click TL;DR.
 * Skips OwnRead translation nodes, nav/footer/aside chrome, scripts, and duplicate lines.
 */
export function extractPageSummaryText(
  root: ParentNode | null = typeof document !== 'undefined' ? document.body : null,
  maxChars = 10_000,
): string {
  if (!root) return '';
  const collect = (readerFocusMode: boolean): string => {
    const pieces: string[] = [];
    const seen = new Set<string>();
    let totalLen = 0;

    function walk(node: Node): void {
      if (totalLen >= maxChars) return;
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as HTMLElement;

      if (shouldSkipElement(el, readerFocusMode)) return;
      if (isVisuallyHidden(el)) return;

      if (el.shadowRoot && !el.hasAttribute('data-cl-root')) {
        for (const sc of Array.from(el.shadowRoot.children)) {
          walk(sc);
        }
      }

      const elChildren = Array.from(el.children) as HTMLElement[];
      const hasBoundary = elChildren.some((c) => isRunBoundaryElement(c));

      if (!hasBoundary) {
        const raw = getVisibleCleanText(el).replace(/\s+/g, ' ').trim();
        if (raw.length >= 12 && !isNonTranslatableText(raw) && !seen.has(raw)) {
          seen.add(raw);
          const remaining = maxChars - totalLen;
          pieces.push(raw.slice(0, remaining));
          totalLen += Math.min(raw.length, remaining) + 2;
        }
        return;
      }

      for (const child of elChildren) {
        walk(child);
      }
    }

    if (root instanceof HTMLElement) {
      walk(root);
    } else {
      for (const child of Array.from(root.children)) {
        walk(child);
      }
    }

    return pieces.join('\n\n');
  };

  const focused = collect(true);
  if (focused.length >= 160) return focused;
  return collect(false);
}
