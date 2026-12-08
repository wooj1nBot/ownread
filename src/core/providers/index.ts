import type { ProviderId } from '../types';
import { anthropicAdapter } from './anthropic';
import { customOpenAiAdapter } from './custom-openai';
import { geminiAdapter } from './gemini';
import { openaiAdapter } from './openai';
import type { ProviderAdapter } from './types';

const ADAPTERS: Record<ProviderId, ProviderAdapter> = {
  gemini: geminiAdapter,
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  custom: customOpenAiAdapter,
};

export function getProviderAdapter(provider: ProviderId): ProviderAdapter {
  return ADAPTERS[provider];
}

export * from './custom-openai';
export * from './detect';
export * from './gemini-tts';
export * from './pricing';
export * from './types';
