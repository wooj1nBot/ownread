import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
} from 'lucide-react';
import {
  DEFAULT_MODELS,
  estimateArticleCostUsd,
  PROVIDER_META,
  validateApiKeyInput,
} from '@/core/providers';
import {
  detectDefaultTargetLang,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanGuide,
} from '@/core/storage/settings';
import type {
  ExtensionSettings,
  PingResult,
  ProviderId,
  QualityTier,
  SubscriptionPlanId,
  UiLanguage,
} from '@/core/types';
import { BrandMark, ProviderLogo } from '@/ui/components/BrandMark';
import { MacSelect } from '@/ui/components/MacSelect';
import {
  formatErrorCodeMessage,
  formatUsd,
  getShortcutLabel,
  t,
  tf,
  UI_LANGUAGE_OPTIONS,
} from '@/ui/i18n/messages';

type PreviewMode = 'bilingual' | 'replace' | 'original';

const PREVIEW_SAMPLES: Record<
  UiLanguage,
  {
    sourceTitle: string;
    translatedTitle: string;
    sourceP1: string;
    translatedP1: string;
    sourceP2: string;
    translatedP2: string;
    liveTargetLang: 'ko' | 'en' | 'ja' | 'zh-CN' | 'zh-TW' | 'es';
  }
> = {
  ko: {
    sourceTitle: 'Why local-first tools feel faster',
    translatedTitle: '로컬 우선 도구가 훨씬 빠르게 느껴지는 이유',
    sourceP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    translatedP1:
      '요청이 브라우저에서 공식 API로 직접 전달되면 중간 대기열이 사라지고, 캐시된 페이지는 0ms 만에 다시 열립니다.',
    sourceP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    translatedP2:
      '이중 언어 읽기와 원문 교체 모드를 오가도 링크와 코드, 문서 레이아웃이 그대로 유지됩니다.',
    liveTargetLang: 'ko',
  },
  en: {
    sourceTitle: 'ローカルファーストのツールが速く感じられる理由',
    translatedTitle: 'Why local-first tools feel faster',
    sourceP1:
      'ブラウザから公式APIへ直接リクエストを送ることで仲介サーバーの待機列がなくなり、キャッシュ済みのページは0msで再び開きます。',
    translatedP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    sourceP2:
      'バイリンガル表示と原文置換を切り替えても、リンクやインラインコード、記事レイアウトはそのまま保たれます。',
    translatedP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    liveTargetLang: 'en',
  },
  ja: {
    sourceTitle: 'Why local-first tools feel faster',
    translatedTitle: 'ローカルファーストなツールが速く感じられる理由',
    sourceP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    translatedP1:
      'リクエストがブラウザから公式APIへ直接届くため仲介の待ち行列がなくなり、キャッシュ済みのページは0msで再び開きます。',
    sourceP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    translatedP2:
      'バイリンガル表示と原文置換を切り替えても、リンクやインラインコード、記事レイアウトはそのまま保たれます。',
    liveTargetLang: 'ja',
  },
  'zh-CN': {
    sourceTitle: 'Why local-first tools feel faster',
    translatedTitle: '为什么本地优先工具用起来更快',
    sourceP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    translatedP1:
      '当请求从浏览器直连官方 API 时，不再有中转队列，缓存过的页面可以在 0ms 内瞬间打开。',
    sourceP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    translatedP2:
      '无论在双语对照还是替换原文模式之间切换，链接、行内代码与页面排版都会完好保留。',
    liveTargetLang: 'zh-CN',
  },
  'zh-TW': {
    sourceTitle: 'Why local-first tools feel faster',
    translatedTitle: '為什麼本機優先工具用起來更流暢',
    sourceP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    translatedP1:
      '當請求由瀏覽器直連官方 API 時，不再需要中繼排隊，快取過的頁面能在 0ms 內瞬間開啟。',
    sourceP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    translatedP2:
      '無論在雙語對照或取代原文之間切換，連結、行內程式碼與文章排版都能完整保留。',
    liveTargetLang: 'zh-TW',
  },
  es: {
    sourceTitle: 'Why local-first tools feel faster',
    translatedTitle: 'Por qué las herramientas locales se sienten más rápidas',
    sourceP1:
      'When requests go directly from your browser to the official API, there is no middleman queue and your cached pages reopen in zero milliseconds.',
    translatedP1:
      'Cuando las solicitudes van directo del navegador a la API oficial, no hay colas intermedias y las páginas en caché se abren en 0 ms.',
    sourceP2:
      'Links, inline code, and document layout stay completely intact as you switch between bilingual reading and clean replacement.',
    translatedP2:
      'Los enlaces, el código en línea y el diseño permanecen intactos al alternar entre lectura bilingüe y reemplazo.',
    liveTargetLang: 'es',
  },
};

