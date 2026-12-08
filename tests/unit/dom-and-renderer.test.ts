import { describe, expect, it } from 'vitest';
import {
  extractTranslatableBlocks,
  isAlreadyTargetLanguage,
} from '@/core/translator/dom-extractor';
import {
  deserializeBlockMarkup,
  hasForeignScriptLeak,
  sanitizeTranslatedMarkup,
  serializeBlockMarkup,
} from '@/core/translator/inline-markup';
import { LosslessPageRenderer } from '@/core/translator/renderer';

describe('XML inline markup preservation, 0-cost sanitizer & XSS safety', () => {
  it('preserves links, emphasis, and opaque code tags verbatim with XML <t0>/<c1/> tokens', () => {
    const p = document.createElement('p');
    p.innerHTML =
      'Read the <a href="https://example.com" target="_blank">official docs</a> and run <code>npm test</code>.';

    const serialized = serializeBlockMarkup(p);
    expect(serialized.markedText).toBe('Read the <t0>official docs</t0> and run <c1/>.');

    const frag = deserializeBlockMarkup(
      '<t0>공식 문서</t0>를 읽고 <c1/>를 실행하세요.',
      serialized,
      document,
    );

    const container = document.createElement('div');
    container.appendChild(frag);

    const anchor = container.querySelector('a');
    expect(anchor?.getAttribute('href')).toBe('https://example.com');
    expect(anchor?.textContent).toBe('공식 문서');

    const code = container.querySelector('code');
    expect(code?.textContent).toBe('npm test');
  });

  it('strips hallucinated extra tags at $0 cost and detects missing tags & foreign script leaks', () => {
    const src = 'Write a <t0>tombstone</t0> with <c1/>.';
    const withExtra = '<t0>삭제 마커</t0>와 <t1>논리 시계</t1>를 <c1>에 기록합니다.';
    const san = sanitizeTranslatedMarkup(src, withExtra);
    expect(san.rawOk).toBe(false);
    expect(san.sanitizedOk).toBe(true);
    expect(san.extraTagsStripped).toBe(2);
    expect(san.missingRequiredTags).toBe(0);
    expect(san.sanitizedText).toBe('<t0>삭제 마커</t0>와 논리 시계를 <c1/>에 기록합니다.');

    const missing = '삭제 마커만 기록합니다.';
    const sanMissing = sanitizeTranslatedMarkup(src, missing);
    expect(sanMissing.sanitizedOk).toBe(false);
    expect(sanMissing.missingRequiredTags).toBe(3);

    expect(hasForeignScriptLeak('Edge worker', '엣지 워커는 该 항목을 처리합니다.', 'ko')).toBe(true);
    expect(hasForeignScriptLeak('Routing study', '라우ティング 연구 결과입니다.', 'ko')).toBe(true);
    expect(hasForeignScriptLeak('Edge worker', '엣지 워커는 해당 항목을 처리합니다.', 'ko')).toBe(false);
    // Allowed when source itself contains CJK
    expect(hasForeignScriptLeak('漢字 test', '漢字 테스트입니다.', 'ko')).toBe(false);
    // Global script leak checks (ja, zh-CN, es/en)
    expect(hasForeignScriptLeak('Edge cache', 'エッジキャッシュ는 高速です。', 'ja')).toBe(true);
    expect(hasForeignScriptLeak('Edge cache', 'エッジキャッシュは高速です。', 'ja')).toBe(false);
    expect(hasForeignScriptLeak('Edge cache', '边缘缓存の速度很快。', 'zh-CN')).toBe(true);
    expect(hasForeignScriptLeak('Edge cache', '边缘缓存的速度很快。', 'zh-CN')).toBe(false);
    expect(hasForeignScriptLeak('Edge cache', 'La caché 该 funciona rápido.', 'es')).toBe(true);
    expect(hasForeignScriptLeak('Edge cache', 'La caché funciona rápido.', 'es')).toBe(false);
  });

  it('never executes or parses raw HTML returned by an LLM (XSS safe)', () => {
    const p = document.createElement('p');
    p.textContent = 'Hello world';
    const serialized = serializeBlockMarkup(p);

    const frag = deserializeBlockMarkup(
      '<img src=x onerror=alert(1)><script>alert(2)</script>안녕',
      serialized,
      document,
    );
    const container = document.createElement('div');
    container.appendChild(frag);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('안녕');
  });
});

