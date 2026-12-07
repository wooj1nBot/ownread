/**
 * Page-level translation layout styles injected via `chrome.scripting.insertCSS`
 * (extension origin — 100% exempt from strict website CSP headers such as Reddit, GitHub, and X).
 */
export const PAGE_TRANSLATION_CSS = `
html[data-cl-mode="replace"] [data-cl-orig="true"] {
  display: none !important;
}

[data-cl-orig="true"] {
  display: contents;
}

.cl-translation-block {
  display: block !important;
  margin-top: 0.45em !important;
  margin-bottom: 0.1em !important;
  padding-left: 0.78em !important;
  border-left: 2px solid rgba(0, 113, 227, 0.58) !important;
  color: inherit;
  opacity: 0.92;
  font-size: 0.95em;
  line-height: 1.68;
  letter-spacing: -0.01em;
  word-break: keep-all;
  transition: border-color 150ms ease, opacity 150ms ease;
}

[data-cl-block-id]:hover > .cl-translation-block {
  border-left-color: rgba(0, 113, 227, 0.92) !important;
  opacity: 1;
}

html[data-cl-mode="replace"] .cl-translation-block {
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  padding-left: 0 !important;
  border-left: none !important;
  opacity: 1;
  font-size: inherit;
}

.cl-translation-inline {
  display: inline !important;
  margin-left: 0.45em !important;
  padding-left: 0.45em !important;
  border-left: 2px solid rgba(0, 113, 227, 0.58) !important;
  color: inherit;
  opacity: 0.92;
}

html[data-cl-mode="replace"] .cl-translation-inline {
  margin-left: 0 !important;
  padding-left: 0 !important;
  border-left: none !important;
  opacity: 1;
}

.cl-loading-indicator {
  display: inline-block !important;
  margin-left: 0.5em !important;
  width: 0.42em !important;
  height: 0.42em !important;
  border-radius: 9999px !important;
  background: rgba(0, 113, 227, 0.78) !important;
  vertical-align: middle !important;
  animation: cl-pulse 1.3s ease-in-out infinite !important;
}

@keyframes cl-pulse {
  0%, 100% { opacity: 0.22; transform: scale(0.88); }
  50% { opacity: 0.95; transform: scale(1.08); }
}
`;
