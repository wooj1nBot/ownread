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
  wrapStreamRead,
  type ProviderAdapter,
  type ProviderTranslateParams,
} from './types';

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

interface OpenAiChatResponse {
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

/**
 * Minimizes hidden reasoning token spend on webpage translation:
 * - gpt-6-luna supports reasoning_effort: "none" on Chat Completions
 * - gpt-6.2-sol and gpt-5-* reasoning models accept "low" (gpt-6.2-sol rejects "none")
 */
function getOpenAiReasoningEffort(model: string): 'none' | 'low' | null {
  const m = model.toLowerCase();
  if (m.startsWith('gpt-6-luna')) return 'none';
  if (m.startsWith('gpt-6') || m.startsWith('gpt-5')) return 'low';
  return null;
}

function mapOpenAiError(
  status: number,
  body: OpenAiChatResponse | null,
  retryAfter: string | null,
): ProviderError {
  const msg = body?.error?.message ?? `OpenAI API error (HTTP ${status})`;
  const code = body?.error?.code ?? '';

  if (status === 401 || status === 403 || code === 'invalid_api_key') {
    return new ProviderError('INVALID_KEY', msg, { status });
  }
  if (status === 404 || code === 'model_not_found') {
    return new ProviderError('MODEL_NOT_FOUND', msg, { status });
  }
  if (code === 'insufficient_quota' || msg.toLowerCase().includes('insufficient_quota')) {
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

export const openaiAdapter: ProviderAdapter = {
  id: 'openai',

  async translateBatch(params: ProviderTranslateParams): Promise<ProviderTranslateResponse> {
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
    const reasoningEffort = getOpenAiReasoningEffort(params.model);
    const payload: Record<string, unknown> = {
      model: params.model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };
    if (useStream) {
      payload.stream = true;
      payload.stream_options = { include_usage: true };
    }
    if (reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }

    let response: Response;
    try {
      response = await fetch(OPENAI_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: params.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      throw new ProviderError('NETWORK', `Network error contacting OpenAI: ${(err as Error).message}`);
    }

    if (!response.ok) {
      const errData = await safeReadJson<OpenAiChatResponse>(response, params.signal);
      throw mapOpenAiError(response.status, errData, response.headers.get('retry-after'));
    }

    let rawText = '';
    let latestUsage: OpenAiChatResponse['usage'];

    if (useStream && response.body && params.onPartialItem) {
      const parser = new IncrementalTranslationStreamParser(params.items, params.onPartialItem);
      await wrapStreamRead(
        () =>
          readSseEvents(response, (dataPayload) => {
            try {
              const evt = JSON.parse(dataPayload) as {
                choices?: Array<{ delta?: { content?: string | null } }>;
                usage?: OpenAiChatResponse['usage'];
              };
              const delta = evt.choices?.[0]?.delta?.content ?? '';
              if (delta) parser.push(delta);
              if (evt.usage) latestUsage = evt.usage;
            } catch {
              // Ignore malformed SSE chunk
            }
          }),
        params.signal,
        'OpenAI',
      );
      rawText = parser.getFullText();
    } else {
      const data = await safeReadJson<OpenAiChatResponse>(response, params.signal);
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

  async ping(apiKey: string, model: string, signal?: AbortSignal): Promise<PingResult> {
    const started = performance.now();
    try {
      const reasoningEffort = getOpenAiReasoningEffort(model);
      const payload: Record<string, unknown> = {
        model,
        max_completion_tokens: 32,
        messages: [{ role: 'user', content: 'Reply with OK' }],
      };
      if (reasoningEffort) {
        payload.reasoning_effort = reasoningEffort;
      }

      const response = await fetch(OPENAI_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal,
      });

      const latencyMs = Math.round(performance.now() - started);
      const data = (await response.json().catch(() => null)) as OpenAiChatResponse | null;

      if (!response.ok) {
        const mapped = mapOpenAiError(response.status, data, response.headers.get('retry-after'));
        return {
          ok: false,
          provider: 'openai',
          model,
          latencyMs,
          errorCode: mapped.code,
          errorMessage: mapped.message,
        };
      }

      return { ok: true, provider: 'openai', model, latencyMs };
    } catch (err) {
      return {
        ok: false,
        provider: 'openai',
        model,
        latencyMs: Math.round(performance.now() - started),
        errorCode: 'NETWORK',
        errorMessage: (err as Error).message,
      };
    }
  },
};
