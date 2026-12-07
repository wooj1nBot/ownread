import { describe, expect, it, vi } from 'vitest';
import { BudgetGuard, type KeyValueStore } from '@/core/budget/budget-guard';
import { TranslationCache } from '@/core/cache/translation-cache';
import type { ProviderAdapter } from '@/core/providers';
import { DEFAULT_SETTINGS } from '@/core/storage/settings';
import { chunkTranslationItems, TranslationPipeline } from '@/core/translator/batcher';
import { ProviderError } from '@/core/types';

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, unknown>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

describe('TranslationPipeline', () => {
  it('chunks items cleanly by count and char budget', () => {
    const items = Array.from({ length: 10 }, (_, idx) => ({
      id: String(idx),
      text: 'a'.repeat(500),
    }));
    const chunks = chunkTranslationItems(items, 8, 1200);
    expect(chunks.length).toBe(5); // 2 items (1000 chars) per chunk
  });

  it('serves repeated translations from local cache with zero API calls', async () => {
    const translateBatch = vi.fn().mockResolvedValue({
      translations: { '1': '안녕하세요', '2': '반갑습니다' },
      usage: { inputTokens: 100, outputTokens: 100 },
      model: 'claude-haiku-5-5',
    });

    const fakeAdapter: ProviderAdapter = {
      id: 'anthropic',
      translateBatch,
      ping: vi.fn(),
    };

    const cache = new TranslationCache({ dbName: `pipe_cache_${Date.now()}` });
    const budgetGuard = new BudgetGuard(createMemoryStore());
    const pipeline = new TranslationPipeline({
      cache,
      budgetGuard,
      adapterResolver: () => fakeAdapter,
    });

    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'anthropic' as const,
      apiKeys: { anthropic: 'sk-ant-api03-1234567890abcdef' },
      monthlyBudgetUsd: 50,
    };

    const first = await pipeline.translateItems({
      items: [
        { id: '1', text: 'Hello' },
        { id: '2', text: 'Nice to meet you' },
      ],
      targetLang: 'ko',
      stylePreset: 'natural',
      settings,
    });
    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(first.results.every((r) => !r.fromCache)).toBe(true);

    // Second call with identical text hits cache completely
    const second = await pipeline.translateItems({
      items: [
        { id: '1', text: 'Hello' },
        { id: '2', text: 'Nice to meet you' },
      ],
      targetLang: 'ko',
      stylePreset: 'natural',
      settings,
    });
    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(second.results.every((r) => r.fromCache)).toBe(true);
    expect(second.results[0]?.translatedText).toBe('안녕하세요');
  });

  it('halts translation before API call when monthly budget cap is reached', async () => {
    const translateBatch = vi.fn();
    const fakeAdapter: ProviderAdapter = {
      id: 'openai',
      translateBatch,
      ping: vi.fn(),
    };

    const cache = new TranslationCache({ dbName: `pipe_budget_${Date.now()}` });
    const budgetGuard = new BudgetGuard(createMemoryStore());
    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'openai' as const,
      apiKeys: { openai: 'sk-proj-1234567890abcdefghijk' },
      monthlyBudgetUsd: 0.5,
      budgetHardStop: true,
    };

    // Exhaust $0.50 cap first
    await budgetGuard.recordUsage({
      provider: 'openai',
      modelId: 'gpt-6-luna',
      usage: { inputTokens: 0, outputTokens: 1_200_000 }, // $0.60
      settings,
    });

    const pipeline = new TranslationPipeline({
      cache,
      budgetGuard,
      adapterResolver: () => fakeAdapter,
    });

    await expect(
      pipeline.translateItems({
        items: [{ id: '1', text: 'Should be blocked' }],
        targetLang: 'ko',
        stylePreset: 'natural',
        settings,
      }),
    ).rejects.toMatchObject({ code: 'BUDGET_EXCEEDED' });

    expect(translateBatch).not.toHaveBeenCalled();
  });

  it('retries on 429 RATE_LIMITED and drops adaptive concurrency to 1', async () => {
    let calls = 0;
    const translateBatch = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls === 1) {
        throw new ProviderError('RATE_LIMITED', 'Slow down', {
          status: 429,
          retryAfterMs: 10,
        });
      }
      return {
        translations: { '1': '성공' },
        usage: { inputTokens: 50, outputTokens: 50 },
        model: 'gemini-3.5-flash-lite',
      };
    });

    const fakeAdapter: ProviderAdapter = {
      id: 'gemini',
      translateBatch,
      ping: vi.fn(),
    };

    const pipeline = new TranslationPipeline({
      cache: new TranslationCache({ dbName: `pipe_429_${Date.now()}` }),
      budgetGuard: new BudgetGuard(createMemoryStore()),
      adapterResolver: () => fakeAdapter,
    });

    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'gemini' as const,
      subscriptionPlan: 'gemini-free' as const,
      apiKeys: { gemini: 'AIzaSy1234567890abcdefghijk' },
    };

    const res = await pipeline.translateItems({
      items: [{ id: '1', text: 'Success' }],
      targetLang: 'ko',
      stylePreset: 'natural',
      settings,
    });

    expect(res.results[0]?.translatedText).toBe('성공');
    expect(translateBatch).toHaveBeenCalledTimes(2);
    expect(pipeline.getConcurrency()).toBe(1);
  });

  it('supports progressive batching (3 -> 10), in-flight dedup, defect auto-retry, streaming, and 1-click polish', async () => {
    // 1. Progressive 3 -> 10 batching
    const many = Array.from({ length: 15 }, (_, idx) => ({ id: `p${idx}`, text: `Para ${idx}` }));
    const progChunks = chunkTranslationItems(many, 10, 3200, 3);
    expect(progChunks.map((c) => c.length)).toEqual([3, 10, 2]);

    // 2. In-flight dedup + foreign script leak surgical auto-retry + streaming emission
    let callCount = 0;
    const translateBatch = vi.fn().mockImplementation(async (params) => {
      callCount += 1;
      if (callCount === 1) {
        // First call should receive only 2 unique items (deduped "Read more")
        expect(params.items).toHaveLength(2);
        params.onPartialItem?.('u1', '더 보기');
        return {
          translations: {
            u1: '더 보기',
            u3: '엣지 워커는 该 요청을 처리합니다.', // Stray Simplified Hanja glitch!
          },
          usage: { inputTokens: 80, outputTokens: 40 },
          model: 'claude-haiku-5-5',
        };
      }
      if (callCount === 2) {
        // Surgical single-item defect auto-retry ONLY for u3
        expect(params.items).toHaveLength(1);
        expect(params.items[0]?.id).toBe('u3');
        return {
          translations: { u3: '엣지 워커는 해당 요청을 처리합니다.' },
          usage: { inputTokens: 40, outputTokens: 20 },
          model: 'claude-haiku-5-5',
        };
      }
      // 3rd call: 1-click Quality polish on flagship Quality model
      expect(params.model).toBe('claude-sonnet-5-5');
      return {
        translations: { u3: '엣지 워커가 해당 요청을 매끄럽게 처리합니다.' },
        usage: { inputTokens: 60, outputTokens: 25 },
        model: 'claude-sonnet-5-5',
      };
    });

    const fakeAdapter: ProviderAdapter = {
      id: 'anthropic',
      translateBatch,
      ping: vi.fn(),
    };

    const pipeline = new TranslationPipeline({
      cache: new TranslationCache({ dbName: `pipe_v2_${Date.now()}` }),
      budgetGuard: new BudgetGuard(createMemoryStore()),
      adapterResolver: () => fakeAdapter,
    });

    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'anthropic' as const,
      apiKeys: { anthropic: 'sk-ant-api03-1234567890abcdef' },
      monthlyBudgetUsd: 50,
    };

    const streamedIds: string[] = [];
    const batchRes = await pipeline.translateItems({
      items: [
        { id: 'u1', text: 'Read more' },
        { id: 'u2', text: '  Read   more ' }, // Duplicate of u1!
        { id: 'u3', text: 'The edge worker handles that request.' },
      ],
      targetLang: 'ko',
      stylePreset: 'tech',
      onItemTranslated: (item) => streamedIds.push(item.id),
      settings,
    });

    expect(batchRes.results.map((r) => [r.id, r.translatedText])).toEqual([
      ['u1', '더 보기'],
      ['u2', '더 보기'],
      ['u3', '엣지 워커는 해당 요청을 처리합니다.'],
    ]);
    // Both u1 & duplicate u2 streamed immediately when u1 arrived
    expect(streamedIds).toContain('u1');
    expect(streamedIds).toContain('u2');

    // 1-Click Quality Polish upgrades u3 via Sonnet 5.5
    const polished = await pipeline.polishParagraph({
      blockId: 'u3',
      sourceText: 'The edge worker handles that request.',
      draftText: '엣지 워커는 해당 요청을 처리합니다.',
      targetLang: 'ko',
      stylePreset: 'tech',
      settings,
    });
    expect(polished.model).toBe('claude-sonnet-5-5');
    expect(polished.translatedText).toBe('엣지 워커가 해당 요청을 매끄럽게 처리합니다.');
  });
});
