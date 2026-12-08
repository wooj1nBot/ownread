---
trigger: glob
globs: "**/src/core/providers/**, **/src/core/budget/**, **/src/core/storage/**, **/src/core/cache/**"
description: "AI 프로바이더 어댑터, 과금/예산 가드, 로컬 캐시, 설정 저장소 수정 규칙"
---

# 프로바이더 · 예산 · 캐시 규칙

- **4개 어댑터 공통 계약**: Gemini · OpenAI · Anthropic · OpenAI 호환/로컬(`custom`) 모두 `{"translations":[{"id":"...","text":"..."}]}` JSON 응답 계약을 따른다. 설명·요약·정밀 다듬기 같은 부가 기능도 이 계약을 재사용한다.
- **로컬 LLM 빈 키 허용**: `custom` 프로바이더(Ollama · LM Studio)는 API 키가 비어 있어도 유효하다. 설정 완료 여부는 항상 `isProviderConfigured(settings, provider)`로 판별한다.
- **Prompt Caching 보존**: `buildTranslationSystemPrompt`의 정적 접두사에 페이지 제목처럼 매 요청 바뀌는 값을 넣지 않는다(`userPrompt`로 전달). 활성 용어집은 결정적 정렬 순서를 유지한다.
- **예산 · 과금 정확성**:
  - 유료 API 호출 전 `budgetGuard.check(settings)`로 월간 상한을 검사한다.
  - `gemini-free` 및 로컬 엔드포인트(`isLocalEndpointUrl`)는 과금 비용을 `$0`으로 기록하되 요청 수와 토큰은 추적한다.
  - 기존 저장소 스키마에 새 키나 프로바이더를 추가할 때는 `getSettings()`와 `BudgetGuard.getLedger()`에서 구 버전 데이터를 안전하게 보강한다.
- **캐시 키 격리**: 모델 ID·언어·문체·활성 용어집·기능 네임스페이스(`__ownread_explain_v1__`, `__ownread_summary_v1__`)가 서로 충돌하지 않도록 한다.