const PROVIDER_CARDS: Array<{
  provider: ProviderId;
  defaultPlan: SubscriptionPlanId;
  name: string;
  metaKo: string;
  metaEn: string;
}> = [
  {
    provider: 'gemini',
    defaultPlan: 'google-ai-pro',
    name: 'Google Gemini',
    metaKo: 'AI Pro 월 $10 · Ultra · 무료 키',
    metaEn: 'AI Pro $10/mo · Ultra · Free tier',
  },
  {
    provider: 'openai',
    defaultPlan: 'chatgpt-pro',
    name: 'OpenAI',
    metaKo: 'ChatGPT Pro · Business 월 $100+',
    metaEn: 'ChatGPT Pro & Business $100+/mo',
  },
  {
    provider: 'anthropic',
    defaultPlan: 'claude-max',
    name: 'Anthropic Claude',
    metaKo: 'Claude Max · Team 월 $100+',
    metaEn: 'Claude Max & Team $100+/mo',
  },
];

const GEMINI_PLANS: Array<{ id: SubscriptionPlanId; ko: string; en: string }> = [
  { id: 'google-ai-pro', ko: 'AI Pro · $10', en: 'AI Pro · $10' },
  { id: 'google-ai-ultra', ko: 'AI Ultra', en: 'AI Ultra' },
  { id: 'gemini-free', ko: '무료 · $0', en: 'Free · $0' },
];

