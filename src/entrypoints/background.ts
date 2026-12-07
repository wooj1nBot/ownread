import { BudgetGuard } from '@/core/budget/budget-guard';
import { TranslationCache } from '@/core/cache/translation-cache';
import { getProviderAdapter, resolveModelId } from '@/core/providers';
import { getSettings, saveSettings } from '@/core/storage/settings';
import { TranslationPipeline } from '@/core/translator/batcher';
import { PAGE_TRANSLATION_CSS } from '@/core/translator/page-styles';
import {
  ProviderError,
  type ContentToSwPortMessage,
  type RuntimeMessage,
  type SwToContentPortMessage,
} from '@/core/types';

const CONTEXT_MENU_TRANSLATE_SELECTION = 'ownread-translate-selection';
const CONTEXT_MENU_TOGGLE_PAGE = 'ownread-toggle-page';
const DYNAMIC_CONTENT_SCRIPT_ID = 'ownread-optional-auto';
const RUNTIME_SCRIPT_PATH = '/content-scripts/translator.js';

const cache = new TranslationCache();
const budgetGuard = new BudgetGuard();
const pipeline = new TranslationPipeline({ cache, budgetGuard });

const tabAbortControllers = new Map<number, AbortController>();

function resetTabController(tabId: number): AbortController {
  const prev = tabAbortControllers.get(tabId);
  if (prev) prev.abort();
  const next = new AbortController();
  tabAbortControllers.set(tabId, next);
  return next;
}

function getOrCreateTabController(tabId: number): AbortController {
  let ctrl = tabAbortControllers.get(tabId);
  if (!ctrl || ctrl.signal.aborted) {
    ctrl = new AbortController();
    tabAbortControllers.set(tabId, ctrl);
  }
  return ctrl;
}

async function injectPageCssForTab(tabId: number): Promise<void> {
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      css: PAGE_TRANSLATION_CSS,
    });
  } catch {
    // Restricted browser tab or already unloaded
  }
}

async function ensureContentScriptInjected(tabId: number): Promise<boolean> {
  // Always ensure CSP-exempt page styles are injected at browser extension origin
  await injectPageCssForTab(tabId);

  try {
    const ping = await chrome.tabs
      .sendMessage(tabId, { type: 'CL_PING' })
      .catch(() => null);
    if (ping?.ok) return true;
  } catch {
    // Not injected yet
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [RUNTIME_SCRIPT_PATH],
    });
    return true;
  } catch {
    return false;
  }
}

