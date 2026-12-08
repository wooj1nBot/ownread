import { describe, expect, it } from 'vitest';
import {
  extractTranslatableBlocks,
  isCodeLikeToken,
} from '@/core/translator/dom-extractor';
import { LosslessPageRenderer } from '@/core/translator/renderer';

function mockKo(markedText: string, dropTags = false): string {
  const src = dropTags ? markedText.replace(/<\/?[tc]\d+\/?>/g, '') : markedText;
  return src.replace(/(<[^>]+>)|([^<]+)/g, (_m, tag: string | undefined, txt: string | undefined) => {
    if (tag) return tag;
    return (txt ?? '').replace(/[A-Za-z][A-Za-z0-9'-]*/g, (w) => `한${w.length}`);
  });
}

describe('DOM Engine v2.1 — real-site regressions (GitHub / Reddit)', () => {
  it('descends into inline custom-element app shells instead of merging the whole page into one run', () => {
    document.body.innerHTML = `
      <shreddit-app>
        <my-loader style="display: contents">
          <div class="feed">
            <p id="a">First paragraph about embedded Rust firmware.</p>
            <p id="b">Second paragraph about the storage engine design.</p>
          </div>
        </my-loader>
      </shreddit-app>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'ko', { readerFocusMode: true });
    expect(blocks.map((b) => b.element.id)).toEqual(['a', 'b']);
  });

  it('splits card links wrapping block children (<a><h3/><p/></a>) into separate blocks', () => {
    document.body.innerHTML = `
      <a href="/post/1" id="card"><h3 id="t">How we migrated to Rust</h3><p id="d">A long story about rewriting firmware safely.</p></a>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks.map((b) => b.element.id)).toEqual(['t', 'd']);
  });

  it('Replace mode never leaves original English when the LLM drops all inline tags', () => {
    document.body.innerHTML = `<p id="p">Read the <a href="/docs" id="l">official documentation</a> before upgrading.</p>`;
    const link = document.getElementById('l')!;
    const origHtml = document.body.innerHTML;
    const [block] = extractTranslatableBlocks(document.body, 'ko');
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');
    renderer.markLoading(block!);
    renderer.renderTranslation(block!.id, mockKo(block!.serialized.markedText, true));

    const text = document.getElementById('p')!.textContent ?? '';
    expect(text).not.toMatch(/[A-Za-z]{3,}/);
    expect(text).toContain('한');
    expect(document.querySelector('ownread-tr')).toBeNull();
    expect(link.isConnected).toBe(true);

    renderer.restoreAll();
    expect(document.body.innerHTML).toBe(origHtml);
  });

  it('keeps hidden tooltips / sr-only helpers out of the LLM payload', () => {
    document.body.innerHTML = `
      <p id="p">Notifications <span hidden>You must be signed in to change notification settings</span> are enabled for this repository.</p>
    `;
    const [block] = extractTranslatableBlocks(document.body, 'ko');
    expect(block!.serialized.markedText).not.toContain('signed in');
    expect(block!.serialized.plainText).not.toContain('signed in');
  });

  it('skips code-like identifiers and links whose text is their own URL segment (file rows, usernames)', () => {
    expect(isCodeLikeToken('.github/workflows')).toBe(true);
    expect(isCodeLikeToken('README.md')).toBe(true);
    expect(isCodeLikeToken('wooj1nBot')).toBe(true);
    expect(isCodeLikeToken('Discussion')).toBe(false);
    expect(isCodeLikeToken('Read the docs')).toBe(false);

    document.body.innerHTML = `
      <div class="row"><a href="/owner/repo/tree/main/src" id="f">src</a></div>
      <div class="row"><a href="/owner/repo/blob/main/package.json">package.json</a></div>
      <p id="prose">This repository contains the browser extension source code.</p>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks.map((b) => b.element.id)).toEqual(['prose']);
  });

  it('never inserts <ownread-tr> as an un-slotted light-DOM child of a Shadow host', () => {
    document.body.innerHTML = `<x-post id="host">Short meta text for a post card here</x-post>`;
    const host = document.getElementById('host')!;
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = '<div><slot></slot></div>';

    const [block] = extractTranslatableBlocks(document.body, 'ko');
    expect(block!.element).toBe(host);
    expect(block!.tightLayout).toBe(true);

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    renderer.markLoading(block!);
    renderer.renderTranslation(block!.id, mockKo(block!.serialized.markedText));
    expect(Array.from(host.children).some((c) => c.tagName === 'OWNREAD-TR')).toBe(false);
    expect(host.textContent).toContain('한');
  });

  it('renders a whole-run single link translation INSIDE the live link in Bilingual mode', () => {
    document.body.innerHTML = `<h3 id="h"><a href="/issues/1" class="title" id="a">Compiler bug when rendering nested lists</a></h3>`;
    const a = document.getElementById('a')!;
    const [block] = extractTranslatableBlocks(document.body, 'ko');
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    renderer.markLoading(block!);
    renderer.renderTranslation(block!.id, mockKo(block!.serialized.markedText));
    const tr = document.querySelector('ownread-tr')!;
    expect(tr.parentElement).toBe(a);
    expect(tr.querySelector('a')).toBeNull();
    renderer.restoreAll();
    expect(document.querySelector('ownread-tr')).toBeNull();
  });
});
