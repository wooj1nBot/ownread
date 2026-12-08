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

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

interface AnthropicResponse {
  content?: Array<{
    type: string;
    text?: string;
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  error?: {
    type?: string;
    message?: string;
  };
}

function buildAnthropicHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    // Required by Anthropic when calling directly from browser / Chrome extension Service Worker
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

/**
 * Prevents Claude 5.x adaptive thinking from burning 3-5x output tokens & latency on translation:
 * - claude-haiku-5-5 accepts thinking.type = "disabled" + output_config.effort = "low"
 * - claude-sonnet-5-5 rejects "disabled" (HTTP 400); requires "between_tools" + effort = "low"
 */
function getAnthropicThinkingParams(model: string): Record<string, unknown> {
  const m = model.toLowerCase();
  if (m.includes('haiku-5')) {
    return {
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
    };
  }
  if (m.includes('sonnet-5') || m.includes('opus-5')) {
    return {
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
    };
  }
  return {};
}

function mapAnthropicError(
  status: number,
  body: AnthropicResponse | null,
  retryAfter: string | null,
): ProviderError {
  const msg = body?.error?.message ?? `Anthropic API error (HTTP ${status})`;
  const type = body?.error?.type ?? '';
  const lower = msg.toLowerCase();

  if (status === 401 || status === 403 || type === 'authentication_error' || type === 'permission_error') {
    return new ProviderError('INVALID_KEY', msg, { status });
  }
  if (status === 404 || type === 'not_found_error') {
    return new ProviderError('MODEL_NOT_FOUND', msg, { status });
  }
  if (lower.includes('credit balance') || lower.includes('billing') || lower.includes('insufficient')) {
    return new ProviderError('QUOTA_EXCEEDED', msg, { status });
  }
  if (status === 429 || status === 529 || type === 'rate_limit_error' || type === 'overloaded_error') {
    return new ProviderError('RATE_LIMITED', msg, {
      status,
      retryAfterMs: parseRetryAfterMs(retryAfter) ?? 4_000,
    });
  }
  const transient = mapTransientHttpStatus(status, msg, retryAfter);
  if (transient) return transient;
  return new ProviderError('UNKNOWN', msg, { status });
}

export const anthropicAdapter: ProviderAdapter = {
  id: 'anthropic',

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

    let response: Response;
    try {
      response = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: buildAnthropicHeaders(params.apiKey),
        body: JSON.stringify({
          model: params.model,
          max_tokens: 4096,
          ...(useStream ? { stream: true } : {}),
          ...getAnthropicThinkingParams(params.model),
          system: [
            {
              type: 'text',
              text: systemPrompt,
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: params.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      throw new ProviderError('NETWORK', `Network error contacting Anthropic: ${(err as Error).message}`);
    }

    if (!response.ok) {
      const errData = await safeReadJson<AnthropicResponse>(response, params.signal);
      throw mapAnthropicError(response.status, errData, response.headers.get('retry-after'));
    }

    let rawText = '';
    let baseInputTokens = 0;
    let cachedTokens = 0;
    let cacheCreationTokens = 0;
    let outputTokens = 0;

    if (useStream && response.body && params.onPartialItem) {
      const parser = new IncrementalTranslationStreamParser(params.items, params.onPartialItem);
      await wrapStreamRead(
        () =>
          readSseEvents(response, (payload) => {
            try {
              const evt = JSON.parse(payload) as {
                type?: string;
                message?: { usage?: AnthropicResponse['usage'] };
                delta?: { type?: string; text?: string };
                usage?: AnthropicResponse['usage'];
              };
              if (evt.type === 'message_start' && evt.message?.usage) {
                baseInputTokens = evt.message.usage.input_tokens ?? baseInputTokens;
                cachedTokens = evt.message.usage.cache_read_input_tokens ?? cachedTokens;
                cacheCreationTokens = evt.message.usage.cache_creation_input_tokens ?? cacheCreationTokens;
                outputTokens = evt.message.usage.output_tokens ?? outputTokens;
              } else if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta' && evt.delta.text) {
                parser.push(evt.delta.text);
              } else if (evt.type === 'message_delta' && evt.usage) {
                if (evt.usage.output_tokens !== undefined) outputTokens = evt.usage.output_tokens;
                if (evt.usage.input_tokens !== undefined) baseInputTokens = evt.usage.input_tokens;
                if (evt.usage.cache_read_input_tokens !== undefined) {
                  cachedTokens = evt.usage.cache_read_input_tokens;
                }
              }
            } catch {
              // Ignore malformed SSE event
            }
          }),
        params.signal,
        'Anthropic',
      );
      rawText = parser.getFullText();
    } else {
      const data = await safeReadJson<AnthropicResponse>(response, params.signal);
      rawText =
        data?.content
          ?.filter((block) => block.type === 'text')
          .map((block) => block.text ?? '')
          .join('') ?? '';
      baseInputTokens = data?.usage?.input_tokens ?? 0;
      cachedTokens = data?.usage?.cache_read_input_tokens ?? 0;
      cacheCreationTokens = data?.usage?.cache_creation_input_tokens ?? 0;
      outputTokens = data?.usage?.output_tokens ?? 0;
    }

    let translations: Record<string, string>;
    try {
      translations = parseBatchTranslationResponse(rawText, params.items);
    } catch (err) {
      throw new ProviderError('PARSE_ERROR', (err as Error).message);
    }

    const inputTokens = baseInputTokens + cachedTokens + cacheCreationTokens;

    return {
      translations,
      usage: {
        inputTokens,
        outputTokens,
        cachedTokens,
      },
      model: params.model,
    };
  },

  async ping(apiKey: string, model: string, signal?: AbortSignal): Promise<PingResult> {
    const started = performance.now();
    try {
      const response = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: buildAnthropicHeaders(apiKey),
        body: JSON.stringify({
          model,
          max_tokens: 32,
          ...getAnthropicThinkingParams(model),
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
        signal,
      });

      const latencyMs = Math.round(performance.now() - started);
      const data = (await response.json().catch(() => null)) as AnthropicResponse | null;

      if (!response.ok) {
        const mapped = mapAnthropicError(response.status, data, response.headers.get('retry-after'));
        return {
          ok: false,
          provider: 'anthropic',
          model,
          latencyMs,
          errorCode: mapped.code,
          errorMessage: mapped.message,
        };
      }

      return { ok: true, provider: 'anthropic', model, latencyMs };
    } catch (err) {
      return {
        ok: false,
        provider: 'anthropic',
        model,
        latencyMs: Math.round(performance.now() - started),
        errorCode: 'NETWORK',
        errorMessage: (err as Error).message,
      };
    }
  },
};
