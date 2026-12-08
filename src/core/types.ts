export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface CustomEndpointConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
  label?: string;
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
  /** Empty or omitted applies globally; hostname (e.g. "react.dev") scopes to that domain */
  domain?: string;
}

export type QualityTier = 'fast' | 'quality';

export type DisplayMode = 'bilingual' | 'replace';

export type TtsEnginePreference = 'auto' | 'browser';

export type StylePresetId = 'natural' | 'tech' | 'news' | 'academic' | 'concise';

export type TargetLanguage =
  | 'ko'
  | 'en'
  | 'ja'
  | 'zh-CN'
  | 'zh-TW'
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'
  | 'it'
  | 'ru'
  | 'vi'
  | 'th'
  | 'id'
  | 'ar'
  | 'hi';

export type UiLanguage = 'ko' | 'en' | 'ja' | 'zh-CN' | 'zh-TW' | 'es';

export type SubscriptionPlanId =
  | 'google-ai-pro'
  | 'google-ai-ultra'
  | 'chatgpt-pro'
  | 'claude-max'
  | 'gemini-free'
  | 'custom-api';

export interface ExtensionSettings {
  provider: ProviderId | null;
  apiKeys: Partial<Record<ProviderId, string>>;
  subscriptionPlan: SubscriptionPlanId | null;
  qualityTier: QualityTier;
  customModelOverrides: Partial<Record<ProviderId, string>>;
  customEndpoint: CustomEndpointConfig;
  enableProviderFallback: boolean;
  targetLang: TargetLanguage;
  displayMode: DisplayMode;
  stylePreset: StylePresetId;
  customStyleInstruction: string;
  glossary: GlossaryEntry[];
  monthlyBudgetUsd: number;
  budgetHardStop: boolean;
  budgetResetDay: number;
  readerFocusMode: boolean;
  ttsEngine: TtsEnginePreference;
  enableGlobalSelectionPopup: boolean;
  enableHoverTranslate: boolean;
  enableInputTranslate: boolean;
  inputTranslateTargetLang: TargetLanguage;
  autoTranslateDomains: string[];
  onboardingCompleted: boolean;
  uiLang: UiLanguage;
}

export interface ProviderUsageStats {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  requests: number;
}

export interface UsageLedger {
  periodKey: string;
  totalCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCachedTokens: number;
  totalRequests: number;
  cacheHits: number;
  estimatedSavedUsd: number;
  byProvider: Record<ProviderId, ProviderUsageStats>;
}

export type BudgetStatusLevel = 'ok' | 'warning' | 'exceeded' | 'unlimited';

export interface BudgetCheckResult {
  allowed: boolean;
  status: BudgetStatusLevel;
  percentUsed: number;
  usedUsd: number;
  limitUsd: number;
  remainingUsd: number;
}

export interface TranslationItem {
  id: string;
  text: string;
}

export interface ContextPair {
  source: string;
  translation: string;
}

export interface TranslationResultItem {
  id: string;
  translatedText: string;
  fromCache: boolean;
  polished?: boolean;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
}

export interface ProviderTranslateResponse {
  translations: Record<string, string>;
  usage: TokenUsage;
  model: string;
}

export type ProviderErrorCode =
  | 'INVALID_KEY'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'MODEL_NOT_FOUND'
  | 'NETWORK'
  | 'PARSE_ERROR'
  | 'BUDGET_EXCEEDED'
  | 'NO_PROVIDER'
  | 'UNKNOWN';

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    code: ProviderErrorCode,
    message: string,
    options?: { status?: number; retryAfterMs?: number },
  ) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = options?.status;
    this.retryAfterMs = options?.retryAfterMs;
  }
}

export interface PingResult {
  ok: boolean;
  provider: ProviderId;
  model: string;
  latencyMs: number;
  errorCode?: ProviderErrorCode;
  errorMessage?: string;
}

export interface CacheStats {
  entryCount: number;
  approxBytes: number;
}

export type PageTranslationState = 'idle' | 'translating' | 'translated' | 'error';

export interface TabStatusSnapshot {
  state: PageTranslationState;
  displayMode: DisplayMode;
  translatedBlocks: number;
  totalBlocks: number;
  errorMessage?: string;
}

