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

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

/**
 * Selects the lowest supported thinking level for fast, low-cost webpage translation:
 * - Gemini 3.5 Flash-Lite / 3.6 Flash / 3.1 Flash-Lite support MINIMAL
 * - Gemini 3.8 Flash & Gemini 4 models require at least LOW (MINIMAL is not supported)
 */
function getTranslationThinkingLevel(model: string): 'MINIMAL' | 'LOW' | null {
  const m = model.toLowerCase();
  if (
    m.startsWith('gemini-3.5-flash-lite') ||
    m.startsWith('gemini-3.6-flash') ||
    m.startsWith('gemini-3.1-flash-lite')
  ) {
    return 'MINIMAL';
  }
  if (m.startsWith('gemini-3.8-flash') || m.startsWith('gemini-4-')) {
    return 'LOW';
  }
  return null;
}

function mapGeminiError(status: number, body: GeminiApiResponse | null, retryAfter: string | null): ProviderError {
  const msg = body?.error?.message ?? `Gemini API error (HTTP ${status})`;
  const lower = msg.toLowerCase();

  if (status === 401 || status === 403 || lower.includes('api key not valid') || lower.includes('permission denied')) {
    return new ProviderError('INVALID_KEY', msg, { status });
  }
  if (status === 404 || lower.includes('not found') || lower.includes('not supported')) {
    return new ProviderError('MODEL_NOT_FOUND', msg, { status });
  }
  if (status === 429) {
    if (lower.includes('billing') || lower.includes('credit')) {
      return new ProviderError('QUOTA_EXCEEDED', msg, { status });
    }
    return new ProviderError('RATE_LIMITED', msg, {
      status,
      retryAfterMs: parseRetryAfterMs(retryAfter) ?? 4_000,
    });
  }
  const transient = mapTransientHttpStatus(status, msg, retryAfter);
  if (transient) return transient;
  return new ProviderError('UNKNOWN', msg, { status });
}

export const geminiAdapter: ProviderAdapter = {
  id: 'gemini',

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
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(params.model)}:${
      useStream ? 'streamGenerateContent?alt=sse' : 'generateContent'
    }`;

    const thinkingLevel = getTranslationThinkingLevel(params.model);
    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          translations: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                id: { type: 'STRING' },
                text: { type: 'STRING' },
              },
              required: ['id', 'text'],
            },
          },
        },
        required: ['translations'],
      },
    };
    if (thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel };
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.apiKey,
        },
        // Intentionally omit deprecated sampling params (temperature/topP/topK) for Gemini 3.5+/4 compatibility
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig,
        }),
        signal: params.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      throw new ProviderError('NETWORK', `Network error contacting Gemini: ${(err as Error).message}`);
    }

    if (!response.ok) {
      const errData = await safeReadJson<GeminiApiResponse>(response, params.signal);
      throw mapGeminiError(response.status, errData, response.headers.get('retry-after'));
    }

    let rawText = '';
    let latestUsage: GeminiApiResponse['usageMetadata'];

    if (useStream && response.body && params.onPartialItem) {
      const parser = new IncrementalTranslationStreamParser(params.items, params.onPartialItem);
      await wrapStreamRead(
        () =>
          readSseEvents(response, (payload) => {
            try {
              const evt = JSON.parse(payload) as GeminiApiResponse;
              const delta = evt.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
              if (delta) parser.push(delta);
              if (evt.usageMetadata) latestUsage = evt.usageMetadata;
            } catch {
              // Ignore malformed SSE chunk
            }
          }),
        params.signal,
        'Gemini',
      );
      rawText = parser.getFullText();
    } else {
      const data = await safeReadJson<GeminiApiResponse>(response, params.signal);
      rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      latestUsage = data?.usageMetadata;
    }

    let translations: Record<string, string>;
    try {
      translations = parseBatchTranslationResponse(rawText, params.items);
    } catch (err) {
      throw new ProviderError('PARSE_ERROR', (err as Error).message);
    }

    const inputTokens = latestUsage?.promptTokenCount ?? 0;
    const outputTokens =
      (latestUsage?.candidatesTokenCount ?? 0) + (latestUsage?.thoughtsTokenCount ?? 0);
    const cachedTokens = latestUsage?.cachedContentTokenCount ?? 0;

    return {
      translations,
      usage: { inputTokens, outputTokens, cachedTokens },
      model: params.model,
    };
  },

  async ping(apiKey: string, model: string, signal?: AbortSignal): Promise<PingResult> {
    const started = performance.now();
    try {
      const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
      const thinkingLevel = getTranslationThinkingLevel(model);
      const generationConfig: Record<string, unknown> = { maxOutputTokens: 32 };
      if (thinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel };
      }
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          generationConfig,
        }),
        signal,
      });

      const latencyMs = Math.round(performance.now() - started);
      const data = (await response.json().catch(() => null)) as GeminiApiResponse | null;

      if (!response.ok) {
        const mapped = mapGeminiError(response.status, data, response.headers.get('retry-after'));
        return {
          ok: false,
          provider: 'gemini',
          model,
          latencyMs,
          errorCode: mapped.code,
          errorMessage: mapped.message,
        };
      }

      return { ok: true, provider: 'gemini', model, latencyMs };
    } catch (err) {
      return {
        ok: false,
        provider: 'gemini',
        model,
        latencyMs: Math.round(performance.now() - started),
        errorCode: 'NETWORK',
        errorMessage: (err as Error).message,
      };
    }
  },
};
