# Privacy Policy / 개인정보처리방침 — OwnRead

**Effective Date / 시행일:** 2026-12-07

---

## 한국어

### 1. 핵심 원칙 (Zero Server)
OwnRead는 개발자가 운영하는 별도의 백엔드 서버, 프록시 서버, 광고·분석(Analytics) 서버를 전혀 사용하지 않습니다.

### 2. 저장되는 정보와 저장 위치
- **API 키, 커스텀 엔드포인트 및 확장 설정:** 사용자가 입력한 AI 제공사 API 키, 커스텀/로컬 엔드포인트 URL 및 모델, 사용자 정의 용어집, 예산 상한선, 선호 모델·프리셋 설정은 오직 사용자 기기 내 브라우저의 로컬 저장소(`chrome.storage.local`)에만 저장됩니다. `chrome.storage.sync`나 외부 서버로 전송되지 않습니다.
- **번역·풀이·요약 캐시:** 중복 API 호출과 비용을 절감하기 위해 번역된 문단, 선택 문장 풀이(Explain), 페이지 요약(TL;DR) 결과는 브라우저 내부 `IndexedDB`에 최대 30일간 로컬 보관됩니다. 설정 화면에서 언제든 즉시 삭제할 수 있습니다.
- **음성(TTS) 임시 메모리 캐시:** 반복 재생 시 불필요한 호출을 줄이기 위해 Gemini TTS로 생성된 최근 20개 짧은 문장의 오디오는 Service Worker 메모리에만 임시 보관되며, 브라우저 종료 또는 워커 재시작 시 자동 소멸됩니다.

### 3. 외부 전송 데이터
- 사용자가 명시적으로 다음 기능을 실행할 때만 해당 대상 텍스트가 브라우저에서 사용자가 직접 설정한 AI API 엔드포인트로 직접 전송됩니다.
  - **페이지 전체 번역 / 호버 1문단 번역 / 선택 영역 번역 / 입력창 번역(스페이스×3):** 대상 문단 또는 입력 텍스트(및 사용자가 설정한 용어집·문체 지침).
  - **선택 문장 쉽게 풀이(Explain):** 선택한 구문과 현재 페이지 제목.
  - **페이지 3줄 요약(TL;DR):** 현재 페이지 제목과 본문 텍스트(최대 10,000자).
  - **발음 듣기(Hybrid TTS):** 선택 카드에서 `듣기`를 누르고 `발음 듣기 음성`이 `AI 우선`이며 Gemini API 키가 저장되어 있는 경우(주 번역 제공사가 OpenAI/Claude/Custom이더라도 Gemini 키가 별도로 저장된 경우 포함), 선택한 원문(최대 600자)이 Google Gemini API(`gemini-3.8-flash-lite-tts`)로 전송됩니다. 설정에서 `브라우저 무료`로 전환하면 외부 전송 없이 브라우저 내장 음성만 사용합니다.
- **전송 대상 엔드포인트:**
  - Google Gemini API (`https://generativelanguage.googleapis.com`)
  - OpenAI API (`https://api.openai.com`)
  - Anthropic Claude API (`https://api.anthropic.com`)
  - 사용자가 직접 추가한 OpenAI 호환 또는 로컬 LLM 엔드포인트(예: Ollama `http://localhost:11434/v1`, LM Studio, OpenRouter, Groq, DeepSeek 등). 로컬 LLM(`localhost`/`127.0.0.1`/`[::1]`)을 주 제공사로 사용 중일 때는 자동 폴백이 켜져 있어도 클라우드 API로 자동 전환되지 않습니다.
- 전송된 텍스트의 처리 및 보관 정책은 사용자가 선택한 해당 AI 제공사의 공식 API 이용약관 및 개인정보처리방침을 따릅니다. (유료 API 크레딧 사용 시 각 사의 유료 API 정책에 따라 학습에 사용되지 않으며, Google AI Studio 무료 티어 키 사용 시 Google의 무료 티어 약관이 적용됩니다.)

