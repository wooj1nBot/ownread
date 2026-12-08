import type {
  ExtensionSettings,
  ProviderId,
  QualityTier,
  TokenUsage,
} from '../types';

export interface ModelSpec {
  id: string;
  provider: ProviderId;
  label: string;
  tier: QualityTier;
  /** USD per 1,000,000 input tokens */
  inputPerMillionUsd: number;
  /** USD per 1,000,000 output tokens */
  outputPerMillionUsd: number;
  /** USD per 1,000,000 cached input tokens */
  cachedInputPerMillionUsd: number;
  freeTierEligible?: boolean;
}

export const MODEL_CATALOG: Record<string, ModelSpec> = {
  // Google Gemini
  'gemini-3.5-flash-lite': {
    id: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    label: 'Gemini 3.5 Flash-Lite',
    tier: 'fast',
    inputPerMillionUsd: 0.3,
    outputPerMillionUsd: 2.5,
    cachedInputPerMillionUsd: 0.03,
    freeTierEligible: true,
  },
  'gemini-3.8-flash': {
    id: 'gemini-3.8-flash',
    provider: 'gemini',
    label: 'Gemini 3.8 Flash',
    tier: 'quality',
    inputPerMillionUsd: 0.75,
    outputPerMillionUsd: 3.75,
    cachedInputPerMillionUsd: 0.075,
    freeTierEligible: true,
  },
  'gemini-4-hydrogen': {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    label: 'Gemini 4 Hydrogen',
    tier: 'quality',
    inputPerMillionUsd: 1.5,
    outputPerMillionUsd: 7.5,
    cachedInputPerMillionUsd: 0.075,
    freeTierEligible: true,
  },

  // OpenAI
  'gpt-6-luna': {
    id: 'gpt-6-luna',
    provider: 'openai',
    label: 'GPT-6 Luna',
    tier: 'fast',
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.5,
    cachedInputPerMillionUsd: 0.01,
  },
  'gpt-5-nano': {
    id: 'gpt-5-nano',
    provider: 'openai',
    label: 'GPT-5 Nano',
    tier: 'fast',
    inputPerMillionUsd: 0.05,
    outputPerMillionUsd: 0.4,
    cachedInputPerMillionUsd: 0.005,
  },
  'gpt-5-mini': {
    id: 'gpt-5-mini',
    provider: 'openai',
    label: 'GPT-5 Mini',
    tier: 'quality',
    inputPerMillionUsd: 0.25,
    outputPerMillionUsd: 2.0,
    cachedInputPerMillionUsd: 0.025,
  },
  'gpt-6.2-sol': {
    id: 'gpt-6.2-sol',
    provider: 'openai',
    label: 'GPT-6.2 Sol',
    tier: 'quality',
    inputPerMillionUsd: 2.0,
    outputPerMillionUsd: 10.0,
    cachedInputPerMillionUsd: 0.2,
  },

  // Anthropic Claude
  'claude-haiku-5-5': {
    id: 'claude-haiku-5-5',
    provider: 'anthropic',
    label: 'Claude Haiku 5.5',
    tier: 'fast',
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.5,
    cachedInputPerMillionUsd: 0.01,
  },
  'claude-sonnet-5-5': {
    id: 'claude-sonnet-5-5',
    provider: 'anthropic',
    label: 'Claude Sonnet 5.5',
    tier: 'quality',
    inputPerMillionUsd: 2.0,
    outputPerMillionUsd: 10.0,
    cachedInputPerMillionUsd: 0.1,
  },
};

export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

export const DEFAULT_MODELS: Record<ProviderId, Record<QualityTier, string>> = {
  gemini: {
    fast: 'gemini-3.5-flash-lite',
    quality: 'gemini-3.8-flash',
  },
  openai: {
    fast: 'gpt-6-luna',
    quality: 'gpt-6.2-sol',
  },
  anthropic: {
    fast: 'claude-haiku-5-5',
    quality: 'claude-sonnet-5-5',
  },
  custom: {
    fast: 'llama3.2',
    quality: 'llama3.2',
  },
};

export const PROVIDER_META: Record<
  ProviderId,
  {
    name: string;
    shortName: string;
    keyPlaceholder: string;
    apiKeyUrl: string;
    accentColor: string;
  }
