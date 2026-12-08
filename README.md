# OwnRead

**Read the web in your language with your own AI API credits or local LLMs — zero middleman servers, ~1s live streaming, hard monthly budget cap.**

> **Languages:** **English** · [한국어 (Korean)](./README.ko.md)

OwnRead is an open-source **Chrome / Chromium & Firefox (Manifest V3)** bilingual webpage translation extension designed for everyday AI subscribers (**Google AI Pro / Ultra**, **ChatGPT Pro / Business**, **Claude Max / Team**, **Gemini Free Tier**) and local LLM users (**Ollama**, **LM Studio**, **OpenRouter**, **Groq**, **DeepSeek**) who want fast, high-quality webpage translation without paying for yet another wrapper subscription.

Your API keys stay strictly inside `chrome.storage.local` and talk directly to your chosen official or local endpoint — no proxy server, no telemetry, no account required.

---

## Highlights

- **1-Minute Setup Sheet & Multi-Provider Switching:** Auto-detects key provider (`AIza...`, `sk-...`, `sk-ant-...`), links directly to official credit-claim & key pages, verifies connection with a single ping, and lets you switch providers or `Fast` / `Quality` tiers right from the Popup header.
- **OpenAI-Compatible & Local LLM Support:** Connect **Ollama** (`http://localhost:11434/v1`), **LM Studio**, **OpenRouter**, **Groq**, **DeepSeek**, or any OpenAI-compatible server with 1-click presets, optional API key, and origin-scoped permissions. Local endpoints run at `$0` and never silently fail over to cloud APIs.
- **~1s First-Paragraph SSE Streaming:** Incrementally parses and renders each translated paragraph the instant it completes across **Google Gemini**, **OpenAI**, **Anthropic Claude**, and compatible endpoints (`~0.8–1.8s` to first paragraph).
- **Lossless XML DOM Engine & CSP Immunity:**
  - Instant `0ms` switching between **Bilingual**, **Replace**, and **Original** (`⌥T` / `⌥⇧T` on macOS, `Alt+T` / `Alt+Shift+T` on Windows/Linux).
  - Preserves `<a>` links, `<strong>`/`<em>` formatting, and `<code>` blocks via XSS-safe XML `<t0>`/`<c1/>` node cloning (never uses `innerHTML`).
  - Uses `chrome.scripting.insertCSS` + Shadow DOM `adoptedStyleSheets` so layout, dark mode, and styling work cleanly even on strict-CSP sites like Reddit, GitHub, and X.
- **Interactive Reading & Writing Tools:**
  - **Hover-to-Translate (`⌥` on macOS / `Ctrl` on Windows & Linux):** Hover any single paragraph and tap the trigger key to translate or restore just that block.
  - **1-Click Page TL;DR Summary:** Condenses any article into a concise overview + key bullet takeaways in a draggable floating card (from Popup or Status Pill).
  - **Selection Card with Hybrid AI TTS & 1-Click "Explain":** Listen to natural pronunciation powered by `gemini-3.8-flash-lite-tts` (CSP-exempt Web Audio API with automatic high-quality browser voice fallback) and get instant idiom/nuance breakdowns.
  - **Input Box Translation (`Space ×3` + Undo):** Tap Space 3 times inside comment boxes, GitHub issues, or email editors (including CJK IME and Shadow DOM composers) to translate your draft in place with 1-click Undo.
  - **Custom Glossary & Automatic Provider Fallback:** Pin exact terminology globally or per-domain (subdomain-aware, cache-deterministic), and automatically fail over to a backup cloud provider on 429/quota/network errors.
- **Agentic Cost & Quality Optimizations (Empirically Verified):**
  - **Progressive Viewport Batching (`3 → 10`)** + **Read-Only Sliding 2-Sentence Context** eliminates batch-boundary tone drift without extra Scout API calls.
  - **Cache-Friendly Static System Prompts** unlock automatic Anthropic/OpenAI prompt caching across batches.
  - **Zero-Cost Client QA Guard** strips hallucinated extra tags at `$0` / `0ms` and surgically retries only dropped/inverted required tags or stray foreign-script glitches.
  - **In-Flight Deduplication**, **Reader Focus Mode** (skips `<nav>`, `<footer>`, `<aside>`), and **Floating 1-Click "Polish"** (upgrades one paragraph with the flagship Quality model).
- **Hard Budget Protection, OS Dark Mode & Local Cache:**
  - Real-time token/cost ledger with 80% warning & 100% hard stop (`BudgetGuard`).
  - 2-tier Memory + IndexedDB cache (30-day TTL, model & glossary-aware cache keys — revisiting pages costs `$0`).
  - Automatic Light / Dark appearance syncing with OS and page backgrounds across Popup, Options, Onboarding, and Shadow DOM overlays.
