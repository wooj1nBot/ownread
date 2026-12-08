import {
  ProviderError,
  type PingResult,
  type ProviderTranslateResponse,
} from '../types';
import {
  buildBatchUserPrompt,
  buildTranslationSystemPrompt,
  parseBatchTranslationResponse,
} from '../translator/presets';
import {
  IncrementalTranslationStreamParser,
  readSseEvents,
} from '../translator/stream-parser';
import {
  mapTransientHttpStatus,
  parseRetryAfterMs,
  safeReadJson,
  safeReadText,
  wrapStreamRead,
  type ProviderAdapter,
  type ProviderTranslateParams,
} from './types';

export interface CustomEndpointPreset {
  id: string;
  label: string;
  baseUrl: string;
  modelPlaceholder: string;
  needsKey: boolean;
}

export const CUSTOM_ENDPOINT_PRESETS: CustomEndpointPreset[] = [
  {
    id: 'ollama',
    label: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    modelPlaceholder: 'qwen2.5:14b',
    needsKey: false,
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    modelPlaceholder: 'local-model',
    needsKey: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelPlaceholder: 'google/gemini-2.5-flash',
    needsKey: true,
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    modelPlaceholder: 'llama-3.3-70b-versatile',
    needsKey: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    modelPlaceholder: 'deepseek-chat',
    needsKey: true,
  },
];

interface CompatChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: {
      cached_tokens?: number;
    };
  };
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

export function buildChatCompletionsUrl(rawBaseUrl: string): string {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new ProviderError('NO_PROVIDER', 'Custom endpoint Base URL is not configured.');
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function buildAuthHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const key = apiKey?.trim();
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function extractCompatErrorMessage(rawText: string, status: number): string {
  const trimmed = rawText.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string } | string;
        message?: string;
        detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (parsed.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
        return parsed.error.message.trim();
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
      if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
        return parsed.detail.trim();
      }
      if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
        const joined = parsed.detail
          .map((d) => {
            const loc = Array.isArray(d.loc) ? d.loc.join('.') : '';
            const m = typeof d.msg === 'string' ? d.msg : '';
            return loc && m ? `${loc}: ${m}` : m || loc;
          })
          .filter(Boolean)
          .join('; ');
        if (joined) return joined;
      }
    } catch {
      // Plain text error body
    }
    return trimmed.slice(0, 300);
  }
  return `Custom endpoint error (HTTP ${status})`;
}

function mapCompatError(
  status: number,
  rawOrMessage: string,
  retryAfter: string | null,
): ProviderError {
  const msg = extractCompatErrorMessage(rawOrMessage, status);
  const lower = msg.toLowerCase();

  if (status === 401 || status === 403 || lower.includes('invalid api key') || lower.includes('unauthorized')) {
    return new ProviderError('INVALID_KEY', msg, { status });
  }
  if (status === 404 || (lower.includes('model') && lower.includes('not found'))) {
    return new ProviderError('MODEL_NOT_FOUND', msg, { status });
  }
  if (lower.includes('insufficient') || lower.includes('quota') || lower.includes('balance')) {
    return new ProviderError('QUOTA_EXCEEDED', msg, { status });
  }
  if (status === 429) {
    return new ProviderError('RATE_LIMITED', msg, {
      status,
      retryAfterMs: parseRetryAfterMs(retryAfter) ?? 4_000,
    });
  }
  const transient = mapTransientHttpStatus(status, msg, retryAfter);
  if (transient) return transient;
  return new ProviderError('UNKNOWN', msg, { status });
}

/**
 * Universal OpenAI-compatible adapter supporting Ollama, LM Studio, OpenRouter, Groq,
 * DeepSeek, vLLM, and self-hosted proxies with automatic compatibility fallback for
 * servers that do not accept `response_format` or `stream_options`.
 */
