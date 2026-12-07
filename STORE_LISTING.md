# Chrome Web Store 출시 & 심사 제출 가이드 — OwnRead

이 문서는 Chrome Web Store(CWS) 대시보드에 OwnRead를 정식 제출할 때 바로 복사해 쓸 수 있는 **단일 목적 설명, 권한 소명서, 스토어 소개 문구, 출시 체크리스트**를 정리한 파일입니다.

---

## 1. 단일 목적 설명 (Single Purpose Description)
> Chrome Web Store 개발자 대시보드 → **개인정보 보호(Privacy)** 탭에 입력

- **EN (권장):**  
  `Translate web pages and selected text directly using the user's own official AI API key (Google Gemini, OpenAI, or Anthropic Claude), with bilingual/replace display modes, local caching, and a monthly spending cap.`
- **KO:**  
  `사용자가 보유한 공식 AI API 키(Google Gemini, OpenAI, Anthropic Claude)를 브라우저에서 직접 연결해 웹페이지 전체 및 선택 텍스트를 번역하고, 로컬 캐싱과 월간 예산 상한으로 비용을 관리하는 번역 확장 프로그램입니다.`

---

## 2. 권한별 정당화 문구 (Permission Justifications)

| 권한 | CWS 심사 소명 문구 (EN) |
| :--- | :--- |
| **`activeTab`** | Required to read and translate text nodes only on the active tab when the user explicitly clicks the toolbar icon, presses the keyboard shortcut (`Alt+T`), or triggers the context menu. |
| **`scripting`** | Required to dynamically inject the translation content script into the active tab on demand, and to register runtime scripts only for optional domains/features explicitly enabled by the user. |
| **`storage`** | Required to store the user's API keys locally (`chrome.storage.local`), preferred translation presets, and monthly budget usage totals on-device. |
| **`contextMenus`** | Required to add "Translate selected text" and "Toggle page translation" items to the browser right-click menu. |
| **`host_permissions` (3 AI APIs)** | Strictly limited to the official REST API endpoints (`generativelanguage.googleapis.com`, `api.openai.com`, `api.anthropic.com`) so the MV3 service worker can send direct translation requests without any middleman server. |
| **`optional_host_permissions`** | Never requested at install time. Requested dynamically only if the user explicitly opts in to "Always-on selection floating button" or adds a specific domain to their auto-translate whitelist. |
| **Remote Code** | **No, I am not using remote code.** All JavaScript, CSS, UI components, and prompt templates are bundled locally inside the extension package. |

---

## 3. 스토어 리스팅 카피 (Store Listing Copy)

### 한국어
- **이름:** OwnRead — 구독 크레딧 AI 웹 번역기
- **한 줄 요약:** Google AI Pro · ChatGPT Pro · Claude Max 구독 API 크레딧으로 1분 설정, 요금 폭탄 걱정 없이 웹페이지를 이중 언어로 번역하세요.
- **상세 설명:**
  - 매달 AI 구독(Google AI Pro \$10, ChatGPT Pro \$100+, Claude Max \$100+)에 포함되지만 쓰지 못하고 버려지는 API 크레딧, 이제 1분 만에 웹 번역기로 활용해 보세요. (구독 크레딧이 없는 분은 카드 등록 없는 Gemini 무료 티어로 바로 시작할 수 있습니다.)
  - **1분 구독 크레딧 가이드 위저드:** 구독 플랜을 선택하면 크레딧 수령부터 API 키 발급, 자동 모델 세팅, 연결 테스트까지 단계별로 안내합니다.
  - **이중 언어 ↔ 원문 교체 0ms 즉시 전환:** 원문 아래 번역문이 붙는 이중 언어 모드와 원문 교체 모드를 재호출 없이 즉시 전환하고, 링크·코드 블록은 그대로 보존합니다.
  - **요금 폭탄 0% 안전장치:** 기사 1편 예상 비용 표시, 80% 경고 & 100% 자동 차단 월간 안전 예산, 30일 로컬 캐싱(재방문 시 0원)을 기본 제공합니다.
  - **중간 서버 0개 · 최소 권한 설계:** API 키는 내 브라우저 로컬에만 저장되고 공식 API로 직접 통신하며, 설치 시 불필요한 전체 사이트 권한을 요구하지 않습니다.

### English
- **Name:** OwnRead — AI Subscription Credit Web Translator
- **Summary:** Put your monthly AI subscription API credits (Google AI Pro, ChatGPT Pro, Claude Max, or Gemini Free) to work for clean bilingual web translation — 1-min setup, hard budget cap, zero servers.

---

## 4. 제출 전 최종 체크리스트

- [ ] `pnpm typecheck && pnpm test && pnpm zip` 실행 후 `.output/ownread-1.0.0-chrome.zip` 생성 확인
- [ ] `PRIVACY.md`를 GitHub Pages 또는 정적 웹 URL에 호스팅하고 CWS 대시보드 Privacy Policy URL 입력
- [ ] 스토어 그래픽 준비:
  - 128×128 아이콘: `public/icon/128.png` 포함됨
  - 스크린샷 3~5장 (1280×800): ① 1분 구독 크레딧 온보딩 위저드 ② 영문 기사 이중 언어 번역 화면 ③ 드래그 번역 카드 ④ 툴바 팝업 & 월간 안전 예산 바
  - 프로모션 타일 (440×280)
- [ ] 실제 크롬 브라우저(`chrome://extensions`)에 `.output/chrome-mv3`를 로드해 Gemini / OpenAI / Claude 키 중 하나로 온보딩→전체 번역→원문 교체→드래그 번역→예산 기록 수동 점검
