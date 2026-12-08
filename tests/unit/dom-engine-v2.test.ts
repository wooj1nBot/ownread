import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import {
  extractSingleBlockFromTarget,
  extractTranslatableBlocks,
} from '@/core/translator/dom-extractor';
import { LosslessPageRenderer } from '@/core/translator/renderer';

function mockKoTranslate(markedText: string): string {
  return markedText.replace(
    /(<[^>]+>)|([^<]+)/g,
    (_m, tag: string | undefined, txt: string | undefined) => {
      if (tag) return tag;
      if (!txt || !/[A-Za-z]/.test(txt)) return txt ?? '';
      return txt.replace(/[A-Za-z][A-Za-z0-9'-]*/g, (w) => `한(${w.length})`);
    },
  );
}

describe('DOM Engine v2 — Nested Structure Preservation & Zero-Reparent Renderer', () => {
  it('unifies deeply nested inline spans into 1 sentence and leaves zero untranslated English in Replace mode', () => {
    document.body.innerHTML = `
      <div class="post"><span class="a"><span class="b">This is </span></span><a href="/x"><span>a single</span></a><span class="c"> sentence.</span></div>
      <div class="alert"><strong>Warning:</strong> <span>Your session will expire in five minutes.</span></div>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks).toHaveLength(2);

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');
    for (const b of blocks) {
      renderer.markLoading(b);
      renderer.renderTranslation(b.id, mockKoTranslate(b.serialized.markedText));
    }

    const visibleText = document.body.textContent ?? '';
    expect(/\b[A-Za-z]{3,}\b/.test(visibleText)).toBe(false);
    expect(document.body.querySelector('.alert strong')).not.toBeNull();
    renderer.restoreAll();
  });

  it('extracts mixed block+inline containers (<li> with <pre> or nested <ul>) without dropping parent text', () => {
    document.body.innerHTML = `
      <ul>
        <li><strong>Step 1:</strong> Install the package <pre><code>npm i ownread</code></pre></li>
        <li>Parent instruction text here <ul><li>Child step details here</li></ul></li>
      </ul>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks).toHaveLength(3);

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    for (const b of blocks) {
      renderer.markLoading(b);
      renderer.renderTranslation(b.id, mockKoTranslate(b.serialized.markedText));
    }

    // In mixed <li>, <ownread-tr> must be placed BEFORE child <pre> and <ul>, never after!
    const firstLi = document.querySelectorAll('li')[0]!;
    const firstTr = Array.from(firstLi.children).find((c) => c.tagName === 'OWNREAD-TR')!;
    const pre = firstLi.querySelector('pre')!;
    expect(firstTr).toBeDefined();
    expect(firstTr.compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pre.textContent).toBe('npm i ownread');

    renderer.setDisplayMode('replace');
    expect(firstLi.querySelector('ownread-tr')).toBeNull();
    expect(firstLi.querySelector('strong')?.textContent).not.toContain('Step');
    expect(pre.textContent).toBe('npm i ownread');
    renderer.restoreAll();
  });

  it('preserves CSS direct-child combinators, styled <span class>, live <a> identity, and <br> line breaks', () => {
    document.body.innerHTML = `
      <p id="p1" class="prose">Deploy <span class="badge bg-blue" style="font-weight: 600">release candidate</span> with <a href="/docs" class="cta">zero config</a>.</p>
      <p id="p2">First line here.<br>Second line here.</p>
    `;
    const origHtml = document.body.innerHTML;
    const origLink = document.querySelector('a.cta')!;
    const origBadge = document.querySelector('span.badge')!;
    const origBr = document.querySelector('br')!;

    const blocks = extractTranslatableBlocks(document.body, 'ko');
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');

    renderer.markLoading(blocks[0]!);
    renderer.renderTranslation(blocks[0]!.id, '<t0>릴리스 후보</t0>를 <t1>무설정</t1>으로 배포하세요.');
    renderer.markLoading(blocks[1]!);
    renderer.renderTranslation(blocks[1]!.id, '첫 번째 줄입니다.\n두 번째 줄입니다.');

    expect(document.querySelectorAll('p.prose > a.cta')).toHaveLength(1);
    expect(document.querySelector('a.cta')).toBe(origLink);
    expect(document.querySelector('span.badge')).toBe(origBadge);
    expect(origLink.textContent).toBe('무설정');
    expect(origBadge.textContent).toBe('릴리스 후보');
    expect(document.querySelector('#p2 br')).toBe(origBr);
    expect(document.querySelector('#p2')?.textContent).toBe('첫 번째 줄입니다.두 번째 줄입니다.');

    renderer.restoreAll();
    expect(document.body.innerHTML).toBe(origHtml);
    expect(document.querySelector('a.cta')).toBe(origLink);
  });

  it('handles EN->KO word-order inversion, nested inline AST, and 0ms exact restore', () => {
    document.body.innerHTML = `
      <p id="inv">Read <a href="/a" id="la">Part A</a> before <a href="/b" id="lb">Part B</a>.</p>
      <p id="nest">Please <a href="/go" id="lgo">click <strong><em>here</em></strong> now</a>!</p>
    `;
    const origHtml = document.body.innerHTML;
    const liveA = document.getElementById('la')!;
    const liveB = document.getElementById('lb')!;
    const liveGo = document.getElementById('lgo')!;

    const blocks = extractTranslatableBlocks(document.body, 'ko');
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');

    renderer.markLoading(blocks[0]!);
    renderer.renderTranslation(blocks[0]!.id, '<t1>파트 B</t1> 전에 <t0>파트 A</t0>를 읽으세요.');
    renderer.markLoading(blocks[1]!);
    renderer.renderTranslation(blocks[1]!.id, '지금 <t0><t1>여기</t1>를 클릭</t0>하세요!');

    const invLinks = Array.from(document.querySelectorAll('#inv a'));
    expect(invLinks[0]).toBe(liveB);
    expect(invLinks[1]).toBe(liveA);
    expect(document.getElementById('inv')?.textContent).toBe('파트 B 전에 파트 A를 읽으세요.');

    expect(document.getElementById('lgo')).toBe(liveGo);
    expect(document.getElementById('nest')?.textContent).toBe('지금 여기를 클릭하세요!');

    renderer.restoreAll();
    expect(document.body.innerHTML).toBe(origHtml);
    expect(document.getElementById('la')).toBe(liveA);
    expect(document.getElementById('lb')).toBe(liveB);
  });

  it('survives REAL React 19 state updates and conditional unmounts even after live sibling reordering', () => {
    document.body.innerHTML = '<div id="react-root"></div>';
    const mount = document.getElementById('react-root')!;
    let setDropB!: (v: boolean) => void;
    let setLabelA!: (v: string) => void;

    function DemoApp() {
      const [dropB, _setDropB] = useState(false);
      const [labelA, _setLabelA] = useState('Part A');
      setDropB = _setDropB;
      setLabelA = _setLabelA;
      return React.createElement(
        'p',
        { id: 'rp' },
        'Read ',
        React.createElement('a', { href: '/a' }, labelA),
        ' before ',
        !dropB ? React.createElement('a', { href: '/b' }, 'Part B') : null,
        '.',
      );
    }

    const root = createRoot(mount);
    flushSync(() => {
      root.render(React.createElement(DemoApp));
    });

    const blocks = extractTranslatableBlocks(mount, 'ko');
    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');
    renderer.markLoading(blocks[0]!);
    renderer.renderTranslation(blocks[0]!.id, '<t1>파트 B</t1> 전에 <t0>파트 A</t0>를 읽으세요.');

    // Trigger React 19 conditional unmount + text update on live translated DOM
    expect(() => {
      flushSync(() => {
        setDropB(true);
        setLabelA('Updated A');
      });
    }).not.toThrow();

    const rp = document.getElementById('rp')!;
    expect(rp.querySelectorAll('a')).toHaveLength(1);
    expect(rp.textContent).toContain('Updated A');
    root.unmount();
  });

  it('preserves Flexbox/Grid cells, skips UI chrome, avoids duplicating <svg>, and handles tight/centered layouts', () => {
    document.body.innerHTML = `
      <header><button><span>Sign in to account</span></button><a role="tab">Pull Requests</a></header>
      <main>
        <article>
          <header><h1 id="hero" style="text-align:center">Build faster with AI</h1></header>
          <div id="row" style="display:flex; flex-direction:row">
            <span>Repository headline text</span>
            <span>Updated yesterday</span>
          </div>
          <div id="tight" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis">Long truncated sidebar label</div>
          <p id="media"><svg class="icon"><path d="M0 0"/></svg> Click the button to launch preview.</p>
          <div id="tw"><span style="display:block">Block span title</span><span style="display:block">Block span subtitle</span></div>
        </article>
      </main>
    `;

    const blocks = extractTranslatableBlocks(document.body, 'ko', { readerFocusMode: true });
    const texts = blocks.map((b) => b.serialized.plainText);
    expect(texts).not.toContain('Sign in to account');
    expect(texts).not.toContain('Pull Requests');
    expect(texts).toContain('Build faster with AI');
    expect(texts).toContain('Block span title');
    expect(texts).toContain('Block span subtitle');

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    for (const b of blocks) {
      renderer.markLoading(b);
      renderer.renderTranslation(b.id, mockKoTranslate(b.serialized.markedText));
    }

    // Centered heading uses clean visual variant (no left bar)
    expect(document.querySelector('#hero ownread-tr')?.classList.contains('cl-tr-clean')).toBe(true);
    // Flex row direct child count unchanged & zero <span> collisions
    expect(document.getElementById('row')!.children).toHaveLength(2);
    expect(document.querySelectorAll('span[data-cl-translation]')).toHaveLength(0);
    // Tight nowrap/ellipsis slot auto-degrades to safe in-place replace in bilingual
    expect(document.querySelector('#tight ownread-tr')).toBeNull();
    expect(/\b[A-Za-z]{3,}\b/.test(document.getElementById('tight')!.textContent ?? '')).toBe(false);
    // <svg> is NOT duplicated in bilingual mode
    expect(document.querySelectorAll('#media svg')).toHaveLength(1);

    renderer.restoreAll();
  });

  it('traverses Open Shadow DOM and guards against malformed LLM dropped/inverted tags without deleting live nodes', () => {
    document.body.innerHTML = `
      <div id="host"></div>
      <p id="guard">Please <a href="/go" id="alive">click <strong>here</strong> now</a>!</p>
    `;
    const host = document.getElementById('host')!;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<article><p id="sp">Shadow DOM post content from web component.</p></article>`;

    const aliveLink = document.getElementById('alive')!;
    const blocks = extractTranslatableBlocks(document.body, 'ko');
    expect(blocks.some((b) => b.element === shadow.getElementById('sp'))).toBe(true);

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('replace');
    for (const b of blocks) {
      renderer.markLoading(b);
      if (b.element.id === 'guard') {
        // Malformed LLM output inverting nesting (<t1> wrapping parent <t0>)
        expect(() => renderer.renderTranslation(b.id, '잘못된 <t1><t0>중첩</t0></t1>')).not.toThrow();
      } else {
        renderer.renderTranslation(b.id, '웹 컴포넌트의 번역된 게시물입니다.');
      }
    }

    expect(shadow.getElementById('sp')?.textContent).toBe('웹 컴포넌트의 번역된 게시물입니다.');
    expect(aliveLink.isConnected).toBe(true);
    expect(aliveLink.parentNode).toBe(document.getElementById('guard'));

    // Hover extraction inside mixed container isolates only the hovered inline run
    document.body.innerHTML = `<ul><li id="mli"><strong id="ms">Step 1:</strong> Install package <pre><code>npm i</code></pre></li></ul>`;
    const hovered = extractSingleBlockFromTarget(document.getElementById('ms'), 'ko');
    expect(hovered).not.toBeNull();
    expect(hovered?.serialized.plainText).toBe('Step 1: Install package');
    expect(hovered?.serialized.markedText).not.toContain('npm i');
  });
});
