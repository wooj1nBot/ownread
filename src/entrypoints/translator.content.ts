import { getSettings } from '@/core/storage/settings';
import { PageTranslationController } from '@/core/translator/page-controller';
import type { DisplayMode, ExtensionSettings } from '@/core/types';
import { t, tf } from '@/ui/i18n/messages';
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

    const overlay = new ShadowOverlayManager({
      async onSelectTranslate(text, stylePreset) {
        const settings = cachedSettings ?? (await getSettings());
        return controller.translateSelection({
          text,
          targetLang: settings.targetLang,
          stylePreset,
        });
      },
      onChangeDisplayMode(mode) {
        controller.setDisplayMode(mode);
        void chrome.runtime.sendMessage({
          type: 'SAVE_SETTINGS',
          patch: { displayMode: mode },
        });
      },
      onRestoreOriginal() {
        overlay.hidePolishPill();
        controller.stopAndRestore();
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
      onError(code, message) {
        const uiLang = cachedSettings?.uiLang ?? 'en';
        if (code === 'BUDGET_EXCEEDED') {
          overlay.showToast(
            t(
              uiLang,
              '설정한 월간 안전 예산 상한에 도달해 번역을 자동 중지했습니다.',
              'Monthly safety budget cap reached. Translation paused automatically.',
            ),
            7_000,
          );
        } else {
          overlay.showToast(tf(uiLang, 'translationErrorToast', { message }), 6_000);
        }
      },
    });

    // Hydrate settings, inject CSP-exempt page CSS, & auto-translate if current domain is explicitly allowed
    void (async () => {
      void chrome.runtime.sendMessage({ type: 'INJECT_PAGE_CSS' }).catch(() => undefined);
      cachedSettings = await getSettings();
      overlay.setPreferences({
        stylePreset: cachedSettings.stylePreset,
        uiLang: cachedSettings.uiLang,
      });

      const hostname = window.location.hostname.toLowerCase();
      const autoMatch = cachedSettings.autoTranslateDomains.some(
        (d) => d.trim().toLowerCase() === hostname,
      );
      if (autoMatch && cachedSettings.provider && cachedSettings.apiKeys[cachedSettings.provider]) {
        controller.startPageTranslation(cachedSettings);
      }
    })();

    // Selection floating trigger button
    document.addEventListener('mouseup', (event) => {
      if (overlay.isEventInsideOverlay(event)) return;
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';

      if (text.length < 2 || text.length > 2_500) {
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
      if (overlay.isEventInsideOverlay(event)) return;
      overlay.hideSelectionButton();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        overlay.hideSelectionButton();
        overlay.closeSelectionCard();
        overlay.hidePolishPill();
      }
    });

    // Floating Shadow DOM "정밀 다듬기" pill on translated paragraph hover (zero in-DOM button pollution)
    document.addEventListener(
      'mouseover',
      (event) => {
        if (overlay.isEventInsideOverlay(event)) return;
        const target = event.target as HTMLElement | null;
        const transEl = target?.closest?.('[data-cl-translation="done"]') as HTMLElement | null;
        const blockId = transEl?.getAttribute('data-cl-for-block');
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
        const settings = msg.settings as ExtensionSettings;
        cachedSettings = settings;
        overlay.setPreferences({
          stylePreset: settings.stylePreset,
          uiLang: settings.uiLang,
        });

        const current = controller.getStatus();
        if (current.state === 'idle') {
          controller.startPageTranslation(settings);
        } else {
          controller.stopAndRestore();
        }
        sendResponse(controller.getStatus());
        return false;
      }

      if (msg?.type === 'CL_SET_DISPLAY_MODE') {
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

      return false;
    });
  },
});