// Runtime request/response messages (Popup / Onboarding / Options <-> Service Worker)
export type RuntimeMessage =
  | { type: 'GET_STATE' }
  | { type: 'SAVE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'PING_PROVIDER'; provider: ProviderId; apiKey: string; model?: string; baseUrl?: string }
  | { type: 'TRANSLATE_SINGLE'; text: string; targetLang?: TargetLanguage; stylePreset?: StylePresetId }
  | { type: 'TOGGLE_PAGE_TRANSLATION'; tabId: number }
  | { type: 'RETRANSLATE_PAGE'; tabId: number }
  | { type: 'SUMMARIZE_PAGE'; tabId: number }
  | { type: 'SET_PAGE_DISPLAY_MODE'; tabId: number; displayMode: DisplayMode }
  | { type: 'GET_TAB_STATUS'; tabId: number }
  | { type: 'CLEAR_CACHE' }
  | { type: 'GET_CACHE_STATS' }
  | { type: 'RESET_USAGE_LEDGER' }
  | { type: 'SYNC_OPTIONAL_SCRIPTS' }
  | { type: 'ENSURE_TAB_SCRIPT'; tabId: number }
  | { type: 'INJECT_PAGE_CSS' }
  | { type: 'SET_DISPLAY_MODE_FROM_PAGE'; displayMode: DisplayMode }
  | { type: 'OPEN_ONBOARDING' }
  | { type: 'OPEN_OPTIONS' };

// Port messages (Content Script <-> Service Worker)
export type ContentToSwPortMessage =
  | {
      type: 'TRANSLATE_BATCH';
      requestId: string;
      items: TranslationItem[];
      targetLang: TargetLanguage;
      stylePreset: StylePresetId;
      pageTitle?: string;
      pageDomain?: string;
      priorContext?: ContextPair[];
    }
  | {
      type: 'POLISH_PARAGRAPH';
      requestId: string;
      blockId: string;
      sourceText: string;
      draftText: string;
      targetLang: TargetLanguage;
      stylePreset: StylePresetId;
      pageTitle?: string;
      pageDomain?: string;
      priorContext?: ContextPair[];
    }
  | {
      type: 'TRANSLATE_SELECTION';
      requestId: string;
      text: string;
      targetLang: TargetLanguage;
      stylePreset: StylePresetId;
      pageDomain?: string;
    }
  | {
      type: 'EXPLAIN_SELECTION';
      requestId: string;
      text: string;
      translatedText?: string;
      targetLang: TargetLanguage;
      pageTitle?: string;
    }
  | {
      type: 'SUMMARIZE_PAGE_CONTENT';
      requestId: string;
      title: string;
      url: string;
      content: string;
      targetLang: TargetLanguage;
    }
  | {
      type: 'SYNTHESIZE_SPEECH';
      requestId: string;
      text: string;
    }
  | {
      type: 'CANCEL_TAB_TRANSLATION';
    };

export type SwToContentPortMessage =
  | {
      type: 'STREAM_ITEM';
      requestId: string;
      item: TranslationResultItem;
    }
  | {
      type: 'BATCH_RESULT';
      requestId: string;
      results: TranslationResultItem[];
      budget: BudgetCheckResult;
      fallbackProvider?: ProviderId;
    }
  | {
      type: 'POLISH_RESULT';
      requestId: string;
      blockId: string;
      translatedText: string;
      model: string;
      budget: BudgetCheckResult;
    }
  | {
      type: 'SELECTION_RESULT';
      requestId: string;
      translatedText: string;
      fromCache: boolean;
      budget: BudgetCheckResult;
    }
  | {
      type: 'EXPLAIN_RESULT';
      requestId: string;
      explanation: string;
      fromCache: boolean;
      budget: BudgetCheckResult;
    }
  | {
      type: 'SUMMARY_RESULT';
      requestId: string;
      summary: string;
      fromCache: boolean;
      budget: BudgetCheckResult;
    }
  | {
      type: 'SPEECH_RESULT';
      requestId: string;
      engine: 'gemini' | 'fallback';
      audioBase64?: string;
      mimeType?: string;
      fromCache?: boolean;
      budget?: BudgetCheckResult;
    }
  | {
      type: 'BATCH_ERROR';
      requestId: string;
      code: ProviderErrorCode;
      message: string;
      budget?: BudgetCheckResult;
    };
