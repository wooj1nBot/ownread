# Privacy Policy / 개인정보처리방침 — OwnRead

**Effective Date / 시행일:** 2026-12-07

---

## 한국어

### 1. 핵심 원칙 (Zero Server)
OwnRead는 개발자가 운영하는 별도의 백엔드 서버, 프록시 서버, 광고·분석(Analytics) 서버를 전혀 사용하지 않습니다.

### 2. 저장되는 정보와 저장 위치
- **API 키 및 확장 설정:** 사용자가 입력한 AI 제공사 API 키, 예산 상한선, 선호 모델·프리셋 설정은 오직 사용자 기기 내 브라우저의 로컬 저장소(`chrome.storage.local`)에만 저장됩니다. `chrome.storage.sync`나 외부 서버로 전송되지 않습니다.
- **번역 캐시:** 중복 번역에 따른 API 비용을 절감하기 위해 번역된 문단은 브라우저 내부 `IndexedDB`에 최대 30일간 로컬 보관됩니다. 설정 화면에서 언제든 즉시 삭제할 수 있습니다.

### 3. 외부 전송 데이터
- 사용자가 명시적으로 페이지 번역 또는 드래그 부분 번역을 실행할 때만, **번역 대상 텍스트**가 브라우저에서 사용자가 직접 선택한 공식 AI 제공사 API 엔드포인트로 전송됩니다.
  - Google Gemini API (`https://generativelanguage.googleapis.com`)
  - OpenAI API (`https://api.openai.com`)
  - Anthropic Claude API (`https://api.anthropic.com`)
- 전송된 텍스트의 처리 및 보관 정책은 사용자가 선택한 해당 AI 제공사의 공식 API 이용약관 및 개인정보처리방침을 따릅니다. (유료 API 크레딧 사용 시 각 사의 유료 API 정책에 따라 학습에 사용되지 않으며, Google AI Studio 무료 티어 키 사용 시 Google의 무료 티어 약관이 적용됩니다.)

### 4. 권한 사용 목적
- `activeTab` & `scripting`: 사용자가 번역 버튼·단축키·우클릭 메뉴를 눌렀을 때 현재 탭에 번역 UI를 주입하기 위해 사용합니다.
- `storage`: API 키(로컬), 예산 사용량, 스타일 설정 저장에 사용합니다.
- `contextMenus`: 드래그한 텍스트의 우클릭 번역 메뉴 제공에 사용합니다.
- 선택 권한(`optional_host_permissions`): 사용자가 "상시 드래그 번역 버튼" 또는 "특정 도메인 자동 번역"을 직접 켤 때만 요청합니다.

### 5. 제3자 공유 및 판매
OwnRead는 어떠한 사용자 데이터도 수집, 판매, 임대하거나 제3자와 공유하지 않습니다.

---

## English

### 1. Core Principle (Zero Server)
OwnRead operates entirely locally inside your browser. We do not operate any backend, proxy, tracking, or analytics servers.

### 2. Local Data Storage
- **API Keys & Settings:** Your API keys, monthly safety budget limits, and preferences are stored exclusively in your browser's local storage (`chrome.storage.local`) and never synced or sent to the developer.
- **Translation Cache:** Translated text blocks are cached locally in browser `IndexedDB` for up to 30 days to avoid redundant API calls. You can clear this cache at any time in Settings.

### 3. Direct-to-API Data Transmission
- Only when you trigger translation (page translation, selection translation, or an explicitly configured auto-translate domain) is the text to be translated sent directly from your browser to the official AI provider API you chose:
  - Google Gemini API (`https://generativelanguage.googleapis.com`)
  - OpenAI API (`https://api.openai.com`)
  - Anthropic Claude API (`https://api.anthropic.com`)
- Handling of translated text by the provider is governed by that provider's official API terms and privacy policy.

### 4. Data Collection & Sharing
OwnRead does not collect, sell, rent, or share personal data, browsing history, or API keys with any third party.
