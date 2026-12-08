<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-ko-dark.png">
    <img alt="OwnRead — 내 AI로, 웹을 내 언어로 읽다." src="docs/assets/banner-ko-light.png" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/wooj1nBot/ownread/releases/latest"><img alt="최신 릴리스" src="https://img.shields.io/github/v/release/wooj1nBot/ownread?style=flat-square&color=0071E3&label=release"></a>
  <a href="https://github.com/wooj1nBot/ownread/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/wooj1nBot/ownread/ci.yml?branch=main&style=flat-square&label=CI"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1d1d1f?style=flat-square">
  <img alt="Chrome, Edge, Brave, Arc, Firefox" src="https://img.shields.io/badge/Chrome%20·%20Edge%20·%20Firefox-ready-1d1d1f?style=flat-square">
  <a href="./LICENSE"><img alt="MIT 라이선스" src="https://img.shields.io/github/license/wooj1nBot/ownread?style=flat-square&color=1d1d1f"></a>
</p>

<p align="center">
  <a href="./README.md">English</a> · <b>한국어</b>
</p>

<p align="center">
  <a href="docs/media/ownread-intro-ko.mp4">
    <img src="docs/media/ownread-intro-ko.webp" alt="30초 소개: 클릭 한 번으로 페이지를 이중 언어로 번역하고, 원문 교체 모드로 디자인은 그대로 둔 채 글자만 바꿉니다." width="100%">
  </a>
  <br>
  <sub>▶ <a href="docs/media/ownread-intro-ko.mp4">30초 소개 영상을 고화질로 보기</a></sub>
</p>

---

**OwnRead**는 이미 쓰고 있는 AI — **Google Gemini, OpenAI, Anthropic Claude, 또는 Ollama 같은 로컬 모델** — 로 어떤 웹페이지든 번역하는 오픈소스 브라우저 확장 프로그램입니다. API 키는 브라우저 밖으로 나가지 않고, 중간에 OwnRead 서버도 없으며, 월 예산 상한으로 비용을 예측할 수 있습니다.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🔑 내 키</h3>
      키는 <code>chrome.storage.local</code>에만 저장되고, 요청은 고른 공식 API로 바로 갑니다. 프록시·추적·회원가입 없음.
    </td>
    <td width="33%" valign="top">
      <h3>🧠 내 모델</h3>
      Gemini, OpenAI, Claude, 그리고 OpenAI 호환 엔드포인트(Ollama, LM Studio, OpenRouter, Groq, DeepSeek)까지. 툴바에서 바로 전환하세요.
    </td>
    <td width="33%" valign="top">
      <h3>💳 내 예산</h3>
      실시간 비용 장부가 월 상한의 80%에서 경고하고 100%에서 멈춥니다. 다시 본 페이지는 캐시에서 0원.
    </td>
  </tr>
</table>

## 이렇게 동작합니다

<table>
  <tr>
    <th width="50%">이중 언어 — 원문 바로 아래 번역</th>
    <th width="50%">원문 교체 — 레이아웃은 그대로, 글자만 교체</th>
  </tr>
  <tr>
    <td><img src="docs/assets/still-bilingual-ko.png" alt="이중 언어 모드: 영어 문단 아래에 한국어 번역이 표시됩니다"></td>
    <td><img src="docs/assets/still-replace-ko.png" alt="원문 교체 모드: 링크·코드·레이아웃은 유지한 채 한국어로 바뀝니다"></td>
  </tr>
</table>

**이중 언어**, **원문 교체**, **원문 보기** 사이는 API 재호출 없이 즉시 전환되고, 원문은 처음 상태 그대로 복원됩니다.

## 주요 기능

