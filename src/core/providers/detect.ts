import type { ProviderId } from '../types';

export interface KeyDetectionResult {
  provider: ProviderId | null;
  cleanedKey: string;
  validFormat: boolean;
  reason?: 'empty' | 'too_short' | 'contains_whitespace' | 'unknown_prefix' | 'provider_mismatch';
}

/**
 * Auto-detects the AI API provider from standard official key prefixes.
 * - Anthropic: `sk-ant-...`
 * - Google Gemini / AI Studio: `AIza...`
 * - OpenAI: `sk-...` (including `sk-proj-...`, `sk-svcacct-...`, excluding `sk-ant-`)
 */
export function detectProviderFromApiKey(rawKey: string): ProviderId | null {
  const key = rawKey.trim();
  if (!key) return null;

  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('sk-')) return 'openai';
  return null;
}

export function validateApiKeyInput(
  rawKey: string,
  expectedProvider?: ProviderId | null,
): KeyDetectionResult {
  const cleanedKey = rawKey.trim();

  // Custom OpenAI-compatible / local LLM endpoints accept empty or arbitrary non-whitespace keys
  if (expectedProvider === 'custom') {
    if (/\s/.test(cleanedKey)) {
      return {
        provider: 'custom',
        cleanedKey,
        validFormat: false,
        reason: 'contains_whitespace',
      };
    }
    return {
      provider: 'custom',
      cleanedKey,
      validFormat: true,
    };
  }

  if (!cleanedKey) {
    return { provider: null, cleanedKey: '', validFormat: false, reason: 'empty' };
  }

  if (/\s/.test(cleanedKey)) {
    return {
      provider: detectProviderFromApiKey(cleanedKey),
      cleanedKey,
      validFormat: false,
      reason: 'contains_whitespace',
    };
  }

  if (cleanedKey.length < 20) {
    return {
      provider: detectProviderFromApiKey(cleanedKey),
      cleanedKey,
      validFormat: false,
      reason: 'too_short',
    };
  }

  const detected = detectProviderFromApiKey(cleanedKey);
  if (!detected) {
    return {
      provider: expectedProvider ?? null,
      cleanedKey,
      validFormat: false,
      reason: 'unknown_prefix',
    };
  }

  if (expectedProvider && detected !== expectedProvider) {
    return {
      provider: detected,
      cleanedKey,
      validFormat: false,
      reason: 'provider_mismatch',
    };
  }

  return {
    provider: detected,
    cleanedKey,
    validFormat: true,
  };
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 12) return '••••••••';
  return `${trimmed.slice(0, 7)}••••••${trimmed.slice(-4)}`;
}
