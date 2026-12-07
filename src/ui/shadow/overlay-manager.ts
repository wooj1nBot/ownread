import { getStylePresetName, STYLE_PRESETS } from '@/core/translator/presets';
import type {
  DisplayMode,
  StylePresetId,
  TabStatusSnapshot,
  UiLanguage,
} from '@/core/types';
import { t, tf } from '@/ui/i18n/messages';

const OVERLAY_CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Pretendard Variable", sans-serif;
  font-size: 13.5px;
  line-height: 1.55;
  color: #1d1d1f;
  -webkit-font-smoothing: antialiased;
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
  border: 0.5px solid rgba(0, 0, 0, 0.14);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(14px);
  color: #1d1d1f;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14), 0 1px 2px rgba(0, 0, 0, 0.06);
  transition: transform 0.12s ease, background 0.12s ease;
}

.cl-sel-btn::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: #0071e3;
}

.cl-sel-btn:hover {
  background: #ffffff;
  transform: translateY(-1px);
}

.cl-card {
  position: fixed;
  z-index: 2147483647;
  width: min(392px, calc(100vw - 24px));
  max-height: 430px;
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(20px);
  color: #1d1d1f;
  border: 0.5px solid rgba(0, 0, 0, 0.12);
  border-radius: 14px;
  box-shadow: 0 18px 46px -8px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.05);
  overflow: hidden;
}

.cl-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(245, 245, 247, 0.78);
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.08);
}

.cl-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: #1d1d1f;
}

.cl-badge {
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0;
  padding: 1.5px 7px;
  border-radius: 9999px;
  background: rgba(0, 0, 0, 0.06);
  color: #6e6e73;
}

.cl-badge-cache {
  background: rgba(29, 143, 78, 0.11);
  color: #1d8f4e;
}

.cl-select {
  font-size: 11.5px;
  padding: 3px 7px;
  border-radius: 7px;
  border: 0.5px solid rgba(0, 0, 0, 0.14);
  background: #ffffff;
  color: #1d1d1f;
  cursor: pointer;
  outline: none;
}

.cl-icon-btn {
  border: none;
  background: transparent;
  color: #86868b;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1;
}

.cl-icon-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;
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
  color: #6e6e73;
  padding-bottom: 10px;
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.08);
  max-height: 90px;
  overflow-y: auto;
  white-space: pre-wrap;
  line-height: 1.55;
}

.cl-trans-text {
  font-size: 13.5px;
  color: #1d1d1f;
  line-height: 1.68;
  letter-spacing: -0.01em;
  white-space: pre-wrap;
  word-break: keep-all;
}

.cl-error {
  font-size: 12px;
  color: #d92d20;
  background: rgba(217, 45, 32, 0.08);
  border-radius: 8px;
  padding: 8px 10px;
}

.cl-card-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 14px;
  border-top: 0.5px solid rgba(0, 0, 0, 0.07);
  background: rgba(250, 250, 252, 0.9);
}

.cl-btn-small {
  border: 0.5px solid rgba(0, 0, 0, 0.14);
  background: #ffffff;
  color: #1d1d1f;
  border-radius: 7px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 1px 1.5px rgba(0, 0, 0, 0.04);
}

.cl-btn-small:hover {
  background: #f5f5f7;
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
  background: rgba(255, 255, 255, 0.92);
  color: #1d1d1f;
  border: 0.5px solid rgba(0, 0, 0, 0.12);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14), 0 1px 2px rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(18px);
  font-size: 11.5px;
  letter-spacing: -0.01em;
}

.cl-pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: #1d8f4e;
}

.cl-pill-dot.loading {
  background: #0071e3;
  animation: cl-blink 1.2s infinite ease-in-out;
}

.cl-pill-dot.error {
  background: #d92d20;
}

@keyframes cl-blink {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}

.cl-pill-btn {
  border: none;
  background: transparent;
  color: #6e6e73;
  border-radius: 9999px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.cl-pill-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;
}

.cl-pill-btn.active {
  background: #1d1d1f;
  color: #ffffff;
  font-weight: 600;
}