### 4. 권한 사용 목적
- `activeTab` & `scripting`: 사용자가 번역 버튼·요약 버튼·단축키·우클릭 메뉴를 눌렀을 때 현재 탭에 번역 UI와 CSP 안전 스타일을 주입하기 위해 사용합니다.
- `storage`: API 키(로컬), 용어집, 예산 사용량, 스타일 설정 저장에 사용합니다.
- `contextMenus`: 드래그한 텍스트의 우클릭 번역 및 페이지 번역 메뉴 제공에 사용합니다.
- 선택 권한(`optional_host_permissions`):
  - 사용자가 **상시 드래그 번역 버튼**, **호버 1문단 번역**, 또는 **입력창 번역(스페이스×3)**을 직접 켤 때 웹페이지 접근 권한을 요청합니다.
  - 사용자가 **특정 도메인 자동 번역** 또는 **커스텀/로컬 OpenAI 호환 엔드포인트**를 추가할 때 해당 출처(origin)에 한해 개별 권한을 요청합니다.

### 5. 제3자 공유 및 판매
OwnRead는 어떠한 사용자 데이터도 수집, 판매, 임대하거나 제3자와 공유하지 않습니다.

---

## English

### 1. Core Principle (Zero Server)
OwnRead operates entirely locally inside your browser. We do not operate any backend, proxy, tracking, or analytics servers.

### 2. Local Data Storage
- **API Keys, Custom Endpoints & Settings:** Your API keys, custom/local endpoint URLs, custom glossary, monthly safety budget limits, and preferences are stored exclusively in your browser's local storage (`chrome.storage.local`) and are never synced or sent to the developer.
- **Translation, Explain & Summary Cache:** Translated paragraphs, selection explanations, and page TL;DR summaries are cached locally in browser `IndexedDB` for up to 30 days to avoid redundant API calls. You can clear this cache at any time in Settings.
- **Ephemeral Speech (TTS) Memory Cache:** Up to 20 recently synthesized short audio clips are held temporarily in Service Worker memory for instant `$0` replay and are automatically cleared when the worker stops or the browser closes.

### 3. Direct-to-API Data Transmission
- Text is transmitted directly from your browser to your configured AI endpoint **only** when you trigger an action:
  - **Full-Page Translation, Hover Paragraph Translate, Selection Translate, or Input Box Translate (Space ×3):** The target text (plus your configured glossary/style instructions).
  - **Selection Explain:** The highlighted phrase and current page title.
  - **1-Click Page Summary (TL;DR):** The page title and extracted main body text (up to 10,000 characters).
  - **Pronunciation Voice (Hybrid TTS):** When you click **Listen** on the selection card with **Pronunciation Voice** set to **AI Auto** and a Gemini API key saved (including when another provider is active for text translation), the selected original phrase (up to 600 characters) is sent to Google's Gemini API (`gemini-3.8-flash-lite-tts`). Switching to **Browser Free** in Settings keeps speech 100% local using built-in browser voices.
- **Destination Endpoints:**
  - Google Gemini API (`https://generativelanguage.googleapis.com`)
  - OpenAI API (`https://api.openai.com`)
  - Anthropic Claude API (`https://api.anthropic.com`)
  - User-configured OpenAI-compatible or local LLM endpoints (e.g. Ollama `http://localhost:11434/v1`, LM Studio, OpenRouter, Groq, DeepSeek). When a local endpoint (`localhost`, `127.0.0.1`, `[::1]`) is active, automatic provider fallback never fails over to cloud APIs.
- Handling of transmitted text by any cloud provider is governed by that provider's official API terms and privacy policy.

### 4. Permissions
- `activeTab` & `scripting`: Injects the translation UI and CSP-exempt page styles into the active tab when you click Translate/TL;DR, press a shortcut, or use the context menu.
- `storage`: Stores API keys locally, along with glossary entries, budget ledger, and UI preferences.
- `contextMenus`: Provides right-click menu actions for translating selected text or toggling page translation.
- `optional_host_permissions`:
  - Requested only when you opt in to **Floating Selection Button Everywhere**, **Hover Single-Paragraph Translate**, or **Input Box Translation (Space ×3)**.
  - Requested strictly per-origin when you add an **Auto-Translate Domain** or configure a **Custom / Local OpenAI-Compatible Endpoint**.

### 5. Data Collection & Sharing
OwnRead does not collect, sell, rent, or share personal data, browsing history, or API keys with any third party.
