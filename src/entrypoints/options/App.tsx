import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Loader2, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  CUSTOM_ENDPOINT_PRESETS,
  DEFAULT_MODELS,
  getModelsForProvider,
  maskApiKey,
  PROVIDER_META,
} from '@/core/providers';
import { isProviderConfigured } from '@/core/storage/settings';
import {
  getStylePresetDesc,
  getStylePresetName,
  getTargetLanguageLabel,
  normalizeHost,
  STYLE_PRESETS,
  TARGET_LANGUAGES,
} from '@/core/translator/presets';
import type {
  BudgetCheckResult,
  CacheStats,
  DisplayMode,
  ExtensionSettings,
  GlossaryEntry,
  PingResult,
  ProviderId,
  QualityTier,
  StylePresetId,
  TargetLanguage,
  TtsEnginePreference,
  UiLanguage,
  UsageLedger,
} from '@/core/types';
import { BrandMark, ProviderLogo } from '@/ui/components/BrandMark';
import { BudgetBar } from '@/ui/components/BudgetBar';
import { MacSelect } from '@/ui/components/MacSelect';
import {
  formatBytes,
  formatErrorCodeMessage,
  formatUsd,
  getShortcutLabel,
  t,
  tf,
  UI_LANGUAGE_OPTIONS,
} from '@/ui/i18n/messages';

const CLOUD_PROVIDERS: Array<'gemini' | 'openai' | 'anthropic'> = ['gemini', 'openai', 'anthropic'];
const ALL_PROVIDERS: ProviderId[] = ['gemini', 'openai', 'anthropic', 'custom'];

type SectionTab = 'providers' | 'translation' | 'budget' | 'permissions';

