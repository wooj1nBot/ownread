---
trigger: glob
globs: "**/src/entrypoints/popup/**, **/src/entrypoints/options/**, **/src/entrypoints/onboarding/**, **/src/ui/**"
description: "팝업 · 설정 · 온보딩 UI 및 6개 언어 사전(i18n) · 다크 모드 규칙"
---

# UI · 다크 모드 · 다국어(i18n) 규칙

- **시맨틱 컬러 토큰 사용**: `src/ui/styles/base.css`에 정의된 토큰(`bg-canvas`, `bg-surface`, `bg-grouped`, `bg-sidebar`, `bg-well`, `border-line`, `divide-line`, `bg-switch-off`, `text-label*`)과 `.mac-*` 클래스만 사용한다. `bg-[#F5F5F7]`, `black/[0.06]` 같은 라이트 전용 하드코딩 색상을 쓰지 않는다.
- **6개 UI 언어 100% 패리티**:
  - UI에서 `t(lang, ko, en)`를 추가·수정하면 `src/ui/i18n/translations.ts`의 `ja`, `zh-CN`, `zh-TW`, `es` 사전에 동일한 영어 키를 빠짐없이 추가한다.
  - 동적 문자열은 `tf(lang, key, params)`에 6개 언어(`ko`, `en`, `ja`, `zh-CN`, `zh-TW`, `es`)를 모두 정의한다.
  - OS 단축키 표기는 하드코딩하지 않고 `getShortcutLabel('toggle' | 'mode' | 'hover')`를 사용한다.
- **팝업(340px) 레이아웃**: 드롭다운(`MacSelect`)은 뷰포트 경계 자동 반전과 키보드 탐색을 유지하고, 버튼/배지 텍스트가 긴 언어(스페인어 등)에서도 잘리거나 넘치지 않도록 `truncate`와 `min-w-0`을 챙긴다.