async function togglePageTranslationForTab(tabId: number): Promise<{ ok: boolean; error?: string }> {
  const settings = await getSettings();
  if (!settings.provider || !settings.apiKeys[settings.provider]) {
    await openOnboardingPage();
    return { ok: false, error: 'NO_PROVIDER' };
  }

  const injected = await ensureContentScriptInjected(tabId);
  if (!injected) {
    return { ok: false, error: 'Cannot run on this page (restricted browser page).' };
  }

  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'CL_TOGGLE_PAGE_TRANSLATION',
      settings,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

async function openOnboardingPage(): Promise<void> {
  const url = chrome.runtime.getURL('/onboarding.html');
  const existing = await chrome.tabs.query({ url });
  if (existing[0]?.id !== undefined) {
    await chrome.tabs.update(existing[0].id, { active: true });
    return;
  }
  await chrome.tabs.create({ url });
}

async function syncOptionalContentScripts(): Promise<void> {
  const settings = await getSettings();
  const existing = await chrome.scripting
    .getRegisteredContentScripts({ ids: [DYNAMIC_CONTENT_SCRIPT_ID] })
    .catch(() => []);

  if (existing.length > 0) {
    await chrome.scripting
      .unregisterContentScripts({ ids: [DYNAMIC_CONTENT_SCRIPT_ID] })
      .catch(() => undefined);
  }

  const matches: string[] = [];
  if (settings.enableGlobalSelectionPopup) {
    const hasAll = await chrome.permissions.contains({
      origins: ['https://*/*', 'http://*/*'],
    });
    if (hasAll) {
      matches.push('https://*/*', 'http://*/*');
    }
  } else if (settings.autoTranslateDomains.length > 0) {
    for (const domain of settings.autoTranslateDomains) {
      const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
      if (!clean) continue;
      const pattern = `https://${clean}/*`;
      const hasOrigin = await chrome.permissions.contains({ origins: [pattern] });
      if (hasOrigin) {
        matches.push(pattern);
      }
    }
  }

  if (matches.length > 0) {
    await chrome.scripting
      .registerContentScripts([
        {
          id: DYNAMIC_CONTENT_SCRIPT_ID,
          js: [RUNTIME_SCRIPT_PATH],
          matches,
          runAt: 'document_idle',
        },
      ])
      .catch(() => undefined);
  }
}

function setupContextMenus(): void {
  const selectTitle =
    chrome.i18n?.getMessage?.('menuTranslateSelection') || 'Translate selection (OwnRead)';
  const toggleTitle =
    chrome.i18n?.getMessage?.('menuTogglePage') || 'Toggle page translation (OwnRead)';

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_TRANSLATE_SELECTION,
      title: selectTitle,
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: CONTEXT_MENU_TOGGLE_PAGE,
      title: toggleTitle,
      contexts: ['page'],
    });
  });
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener((details) => {
    setupContextMenus();
    void syncOptionalContentScripts();
    if (details.reason === 'install') {
      void openOnboardingPage();
    }
  });

  chrome.runtime.onStartup.addListener(() => {
    setupContextMenus();
    void syncOptionalContentScripts();
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const tabId = tab?.id;
    if (tabId === undefined) return;

    if (info.menuItemId === CONTEXT_MENU_TOGGLE_PAGE) {
      void togglePageTranslationForTab(tabId);
      return;
    }

    if (info.menuItemId === CONTEXT_MENU_TRANSLATE_SELECTION && info.selectionText) {
      void (async () => {
        const settings = await getSettings();
        if (!settings.provider || !settings.apiKeys[settings.provider]) {
          await openOnboardingPage();
          return;
        }
        const injected = await ensureContentScriptInjected(tabId);
        if (!injected) return;
        await chrome.tabs.sendMessage(tabId, {
          type: 'CL_TRANSLATE_SELECTION_TEXT',
          text: info.selectionText,
          settings,
        });
      })();
    }
  });

  chrome.commands.onCommand.addListener((command) => {
    void (async () => {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const tabId = activeTab?.id;
      if (tabId === undefined) return;

      if (command === 'toggle-translate-page') {
        await togglePageTranslationForTab(tabId);
      } else if (command === 'toggle-display-mode') {
        const settings = await getSettings();
        const nextMode = settings.displayMode === 'bilingual' ? 'replace' : 'bilingual';
        await saveSettings({ displayMode: nextMode });
        await chrome.tabs
          .sendMessage(tabId, { type: 'CL_SET_DISPLAY_MODE', displayMode: nextMode })
          .catch(() => undefined);
      }
    })();
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    const ctrl = tabAbortControllers.get(tabId);
    if (ctrl) {
      ctrl.abort();
      tabAbortControllers.delete(tabId);
    }
  });

  // Long-lived port connection keeps MV3 Service Worker alive during active page translation
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'ownread-translate') return;

    const tabId = port.sender?.tab?.id ?? -1;

    port.onDisconnect.addListener(() => {
      if (tabId !== -1) {
        const ctrl = tabAbortControllers.get(tabId);
        if (ctrl) {
          ctrl.abort();
          tabAbortControllers.delete(tabId);
        }
      }
    });

    port.onMessage.addListener((msg: ContentToSwPortMessage) => {
      if (msg.type === 'CANCEL_TAB_TRANSLATION') {
        if (tabId !== -1) resetTabController(tabId);
        return;
      }

      if (msg.type === 'TRANSLATE_BATCH') {
        void (async () => {
          const settings = await getSettings();
          const controller =
            tabId !== -1 ? getOrCreateTabController(tabId) : new AbortController();

          try {
            const outcome = await pipeline.translateItems({
              items: msg.items,
              targetLang: msg.targetLang,
              stylePreset: msg.stylePreset,
              pageTitle: msg.pageTitle,
              priorContext: msg.priorContext,
              settings,
              signal: controller.signal,
              onItemTranslated(item) {
                try {
                  const streamMsg: SwToContentPortMessage = {
                    type: 'STREAM_ITEM',
                    requestId: msg.requestId,
                    item,
                  };
                  port.postMessage(streamMsg);
                } catch {
                  // Port closed while streaming
                }
              },
            });

            const reply: SwToContentPortMessage = {
              type: 'BATCH_RESULT',
              requestId: msg.requestId,
              results: outcome.results,
              budget: outcome.budget,
            };
            port.postMessage(reply);
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            const reply: SwToContentPortMessage = {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            };
            try {
              port.postMessage(reply);
            } catch {
              // Port already closed
            }
          }
        })();
        return;
      }

      if (msg.type === 'POLISH_PARAGRAPH') {
        void (async () => {
          const settings = await getSettings();
          const controller =
            tabId !== -1 ? getOrCreateTabController(tabId) : new AbortController();

          try {
            const outcome = await pipeline.polishParagraph({
              blockId: msg.blockId,
              sourceText: msg.sourceText,
              draftText: msg.draftText,
              targetLang: msg.targetLang,
              stylePreset: msg.stylePreset,
              pageTitle: msg.pageTitle,
              priorContext: msg.priorContext,
              settings,
              signal: controller.signal,
            });
            const reply: SwToContentPortMessage = {
              type: 'POLISH_RESULT',
              requestId: msg.requestId,
              blockId: msg.blockId,
              translatedText: outcome.translatedText,
              model: outcome.model,
              budget: outcome.budget,
            };
            port.postMessage(reply);
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            const reply: SwToContentPortMessage = {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            };
            try {
              port.postMessage(reply);
            } catch {
              // Port already closed
            }
          }
        })();
        return;
      }

      if (msg.type === 'TRANSLATE_SELECTION') {
        void (async () => {
          const settings = await getSettings();
          try {
            const outcome = await pipeline.translateItems({
              items: [{ id: 'sel', text: msg.text }],
              targetLang: msg.targetLang,
              stylePreset: msg.stylePreset,
              settings,
            });
            const first = outcome.results[0];
            const reply: SwToContentPortMessage = {
              type: 'SELECTION_RESULT',
              requestId: msg.requestId,
              translatedText: first?.translatedText ?? '',
              fromCache: first?.fromCache ?? false,
              budget: outcome.budget,
            };
            port.postMessage(reply);
          } catch (err) {
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            const reply: SwToContentPortMessage = {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            };
            try {
              port.postMessage(reply);
            } catch {
              // Port closed
            }
          }
        })();
      }
    });
  });

  // One-shot runtime messages from Popup, Onboarding, and Options UI
  chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
    void (async () => {
      try {
        switch (msg.type) {
          case 'GET_STATE': {
            const settings = await getSettings();
            const ledger = await budgetGuard.getLedger(settings.budgetResetDay);
            const budget = await budgetGuard.check(settings);
            const cacheStats = await cache.getStats();
            sendResponse({ ok: true, settings, ledger, budget, cacheStats });
            return;
          }

          case 'SAVE_SETTINGS': {
            const settings = await saveSettings(msg.patch);
            const budget = await budgetGuard.check(settings);
            sendResponse({ ok: true, settings, budget });
            return;
          }

          case 'PING_PROVIDER': {
            const settings = await getSettings();
            const model =
              msg.model?.trim() ||
              resolveModelId(msg.provider, settings.qualityTier, settings.customModelOverrides);
            const adapter = getProviderAdapter(msg.provider);
            const result = await adapter.ping(msg.apiKey.trim(), model);
            sendResponse({ ok: true, result });
            return;
          }

          case 'TRANSLATE_SINGLE': {
            const settings = await getSettings();
            const outcome = await pipeline.translateItems({
              items: [{ id: 'single', text: msg.text }],
              targetLang: msg.targetLang ?? settings.targetLang,
              stylePreset: msg.stylePreset ?? settings.stylePreset,
              settings,
            });
            const first = outcome.results[0];
            sendResponse({
              ok: true,
              translatedText: first?.translatedText ?? '',
              fromCache: first?.fromCache ?? false,
              budget: outcome.budget,
            });
            return;
          }

          case 'TOGGLE_PAGE_TRANSLATION': {
            const res = await togglePageTranslationForTab(msg.tabId);
            sendResponse(res);
            return;
          }

          case 'SET_PAGE_DISPLAY_MODE': {
            await saveSettings({ displayMode: msg.displayMode });
            await chrome.tabs
              .sendMessage(msg.tabId, {
                type: 'CL_SET_DISPLAY_MODE',
                displayMode: msg.displayMode,
              })
              .catch(() => undefined);
            sendResponse({ ok: true });
            return;
          }

          case 'GET_TAB_STATUS': {
            const status = await chrome.tabs
              .sendMessage(msg.tabId, { type: 'CL_GET_STATUS' })
              .catch(() => null);
            sendResponse({ ok: true, status });
            return;
          }

          case 'CLEAR_CACHE': {
            await cache.clear();
            const cacheStats = await cache.getStats();
            sendResponse({ ok: true, cacheStats });
            return;
          }

          case 'GET_CACHE_STATS': {
            const cacheStats = await cache.getStats();
            sendResponse({ ok: true, cacheStats });
            return;
          }

          case 'RESET_USAGE_LEDGER': {
            const settings = await getSettings();
            const ledger = await budgetGuard.reset(settings.budgetResetDay);
            const budget = await budgetGuard.check(settings);
            sendResponse({ ok: true, ledger, budget });
            return;
          }

          case 'SYNC_OPTIONAL_SCRIPTS': {
            await syncOptionalContentScripts();
            sendResponse({ ok: true });
            return;
          }

          case 'INJECT_PAGE_CSS': {
            const tabId = sender.tab?.id;
            if (tabId !== undefined) {
              await injectPageCssForTab(tabId);
            }
            sendResponse({ ok: true });
            return;
          }

          case 'OPEN_ONBOARDING': {
            await openOnboardingPage();
            sendResponse({ ok: true });
            return;
          }

          case 'OPEN_OPTIONS': {
            await chrome.runtime.openOptionsPage();
            sendResponse({ ok: true });
            return;
          }
        }
      } catch (err) {
        const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
        sendResponse({ ok: false, code, error: (err as Error).message });
      }
    })();

    return true; // keep async response channel open
  });
});
