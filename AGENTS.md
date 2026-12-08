# OwnRead

`PRODUCT.md` · `.agents/rules/` · `.agents/agents/` · `.agents/skills/release/SKILL.md` · `tools/check/run.sh`.
1인 오픈소스 프로젝트(MIT) + 에이전트. 사용자는 **기능 범위 확정 · 결과 확인 · 릴리스 승인**을 맡는다.

## 불변식
- **시크릿 보호**: `.env` 읽기·출력·커밋 및 실제 API 키(`AIzaSy`, `sk-proj-`, `sk-ant-`) 노출 금지. 훅(`.agents/hooks.json`)과 Git 게이트(`tools/githooks/pre-commit`)를 우회하지 않는다.
- **무서버 · 최소 권한**: 중간 서버·분석 코드 추가 금지. `wxt.config.ts` 기본 `host_permissions`에 임의 사이트를 늘리지 않는다(선택 권한 `optional_host_permissions`만 사용).
- **strict-CSP 안전**: 페이지 CSS는 `chrome.scripting.insertCSS`, 오버레이는 Shadow DOM `adoptedStyleSheets`, AI 음성은 Web Audio API(`AudioContext.decodeAudioData`)를 쓴다. 본문 DOM에 UI 버튼을 넣지 않는다.
- **6개 UI 언어 패리티**: UI에 새 `t(...)` 문구를 추가하면 `src/ui/i18n/translations.ts`의 `ja` · `zh-CN` · `zh-TW` · `es` 사전과 `tf(...)` 6개 언어를 함께 채운다.
- **승인 필요 작업**: 테스트·빌드·커밋·`git push`·태그·GitHub 릴리스(`/release`)는 사용자가 명시적으로 요청할 때만 실행한다.

## 일하는 방식
- 증상을 덮지 말고 원인을 고친다. 버그는 가능한 한 재현 테스트와 함께 수정한다.
- 큰 기능(YouTube 자막·PDF 뷰어 등)은 구현 전 `architect-challenger`로, 화면 변경은 `ux-critic`으로, 릴리스 전 변경은 `reviewer`로 검토할 수 있다.
- 영역별 세부 규칙은 조건부 규칙(`.agents/rules/*.md`)에 둔다(`always_on` 규칙 금지).

## 보고
- 한국어로 결론부터 간결하게 보고한다.
- **직접 실행해 확인한 것**과 **정적 검토·미실행 항목**을 분명히 구분한다. 실행하지 않은 검사를 통과했다고 적지 않는다.

## 명령
- 원스톱 검사: `bash tools/check/run.sh` (기본: typecheck · lint · test · harness-lint) / `bash tools/check/run.sh --full` (+ Chrome/Firefox 빌드)
- 개별 명령: `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm harness:lint` · `pnpm build` · `pnpm build:firefox`
- Git 훅 연결: `git config core.hooksPath tools/githooks`
