# Contributing to OwnRead

Thank you for your interest in contributing to **OwnRead**!

## Core Design Principles

Please keep these non-negotiable principles in mind when submitting PRs:

1. **Zero Middleman Servers & Zero Telemetry:** OwnRead must never send user text, URLs, or API keys to any server other than the official provider API explicitly configured by the user.
2. **Least-Privilege Manifest V3:** Never add `<all_urls>` to required `host_permissions`. Keep optional site access gated behind `optional_host_permissions`.
3. **XSS-Safe Lossless DOM Rendering:** Never pass untrusted LLM output to `innerHTML`. Always reconstruct markup via cloned DOM nodes and text nodes (`src/core/translator/inline-markup.ts`).
4. **100% UI Localization Parity:** Every static phrase added via `t(lang, ko, en)` must have matching translations in `src/ui/i18n/translations.ts` for `ja`, `zh-CN`, `zh-TW`, and `es`. Our unit test (`tests/unit/i18n.test.ts`) automatically enforces this.

## Local Setup

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Load `.output/chrome-mv3` in `chrome://extensions` with **Developer mode** enabled.

## Running Translation Benchmarks

```bash
# Offline pipeline simulation (no API keys required)
pnpm bench:dry

# Live A/B/C experiments (copy .env.example to .env first; never commit .env)
cp .env.example .env
pnpm bench:r4
```

## Submitting a Pull Request

1. Fork the repository and create a focused feature/fix branch.
2. Ensure `pnpm typecheck`, `pnpm test`, and `pnpm build` all pass cleanly.
3. Keep PR descriptions concise and explain the user-facing impact (screenshots appreciated for UI/DOM fixes).