export const OptionsApp: React.FC = () => {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [ledger, setLedger] = useState<UsageLedger | null>(null);
  const [budget, setBudget] = useState<BudgetCheckResult | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStats>({ entryCount: 0, approxBytes: 0 });
  const [activeTab, setActiveTab] = useState<SectionTab>('providers');

  const [keyDrafts, setKeyDrafts] = useState<Record<'gemini' | 'openai' | 'anthropic', string>>({
    gemini: '',
    openai: '',
    anthropic: '',
  });
  const [customBaseUrl, setCustomBaseUrl] = useState('http://localhost:11434/v1');
  const [customModel, setCustomModel] = useState('');
  const [customApiKeyDraft, setCustomApiKeyDraft] = useState('');
  const [clearCustomKey, setClearCustomKey] = useState(false);
  const [customLabel, setCustomLabel] = useState('Ollama / Custom');
  const [customModelPlaceholder, setCustomModelPlaceholder] = useState('qwen2.5:14b');

  const [budgetDraft, setBudgetDraft] = useState('10');
  const [resetDayDraft, setResetDayDraft] = useState('1');

  const [glossarySource, setGlossarySource] = useState('');
  const [glossaryTarget, setGlossaryTarget] = useState('');
  const [glossaryDomain, setGlossaryDomain] = useState('');

  const [pinging, setPinging] = useState<ProviderId | null>(null);
  const [pingStatus, setPingStatus] = useState<Partial<Record<ProviderId, PingResult>>>({});
  const [newDomain, setNewDomain] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const loadAll = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (!res?.ok) return;
    const s = res.settings as ExtensionSettings;
    setSettings(s);
    setLedger(res.ledger);
    setBudget(res.budget);
    setCacheStats(res.cacheStats);
    setCustomBaseUrl(s.customEndpoint?.baseUrl || 'http://localhost:11434/v1');
    setCustomModel(s.customEndpoint?.model || '');
    setCustomApiKeyDraft('');
    setClearCustomKey(false);
    setCustomLabel(s.customEndpoint?.label || 'Ollama / Custom');
    setBudgetDraft(String(s.monthlyBudgetUsd));
    setResetDayDraft(String(s.budgetResetDay));
  };

  useEffect(() => {
    void loadAll();
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const flashNotice = (msg: string) => {
    setSaveNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setSaveNotice(null);
    }, 2200);
  };

  const patchSettings = async (patch: Partial<ExtensionSettings>, notice?: string) => {
    const res = await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', patch });
    if (res?.ok) {
      setSettings(res.settings);
      setBudget(res.budget);
      if (notice) flashNotice(notice);
    }
  };

  if (!settings || !ledger || !budget) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-5 w-5 animate-spin text-label-tertiary" />
      </div>
    );
  }

  const lang = settings.uiLang;

  const handleSaveProviderKey = async (provider: 'gemini' | 'openai' | 'anthropic') => {
    const raw = keyDrafts[provider].trim();
    if (!raw) return;

    setPinging(provider);
    try {
      const model =
        settings.customModelOverrides[provider] || DEFAULT_MODELS[provider][settings.qualityTier];
      const pingRes = await chrome.runtime.sendMessage({
        type: 'PING_PROVIDER',
        provider,
        apiKey: raw,
        model,
      });
      const result = pingRes?.result as PingResult | undefined;
      if (result) {
        setPingStatus((prev) => ({ ...prev, [provider]: result }));
        if (result.ok) {
          await patchSettings(
            {
              provider,
              apiKeys: { [provider]: raw },
              onboardingCompleted: true,
            },
            tf(lang, 'providerSaved', { name: PROVIDER_META[provider].shortName }),
          );
          setKeyDrafts((prev) => ({ ...prev, [provider]: '' }));
        }
      }
    } finally {
      setPinging(null);
    }
  };

  const handleSaveCustomEndpoint = async () => {
    const baseUrl = customBaseUrl.trim();
    const model = customModel.trim();
    const savedCustomKey = settings.customEndpoint?.apiKey?.trim() ?? '';
    const apiKey = customApiKeyDraft.trim() || (clearCustomKey ? '' : savedCustomKey);
    const label = customLabel.trim() || 'Custom';
    if (!baseUrl || !model) return;

    let originPattern: string;
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
      originPattern = `${parsed.origin}/*`;
    } catch {
      setPingStatus((prev) => ({
        ...prev,
        custom: {
          ok: false,
          provider: 'custom',
          model,
          latencyMs: 0,
          errorCode: 'NETWORK',
          errorMessage: t(
            lang,
            '올바른 http:// 또는 https:// Base URL을 입력해 주세요.',
            'Please enter a valid http:// or https:// Base URL.',
          ),
        },
      }));
      return;
    }

    const granted = await chrome.permissions.request({
      origins: [originPattern],
    });
    if (!granted) return;

    setPinging('custom');
    try {
      const pingRes = await chrome.runtime.sendMessage({
        type: 'PING_PROVIDER',
        provider: 'custom',
        apiKey,
        model,
        baseUrl,
      });
      const result = pingRes?.result as PingResult | undefined;
      if (result) {
        setPingStatus((prev) => ({ ...prev, custom: result }));
        if (result.ok) {
          await patchSettings(
            {
              provider: 'custom',
              customEndpoint: { baseUrl, model, apiKey, label },
              onboardingCompleted: true,
            },
            tf(lang, 'providerSaved', { name: label }),
          );
          setCustomApiKeyDraft('');
          setClearCustomKey(false);
        }
      }
    } finally {
      setPinging(null);
    }
  };

  const handleRemoveCustomEndpoint = async () => {
    const nextProvider =
      settings.provider === 'custom'
        ? (CLOUD_PROVIDERS.find((p) => Boolean(settings.apiKeys[p]?.trim())) ?? null)
        : settings.provider;
    await patchSettings(
      {
        provider: nextProvider,
        customEndpoint: {
          baseUrl: 'http://localhost:11434/v1',
          model: '',
          apiKey: '',
          label: 'Ollama / Custom',
        },
      },
      t(lang, '커스텀 엔드포인트를 삭제했습니다.', 'Custom endpoint removed.'),
    );
    setCustomBaseUrl('http://localhost:11434/v1');
    setCustomModel('');
    setCustomApiKeyDraft('');
    setClearCustomKey(false);
    setCustomLabel('Ollama / Custom');
    setPingStatus((prev) => {
      const next = { ...prev };
      delete next.custom;
      return next;
    });
  };

  const handleDeleteProviderKey = async (provider: 'gemini' | 'openai' | 'anthropic') => {
    const remainingKeys = { ...settings.apiKeys };
    delete remainingKeys[provider];
    const nextSettings: ExtensionSettings = {
      ...settings,
      apiKeys: remainingKeys,
    };
    const nextProvider =
      settings.provider === provider
        ? (ALL_PROVIDERS.find((p) => isProviderConfigured(nextSettings, p)) ?? null)
        : settings.provider;

    await patchSettings(
      {
        provider: nextProvider,
        apiKeys: { [provider]: '' },
      },
      t(lang, 'API 키를 삭제했습니다.', 'API key removed.'),
    );
  };

  const handleAddGlossaryEntry = async () => {
    const src = glossarySource.trim();
    const tgt = glossaryTarget.trim();
    const dom = normalizeHost(glossaryDomain);
    if (!src || !tgt) return;

    const entry: GlossaryEntry = {
      id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: src,
      target: tgt,
      ...(dom ? { domain: dom } : {}),
    };
    await patchSettings(
      { glossary: [...settings.glossary, entry] },
      t(lang, '용어집에 추가됨', 'Glossary term added'),
    );
    setGlossarySource('');
    setGlossaryTarget('');
    setGlossaryDomain('');
  };

  const handleRemoveGlossaryEntry = async (id: string) => {
    await patchSettings(
      { glossary: settings.glossary.filter((g) => g.id !== id) },
      t(lang, '저장됨', 'Saved'),
    );
  };

  const handleClearCache = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    if (res?.ok) {
      setCacheStats(res.cacheStats);
      flashNotice(t(lang, '캐시를 비웠습니다.', 'Cache cleared.'));
    }
  };

  const handleResetUsage = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'RESET_USAGE_LEDGER' });
    if (res?.ok) {
      setLedger(res.ledger);
      setBudget(res.budget);
      flashNotice(t(lang, '사용량을 초기화했습니다.', 'Usage reset.'));
    }
  };

  const handleToggleGlobalPopup = async () => {
    if (!settings.enableGlobalSelectionPopup) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await patchSettings(
        { enableGlobalSelectionPopup: true },
        t(lang, '상시 드래그 버튼 활성화', 'Selection button enabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    } else {
      await patchSettings(
        { enableGlobalSelectionPopup: false },
        t(lang, '상시 드래그 버튼 비활성화', 'Selection button disabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleToggleHoverTranslate = async () => {
    if (!settings.enableHoverTranslate) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await patchSettings(
        { enableHoverTranslate: true },
        t(lang, '호버 문단 번역 활성화', 'Hover translate enabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    } else {
      await patchSettings(
        { enableHoverTranslate: false },
        t(lang, '호버 문단 번역 비활성화', 'Hover translate disabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleToggleInputTranslate = async () => {
    if (!settings.enableInputTranslate) {
      const granted = await chrome.permissions.request({
        origins: ['https://*/*', 'http://*/*'],
      });
      if (!granted) return;
      await patchSettings(
        { enableInputTranslate: true },
        t(lang, '입력창 번역 활성화', 'Input translate enabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    } else {
      await patchSettings(
        { enableInputTranslate: false },
        t(lang, '입력창 번역 비활성화', 'Input translate disabled'),
      );
      await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    }
  };

  const handleAddDomain = async () => {
    setDomainError(null);
    const raw = newDomain.trim().toLowerCase();
    const prefersHttp = raw.startsWith('http://');
    const cleaned = normalizeHost(raw);
    if (!cleaned || !/^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.test(cleaned)) {
      setDomainError(
        t(
          lang,
          '올바른 도메인 이름을 입력해 주세요 (예: news.ycombinator.com).',
          'Please enter a valid domain name (e.g. news.ycombinator.com).',
        ),
      );
      return;
    }
    if (settings.autoTranslateDomains.some((d) => normalizeHost(d) === cleaned)) {
      setNewDomain('');
      return;
    }

    let granted = false;
    try {
      granted = await chrome.permissions.request({
        origins: [prefersHttp ? `http://${cleaned}/*` : `https://${cleaned}/*`],
      });
    } catch {
      setDomainError(
        t(
          lang,
          '올바른 도메인 이름을 입력해 주세요 (예: news.ycombinator.com).',
          'Please enter a valid domain name (e.g. news.ycombinator.com).',
        ),
      );
      return;
    }
    if (!granted) return;

    await patchSettings(
      { autoTranslateDomains: [...settings.autoTranslateDomains, cleaned] },
      tf(lang, 'addedDomain', { domain: cleaned }),
    );
    await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
    setNewDomain('');
  };

  const handleRemoveDomain = async (domain: string) => {
    const next = settings.autoTranslateDomains.filter((d) => d !== domain);
    await patchSettings({ autoTranslateDomains: next });
    await chrome.runtime.sendMessage({ type: 'SYNC_OPTIONAL_SCRIPTS' });
  };

  const navItems: Array<{ id: SectionTab; ko: string; en: string }> = [
    { id: 'providers', ko: 'AI 연결', en: 'Providers' },
    { id: 'translation', ko: '번역 스타일', en: 'Translation' },
    { id: 'budget', ko: '예산 및 캐시', en: 'Budget & Cache' },
    { id: 'permissions', ko: '권한 및 자동 번역', en: 'Permissions' },
  ];

  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-label">
      {/* macOS System Settings Window — avoid overflow-hidden so MacSelect popovers are never clipped */}
      <div className="mac-window mx-auto grid min-h-[600px] max-w-[880px] rounded-[18px] md:grid-cols-[216px_1fr]">
        {/* Left Translucent-Style Sidebar */}
        <aside className="flex flex-col justify-between rounded-t-[18px] border-b border-line bg-sidebar p-3.5 md:rounded-l-[18px] md:rounded-tr-none md:border-r md:border-b-0">
          <div>
            <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
              <BrandMark size={26} />
              <div>
                <div className="text-[14px] font-semibold tracking-[-0.02em] text-label">
                  OwnRead
                </div>
                <div className="text-[11px] text-label-tertiary">
                  {t(lang, '환경설정', 'Preferences')}
                </div>
              </div>
            </div>

            <nav className="space-y-0.5">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-sys-blue text-white'
                        : 'text-label hover:bg-well'
                    }`}
                  >
                    {t(lang, item.ko, item.en)}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 space-y-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_ONBOARDING' })}
              className="flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium text-label-secondary transition hover:bg-well hover:text-label"
            >
              <span>{t(lang, '초기 연결 가이드', 'Setup Assistant')}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>

        {/* Right Detail Pane */}
        <main className="rounded-b-[18px] bg-surface p-6 md:rounded-r-[18px] md:rounded-bl-none md:p-7">
          <div className="mb-5 flex items-center justify-between">
            <h1 className="text-[18px] font-semibold tracking-[-0.025em] text-label">
              {t(
                lang,
                navItems.find((n) => n.id === activeTab)?.ko ?? '',
                navItems.find((n) => n.id === activeTab)?.en ?? '',
              )}
            </h1>
            {saveNotice && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sys-green-soft px-2.5 py-0.5 text-[11.5px] font-medium text-sys-green">
                <Check className="h-3 w-3 stroke-[2.5]" />
                {saveNotice}
              </span>
            )}
          </div>

          {activeTab === 'providers' && (
            <div className="space-y-5">
              {/* Grouped Provider Rows */}
              <div className="divide-y divide-line rounded-[12px] bg-grouped">
                {CLOUD_PROVIDERS.map((provider) => {
                  const savedKey = settings.apiKeys[provider];
                  const isActive = settings.provider === provider;
                  const status = pingStatus[provider];
                  const models = getModelsForProvider(provider);
                  const modelOptions = [
                    {
                      value: '',
                      label: tf(lang, 'autoModel', {
                        model: DEFAULT_MODELS[provider][settings.qualityTier],
                      }),
                    },
                    ...models.map((m) => ({
                      value: m.id,
                      label: m.label,
                      sublabel: `$${m.inputPerMillionUsd} / $${m.outputPerMillionUsd} per 1M`,
                    })),
                  ];

                  return (
                    <div key={provider} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-surface ring-1 ring-line">
                            <ProviderLogo provider={provider} size={16} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-label">
                                {PROVIDER_META[provider].name}
                              </span>
                              {isActive && (
                                <span className="rounded-full bg-sys-blue-soft px-2 py-0.5 text-[10.5px] font-semibold text-sys-blue">
                                  {t(lang, '사용 중', 'Active')}
                                </span>
                              )}
                            </div>
                            {savedKey && (
                              <div className="font-mono text-[11px] text-label-tertiary">
                                {maskApiKey(savedKey)}
                              </div>
                            )}
                          </div>
                        </div>

                        {savedKey && (
                          <div className="flex items-center gap-1.5">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() =>
                                  void patchSettings(
                                    { provider },
                                    tf(lang, 'switchedProvider', {
                                      name: PROVIDER_META[provider].shortName,
                                    }),
                                  )
                                }
                                className="mac-btn-secondary rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium"
                              >
                                {t(lang, '선택', 'Use')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteProviderKey(provider)}
                              className="rounded-[7px] p-1.5 text-label-tertiary transition hover:bg-sys-red-soft hover:text-sys-red"
                              title={t(lang, '삭제', 'Remove')}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex gap-2">
                        <input
                          type="password"
                          value={keyDrafts[provider]}
                          onChange={(e) =>
                            setKeyDrafts((prev) => ({ ...prev, [provider]: e.target.value }))
                          }
                          placeholder={
                            savedKey
                              ? t(lang, '새 API 키로 교체...', 'Replace API key...')
                              : PROVIDER_META[provider].keyPlaceholder
                          }
                          className="mac-input flex-1 rounded-[8px] px-3 py-1.5 font-mono text-[12px] text-label placeholder:text-label-tertiary/70"
                        />
                        <button
                          type="button"
                          disabled={!keyDrafts[provider].trim() || pinging === provider}
                          onClick={() => void handleSaveProviderKey(provider)}
                          className="mac-btn-primary inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-40"
                        >
                          {pinging === provider && <Loader2 className="h-3 w-3 animate-spin" />}
                          {t(lang, '저장', 'Save')}
                        </button>
                      </div>

                      {status && (
                        <p
                          className={`mt-1.5 text-[11.5px] ${
                            status.ok ? 'text-sys-green' : 'text-sys-red'
                          }`}
                        >
                          {status.ok
                            ? tf(lang, 'verifiedLatency', { ms: status.latencyMs })
                            : formatErrorCodeMessage(lang, status.errorCode, status.errorMessage)}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11.5px] text-label-secondary">
                          {t(lang, '사용 모델', 'Model')}
                        </span>
                        <MacSelect
                          value={settings.customModelOverrides[provider] ?? ''}
                          options={modelOptions}
                          onChange={(val) =>
                            void patchSettings(
                              { customModelOverrides: { [provider]: val } },
                              t(lang, '모델 저장됨', 'Model saved'),
                            )
                          }
                          className="w-[220px]"
                          align="right"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* OpenAI-Compatible & Local LLM (Ollama / LM Studio / OpenRouter / Groq / DeepSeek) */}
              <div className="rounded-[12px] bg-grouped p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-surface ring-1 ring-line">
                      <ProviderLogo provider="custom" size={16} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-label">
                          {t(lang, 'OpenAI 호환 · 로컬 LLM', 'OpenAI-Compatible / Local LLM')}
                        </span>
                        {settings.provider === 'custom' && (
                          <span className="rounded-full bg-sys-blue-soft px-2 py-0.5 text-[10.5px] font-semibold text-sys-blue">
                            {t(lang, '사용 중', 'Active')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-label-tertiary">
                        {settings.customEndpoint.apiKey?.trim()
                          ? maskApiKey(settings.customEndpoint.apiKey)
                          : t(
                              lang,
                              'Ollama · LM Studio(키 불필요) · OpenRouter · Groq · DeepSeek 지원',
                              'Supports Ollama, LM Studio (no key needed), OpenRouter, Groq & DeepSeek',
                            )}
                      </div>
                    </div>
                  </div>

                  {isProviderConfigured(settings, 'custom') && (
                    <div className="flex items-center gap-1.5">
                      {settings.provider !== 'custom' && (
                        <button
                          type="button"
                          onClick={() =>
                            void patchSettings(
                              { provider: 'custom' },
                              tf(lang, 'switchedProvider', {
                                name: settings.customEndpoint.label || 'Custom',
                              }),
                            )
                          }
                          className="mac-btn-secondary rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium"
                        >
                          {t(lang, '선택', 'Use')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveCustomEndpoint()}
                        className="rounded-[7px] p-1.5 text-label-tertiary transition hover:bg-sys-red-soft hover:text-sys-red"
                        title={t(lang, '삭제', 'Remove')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Endpoint Presets */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CUSTOM_ENDPOINT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCustomBaseUrl(preset.baseUrl);
                        setCustomLabel(preset.label);
                        setCustomModelPlaceholder(preset.modelPlaceholder);
                        if (!preset.needsKey) {
                          setCustomApiKeyDraft('');
                          setClearCustomKey(true);
                        } else {
                          setClearCustomKey(false);
                        }
                      }}
                      className="mac-btn-secondary rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder={t(lang, '표시 이름 (예: Ollama)', 'Display name (e.g. Ollama)')}
                    className="mac-input rounded-[8px] px-3 py-1.5 text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                  <input
                    type="text"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                    placeholder="http://localhost:11434/v1"
                    className="mac-input rounded-[8px] px-3 py-1.5 font-mono text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                  <input
                    type="text"
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    placeholder={customModelPlaceholder}
                    className="mac-input rounded-[8px] px-3 py-1.5 font-mono text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                </div>

                <div className="mt-2 flex gap-2">
                  <input
                    type="password"
                    value={customApiKeyDraft}
                    onChange={(e) => {
                      setCustomApiKeyDraft(e.target.value);
                      setClearCustomKey(false);
                    }}
                    placeholder={
                      settings.customEndpoint.apiKey?.trim() && !clearCustomKey
                        ? t(
                            lang,
                            '저장된 API 키 교체 (비워두면 유지)...',
                            'Replace saved API key (leave blank to keep)...',
                          )
                        : t(
                            lang,
                            'API 키 (선택 — 로컬 Ollama는 비워두세요)',
                            'API key (optional — leave blank for local Ollama)',
                          )
                    }
                    className="mac-input flex-1 rounded-[8px] px-3 py-1.5 font-mono text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                  <button
                    type="button"
                    disabled={!customBaseUrl.trim() || !customModel.trim() || pinging === 'custom'}
                    onClick={() => void handleSaveCustomEndpoint()}
                    className="mac-btn-primary inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-40"
                  >
                    {pinging === 'custom' && <Loader2 className="h-3 w-3 animate-spin" />}
                    {t(lang, '연결 및 저장', 'Test & Save')}
                  </button>
                </div>

                {pingStatus.custom && (
                  <p
                    className={`mt-1.5 text-[11.5px] ${
                      pingStatus.custom.ok ? 'text-sys-green' : 'text-sys-red'
                    }`}
                  >
                    {pingStatus.custom.ok
                      ? tf(lang, 'verifiedLatency', { ms: pingStatus.custom.latencyMs })
                      : formatErrorCodeMessage(
                          lang,
                          pingStatus.custom.errorCode,
                          pingStatus.custom.errorMessage,
                        )}
                  </p>
                )}
              </div>

              {/* Default Tier & Automatic Fallback */}
              <div className="divide-y divide-line rounded-[12px] bg-grouped">
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '기본 모델 등급', 'Default Model Tier')}
                    </div>
                    <div className="text-[11.5px] text-label-secondary">
                      {t(lang, '자동 선택 시 우선 사용할 모델 속도·품질 균형', 'Preferred speed vs quality balance')}
                    </div>
                  </div>
                  <div className="mac-segmented inline-grid grid-cols-2">
                    {(['fast', 'quality'] as QualityTier[]).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() =>
                          void patchSettings(
                            { qualityTier: tier },
                            t(lang, '등급 변경됨', 'Tier updated'),
                          )
                        }
                        className={`rounded-[7px] px-3 py-1 text-[12px] font-medium transition ${
                          settings.qualityTier === tier
                            ? 'mac-segmented-active'
                            : 'text-label-secondary hover:text-label'
                        }`}
                      >
                        {tier === 'fast' ? t(lang, '빠름', 'Fast') : t(lang, '고품질', 'Quality')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '프로바이더 자동 폴백', 'Automatic Provider Fallback')}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {t(
                        lang,
                        '속도 제한(429)·크레딧 소진·네트워크 오류 시 등록된 예비 제공사로 자동 전환합니다.',
                        'Automatically fails over to another configured provider on rate limits (429), quota exhaustion, or network errors.',
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableProviderFallback}
                    onClick={() =>
                      void patchSettings(
                        { enableProviderFallback: !settings.enableProviderFallback },
                        t(lang, '저장됨', 'Saved'),
                      )
                    }
                    className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                      settings.enableProviderFallback ? 'bg-sys-green' : 'bg-switch-off'
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                        settings.enableProviderFallback ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'translation' && (
            <div className="space-y-5">
              <div className="divide-y divide-line rounded-[12px] bg-grouped">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[13px] font-medium text-label">
                    {t(lang, '기본 번역 언어', 'Target Language')}
                  </span>
                  <MacSelect<TargetLanguage>
                    value={settings.targetLang}
                    options={TARGET_LANGUAGES.map((l) => ({
                      value: l.code,
                      label: getTargetLanguageLabel(l, lang),
                    }))}
                    onChange={(val) =>
                      void patchSettings({ targetLang: val }, t(lang, '저장됨', 'Saved'))
                    }
                    className="w-[180px]"
                    align="right"
                  />
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[13px] font-medium text-label">
                    {t(lang, '기본 표시 방식', 'Default Layout')}
                  </span>
                  <div className="mac-segmented inline-grid grid-cols-2">
                    {(
                      [
                        { id: 'bilingual' as DisplayMode, ko: '이중 언어', en: 'Bilingual' },
                        { id: 'replace' as DisplayMode, ko: '원문 교체', en: 'Replace' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          void patchSettings({ displayMode: m.id }, t(lang, '저장됨', 'Saved'))
                        }
                        className={`rounded-[7px] px-3 py-1 text-[12px] font-medium transition ${
                          settings.displayMode === m.id
                            ? 'mac-segmented-active'
                            : 'text-label-secondary hover:text-label'
                        }`}
                      >
                        {t(lang, m.ko, m.en)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '본문 우선 번역 (네비·푸터 제외)', 'Reader Focus (Skip Nav & Footer)')}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {t(
                        lang,
                        '메뉴·사이드바·푸터를 건너뛰어 API 토큰을 25~40% 절감합니다.',
                        'Skips navigation bars, sidebars, and footers to cut token spend by 25–40%.',
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.readerFocusMode}
                    onClick={() =>
                      void patchSettings(
                        { readerFocusMode: !settings.readerFocusMode },
                        t(lang, '저장됨', 'Saved'),
                      )
                    }
                    className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors ${
                      settings.readerFocusMode ? 'bg-sys-blue' : 'bg-switch-off'
                    }`}
                  >
                    <span
                      className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                        settings.readerFocusMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '발음 듣기 음성', 'Pronunciation Voice')}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {t(
                        lang,
                        'Gemini 키가 있으면 AI 음성(3.8 Flash-Lite TTS)을 우선 사용하고, 없을 때 브라우저 음성으로 자동 전환합니다.',
                        'Uses Gemini 3.8 Flash-Lite TTS when a Gemini key is connected, with automatic browser voice fallback.',
                      )}
                    </div>
                  </div>
                  <div className="mac-segmented inline-grid shrink-0 grid-cols-2">
                    {(
                      [
                        { id: 'auto' as TtsEnginePreference, ko: 'AI 우선', en: 'AI Auto' },
                        { id: 'browser' as TtsEnginePreference, ko: '브라우저 무료', en: 'Browser Free' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void patchSettings({ ttsEngine: opt.id }, t(lang, '저장됨', 'Saved'))
                        }
                        className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition ${
                          settings.ttsEngine === opt.id
                            ? 'mac-segmented-active'
                            : 'text-label-secondary hover:text-label'
                        }`}
                      >
                        {t(lang, opt.ko, opt.en)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[13px] font-medium text-label">
                    {t(lang, '인터페이스 언어', 'Interface Language')}
                  </span>
                  <MacSelect<UiLanguage>
                    value={settings.uiLang}
                    options={UI_LANGUAGE_OPTIONS}
                    onChange={(val) => void patchSettings({ uiLang: val })}
                    className="w-[140px]"
                    align="right"
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 text-[12px] font-semibold text-label-secondary">
                  {t(lang, '문체 프리셋', 'Style Preset')}
                </div>
                <div className="divide-y divide-line overflow-hidden rounded-[12px] bg-grouped">
                  {Object.values(STYLE_PRESETS).map((preset) => {
                    const active = settings.stylePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          void patchSettings(
                            { stylePreset: preset.id as StylePresetId },
                            t(lang, '프리셋 변경됨', 'Preset updated'),
                          )
                        }
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-well"
                      >
                        <div>
                          <div className="text-[13px] font-medium text-label">
                            {getStylePresetName(preset.id, lang)}
                          </div>
                          <div className="text-[11.5px] text-label-secondary">
                            {getStylePresetDesc(preset.id, lang)}
                          </div>
                        </div>
                        {active && <Check className="h-4 w-4 shrink-0 text-sys-blue stroke-[2.2]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-semibold text-label-secondary">
                  {t(lang, '추가 번역 지침 (선택)', 'Additional Instruction')}
                </label>
                <textarea
                  rows={3}
                  value={settings.customStyleInstruction}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, customStyleInstruction: e.target.value } : prev,
                    )
                  }
                  onBlur={() =>
                    void patchSettings(
                      { customStyleInstruction: settings.customStyleInstruction },
                      t(lang, '저장됨', 'Saved'),
                    )
                  }
                  placeholder={t(
                    lang,
                    '예: ~해요 체를 사용해 줘. 금융 전문 용어는 영문 병기.',
                    'e.g., Keep product names in English and use concise phrasing.',
                  )}
                  className="mac-input w-full rounded-[10px] p-3 text-[12.5px] leading-relaxed text-label placeholder:text-label-tertiary/70"
                />
              </div>

              {/* Custom Glossary (Global & Per-Domain) */}
              <div className="rounded-[12px] bg-grouped p-4">
                <div className="text-[13px] font-semibold text-label">
                  {t(lang, '사용자 정의 용어집', 'Custom Glossary')}
                </div>
                <p className="mt-0.5 text-[11.5px] text-label-secondary">
                  {t(
                    lang,
                    '특정 원문 용어를 원하는 번역어로 고정합니다. 도메인을 비워두면 모든 사이트에 적용됩니다.',
                    'Pin exact translations for recurring terms. Leave domain blank to apply globally.',
                  )}
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_130px_auto]">
                  <input
                    type="text"
                    value={glossarySource}
                    onChange={(e) => setGlossarySource(e.target.value)}
                    placeholder={t(lang, '원문 (예: hydration)', 'Source (e.g. hydration)')}
                    className="mac-input rounded-[8px] px-2.5 py-1.5 text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                  <input
                    type="text"
                    value={glossaryTarget}
                    onChange={(e) => setGlossaryTarget(e.target.value)}
                    placeholder={t(lang, '번역어 (예: 하이드레이션)', 'Target (e.g. Hydration)')}
                    className="mac-input rounded-[8px] px-2.5 py-1.5 text-[12px] text-label placeholder:text-label-tertiary/70"
                  />
                  <input
                    type="text"
                    value={glossaryDomain}
                    onChange={(e) => setGlossaryDomain(e.target.value)}
                    placeholder={t(lang, '도메인 (선택)', 'Domain (optional)')}
                    className="mac-input rounded-[8px] px-2.5 py-1.5 font-mono text-[11.5px] text-label placeholder:text-label-tertiary/70"
                  />
                  <button
                    type="button"
                    disabled={!glossarySource.trim() || !glossaryTarget.trim()}
                    onClick={() => void handleAddGlossaryEntry()}
                    className="mac-btn-primary inline-flex items-center justify-center gap-1 rounded-[8px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t(lang, '추가', 'Add')}
                  </button>
                </div>

                {settings.glossary.length > 0 && (
                  <div className="mt-3 divide-y divide-line overflow-hidden rounded-[9px] bg-surface ring-1 ring-line">
                    {settings.glossary.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-medium text-label">{entry.source}</span>
                          <span className="text-label-tertiary">→</span>
                          <span className="truncate text-label-secondary">{entry.target}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-full bg-well px-2 py-0.5 font-mono text-[10.5px] text-label-secondary">
                            {entry.domain || t(lang, '전역', 'Global')}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRemoveGlossaryEntry(entry.id)}
                            className="text-label-tertiary transition hover:text-sys-red"
                            title={t(lang, '삭제', 'Remove')}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'budget' && (
            <div className="space-y-5">
              <div className="rounded-[12px] bg-grouped p-4">
                <BudgetBar
                  budget={budget}
                  ledger={ledger}
                  provider={settings.provider}
                  subscriptionPlan={settings.subscriptionPlan}
                  lang={lang}
                />
              </div>

              <div className="divide-y divide-line rounded-[12px] bg-grouped">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[13px] font-medium text-label">
                    {t(lang, '월간 상한선 (USD)', 'Monthly Cap (USD)')}
                  </span>
                  <div className="mac-input flex items-center rounded-[8px] px-2.5 py-1">
                    <span className="font-mono text-[12px] text-label-tertiary">$</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={budgetDraft}
                      onChange={(e) => setBudgetDraft(e.target.value)}
                      onBlur={() => {
                        const parsed = Math.max(0, Math.min(1000, Number(budgetDraft) || 0));
                        setBudgetDraft(String(parsed));
                        if (parsed !== settings.monthlyBudgetUsd) {
                          void patchSettings(
                            { monthlyBudgetUsd: parsed },
                            t(lang, '저장됨', 'Saved'),
                          );
                        }
                      }}
                      className="tabular-nums w-16 bg-transparent pl-1 font-mono text-[13px] font-medium text-label outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[13px] font-medium text-label">
                    {t(lang, '월별 초기화 날짜 (1~28일)', 'Reset Day (1–28)')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={resetDayDraft}
                    onChange={(e) => setResetDayDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = Math.max(1, Math.min(28, Math.round(Number(resetDayDraft) || 1)));
                      setResetDayDraft(String(parsed));
                      if (parsed !== settings.budgetResetDay) {
                        void patchSettings(
                          { budgetResetDay: parsed },
                          t(lang, '저장됨', 'Saved'),
                        );
                      }
                    }}
                    className="mac-input tabular-nums w-20 rounded-[8px] px-2.5 py-1 font-mono text-[13px] font-medium text-label"
                  />
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '100% 도달 시 자동 차단', 'Hard Stop at 100%')}
                    </div>
                    <div className="text-[11.5px] text-label-secondary">
                      {t(lang, '예산을 초과하면 API 호출을 즉시 중지합니다', 'Stops API calls once limit is reached')}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.budgetHardStop}
                    onClick={() => void patchSettings({ budgetHardStop: !settings.budgetHardStop })}
                    className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                      settings.budgetHardStop ? 'bg-sys-green' : 'bg-switch-off'
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                        settings.budgetHardStop ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-[12px] bg-grouped">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-line text-[11px] font-medium text-label-tertiary">
                    <tr>
                      <th className="px-4 py-2.5">{t(lang, '제공사', 'Provider')}</th>
                      <th className="px-4 py-2.5">{t(lang, '요청', 'Requests')}</th>
                      <th className="px-4 py-2.5">{t(lang, '입력 / 출력', 'In / Out')}</th>
                      <th className="px-4 py-2.5 text-right">{t(lang, '비용', 'Cost')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {ALL_PROVIDERS.map((p) => {
                      const s = ledger.byProvider[p] ?? {
                        costUsd: 0,
                        inputTokens: 0,
                        outputTokens: 0,
                        cachedTokens: 0,
                        requests: 0,
                      };
                      const label =
                        p === 'custom'
                          ? settings.customEndpoint.label?.trim() || PROVIDER_META.custom.shortName
                          : PROVIDER_META[p].shortName;
                      return (
                        <tr key={p}>
                          <td className="px-4 py-2.5 font-medium text-label">{label}</td>
                          <td className="tabular-nums px-4 py-2.5 text-label-secondary">
                            {s.requests.toLocaleString()}
                          </td>
                          <td className="tabular-nums px-4 py-2.5 font-mono text-[11px] text-label-tertiary">
                            {s.inputTokens.toLocaleString()} / {s.outputTokens.toLocaleString()}
                          </td>
                          <td className="tabular-nums px-4 py-2.5 text-right font-mono font-semibold text-label">
                            {formatUsd(s.costUsd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between rounded-[12px] bg-grouped px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-label">
                    {t(lang, '로컬 번역 캐시 (30일)', 'Local Cache (30-day TTL)')}
                  </div>
                  <div className="tabular-nums text-[11.5px] text-label-secondary">
                    {tf(lang, 'cacheSummary', {
                      count: cacheStats.entryCount.toLocaleString(),
                      size: formatBytes(cacheStats.approxBytes),
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResetUsage()}
                    className="mac-btn-secondary inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-[11.5px] font-medium"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t(lang, '집계 초기화', 'Reset Usage')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearCache()}
                    className="mac-btn-secondary inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-[11.5px] font-medium text-sys-red"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t(lang, '캐시 비우기', 'Clear Cache')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'permissions' && (
            <div className="space-y-5">
              <div className="divide-y divide-line rounded-[12px] bg-grouped">
                <div className="flex items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '모든 사이트에서 상시 드래그 번역 버튼', 'Floating Selection Button Everywhere')}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {tf(lang, 'globalSelectionHint', {
                        shortcut: getShortcutLabel('toggle'),
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableGlobalSelectionPopup}
                    onClick={() => void handleToggleGlobalPopup()}
                    className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                      settings.enableGlobalSelectionPopup ? 'bg-sys-green' : 'bg-switch-off'
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                        settings.enableGlobalSelectionPopup ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {tf(lang, 'hoverTranslateTitle', {
                        key: getShortcutLabel('hover'),
                      })}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {tf(lang, 'hoverTranslateHint', {
                        key: getShortcutLabel('hover'),
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableHoverTranslate}
                    onClick={() => void handleToggleHoverTranslate()}
                    className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                      settings.enableHoverTranslate ? 'bg-sys-green' : 'bg-switch-off'
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                        settings.enableHoverTranslate ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-label">
                        {t(lang, '입력창 즉시 번역 (스페이스 3번)', 'Input Box Translation (Space ×3)')}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-label-secondary">
                        {t(
                          lang,
                          '댓글·이슈·메일 입력창에서 스페이스바를 3번 빠르게 누르면 아래 언어로 즉시 번역·치환합니다.',
                          'Tap Space 3 times inside comment boxes, GitHub issues, or email editors to translate your draft in place.',
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.enableInputTranslate}
                      onClick={() => void handleToggleInputTranslate()}
                      className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                        settings.enableInputTranslate ? 'bg-sys-green' : 'bg-switch-off'
                      }`}
                    >
                      <span
                        className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                          settings.enableInputTranslate ? 'translate-x-[18px]' : 'translate-x-[2px]'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[12px] text-label-secondary">
                      {t(lang, '입력창 번역 목표 언어', 'Input Target Language')}
                    </span>
                    <MacSelect<TargetLanguage>
                      value={settings.inputTranslateTargetLang}
                      options={TARGET_LANGUAGES.map((l) => ({
                        value: l.code,
                        label: getTargetLanguageLabel(l, lang),
                      }))}
                      onChange={(val) =>
                        void patchSettings(
                          { inputTranslateTargetLang: val },
                          t(lang, '저장됨', 'Saved'),
                        )
                      }
                      className="w-[180px]"
                      align="right"
                    />
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-[13px] font-medium text-label">
                    {t(lang, '도메인 자동 번역', 'Auto-Translate Domains')}
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-label-secondary">
                    {t(lang, '등록한 도메인의 접근 권한만 개별 요청합니다.', 'Requests permission strictly for the domains you add.')}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newDomain}
                      onChange={(e) => {
                        setNewDomain(e.target.value);
                        if (domainError) setDomainError(null);
                      }}
                      placeholder="news.ycombinator.com"
                      className="mac-input flex-1 rounded-[8px] px-3 py-1.5 text-[12px] text-label"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddDomain()}
                      className="mac-btn-primary inline-flex items-center gap-1 rounded-[8px] px-3 py-1.5 text-[12px] font-medium"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t(lang, '추가', 'Add')}
                    </button>
                  </div>
                  {domainError && (
                    <p className="mt-1.5 text-[11.5px] text-sys-red">{domainError}</p>
                  )}
                  {settings.autoTranslateDomains.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {settings.autoTranslateDomains.map((domain) => (
                        <span
                          key={domain}
                          className="mac-card inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium text-label"
                        >
                          {domain}
                          <button
                            type="button"
                            onClick={() => void handleRemoveDomain(domain)}
                            className="text-label-tertiary hover:text-sys-red"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2.5 px-1 text-[11.5px] leading-relaxed text-label-secondary">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-label-tertiary" />
                <span>
                  {t(
                    lang,
                    '중간 서버·분석 도구를 사용하지 않습니다. API 키는 chrome.storage.local에만 저장되며, 번역할 텍스트만 선택한 공식 API로 직접 전송됩니다.',
                    'Zero servers or analytics. API keys remain in chrome.storage.local and text goes directly to your chosen official API.',
                  )}
                </span>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
