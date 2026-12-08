import { PROVIDER_META } from '@/core/providers';
import {
  getSettings,
  isProviderConfigured,
  SETTINGS_STORAGE_KEY,
} from '@/core/storage/settings';
import {
  findHoverCandidateElement,
  isAlreadyTargetLanguage,
} from '@/core/translator/dom-extractor';
import { PageTranslationController } from '@/core/translator/page-controller';
import { normalizeHost } from '@/core/translator/presets';
import type { DisplayMode, ExtensionSettings, ProviderErrorCode } from '@/core/types';
import { formatErrorCodeMessage, t, tf } from '@/ui/i18n/messages';
import { ShadowOverlayManager } from '@/ui/shadow/overlay-manager';

declare global {
  interface Window {
    __OWNREAD_INITIALIZED__?: boolean;
  }
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    if (window.__OWNREAD_INITIALIZED__) return;
    window.__OWNREAD_INITIALIZED__ = true;

    let cachedSettings: ExtensionSettings | null = null;
    let shownBudgetWarning = false;
    let shownFallbackNotice = false;
    let pageCssInjected = false;

    const ensurePageCssOnce = () => {
      if (pageCssInjected) return;
      pageCssInjected = true;
      void chrome.runtime.sendMessage({ type: 'INJECT_PAGE_CSS' }).catch(() => {
        pageCssInjected = false;
      });
    };

    const overlay = new ShadowOverlayManager({
      async onSelectTranslate(text, stylePreset) {
        const settings = cachedSettings ?? (await getSettings());
        return controller.translateSelection({
          text,
          targetLang: settings.targetLang,
          stylePreset,
        });
      },
      async onExplainSelection(text, translatedText) {
        const settings = cachedSettings ?? (await getSettings());
        return controller.explainSelection({
          text,
          translatedText,
          targetLang: settings.targetLang,
          pageTitle: document.title,
        });
      },
      async onSynthesizeSpeech(text) {
        return controller.synthesizeSpeech(text);
      },
      async onSummarizePage() {
        const settings = cachedSettings ?? (await getSettings());
        return controller.summarizePage(settings.targetLang);
      },
      onChangeDisplayMode(mode) {
        controller.setDisplayMode(mode);
        void chrome.runtime
          .sendMessage({
            type: 'SET_DISPLAY_MODE_FROM_PAGE',
            displayMode: mode,
          })
          .catch(() => undefined);
      },
      onRestoreOriginal() {
        overlay.hidePolishPill();
        controller.stopAndRestore();
      },
      onRetry() {
        controller.retryFailed();
      },
    });

    const controller = new PageTranslationController({
      onStatusChange(status) {
        overlay.updateStatusPill(status);
      },
      onBudgetUpdate(budget) {
        if (budget.status === 'warning' && !shownBudgetWarning) {
          shownBudgetWarning = true;
          const uiLang = cachedSettings?.uiLang ?? 'en';
          overlay.showToast(
            tf(uiLang, 'budgetWarningToast', {
              pct: budget.percentUsed,
              used: `$${budget.usedUsd.toFixed(2)}`,
              limit: `$${budget.limitUsd.toFixed(2)}`,
            }),
          );
        }
      },
      onFallbackProvider(fallbackProvider) {
        if (shownFallbackNotice) return;
        shownFallbackNotice = true;
        const uiLang = cachedSettings?.uiLang ?? 'en';
        overlay.showToast(
          tf(uiLang, 'fallbackProviderToast', {
            name: PROVIDER_META[fallbackProvider].shortName,
          }),
          4_500,
        );
      },
      onError(code, message) {
        const uiLang = cachedSettings?.uiLang ?? 'en';
        const formatted = formatErrorCodeMessage(uiLang, code as ProviderErrorCode, message);
        if (code === 'BUDGET_EXCEEDED') {
          overlay.showToast(formatted, 7_000);
        } else {
          overlay.showToast(tf(uiLang, 'translationErrorToast', { message: formatted }), 6_000);
        }
      },
    });

    // Hydrate settings, inject CSP-exempt page CSS once, & auto-translate if current domain is explicitly allowed
    void (async () => {
      ensurePageCssOnce();
      cachedSettings = await getSettings();
      overlay.setPreferences({
        stylePreset: cachedSettings.stylePreset,
        uiLang: cachedSettings.uiLang,
        targetLang: cachedSettings.targetLang,
      });

      const hostname = normalizeHost(window.location.hostname);
      const autoMatch = cachedSettings.autoTranslateDomains.some(
        (d) => normalizeHost(d) === hostname,
      );
      if (autoMatch && isProviderConfigured(cachedSettings, cachedSettings.provider)) {
        controller.startPageTranslation(cachedSettings);
      }
    })();

    // Keep cachedSettings & overlay preferences live whenever the user tweaks Popup or Options
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes[SETTINGS_STORAGE_KEY]) return;
      void getSettings().then((fresh) => {
        cachedSettings = fresh;
        overlay.setPreferences({
          stylePreset: fresh.stylePreset,
          uiLang: fresh.uiLang,
          targetLang: fresh.targetLang,
        });
      });
    });

    // Hover-to-Translate: hover any paragraph & tap Option (macOS) or Ctrl (Win/Linux) to translate/restore just that block
    const isMacPlatform = /mac|iphone|ipad|ipod/i.test(
      `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`,
    );
    const hoverTriggerKey = isMacPlatform ? 'Alt' : 'Control';
    let lastHoveredEl: HTMLElement | null = null;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let hasMousePos = false;
    let hoverHintEl: HTMLElement | null = null;
    let hoverKeyPending = false;
    let hoverKeyDownAt = 0;

    const clearHoverHint = () => {
      if (hoverHintEl) {
        hoverHintEl.removeAttribute('data-cl-hover-hint');
        hoverHintEl = null;
      }
    };

    const resolveLiveHoverTarget = (): HTMLElement | null => {
      if (hasMousePos) {
        let hit: Element | null = document.elementFromPoint(lastMouseX, lastMouseY);
        // Pierce Open Shadow DOMs (Reddit, YouTube, Web Components) while skipping OwnRead's overlay
        let depth = 0;
        while (hit?.shadowRoot && !hit.hasAttribute('data-cl-root') && depth < 6) {
          const inner: Element | null = hit.shadowRoot.elementFromPoint(lastMouseX, lastMouseY);
          if (!inner || inner === hit) break;
          hit = inner;
          depth++;
        }
        if (hit instanceof HTMLElement && !hit.closest('[data-cl-root]')) {
          return hit;
        }
      }
      return lastHoveredEl?.isConnected ? lastHoveredEl : null;
    };

    const isEditableElement = (el: Element | null): boolean => {
      if (!el) return false;
      if (el instanceof HTMLElement && el.isContentEditable) return true;
      return Boolean(
        el.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]',
        ),
      );
    };

    document.addEventListener(
      'mousemove',
      (event) => {
        lastMouseX = event.clientX;
        lastMouseY = event.clientY;
        hasMousePos = true;
        if (overlay.isEventInsideOverlay(event)) {
          lastHoveredEl = null;
          return;
        }
        const target = event.target as HTMLElement | null;
        lastHoveredEl = target;
      },
      { passive: true },
    );

    // Input Box Triple-Space Translation (type 3 rapid spaces in text inputs / textareas / contenteditable editors)
    const inputSpaceHistory = new WeakMap<HTMLElement, number[]>();
    const translatingInputs = new WeakSet<HTMLElement>();

    const getEditableTarget = (el: EventTarget | null): HTMLElement | null => {
      if (!(el instanceof HTMLElement)) return null;
      if (el.closest('[data-cl-root]')) return null;
      if (el instanceof HTMLTextAreaElement) {
        return el.readOnly || el.disabled ? null : el;
      }
      if (el instanceof HTMLInputElement) {
        const allowed = new Set(['text', 'search', '']);
        if (!allowed.has((el.type || 'text').toLowerCase()) || el.readOnly || el.disabled) {
          return null;
        }
        return el;
      }
      if (el.isContentEditable) {
        let host: HTMLElement = el;
        while (host.parentElement?.isContentEditable) {
          host = host.parentElement;
        }
        return host.closest('[data-cl-root]') ? null : host;
      }
      const ce = el.closest?.(
        '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]',
      ) as HTMLElement | null;
      return ce && !ce.closest('[data-cl-root]') ? ce : null;
    };

    const readEditableText = (el: HTMLElement): string => {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        return el.value;
      }
      return el.innerText ?? el.textContent ?? '';
    };

    const isCaretAtEnd = (el: HTMLElement): boolean => {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (el.selectionStart === null || el.selectionEnd === null) return true;
        return el.selectionStart === el.selectionEnd && el.selectionEnd >= el.value.length;
      }
      return true;
    };

    const writeEditableText = (el: HTMLElement, nextText: string): boolean => {
      const wasFocused = document.activeElement === el || el.contains(document.activeElement);
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        const proto =
          el instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) {
          setter.call(el, nextText);
        } else {
          el.value = nextText;
        }
        el.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            inputType: 'insertReplacementText',
            data: nextText,
          }),
        );
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (wasFocused) {
          el.focus();
          try {
            el.setSelectionRange(nextText.length, nextText.length);
          } catch {
            // Ignore inputs without selection support
          }
        }
        return true;
      }

      // Rich contenteditable editors (Reddit, X, Gmail, GitHub): use execCommand to preserve framework state
      try {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        const inserted = document.execCommand('insertText', false, nextText);
        return Boolean(inserted);
      } catch {
        return false;
      }
    };

    const recordSpaceKeystroke = (editable: HTMLElement, now: number): number[] => {
      const prev = (inputSpaceHistory.get(editable) ?? []).filter((ts) => now - ts <= 850);
      // Deduplicate keydown + input events from the exact same physical space press
      if (prev.length === 0 || now - prev[prev.length - 1]! >= 35) {
        prev.push(now);
        inputSpaceHistory.set(editable, prev);
      }
      return prev;
    };

    const triggerInputTranslation = (editable: HTMLElement, sourceText: string) => {
      if (!cachedSettings) return;
      const targetLang = cachedSettings.inputTranslateTargetLang ?? 'en';
      const uiLang = cachedSettings.uiLang;

      if (!isProviderConfigured(cachedSettings, cachedSettings.provider)) {
        overlay.showToast(
          t(
            uiLang,
            '먼저 확장 프로그램에서 AI API 키를 연결해 주세요.',
            'Connect an AI API key in OwnRead first.',
          ),
          4_000,
        );
        return;
      }

      translatingInputs.add(editable);
      overlay.showToast(
        t(uiLang, '입력 내용을 번역하는 중...', 'Translating input...'),
        4_000,
      );

      void controller
        .translateSelection({
          text: sourceText,
          targetLang,
          stylePreset: 'natural',
        })
        .then((res) => {
          const translated = res.translatedText.trim();
          if (!translated || !editable.isConnected) return;

          // Verify user hasn't typed different text while the translation was in flight
          const currentTrimmed = readEditableText(editable)
            .replace(/\n+$/, '')
            .replace(/[.\u00a0 ]+$/, '')
            .trim();
          const expectedTrimmed = sourceText.replace(/[.\u00a0 ]+$/, '').trim();
          if (currentTrimmed !== expectedTrimmed) return;

          const written = writeEditableText(editable, translated);
          if (written) {
            overlay.showToast(
              t(uiLang, '입력창 번역 완료', 'Input translated'),
              6_000,
              {
                label: t(uiLang, '되돌리기', 'Undo'),
                onClick: () => {
                  if (editable.isConnected) {
                    writeEditableText(editable, sourceText);
                  }
                },
              },
            );
          } else {
            // Avoid corrupting ProseMirror/Lexical state when execCommand fails; copy safely instead
            void navigator.clipboard.writeText(translated).catch(() => undefined);
            overlay.showToast(
              t(
                uiLang,
                '번역 결과를 클립보드에 복사했습니다. 붙여넣기해 사용하세요.',
                'Translated text copied to clipboard. Paste to replace.',
              ),
              5_500,
            );
          }
        })
        .catch((err) => {
          overlay.showToast(
            tf(uiLang, 'translationErrorToast', { message: (err as Error).message }),
            5_000,
          );
        })
        .finally(() => {
          translatingInputs.delete(editable);
        });
    };

    // Track space committed via CJK/Korean IME (where the first space ends composition during keydown)
    document.addEventListener(
      'input',
      (event) => {
        if (!cachedSettings?.enableInputTranslate) return;
        const inputEvt = event as InputEvent;
        const data = inputEvt.data ?? '';
        if (!data || !/[ \u00a0]$/.test(data)) return;
        const rawTarget = event.composedPath?.()[0] ?? event.target;
        const editable = getEditableTarget(rawTarget);
        if (!editable || translatingInputs.has(editable) || !isCaretAtEnd(editable)) return;

        const now = Date.now();
        const history = recordSpaceKeystroke(editable, now);
        const rawValue = readEditableText(editable).replace(/\n+$/, '');
        const trailingThree =
          /[ \u00a0]{3}$/.test(rawValue) || (isMacPlatform && /\.[ \u00a0]{2}$/.test(rawValue));
        if (history.length >= 3 && trailingThree) {
          inputSpaceHistory.set(editable, []);
          const sourceText = rawValue.slice(0, -3).trim();
          const targetLang = cachedSettings.inputTranslateTargetLang ?? 'en';
          if (
            sourceText.length >= 2 &&
            sourceText.length <= 2_500 &&
            !isAlreadyTargetLanguage(sourceText, targetLang)
          ) {
            triggerInputTranslation(editable, sourceText);
          }
        }
      },
      true,
    );

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        clearHoverHint();
        hoverKeyPending = false;
        overlay.hideSelectionButton();
        overlay.closeSelectionCard();
        overlay.closeSummaryCard();
        overlay.hidePolishPill();
        return;
      }

      // Input Box Triple-Space Trigger (also resolves Shadow DOM composers via composedPath)
      if (cachedSettings?.enableInputTranslate && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const rawTarget = event.composedPath?.()[0] ?? event.target;
        const editable = getEditableTarget(rawTarget);
        if (editable && !translatingInputs.has(editable)) {
          if (event.key === ' ' && !event.repeat && !event.isComposing) {
            if (isCaretAtEnd(editable)) {
              const now = Date.now();
              const prev = recordSpaceKeystroke(editable, now);
              const rawValue = readEditableText(editable).replace(/\n+$/, '');
              const endsWithTwoSpaces =
                /[ \u00a0]{2}$/.test(rawValue) || (isMacPlatform && /\.[ \u00a0]$/.test(rawValue));

              if (prev.length >= 3 && endsWithTwoSpaces) {
                inputSpaceHistory.set(editable, []);
                const sourceText = rawValue.slice(0, -2).trim();
                const targetLang = cachedSettings.inputTranslateTargetLang ?? 'en';

                if (
                  sourceText.length >= 2 &&
                  sourceText.length <= 2_500 &&
                  !isAlreadyTargetLanguage(sourceText, targetLang)
                ) {
                  event.preventDefault();
                  triggerInputTranslation(editable, sourceText);
                  return;
                }
              }
            }
          } else if (
            event.key !== ' ' &&
            event.key !== 'Process' &&
            event.key !== 'Unidentified' &&
            event.key !== 'Shift'
          ) {
            // Reset rapid-space history as soon as the user types any non-space character
            inputSpaceHistory.set(editable, []);
          }
        }
      }

      if (!cachedSettings?.enableHoverTranslate) return;

      const isTriggerOnly =
        event.key === hoverTriggerKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !(isMacPlatform ? event.ctrlKey : event.altKey);

      if (isTriggerOnly) {
        if (event.repeat) return;
        const liveTarget = resolveLiveHoverTarget();
        if (isEditableElement(document.activeElement) || isEditableElement(liveTarget)) return;
        hoverKeyPending = true;
        hoverKeyDownAt = Date.now();

        clearHoverHint();
        const candidate = findHoverCandidateElement(liveTarget, cachedSettings.targetLang);
        if (candidate) {
          candidate.setAttribute('data-cl-hover-hint', 'true');
          hoverHintEl = candidate;
        }
      } else if (hoverKeyPending) {
        // User pressed another key (e.g. Option+T or Ctrl+C) -> cancel hover-translate cleanly
        hoverKeyPending = false;
        clearHoverHint();
      }
    });

    document.addEventListener('keyup', (event) => {
      if (event.key !== hoverTriggerKey) return;
      clearHoverHint();
      if (!hoverKeyPending) return;
      hoverKeyPending = false;

      const elapsed = Date.now() - hoverKeyDownAt;
      const liveTarget = resolveLiveHoverTarget();
      if (elapsed > 550 || !cachedSettings?.enableHoverTranslate || !liveTarget) return;
      if (isEditableElement(document.activeElement) || isEditableElement(liveTarget)) return;

      if (!isProviderConfigured(cachedSettings, cachedSettings.provider)) {
        overlay.showToast(
          t(
            cachedSettings.uiLang,
            '먼저 확장 프로그램에서 AI API 키를 연결해 주세요.',
            'Connect an AI API key in OwnRead first.',
          ),
          4_000,
        );
        return;
      }

      ensurePageCssOnce();
      controller.toggleSingleBlock(liveTarget, cachedSettings);
    });

    window.addEventListener(
      'wheel',
      () => {
        if (hoverKeyPending) {
          hoverKeyPending = false;
          clearHoverHint();
        }
      },
      { passive: true },
    );

    window.addEventListener('blur', () => {
      hoverKeyPending = false;
      clearHoverHint();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        hoverKeyPending = false;
        clearHoverHint();
      }
    });

    // Selection floating trigger button (respects user toggle, skips inputs, translated text, and target-language text)
    const isRestrictedSelectionNode = (node: Node | null): boolean => {
      if (!node) return false;
      const el = node instanceof Element ? node : node.parentElement;
      if (!el) return false;
      if (el instanceof HTMLElement && el.isContentEditable) return true;
      return Boolean(
        el.closest?.(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [data-cl-translation], [data-cl-root]',
        ),
      );
    };

    document.addEventListener('mouseup', (event) => {
      if (overlay.isEventInsideOverlay(event)) return;

      const targetEl = event.target as HTMLElement | null;
      const selection = window.getSelection();
      // Never pop up while selecting inside form inputs, contenteditable editors, or OwnRead translations
      if (
        isRestrictedSelectionNode(targetEl) ||
        isRestrictedSelectionNode(selection?.anchorNode ?? null) ||
        isRestrictedSelectionNode(selection?.focusNode ?? null)
      ) {
        overlay.hideSelectionButton();
        return;
      }

      // Respect global floating selection button setting when page translation isn't active
      const pageActive = controller.getStatus().state !== 'idle';
      if (!cachedSettings?.enableGlobalSelectionPopup && !pageActive) {
        overlay.hideSelectionButton();
        return;
      }

      const text = selection?.toString().trim() ?? '';

      if (text.length < 2 || text.length > 2_500) {
        overlay.hideSelectionButton();
        return;
      }

      // Don't offer to translate text that is already in the user's target language
      const targetLang = cachedSettings?.targetLang ?? 'en';
      if (isAlreadyTargetLanguage(text, targetLang)) {
        overlay.hideSelectionButton();
        return;
      }

      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const rect = range?.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        overlay.hideSelectionButton();
        return;
      }

      overlay.showSelectionButton(rect, text);
    });

    document.addEventListener('mousedown', (event) => {
      if (hoverKeyPending) {
        hoverKeyPending = false;
        clearHoverHint();
      }
      if (overlay.isEventInsideOverlay(event)) return;
      overlay.hideSelectionButton();
    });

    // Floating Shadow DOM "정밀 다듬기" pill on translated paragraph hover (works in both Bilingual & Replace modes)
    document.addEventListener(
      'mouseover',
      (event) => {
        if (overlay.isEventInsideOverlay(event)) return;
        const rawTarget = (event.composedPath?.()[0] ?? event.target) as EventTarget | null;
        const target = rawTarget instanceof HTMLElement ? rawTarget : null;
        const transEl = target?.closest?.('[data-cl-translation="done"]') as HTMLElement | null;
        const blockId =
          transEl?.getAttribute('data-cl-for-block') ??
          controller.findTranslatedBlockAt(rawTarget);
        if (!blockId) {
          overlay.schedulePolishHide();
          return;
        }
        const info = controller.getPolishableBlock(blockId);
        if (!info || info.polished) {
          overlay.schedulePolishHide();
          return;
        }
        overlay.schedulePolishPill({
          blockId,
          anchorEl: info.translationEl,
          state: info.polishing ? 'loading' : 'idle',
          onClick: () => controller.polishBlock(blockId),
        });
      },
      { passive: true },
    );

    window.addEventListener(
      'scroll',
      () => {
        overlay.hidePolishPill();
        overlay.hideSelectionButton();
      },
      { passive: true },
    );

    // Listen to commands from Background Service Worker & Popup
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === 'CL_PING') {
        sendResponse({ ok: true });
        return false;
      }

      if (msg?.type === 'CL_GET_STATUS') {
        sendResponse(controller.getStatus());
        return false;
      }

      if (msg?.type === 'CL_TOGGLE_PAGE_TRANSLATION') {
        hoverKeyPending = false;
        clearHoverHint();
        const settings = msg.settings as ExtensionSettings;
        cachedSettings = settings;
        overlay.setPreferences({
          stylePreset: settings.stylePreset,
          uiLang: settings.uiLang,
          targetLang: settings.targetLang,
        });

        const current = controller.getStatus();
        if (current.state === 'idle') {
          controller.startPageTranslation(settings);
        } else {
          overlay.hidePolishPill();
          controller.stopAndRestore();
        }
        sendResponse(controller.getStatus());
        return false;
      }

      if (msg?.type === 'CL_RETRANSLATE_PAGE') {
        hoverKeyPending = false;
        clearHoverHint();
        const settings = msg.settings as ExtensionSettings;
        cachedSettings = settings;
        overlay.setPreferences({
          stylePreset: settings.stylePreset,
          uiLang: settings.uiLang,
          targetLang: settings.targetLang,
        });
        if (controller.getStatus().state !== 'idle') {
          overlay.hidePolishPill();
          controller.restartWithSettings(settings);
        }
        sendResponse(controller.getStatus());
        return false;
      }

      if (msg?.type === 'CL_SET_DISPLAY_MODE') {
        hoverKeyPending = false;
        clearHoverHint();
        const mode = msg.displayMode as DisplayMode;
        controller.setDisplayMode(mode);
        sendResponse(controller.getStatus());
        return false;
      }

      if (msg?.type === 'CL_TRANSLATE_SELECTION_TEXT') {
        const settings = msg.settings as ExtensionSettings;
        cachedSettings = settings;
        overlay.setPreferences({
          stylePreset: settings.stylePreset,
          uiLang: settings.uiLang,
          targetLang: settings.targetLang,
        });

        const selection = window.getSelection();
        const rect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
        void overlay.openSelectionCard(
          String(msg.text ?? ''),
          rect ? { x: rect.left, y: rect.bottom + 10 } : undefined,
        );
        sendResponse({ ok: true });
        return false;
      }

      if (msg?.type === 'CL_SUMMARIZE_PAGE') {
        const settings = msg.settings as ExtensionSettings;
        cachedSettings = settings;
        overlay.setPreferences({
          stylePreset: settings.stylePreset,
          uiLang: settings.uiLang,
          targetLang: settings.targetLang,
        });
        void overlay.openSummaryCard();
        sendResponse({ ok: true });
        return false;
      }

      return false;
    });
  },
});
