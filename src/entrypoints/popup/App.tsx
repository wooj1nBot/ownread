import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, RotateCcw, Settings } from 'lucide-react';
import { DEFAULT_MODELS, PROVIDER_META } from '@/core/providers';
import {
  getStylePresetName,
  getTargetLanguageLabel,
  STYLE_PRESETS,
  TARGET_LANGUAGES,
} from '@/core/translator/presets';
import type {
  BudgetCheckResult,
  DisplayMode,
  ExtensionSettings,
  StylePresetId,
  TabStatusSnapshot,
  TargetLanguage,
  UsageLedger,
} from '@/core/types';
import { BrandMark, ProviderLogo } from '@/ui/components/BrandMark';
import { BudgetBar } from '@/ui/components/BudgetBar';
import { MacSelect } from '@/ui/components/MacSelect';
import { t } from '@/ui/i18n/messages';

export const PopupApp: React.FC = () => {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [ledger, setLedger] = useState<UsageLedger | null>(null);
  const [budget, setBudget] = useState<BudgetCheckResult | null>(null);
  const [tabId, setTabId] = useState<number | null>(null);
  const [tabStatus, setTabStatus] = useState<TabStatusSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = async () => {
    const [stateRes, tabs] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'GET_STATE' }),
      chrome.tabs.query({ active: true, currentWindow: true }),
    ]);

    if (stateRes?.ok) {
      setSettings(stateRes.settings);
      setLedger(stateRes.ledger);
      setBudget(stateRes.budget);
    }

    const activeTabId = tabs[0]?.id ?? null;
    setTabId(activeTabId);

    if (activeTabId !== null) {
      const statusRes = await chrome.runtime.sendMessage({
        type: 'GET_TAB_STATUS',
        tabId: activeTabId,
      });
      if (statusRes?.ok && statusRes.status) {
        setTabStatus(statusRes.status);
      }
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  if (!settings || !ledger || !budget) {
    return (
      <div className="flex h-52 w-[340px] items-center justify-center bg-canvas">
        <Loader2 className="h-4 w-4 animate-spin text-label-tertiary" />
      </div>
    );
  }

  const lang = settings.uiLang;
  const isConfigured = Boolean(settings.provider && settings.apiKeys[settings.provider]);
  const isTranslatingOrDone =
    tabStatus?.state === 'translating' || tabStatus?.state === 'translated';

  const handleToggleTranslate = async () => {
    if (tabId === null) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'TOGGLE_PAGE_TRANSLATION',
        tabId,
      });
      if (!res?.ok) {
        setErrorMsg(
          res?.error ??
            t(lang, '이 페이지에서는 번역할 수 없습니다.', 'Cannot translate this page.'),
        );
        return;
      }
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleDisplayMode = async (mode: DisplayMode) => {
    setSettings((prev) => (prev ? { ...prev, displayMode: mode } : prev));
    if (tabId !== null) {
      await chrome.runtime.sendMessage({
        type: 'SET_PAGE_DISPLAY_MODE',
        tabId,
        displayMode: mode,
      });
    } else {
      await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        patch: { displayMode: mode },
      });
    }
    setTabStatus((prev) => (prev ? { ...prev, displayMode: mode } : prev));
  };

  const handlePatchSetting = async (patch: Partial<ExtensionSettings>) => {
    const res = await chrome.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      patch,
    });
    if (res?.ok) {
      setSettings(res.settings);
      setBudget(res.budget);
    }
  };

  const handleToggleGlobalSelection = async () => {
    if (!settings.enableGlobalSelectionPopup) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await handlePatchSetting({ enableGlobalSelectionPopup: true });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    } else {
      await handlePatchSetting({ enableGlobalSelectionPopup: false });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const languageOptions = TARGET_LANGUAGES.map((l) => ({
    value: l.code,
    label: getTargetLanguageLabel(l, lang),
  }));

  const styleOptions = Object.values(STYLE_PRESETS).map((p) => ({
    value: p.id,
    label: getStylePresetName(p.id, lang),
  }));

  return (
    <div className="w-[340px] bg-canvas p-3 text-label">
      {/* Compact macOS Header */}
      <header className="mb-2.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <BrandMark size={22} />
          <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-label">OwnRead</span>
          {settings.provider && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-medium text-label-secondary">
              <ProviderLogo provider={settings.provider} size={11} />
              {PROVIDER_META[settings.provider].shortName}
            </span>
          )}
        </div>

        <button
          type="button"
          title={t(lang, '설정', 'Settings')}
          onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' })}
          className="rounded-[7px] p-1.5 text-label-secondary transition hover:bg-black/[0.06] hover:text-label"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      </header>

      {!isConfigured ? (
        <div className="mac-card rounded-[13px] p-4">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.02em] text-label">
            {t(lang, 'AI API 키를 연결하세요', 'Connect your AI key')}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-label-secondary">
            {t(
              lang,
              'Google AI Pro, ChatGPT Pro, Claude Max 크레딧이나 Gemini 무료 키를 1분 만에 연동합니다.',
              'Connect Google AI Pro, ChatGPT Pro, Claude Max credits, or a free Gemini key.',
            )}
          </p>
          <button
            type="button"
            onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_ONBOARDING' })}
            className="mac-btn-blue mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-[9px] py-2 text-[12.5px] font-semibold transition"
          >
            {t(lang, '초기 설정 열기', 'Open Setup')}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Primary Action Card */}
          <div className="mac-card space-y-2.5 rounded-[13px] p-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleToggleTranslate()}
              className={`flex w-full items-center justify-between rounded-[9px] px-3.5 py-2 text-[13px] font-semibold transition ${
                isTranslatingOrDone ? 'mac-btn-secondary' : 'mac-btn-blue'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isTranslatingOrDone ? (
                  <RotateCcw className="h-3.5 w-3.5 text-label-secondary" />
                ) : null}
                {isTranslatingOrDone
                  ? t(lang, '원문으로 되돌리기', 'Restore Original')
                  : t(lang, '이 페이지 번역', 'Translate Page')}
              </span>
              <kbd
                className={`font-mono text-[10.5px] font-normal ${
                  isTranslatingOrDone ? 'text-label-tertiary' : 'text-white/75'
                }`}
              >
                ⌥T
              </kbd>
            </button>

            {errorMsg && (
              <p className="rounded-[8px] bg-sys-red-soft px-2.5 py-1.5 text-[11.5px] text-sys-red">
                {errorMsg}
              </p>
            )}

            {/* Native macOS Segmented Layout Toggle */}
            <div className="mac-segmented grid grid-cols-2">
              <button
                type="button"
                onClick={() => void handleDisplayMode('bilingual')}
                className={`rounded-[7px] py-1 text-[12px] font-medium transition ${
                  settings.displayMode === 'bilingual'
                    ? 'mac-segmented-active'
                    : 'text-label-secondary hover:text-label'
                }`}
              >
                {t(lang, '이중 언어', 'Bilingual')}
              </button>
              <button
                type="button"
                onClick={() => void handleDisplayMode('replace')}
                className={`rounded-[7px] py-1 text-[12px] font-medium transition ${
                  settings.displayMode === 'replace'
                    ? 'mac-segmented-active'
                    : 'text-label-secondary hover:text-label'
                }`}
              >
                {t(lang, '원문 교체', 'Replace')}
              </button>
            </div>
          </div>

          {/* Language & Style Custom Controls */}
          <div className="mac-card divide-y divide-black/[0.06] rounded-[13px]">
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-[12px] font-medium text-label-secondary">
                {t(lang, '번역 언어', 'Language')}
              </span>
              <MacSelect<TargetLanguage>
                value={settings.targetLang}
                options={languageOptions}
                onChange={(val) => void handlePatchSetting({ targetLang: val })}
                className="w-[152px]"
                align="right"
              />
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-[12px] font-medium text-label-secondary">
                {t(lang, '문체', 'Style')}
              </span>
              <MacSelect<StylePresetId>
                value={settings.stylePreset}
                options={styleOptions}
                onChange={(val) => void handlePatchSetting({ stylePreset: val })}
                className="w-[152px]"
                align="right"
              />
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="text-[12px] font-medium text-label-secondary">
                {t(lang, '드래그 번역 버튼', 'Selection Button')}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableGlobalSelectionPopup}
                onClick={() => void handleToggleGlobalSelection()}
                className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition ${
                  settings.enableGlobalSelectionPopup ? 'bg-sys-green' : 'bg-black/[0.16]'
                }`}
              >
                <span
                  className={`inline-block h-[14px] w-[14px] transform rounded-full bg-white shadow-xs transition ${
                    settings.enableGlobalSelectionPopup ? 'translate-x-[16px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Compact Budget Card */}
          <div className="mac-card rounded-[13px] px-3 py-2.5">
            <BudgetBar
              budget={budget}
              ledger={ledger}
              subscriptionPlan={settings.subscriptionPlan}
              lang={lang}
              compact
            />
          </div>

          {/* Quiet Model Footer */}
          {settings.provider && (
            <div className="flex items-center justify-between px-1 text-[10.5px] text-label-tertiary">
              <span className="font-mono">
                {settings.customModelOverrides[settings.provider] ||
                  DEFAULT_MODELS[settings.provider][settings.qualityTier]}
              </span>
              <button
                type="button"
                onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_ONBOARDING' })}
                className="hover:text-label-secondary hover:underline"
              >
                {t(lang, '연결 변경', 'Switch key')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
