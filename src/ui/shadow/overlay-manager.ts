import { getStylePresetName, STYLE_PRESETS } from '@/core/translator/presets';
import type {
  DisplayMode,
  StylePresetId,
  TabStatusSnapshot,
  TargetLanguage,
  UiLanguage,
} from '@/core/types';
import { t, tf } from '@/ui/i18n/messages';

const OVERLAY_CSS = `
:host {
  all: initial;
  --cl-surface: rgba(255, 255, 255, 0.94);
  --cl-surface-solid: #ffffff;
  --cl-header: rgba(245, 245, 247, 0.84);
  --cl-footer: rgba(250, 250, 252, 0.92);
  --cl-text: #1d1d1f;
  --cl-muted: #6e6e73;
  --cl-subtle: #86868b;
  --cl-border: rgba(0, 0, 0, 0.12);
  --cl-border-soft: rgba(0, 0, 0, 0.08);
  --cl-hover: rgba(0, 0, 0, 0.06);
  --cl-active-bg: #1d1d1f;
  --cl-active-fg: #ffffff;
  --cl-accent: #0071e3;
  --cl-green: #1d8f4e;
  --cl-green-soft: rgba(29, 143, 78, 0.12);
  --cl-red: #d92d20;
  --cl-red-soft: rgba(217, 45, 32, 0.09);
  --cl-shadow: 0 10px 30px rgba(0, 0, 0, 0.14), 0 1px 2px rgba(0, 0, 0, 0.05);
  --cl-card-shadow: 0 18px 46px -8px rgba(0, 0, 0, 0.2), 0 2px 6px rgba(0, 0, 0, 0.06);

  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Pretendard Variable", sans-serif;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--cl-text);
  -webkit-font-smoothing: antialiased;
}

:host([data-theme="dark"]) {
  --cl-surface: rgba(28, 28, 30, 0.90);
  --cl-surface-solid: #2c2c2e;
  --cl-header: rgba(44, 44, 46, 0.86);
  --cl-footer: rgba(36, 36, 38, 0.92);
  --cl-text: #f5f5f7;
  --cl-muted: #a1a1a6;
  --cl-subtle: #8e8e93;
  --cl-border: rgba(255, 255, 255, 0.15);
  --cl-border-soft: rgba(255, 255, 255, 0.09);
  --cl-hover: rgba(255, 255, 255, 0.10);
  --cl-active-bg: #f5f5f7;
  --cl-active-fg: #1d1d1f;
  --cl-accent: #0a84ff;
  --cl-green: #30d158;
  --cl-green-soft: rgba(48, 209, 88, 0.16);
  --cl-red: #ff453a;
  --cl-red-soft: rgba(255, 69, 58, 0.16);
  --cl-shadow: 0 12px 32px rgba(0, 0, 0, 0.45), 0 1px 2px rgba(0, 0, 0, 0.3);
  --cl-card-shadow: 0 22px 54px -8px rgba(0, 0, 0, 0.6), 0 2px 8px rgba(0, 0, 0, 0.35);
}

* {
  box-sizing: border-box;
}

.cl-sel-btn {
  position: fixed;
  z-index: 2147483646;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 9999px;
  border: 0.5px solid var(--cl-border);
  background: var(--cl-surface);
  backdrop-filter: blur(16px);
  color: var(--cl-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: pointer;
  box-shadow: var(--cl-shadow);
  transition: transform 0.12s ease, background 0.12s ease;
}

.cl-sel-btn::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--cl-accent);
}

.cl-sel-btn:hover {
  background: var(--cl-surface-solid);
  transform: translateY(-1px);
}

.cl-card {
  position: fixed;
  z-index: 2147483647;
  width: min(392px, calc(100vw - 24px));
  max-height: min(440px, calc(100vh - 24px));
  display: flex;
  flex-direction: column;
  background: var(--cl-surface);
  backdrop-filter: blur(22px);
  color: var(--cl-text);
  border: 0.5px solid var(--cl-border);
  border-radius: 14px;
  box-shadow: var(--cl-card-shadow);
  overflow: hidden;
}

.cl-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  background: var(--cl-header);
  border-bottom: 0.5px solid var(--cl-border-soft);
  cursor: grab;
  user-select: none;
}

.cl-card-header:active {
  cursor: grabbing;
}

.cl-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--cl-text);
}

.cl-badge {
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0;
  padding: 1.5px 7px;
  border-radius: 9999px;
  background: var(--cl-hover);
  color: var(--cl-muted);
}

.cl-badge-cache {
  background: var(--cl-green-soft);
  color: var(--cl-green);
}

.cl-select {
  font-size: 11.5px;
  padding: 3px 7px;
  border-radius: 7px;
  border: 0.5px solid var(--cl-border);
  background: var(--cl-surface-solid);
  color: var(--cl-text);
  cursor: pointer;
  outline: none;
}

.cl-icon-btn {
  border: none;
  background: transparent;
  color: var(--cl-subtle);
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1;
}

.cl-icon-btn:hover {
  background: var(--cl-hover);
  color: var(--cl-text);
}

.cl-card-body {
  padding: 13px 15px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.cl-orig-text {
  font-size: 12px;
  color: var(--cl-muted);
  padding-bottom: 10px;
  border-bottom: 0.5px solid var(--cl-border-soft);
  max-height: 90px;
  overflow-y: auto;
  white-space: pre-wrap;
  line-height: 1.55;
}

.cl-trans-text {
  font-size: 13.5px;
  color: var(--cl-text);
  line-height: 1.68;
  letter-spacing: -0.01em;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.cl-trans-text:lang(ko),
.cl-explain-text:lang(ko) {
  word-break: keep-all;
}

.cl-error {
  font-size: 12px;
  color: var(--cl-red);
  background: var(--cl-red-soft);
  border-radius: 8px;
  padding: 8px 10px;
}

.cl-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  border-top: 0.5px solid var(--cl-border-soft);
  background: var(--cl-footer);
}

.cl-footer-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.cl-btn-small {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0.5px solid var(--cl-border);
  background: var(--cl-surface-solid);
  color: var(--cl-text);
  border-radius: 7px;
  padding: 4px 9px;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.cl-btn-small:hover:not(:disabled) {
  background: var(--cl-hover);
}

.cl-btn-small:disabled {
  opacity: 0.55;
  cursor: wait;
}

.cl-btn-small.active {
  border-color: var(--cl-accent);
  color: var(--cl-accent);
}

.cl-explain-box {
  margin-top: 2px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--cl-header);
  border: 0.5px solid var(--cl-border-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cl-explain-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--cl-accent);
}

.cl-explain-text {
  font-size: 12.2px;
  color: var(--cl-text);
  line-height: 1.62;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.cl-pill {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 7px 5px 11px;
  border-radius: 9999px;
  background: var(--cl-surface);
  color: var(--cl-text);
  border: 0.5px solid var(--cl-border);
  box-shadow: var(--cl-shadow);
  backdrop-filter: blur(18px);
  font-size: 11.5px;
  letter-spacing: -0.01em;
  transition: opacity 200ms ease, padding 180ms ease, transform 180ms ease;
}

.cl-pill.cl-pill-collapsed {
  padding: 5px 10px;
  opacity: 0.72;
}

.cl-pill.cl-pill-collapsed:hover {
  opacity: 1;
}

.cl-pill.cl-pill-collapsed .cl-pill-controls {
  display: none;
}

.cl-pill-controls {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.cl-pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--cl-green);
  flex-shrink: 0;
}

.cl-pill-dot.loading {
  background: var(--cl-accent);
  animation: cl-blink 1.2s infinite ease-in-out;
}

.cl-pill-dot.error {
  background: var(--cl-red);
}

@keyframes cl-blink {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}

.cl-pill-btn {
  border: none;
  background: transparent;
  color: var(--cl-muted);
  border-radius: 9999px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.cl-pill-btn:hover {
  background: var(--cl-hover);
  color: var(--cl-text);
}

.cl-pill-btn.active {
  background: var(--cl-active-bg);
  color: var(--cl-active-fg);
  font-weight: 600;
}

.cl-pill-btn-accent {
  background: var(--cl-accent);
  color: #ffffff;
  font-weight: 600;
}

.cl-pill-btn-accent:hover {
  background: var(--cl-accent);
  color: #ffffff;
  opacity: 0.9;
}

.cl-toast {
  position: fixed;
  right: 18px;
  bottom: 62px;
  z-index: 2147483646;
  max-width: 350px;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 11px;
  background: rgba(29, 29, 31, 0.94);
  border: 0.5px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(16px);
  color: #ffffff;
  font-size: 12px;
  line-height: 1.5;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.28);
}

.cl-toast-action {
  flex-shrink: 0;
  border: none;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
  padding: 3px 9px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.cl-toast-action:hover {
  background: rgba(255, 255, 255, 0.28);
}

.cl-summary-card {
  width: min(420px, calc(100vw - 24px));
  max-height: min(520px, calc(100vh - 36px));
}

.cl-summary-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--cl-muted);
  padding-bottom: 8px;
  border-bottom: 0.5px solid var(--cl-border-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cl-polish-float {
  position: fixed;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 9999px;
  border: 0.5px solid var(--cl-border);
  background: var(--cl-surface);
  backdrop-filter: blur(16px);
  color: var(--cl-text);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: -0.01em;
  cursor: pointer;
  box-shadow: var(--cl-shadow);
  transition: opacity 140ms ease, transform 140ms ease, background-color 140ms ease, color 140ms ease;
  user-select: none;
}

.cl-polish-float:hover:not(:disabled) {
  background: var(--cl-surface-solid);
  color: var(--cl-accent);
  transform: translateY(-1px);
}

.cl-polish-float-dot {
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  background: var(--cl-accent);
}

.cl-polish-float[data-state="loading"] {
  cursor: wait;
  color: var(--cl-accent);
}

.cl-polish-float[data-state="loading"] .cl-polish-float-dot {
  animation: cl-blink 1.1s infinite ease-in-out;
}

.cl-polish-float[data-state="done"] {
  cursor: default;
  color: var(--cl-green);
}

.cl-polish-float[data-state="done"] .cl-polish-float-dot {
  background: var(--cl-green);
}
`;

