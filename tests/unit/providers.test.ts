import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectProviderFromApiKey,
  estimateArticleCostUsd,
  estimateCostUsd,
  getProviderAdapter,
  maskApiKey,
  validateApiKeyInput,
} from '@/core/providers';
import { detectDefaultTargetLang } from '@/core/storage/settings';
import {
  buildBatchUserPrompt,
  buildTranslationSystemPrompt,
  parseBatchTranslationResponse,
} from '@/core/translator/presets';
import { IncrementalTranslationStreamParser } from '@/core/translator/stream-parser';
import type { ProviderError } from '@/core/types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API key auto-detection & validation', () => {
  it('detects Gemini, OpenAI, and Anthropic keys by prefix', () => {
    expect(detectProviderFromApiKey('AIzaSyD1234567890abcdefghijk')).toBe('gemini');
    expect(detectProviderFromApiKey('sk-ant-api03-1234567890abcdef')).toBe('anthropic');
    expect(detectProviderFromApiKey('sk-proj-1234567890abcdefghijk')).toBe('openai');
    expect(detectProviderFromApiKey('sk-1234567890abcdefghijk')).toBe('openai');
    expect(detectProviderFromApiKey('unknown-prefix-1234567890')).toBeNull();
  });

  it('validates formatting, whitespace, and provider mismatches', () => {
    expect(validateApiKeyInput('   ').reason).toBe('empty');
    expect(validateApiKeyInput('sk-short').reason).toBe('too_short');
    expect(validateApiKeyInput('AIzaSy12345 678901234567890').reason).toBe('contains_whitespace');
    expect(
      validateApiKeyInput('sk-ant-api03-1234567890abcdefghijk', 'openai').reason,
    ).toBe('provider_mismatch');
    expect(validateApiKeyInput('AIzaSy1234567890abcdefghijklm', 'gemini').validFormat).toBe(true);
    expect(maskApiKey('sk-ant-api03-1234567890WXYZ')).toBe('sk-ant-••••••WXYZ');
  });
});

describe('Pricing calculations', () => {
  it('computes token cost with cached input discounts', () => {
    const cost = estimateCostUsd('claude-haiku-5-5', {
      inputTokens: 1_000_000,
      cachedTokens: 500_000,
      outputTokens: 1_000_000,
    });
    // 0.5M * $0.10 + 0.5M * $0.01 + 1M * $0.50 = $0.05 + $0.005 + $0.50 = $0.555
    expect(cost).toBeCloseTo(0.555, 5);
  });

  it('estimates realistic low article costs for fast models', () => {
    expect(estimateArticleCostUsd('anthropic', 'fast')).toBeLessThan(0.005);
    expect(estimateArticleCostUsd('openai', 'fast')).toBeLessThan(0.005);
    expect(estimateArticleCostUsd('gemini', 'fast')).toBeLessThan(0.01);
  });
});