describe('DOM extraction, Reader Focus mode & target-language skip', () => {
  it('skips code, inputs, numbers, nav/footer/aside in Reader Focus mode, and Korean paragraphs', () => {
    expect(isAlreadyTargetLanguage('이미 한국어로 작성된 문장입니다.', 'ko')).toBe(true);
    expect(isAlreadyTargetLanguage('This is an English paragraph.', 'ko')).toBe(false);

    document.body.innerHTML = `
      <nav><a href="/home">Navigation Link</a></nav>
      <main>
        <h1>Breaking News</h1>
        <p>This article explains modern AI translation extensions.</p>
        <p>이미 한국어로 작성된 문단은 건너뛰어야 합니다.</p>
        <pre><code>const x = 42;</code></pre>
        <div contenteditable="true">User editable draft text</div>
        <p translate="no">Do not translate me</p>
        <p>12345.67</p>
      </main>
      <aside><p>Sidebar promo text</p></aside>
      <footer><p>Copyright 2026 Acme Inc.</p></footer>
    `;

    const focusedBlocks = extractTranslatableBlocks(document.body, 'ko', {
      readerFocusMode: true,
    });
    expect(focusedBlocks.map((b) => b.serialized.plainText)).toEqual([
      'Breaking News',
      'This article explains modern AI translation extensions.',
    ]);

    const fullBlocks = extractTranslatableBlocks(document.body, 'ko', {
      readerFocusMode: false,
    });
    expect(fullBlocks.map((b) => b.serialized.plainText)).toEqual([
      'Navigation Link',
      'Breaking News',
      'This article explains modern AI translation extensions.',
      'Sidebar promo text',
      'Copyright 2026 Acme Inc.',
    ]);
  });
});

describe('LosslessPageRenderer (zero in-DOM button pollution)', () => {
  it('renders clean translated text without embedded buttons, exposes polishable metadata, and restores exact DOM', () => {
    document.body.innerHTML = `<p id="target">Hello <strong>world</strong>, this paragraph is long enough to be eligible for floating Shadow DOM polish.</p>`;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks).toHaveLength(1);
    const block = blocks[0]!;

    const p = document.getElementById('target')!;
    const origStrong = Array.from(p.children).find((c) => c.tagName === 'STRONG')!;
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    renderer.markLoading(block);
    renderer.renderTranslation(
      block.id,
      '안녕 <t0>세상</t0>, 이 문단은 플로팅 정밀 다듬기 대상이 될 만큼 충분히 깁니다.',
    );

    // Zero-reparent invariant: original <strong> stays a direct child of <p> (no origWrapper!)
    expect(p.querySelector('[data-cl-orig]')).toBeNull();
    expect(origStrong.parentNode).toBe(p);
    expect(origStrong.textContent).toBe('world');
    expect(p.querySelector('ownread-tr[data-cl-translation="done"] strong')?.textContent).toBe('세상');
    // Crucial UX invariant: ZERO <button> elements injected inside article text flow
    expect(p.querySelector('button')).toBeNull();

    const polishInfo = renderer.getPolishableBlock(block.id);
    expect(polishInfo).not.toBeNull();
    expect(polishInfo?.polished).toBe(false);

    renderer.setPolishing(block.id, true);
    expect(renderer.getPolishableBlock(block.id)?.polishing).toBe(true);

    renderer.renderTranslation(
      block.id,
      '안녕하세요 <t0>세상</t0>, 정밀 모델로 자연스럽게 다듬어진 문단입니다.',
      { polished: true },
    );
    expect(renderer.getPolishableBlock(block.id)?.polished).toBe(true);
    expect(p.querySelector('button')).toBeNull();

    // Switching to replace mode mutates live original <strong> in-place (zero cloning!)
    renderer.setDisplayMode('replace');
    expect(document.documentElement.getAttribute('data-cl-mode')).toBe('replace');
    expect(p.querySelector('ownread-tr')).toBeNull();
    expect(origStrong.parentNode).toBe(p);
    expect(origStrong.textContent).toBe('세상');

    renderer.restoreAll();
    expect(p.querySelector('[data-cl-orig]')).toBeNull();
    expect(p.querySelector('[data-cl-translation]')).toBeNull();
    expect(origStrong.parentNode).toBe(p);
    expect(p.innerHTML).toBe(
      'Hello <strong>world</strong>, this paragraph is long enough to be eligible for floating Shadow DOM polish.',
    );
    expect(document.documentElement.hasAttribute('data-cl-mode')).toBe(false);
  });
});
