<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-en-dark.png">
    <img alt="OwnRead — Read the web in your language, with your own AI." src="docs/assets/banner-en-light.png" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/wooj1nBot/ownread/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/wooj1nBot/ownread?style=flat-square&color=0071E3&label=release"></a>
  <a href="https://github.com/wooj1nBot/ownread/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/wooj1nBot/ownread/ci.yml?branch=main&style=flat-square&label=CI"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1d1d1f?style=flat-square">
  <img alt="Chrome, Edge, Brave, Arc, Firefox" src="https://img.shields.io/badge/Chrome%20·%20Edge%20·%20Firefox-ready-1d1d1f?style=flat-square">
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/wooj1nBot/ownread?style=flat-square&color=1d1d1f"></a>
</p>

<p align="center">
  <b>English</b> · <a href="./README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="docs/media/ownread-intro-en.mp4">
    <img src="docs/media/ownread-intro-en.webp" alt="OwnRead in 30 seconds: one click translates a page bilingually, Replace mode swaps the text while keeping the design." width="100%">
  </a>
  <br>
  <sub>▶ <a href="docs/media/ownread-intro-en.mp4">Watch the 30-second intro in full quality</a></sub>
</p>

---

**OwnRead** is an open-source browser extension that translates any web page with the AI you already pay for — **Google Gemini, OpenAI, Anthropic Claude, or a local model** like Ollama. Your API key never leaves your browser, there is no OwnRead server in between, and a hard monthly budget keeps costs predictable.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🔑 Your keys</h3>
      Keys live only in <code>chrome.storage.local</code>. Requests go straight to the provider you chose — no proxy, no telemetry, no account.
    </td>
    <td width="33%" valign="top">
      <h3>🧠 Your model</h3>
      Gemini, OpenAI, Claude, or any OpenAI-compatible endpoint (Ollama, LM Studio, OpenRouter, Groq, DeepSeek). Switch from the toolbar.
    </td>
    <td width="33%" valign="top">
      <h3>💳 Your budget</h3>
      A live cost ledger warns at 80% and stops at 100% of your monthly cap. Revisited pages come from cache for $0.
    </td>
  </tr>
</table>

## See it in action

<table>
  <tr>
    <th width="50%">Bilingual — translation right below the original</th>
    <th width="50%">Replace — same layout, text swapped in place</th>
  </tr>
  <tr>
    <td><img src="docs/assets/still-bilingual-en.png" alt="Bilingual mode: Korean translation appears under each English paragraph"></td>
    <td><img src="docs/assets/still-replace-en.png" alt="Replace mode: text replaced in Korean while links, code and layout stay intact"></td>
  </tr>
</table>

Switching between **Bilingual**, **Replace**, and **Original** is instant and lossless — no new API call, and the page is restored exactly as it was.

## Features

| | |
| :-- | :-- |
| **Layout-preserving DOM engine** | Translates whole sentences across nested markup while keeping links, `code`, emphasis, React/Vue state and Shadow DOM components intact. Tested on GitHub, Reddit-style web components, Stack Overflow, MDN, Wikipedia, Hacker News and The Verge. |
| **Streams in about a second** | Paragraphs appear as soon as they are translated, visible content first. |
| **Hover to translate** | Hold <kbd>⌥</kbd> (macOS) or <kbd>Ctrl</kbd> (Windows/Linux) over one paragraph to translate or restore just that block. |
| **Selection card** | Translate any selection, hear it with natural Gemini TTS (browser voice fallback), or ask for a 1-click explanation of idioms and nuance. |
| **Page TL;DR** | Summarize a long article into key takeaways in a floating card. |
| **Type in your language** | Tap <kbd>Space</kbd> three times in any comment box or editor to translate your draft in place — with Undo. |
| **Glossary & fallback** | Pin exact terminology (globally or per site) and fail over to a backup provider on rate limits. Local endpoints never silently fall back to the cloud. |
| **Light & dark, 6 UI languages** | English, 한국어, 日本語, 简体中文, 繁體中文, Español · 16 target languages. |

<details>
<summary><b>Screenshots</b></summary>
<br>
<table>
  <tr>
    <td width="32%" valign="top" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/popup-en-dark.png">
        <img src="docs/assets/popup-en-light.png" alt="OwnRead popup" width="100%">
      </picture>
      <br><sub>Popup: provider switcher, modes, live budget</sub>
    </td>
    <td width="68%" valign="top" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/options-en-dark.png">
        <img src="docs/assets/options-en-light.png" alt="OwnRead options page" width="100%">
      </picture>
      <br><sub>Options: cloud keys and local / OpenAI-compatible endpoints</sub>
    </td>
  </tr>
</table>
</details>

## Quick start