.cl-toast {
  position: fixed;
  right: 18px;
  bottom: 62px;
  z-index: 2147483646;
  max-width: 340px;
  padding: 10px 14px;
  border-radius: 11px;
  background: rgba(29, 29, 31, 0.94);
  backdrop-filter: blur(16px);
  color: #ffffff;
  font-size: 12px;
  line-height: 1.5;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.22);
}

.cl-polish-float {
  position: fixed;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 9999px;
  border: 0.5px solid rgba(0, 0, 0, 0.14);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(14px);
  color: #1d1d1f;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: -0.01em;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14), 0 1px 2px rgba(0, 0, 0, 0.06);
  transition: opacity 140ms ease, transform 140ms ease, background-color 140ms ease, color 140ms ease;
  user-select: none;
}

.cl-polish-float:hover:not(:disabled) {
  background: #ffffff;
  color: #0071e3;
  transform: translateY(-1px);
}

.cl-polish-float-dot {
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  background: #0071e3;
}

.cl-polish-float[data-state="loading"] {
  cursor: wait;
  color: #0071e3;
}

.cl-polish-float[data-state="loading"] .cl-polish-float-dot {
  animation: cl-blink 1.1s infinite ease-in-out;
}

.cl-polish-float[data-state="done"] {
  cursor: default;
  color: #1d8f4e;
}

