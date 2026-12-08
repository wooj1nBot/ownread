import {
  ProviderError,
  type ContextPair,
  type PingResult,
  type ProviderId,
  type ProviderTranslateResponse,
  type StylePresetId,
  type TargetLanguage,
  type TranslationItem,
} from '../types';

export interface ProviderTranslateParams {
  apiKey: string;
  model: string;
  /** Optional custom OpenAI-compatible base URL (used by `custom` provider) */
  baseUrl?: string;
  items: TranslationItem[];
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  customStyleInstruction?: string;
  pageTitle?: string;
  priorContext?: ContextPair[];
  /** Optional custom system/user prompts (used for 1-click Quality polish, Explain, Summary & defect repair) */
  systemPromptOverride?: string;
  userPromptOverride?: string;
  /** When provided, adapters enable SSE streaming and invoke this callback as each item finishes */
  onPartialItem?: (id: string, translatedText: string) => void;
  signal?: AbortSignal;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  translateBatch(params: ProviderTranslateParams): Promise<ProviderTranslateResponse>;
  ping(apiKey: string, model: string, signal?: AbortSignal, baseUrl?: string): Promise<PingResult>;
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

export async function safeReadJson<T>(
  response: Response,
  signal?: AbortSignal,
): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    return null;
  }
}

export async function safeReadText(
  response: Response,
  signal?: AbortSignal,
): Promise<string> {
  try {
    return await response.text();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    return '';
  }
}

export async function wrapStreamRead(
  run: () => Promise<void>,
  signal: AbortSignal | undefined,
  providerLabel: string,
): Promise<void> {
  try {
    await run();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    if (err instanceof ProviderError) throw err;
    throw new ProviderError(
      'NETWORK',
      `Stream interrupted while reading ${providerLabel}: ${(err as Error).message}`,
    );
  }
}

export function mapTransientHttpStatus(
  status: number,
  msg: string,
  retryAfter: string | null,
): ProviderError | null {
  if (status === 503 || status === 529) {
    return new ProviderError('RATE_LIMITED', msg, {
      status,
      retryAfterMs: parseRetryAfterMs(retryAfter) ?? 4_000,
    });
  }
  if (status >= 500 && status < 600) {
    return new ProviderError('NETWORK', msg, { status });
  }
  return null;
}