| | |
| :-- | :-- |
| **레이아웃을 지키는 DOM 엔진** | 중첩된 마크업에 걸친 문장을 통째로 번역하면서 링크, `code`, 강조, React/Vue 상태, Shadow DOM 컴포넌트를 그대로 유지합니다. GitHub, Reddit 스타일 웹 컴포넌트, Stack Overflow, MDN, 위키백과, Hacker News, The Verge에서 검증했습니다. |
| **약 1초 스트리밍** | 화면에 보이는 문단부터, 번역되는 즉시 하나씩 나타납니다. |
| **호버 번역** | 문단 위에서 <kbd>⌥</kbd>(macOS) 또는 <kbd>Ctrl</kbd>(Windows/Linux)을 누르면 그 문단만 번역하거나 되돌립니다. |
| **선택 번역 카드** | 선택한 문장을 번역하고, Gemini TTS로 자연스러운 발음을 듣고(브라우저 음성으로 자동 대체), 관용구·뉘앙스 설명도 클릭 한 번에. |
| **페이지 요약** | 긴 기사를 핵심 요점으로 정리해 떠 있는 카드로 보여줍니다. |
| **입력창 번역** | 댓글창이나 에디터에서 <kbd>Space</kbd>를 세 번 누르면 쓰던 글을 그 자리에서 번역합니다. 되돌리기 지원. |
| **용어집 & 자동 대체** | 용어를 전역 또는 사이트별로 고정하고, 요청 한도에 걸리면 백업 제공자로 넘어갑니다. 로컬 엔드포인트는 절대 몰래 클라우드로 넘어가지 않습니다. |
| **라이트·다크, 6개 UI 언어** | English, 한국어, 日本語, 简体中文, 繁體中文, Español · 번역 대상 16개 언어. |

<details>
<summary><b>스크린샷</b></summary>
<br>
<table>
  <tr>
    <td width="32%" valign="top" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/popup-ko-dark.png">
        <img src="docs/assets/popup-ko-light.png" alt="OwnRead 팝업" width="100%">
      </picture>
      <br><sub>팝업: 제공자 전환, 모드, 실시간 예산</sub>
    </td>
    <td width="68%" valign="top" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/options-ko-dark.png">
        <img src="docs/assets/options-ko-light.png" alt="OwnRead 설정 페이지" width="100%">
      </picture>
      <br><sub>설정: 클라우드 키와 로컬 / OpenAI 호환 엔드포인트</sub>
    </td>
  </tr>
</table>
</details>

## 빠른 시작

