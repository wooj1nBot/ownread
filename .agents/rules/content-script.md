---
trigger: glob
globs: "**/src/core/translator/**, **/src/ui/shadow/**, **/src/entrypoints/translator.content.ts"
description: "콘텐츠 스크립트, DOM 추출/렌더러, Shadow DOM 오버레이 수정 시 strict-CSP · SPA · RTL 규칙"
---

# 콘텐츠 스크립트 · Shadow DOM 규칙

- **strict-CSP 준수 (Reddit · GitHub · X)**:
  - 페이지 번역 레이아웃 CSS는 반드시 `src/core/translator/page-styles.ts`에 두고 `chrome.scripting.insertCSS`로 주입한다(light DOM `<style>` 의존 금지).
  - Shadow DOM 스타일은 `CSSStyleSheet` + `shadow.adoptedStyleSheets`를 우선 사용한다.
  - AI 음성 재생은 `media-src` 차단을 피하기 위해 `new Audio(...)` 대신 Web Audio API(`AudioContext.decodeAudioData`)를 쓰고, 클릭 제스처 안에서 `AudioContext`를 언락한다.
- **본문 DOM 무오염**: 정밀 다듬기·요약·선택 번역 같은 인터랙션 UI는 본문 DOM에 넣지 않고 `ShadowOverlayManager`에만 둔다.
- **SPA · RTL 안전**:
  - `data-cl-observe-id`와 연결 해제된 DOM 레코드(`pruneDisconnected`)를 정리하고, `inFlightRequests.has(msg.requestId)`로 오래된 응답을 무시한다.
  - 번역 요소와 카드 본문에 `dir="auto"`와 CSS 논리 속성(`*-inline-start`)을 유지한다.
- **입력창 · 호버 가드**: `input`, `textarea`, `select`, `[contenteditable="true"]` 안에서 호버 번역이나 선택 팝업이 오작동하지 않도록 보호한다.
