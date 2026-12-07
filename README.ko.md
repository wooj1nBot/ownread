# OwnRead

**내 AI 구독 크레딧으로 웹을 바로 읽는 오픈소스 번역 확장 프로그램 — 중개 서버 0, ~1초 실시간 스트리밍, 월간 예산 하드 컷.**

> **언어:** [English](./README.md) · **한국어**

OwnRead는 **Google AI Pro / Ultra**, **ChatGPT Pro / Business**, **Claude Max / Team** 구독에 포함된 월간 API 크레딧(또는 카드 등록 없는 **Gemini 무료 티어**)을 1분 만에 연결해 추가 구독료 없이 고품질 웹페이지 번역을 쓸 수 있는 오픈소스 Chrome/Chromium(Manifest V3) 확장 프로그램입니다.

API 키는 오직 내 브라우저의 `chrome.storage.local`에만 저장되며, Google · OpenAI · Anthropic 공식 API와 직접 통신합니다. 중개 서버, 계정 가입, 분석 트래킹이 전혀 없습니다.

---

## 주요 기능

- **1분 온보딩 설정 시트:** API 키 접두사(`AIza...`, `sk-...`, `sk-ant-...`) 자동 감지, 공식 크레딧 수령·키 발급 링크 안내, 1회 Ping 검증, 미니 브라우저 실시간 미리보기 제공.
- **~1초 첫 문단 SSE 실시간 스트리밍:** **Google Gemini**, **OpenAI**, **Anthropic Claude** 3사 모두 증분 JSON SSE 스트리밍을 지원해 문단이 완성되는 즉시 화면에 표시됩니다.
- **무손실 XML DOM 엔진 & CSP 완전 대응:**
  - **이중 언어** ↔ **원문 교체** ↔ **원문 복구** 0ms 즉시 전환 (`Alt+T` / `Alt+Shift+T`).
  - `<a>` 링크, `<strong>`/`<em>` 서식, `<code>` 블록을 XSS 안전한 XML `<t0>`/`<c1/>` 노드 복제로 무손실 보존 (`innerHTML` 미사용).
  - `chrome.scripting.insertCSS` 및 Shadow DOM `adoptedStyleSheets`를 사용해 Reddit · GitHub · X처럼 엄격한 CSP를 적용하는 사이트에서도 레이아웃과 스타일이 깨지지 않습니다.
- **실측 실험으로 검증된 비용·품질 최적화:**
  - **점진적 뷰포트 배치(`3 → 10`)** + **읽기 전용 2문장 슬라이딩 컨텍스트**로 추가 호출 없이 첫 화면 지연을 절반으로 줄이고 배치 간 어미·용어 일관성을 유지합니다.
  - **캐시 친화 정적 시스템 프롬프트**로 Anthropic/OpenAI 프롬프트 캐싱을 자동 활성화합니다.
  - **0원 클라이언트 안전망**이 임의 생성된 여분 태그를 0원·0ms로 제거하고, 필수 태그 누락이나 외국어 문자 혼입(`该`, `ィ`) 문단만 자동 재번역합니다.
  - **배치 내 중복 제거(Dedup)** 및 **본문 우선 번역 모드**(`<nav>`, `<footer>`, `<aside>` 제외)로 실사용 토큰을 25~40% 절감합니다.
  - **플로팅 1클릭 `정밀 다듬기`:** 번역된 문단에 마우스를 올리면 본문 바깥 격리된 Shadow DOM에 은은한 버튼이 나타나 해당 1문단만 플래그십 Quality 모델로 즉시 다듬을 수 있습니다.
- **요금 폭탄 0% 예산 가드 & 로컬 캐시:**
  - 실시간 토큰/비용 계량, 월간 예산 80% 경고 및 100% 도달 시 자동 차단(`BudgetGuard`).
  - Memory + IndexedDB 2단계 로컬 캐시(30일 TTL, 모델별 캐시 키 분리 — 재방문 시 비용 0원).
- **글로벌 다국어 지원:** **6개 UI 언어**(`한국어`, `English`, `日本語`, `简体中文`, `繁體中文`, `Español`) 및 **16개 번역 대상 언어**, 브라우저 로케일 자동 감지.
- **최소 권한 MV3 설계:** 설치 시 `<all_urls>` 경고 없이 `activeTab` + `scripting` + 공식 3사 API 호스트만 사용합니다.