export interface OverlayHandlers {
  onSelectTranslate: (text: string, stylePreset: StylePresetId) => Promise<{
    translatedText: string;
    fromCache: boolean;
  }>;
  onExplainSelection?: (
    text: string,
    translatedText?: string,
  ) => Promise<{
    explanation: string;
    fromCache: boolean;
  }>;
  onSynthesizeSpeech?: (text: string) => Promise<{
    engine: 'gemini' | 'fallback';
    audioBase64?: string;
    mimeType?: string;
    fromCache?: boolean;
  }>;
  onSummarizePage?: () => Promise<{
    summary: string;
    fromCache: boolean;
  }>;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  onRestoreOriginal: () => void;
  onRetry?: () => void;
}

const NOVELTY_VOICE_RE =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;

function pickBestBrowserVoice(targetLocale: string): SpeechSynthesisVoice | null {
  try {
    const voices = window.speechSynthesis?.getVoices?.() ?? [];
    if (voices.length === 0) return null;

    const normalizedTarget = targetLocale.toLowerCase();
    const baseLang = normalizedTarget.split('-')[0] ?? 'en';

    const candidates = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
    if (candidates.length === 0) return null;

    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -Infinity;

    for (const v of candidates) {
      const name = v.name.toLowerCase();
      let score = 0;
      if (NOVELTY_VOICE_RE.test(name)) score -= 100;
      if (/natural|neural|online/.test(name)) score += 40;
      if (/google/.test(name)) score += 30;
      if (/enhanced|premium|siri/.test(name)) score += 25;
      if (/samantha|daniel|karen|moira|tessa|kyoko|otoya|yuna|tingting|meijia|monica|paulina/.test(name)) {
        score += 15;
      }
      if (v.lang.toLowerCase() === normalizedTarget) score += 10;
      if (v.default) score += 4;

      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }

    return best;
  } catch {
    return null;
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function resolveSpeechLang(text: string): string {
  const letters = text.replace(/[\p{P}\p{S}\p{N}\s]+/gu, '');
  if (letters.length > 0) {
    if ((letters.match(/[\uAC00-\uD7A3]/g) ?? []).length / letters.length >= 0.35) return 'ko-KR';
    if ((letters.match(/[\u3040-\u309F\u30A0-\u30FF]/g) ?? []).length >= 2) return 'ja-JP';
    if ((letters.match(/[\u4E00-\u9FFF]/g) ?? []).length / letters.length >= 0.45) return 'zh-CN';
    if ((letters.match(/[\u0400-\u04FF]/g) ?? []).length / letters.length >= 0.45) return 'ru-RU';
    if ((letters.match(/[\u0E00-\u0E7F]/g) ?? []).length / letters.length >= 0.45) return 'th-TH';
    if ((letters.match(/[\u0600-\u06FF]/g) ?? []).length / letters.length >= 0.45) return 'ar-SA';
    if ((letters.match(/[\u0900-\u097F]/g) ?? []).length / letters.length >= 0.45) return 'hi-IN';
  }
  const pageLang = document.documentElement?.lang?.trim();
  if (pageLang && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(pageLang)) {
    return pageLang;
  }
  return 'en-US';
}

function parseRgbLuminance(bg: string): number | null {
  const m = bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/i);
  if (!m) return null;
  const alpha = m[4] !== undefined ? Number(m[4]) : 1;
  if (alpha < 0.15) return null;
  const r = Number(m[1]) / 255;
  const g = Number(m[2]) / 255;
  const b = Number(m[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function detectPageDarkMode(): boolean {
  try {
    const bodyBg = document.body ? window.getComputedStyle(document.body).backgroundColor : '';
    const bodyLum = parseRgbLuminance(bodyBg);
    if (bodyLum !== null) return bodyLum < 0.45;

    const htmlBg = document.documentElement
      ? window.getComputedStyle(document.documentElement).backgroundColor
      : '';
    const htmlLum = parseRgbLuminance(htmlBg);
    if (htmlLum !== null) return htmlLum < 0.45;

    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

export class ShadowOverlayManager {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private selBtn: HTMLButtonElement | null = null;
  private card: HTMLDivElement | null = null;
  private summaryCard: HTMLDivElement | null = null;
  private pill: HTMLDivElement | null = null;
  private pillEls: {
    dot: HTMLSpanElement;
    label: HTMLSpanElement;
    retryBtn: HTMLButtonElement | null;
    bilingualBtn: HTMLButtonElement;
    replaceBtn: HTMLButtonElement;
    summaryBtn: HTMLButtonElement | null;
    restoreBtn: HTMLButtonElement;
  } | null = null;
  private pillCollapseTimer: number | null = null;
  private pillHovered = false;
  private latestStatus: TabStatusSnapshot | null = null;
  private toast: HTMLDivElement | null = null;
  private toastTimer: number | null = null;
  private polishBtn: HTMLButtonElement | null = null;
  private polishBlockId: string | null = null;
  private polishShowTimer: number | null = null;
  private polishHideTimer: number | null = null;
  private polishDoneTimer: number | null = null;
  private polishHovered = false;
  private polishLocked = false;
  private speakingCard = false;
  private speechSessionId = 0;
  private audioCtx: AudioContext | null = null;
  private activeAudioSource: AudioBufferSourceNode | null = null;
  private pageHideBound = false;

  private currentStylePreset: StylePresetId = 'natural';
  private uiLang: UiLanguage = 'ko';
  private targetLang: TargetLanguage = 'ko';
  private readonly handlers: OverlayHandlers;

  constructor(handlers: OverlayHandlers) {
    this.handlers = handlers;
  }

  setPreferences(prefs: {
    stylePreset: StylePresetId;
    uiLang: UiLanguage;
    targetLang?: TargetLanguage;
  }): void {
    this.currentStylePreset = prefs.stylePreset;
    this.uiLang = prefs.uiLang;
    if (prefs.targetLang) {
      this.targetLang = prefs.targetLang;
    }
    if (this.pillEls) {
      this.pillEls.bilingualBtn.textContent = t(this.uiLang, '이중언어', 'Bilingual');
      this.pillEls.replaceBtn.textContent = t(this.uiLang, '번역만', 'Replace');
      this.pillEls.restoreBtn.textContent = t(this.uiLang, '원문', 'Original');
      if (this.pillEls.summaryBtn) {
        this.pillEls.summaryBtn.textContent = t(this.uiLang, '요약', 'TL;DR');
      }
      if (this.pillEls.retryBtn) {
        this.pillEls.retryBtn.textContent = t(this.uiLang, '다시 시도', 'Retry');
      }
    }
  }

  private syncTheme(): void {
    if (!this.host) return;
    this.host.setAttribute('data-theme', detectPageDarkMode() ? 'dark' : 'light');
  }

  private ensureRoot(): ShadowRoot {
    if (this.shadow && this.host?.isConnected) {
      this.syncTheme();
      return this.shadow;
    }
    // Reset any stale element references if host was detached by an aggressive SPA body swap
    this.selBtn = null;
    this.card = null;
    this.summaryCard = null;
    this.pill = null;
    this.pillEls = null;
    this.toast = null;
    this.polishBtn = null;
    this.polishBlockId = null;

    const host = document.createElement('div');
    host.setAttribute('data-cl-root', 'true');
    const shadow = host.attachShadow({ mode: 'open' });
    let appliedAdopted = false;
    try {
      if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(OVERLAY_CSS);
        shadow.adoptedStyleSheets = [sheet];
        appliedAdopted = true;
      }
    } catch {
      appliedAdopted = false;
    }
    if (!appliedAdopted) {
      const style = document.createElement('style');
      style.textContent = OVERLAY_CSS;
      shadow.appendChild(style);
    }
    document.documentElement.appendChild(host);
    this.host = host;
    this.shadow = shadow;
    this.syncTheme();
    return shadow;
  }

  showSelectionButton(rect: DOMRect, text: string): void {
    const shadow = this.ensureRoot();
    this.hideSelectionButton();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cl-sel-btn';
    btn.textContent = t(this.uiLang, '번역', 'Translate');

    const left = Math.min(Math.max(12, rect.right - 20), window.innerWidth - 104);
    const top = Math.min(Math.max(12, rect.bottom + 8), window.innerHeight - 44);
    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.hideSelectionButton();
      void this.openSelectionCard(text, { x: left, y: top });
    });

    shadow.appendChild(btn);
    this.selBtn = btn;
  }

  hideSelectionButton(): void {
    this.selBtn?.remove();
    this.selBtn = null;
  }

  private clampCardToViewport(): void {
    if (!this.card) return;
    const rect = this.card.getBoundingClientRect();
    const maxLeft = Math.max(12, window.innerWidth - rect.width - 12);
    const maxTop = Math.max(12, window.innerHeight - rect.height - 12);
    const nextLeft = Math.min(Math.max(12, rect.left), maxLeft);
    const nextTop = Math.min(Math.max(12, rect.top), maxTop);
    this.card.style.left = `${nextLeft}px`;
    this.card.style.top = `${nextTop}px`;
  }

  async openSelectionCard(
    text: string,
    anchor?: { x: number; y: number },
  ): Promise<void> {
    const shadow = this.ensureRoot();
    this.closeSelectionCard();

    let activePreset = this.currentStylePreset;
    const card = document.createElement('div');
    card.className = 'cl-card';

    const initX = Math.min(
      Math.max(12, anchor?.x ?? window.innerWidth / 2 - 196),
      Math.max(12, window.innerWidth - 404),
    );
    const initY = Math.min(
      Math.max(12, anchor?.y ?? 80),
      Math.max(12, window.innerHeight - 260),
    );
    card.style.left = `${initX}px`;
    card.style.top = `${initY}px`;

    // Draggable Header
    const header = document.createElement('div');
    header.className = 'cl-card-header';

    let dragging = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('select, button')) return;
      dragging = true;
      const r = card.getBoundingClientRect();
      dragOffsetX = e.clientX - r.left;
      dragOffsetY = e.clientY - r.top;
      header.setPointerCapture?.(e.pointerId);
    });
    header.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const r = card.getBoundingClientRect();
      const nx = Math.min(Math.max(12, e.clientX - dragOffsetX), Math.max(12, window.innerWidth - r.width - 12));
      const ny = Math.min(Math.max(12, e.clientY - dragOffsetY), Math.max(12, window.innerHeight - r.height - 12));
      card.style.left = `${nx}px`;
      card.style.top = `${ny}px`;
    });
    header.addEventListener('pointerup', () => {
      dragging = false;
    });
    header.addEventListener('pointercancel', () => {
      dragging = false;
    });

    const brand = document.createElement('div');
    brand.className = 'cl-brand';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'OwnRead';
    const badge = document.createElement('span');
    badge.className = 'cl-badge';
    badge.textContent = t(this.uiLang, '번역 중...', 'Translating...');
    brand.append(titleSpan, badge);

    const rightControls = document.createElement('div');
    rightControls.style.display = 'flex';
    rightControls.style.alignItems = 'center';
    rightControls.style.gap = '6px';

    const presetSelect = document.createElement('select');
    presetSelect.className = 'cl-select';
    for (const preset of Object.values(STYLE_PRESETS)) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = getStylePresetName(preset.id, this.uiLang);
      opt.selected = preset.id === activePreset;
      presetSelect.appendChild(opt);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cl-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeSelectionCard());

    rightControls.append(presetSelect, closeBtn);
    header.append(brand, rightControls);

    // Body
    const body = document.createElement('div');
    body.className = 'cl-card-body';

    const origBox = document.createElement('div');
    origBox.className = 'cl-orig-text';
    origBox.setAttribute('dir', 'auto');
    origBox.textContent = text;

    const transBox = document.createElement('div');
    transBox.className = 'cl-trans-text';
    transBox.setAttribute('dir', 'auto');
    transBox.setAttribute('lang', this.targetLang);
    transBox.textContent = t(this.uiLang, 'AI가 문맥을 번역하고 있습니다...', 'Translating with AI...');

    body.append(origBox, transBox);

    // Footer: Left (Listen TTS + AI Explain), Right (Copy)
    const footer = document.createElement('div');
    footer.className = 'cl-card-footer';

    const leftActions = document.createElement('div');
    leftActions.className = 'cl-footer-group';

    const rightActions = document.createElement('div');
    rightActions.className = 'cl-footer-group';

    // Hybrid TTS button: Gemini 3.8 Flash-Lite TTS (Web Audio API, CSP-exempt) with high-quality browser voice fallback
    const hasSpeech =
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined' &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    if (hasSpeech || this.handlers.onSynthesizeSpeech) {
      const speakBtn = document.createElement('button');
      speakBtn.type = 'button';
      speakBtn.className = 'cl-btn-small';
      speakBtn.title = t(this.uiLang, '원문 발음 듣기', 'Listen to original pronunciation');
      speakBtn.textContent = `🔊 ${t(this.uiLang, '듣기', 'Listen')}`;

      const resetSpeakBtn = () => {
        this.speakingCard = false;
        speakBtn.classList.remove('active');
        speakBtn.textContent = `🔊 ${t(this.uiLang, '듣기', 'Listen')}`;
        speakBtn.title = t(this.uiLang, '원문 발음 듣기', 'Listen to original pronunciation');
      };

      const speakWithBrowserFallback = (sessionId: number) => {
        if (sessionId !== this.speechSessionId || this.card !== card) {
          return;
        }
        if (!hasSpeech) {
          resetSpeakBtn();
          return;
        }
        try {
          window.speechSynthesis.cancel();
          const locale = resolveSpeechLang(text);
          const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
          utterance.lang = locale;
          const bestVoice = pickBestBrowserVoice(locale);
          if (bestVoice) utterance.voice = bestVoice;
          utterance.rate = 0.98;
          utterance.onend = () => {
            if (sessionId === this.speechSessionId && this.card === card) resetSpeakBtn();
          };
          utterance.onerror = () => {
            if (sessionId === this.speechSessionId && this.card === card) resetSpeakBtn();
          };
          this.speakingCard = true;
          speakBtn.classList.add('active');
          speakBtn.textContent = `⏹ ${t(this.uiLang, '중지', 'Stop')}`;
          window.speechSynthesis.speak(utterance);
        } catch {
          resetSpeakBtn();
        }
      };

      speakBtn.addEventListener('click', () => {
        if (this.speakingCard) {
          this.stopSpeech();
          resetSpeakBtn();
          return;
        }

        const sessionId = ++this.speechSessionId;
        this.speakingCard = true;
        speakBtn.classList.add('active');

        if (!this.handlers.onSynthesizeSpeech) {
          speakWithBrowserFallback(sessionId);
          return;
        }

        // Unlock AudioContext synchronously inside user click gesture before async network fetch
        const ctx = this.ensureAudioContext();
        speakBtn.textContent = `… ${t(this.uiLang, '생성 중', 'Loading')}`;

        void this.handlers
          .onSynthesizeSpeech(text)
          .then(async (res) => {
            if (sessionId !== this.speechSessionId || this.card !== card) return;

            if (res.engine === 'gemini' && res.audioBase64 && ctx) {
              try {
                if (ctx.state === 'suspended') {
                  await ctx.resume();
                }
                const arrayBuf = base64ToArrayBuffer(res.audioBase64);
                const audioBuffer = await ctx.decodeAudioData(arrayBuf);
                if (sessionId !== this.speechSessionId || this.card !== card) return;

                const source = ctx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(ctx.destination);
                this.activeAudioSource = source;
                source.onended = () => {
                  try {
                    source.disconnect();
                  } catch {
                    // Already disconnected
                  }
                  if (this.activeAudioSource === source) {
                    this.activeAudioSource = null;
                    void this.audioCtx?.suspend().catch(() => undefined);
                  }
                  if (sessionId === this.speechSessionId && this.card === card) {
                    resetSpeakBtn();
                  }
                };
                speakBtn.textContent = `⏹ ${t(this.uiLang, '중지', 'Stop')}`;
                speakBtn.title = t(this.uiLang, 'Gemini AI 음성 재생 중', 'Playing Gemini AI voice');
                source.start(0);
                return;
              } catch {
                // Fall through cleanly to high-quality browser voice
              }
            }

            speakWithBrowserFallback(sessionId);
          })
          .catch(() => {
            speakWithBrowserFallback(sessionId);
          });
      });

      leftActions.appendChild(speakBtn);
    }

    // 1-Click AI "쉽게 풀이 (Explain)" button
    let latestTranslation = '';
    if (this.handlers.onExplainSelection) {
      const explainBtn = document.createElement('button');
      explainBtn.type = 'button';
      explainBtn.className = 'cl-btn-small';
      explainBtn.textContent = `✦ ${t(this.uiLang, '쉽게 풀이', 'Explain')}`;

      let explainBox: HTMLDivElement | null = null;
      let explainLoaded = false;
      let explainLoading = false;
      let explainVisible = false;

      explainBtn.addEventListener('click', () => {
        if (explainLoading) return;

        if (explainLoaded && explainBox) {
          explainVisible = !explainVisible;
          explainBox.style.display = explainVisible ? 'flex' : 'none';
          explainBtn.classList.toggle('active', explainVisible);
          explainBtn.textContent = explainVisible
            ? `✦ ${t(this.uiLang, '풀이 숨기기', 'Hide')}`
            : `✦ ${t(this.uiLang, '쉽게 풀이', 'Explain')}`;
          requestAnimationFrame(() => this.clampCardToViewport());
          return;
        }

        if (!explainBox) {
          explainBox = document.createElement('div');
          explainBox.className = 'cl-explain-box';
          body.appendChild(explainBox);
        }

        explainBox.style.display = 'flex';
        explainBox.textContent = '';

        const expHeader = document.createElement('div');
        expHeader.className = 'cl-explain-header';
        const expTitle = document.createElement('span');
        expTitle.textContent = t(this.uiLang, '문맥 · 표현 풀이', 'Context & Nuance');
        const expBadge = document.createElement('span');
        expBadge.className = 'cl-badge';
        expBadge.textContent = t(this.uiLang, '분석 중...', 'Explaining...');
        expHeader.append(expTitle, expBadge);

        const expContent = document.createElement('div');
        expContent.className = 'cl-explain-text';
        expContent.setAttribute('dir', 'auto');
        expContent.setAttribute('lang', this.targetLang);
        expContent.textContent = t(
          this.uiLang,
          '문맥과 핵심 표현을 풀이하고 있습니다...',
          'Explaining nuance and expressions...',
        );

        explainBox.append(expHeader, expContent);
        explainLoading = true;
        explainVisible = true;
        explainBtn.disabled = true;
        explainBtn.classList.add('active');
        requestAnimationFrame(() => this.clampCardToViewport());

        void this.handlers
          .onExplainSelection!(text, latestTranslation || undefined)
          .then((res) => {
            if (this.card !== card || !explainBox) return;
            explainLoaded = true;
            expContent.textContent = res.explanation;
            if (res.fromCache) {
              expBadge.className = 'cl-badge cl-badge-cache';
              expBadge.textContent = t(this.uiLang, '캐시 0원', 'Cached $0');
            } else {
              expBadge.className = 'cl-badge';
              expBadge.textContent = t(this.uiLang, '완료', 'Done');
            }
            explainBtn.textContent = `✦ ${t(this.uiLang, '풀이 숨기기', 'Hide')}`;
          })
          .catch((err) => {
            if (this.card !== card || !explainBox) return;
            expBadge.textContent = t(this.uiLang, '오류', 'Error');
            expContent.className = 'cl-error';
            expContent.textContent = (err as Error).message;
            explainBtn.classList.remove('active');
          })
          .finally(() => {
            explainLoading = false;
            if (this.card === card) {
              explainBtn.disabled = false;
              requestAnimationFrame(() => this.clampCardToViewport());
            }
          });
      });

      leftActions.appendChild(explainBtn);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'cl-btn-small';
    copyBtn.textContent = t(this.uiLang, '번역 복사', 'Copy');
    copyBtn.addEventListener('click', () => {
      if (!latestTranslation) return;
      void navigator.clipboard
        .writeText(latestTranslation)
        .then(() => {
          copyBtn.textContent = t(this.uiLang, '복사됨 ✓', 'Copied ✓');
          setTimeout(() => {
            copyBtn.textContent = t(this.uiLang, '번역 복사', 'Copy');
          }, 1400);
        })
        .catch(() => undefined);
    });

    rightActions.appendChild(copyBtn);
    footer.append(leftActions, rightActions);
    card.append(header, body, footer);
    shadow.appendChild(card);
    this.card = card;
    requestAnimationFrame(() => this.clampCardToViewport());

    let translateRunId = 0;
    const runTranslate = async (presetId: StylePresetId) => {
      const runId = ++translateRunId;
      badge.className = 'cl-badge';
      badge.textContent = t(this.uiLang, '번역 중...', 'Translating...');
      transBox.className = 'cl-trans-text';
      transBox.textContent = t(this.uiLang, 'AI가 문맥을 번역하고 있습니다...', 'Translating with AI...');

      try {
        const res = await this.handlers.onSelectTranslate(text, presetId);
        if (runId !== translateRunId || this.card !== card) return;
        latestTranslation = res.translatedText;
        transBox.textContent = res.translatedText;
        if (res.fromCache) {
          badge.className = 'cl-badge cl-badge-cache';
          badge.textContent = t(this.uiLang, '캐시 0원', 'Cached $0');
        } else {
          badge.className = 'cl-badge';
          badge.textContent = t(this.uiLang, '완료', 'Done');
        }
      } catch (err) {
        if (runId !== translateRunId || this.card !== card) return;
        badge.className = 'cl-badge';
        badge.textContent = t(this.uiLang, '오류', 'Error');
        transBox.className = 'cl-error';
        transBox.textContent = (err as Error).message;
      } finally {
        if (runId === translateRunId && this.card === card) {
          requestAnimationFrame(() => this.clampCardToViewport());
        }
      }
    };

    presetSelect.addEventListener('change', () => {
      activePreset = presetSelect.value as StylePresetId;
      void runTranslate(activePreset);
    });

    await runTranslate(activePreset);
  }

  private ensureAudioContext(): AudioContext | null {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtx();
      } else if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => undefined);
      }
      if (!this.pageHideBound && typeof window !== 'undefined') {
        this.pageHideBound = true;
        window.addEventListener('pagehide', () => {
          this.stopSpeech();
          void this.audioCtx?.close().catch(() => undefined);
          this.audioCtx = null;
        });
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private stopSpeech(): void {
    this.speechSessionId += 1;
    this.speakingCard = false;
    if (this.activeAudioSource) {
      const src = this.activeAudioSource;
      this.activeAudioSource = null;
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => undefined);
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore speechSynthesis errors in restricted contexts
    }
  }

  closeSelectionCard(): void {
    this.stopSpeech();
    this.card?.remove();
    this.card = null;
  }

  private clampElementToViewport(el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(12, window.innerWidth - rect.width - 12);
    const maxTop = Math.max(12, window.innerHeight - rect.height - 12);
    const nextLeft = Math.min(Math.max(12, rect.left), maxLeft);
    const nextTop = Math.min(Math.max(12, rect.top), maxTop);
    el.style.left = `${nextLeft}px`;
    el.style.top = `${nextTop}px`;
  }

  /**
   * Opens a floating draggable TL;DR Summary card docked near the top-right corner
   * summarizing the active webpage's main content.
   */
  async openSummaryCard(): Promise<void> {
    if (!this.handlers.onSummarizePage) return;
    const shadow = this.ensureRoot();
    this.closeSummaryCard();

    const card = document.createElement('div');
    card.className = 'cl-card cl-summary-card';
    const cardW = Math.min(420, window.innerWidth - 24);
    card.style.left = `${Math.max(12, window.innerWidth - cardW - 18)}px`;
    card.style.top = '18px';

    const header = document.createElement('div');
    header.className = 'cl-card-header';

    let dragging = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;
      dragging = true;
      const r = card.getBoundingClientRect();
      dragOffsetX = e.clientX - r.left;
      dragOffsetY = e.clientY - r.top;
      header.setPointerCapture?.(e.pointerId);
    });
    header.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const r = card.getBoundingClientRect();
      const nx = Math.min(Math.max(12, e.clientX - dragOffsetX), Math.max(12, window.innerWidth - r.width - 12));
      const ny = Math.min(Math.max(12, e.clientY - dragOffsetY), Math.max(12, window.innerHeight - r.height - 12));
      card.style.left = `${nx}px`;
      card.style.top = `${ny}px`;
    });
    header.addEventListener('pointerup', () => {
      dragging = false;
    });
    header.addEventListener('pointercancel', () => {
      dragging = false;
    });

    const brand = document.createElement('div');
    brand.className = 'cl-brand';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = `✦ ${t(this.uiLang, '페이지 요약', 'Page Summary')}`;
    const badge = document.createElement('span');
    badge.className = 'cl-badge';
    badge.textContent = t(this.uiLang, '요약 중...', 'Summarizing...');
    brand.append(titleSpan, badge);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cl-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeSummaryCard());

    header.append(brand, closeBtn);

    const body = document.createElement('div');
    body.className = 'cl-card-body';

    if (document.title?.trim()) {
      const pageTitleEl = document.createElement('div');
      pageTitleEl.className = 'cl-summary-title';
      pageTitleEl.textContent = document.title.trim();
      pageTitleEl.title = document.title.trim();
      body.appendChild(pageTitleEl);
    }

    const summaryTextEl = document.createElement('div');
    summaryTextEl.className = 'cl-trans-text';
    summaryTextEl.setAttribute('dir', 'auto');
    summaryTextEl.setAttribute('lang', this.targetLang);
    summaryTextEl.textContent = t(
      this.uiLang,
      '본문 핵심 내용을 정리하고 있습니다...',
      'Distilling key takeaways from this page...',
    );
    body.appendChild(summaryTextEl);

    const footer = document.createElement('div');
    footer.className = 'cl-card-footer';

    const leftMeta = document.createElement('div');
    leftMeta.className = 'cl-footer-group';
    const brandNote = document.createElement('span');
    brandNote.style.fontSize = '11px';
    brandNote.style.color = 'var(--cl-subtle)';
    brandNote.textContent = 'OwnRead TL;DR';
    leftMeta.appendChild(brandNote);

    const rightActions = document.createElement('div');
    rightActions.className = 'cl-footer-group';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'cl-btn-small';
    copyBtn.textContent = t(this.uiLang, '요약 복사', 'Copy summary');
    let latestSummary = '';
    copyBtn.addEventListener('click', () => {
      if (!latestSummary) return;
      void navigator.clipboard
        .writeText(latestSummary)
        .then(() => {
          copyBtn.textContent = t(this.uiLang, '복사됨 ✓', 'Copied ✓');
          setTimeout(() => {
            copyBtn.textContent = t(this.uiLang, '요약 복사', 'Copy summary');
          }, 1400);
        })
        .catch(() => undefined);
    });
    rightActions.appendChild(copyBtn);

    footer.append(leftMeta, rightActions);
    card.append(header, body, footer);
    shadow.appendChild(card);
    this.summaryCard = card;
    requestAnimationFrame(() => this.clampElementToViewport(card));

    try {
      const res = await this.handlers.onSummarizePage();
      if (this.summaryCard !== card) return;
      latestSummary = res.summary;
      summaryTextEl.textContent = res.summary;
      if (res.fromCache) {
        badge.className = 'cl-badge cl-badge-cache';
        badge.textContent = t(this.uiLang, '캐시 0원', 'Cached $0');
      } else {
        badge.className = 'cl-badge';
        badge.textContent = t(this.uiLang, '완료', 'Done');
      }
    } catch (err) {
      if (this.summaryCard !== card) return;
      badge.className = 'cl-badge';
      badge.textContent = t(this.uiLang, '오류', 'Error');
      summaryTextEl.className = 'cl-error';
      const rawMsg = (err as Error).message;
      summaryTextEl.textContent =
        rawMsg === 'SUMMARY_TOO_SHORT'
          ? t(
              this.uiLang,
              '이 페이지에는 요약할 본문 텍스트가 충분하지 않습니다.',
              'Not enough readable article text on this page to summarize.',
            )
          : rawMsg;
    } finally {
      if (this.summaryCard === card) {
        requestAnimationFrame(() => this.clampElementToViewport(card));
      }
    }
  }

  closeSummaryCard(): void {
    this.summaryCard?.remove();
    this.summaryCard = null;
  }

  private cancelPillCollapse(): void {
    if (this.pillCollapseTimer !== null) {
      window.clearTimeout(this.pillCollapseTimer);
      this.pillCollapseTimer = null;
    }
  }

  private schedulePillCollapse(): void {
    this.cancelPillCollapse();
    if (this.latestStatus?.state !== 'translated' || this.pillHovered) return;
    this.pillCollapseTimer = window.setTimeout(() => {
      this.pillCollapseTimer = null;
      if (this.latestStatus?.state === 'translated' && !this.pillHovered) {
        this.pill?.classList.add('cl-pill-collapsed');
      }
    }, 3200);
  }

  updateStatusPill(status: TabStatusSnapshot): void {
    this.latestStatus = status;

    if (status.state === 'idle') {
      this.cancelPillCollapse();
      this.pill?.remove();
      this.pill = null;
      this.pillEls = null;
      this.pillHovered = false;
      return;
    }

    const shadow = this.ensureRoot();
    if (!this.pill || !this.pillEls) {
      const pill = document.createElement('div');
      pill.className = 'cl-pill';
      pill.addEventListener('mouseenter', () => {
        this.pillHovered = true;
        this.cancelPillCollapse();
        pill.classList.remove('cl-pill-collapsed');
      });
      pill.addEventListener('mouseleave', () => {
        this.pillHovered = false;
        this.schedulePillCollapse();
      });

      const dot = document.createElement('span');
      dot.className = 'cl-pill-dot';

      const label = document.createElement('span');

      const controls = document.createElement('span');
      controls.className = 'cl-pill-controls';

      let retryBtn: HTMLButtonElement | null = null;
      if (this.handlers.onRetry) {
        retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'cl-pill-btn cl-pill-btn-accent';
        retryBtn.textContent = t(this.uiLang, '다시 시도', 'Retry');
        retryBtn.addEventListener('click', () => this.handlers.onRetry?.());
        controls.appendChild(retryBtn);
      }

      const bilingualBtn = document.createElement('button');
      bilingualBtn.type = 'button';
      bilingualBtn.className = 'cl-pill-btn';
      bilingualBtn.textContent = t(this.uiLang, '이중언어', 'Bilingual');
      bilingualBtn.addEventListener('click', () => this.handlers.onChangeDisplayMode('bilingual'));

      const replaceBtn = document.createElement('button');
      replaceBtn.type = 'button';
      replaceBtn.className = 'cl-pill-btn';
      replaceBtn.textContent = t(this.uiLang, '번역만', 'Replace');
      replaceBtn.addEventListener('click', () => this.handlers.onChangeDisplayMode('replace'));

      let summaryBtn: HTMLButtonElement | null = null;
      if (this.handlers.onSummarizePage) {
        summaryBtn = document.createElement('button');
        summaryBtn.type = 'button';
        summaryBtn.className = 'cl-pill-btn';
        summaryBtn.textContent = t(this.uiLang, '요약', 'TL;DR');
        summaryBtn.addEventListener('click', () => void this.openSummaryCard());
      }

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'cl-pill-btn';
      restoreBtn.textContent = t(this.uiLang, '원문', 'Original');
      restoreBtn.addEventListener('click', () => this.handlers.onRestoreOriginal());

      if (summaryBtn) {
        controls.append(bilingualBtn, replaceBtn, summaryBtn, restoreBtn);
      } else {
        controls.append(bilingualBtn, replaceBtn, restoreBtn);
      }
      pill.append(dot, label, controls);
      shadow.appendChild(pill);

      this.pill = pill;
      this.pillEls = {
        dot,
        label,
        retryBtn,
        bilingualBtn,
        replaceBtn,
        summaryBtn,
        restoreBtn,
      };
    }

    // Always expand immediately when translating or on error
    if (status.state !== 'translated') {
      this.cancelPillCollapse();
      this.pill.classList.remove('cl-pill-collapsed');
    }

    // Update pill elements in-place so active clicks are never dropped during STREAM_ITEM bursts
    const { dot, label, retryBtn, bilingualBtn, replaceBtn } = this.pillEls;
    dot.className =
      status.state === 'translating'
        ? 'cl-pill-dot loading'
        : status.state === 'error'
          ? 'cl-pill-dot error'
          : 'cl-pill-dot';

    if (status.state === 'translating') {
      label.textContent = tf(this.uiLang, 'translatingProgress', {
        done: status.translatedBlocks,
        total: status.totalBlocks,
      });
    } else if (status.state === 'error') {
      label.textContent = t(this.uiLang, '일시 중지', 'Paused');
    } else {
      label.textContent = tf(this.uiLang, 'translatedCount', { count: status.translatedBlocks });
    }

    if (retryBtn) {
      retryBtn.style.display = status.state === 'error' ? '' : 'none';
    }
    bilingualBtn.className = `cl-pill-btn ${status.displayMode === 'bilingual' ? 'active' : ''}`;
    replaceBtn.className = `cl-pill-btn ${status.displayMode === 'replace' ? 'active' : ''}`;

    if (status.state === 'translated') {
      this.schedulePillCollapse();
    }
  }

  showToast(
    message: string,
    durationMs = 5_000,
    action?: { label: string; onClick: () => void },
  ): void {
    const shadow = this.ensureRoot();
    this.toast?.remove();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);

    const toast = document.createElement('div');
    toast.className = 'cl-toast';

    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    if (action) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cl-toast-action';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        action.onClick();
        toast.remove();
        if (this.toast === toast) this.toast = null;
        if (this.toastTimer !== null) {
          window.clearTimeout(this.toastTimer);
          this.toastTimer = null;
        }
      });
      toast.appendChild(btn);
    }

    shadow.appendChild(toast);
    this.toast = toast;

    this.toastTimer = window.setTimeout(() => {
      this.toast?.remove();
      this.toast = null;
      this.toastTimer = null;
    }, durationMs);
  }

  /**
   * Shows a subtle floating "정밀 다듬기" pill outside the hovered translated paragraph
   * inside OwnRead's isolated Shadow DOM (never pollutes article text or copy-paste).
   */
  schedulePolishPill(params: {
    blockId: string;
    anchorEl: HTMLElement;
    state: 'idle' | 'loading' | 'done';
    onClick: () => Promise<void>;
  }): void {
    if (this.polishLocked && this.polishBlockId !== params.blockId) return;
    this.cancelPolishHide();

    if (this.polishBlockId === params.blockId && this.polishBtn) {
      this.positionPolishPill(params.anchorEl);
      return;
    }

    if (this.polishShowTimer !== null) {
      window.clearTimeout(this.polishShowTimer);
    }
    this.polishShowTimer = window.setTimeout(() => {
      this.polishShowTimer = null;
      if (!params.anchorEl.isConnected) return;
      this.renderPolishPill(params);
    }, 220);
  }

  schedulePolishHide(): void {
    if (this.polishShowTimer !== null) {
      window.clearTimeout(this.polishShowTimer);
      this.polishShowTimer = null;
    }
    if (this.polishLocked || this.polishHovered) return;
    this.cancelPolishHide();
    this.polishHideTimer = window.setTimeout(() => {
      this.polishHideTimer = null;
      if (!this.polishHovered && !this.polishLocked) {
        this.hidePolishPill();
      }
    }, 220);
  }

  hidePolishPill(): void {
    if (this.polishShowTimer !== null) {
      window.clearTimeout(this.polishShowTimer);
      this.polishShowTimer = null;
    }
    if (this.polishDoneTimer !== null) {
      window.clearTimeout(this.polishDoneTimer);
      this.polishDoneTimer = null;
    }
    this.cancelPolishHide();
    this.polishBtn?.remove();
    this.polishBtn = null;
    this.polishBlockId = null;
    this.polishHovered = false;
    this.polishLocked = false;
  }

  private cancelPolishHide(): void {
    if (this.polishHideTimer !== null) {
      window.clearTimeout(this.polishHideTimer);
      this.polishHideTimer = null;
    }
  }

  private positionPolishPill(anchorEl: HTMLElement): void {
    if (!this.polishBtn) return;
    const rect = anchorEl.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const pillWidth = this.polishBtn.offsetWidth || 88;
    const top = Math.max(8, rect.top - 25);
    const left = Math.max(8, Math.min(rect.right - pillWidth, window.innerWidth - pillWidth - 10));
    this.polishBtn.style.top = `${top}px`;
    this.polishBtn.style.left = `${left}px`;
  }

  private renderPolishPill(params: {
    blockId: string;
    anchorEl: HTMLElement;
    state: 'idle' | 'loading' | 'done';
    onClick: () => Promise<void>;
  }): void {
    const shadow = this.ensureRoot();
    this.polishBtn?.remove();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cl-polish-float';
    btn.setAttribute('data-state', params.state);
    btn.title = t(
      this.uiLang,
      '이 문단만 고품질 모델로 다시 다듬기',
      'Refine this paragraph with the Quality model',
    );

    const dot = document.createElement('span');
    dot.className = 'cl-polish-float-dot';
    const label = document.createElement('span');

    const applyState = (st: 'idle' | 'loading' | 'done') => {
      btn.setAttribute('data-state', st);
      btn.disabled = st !== 'idle';
      if (st === 'loading') {
        label.textContent = t(this.uiLang, '다듬는 중…', 'Polishing…');
      } else if (st === 'done') {
        label.textContent = t(this.uiLang, '정밀 보정됨', 'Polished');
      } else {
        label.textContent = t(this.uiLang, '정밀 다듬기', 'Polish');
      }
    };

    applyState(params.state);
    btn.append(dot, label);

    btn.addEventListener('mouseenter', () => {
      this.polishHovered = true;
      this.cancelPolishHide();
    });
    btn.addEventListener('mouseleave', () => {
      this.polishHovered = false;
      this.schedulePolishHide();
    });
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (params.state !== 'idle' || this.polishLocked) return;
      this.polishLocked = true;
      applyState('loading');
      void params
        .onClick()
        .then(() => {
          if (this.polishBtn !== btn) return;
          applyState('done');
          if (this.polishDoneTimer !== null) {
            window.clearTimeout(this.polishDoneTimer);
          }
          this.polishDoneTimer = window.setTimeout(() => {
            this.polishDoneTimer = null;
            if (this.polishBtn !== btn) return;
            this.polishLocked = false;
            this.hidePolishPill();
          }, 1500);
        })
        .catch(() => {
          if (this.polishBtn !== btn) return;
          this.polishLocked = false;
          applyState('idle');
        });
    });

    shadow.appendChild(btn);
    this.polishBtn = btn;
    this.polishBlockId = params.blockId;
    this.positionPolishPill(params.anchorEl);
  }

  isEventInsideOverlay(event: Event): boolean {
    if (!this.host) return false;
    const path = event.composedPath();
    return path.includes(this.host);
  }
}
