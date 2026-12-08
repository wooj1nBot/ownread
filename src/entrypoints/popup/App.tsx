import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronsUpDown,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Settings,
} from 'lucide-react';
import {
  DEFAULT_MODELS,
  isLocalEndpointUrl,
  PROVIDER_META,
  resolveModelId,
} from '@/core/providers';
import { isProviderConfigured } from '@/core/storage/settings';
import {
  getStylePresetName,
  getTargetLanguageLabel,
  normalizeHost,
  STYLE_PRESETS,
  TARGET_LANGUAGES,
} from '@/core/translator/presets';
import type {
  BudgetCheckResult,
  DisplayMode,
  ExtensionSettings,
  ProviderId,
  QualityTier,
  StylePresetId,
  TabStatusSnapshot,
  TargetLanguage,
  UsageLedger,
} from '@/core/types';
import { BrandMark, ProviderLogo } from '@/ui/components/BrandMark';
import { BudgetBar } from '@/ui/components/BudgetBar';
import { MacSelect } from '@/ui/components/MacSelect';
import { getShortcutLabel, t, tf } from '@/ui/i18n/messages';

const ALL_PROVIDERS: ProviderId[] = ['gemini', 'openai', 'anthropic', 'custom'];

export const PopupApp: React.FC = () => {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [ledger, setLedger] = useState<UsageLedger | null>(null);
  const [budget, setBudget] = useState<BudgetCheckResult | null>(null);
  const [tabId, setTabId] = useState<number | null>(null);
  const [currentDomain, setCurrentDomain] = useState<string | null>(null);
  const [currentProtocol, setCurrentProtocol] = useState<'http:' | 'https:' | null>(null);
  const [tabStatus, setTabStatus] = useState<TabStatusSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const providerMenuRef = useRef<HTMLDivElement>(null);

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

    const activeTab = tabs[0];
    const activeTabId = activeTab?.id ?? null;
    setTabId(activeTabId);

    if (activeTab?.url) {
      try {
        const parsed = new URL(activeTab.url);
        if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
          setCurrentDomain(parsed.hostname.toLowerCase());
          setCurrentProtocol(parsed.protocol as 'http:' | 'https:');
        } else {
          setCurrentDomain(null);
          setCurrentProtocol(null);
        }
      } catch {
        setCurrentDomain(null);
        setCurrentProtocol(null);
      }
    } else {
      setCurrentDomain(null);
      setCurrentProtocol(null);
    }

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

  useEffect(() => {
    if (!providerMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!providerMenuRef.current?.contains(e.target as Node)) {
        setProviderMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProviderMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [providerMenuOpen]);

  if (!settings || !ledger || !budget) {
    return (
      <div className="flex h-52 w-[340px] items-center justify-center bg-canvas">
        <Loader2 className="h-4 w-4 animate-spin text-label-tertiary" />
      </div>
    );
  }

  const lang = settings.uiLang;
  const isConfigured = isProviderConfigured(settings, settings.provider);
  const configuredProviders = ALL_PROVIDERS.filter((p) => isProviderConfigured(settings, p));
  const isTranslatingOrDone =
    tabStatus?.state === 'translating' || tabStatus?.state === 'translated';
  const isAutoTranslateSite = Boolean(
    currentDomain &&
      settings.autoTranslateDomains.some((d) => normalizeHost(d) === normalizeHost(currentDomain)),
  );

  const formatTabActionError = (codeOrMsg?: string): string => {
    if (!codeOrMsg || codeOrMsg === 'RESTRICTED_PAGE') {
      return t(lang, '이 페이지에서는 번역할 수 없습니다.', 'Cannot translate this page.');
    }
    if (codeOrMsg === 'NO_PROVIDER') {
      return t(
        lang,
        '먼저 확장 프로그램에서 AI API 키를 연결해 주세요.',
        'Connect an AI API key in OwnRead first.',
      );
    }
    return codeOrMsg;
  };

  const getProviderDisplayName = (p: ProviderId): string => {
    if (p === 'custom') {
      return settings.customEndpoint.label?.trim() || PROVIDER_META.custom.shortName;
    }
    return PROVIDER_META[p].shortName;
  };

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
        setErrorMsg(formatTabActionError(res?.error));
        return;
      }
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleSummarizePage = async () => {
    if (tabId === null) return;
    setSummarizing(true);
    setErrorMsg(null);
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'SUMMARIZE_PAGE',
        tabId,
      });
      if (!res?.ok) {
        setErrorMsg(formatTabActionError(res?.error));
        return;
      }
      window.close();
    } finally {
      setSummarizing(false);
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

  const handleLiveSettingChange = async (patch: Partial<ExtensionSettings>) => {
    await handlePatchSetting(patch);
    if (isTranslatingOrDone && tabId !== null) {
      await chrome.runtime.sendMessage({
        type: 'RETRANSLATE_PAGE',
        tabId,
      });
      await loadState();
    }
  };

  const handleSwitchProvider = async (nextProvider: ProviderId) => {
    setProviderMenuOpen(false);
    if (nextProvider === settings.provider) return;
    await handleLiveSettingChange({ provider: nextProvider });
  };

  const handleSwitchTier = async (nextTier: QualityTier) => {
    if (!settings.provider || settings.provider === 'custom') return;
    const hasCustom = Boolean(settings.customModelOverrides[settings.provider]?.trim());
    if (nextTier === settings.qualityTier && !hasCustom) return;
    await handleLiveSettingChange({
      qualityTier: nextTier,
      customModelOverrides: { [settings.provider]: '' },
    });
  };

  const handleToggleGlobalSelection = async () => {
    if (!settings.enableGlobalSelectionPopup) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await handlePatchSetting({ enableGlobalSelectionPopup: true });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
      if (tabId !== null) {
        await chrome.runtime.sendMessage({ type: 'ENSURE_TAB_SCRIPT', tabId });
      }
    } else {
      await handlePatchSetting({ enableGlobalSelectionPopup: false });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleToggleHoverTranslate = async () => {
    if (!settings.enableHoverTranslate) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await handlePatchSetting({ enableHoverTranslate: true });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
      if (tabId !== null) {
        await chrome.runtime.sendMessage({ type: 'ENSURE_TAB_SCRIPT', tabId });
      }
    } else {
      await handlePatchSetting({ enableHoverTranslate: false });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleToggleInputTranslate = async () => {
    if (!settings.enableInputTranslate) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await handlePatchSetting({ enableInputTranslate: true });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
      if (tabId !== null) {
        await chrome.runtime.sendMessage({ type: 'ENSURE_TAB_SCRIPT', tabId });
      }
    } else {
      await handlePatchSetting({ enableInputTranslate: false });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleToggleAutoTranslateSite = async () => {
    if (!currentDomain) return;
    if (!isAutoTranslateSite) {
      const originPattern = `${currentProtocol ?? 'https:'}//${currentDomain}/*`;
      const granted = await chrome.permissions.request({
        origins: [originPattern],
      });
      if (!granted) return;
      const nextDomains = [...settings.autoTranslateDomains, currentDomain];
      await handlePatchSetting({ autoTranslateDomains: nextDomains });
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
      if (tabId !== null && !isTranslatingOrDone) {
        await handleToggleTranslate();
      }
    } else {
      const targetHost = normalizeHost(currentDomain);
      const nextDomains = settings.autoTranslateDomains.filter(
        (d) => normalizeHost(d) !== targetHost,
      );
      await handlePatchSetting({ autoTranslateDomains: nextDomains });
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

  const activeModelName = settings.provider
    ? resolveModelId(
        settings.provider,
        settings.qualityTier,
        settings.customModelOverrides,
        settings.customEndpoint?.model,
      )
    : '';

  return (
    <div className="w-[340px] bg-canvas p-3 text-label">
      {/* Compact macOS Header with Quick Provider Switcher */}
      <header className="mb-2.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <BrandMark size={22} />
          <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-label">OwnRead</span>
          {settings.provider && isConfigured && (
            <div ref={providerMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={providerMenuOpen}
                title={t(lang, '프로바이더 전환', 'Switch provider')}
                onClick={() => setProviderMenuOpen((prev) => !prev)}
                className="inline-flex max-w-[140px] items-center gap-1 rounded-full bg-well px-2 py-0.5 text-[10.5px] font-medium text-label-secondary transition hover:bg-well-hover hover:text-label"
              >
                <ProviderLogo provider={settings.provider} size={11} />
                <span className="truncate">{getProviderDisplayName(settings.provider)}</span>
                <ChevronsUpDown className="h-2.5 w-2.5 shrink-0 opacity-65" />
              </button>

              {providerMenuOpen && (
                <div
                  role="menu"
                  className="mac-popover absolute left-0 z-50 mt-1.5 w-[206px] rounded-[11px] p-1"
                >
                  {configuredProviders.map((prov) => {
                    const active = prov === settings.provider;
                    const modelLabel =
                      prov === 'custom'
                        ? settings.customEndpoint.model
                        : settings.customModelOverrides[prov] ||
                          DEFAULT_MODELS[prov][settings.qualityTier];
                    return (
                      <button
                        key={prov}
                        type="button"
                        role="menuitem"
                        onClick={() => void handleSwitchProvider(prov)}
                        className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left transition hover:bg-well"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <ProviderLogo provider={prov} size={13} />
                          <div className="min-w-0">
                            <div className="truncate text-[12px] font-medium text-label">
                              {getProviderDisplayName(prov)}
                            </div>
                            <div className="truncate font-mono text-[10px] text-label-tertiary">
                              {modelLabel}
                            </div>
                          </div>
                        </div>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-sys-blue stroke-[2.3]" />}
                      </button>
                    );
                  })}

                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProviderMenuOpen(false);
                      void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
                    }}
                    className="flex w-full items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-sys-blue transition hover:bg-well"
                  >
                    <Plus className="h-3 w-3" />
                    {t(lang, '다른 API 키 추가...', 'Add another key...')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          title={t(lang, '설정', 'Settings')}
          onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' })}
          className="rounded-[7px] p-1.5 text-label-secondary transition hover:bg-well hover:text-label"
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
          {/* Primary Action Card: Translate Page + 1-Click TL;DR Summary */}
          <div className="mac-card space-y-2.5 rounded-[13px] p-3">
            <div className="flex items-stretch gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleToggleTranslate()}
                className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-[12.5px] font-semibold transition ${
                  isTranslatingOrDone ? 'mac-btn-secondary' : 'mac-btn-blue'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : isTranslatingOrDone ? (
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 text-label-secondary" />
                  ) : null}
                  <span className="truncate">
                    {isTranslatingOrDone
                      ? t(lang, '원문으로 되돌리기', 'Restore Original')
                      : t(lang, '이 페이지 번역', 'Translate Page')}
                  </span>
                </span>
                <kbd
                  className={`shrink-0 font-mono text-[10px] font-normal ${
                    isTranslatingOrDone ? 'text-label-tertiary' : 'text-white/75'
                  }`}
                >
                  {getShortcutLabel('toggle')}
                </kbd>
              </button>

              <button
                type="button"
                disabled={summarizing}
                title={t(lang, '현재 페이지 3줄 요약', 'Summarize this page')}
                onClick={() => void handleSummarizePage()}
                className="mac-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-[9px] px-2.5 py-2 text-[12px] font-medium transition disabled:opacity-50"
              >
                {summarizing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-sys-blue" />
                )}
                <span>{t(lang, '요약', 'TL;DR')}</span>
              </button>
            </div>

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

          {/* Language, Style & Quick Toggles */}
          <div className="mac-card divide-y divide-line rounded-[13px]">
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-[12px] font-medium text-label-secondary">
                {t(lang, '번역 언어', 'Language')}
              </span>
              <MacSelect<TargetLanguage>
                value={settings.targetLang}
                options={languageOptions}
                onChange={(val) => {
                  if (val !== settings.targetLang) {
                    void handleLiveSettingChange({ targetLang: val });
                  }
                }}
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
                onChange={(val) => {
                  if (val !== settings.stylePreset) {
                    void handleLiveSettingChange({ stylePreset: val });
                  }
                }}
                className="w-[152px]"
                align="right"
              />
            </div>

            {currentDomain && (
              <div className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-label-secondary">
                    {t(lang, '이 사이트 항상 번역', 'Always translate site')}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-label-tertiary">
                    {currentDomain}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAutoTranslateSite}
                  onClick={() => void handleToggleAutoTranslateSite()}
                  className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition ${
                    isAutoTranslateSite ? 'bg-sys-blue' : 'bg-switch-off'
                  }`}
                >
                  <span
                    className={`inline-block h-[14px] w-[14px] transform rounded-full bg-white shadow-xs transition ${
                      isAutoTranslateSite ? 'translate-x-[16px]' : 'translate-x-[2px]'
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate text-[12px] font-medium text-label-secondary">
                {tf(lang, 'hoverTranslateToggle', { key: getShortcutLabel('hover') })}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableHoverTranslate}
                onClick={() => void handleToggleHoverTranslate()}
                className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition ${
                  settings.enableHoverTranslate ? 'bg-sys-green' : 'bg-switch-off'
                }`}
              >
                <span
                  className={`inline-block h-[14px] w-[14px] transform rounded-full bg-white shadow-xs transition ${
                    settings.enableHoverTranslate ? 'translate-x-[16px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate text-[12px] font-medium text-label-secondary">
                {t(lang, '입력창 번역 (스페이스×3)', 'Input Translate (Space×3)')}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableInputTranslate}
                onClick={() => void handleToggleInputTranslate()}
                className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition ${
                  settings.enableInputTranslate ? 'bg-sys-green' : 'bg-switch-off'
                }`}
              >
                <span
                  className={`inline-block h-[14px] w-[14px] transform rounded-full bg-white shadow-xs transition ${
                    settings.enableInputTranslate ? 'translate-x-[16px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate text-[12px] font-medium text-label-secondary">
                {t(lang, '드래그 번역 버튼', 'Selection Button')}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.enableGlobalSelectionPopup}
                onClick={() => void handleToggleGlobalSelection()}
                className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition ${
                  settings.enableGlobalSelectionPopup ? 'bg-sys-green' : 'bg-switch-off'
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
              provider={settings.provider}
              subscriptionPlan={settings.subscriptionPlan}
              lang={lang}
              compact
            />
          </div>

          {/* Quiet Model & Fast/Quality Quick Tier Footer */}
          {settings.provider && (
            <div className="flex items-center justify-between gap-2 px-1 text-[10.5px] text-label-tertiary">
              <span className="truncate font-mono" title={activeModelName}>
                {activeModelName}
              </span>
              {settings.provider === 'custom' ? (
                <span className="shrink-0 rounded-full bg-well px-2 py-0.5 text-[10px] font-medium text-label-secondary">
                  {isLocalEndpointUrl(settings.customEndpoint.baseUrl)
                    ? t(lang, '로컬 · $0', 'Local · $0')
                    : t(lang, '커스텀 API', 'Custom API')}
                </span>
              ) : (
                <div className="mac-segmented inline-grid shrink-0 grid-cols-2 text-[10.5px]">
                  {(['fast', 'quality'] as QualityTier[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => void handleSwitchTier(tier)}
                      className={`rounded-[6px] px-2 py-0.5 font-medium transition ${
                        settings.qualityTier === tier &&
                        !settings.customModelOverrides[settings.provider!]
                          ? 'mac-segmented-active'
                          : 'text-label-secondary hover:text-label'
                      }`}
                    >
                      {tier === 'fast' ? t(lang, '빠름', 'Fast') : t(lang, '고품질', 'Quality')}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