> = {
  gemini: {
    name: 'Google Gemini',
    shortName: 'Gemini',
    keyPlaceholder: 'AIzaSy...',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    accentColor: '#2563eb',
  },
  openai: {
    name: 'OpenAI (ChatGPT)',
    shortName: 'OpenAI',
    keyPlaceholder: 'sk-proj-...',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    accentColor: '#059669',
  },
  anthropic: {
    name: 'Anthropic Claude',
    shortName: 'Claude',
    keyPlaceholder: 'sk-ant-api03-...',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    accentColor: '#d97706',
  },
  custom: {
    name: 'OpenAI-Compatible / Local',
    shortName: 'Custom',
    keyPlaceholder: 'sk-... (optional for Ollama)',
    apiKeyUrl: 'https://ollama.com/',
    accentColor: '#7c3aed',
  },
};

export function isLocalEndpointUrl(baseUrl?: string): boolean {
  if (!baseUrl) return false;
  try {
    const parsed = new URL(baseUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('127.') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

export function resolveModelId(
  provider: ProviderId,
  tier: QualityTier,
  overrides?: ExtensionSettings['customModelOverrides'],
  customEndpointModel?: string,
): string {
  if (provider === 'custom') {
    const endpointModel = customEndpointModel?.trim();
    if (endpointModel) return endpointModel;
  }
  const override = overrides?.[provider]?.trim();
  if (override) return override;
  return DEFAULT_MODELS[provider][tier];
}

export function getModelsForProvider(provider: ProviderId): ModelSpec[] {
  return Object.values(MODEL_CATALOG).filter((m) => m.provider === provider);
}

function getAuxiliaryModelPricing(
  modelId: string,
  nowMs = Date.now(),
): {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedInputPerMillionUsd: number;
} | null {
  if (modelId === DEFAULT_GEMINI_TTS_MODEL) {
    // Gemini 3.8 Flash-Lite TTS: $0.50/$6.00 through Dec 31, 2026; $1.00/$12.00 from Jan 1, 2027
    const is2027OrLater = nowMs >= Date.UTC(2027, 0, 1);
    const input = is2027OrLater ? 1.0 : 0.5;
    const output = is2027OrLater ? 12.0 : 6.0;
    return {
      inputPerMillionUsd: input,
      outputPerMillionUsd: output,
      cachedInputPerMillionUsd: input * 0.1,
    };
  }
  if (modelId === 'gemini-3.8-flash-tts') {
    return {
      inputPerMillionUsd: 1.0,
      outputPerMillionUsd: 12.0,
      cachedInputPerMillionUsd: 0.1,
    };
  }
  return null;
}

/**
 * Estimates USD cost for a single API call given token usage.
 * Falls back to conservative fast-tier pricing for custom/unknown model IDs.
 */
export function estimateCostUsd(
  modelId: string,
  usage: TokenUsage,
  fallbackProvider?: ProviderId,
  nowMs?: number,
): number {
  const auxSpec = getAuxiliaryModelPricing(modelId, nowMs);
  const spec =
    auxSpec ??
    MODEL_CATALOG[modelId] ??
    (fallbackProvider && fallbackProvider !== 'custom'
      ? MODEL_CATALOG[DEFAULT_MODELS[fallbackProvider].fast]
      : undefined);

  const inputRate = spec?.inputPerMillionUsd ?? (fallbackProvider === 'custom' ? 0.15 : 0.3);
  const outputRate = spec?.outputPerMillionUsd ?? (fallbackProvider === 'custom' ? 0.6 : 1.5);
  const cachedRate = spec?.cachedInputPerMillionUsd ?? inputRate * 0.1;

  const cachedTokens = Math.max(0, Math.min(usage.cachedTokens ?? 0, usage.inputTokens));
  const uncachedInput = Math.max(0, usage.inputTokens - cachedTokens);

  const cost =
    (uncachedInput / 1_000_000) * inputRate +
    (cachedTokens / 1_000_000) * cachedRate +
    (Math.max(0, usage.outputTokens) / 1_000_000) * outputRate;

  return Number(cost.toFixed(7));
}

/**
 * Typical 1,500-word foreign article (~2,000 input + ~2,500 output tokens) cost estimate.
 */
export function estimateArticleCostUsd(provider: ProviderId, tier: QualityTier): number {
  const modelId = DEFAULT_MODELS[provider][tier];
  return estimateCostUsd(modelId, { inputTokens: 2000, outputTokens: 2500 }, provider);
}

export function estimateSavedCostForChars(
  charCount: number,
  provider: ProviderId,
  tier: QualityTier,
): number {
  const approxTokens = Math.max(10, Math.ceil(charCount / 3.5));
  const modelId = DEFAULT_MODELS[provider][tier];
  return estimateCostUsd(
    modelId,
    { inputTokens: approxTokens, outputTokens: Math.ceil(approxTokens * 1.15) },
    provider,
  );
}
