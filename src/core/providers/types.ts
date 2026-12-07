import type {
  ContextPair,
  PingResult,
  ProviderId,
  ProviderTranslateResponse,
  StylePresetId,
  TargetLanguage,
  TranslationItem,
} from '../types';

export interface ProviderTranslateParams {
  apiKey: string;
  model: string;
  items: TranslationItem[];
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  customStyleInstruction?: string;
  pageTitle?: string;
  priorContext?: ContextPair[];
  /** Optional custom system/user prompts (used for 1-click Quality polish & defect repair) */
  systemPromptOverride?: string;
  userPromptOverride?: string;
  /** When provided, adapters enable SSE streaming and invoke this callback as each item finishes */
  onPartialItem?: (id: string, translatedText: string) => void;
  signal?: AbortSignal;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  translateBatch(params: ProviderTranslateParams): Promise<ProviderTranslateResponse>;
  ping(apiKey: string, model: string, signal?: AbortSignal): Promise<PingResult>;
}

export function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 60_000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) return Math.min(diff, 60_000);
  }
  return undefined;
}