.cl-polish-float[data-state="done"] .cl-polish-float-dot {
  background: #1d8f4e;
}
`;

export interface OverlayHandlers {
  onSelectTranslate: (text: string, stylePreset: StylePresetId) => Promise<{
    translatedText: string;
    fromCache: boolean;
  }>;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  onRestoreOriginal: () => void;
}

export class ShadowOverlayManager {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private selBtn: HTMLButtonElement | null = null;
  private card: HTMLDivElement | null = null;
  private pill: HTMLDivElement | null = null;
  private toast: HTMLDivElement | null = null;
  private toastTimer: number | null = null;
  private polishBtn: HTMLButtonElement | null = null;
  private polishBlockId: string | null = null;
  private polishShowTimer: number | null = null;
  private polishHideTimer: number | null = null;
  private polishHovered = false;
  private polishLocked = false;

  private currentStylePreset: StylePresetId = 'natural';
  private uiLang: UiLanguage = 'ko';
  private readonly handlers: OverlayHandlers;

  constructor(handlers: OverlayHandlers) {
    this.handlers = handlers;
  }

  setPreferences(prefs: { stylePreset: StylePresetId; uiLang: UiLanguage }): void {
    this.currentStylePreset = prefs.stylePreset;
    this.uiLang = prefs.uiLang;
  }

  private ensureRoot(): ShadowRoot {
    if (this.shadow && this.host?.isConnected) return this.shadow;
    const host = document.createElement('div');
    host.setAttribute('data-cl-root', 'true');
    const shadow = host.attachShadow({ mode: 'open' });
    // Prefer adoptedStyleSheets so Shadow DOM UI is 100% immune to strict site style-src CSP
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
    return shadow;
  }

  showSelectionButton(rect: DOMRect, text: string): void {
    const shadow = this.ensureRoot();
    this.hideSelectionButton();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cl-sel-btn';
    btn.textContent = t(this.uiLang, '번역', 'Translate');

    const left = Math.min(Math.max(12, rect.right - 20), window.innerWidth - 100);
    const top = Math.min(rect.bottom + 8, window.innerHeight - 42);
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

  async openSelectionCard(
    text: string,
    anchor?: { x: number; y: number },
  ): Promise<void> {
    const shadow = this.ensureRoot();
    this.closeSelectionCard();

    let activePreset = this.currentStylePreset;
    const card = document.createElement('div');
    card.className = 'cl-card';

    const x = Math.min(Math.max(12, anchor?.x ?? window.innerWidth / 2 - 195), window.innerWidth - 404);
    const y = Math.min(Math.max(12, anchor?.y ?? 80), window.innerHeight - 280);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;

    // Header
    const header = document.createElement('div');
    header.className = 'cl-card-header';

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
    origBox.textContent = text;

    const transBox = document.createElement('div');
    transBox.className = 'cl-trans-text';
    transBox.textContent = t(this.uiLang, 'AI가 문맥을 번역하고 있습니다...', 'Translating with AI...');

    body.append(origBox, transBox);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'cl-card-footer';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'cl-btn-small';
    copyBtn.textContent = t(this.uiLang, '번역 복사', 'Copy');
    let latestTranslation = '';
    copyBtn.addEventListener('click', () => {
      if (!latestTranslation) return;
      void navigator.clipboard.writeText(latestTranslation).then(() => {
        copyBtn.textContent = t(this.uiLang, '복사됨 ✓', 'Copied ✓');
        setTimeout(() => {
          copyBtn.textContent = t(this.uiLang, '번역 복사', 'Copy');
        }, 1400);
      });
    });

    footer.appendChild(copyBtn);
    card.append(header, body, footer);
    shadow.appendChild(card);
    this.card = card;

    const runTranslate = async (presetId: StylePresetId) => {
      badge.className = 'cl-badge';
      badge.textContent = t(this.uiLang, '번역 중...', 'Translating...');
      transBox.className = 'cl-trans-text';
      transBox.textContent = t(this.uiLang, 'AI가 문맥을 번역하고 있습니다...', 'Translating with AI...');

      try {
        const res = await this.handlers.onSelectTranslate(text, presetId);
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
        badge.className = 'cl-badge';
        badge.textContent = t(this.uiLang, '오류', 'Error');
        transBox.className = 'cl-error';
        transBox.textContent = (err as Error).message;
      }
    };

    presetSelect.addEventListener('change', () => {
      activePreset = presetSelect.value as StylePresetId;
      void runTranslate(activePreset);
    });

    await runTranslate(activePreset);
  }

  closeSelectionCard(): void {
    this.card?.remove();
    this.card = null;
  }

  updateStatusPill(status: TabStatusSnapshot): void {
    if (status.state === 'idle') {
      this.pill?.remove();
      this.pill = null;
      return;
    }

    const shadow = this.ensureRoot();
    if (!this.pill) {
      this.pill = document.createElement('div');
      this.pill.className = 'cl-pill';
      shadow.appendChild(this.pill);
    }

    this.pill.textContent = '';

    const dot = document.createElement('span');
    dot.className =
      status.state === 'translating'
        ? 'cl-pill-dot loading'
        : status.state === 'error'
          ? 'cl-pill-dot error'
          : 'cl-pill-dot';

    const label = document.createElement('span');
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

    const bilingualBtn = document.createElement('button');
    bilingualBtn.type = 'button';
    bilingualBtn.className = `cl-pill-btn ${status.displayMode === 'bilingual' ? 'active' : ''}`;
    bilingualBtn.textContent = t(this.uiLang, '이중언어', 'Bilingual');
    bilingualBtn.addEventListener('click', () => this.handlers.onChangeDisplayMode('bilingual'));

    const replaceBtn = document.createElement('button');
    replaceBtn.type = 'button';
    replaceBtn.className = `cl-pill-btn ${status.displayMode === 'replace' ? 'active' : ''}`;
    replaceBtn.textContent = t(this.uiLang, '번역만', 'Replace');
    replaceBtn.addEventListener('click', () => this.handlers.onChangeDisplayMode('replace'));

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'cl-pill-btn';
    restoreBtn.textContent = t(this.uiLang, '원문', 'Original');
    restoreBtn.addEventListener('click', () => this.handlers.onRestoreOriginal());

    this.pill.append(dot, label, bilingualBtn, replaceBtn, restoreBtn);
  }

  showToast(message: string, durationMs = 5_000): void {
    const shadow = this.ensureRoot();
    this.toast?.remove();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);

    const toast = document.createElement('div');
    toast.className = 'cl-toast';
    toast.textContent = message;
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
          applyState('done');
          window.setTimeout(() => {
            this.polishLocked = false;
            this.hidePolishPill();
          }, 1500);
        })
        .catch(() => {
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
