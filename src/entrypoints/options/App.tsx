import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Loader2, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_MODELS,
  getModelsForProvider,
  maskApiKey,
  PROVIDER_META,
} from '@/core/providers';
import { SETTINGS_STORAGE_KEY } from '@/core/storage/settings';
import {
  getStylePresetDesc,
  getStylePresetName,
  getTargetLanguageLabel,
  STYLE_PRESETS,
  TARGET_LANGUAGES,
} from '@/core/translator/presets';
import type {
  BudgetCheckResult,
  CacheStats,
  DisplayMode,
  ExtensionSettings,
  PingResult,
  ProviderId,
  QualityTier,
  StylePresetId,
  TargetLanguage,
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
  t,
  tf,
  UI_LANGUAGE_OPTIONS,
} from '@/ui/i18n/messages';

const PROVIDERS: ProviderId[] = ['gemini', 'openai', 'anthropic'];

type SectionTab = 'providers' | 'translation' | 'budget' | 'permissions';

export const OptionsApp: React.FC = () => {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [ledger, setLedger] = useState<UsageLedger | null>(null);
  const [budget, setBudget] = useState<BudgetCheckResult | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStats>({ entryCount: 0, approxBytes: 0 });
  const [activeTab, setActiveTab] = useState<SectionTab>('providers');

  const [keyDrafts, setKeyDrafts] = useState<Record<ProviderId, string>>({
    gemini: '',
    openai: '',
    anthropic: '',
  });
  const [pinging, setPinging] = useState<ProviderId | null>(null);
  const [pingStatus, setPingStatus] = useState<Partial<Record<ProviderId, PingResult>>>({});
  const [newDomain, setNewDomain] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const loadAll = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (!res?.ok) return;
    setSettings(res.settings);
    setLedger(res.ledger);
    setBudget(res.budget);
    setCacheStats(res.cacheStats);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const flashNotice = (msg: string) => {
    setSaveNotice(msg);
    setTimeout(() => setSaveNotice(null), 2200);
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

  const handleSaveProviderKey = async (provider: ProviderId) => {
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

  const handleDeleteProviderKey = async (provider: ProviderId) => {
    const remainingKeys = { ...settings.apiKeys };
    delete remainingKeys[provider];
    const nextProvider =
      settings.provider === provider
        ? (PROVIDERS.find((p) => Boolean(remainingKeys[p])) ?? null)
        : settings.provider;

    await chrome.storage.local.set({
      [SETTINGS_STORAGE_KEY]: {
        ...settings,
        provider: nextProvider,
        apiKeys: remainingKeys,
      },
    });
    await loadAll();
    flashNotice(t(lang, 'API 키를 삭제했습니다.', 'API key removed.'));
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

  const handleAddDomain = async () => {
    const cleaned = newDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!cleaned || settings.autoTranslateDomains.includes(cleaned)) return;

    const granted = await chrome.permissions.request({
      origins: [`https://${cleaned}/*`],
    });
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
      {/* macOS System Settings Window */}
      <div className="mac-window mx-auto grid min-h-[600px] max-w-[880px] overflow-hidden rounded-[18px] md:grid-cols-[216px_1fr]">
        {/* Left Translucent-Style Sidebar */}
        <aside className="flex flex-col justify-between border-b border-black/[0.07] bg-[#F5F5F7]/90 p-3.5 md:border-r md:border-b-0">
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
                        : 'text-label hover:bg-black/[0.05]'
                    }`}
                  >
                    {t(lang, item.ko, item.en)}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 space-y-2 border-t border-black/[0.06] pt-3">
            <button
              type="button"
              onClick={() => void chrome.runtime.sendMessage({ type: 'OPEN_ONBOARDING' })}
              className="flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium text-label-secondary transition hover:bg-black/[0.05] hover:text-label"
            >
              <span>{t(lang, '초기 연결 가이드', 'Setup Assistant')}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>

        {/* Right Detail Pane */}
        <main className="bg-surface p-6 md:p-7">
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
              <div className="divide-y divide-black/[0.06] rounded-[12px] bg-[#F5F5F7]">
                {PROVIDERS.map((provider) => {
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
                          <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.08)]">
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

              {/* Default Tier Row */}
              <div className="flex items-center justify-between rounded-[12px] bg-[#F5F5F7] px-4 py-3">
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
            </div>
          )}

          {activeTab === 'translation' && (
            <div className="space-y-5">
              <div className="divide-y divide-black/[0.06] rounded-[12px] bg-[#F5F5F7]">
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
                      settings.readerFocusMode ? 'bg-sys-blue' : 'bg-black/[0.16]'
                    }`}
                  >
                    <span
                      className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                        settings.readerFocusMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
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
                <div className="divide-y divide-black/[0.06] overflow-hidden rounded-[12px] bg-[#F5F5F7]">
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
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-black/[0.03]"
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
            </div>
          )}

          {activeTab === 'budget' && (
            <div className="space-y-5">
              <div className="rounded-[12px] bg-[#F5F5F7] p-4">
                <BudgetBar
                  budget={budget}
                  ledger={ledger}
                  subscriptionPlan={settings.subscriptionPlan}
                  lang={lang}
                />
              </div>

              <div className="divide-y divide-black/[0.06] rounded-[12px] bg-[#F5F5F7]">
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
                      value={settings.monthlyBudgetUsd}
                      onChange={(e) =>
                        void patchSettings({
                          monthlyBudgetUsd: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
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
                    value={settings.budgetResetDay}
                    onChange={(e) =>
                      void patchSettings({
                        budgetResetDay: Math.max(1, Math.min(28, Number(e.target.value) || 1)),
                      })
                    }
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
                      settings.budgetHardStop ? 'bg-sys-green' : 'bg-black/[0.16]'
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

              <div className="overflow-hidden rounded-[12px] bg-[#F5F5F7]">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-black/[0.06] text-[11px] font-medium text-label-tertiary">
                    <tr>
                      <th className="px-4 py-2.5">{t(lang, '제공사', 'Provider')}</th>
                      <th className="px-4 py-2.5">{t(lang, '요청', 'Requests')}</th>
                      <th className="px-4 py-2.5">{t(lang, '입력 / 출력', 'In / Out')}</th>
                      <th className="px-4 py-2.5 text-right">{t(lang, '비용', 'Cost')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {PROVIDERS.map((p) => {
                      const s = ledger.byProvider[p];
                      return (
                        <tr key={p}>
                          <td className="px-4 py-2.5 font-medium text-label">
                            {PROVIDER_META[p].shortName}
                          </td>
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

              <div className="flex items-center justify-between rounded-[12px] bg-[#F5F5F7] px-4 py-3">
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
              <div className="divide-y divide-black/[0.06] rounded-[12px] bg-[#F5F5F7]">
                <div className="flex items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-[13px] font-medium text-label">
                      {t(lang, '모든 사이트에서 상시 드래그 번역 버튼', 'Floating Selection Button Everywhere')}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-label-secondary">
                      {t(lang, '꺼둬도 우클릭 번역과 ⌥T 페이지 번역은 작동합니다.', 'Right-click and Alt+T still work when disabled.')}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableGlobalSelectionPopup}
                    onClick={() => void handleToggleGlobalPopup()}
                    className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition ${
                      settings.enableGlobalSelectionPopup ? 'bg-sys-green' : 'bg-black/[0.16]'
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition ${
                        settings.enableGlobalSelectionPopup ? 'translate-x-[18px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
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
                      onChange={(e) => setNewDomain(e.target.value)}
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