1. **Download** `ownread-*-chrome.zip` (or `-firefox.zip`) from the [latest release](https://github.com/wooj1nBot/ownread/releases/latest) and unzip it.
2. **Load it** — open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the folder. (Firefox: `about:debugging` → *Load Temporary Add-on*.)
3. **Connect a model** — the 1-minute setup detects your key type (`AIza…`, `sk-…`, `sk-ant-…`), links to the official key page, and verifies it with a single ping. No key? Start with the free Gemini tier or a local Ollama model.

Then press <kbd>⌥</kbd><kbd>T</kbd> (<kbd>Alt</kbd>+<kbd>T</kbd>) on any page.

| Shortcut | Action |
| :-- | :-- |
| <kbd>⌥</kbd><kbd>T</kbd> / <kbd>Alt</kbd>+<kbd>T</kbd> | Translate page / restore original |
| <kbd>⌥</kbd><kbd>⇧</kbd><kbd>T</kbd> / <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | Switch Bilingual ↔ Replace |
| Hold <kbd>⌥</kbd> / <kbd>Ctrl</kbd> over a paragraph | Translate just that paragraph |
| <kbd>Space</kbd> × 3 in a text box | Translate what you typed |

<details>
<summary><b>Build from source</b></summary>

Requires Node.js 20+ and `pnpm` (`corepack enable`).

```bash
git clone https://github.com/wooj1nBot/ownread.git
cd ownread
pnpm install
pnpm build            # Chrome MV3  → .output/chrome-mv3
pnpm build:firefox    # Firefox MV3 → .output/firefox-mv3
```

</details>

## How it works

```mermaid
flowchart LR
  A["Web page"] -->|"visible paragraphs"| B["DOM engine<br/>(content script)"]
  B -->|"batched, tagged text"| C["Background worker"]
  C -->|"cache hit · $0"| D[("Local cache<br/>IndexedDB")]
  C -->|"budget check"| E["Budget guard"]
  C -->|"your API key, direct"| F["Gemini · OpenAI · Claude<br/>or local LLM"]
  F -->|"streamed translation"| C
  C --> B
  B -->|"Bilingual or Replace,<br/>layout preserved"| A
```

- Only visible text on pages where **you** trigger translation is sent, and only to the endpoint you configured.
- Inline formatting travels as lightweight placeholders (`<t0>…</t0>`, `<c1/>`) and is rebuilt from the page's own elements — model output is never injected as HTML.
- Page styles are injected with `chrome.scripting.insertCSS`, so it works on strict-CSP sites like GitHub, Reddit and X.

## Privacy

Zero backend servers, zero analytics, zero telemetry. Read the full [privacy policy](./PRIVACY.md).

<details>
<summary><b>Benchmarks</b></summary>
<br>

Measured on 3 genres (30 paragraphs) and a 40-paragraph engineering article with the default `Fast` tier, judged blind by `gemini-3.8-flash` on a 10-point rubric:

| Provider (default Fast model) | 3 articles cost | Judge (30 para) | 40-para cost | First batch | Judge (40 para) | Tag integrity |
| :-- | --: | --: | --: | --: | --: | --: |
| **OpenAI** (`gpt-6-luna`) | **$0.00160** | **9.66** | **$0.00195** | 2.46s | 8.80 | **100%** |
| **Anthropic** (`claude-haiku-5-5`) | $0.00275 | 9.61 | $0.00316 | 2.34s | **9.73** | **100%** |
| **Google** (`gemini-3.5-flash-lite`) | $0.00808 *(free tier $0)* | 9.44 | $0.01008 | **1.56s** | 9.45 | **100%** |

With streaming on, the first paragraph appears in roughly 1–1.8 s. Reproduce with `pnpm bench:dry` (offline) or `pnpm bench:r4` (live, needs `.env` keys).

</details>

<details>
<summary><b>Development</b></summary>

```bash
pnpm dev             # WXT dev server with HMR (Chrome)
pnpm dev:firefox     # Firefox
pnpm check           # typecheck · lint · harness · unit & hook tests
pnpm test            # Vitest suite
pnpm zip             # Release zips (also :firefox)
```

Agent and contributor conventions live in [AGENTS.md](./AGENTS.md) and [PRODUCT.md](./PRODUCT.md).

</details>

## Contributing

New UI translations, site-specific fixes, provider adapters and benchmarks are all welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md). Found a security issue? Please follow [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © OwnRead contributors.

<sub>Provider marks come from the MIT-licensed `@lobehub/icons-static-svg` and are used only to identify official APIs. Google, Gemini, OpenAI, ChatGPT, Anthropic and Claude are trademarks of their respective owners. OwnRead is an independent project and is not affiliated with or endorsed by them.</sub>
