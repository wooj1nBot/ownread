import type { ProviderId } from '../types';
import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { openaiAdapter } from './openai';
import type { ProviderAdapter } from './types';

const ADAPTERS: Record<ProviderId, ProviderAdapter> = {
  gemini: geminiAdapter,
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
};

export function getProviderAdapter(provider: ProviderId): ProviderAdapter {
  return ADAPTERS[provider];
}

export * from './detect';
export * from './pricing';
export * from './types';