describe('Batch response parser', () => {
  const items = [
    { id: 'b1', text: 'Hello' },
    { id: 'b2', text: 'World' },
  ];

  it('parses fenced JSON and filters unexpected IDs', () => {
    const raw = '```json\n{"translations":[{"id":"b1","text":"안녕"},{"id":"b2","text":"세계"},{"id":"extra","text":"ignore"}]}\n```';
    expect(parseBatchTranslationResponse(raw, items)).toEqual({
      b1: '안녕',
      b2: '세계',
    });
  });

  it('handles surrounding prose around JSON object', () => {
    const raw = 'Here is your translation: {"translations":[{"id":"b1","text":"안녕"}]} Done.';
    expect(parseBatchTranslationResponse(raw, items)).toEqual({ b1: '안녕' });
  });

  it('keeps system prompt cache-static (no pageTitle) and formats sliding context outside JSON', () => {
    const sys1 = buildTranslationSystemPrompt('ko', 'tech', undefined, 'Page One');
    const sys2 = buildTranslationSystemPrompt('ko', 'tech', undefined, 'Page Two');
    expect(sys1).toBe(sys2);
    expect(sys1).not.toContain('Page One');
    expect(sys1).toContain('<t0>');
    expect(sys1).toContain('합쇼체');

    // Global naturalness rules & locale auto-detection
    expect(buildTranslationSystemPrompt('ja', 'tech')).toContain('です・ます調');
    expect(buildTranslationSystemPrompt('ja', 'academic')).toContain('だ・である調');
    expect(buildTranslationSystemPrompt('zh-CN', 'natural')).toContain('Simplified Chinese');
    expect(buildTranslationSystemPrompt('zh-TW', 'natural')).toContain('Traditional Chinese');
    expect(buildTranslationSystemPrompt('es', 'natural')).toContain('Spanish naturalness');

    expect(detectDefaultTargetLang('ko-KR')).toBe('ko');
    expect(detectDefaultTargetLang('ja-JP')).toBe('ja');
    expect(detectDefaultTargetLang('zh-TW')).toBe('zh-TW');
    expect(detectDefaultTargetLang('zh-HK')).toBe('zh-TW');
    expect(detectDefaultTargetLang('zh-CN')).toBe('zh-CN');
    expect(detectDefaultTargetLang('es-MX')).toBe('es');
    expect(detectDefaultTargetLang('fr-FR')).toBe('fr');
    expect(detectDefaultTargetLang('de-DE')).toBe('de');
    expect(detectDefaultTargetLang('en-US')).toBe('en');

    const user = buildBatchUserPrompt(items, {
      pageTitle: 'Edge Cache Guide',
      priorContext: [{ source: 'First sentence.', translation: '첫 번째 문장입니다.' }],
    });
    expect(user).toContain('[PAGE TITLE — CONTEXT ONLY]: Edge Cache Guide');
    expect(user).toContain('[PRIOR CONTEXT — READ ONLY, DO NOT TRANSLATE]:');
    expect(user).toContain('{"items":');
  });

  it('streams completed JSON translation objects incrementally across arbitrary chunk splits', () => {
    const emitted: Array<[string, string]> = [];
    const parser = new IncrementalTranslationStreamParser(items, (id, text) => {
      emitted.push([id, text]);
    });

    const full = '{"translations":[{"id":"b1","text":"안녕 \\"세상\\""},{"id":"b2","text":"반갑습니다"}]}';
    // Feed in tiny 7-char chunks to simulate fragmented SSE deltas
    for (let i = 0; i < full.length; i += 7) {
      parser.push(full.slice(i, i + 7));
    }

    expect(emitted).toEqual([
      ['b1', '안녕 "세상"'],
      ['b2', '반갑습니다'],
    ]);
  });
});

describe('Provider HTTP adapters', () => {
  it('Gemini adapter sends x-goog-api-key and omits deprecated temperature param', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"translations":[{"id":"1","text":"안녕하세요"}]}' }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await getProviderAdapter('gemini').translateBatch({
      apiKey: 'AIzaTestKey1234567890123456',
      model: 'gemini-3.5-flash-lite',
      items: [{ id: '1', text: 'Hello' }],
      targetLang: 'ko',
      stylePreset: 'natural',
    });

    expect(res.translations['1']).toBe('안녕하세요');
    expect(res.usage.inputTokens).toBe(120);
    expect(res.usage.outputTokens).toBe(45);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('gemini-3.5-flash-lite:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIzaTestKey1234567890123456',
    );
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig.temperature).toBeUndefined();
    expect(body.generationConfig.topP).toBeUndefined();
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
  });

  it('Anthropic adapter includes anthropic-dangerous-direct-browser-access header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          content: [{ type: 'text', text: '{"translations":[{"id":"1","text":"테스트"}]}' }],
          usage: { input_tokens: 80, output_tokens: 30, cache_read_input_tokens: 20 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await getProviderAdapter('anthropic').translateBatch({
      apiKey: 'sk-ant-api03-testkey1234567890',
      model: 'claude-haiku-5-5',
      items: [{ id: '1', text: 'Test' }],
      targetLang: 'ko',
      stylePreset: 'tech',
    });

    expect(res.translations['1']).toBe('테스트');
    expect(res.usage.cachedTokens).toBe(20);
    expect(res.usage.inputTokens).toBe(100);

    const [, init] = fetchMock.mock.calls[0]!;
    expect(
      (init.headers as Record<string, string>)['anthropic-dangerous-direct-browser-access'],
    ).toBe('true');
  });

  it('OpenAI adapter maps 429 Retry-After to RATE_LIMITED ProviderError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { message: 'Rate limit reached', code: 'rate_limit_exceeded' } }),
          { status: 429, headers: { 'retry-after': '3' } },
        ),
      ),
    );

    await expect(
      getProviderAdapter('openai').translateBatch({
        apiKey: 'sk-proj-testkey12345678901234',
        model: 'gpt-6-luna',
        items: [{ id: '1', text: 'Hello' }],
        targetLang: 'ko',
        stylePreset: 'natural',
      }),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterMs: 3000,
    } satisfies Partial<ProviderError>);
  });
});
