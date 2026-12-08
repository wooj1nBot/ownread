/**
 * Page-level translation styles injected via `chrome.scripting.insertCSS` (and `adoptedStyleSheets`
 * inside Open Shadow DOMs — 100% exempt from strict CSP headers on Reddit, GitHub, and X).
 *
 * Uses custom HTML tags (`<ownread-tr>`, `<ownread-dot>`) so website `span` / `div` / `p` / `font`
 * CSS selectors NEVER accidentally collide with OwnRead's injected elements.
 * Uses CSS logical properties (`*-inline-start`) + `dir="auto"` for seamless LTR & RTL support.
 */
export const PAGE_TRANSLATION_CSS = `
/* Opt-in line-clamp release ONLY for flex-height cards verified without rigid pixel height */
html[data-cl-mode="bilingual"] [data-cl-unclamp="true"],
[data-cl-unclamp="true"] {
  -webkit-line-clamp: unset !important;
  line-clamp: unset !important;
}

ownread-tr.cl-tr-block {
  display: block !important;
  margin-top: 0.42em !important;
  margin-bottom: 0.14em !important;
  padding-inline-start: 0.72em !important;
  border-inline-start: 2px solid rgba(0, 113, 227, 0.52) !important;
  text-indent: 0 !important;
  color: inherit;
  opacity: 0.95;
  font-size: 0.96em;
  line-height: 1.62;
  overflow-wrap: break-word;
  animation: cl-fade-in 150ms ease-out both;
  transition: border-inline-start-color 150ms ease, opacity 150ms ease;
}

/* Clean typography variant for headings, centered/right-aligned text, table cells & narrow boxes */
ownread-tr.cl-tr-block.cl-tr-clean {
  margin-top: 0.28em !important;
  padding-inline-start: 0 !important;
  border-inline-start: none !important;
  font-size: 0.92em;
  line-height: 1.48;
  opacity: 0.93;
}

ownread-tr.cl-tr-block:hover {
  border-inline-start-color: rgba(0, 113, 227, 0.92) !important;
  opacity: 1;
}

ownread-tr.cl-tr-inline {
  display: inline !important;
  margin-inline-start: 0.42em !important;
  padding-inline-start: 0.42em !important;
  border-inline-start: 1.5px solid rgba(0, 113, 227, 0.48) !important;
  text-indent: 0 !important;
  color: inherit;
  opacity: 0.95;
  overflow-wrap: break-word;
  animation: cl-fade-in 150ms ease-out both;
}

ownread-tr.cl-tr-inline.cl-tr-clean {
  margin-inline-start: 0.35em !important;
  padding-inline-start: 0 !important;
  border-inline-start: none !important;
}

ownread-tr:lang(ko),
ownread-tr:lang(ja),
ownread-tr:lang(zh-CN),
ownread-tr:lang(zh-TW) {
  letter-spacing: normal;
}

ownread-tr:lang(ko) {
  word-break: keep-all;
}

ownread-dot.cl-loading-indicator {
  display: inline-block !important;
  margin-inline-start: 0.45em !important;
  width: 0.42em !important;
  height: 0.42em !important;
  border-radius: 9999px !important;
  background: rgba(0, 113, 227, 0.78) !important;
  vertical-align: middle !important;
  animation: cl-pulse 1.3s ease-in-out infinite !important;
}

[data-cl-hover-hint="true"] {
  outline: 1.5px dashed rgba(0, 113, 227, 0.58) !important;
  outline-offset: 3px !important;
  border-radius: 4px !important;
}

@keyframes cl-fade-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 0.95;
    transform: translateY(0);
  }
}

@keyframes cl-pulse {
  0%, 100% { opacity: 0.22; transform: scale(0.88); }
  50% { opacity: 0.95; transform: scale(1.08); }
}
`;