---

## 3사 실 API 벤치마크 결과 (블라인드 LLM-as-a-Judge)

3개 장르 30문단(시스템 기술 블로그 · AI 논문 · 테크 칼럼)과 40문단 장문 아티클을 대상으로 OwnRead v2 파이프라인(`Fast` 등급 + 번역투 억제 + 슬라이딩 컨텍스트 + 점진적 배치 `3 → 10`)을 실측하고, `gemini-3.8-flash` 블라인드 심판(10점 만점)으로 평가한 결과입니다.

| 제공업체 (기본 Fast 모델) | 3편(30문단) 총 비용 | 3편 Judge 점수 | 40문단 장문 비용 | 40문단 첫 배치 | 40문단 Judge | 태그 무결성 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **OpenAI** (`gpt-6-luna`) | **$0.00160** (편당 약 0.75원) | **9.66 / 10** | **$0.00195** (Sol 대비 -95%) | 2.46초 | 8.80 / 10 | **100%** |
| **Anthropic** (`claude-haiku-5-5`) | $0.00275 *(캐시 1.6K)* | **9.61 / 10** | $0.00316 (Sonnet 대비 -95%) | 2.34초 | **9.73 / 10** | **100%** |
| **Google** (`gemini-3.5-flash-lite`) | $0.00808 *(무료 티어 $0)* | **9.44 / 10** | $0.01008 (3.8 Flash 대비 -29%) | **1.56초** | 9.45 / 10 | **100%** |

*프로덕션 SSE 스트리밍 적용 시 첫 문단 체감 표시 시간은 약 1.0~1.8초입니다.*

---

## 설치 및 실행 방법

### 방법 A: GitHub Releases에서 바로 설치 (빌드 불필요)
1. **[Releases](https://github.com/wooj1nBot/ownread/releases)** 페이지에서 최신 `ownread-*-chrome.zip`을 내려받아 압축을 풉니다.
2. 크롬 주소창에 `chrome://extensions`를 입력하고 우측 상단 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 눌러 압축 푼 폴더를 선택합니다.
4. 설치 직후 열리는 1분 온보딩 화면에서 API 키를 연결해 바로 사용하세요.

### 방법 B: 소스에서 직접 빌드

Node.js 20+와 `pnpm`이 필요합니다.

```bash
git clone https://github.com/wooj1nBot/ownread.git
cd ownread
pnpm install
pnpm build
```

이후 `chrome://extensions` → **개발자 모드** → **압축해제된 확장 프로그램을 로드합니다**에서 `.output/chrome-mv3` 폴더를 선택하세요.

---

## 개발 · 테스트 · 벤치마크 명령어

```bash
pnpm dev           # WXT 개발 서버 (HMR)
pnpm typecheck     # TypeScript 엄격 타입 검사
pnpm test          # Vitest 단위 테스트 (35개, 6개 언어 100% i18n 커버리지 검사 포함)
pnpm build         # 프로덕션 빌드 (.output/chrome-mv3)
pnpm zip           # Chrome 배포용 ZIP 생성
pnpm zip:firefox   # Firefox 배포용 ZIP 생성
pnpm bench:dry     # 벤치마크 오프라인 드라이런 ($0)
pnpm bench:r4      # 실 API Round 4 벤치마크 (.env 키 필요)
```

---

## 개인정보 보호 · 기여 · 라이선스

- **개인정보처리방침:** [PRIVACY.md](./PRIVACY.md)
- **기여 가이드:** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **라이선스:** [MIT License](./LICENSE)
- **상표권 및 서드파티 고지:** 제공업체 아이콘은 MIT 라이선스인 `@lobehub/icons-static-svg`를 기반으로 공식 API 제공업체 식별 목적으로만 사용했습니다. Google, Gemini, OpenAI, ChatGPT, Anthropic, Claude는 각 권리자의 상표이며, OwnRead는 해당 기업들과 제휴·후원 관계가 없는 독립 오픈소스 프로젝트입니다.