export const OnboardingApp: React.FC = () => {
  const [lang, setLang] = useState<UiLanguage>('ko');
  const [view, setView] = useState<'pick' | 'connect'>('pick');
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>('google-ai-pro');
  const [apiKey, setApiKey] = useState('');
  const [qualityTier, setQualityTier] = useState<QualityTier>('fast');
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<number>(8);

  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const [previewMode, setPreviewMode] = useState<PreviewMode>('bilingual');
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveTranslation, setLiveTranslation] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const selectedPlan: SubscriptionPlanGuide = useMemo(
    () => SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlanId) ?? SUBSCRIPTION_PLANS[0]!,
    [selectedPlanId],
  );

  useEffect(() => {
    void chrome.runtime
      ?.sendMessage?.({ type: 'GET_STATE' })
      ?.then((res) => {
        if (!res?.ok) return;
        const s = res.settings as ExtensionSettings;
        setLang(s.uiLang);
        if (s.subscriptionPlan) {
          setSelectedPlanId(s.subscriptionPlan);
          setMonthlyBudgetUsd(s.monthlyBudgetUsd);
        }
        if (s.provider && s.apiKeys[s.provider]) {
          setApiKey(s.apiKeys[s.provider] ?? '');
        }
        setQualityTier(s.qualityTier);
      })
      .catch(() => undefined);
  }, []);

  const keyCheck = useMemo(() => validateApiKeyInput(apiKey, null), [apiKey]);
  const effectiveProvider: ProviderId = keyCheck.provider ?? selectedPlan.provider;
  const effectivePlan: SubscriptionPlanGuide = useMemo(() => {
    if (effectiveProvider === selectedPlan.provider) return selectedPlan;
    const matched = SUBSCRIPTION_PLANS.find(
      (p) => p.provider === effectiveProvider && p.id !== 'gemini-free',
    );
    return matched ?? selectedPlan;
  }, [effectiveProvider, selectedPlan]);
  const articleCost = estimateArticleCostUsd(effectiveProvider, qualityTier);

  const openPlan = (planId: SubscriptionPlanId) => {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId) ?? SUBSCRIPTION_PLANS[0]!;
    setSelectedPlanId(plan.id);
    setMonthlyBudgetUsd(plan.defaultSafeBudgetUsd);
    setPingResult(null);
    setSavedSuccess(false);
    setLiveTranslation(null);
    setLiveError(null);
    setView('connect');
  };

  const handleSwitchGeminiSubplan = (planId: SubscriptionPlanId) => {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
    if (!plan) return;
    setSelectedPlanId(plan.id);
    setMonthlyBudgetUsd(plan.defaultSafeBudgetUsd);
  };

  const handleTestAndSave = async () => {
    const cleaned = apiKey.trim();
    const provider = keyCheck.provider ?? selectedPlan.provider;

    setTesting(true);
    setPingResult(null);
    setSavedSuccess(false);

    try {
      const model = DEFAULT_MODELS[provider][qualityTier];
      const pingRes = await chrome.runtime.sendMessage({
        type: 'PING_PROVIDER',
        provider,
        apiKey: cleaned,
        model,
      });

      const result = pingRes?.result as PingResult | undefined;
      if (!result) {
        setPingResult({
          ok: false,
          provider,
          model,
          latencyMs: 0,
          errorCode: 'UNKNOWN',
          errorMessage:
            pingRes?.error ?? t(lang, 'API 키 연결 테스트에 실패했습니다.', 'Failed to test API key.'),
        });
        return;
      }

      setPingResult(result);

      if (result.ok) {
        // Never save gemini-free / $0 budget if the pasted key belongs to a different paid provider
        const syncedBudget =
          effectivePlan.id !== selectedPlan.id && monthlyBudgetUsd === 0
            ? effectivePlan.defaultSafeBudgetUsd
            : monthlyBudgetUsd;
        await chrome.runtime.sendMessage({
          type: 'SAVE_SETTINGS',
          patch: {
            provider,
            apiKeys: { [provider]: cleaned },
            subscriptionPlan: effectivePlan.id,
            qualityTier,
            monthlyBudgetUsd: syncedBudget,
            budgetHardStop: true,
            onboardingCompleted: true,
            uiLang: lang,
          },
        });
        if (effectivePlan.id !== selectedPlan.id) {
          setSelectedPlanId(effectivePlan.id);
          setMonthlyBudgetUsd(syncedBudget);
        }
        setSavedSuccess(true);
      }
    } finally {
      setTesting(false);
    }
  };

  const previewSample = PREVIEW_SAMPLES[lang] ?? PREVIEW_SAMPLES.en;

  const handleRunLivePreview = async () => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const targetLang = previewSample.liveTargetLang || detectDefaultTargetLang();
      const res = await chrome.runtime.sendMessage({
        type: 'TRANSLATE_SINGLE',
        text: previewSample.sourceP1,
        targetLang,
        stylePreset: 'natural',
      });
      if (res?.ok) {
        setLiveTranslation(res.translatedText);
        if (previewMode === 'original') setPreviewMode('bilingual');
      } else {
        setLiveError(res?.error ?? t(lang, '번역 테스트에 실패했습니다.', 'Translation failed.'));
      }
    } catch (err) {
      setLiveError((err as Error).message);
    } finally {
      setLiveLoading(false);
    }
  };

  const displayP1Translation = liveTranslation ?? previewSample.translatedP1;

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 text-label">
      {/* macOS Native Setup Window */}
      <div className="mac-window grid w-full max-w-[880px] overflow-hidden rounded-[20px] md:min-h-[540px] md:grid-cols-[410px_1fr]">
        {/* Left Setup Pane */}
        <section className="flex flex-col justify-between bg-surface p-7 md:border-r md:border-line">
          <div>
            {/* Compact Top Utility Row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrandMark size={24} />
                <span className="text-[14px] font-semibold tracking-[-0.02em] text-label">
                  OwnRead
                </span>
              </div>

              <MacSelect<UiLanguage>
                value={lang}
                options={UI_LANGUAGE_OPTIONS}
                onChange={(val) => {
                  setLang(val);
                  setLiveTranslation(null);
                }}
                className="w-[106px]"
                align="right"
              />
            </div>

            {/* VIEW 1: Pick Provider */}
            {view === 'pick' && (
              <div className="mt-8">
                <h1 className="text-[22px] font-semibold leading-[1.28] tracking-[-0.028em] text-label">
                  {t(lang, '연결할 AI를 선택하세요', 'Choose your AI provider')}
                </h1>
                <p className="mt-1.5 text-[13px] leading-relaxed text-label-secondary">
                  {t(
                    lang,
                    '구독에 포함된 월 API 크레딧으로 추가 결제 없이 번역합니다.',
                    'Use the monthly API credits included in your existing plan.',
                  )}
                </p>

                {/* macOS Grouped Inset Selector */}
                <div className="mt-6 overflow-hidden rounded-[12px] bg-grouped p-1">
                  <div className="divide-y divide-line overflow-hidden rounded-[9px] bg-surface ring-1 ring-line">
                    {PROVIDER_CARDS.map((card) => (
                      <button
                        key={card.provider}
                        type="button"
                        onClick={() => openPlan(card.defaultPlan)}
                        className="group flex w-full items-center justify-between gap-3 px-3.5 py-3.5 text-left transition hover:bg-well"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-grouped">
                            <ProviderLogo provider={card.provider} size={19} />
                          </div>
                          <div>
                            <div className="text-[13.5px] font-semibold tracking-[-0.01em] text-label">
                              {card.name}
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-label-secondary">
                              {t(lang, card.metaKo, card.metaEn)}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 text-label-tertiary transition group-hover:translate-x-0.5 group-hover:text-label" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quiet Free Tier Shortcut */}
                <div className="mt-4 flex items-center justify-between px-1 text-[12px]">
                  <span className="text-label-tertiary">
                    {t(lang, '구독 크레딧이 없으신가요?', 'No paid API credits?')}
                  </span>
                  <button
                    type="button"
                    onClick={() => openPlan('gemini-free')}
                    className="font-medium text-sys-blue hover:underline"
                  >
                    {t(lang, 'Gemini 무료 키로 시작', 'Start free with Gemini')}
                  </button>
                </div>
              </div>
            )}

            {/* VIEW 2: Connect Key */}
            {view === 'connect' && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => setView('pick')}
                  className="-ml-1.5 inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[12.5px] font-medium text-sys-blue transition hover:bg-sys-blue-soft"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t(lang, '제공사 다시 선택', 'Providers')}
                </button>

                <div className="mt-3 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-grouped">
                    <ProviderLogo provider={effectiveProvider} size={17} />
                  </div>
                  <div>
                    <h1 className="text-[17px] font-semibold tracking-[-0.02em] text-label">
                      {PROVIDER_META[effectiveProvider].name}
                    </h1>
                    <p className="text-[11.5px] text-label-secondary">
                      {tf(lang, 'articleCostEstimate', {
                        model: DEFAULT_MODELS[effectiveProvider][qualityTier],
                        cost: effectivePlan.id === 'gemini-free' ? '$0' : formatUsd(articleCost),
                      })}
                    </p>
                  </div>
                </div>

                {/* Gemini Plan Segmented Picker */}
                {selectedPlan.provider === 'gemini' && (
                  <div className="mac-segmented mt-4 grid grid-cols-3">
                    {GEMINI_PLANS.map((gp) => (
                      <button
                        key={gp.id}
                        type="button"
                        onClick={() => handleSwitchGeminiSubplan(gp.id)}
                        className={`rounded-[7px] py-1.5 text-[11.5px] font-medium transition ${
                          selectedPlanId === gp.id
                            ? 'mac-segmented-active'
                            : 'text-label-secondary hover:text-label'
                        }`}
                      >
                        {t(lang, gp.ko, gp.en)}
                      </button>
                    ))}
                  </div>
                )}

                {/* macOS Inset Grouped Links */}
                <div className="mt-4 divide-y divide-line overflow-hidden rounded-[11px] bg-grouped">
                  {selectedPlan.claimUrl && (
                    <a
                      href={selectedPlan.claimUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] transition hover:bg-well"
                    >
                      <span className="font-medium text-label">
                        {t(lang, '1. 월 크레딧 수령', '1. Claim monthly credits')}
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-medium text-sys-blue">
                        {t(lang, '열기', 'Open')}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </a>
                  )}
                  <a
                    href={selectedPlan.apiKeyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] transition hover:bg-well"
                  >
                    <span className="font-medium text-label">
                      {selectedPlan.claimUrl
                        ? t(lang, '2. API 키 생성', '2. Create API key')
                        : t(lang, '1. 무료 API 키 생성', '1. Create free API key')}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-medium text-sys-blue">
                      {t(lang, '열기', 'Open')}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </a>
                </div>

                {/* API Key Input */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                    <label className="font-medium text-label-secondary">
                      {t(lang, 'API 키 붙여넣기', 'Paste API Key')}
                    </label>
                    {keyCheck.provider && (
                      <span className="inline-flex items-center gap-1 font-medium text-sys-green">
                        <Check className="h-3 w-3 stroke-[2.5]" />
                        {PROVIDER_META[keyCheck.provider].shortName}
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      setPingResult(null);
                      setSavedSuccess(false);
                    }}
                    placeholder={PROVIDER_META[effectiveProvider].keyPlaceholder}
                    className="mac-input w-full rounded-[9px] px-3 py-2 font-mono text-[12.5px] text-label placeholder:text-label-tertiary/70"
                  />
                </div>

                {/* Compact Inline Options Row (Quality + Monthly Cap) */}
                <div className="mt-3.5 flex items-center justify-between gap-3">
                  <div className="mac-segmented inline-grid grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setQualityTier('fast')}
                      className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
                        qualityTier === 'fast'
                          ? 'mac-segmented-active'
                          : 'text-label-secondary hover:text-label'
                      }`}
                    >
                      {t(lang, '빠름', 'Fast')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQualityTier('quality')}
                      className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
                        qualityTier === 'quality'
                          ? 'mac-segmented-active'
                          : 'text-label-secondary hover:text-label'
                      }`}
                    >
                      {t(lang, '고품질', 'Quality')}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11.5px] text-label-secondary">
                    <span>{t(lang, '월 상한', 'Cap')}</span>
                    <div className="mac-input flex items-center rounded-[7px] px-2 py-1">
                      <span className="font-mono text-label-tertiary">$</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={monthlyBudgetUsd}
                        onChange={(e) =>
                          setMonthlyBudgetUsd(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="tabular-nums w-10 bg-transparent pl-0.5 font-mono text-[12px] font-medium text-label outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Primary Connect Action */}
                <button
                  type="button"
                  disabled={!apiKey.trim() || testing}
                  onClick={() => void handleTestAndSave()}
                  className="mac-btn-blue mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] py-2.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {testing
                    ? t(lang, '연결 확인 중...', 'Connecting...')
                    : savedSuccess
                      ? t(lang, '연결 완료 — 다시 확인', 'Connected — Re-verify')
                      : t(lang, '연결 확인 후 저장', 'Connect & Save')}
                </button>

                {/* Status Feedback */}
                {pingResult && !pingResult.ok && (
                  <p className="mt-3 rounded-[9px] bg-sys-red-soft px-3 py-2 text-[11.5px] leading-relaxed text-sys-red">
                    {formatErrorCodeMessage(lang, pingResult.errorCode, pingResult.errorMessage)}
                  </p>
                )}

                {savedSuccess && pingResult?.ok && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-[9px] bg-sys-green-soft px-3 py-2 text-[12px] text-sys-green">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                      <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                      <span className="truncate">
                        {tf(lang, 'readyWithShortcut', {
                          shortcut: getShortcutLabel('toggle'),
                        })}
                      </span>
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums font-mono text-[11px] opacity-80">
                        {pingResult.latencyMs}ms
                      </span>
                      <button
                        type="button"
                        onClick={() => window.close()}
                        className="rounded-[6px] bg-sys-green/15 px-2 py-0.5 text-[11px] font-semibold text-sys-green transition hover:bg-sys-green/25"
                      >
                        {t(lang, '이 탭 닫기', 'Close tab')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Minimal Footer */}
          <div className="mt-6 flex items-center gap-1.5 pt-4 text-[11px] text-label-tertiary">
            <Lock className="h-3 w-3 shrink-0" />
            <span>
              {t(
                lang,
                '키는 내 기기에만 저장 · 공식 API 직접 통신',
                'Stored on-device · Direct official API calls',
              )}
            </span>
          </div>
        </section>

        {/* Right Interactive Mini-Safari Preview Stage */}
        <aside className="flex flex-col justify-center bg-stage p-6 md:p-8">
          <div className="mac-card overflow-hidden rounded-[13px]">
            {/* Minimal Safari-like Chrome */}
            <div className="flex items-center justify-between gap-2 border-b border-line bg-chrome px-3.5 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-track" />
                <span className="h-2.5 w-2.5 rounded-full bg-track" />
                <span className="h-2.5 w-2.5 rounded-full bg-track" />
              </div>

              <div className="mac-segmented inline-grid grid-cols-3 text-[11px]">
                {(
                  [
                    { id: 'bilingual' as const, ko: '이중 언어', en: 'Bilingual' },
                    { id: 'replace' as const, ko: '원문 교체', en: 'Replace' },
                    { id: 'original' as const, ko: '원문', en: 'Original' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMode(m.id)}
                    className={`rounded-[7px] px-2.5 py-0.5 font-medium transition ${
                      previewMode === m.id
                        ? 'mac-segmented-active'
                        : 'text-label-secondary hover:text-label'
                    }`}
                  >
                    {t(lang, m.ko, m.en)}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Article Preview */}
            <article className="space-y-4 px-5 py-5">
              <div>
                {previewMode !== 'replace' && (
                  <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-label">
                    {previewSample.sourceTitle}
                  </h2>
                )}
                {previewMode !== 'original' && (
                  <div
                    className={
                      previewMode === 'bilingual'
                        ? 'break-keep mt-1.5 border-l-2 border-sys-blue/75 pl-3 text-[14.5px] font-semibold leading-snug text-label/90'
                        : 'break-keep text-[16px] font-semibold leading-snug tracking-[-0.02em] text-label'
                    }
                  >
                    {previewSample.translatedTitle}
                  </div>
                )}
              </div>

              <div className="text-[12.5px] leading-[1.65]">
                {previewMode !== 'replace' && (
                  <p className="text-label-secondary">{previewSample.sourceP1}</p>
                )}
                {previewMode !== 'original' && (
                  <p
                    className={
                      previewMode === 'bilingual'
                        ? 'break-keep mt-2 border-l-2 border-sys-blue/65 pl-3 text-[12.5px] text-label'
                        : 'break-keep text-[13px] text-label'
                    }
                  >
                    {displayP1Translation}
                  </p>
                )}
              </div>

              <div className="text-[12.5px] leading-[1.65]">
                {previewMode !== 'replace' && (
                  <p className="text-label-secondary">{previewSample.sourceP2}</p>
                )}
                {previewMode !== 'original' && (
                  <p
                    className={
                      previewMode === 'bilingual'
                        ? 'break-keep mt-2 border-l-2 border-sys-blue/65 pl-3 text-[12.5px] text-label'
                        : 'break-keep text-[13px] text-label'
                    }
                  >
                    {previewSample.translatedP2}
                  </p>
                )}
              </div>
            </article>

            {/* Preview Footer: unlocks real live API test once connected */}
            <div className="flex items-center justify-between border-t border-line bg-chrome px-4 py-2.5 text-[11px]">
              <span className="text-label-tertiary">
                {liveTranslation
                  ? t(lang, '실제 연결된 API 응답입니다', 'Translated live via your API')
                  : t(lang, '모드를 눌러 전환을 미리 체험해 보세요', 'Click tabs above to preview modes')}
              </span>

              {savedSuccess && (
                <button
                  type="button"
                  disabled={liveLoading}
                  onClick={() => void handleRunLivePreview()}
                  className="inline-flex items-center gap-1 font-semibold text-sys-blue hover:underline disabled:opacity-50"
                >
                  {liveLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                  {t(lang, '내 키로 번역 테스트', 'Test with my key')}
                </button>
              )}
            </div>
            {liveError && (
              <div className="border-t border-sys-red/15 bg-sys-red-soft px-4 py-2 text-[11px] text-sys-red">
                {liveError}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
