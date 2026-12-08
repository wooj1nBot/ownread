import { ProviderError, type TokenUsage } from '../types';
import { DEFAULT_GEMINI_TTS_MODEL } from './pricing';
import { mapTransientHttpStatus, parseRetryAfterMs, safeReadJson } from './types';

const GEMINI_INTERACTIONS_URL =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const DEFAULT_VOICE = 'Kore';
const MAX_TTS_CHARS = 600;

interface InteractionContentPart {
  type?: string;
  data?: string;
  mime_type?: string;
}

interface InteractionStep {
  type?: string;
  content?: InteractionContentPart[];
}

interface GeminiInteractionsTtsResponse {
  steps?: InteractionStep[];
  outputs?: InteractionContentPart[];
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_cached_tokens?: number;
    output_tokens_by_modality?: Array<{
      modality?: string;
      tokens?: number;
    }>;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface GeminiSpeechResult {
  audioBase64: string;
  mimeType: string;
  model: string;
  usage: TokenUsage;
}

function extractAudioPart(
  body: GeminiInteractionsTtsResponse,
): { data: string; mimeType: string } | null {
  if (Array.isArray(body.steps)) {
    for (let i = body.steps.length - 1; i >= 0; i--) {
      const step = body.steps[i];
      if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
      for (let j = step.content.length - 1; j >= 0; j--) {
        const part = step.content[j];
        if (part?.type === 'audio' && typeof part.data === 'string' && part.data.length > 0) {
          return {
            data: part.data,
            mimeType: part.mime_type || 'audio/wav',
          };
        }
      }
    }
  }

  // Fallback for legacy outputs shape if returned
  if (Array.isArray(body.outputs)) {
    for (let i = body.outputs.length - 1; i >= 0; i--) {
      const part = body.outputs[i];
      if (part?.type === 'audio' && typeof part.data === 'string' && part.data.length > 0) {
        return {
          data: part.data,
          mimeType: part.mime_type || 'audio/wav',
        };
      }
    }
  }

  return null;
}

function estimateWavAudioTokens(base64: string): number {
  const unpaddedLen = base64.replace(/=+$/, '').length;
  const byteLen = Math.floor((unpaddedLen * 3) / 4);
  // 24 kHz, 16-bit mono PCM WAV = 48,000 bytes/sec after 44-byte RIFF header; ~25 audio tokens/sec
  const pcmBytes = Math.max(0, byteLen - 44);
  const durationSec = pcmBytes / 48_000;
  return Math.max(1, Math.ceil(durationSec * 25));
}

function extractTtsOutputTokens(
  usage: GeminiInteractionsTtsResponse['usage'],
  audioBase64: string,
): number {
  if (typeof usage?.total_output_tokens === 'number' && usage.total_output_tokens > 0) {
    return usage.total_output_tokens;
  }
  if (Array.isArray(usage?.output_tokens_by_modality) && usage.output_tokens_by_modality.length > 0) {
    const sum = usage.output_tokens_by_modality.reduce(
      (acc, entry) => acc + (typeof entry?.tokens === 'number' && entry.tokens > 0 ? entry.tokens : 0),
      0,
    );
    if (sum > 0) return sum;
  }
  return estimateWavAudioTokens(audioBase64);
}

/**
 * Synthesizes studio-grade multilingual speech via Gemini 3.8 Flash-Lite TTS
 * (`POST /v1beta/interactions`, returning a complete RIFF WAV payload as base64).
 */
export async function synthesizeGeminiSpeech(params: {
  apiKey: string;
  text: string;
  voice?: string;
  model?: string;
  signal?: AbortSignal;
}): Promise<GeminiSpeechResult> {
  const cleanText = params.text.trim().slice(0, MAX_TTS_CHARS);
  if (!cleanText) {
    throw new ProviderError('UNKNOWN', 'Empty text for speech synthesis');
  }

  const model = params.model || DEFAULT_GEMINI_TTS_MODEL;
  const voice = params.voice || DEFAULT_VOICE;

  let res: Response;
  try {
    res = await fetch(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        model,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: cleanText,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: 'clear, natural pronunciation at a steady reading pace',
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice }],
        },
      }),
      signal: params.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ProviderError('NETWORK', (err as Error).message || 'Network error during TTS');
  }

  const body = await safeReadJson<GeminiInteractionsTtsResponse>(res, params.signal);
  if (!res.ok) {
    const msg = body?.error?.message ?? `Gemini TTS error (HTTP ${res.status})`;
    const retryAfter = res.headers.get('retry-after');
    if (res.status === 401 || res.status === 403) {
      throw new ProviderError('INVALID_KEY', msg, { status: res.status });
    }
    if (res.status === 429) {
      throw new ProviderError('RATE_LIMITED', msg, {
        status: res.status,
        retryAfterMs: parseRetryAfterMs(retryAfter) ?? 4_000,
      });
    }
    const transient = mapTransientHttpStatus(res.status, msg, retryAfter);
    if (transient) throw transient;
    throw new ProviderError('UNKNOWN', msg, { status: res.status });
  }

  const audio = body ? extractAudioPart(body) : null;
  if (!audio) {
    throw new ProviderError('PARSE_ERROR', 'Gemini TTS response did not contain audio data.');
  }

  const usage: TokenUsage = {
    inputTokens: body?.usage?.total_input_tokens ?? Math.max(1, Math.ceil(cleanText.length / 4)),
    outputTokens: extractTtsOutputTokens(body?.usage, audio.data),
    cachedTokens: body?.usage?.total_cached_tokens ?? 0,
  };

  return {
    audioBase64: audio.data,
    mimeType: audio.mimeType,
    model,
    usage,
  };
}
