import { describe, expect, it } from 'vitest';
import {
  BudgetGuard,
  computeBillingPeriodKey,
  type KeyValueStore,
} from '@/core/budget/budget-guard';
import { buildCacheKey, TranslationCache } from '@/core/cache/translation-cache';
import { DEFAULT_SETTINGS } from '@/core/storage/settings';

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

describe('BudgetGuard', () => {
  it('computes billing periods accurately around custom reset days', () => {
    expect(computeBillingPeriodKey(new Date(2026, 11, 14), 15)).toBe('2026-11@15');
    expect(computeBillingPeriodKey(new Date(2026, 11, 15), 15)).toBe('2026-12@15');
    expect(computeBillingPeriodKey(new Date(2026, 0, 2), 10)).toBe('2025-12@10');
  });

  it('triggers 80% warning and 100% hard stop', async () => {
    const guard = new BudgetGuard(createMemoryStore());
    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'openai' as const,
      subscriptionPlan: 'chatgpt-pro' as const,
      monthlyBudgetUsd: 1.0,
      budgetHardStop: true,
    };

    // gpt-6-luna: $0.10/M in, $0.50/M out -> 1.7M output = $0.85 (85% -> warning)
    const step1 = await guard.recordUsage({
      provider: 'openai',
      modelId: 'gpt-6-luna',
      usage: { inputTokens: 0, outputTokens: 1_700_000 },
      settings,
    });
    expect(step1.budget.status).toBe('warning');
    expect(step1.budget.allowed).toBe(true);

    // Add 400k output -> +$0.20 -> $1.05 (>= $1.00 -> exceeded & blocked)
    const step2 = await guard.recordUsage({
      provider: 'openai',
      modelId: 'gpt-6-luna',
      usage: { inputTokens: 0, outputTokens: 400_000 },
      settings,
    });
    expect(step2.budget.status).toBe('exceeded');
    expect(step2.budget.allowed).toBe(false);

    // If user disables hard stop, allowed becomes true while still showing exceeded
    const softCheck = await guard.check({ ...settings, budgetHardStop: false });
    expect(softCheck.status).toBe('exceeded');
    expect(softCheck.allowed).toBe(true);
  });

  it('tracks Gemini Free Tier tokens with $0 billed cost', async () => {
    const guard = new BudgetGuard(createMemoryStore());
    const settings = {
      ...DEFAULT_SETTINGS,
      provider: 'gemini' as const,
      subscriptionPlan: 'gemini-free' as const,
      monthlyBudgetUsd: 0,
    };

    const res = await guard.recordUsage({
      provider: 'gemini',
      modelId: 'gemini-3.5-flash-lite',
      usage: { inputTokens: 5000, outputTokens: 5000 },
      settings,
    });
    expect(res.deltaCostUsd).toBe(0);
    expect(res.ledger.totalInputTokens).toBe(5000);
    expect(res.budget.allowed).toBe(true);
  });
});

describe('TranslationCache', () => {
  it('generates deterministic whitespace-normalized SHA-256 keys isolated by style and tier', async () => {
    const k1 = await buildCacheKey({
      text: 'Hello   world',
      targetLang: 'ko',
      stylePreset: 'natural',
      provider: 'gemini',
      modelTier: 'fast',
    });
    const k2 = await buildCacheKey({
      text: '  Hello world ',
      targetLang: 'ko',
      stylePreset: 'natural',
      provider: 'gemini',
      modelTier: 'fast',
    });
    const k3 = await buildCacheKey({
      text: 'Hello world',
      targetLang: 'ko',
      stylePreset: 'tech',
      provider: 'gemini',
      modelTier: 'fast',
    });
    const k4 = await buildCacheKey({
      text: 'Hello world',
      targetLang: 'ko',
      stylePreset: 'natural',
      provider: 'gemini',
      modelTier: 'fast',
      modelId: 'gemini-3.5-flash-lite',
    });
    const k5 = await buildCacheKey({
      text: 'Hello world',
      targetLang: 'ko',
      stylePreset: 'natural',
      provider: 'gemini',
      modelTier: 'fast',
      modelId: 'gemini-3.8-flash',
    });

    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k4).not.toBe(k5);
  });

  it('persists across memory clear, expires past TTL, and supports stats & clear', async () => {
    const dbName = `test_cache_${Date.now()}`;
    const cache = new TranslationCache({ ttlMs: 1_000, dbName });
    const now = 10_000;

    await cache.setMany([{ key: 'k1', translatedText: '안녕하세요' }], now);
    expect(await cache.get('k1', now + 500)).toBe('안녕하세요');

    // Fresh instance reading from same IndexedDB
    const cache2 = new TranslationCache({ ttlMs: 1_000, dbName });
    const hits = await cache2.getMany(['k1', 'missing'], now + 500);
    expect(hits.get('k1')).toBe('안녕하세요');
    expect(hits.has('missing')).toBe(false);

    // Expired entry returns null
    expect(await cache2.get('k1', now + 2_000)).toBeNull();

    await cache2.setMany([{ key: 'k2', translatedText: '세계' }], now + 2_500);
    const stats = await cache2.getStats();
    expect(stats.entryCount).toBe(1);

    await cache2.clear();
    expect((await cache2.getStats()).entryCount).toBe(0);
  });
});
