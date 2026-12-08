import type {
  ExtensionSettings,
  ProviderId,
  SubscriptionPlanId,
  TargetLanguage,
  UiLanguage,
} from '../types';

export interface SubscriptionPlanGuide {
  id: SubscriptionPlanId;
  provider: ProviderId;
  titleKo: string;
  titleEn: string;
  badgeKo: string;
  badgeEn: string;
  creditSummaryKo: string;
  creditSummaryEn: string;
  defaultSafeBudgetUsd: number;
  claimUrl?: string;
  claimLabelKo?: string;
  claimLabelEn?: string;
  apiKeyUrl: string;
  apiKeyLabelKo: string;
  apiKeyLabelEn: string;
  reassuranceKo: string;
  reassuranceEn: string;
  stepsKo: string[];
  stepsEn: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanGuide[] = [
  {
    id: 'google-ai-pro',
    provider: 'gemini',
    titleKo: 'Google AI Pro',
    titleEn: 'Google AI Pro',
    badgeKo: '월 $10 크레딧',
    badgeEn: '$10/mo Credit',
    creditSummaryKo: '구독 계정으로 매달 $10 API 크레딧 제공 (12개월 유효)',
    creditSummaryEn: '$10 monthly developer credit included (valid 12 months)',
    defaultSafeBudgetUsd: 8,
    claimUrl: 'https://aistudio.google.com/',
    claimLabelKo: '1. AI Studio에서 월 크레딧 수령하기',
    claimLabelEn: '1. Claim monthly credits in AI Studio',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiKeyLabelKo: '2. Gemini API 키 만들기',
    apiKeyLabelEn: '2. Create Gemini API key',
    reassuranceKo: '기본 모델(Flash-Lite) 기준 월 $10 크레딧으로 긴 외신 기사 약 1,400편을 번역할 수 있습니다.',
    reassuranceEn: 'Your $10 credit translates roughly 1,400 full articles with Flash-Lite.',
    stepsKo: [
      'Google AI Pro를 구독 중인 Gmail 계정으로 Google AI Studio에 로그인합니다.',
      '좌측 메뉴의 크레딧 수령(Claim monthly credits) 카드를 눌러 월 $10 혜택을 활성화합니다.',
      'API 키 페이지에서 "API 키 만들기"를 눌러 AIza...로 시작하는 키를 복사해 아래에 붙여넣으세요.',
    ],
    stepsEn: [
      'Sign in to Google AI Studio with the Gmail account subscribed to Google AI Pro.',
      'Click the "Claim monthly credits" card in the sidebar to activate your $10/mo grant.',
      'Open the API keys page, create a key starting with AIza..., and paste it below.',
    ],
  },
  {
    id: 'google-ai-ultra',
    provider: 'gemini',
    titleKo: 'Google AI Ultra',
    titleEn: 'Google AI Ultra',
    badgeKo: '월 $40~$100 크레딧',
    badgeEn: '$40–$100/mo Credit',
    creditSummaryKo: 'Ultra 5x는 월 $40, Ultra 20x는 월 $100 API 크레딧 제공',
    creditSummaryEn: '$40/mo (5x) or $100/mo (20x) developer credits included',
    defaultSafeBudgetUsd: 30,
    claimUrl: 'https://aistudio.google.com/',
    claimLabelKo: '1. AI Studio에서 월 크레딧 수령하기',
    claimLabelEn: '1. Claim monthly credits in AI Studio',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiKeyLabelKo: '2. Gemini API 키 만들기',
    apiKeyLabelEn: '2. Create Gemini API key',
    reassuranceKo: '고품질 모드(Gemini 3.8 Flash)로 매일 수십 페이지를 번역해도 월 크레딧이 넉넉하게 남습니다.',
    reassuranceEn: 'Plenty of monthly credit even when browsing daily in High Quality mode.',
    stepsKo: [
      'Google AI Ultra 구독 계정으로 Google AI Studio에 로그인합니다.',
      'Developer Program 월 크레딧을 활성화하고 프로젝트에 연결합니다.',
      'API 키 페이지에서 AIza... 키를 생성해 아래에 붙여넣으세요.',
    ],
    stepsEn: [
      'Sign in to Google AI Studio with your Google AI Ultra account.',
      'Claim your monthly Developer Program credits and link your project.',
      'Generate an AIza... API key and paste it below.',
    ],
  },
  {
    id: 'chatgpt-pro',
    provider: 'openai',
    titleKo: 'ChatGPT Pro / Business',
    titleEn: 'ChatGPT Pro / Business',
    badgeKo: '월 $100+ 크레딧',
    badgeEn: '$100+/mo Credit',
    creditSummaryKo: 'Pro 등급에 따라 월 $100~$500 API 크레딧 제공 (매달 초기화)',
    creditSummaryEn: '$100–$500 monthly OpenAI API credits (resets monthly)',
    defaultSafeBudgetUsd: 50,
    claimUrl: 'https://chatgpt.com/settings/billing',
    claimLabelKo: '1. ChatGPT 결제 설정에서 API 크레딧 연결',
    claimLabelEn: '1. Claim API credits in ChatGPT Billing',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    apiKeyLabelKo: '2. OpenAI API 키 만들기',
    apiKeyLabelEn: '2. Create OpenAI API key',
    reassuranceKo: '매달 이월되지 않고 소멸되는 크레딧을 알차게 쓸 수 있으며, 기본 모델 기준 기사 1편 약 2원 수준입니다.',
    reassuranceEn: 'Put expiring monthly credits to work — ~0.15 cents per full article on GPT-6 Luna.',
    stepsKo: [
      'ChatGPT 설정 → 결제(Billing) 메뉴에서 월 API 크레딧 혜택을 OpenAI API 조직과 연결합니다.',
      'OpenAI Platform의 API Keys 페이지에서 새 비밀 키(sk-...)를 발급합니다.',
      '복사한 키를 아래에 붙여넣으면 번역 모델과 월간 안전 예산이 자동으로 세팅됩니다.',
    ],
    stepsEn: [
      'Open ChatGPT Settings → Billing and link your monthly API credits to your OpenAI API org.',
      'Go to OpenAI Platform API Keys and create a new secret key (sk-...).',
      'Paste the key below for automatic model and budget setup.',
    ],
  },
  {
    id: 'claude-max',
    provider: 'anthropic',
    titleKo: 'Claude Max / Team',
    titleEn: 'Claude Max / Team',
    badgeKo: '월 $100~$200 크레딧',
    badgeEn: '$100–$200/mo Credit',
    creditSummaryKo: 'Max $100 / Ultra $200 월 API 크레딧 제공 (매달 초기화)',
    creditSummaryEn: '$100 (Max) or $200 (Ultra) monthly API credits (resets monthly)',
    defaultSafeBudgetUsd: 50,
    claimUrl: 'https://claude.ai/settings/billing',
    claimLabelKo: '1. Claude 설정에서 Console 크레딧 연결',
    claimLabelEn: '1. Link Claude Console in Billing settings',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    apiKeyLabelKo: '2. Anthropic API 키 만들기',
    apiKeyLabelEn: '2. Create Anthropic API key',
    reassuranceKo: 'Console에 별도 결제 카드를 등록하지 않으면 무료 크레딧 소진 시 자동 중단되어 추가 과금 걱정이 없습니다.',
    reassuranceEn: 'Without a backup card on Console, requests stop automatically when free credits run out.',
    stepsKo: [
      'claude.ai 설정 → Billing에서 Claude Console 조직을 연결해 월 API 크레딧을 활성화합니다.',
      'Anthropic Console의 API Keys 페이지에서 새 키(sk-ant-...)를 생성합니다.',
      '복사한 키를 아래에 붙여넣으면 즉시 연결 테스트 후 번역을 시작할 수 있습니다.',
    ],
    stepsEn: [
      'In claude.ai Settings → Billing, link your Claude Console org to activate monthly API credits.',
      'Open Anthropic Console API Keys and generate a key (sk-ant-...).',
      'Paste the key below to verify and start translating immediately.',
    ],
  },
  {
    id: 'gemini-free',
    provider: 'gemini',
    titleKo: '무료 / Plus · Pro ($20) 구독자',
    titleEn: 'Free / Plus · Pro ($20) Users',
    badgeKo: '카드 등록 없이 $0',
    badgeEn: 'Free Tier · No Card',
    creditSummaryKo: 'ChatGPT Plus·Claude Pro는 월 API 크레딧이 없으므로 Gemini 무료 키 추천',
    creditSummaryEn: 'No monthly API credits on $20 Plus/Pro plans — start free with Gemini AI Studio',
    defaultSafeBudgetUsd: 0,
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiKeyLabelKo: 'Google AI Studio 무료 키 만들기',
    apiKeyLabelEn: 'Get free Gemini API key in AI Studio',
    reassuranceKo: '결제 수단 등록 없이 완전 무료로 시작할 수 있습니다. (단, 무료 티어는 분당 요청 제한이 있으며 입력 데이터가 Google 제품 개선에 활용될 수 있습니다.)',
    reassuranceEn: 'Zero cost and no credit card needed. (Note: Free tier has RPM limits and prompts may be used to improve Google products.)',
    stepsKo: [
      'Google 계정으로 Google AI Studio API 키 페이지에 접속합니다.',
      '결제 카드 등록 없이 "API 키 만들기" 버튼을 눌러 AIza... 키를 복사합니다.',
      '아래에 붙여넣으면 속도 제한(429) 자동 조절 모드와 함께 바로 번역을 시작합니다.',
    ],
    stepsEn: [
      'Visit Google AI Studio API Keys with your Google account.',
      'Click "Create API key" without adding a billing card and copy the AIza... key.',
      'Paste it below — adaptive rate-limit backoff is enabled automatically.',
    ],
  },
];

export const SETTINGS_STORAGE_KEY = 'ownread_settings_v1';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  provider: null,
  apiKeys: {},
  subscriptionPlan: null,
  qualityTier: 'fast',
  customModelOverrides: {},
  customEndpoint: {
    baseUrl: 'http://localhost:11434/v1',
    model: '',
    apiKey: '',
    label: 'Ollama / Custom',
  },
  enableProviderFallback: true,
  targetLang: 'ko',
  displayMode: 'bilingual',
  stylePreset: 'natural',
  customStyleInstruction: '',
  glossary: [],
  monthlyBudgetUsd: 8,
  budgetHardStop: true,
  budgetResetDay: 1,
  readerFocusMode: true,
  ttsEngine: 'auto',
  enableGlobalSelectionPopup: false,
  enableHoverTranslate: false,
  enableInputTranslate: false,
  inputTranslateTargetLang: 'en',
  autoTranslateDomains: [],
  onboardingCompleted: false,
  uiLang: 'ko',
};

