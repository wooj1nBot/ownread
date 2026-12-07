import type { TargetLanguage } from '../types';

export interface SerializedBlock {
  /** Text with XML inline placeholders (<t0>...</t0>, <c1/>) ready to send to an LLM */
  markedText: string;
  /** Plain text without placeholders (for language detection / sliding context) */
  plainText: string;
  /** Saved clones of inline elements keyed by placeholder index */
  inlineElements: Map<number, HTMLElement>;
  /** Saved clones of opaque elements (<code>, <kbd>, etc.) keyed by placeholder index */
  opaqueElements: Map<number, HTMLElement>;
}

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
]);

const OPAQUE_INLINE_TAGS = new Set([
  'CODE',
  'KBD',
  'SAMP',
  'VAR',
  'MATH',
  'SVG',
  'IMG',
  'SUB',
  'SUP',
]);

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
 *   while preserving the translated Korean text inside.
 * - Flags `missingRequiredTags > 0` ONLY when an actual source link/emphasis/code tag was omitted.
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

  return {
    sanitizedText: sanitizedText.replace(/[ \t]{2,}/g, ' ').trim(),
    rawOk: extraTagsStripped === 0 && missingRequiredTags === 0,
    sanitizedOk: missingRequiredTags === 0,
    extraTagsStripped,
    missingRequiredTags,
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

/**
 * Serializes a block element into text with deterministic XML inline placeholders:
 * - Translates text inside <a>, <strong>, <em>, etc. wrapped in <t0>...</t0>
 * - Keeps <code>, <kbd>, <img>, <svg> verbatim as <c1/>
 */
export function serializeBlockMarkup(element: HTMLElement): SerializedBlock {
  const inlineElements = new Map<number, HTMLElement>();
  const opaqueElements = new Map<number, HTMLElement>();
  let nextIdx = 0;

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (el.hasAttribute('data-cl-translation') || el.hasAttribute('data-cl-root')) {
      return '';
    }

    if (tag === 'BR') {
      return '\n';
    }

    if (OPAQUE_INLINE_TAGS.has(tag) || el.getAttribute('translate') === 'no') {
      const idx = nextIdx++;
      opaqueElements.set(idx, el.cloneNode(true) as HTMLElement);
      return `<c${idx}/>`;
    }

    if (WRAPPABLE_INLINE_TAGS.has(tag)) {
      const inner = Array.from(el.childNodes).map(walk).join('');
      if (!inner.trim()) return inner;
      const idx = nextIdx++;
      const shallowClone = el.cloneNode(false) as HTMLElement;
      inlineElements.set(idx, shallowClone);
      return `<t${idx}>${inner}</t${idx}>`;
    }

    // Transparent inline wrappers (<span>, <time>, etc.): traverse children
    return Array.from(el.childNodes).map(walk).join('');
  }

  const rawMarked = Array.from(element.childNodes).map(walk).join('');
  const markedText = rawMarked.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const plainText = (element.textContent ?? '').replace(/\s+/g, ' ').trim();

  return {
    markedText,
    plainText,
    inlineElements,
    opaqueElements,
  };
}

/**
 * Reconstructs a safe DocumentFragment from translated text containing <tN>...</tN> / <cN/>
 * (or legacy [[tN]]...[[/tN]] / [[cN]]) placeholders.
 * Never parses untrusted HTML strings — strictly creates text nodes and clones original DOM elements (100% XSS-safe).
 */
export function deserializeBlockMarkup(
  translatedMarkedText: string,
  serialized: SerializedBlock,
  doc: Document = document,
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  const tokenRegex =
    /(?:<(t)(\d+)>|<(\/t)(\d+)>|<(c)(\d+)\/?>|\[\[(t)(\d+)\]\]|\[\[(\/t)(\d+)\]\]|\[\[(c)(\d+)\]\])/g;

  const stack: Array<{ id: number; node: Node }> = [{ id: -1, node: fragment }];
  let lastIndex = 0;

  const appendText = (text: string) => {
    if (!text) return;
    const target = stack[stack.length - 1]!.node;
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      if (line) target.appendChild(doc.createTextNode(line));
      if (idx < lines.length - 1) {
        target.appendChild(doc.createElement('br'));
      }
    });
  };

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(translatedMarkedText)) !== null) {
    if (match.index > lastIndex) {
      appendText(translatedMarkedText.slice(lastIndex, match.index));
    }
    lastIndex = tokenRegex.lastIndex;

    const openIdStr = match[2] ?? match[8];
    const closeIdStr = match[4] ?? match[10];
    const opaqueIdStr = match[6] ?? match[12];

    if (openIdStr !== undefined) {
      const id = Number(openIdStr);
      const template = serialized.inlineElements.get(id);
      if (template) {
        const clone = template.cloneNode(false) as HTMLElement;
        stack[stack.length - 1]!.node.appendChild(clone);
        stack.push({ id, node: clone });
      }
    } else if (closeIdStr !== undefined) {
      const id = Number(closeIdStr);
      const matchPos = [...stack].reverse().findIndex((s) => s.id === id);
      if (matchPos !== -1) {
        const targetIndex = stack.length - 1 - matchPos;
        if (targetIndex > 0) {
          stack.splice(targetIndex);
        }
      }
    } else if (opaqueIdStr !== undefined) {
      const id = Number(opaqueIdStr);
      const template = serialized.opaqueElements.get(id);
      if (template) {
        stack[stack.length - 1]!.node.appendChild(template.cloneNode(true));
      }
    }
  }

  if (lastIndex < translatedMarkedText.length) {
    appendText(translatedMarkedText.slice(lastIndex));
  }

  return fragment;
}
