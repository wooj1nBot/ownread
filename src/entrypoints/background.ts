import { BudgetGuard } from '@/core/budget/budget-guard';
import { TranslationCache } from '@/core/cache/translation-cache';
import {
  DEFAULT_GEMINI_TTS_MODEL,
  getProviderAdapter,
  resolveModelId,
  synthesizeGeminiSpeech,
} from '@/core/providers';
import { getSettings, isProviderConfigured, saveSettings } from '@/core/storage/settings';
import { TranslationPipeline } from '@/core/translator/batcher';
import { PAGE_TRANSLATION_CSS } from '@/core/translator/page-styles';
import { normalizeHost } from '@/core/translator/presets';
import {
  ProviderError,
  type ContentToSwPortMessage,
  type RuntimeMessage,
  type SwToContentPortMessage,
} from '@/core/types';

const CONTEXT_MENU_TRANSLATE_SELECTION = 'ownread-translate-selection';
const CONTEXT_MENU_TOGGLE_PAGE = 'ownread-toggle-page';
const DYNAMIC_CONTENT_SCRIPT_ID = 'ownread-optional-auto';
const RUNTIME_SCRIPT_PATH = 'content-scripts/translator.js';

const cache = new TranslationCache();
const budgetGuard = new BudgetGuard();
const pipeline = new TranslationPipeline({ cache, budgetGuard });

const tabAbortControllers = new Map<number, Set<AbortController>>();
let syncScriptsQueue: Promise<void> = Promise.resolve();

function safePostMessage(port: chrome.runtime.Port, msg: SwToContentPortMessage): void {
  try {
    port.postMessage(msg);
  } catch {
    // Port already closed
  }
}

function trackTabController(tabId: number, ctrl: AbortController): void {
  if (tabId === -1) return;
  let set = tabAbortControllers.get(tabId);
  if (!set) {
    set = new Set();
    tabAbortControllers.set(tabId, set);
  }
  set.add(ctrl);
}

function untrackTabController(tabId: number, ctrl: AbortController): void {
  const set = tabAbortControllers.get(tabId);
  if (!set) return;
  set.delete(ctrl);
  if (set.size === 0) tabAbortControllers.delete(tabId);
}

// In-memory LRU audio cache (max 20 short phrases) so re-playing a phrase costs $0 / 0ms
const MAX_TTS_CACHE_ITEMS = 20;
const ttsAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();

function getCachedTtsAudio(key: string): { audioBase64: string; mimeType: string } | undefined {
  const hit = ttsAudioCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, hit);
  return hit;
}

function setCachedTtsAudio(
  key: string,
  entry: { audioBase64: string; mimeType: string },
): void {
  if (ttsAudioCache.has(key)) {
    ttsAudioCache.delete(key);
  } else if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest !== undefined) ttsAudioCache.delete(oldest);
  }
  ttsAudioCache.set(key, entry);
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
    // Inject CSP-exempt page styles once upon first script injection
    await injectPageCssForTab(tabId);
    return true;
  } catch {
    return false;
  }
}