- **Global First & Least-Privilege MV3 Security:** **6 full UI languages** (`English`, `한국어`, `日本語`, `简体中文`, `繁體中文`, `Español`), **16 translation target languages**, and zero `<all_urls>` install warning. Optional host permissions are requested only when you opt into global selection/hover/input features, per-domain auto-translation, or custom endpoints.

---

## Empirical 3-Provider Benchmark (Live API + Blind LLM-as-a-Judge)

Measured across 3 genres (30 paragraphs: systems engineering, AI research, editorial) and a 40-paragraph long engineering deep dive using OwnRead v2's default pipeline (`Fast` tier + Anti-Translationese + Sliding Context + Progressive `3 → 10` batching), evaluated blind by `gemini-3.8-flash` (10-point Rubric-MQM scale):

| Provider (Default Fast Model) | 3 Articles (30 para) Cost | Judge Score (30 para) | 40-Para Long Article Cost | 40-Para First Batch | 40-Para Judge | Tag Integrity |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **OpenAI** (`gpt-6-luna`) | **$0.00160** (~$0.0005/art) | **9.66 / 10** | **$0.00195** (-95% vs Sol) | 2.46s | 8.80 / 10 | **100%** |
| **Anthropic** (`claude-haiku-5-5`) | $0.00275 *(1.6K cached)* | **9.61 / 10** | $0.00316 (-95% vs Sonnet) | 2.34s | **9.73 / 10** | **100%** |
| **Google** (`gemini-3.5-flash-lite`) | $0.00808 *(Free tier $0)* | **9.44 / 10** | $0.01008 (-29% vs 3.8 Flash) | **1.56s** | 9.45 / 10* | **100%** |

*With SSE streaming enabled in production, the first translated paragraph appears on screen in ~1.0–1.8s.*

Reproduce benchmarks locally (offline dry-run or live with your `.env` keys):

```bash
pnpm bench:dry      # Offline dry-run simulation ($0)
pnpm bench:r4       # Live Round 4 A/B/C suite (requires .env keys)
```

---

## Quick Install

### Option A: Load Pre-Built Extension from GitHub Releases
1. Download the latest `ownread-*-chrome.zip` (or `ownread-*-firefox.zip`) from the **[Releases](https://github.com/wooj1nBot/ownread/releases)** page and unzip it.
2. Open `chrome://extensions` in Chrome, Brave, Arc, or Edge (or `about:debugging` in Firefox).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the extracted folder.
5. Complete the 1-minute onboarding setup with your Gemini, OpenAI, Anthropic, or local Ollama endpoint.

### Option B: Build from Source

Requires Node.js 20+ and `pnpm` (`corepack enable`).

```bash
git clone https://github.com/wooj1nBot/ownread.git
cd ownread
pnpm install
pnpm build
```

Then open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `.output/chrome-mv3`.

---

## Development & Verification Scripts

```bash
pnpm dev             # WXT dev server with HMR (Chrome MV3)
pnpm dev:firefox     # WXT dev server for Firefox MV3
pnpm check           # Full verification gate (typecheck + lint + harness + unit & hook tests)
pnpm typecheck       # Strict TypeScript check (tsc --noEmit)
pnpm lint            # ESLint + custom OwnRead architectural/security/dark-mode rules
pnpm harness:lint    # Agent harness & rule integrity check
pnpm test            # Vitest unit test suite (incl. 100% 6-locale i18n parity check)
pnpm build           # Production Chrome MV3 build (.output/chrome-mv3)
pnpm build:firefox   # Production Firefox MV3 build (.output/firefox-mv3)
pnpm zip             # Package Chrome MV3 zip (.output/ownread-*-chrome.zip)
pnpm zip:firefox     # Package Firefox MV3 zip (.output/ownread-*-firefox.zip)
```

---

## Privacy & Security

- **Zero backend servers, zero analytics, zero telemetry.**
- API keys are stored exclusively in browser-local `chrome.storage.local`.
- Only visible text blocks on pages where you explicitly trigger an action are sent directly to your configured AI endpoint.
- Read the full [Privacy Policy](./PRIVACY.md).

---

## Contributing & License

Contributions (new UI translations, site-specific DOM fixes, provider adapters, and benchmark suites) are warmly welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) to get started.

- **License:** [MIT License](./LICENSE)
- **Third-Party Attribution & Trademarks:** Provider brand marks are sourced from MIT-licensed `@lobehub/icons-static-svg` strictly to identify official API providers. Google, Gemini, OpenAI, ChatGPT, Anthropic, and Claude are trademarks of their respective owners. OwnRead is an independent open-source project and is not affiliated with or endorsed by Google, OpenAI, or Anthropic.