export function detectDefaultUiLang(rawLocale?: string): UiLanguage {
  try {
    const raw = (
      rawLocale ||
      (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage?.()) ||
      (typeof navigator !== 'undefined' ? navigator.language : 'en')
    )
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');

    if (raw.startsWith('ko')) return 'ko';
    if (raw.startsWith('ja')) return 'ja';
    if (
      raw.startsWith('zh-tw') ||
      raw.startsWith('zh-hk') ||
      raw.startsWith('zh-mo') ||
      raw.includes('hant')
    ) {
      return 'zh-TW';
    }
    if (raw.startsWith('zh')) return 'zh-CN';
    if (raw.startsWith('es')) return 'es';
    return 'en';
  } catch {
    return 'en';
  }
}

/**
 * Maps browser UI locale to the closest supported TargetLanguage (16 languages) so global
 * users immediately get their native language as default.
 */
export function detectDefaultTargetLang(rawLocale?: string): TargetLanguage {
  try {
    const raw = (
      rawLocale ||
      (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage?.()) ||
      (typeof navigator !== 'undefined' ? navigator.language : 'en')
    )
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');

    if (raw.startsWith('ko')) return 'ko';
    if (raw.startsWith('ja')) return 'ja';
    if (
      raw.startsWith('zh-tw') ||
      raw.startsWith('zh-hk') ||
      raw.startsWith('zh-mo') ||
      raw.includes('hant')
    ) {
      return 'zh-TW';
    }
    if (raw.startsWith('zh')) return 'zh-CN';
    if (raw.startsWith('es')) return 'es';
    if (raw.startsWith('fr')) return 'fr';
    if (raw.startsWith('de')) return 'de';
    if (raw.startsWith('pt')) return 'pt';
    if (raw.startsWith('it')) return 'it';
    if (raw.startsWith('ru')) return 'ru';
    if (raw.startsWith('vi')) return 'vi';
    if (raw.startsWith('th')) return 'th';
    if (raw.startsWith('id')) return 'id';
    if (raw.startsWith('ar')) return 'ar';
    if (raw.startsWith('hi')) return 'hi';
    return 'en';
  } catch {
    return 'en';
  }
}

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
  const raw = stored[SETTINGS_STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    uiLang: detectDefaultUiLang(),
    targetLang: detectDefaultTargetLang(),
    ...raw,
    apiKeys: {
      ...DEFAULT_SETTINGS.apiKeys,
      ...(raw?.apiKeys ?? {}),
    },
    customModelOverrides: {
      ...DEFAULT_SETTINGS.customModelOverrides,
      ...(raw?.customModelOverrides ?? {}),
    },
    customEndpoint: {
      ...DEFAULT_SETTINGS.customEndpoint,
      ...(raw?.customEndpoint ?? {}),
    },
    glossary: Array.isArray(raw?.glossary) ? raw.glossary : [],
    autoTranslateDomains: Array.isArray(raw?.autoTranslateDomains)
      ? raw.autoTranslateDomains
      : [],
  };
}