async function togglePageTranslationForTab(tabId: number): Promise<{ ok: boolean; error?: string }> {
  const settings = await getSettings();
  if (!isProviderConfigured(settings, settings.provider)) {
    await openOnboardingPage();
    return { ok: false, error: 'NO_PROVIDER' };
  }

  const injected = await ensureContentScriptInjected(tabId);
  if (!injected) {
    return { ok: false, error: 'RESTRICTED_PAGE' };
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

async function summarizePageForTab(tabId: number): Promise<{ ok: boolean; error?: string }> {
  const settings = await getSettings();
  if (!isProviderConfigured(settings, settings.provider)) {
    await openOnboardingPage();
    return { ok: false, error: 'NO_PROVIDER' };
  }

  const injected = await ensureContentScriptInjected(tabId);
  if (!injected) {
    return { ok: false, error: 'RESTRICTED_PAGE' };
  }

  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'CL_SUMMARIZE_PAGE',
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

function syncOptionalContentScripts(): Promise<void> {
  const run = syncScriptsQueue.then(async () => {
    const settings = await getSettings();
    const existing = await chrome.scripting
      .getRegisteredContentScripts({ ids: [DYNAMIC_CONTENT_SCRIPT_ID] })
      .catch(() => []);

    if (existing.length > 0) {
      await chrome.scripting
        .unregisterContentScripts({ ids: [DYNAMIC_CONTENT_SCRIPT_ID] })
        .catch(() => undefined);
    }

    const matchesSet = new Set<string>();
    if (
      settings.enableGlobalSelectionPopup ||
      settings.enableHoverTranslate ||
      settings.enableInputTranslate
    ) {
      const hasAll = await chrome.permissions
        .contains({ origins: ['https://*/*', 'http://*/*'] })
        .catch(() => false);
      if (hasAll) {
        matchesSet.add('https://*/*');
        matchesSet.add('http://*/*');
      }
    }
    if (matchesSet.size === 0 && settings.autoTranslateDomains.length > 0) {
      for (const domain of settings.autoTranslateDomains) {
        const clean = normalizeHost(domain);
        if (!clean) continue;
        for (const proto of ['https', 'http'] as const) {
          const pattern = `${proto}://${clean}/*`;
          const hasOrigin = await chrome.permissions
            .contains({ origins: [pattern] })
            .catch(() => false);
          if (hasOrigin) {
            matchesSet.add(pattern);
          }
        }
      }
    }

    const matches = Array.from(matchesSet);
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
  });
  syncScriptsQueue = run.catch(() => undefined);
  return run;
}

function setupContextMenus(): void {
  const selectTitle =
    chrome.i18n?.getMessage?.('menuTranslateSelection') || 'Translate selection (OwnRead)';
  const toggleTitle =
    chrome.i18n?.getMessage?.('menuTogglePage') || 'Toggle page translation (OwnRead)';

  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_TRANSLATE_SELECTION,
        title: selectTitle,
        contexts: ['selection'],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_TOGGLE_PAGE,
        title: toggleTitle,
        contexts: ['page'],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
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

  chrome.permissions?.onRemoved?.addListener(() => {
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
        if (!isProviderConfigured(settings, settings.provider)) {
          await openOnboardingPage();
          return;
        }
        const injected = await ensureContentScriptInjected(tabId);
        if (!injected) return;
        await chrome.tabs
          .sendMessage(tabId, {
            type: 'CL_TRANSLATE_SELECTION_TEXT',
            text: info.selectionText,
            settings,
          })
          .catch(() => undefined);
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
    const controllers = tabAbortControllers.get(tabId);
    if (controllers) {
      for (const ctrl of controllers) {
        ctrl.abort();
      }
      tabAbortControllers.delete(tabId);
    }
  });

  // Long-lived port connection keeps MV3 Service Worker alive during active page translation
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'ownread-translate') return;

    const tabId = port.sender?.tab?.id ?? -1;
    const portLifetimeController = new AbortController();
    let batchController = new AbortController();
    trackTabController(tabId, portLifetimeController);
    trackTabController(tabId, batchController);

    const resetBatchController = () => {
      batchController.abort();
      untrackTabController(tabId, batchController);
      batchController = new AbortController();
      trackTabController(tabId, batchController);
    };

    port.onDisconnect.addListener(() => {
      portLifetimeController.abort();
      batchController.abort();
      untrackTabController(tabId, portLifetimeController);
      untrackTabController(tabId, batchController);
    });

    port.onMessage.addListener((msg: ContentToSwPortMessage) => {
      if (msg.type === 'CANCEL_TAB_TRANSLATION') {
        resetBatchController();
        return;
      }

      if (msg.type === 'TRANSLATE_BATCH') {
        void (async () => {
          const settings = await getSettings();
          const controller = batchController;

          try {
            const outcome = await pipeline.translateItems({
              items: msg.items,
              targetLang: msg.targetLang,
              stylePreset: msg.stylePreset,
              pageTitle: msg.pageTitle,
              pageDomain: msg.pageDomain,
              priorContext: msg.priorContext,
              settings,
              signal: controller.signal,
              onItemTranslated(item) {
                safePostMessage(port, {
                  type: 'STREAM_ITEM',
                  requestId: msg.requestId,
                  item,
                });
              },
            });

            safePostMessage(port, {
              type: 'BATCH_RESULT',
              requestId: msg.requestId,
              results: outcome.results,
              budget: outcome.budget,
              fallbackProvider: outcome.fallbackProvider,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            safePostMessage(port, {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            });
          }
        })();
        return;
      }

      if (msg.type === 'POLISH_PARAGRAPH') {
        void (async () => {
          const settings = await getSettings();
          const controller = batchController;

          try {
            const outcome = await pipeline.polishParagraph({
              blockId: msg.blockId,
              sourceText: msg.sourceText,
              draftText: msg.draftText,
              targetLang: msg.targetLang,
              stylePreset: msg.stylePreset,
              pageTitle: msg.pageTitle,
              pageDomain: msg.pageDomain,
              priorContext: msg.priorContext,
              settings,
              signal: controller.signal,
            });
            safePostMessage(port, {
              type: 'POLISH_RESULT',
              requestId: msg.requestId,
              blockId: msg.blockId,
              translatedText: outcome.translatedText,
              model: outcome.model,
              budget: outcome.budget,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            safePostMessage(port, {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            });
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
              pageDomain: msg.pageDomain,
              settings,
              signal: portLifetimeController.signal,
            });
            const first = outcome.results[0];
            safePostMessage(port, {
              type: 'SELECTION_RESULT',
              requestId: msg.requestId,
              translatedText: first?.translatedText ?? '',
              fromCache: first?.fromCache ?? false,
              budget: outcome.budget,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            safePostMessage(port, {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            });
          }
        })();
        return;
      }

      if (msg.type === 'EXPLAIN_SELECTION') {
        void (async () => {
          const settings = await getSettings();
          try {
            const outcome = await pipeline.explainSelection({
              text: msg.text,
              translatedText: msg.translatedText,
              targetLang: msg.targetLang,
              pageTitle: msg.pageTitle,
              settings,
              signal: portLifetimeController.signal,
            });
            safePostMessage(port, {
              type: 'EXPLAIN_RESULT',
              requestId: msg.requestId,
              explanation: outcome.explanation,
              fromCache: outcome.fromCache,
              budget: outcome.budget,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            safePostMessage(port, {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            });
          }
        })();
        return;
      }

      if (msg.type === 'SUMMARIZE_PAGE_CONTENT') {
        void (async () => {
          const settings = await getSettings();
          try {
            const outcome = await pipeline.summarizePage({
              title: msg.title,
              content: msg.content,
              targetLang: msg.targetLang,
              settings,
              signal: portLifetimeController.signal,
            });
            safePostMessage(port, {
              type: 'SUMMARY_RESULT',
              requestId: msg.requestId,
              summary: outcome.summary,
              fromCache: outcome.fromCache,
              budget: outcome.budget,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            const budget = await budgetGuard.check(settings).catch(() => undefined);
            const code = err instanceof ProviderError ? err.code : 'UNKNOWN';
            safePostMessage(port, {
              type: 'BATCH_ERROR',
              requestId: msg.requestId,
              code,
              message: (err as Error).message,
              budget,
            });
          }
        })();
        return;
      }

      if (msg.type === 'SYNTHESIZE_SPEECH') {
        void (async () => {
          const settings = await getSettings();
          const geminiKey = settings.apiKeys.gemini?.trim();
          const normalized = msg.text.trim().slice(0, 600);

          const sendFallback = () => {
            safePostMessage(port, {
              type: 'SPEECH_RESULT',
              requestId: msg.requestId,
              engine: 'fallback',
            });
          };

          if (settings.ttsEngine === 'browser' || !geminiKey || !normalized) {
            sendFallback();
            return;
          }

          const cacheKey = `${DEFAULT_GEMINI_TTS_MODEL}:Kore:${normalized}`;
          const cached = getCachedTtsAudio(cacheKey);
          if (cached) {
            safePostMessage(port, {
              type: 'SPEECH_RESULT',
              requestId: msg.requestId,
              engine: 'gemini',
              audioBase64: cached.audioBase64,
              mimeType: cached.mimeType,
              fromCache: true,
            });
            return;
          }

          try {
            const isGeminiFree = settings.subscriptionPlan === 'gemini-free';
            if (!isGeminiFree) {
              const preBudget = await budgetGuard.check(settings);
              if (!preBudget.allowed) {
                sendFallback();
                return;
              }
            }

            const res = await synthesizeGeminiSpeech({
              apiKey: geminiKey,
              text: normalized,
              model: DEFAULT_GEMINI_TTS_MODEL,
              signal: portLifetimeController.signal,
            });

            const { budget } = await budgetGuard.recordUsage({
              provider: 'gemini',
              modelId: res.model,
              usage: res.usage,
              settings,
            });

            setCachedTtsAudio(cacheKey, {
              audioBase64: res.audioBase64,
              mimeType: res.mimeType,
            });

            safePostMessage(port, {
              type: 'SPEECH_RESULT',
              requestId: msg.requestId,
              engine: 'gemini',
              audioBase64: res.audioBase64,
              mimeType: res.mimeType,
              fromCache: false,
              budget,
            });
          } catch (err) {
            if ((err as Error).name === 'AbortError') return;
            // Gracefully fall back to high-quality browser TTS on rate limits / network / key errors
            sendFallback();
          }
        })();
      }
    });
  });

  // One-shot runtime messages from Popup, Onboarding, Options UI, and limited Content Script actions
  chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
    void (async () => {
      try {
        // Privilege boundary: content scripts running on web pages (sender.tab present with a non-extension URL)
        // can ONLY request CSS injection and display-mode persistence; API keys, settings, and budget controls
        // require trusted extension pages (Popup, Options tab, Onboarding tab).
        const extensionOriginPrefix = chrome.runtime.getURL('');
        const isPrivilegedSender =
          sender.id === chrome.runtime.id &&
          (!sender.tab ||
            (typeof sender.url === 'string' && sender.url.startsWith(extensionOriginPrefix)));
        if (
          !isPrivilegedSender &&
          msg.type !== 'INJECT_PAGE_CSS' &&
          msg.type !== 'SET_DISPLAY_MODE_FROM_PAGE'
        ) {
          sendResponse({ ok: false, error: 'FORBIDDEN' });
          return;
        }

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
              resolveModelId(
                msg.provider,
                settings.qualityTier,
                settings.customModelOverrides,
                settings.customEndpoint?.model,
              );
            const adapter = getProviderAdapter(msg.provider);
            const baseUrl =
              msg.provider === 'custom'
                ? msg.baseUrl?.trim() || settings.customEndpoint?.baseUrl
                : undefined;
            const result = await adapter.ping(msg.apiKey.trim(), model, undefined, baseUrl);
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

          case 'RETRANSLATE_PAGE': {
            const settings = await getSettings();
            await chrome.tabs
              .sendMessage(msg.tabId, {
                type: 'CL_RETRANSLATE_PAGE',
                settings,
              })
              .catch(() => undefined);
            sendResponse({ ok: true });
            return;
          }

          case 'SUMMARIZE_PAGE': {
            const res = await summarizePageForTab(msg.tabId);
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

          case 'ENSURE_TAB_SCRIPT': {
            const injected = await ensureContentScriptInjected(msg.tabId);
            sendResponse({ ok: injected });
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

          case 'SET_DISPLAY_MODE_FROM_PAGE': {
            if (msg.displayMode === 'bilingual' || msg.displayMode === 'replace') {
              await saveSettings({ displayMode: msg.displayMode });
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

          default: {
            sendResponse({ ok: false, error: 'UNKNOWN_MESSAGE' });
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