1. [최신 릴리스](https://github.com/wooj1nBot/ownread/releases/latest)에서 `ownread-*-chrome.zip`(또는 `-firefox.zip`)을 **내려받아** 압축을 풉니다.
2. `chrome://extensions`를 열고 **개발자 모드**를 켠 뒤 **압축해제된 확장 프로그램을 로드**로 폴더를 선택해 **설치**합니다. (Firefox: `about:debugging` → *임시 부가 기능 로드*)
3. **모델을 연결**합니다. 1분 설정이 키 종류(`AIza…`, `sk-…`, `sk-ant-…`)를 알아보고, 공식 키 발급 페이지로 안내하고, 한 번의 핑으로 확인합니다. 키가 없다면 Gemini 무료 티어나 로컬 Ollama로 시작하세요.

이제 아무 페이지에서나 <kbd>⌥</kbd><kbd>T</kbd>(<kbd>Alt</kbd>+<kbd>T</kbd>)를 누르세요.

| 단축키 | 동작 |
| :-- | :-- |
| <kbd>⌥</kbd><kbd>T</kbd> / <kbd>Alt</kbd>+<kbd>T</kbd> | 페이지 번역 / 원문 복원 |
| <kbd>⌥</kbd><kbd>⇧</kbd><kbd>T</kbd> / <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | 이중 언어 ↔ 원문 교체 |
| 문단 위에서 <kbd>⌥</kbd> / <kbd>Ctrl</kbd> | 그 문단만 번역 |
| 입력창에서 <kbd>Space</kbd> × 3 | 입력한 글 번역 |

<details>
<summary><b>소스에서 빌드하기</b></summary>

Node.js 20 이상과 `pnpm`(`corepack enable`)이 필요합니다.

```bash
git clone https://github.com/wooj1nBot/ownread.git
cd ownread
pnpm install
pnpm build            # Chrome MV3  → .output/chrome-mv3
pnpm build:firefox    # Firefox MV3 → .output/firefox-mv3
```

</details>

## 구조

```mermaid
flowchart LR
  A["웹페이지"] -->|"보이는 문단"| B["DOM 엔진<br/>(콘텐츠 스크립트)"]
  B -->|"태그가 붙은 묶음 텍스트"| C["백그라운드 워커"]
  C -->|"캐시 적중 · 0원"| D[("로컬 캐시<br/>IndexedDB")]
  C -->|"예산 확인"| E["예산 가드"]
  C -->|"내 API 키로 직접"| F["Gemini · OpenAI · Claude<br/>또는 로컬 LLM"]
  F -->|"스트리밍 번역"| C
  C --> B
  B -->|"이중 언어 또는 원문 교체,<br/>레이아웃 유지"| A
```

- **직접** 번역을 실행한 페이지의 보이는 텍스트만, 설정한 엔드포인트로만 전송됩니다.
- 인라인 서식은 가벼운 자리표시자(`<t0>…</t0>`, `<c1/>`)로 전달되고 페이지의 원래 요소로 다시 조립됩니다. 모델 출력을 HTML로 끼워 넣지 않습니다.
- 페이지 스타일은 `chrome.scripting.insertCSS`로 주입되어 GitHub, Reddit, X처럼 CSP가 엄격한 사이트에서도 동작합니다.

## 개인정보

백엔드 서버·분석·추적이 전혀 없습니다. 전체 내용은 [개인정보 처리방침](./PRIVACY.md)을 확인하세요.

<details>
<summary><b>벤치마크</b></summary>
<br>

3개 장르(30문단)와 40문단 엔지니어링 기사를 기본 `Fast` 티어로 번역하고, `gemini-3.8-flash`가 10점 루브릭으로 블라인드 평가했습니다.

| 제공자 (기본 Fast 모델) | 기사 3편 비용 | 평가 (30문단) | 40문단 비용 | 첫 묶음 | 평가 (40문단) | 태그 보존 |
| :-- | --: | --: | --: | --: | --: | --: |
| **OpenAI** (`gpt-6-luna`) | **$0.00160** | **9.66** | **$0.00195** | 2.46초 | 8.80 | **100%** |
| **Anthropic** (`claude-haiku-5-5`) | $0.00275 | 9.61 | $0.00316 | 2.34초 | **9.73** | **100%** |
| **Google** (`gemini-3.5-flash-lite`) | $0.00808 *(무료 티어 0원)* | 9.44 | $0.01008 | **1.56초** | 9.45 | **100%** |

스트리밍을 켜면 첫 문단은 약 1~1.8초 만에 나타납니다. `pnpm bench:dry`(오프라인) 또는 `pnpm bench:r4`(실제 API, `.env` 키 필요)로 재현할 수 있습니다.

</details>

<details>
<summary><b>개발</b></summary>

```bash
pnpm dev             # WXT 개발 서버 (Chrome)
pnpm dev:firefox     # Firefox
pnpm check           # 타입 · 린트 · 하네스 · 단위/훅 테스트
pnpm test            # Vitest
pnpm zip             # 릴리스 zip (:firefox도 있음)
```

에이전트·기여자 규칙은 [AGENTS.md](./AGENTS.md)와 [PRODUCT.md](./PRODUCT.md)에 있습니다.

</details>

## 기여하기

UI 번역, 사이트별 수정, 제공자 어댑터, 벤치마크 모두 환영합니다. [CONTRIBUTING.md](./CONTRIBUTING.md)를 참고하세요. 보안 문제는 [SECURITY.md](./SECURITY.md)의 절차를 따라 주세요.

## 라이선스

[MIT](./LICENSE) © OwnRead contributors.

<sub>제공자 로고는 MIT 라이선스 `@lobehub/icons-static-svg`에서 가져왔으며 공식 API를 식별하는 용도로만 사용합니다. Google, Gemini, OpenAI, ChatGPT, Anthropic, Claude는 각 소유자의 상표입니다. OwnRead는 독립 프로젝트이며 이들과 제휴하거나 보증받지 않았습니다.</sub>