let settingsWriteQueue: Promise<unknown> = Promise.resolve();

export async function saveSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const run = async (): Promise<ExtensionSettings> => {
    const current = await getSettings();
    const mergedKeys: Partial<Record<ProviderId, string>> = {
      ...current.apiKeys,
      ...(patch.apiKeys ?? {}),
    };
    for (const [k, v] of Object.entries(mergedKeys)) {
      if (typeof v !== 'string' || !v.trim()) {
        delete mergedKeys[k as ProviderId];
      }
    }

    const next: ExtensionSettings = {
      ...current,
      ...patch,
      apiKeys: mergedKeys,
      customModelOverrides: {
        ...current.customModelOverrides,
        ...(patch.customModelOverrides ?? {}),
      },
      customEndpoint: {
        ...current.customEndpoint,
        ...(patch.customEndpoint ?? {}),
      },
    };
    await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
    return next;
  };

  const nextOp = settingsWriteQueue.then(run, run);
  settingsWriteQueue = nextOp.catch(() => undefined);
  return nextOp;
}

export function isProviderConfigured(
  settings: ExtensionSettings,
  provider: ProviderId | null,
): boolean {
  if (!provider) return false;
  if (provider === 'custom') {
    return Boolean(
      settings.customEndpoint?.baseUrl?.trim() && settings.customEndpoint?.model?.trim(),
    );
  }
  return Boolean(settings.apiKeys[provider]?.trim());
}

export function getProviderApiKey(
  settings: ExtensionSettings,
  provider: ProviderId,
): string | null {
  if (provider === 'custom') {
    if (!isProviderConfigured(settings, 'custom')) return null;
    // Empty string is valid for local unauthenticated servers (Ollama / LM Studio)
    return settings.customEndpoint.apiKey?.trim() ?? '';
  }
  const key = settings.apiKeys[provider]?.trim();
  return key || null;
}

export function getActiveApiKey(settings: ExtensionSettings): string | null {
  if (!settings.provider) return null;
  return getProviderApiKey(settings, settings.provider);
}

export function getPlanGuide(planId: SubscriptionPlanId | null): SubscriptionPlanGuide | undefined {
  if (!planId) return undefined;
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId);
}