export const customOpenAiAdapter: ProviderAdapter = {
  id: 'custom',

  async translateBatch(params: ProviderTranslateParams): Promise<ProviderTranslateResponse> {
    const url = buildChatCompletionsUrl(params.baseUrl ?? '');
    const systemPrompt =
      params.systemPromptOverride ??
      buildTranslationSystemPrompt(
        params.targetLang,
        params.stylePreset,
        params.customStyleInstruction,
      );
    const userPrompt =
      params.userPromptOverride ??
      buildBatchUserPrompt(params.items, {
        pageTitle: params.pageTitle,
        priorContext: params.priorContext,
      });

    const useStream = Boolean(params.onPartialItem);
    const basePayload: Record<string, unknown> = {
      model: params.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    const strictPayload: Record<string, unknown> = {
      ...basePayload,
      response_format: { type: 'json_object' },
      ...(useStream ? { stream: true, stream_options: { include_usage: true } } : {}),
    };

    const doFetch = async (body: Record<string, unknown>): Promise<Response> => {
      try {
        return await fetch(url, {
          method: 'POST',
          headers: buildAuthHeaders(params.apiKey),
          body: JSON.stringify(body),
          signal: params.signal,
        });
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        throw new ProviderError(
          'NETWORK',
          `Cannot reach custom endpoint (${url}): ${(err as Error).message}`,
        );
      }
    };

    let response = await doFetch(strictPayload);
    let streamingActive = useStream;

    // Some local servers (older Ollama / LM Studio / vLLM / FastAPI) reject json_object or stream_options
    if (response.status === 400 || response.status === 422) {
      const firstErrRaw = await safeReadText(response, params.signal);
      const errText = `${extractCompatErrorMessage(firstErrRaw, response.status)} ${firstErrRaw}`.toLowerCase();
      if (
        errText.includes('response_format') ||
        errText.includes('stream_options') ||
        errText.includes('json_object')
      ) {
        streamingActive = false;
        response = await doFetch(basePayload);
      } else {
        throw mapCompatError(response.status, firstErrRaw, response.headers.get('retry-after'));
      }
    }

    if (!response.ok) {
      const errRaw = await safeReadText(response, params.signal);
      throw mapCompatError(response.status, errRaw, response.headers.get('retry-after'));
    }

    let rawText = '';
    let latestUsage: CompatChatResponse['usage'];

    const contentType = response.headers.get('content-type') ?? '';
    if (streamingActive && response.body && params.onPartialItem && contentType.includes('text/event-stream')) {
      const parser = new IncrementalTranslationStreamParser(params.items, params.onPartialItem);
      await wrapStreamRead(
        () =>
          readSseEvents(response, (dataPayload) => {
            try {
              const evt = JSON.parse(dataPayload) as {
                choices?: Array<{ delta?: { content?: string | null } }>;
                usage?: CompatChatResponse['usage'];
              };
              const delta = evt.choices?.[0]?.delta?.content ?? '';
              if (delta) parser.push(delta);
              if (evt.usage) latestUsage = evt.usage;
            } catch {
              // Ignore malformed SSE chunk
            }
          }),
        params.signal,
        'Custom endpoint',
      );
      rawText = parser.getFullText();
    } else {
      const data = await safeReadJson<CompatChatResponse>(response, params.signal);
      rawText = data?.choices?.[0]?.message?.content ?? '';
      latestUsage = data?.usage;
    }

    let translations: Record<string, string>;
    try {
      translations = parseBatchTranslationResponse(rawText, params.items);
    } catch (err) {
      throw new ProviderError('PARSE_ERROR', (err as Error).message);
    }

    return {
      translations,
      usage: {
        inputTokens: latestUsage?.prompt_tokens ?? 0,
        outputTokens: latestUsage?.completion_tokens ?? 0,
        cachedTokens: latestUsage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
      model: params.model,
    };
  },

  async ping(
    apiKey: string,
    model: string,
    signal?: AbortSignal,
    baseUrl?: string,
  ): Promise<PingResult> {
    const started = performance.now();
    try {
      const url = buildChatCompletionsUrl(baseUrl ?? '');
      const response = await fetch(url, {
        method: 'POST',
        headers: buildAuthHeaders(apiKey),
        body: JSON.stringify({
          model,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
        signal,
      });

      const latencyMs = Math.round(performance.now() - started);

      if (!response.ok) {
        const errRaw = await safeReadText(response, signal);
        const mapped = mapCompatError(response.status, errRaw, response.headers.get('retry-after'));
        return {
          ok: false,
          provider: 'custom',
          model,
          latencyMs,
          errorCode: mapped.code,
          errorMessage: mapped.message,
        };
      }

      return { ok: true, provider: 'custom', model, latencyMs };
    } catch (err) {
      return {
        ok: false,
        provider: 'custom',
        model,
        latencyMs: Math.round(performance.now() - started),
        errorCode: err instanceof ProviderError ? err.code : 'NETWORK',
        errorMessage: (err as Error).message,
      };
    }
  },
};
