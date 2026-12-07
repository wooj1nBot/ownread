import type { TargetLanguage } from '../types';
import { serializeBlockMarkup, type SerializedBlock } from './inline-markup';

export interface ExtractedBlock {
  id: string;
  element: HTMLElement;
  serialized: SerializedBlock;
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
]);

const PREFERRED_BLOCK_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'FIGCAPTION',
  'TD',
  'TH',
  'DT',
  'DD',
  'SUMMARY',
  'CAPTION',
  'LABEL',
]);

const CONTAINER_FALLBACK_TAGS = new Set([
  'DIV',
  'ARTICLE',
  'SECTION',
  'MAIN',
  'ASIDE',
  'HEADER',
  'FOOTER',
  'SPAN',
  'A',
]);

const MIN_TEXT_LENGTH = 2;
const MAX_SINGLE_BLOCK_LENGTH = 3_500;

const READER_CHROME_TAGS = new Set(['NAV', 'FOOTER', 'ASIDE']);
const READER_CHROME_ROLES = new Set(['navigation', 'contentinfo', 'complementary']);

export function shouldSkipElement(el: HTMLElement, readerFocusMode = false): boolean {
  const upperTag = el.tagName.toUpperCase();
  if (SKIP_TAGS.has(upperTag)) return true;
  if (readerFocusMode) {
    if (READER_CHROME_TAGS.has(upperTag)) return true;
    const role = el.getAttribute('role')?.trim().toLowerCase();
    if (role && READER_CHROME_ROLES.has(role)) return true;
  }
  if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') return true;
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
  if (typeof window === 'undefined' || !window.getComputedStyle) return false;
  const style = window.getComputedStyle(el);
  return style.display === 'none' || style.visibility === 'hidden';
}

/**
 * Checks if text is non-linguistic (only numbers, URLs, emails, punctuation, or symbols).
 */
export function isNonTranslatableText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < MIN_TEXT_LENGTH) return true;
  // Pure URL or email
  if (/^(https?:\/\/|www\.|mailto:)\S+$/i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  // Pure numbers / dates / currency / punctuation / emoji without letters
  const lettersOnly = trimmed.replace(/[\p{P}\p{S}\p{N}\s]+/gu, '');
  if (lettersOnly.length < 2) return true;
  return false;
}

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
    return kana === 0 && cjk / letters.length >= 0.7;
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

function hasDirectMeaningfulText(el: HTMLElement): boolean {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').trim().length >= MIN_TEXT_LENGTH) {
      return true;
    }
  }
  return false;
}

function containsChildBlockTag(el: HTMLElement): boolean {
  for (const child of Array.from(el.children)) {
    const tag = child.tagName.toUpperCase();
    if (
      PREFERRED_BLOCK_TAGS.has(tag) ||
      tag === 'DIV' ||
      tag === 'ARTICLE' ||
      tag === 'SECTION' ||
      tag === 'UL' ||
      tag === 'OL' ||
      tag === 'TABLE'
    ) {
      return true;
    }
  }
  return false;
}

let blockCounter = 0;

/**
 * Extracts leaf-most semantic text blocks from a DOM subtree without overlapping ancestors,
 * skipping code/inputs/already-translated blocks and already-target-language paragraphs.
 */
export function extractTranslatableBlocks(
  root: ParentNode,
  targetLang: TargetLanguage,
  options?: { skipAlreadyMarked?: boolean; readerFocusMode?: boolean },
): ExtractedBlock[] {
  const results: ExtractedBlock[] = [];
  const skipMarked = options?.skipAlreadyMarked ?? true;
  const readerFocusMode = options?.readerFocusMode ?? true;

  function traverse(node: Node): void {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;

    if (shouldSkipElement(el, readerFocusMode)) return;
    if (skipMarked && el.hasAttribute('data-cl-block-id')) return;
    if (isVisuallyHidden(el)) return;

    const tag = el.tagName.toUpperCase();
    const isPreferred = PREFERRED_BLOCK_TAGS.has(tag);
    const isContainerFallback =
      CONTAINER_FALLBACK_TAGS.has(tag) &&
      !containsChildBlockTag(el) &&
      hasDirectMeaningfulText(el);

    // If a preferred block (like <li>) nests other blocks (like <p> or nested <ul>),
    // only translate it directly if it doesn't wrap child blocks — otherwise descend into children.
    const isLeafPreferred = isPreferred && !containsChildBlockTag(el);

    if (isLeafPreferred || isContainerFallback) {
      const serialized = serializeBlockMarkup(el);
      if (
        serialized.plainText.length <= MAX_SINGLE_BLOCK_LENGTH &&
        !isNonTranslatableText(serialized.plainText) &&
        !isAlreadyTargetLanguage(serialized.plainText, targetLang)
      ) {
        const id = `cl-${++blockCounter}`;
        results.push({ id, element: el, serialized });
        return;
      }
    }

    for (const child of Array.from(el.children)) {
      traverse(child);
    }
  }

  if (root instanceof HTMLElement) {
    traverse(root);
  } else {
    for (const child of Array.from(root.children)) {
      traverse(child);
    }
  }

  return results;
}
