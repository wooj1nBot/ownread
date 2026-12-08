import { afterEach, describe, expect, it, vi } from 'vitest';
import { BudgetGuard, type KeyValueStore } from '@/core/budget/budget-guard';
import { TranslationCache } from '@/core/cache/translation-cache';
import {
  customOpenAiAdapter,
  DEFAULT_GEMINI_TTS_MODEL,
  estimateCostUsd,
  isLocalEndpointUrl,
  synthesizeGeminiSpeech,
  validateApiKeyInput,
  type ProviderAdapter,
} from '@/core/providers';
import { DEFAULT_SETTINGS } from '@/core/storage/settings';
import { getExecutionChain, TranslationPipeline } from '@/core/translator/batcher';
import {
  extractPageSummaryText,
  extractSingleBlockFromTarget,
  isAlreadyTargetLanguage,
} from '@/core/translator/dom-extractor';
import { sanitizeTranslatedMarkup, serializeBlockMarkup } from '@/core/translator/inline-markup';
import {
  normalizeHost,
  parseBatchTranslationResponse,
  resolveActiveGlossary,
} from '@/core/translator/presets';
import { LosslessPageRenderer } from '@/core/translator/renderer';
import { IncrementalTranslationStreamParser } from '@/core/translator/stream-parser';
import { ProviderError, type ExtensionSettings, type ProviderId } from '@/core/types';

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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OpenAI-Compatible & Local LLM support (v1.2)', () => {
  it('detects IPv4, IPv6 [::1], and localhost URLs as local endpoints', () => {
    expect(isLocalEndpointUrl('http://localhost:11434/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://127.0.0.1:1234/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://127.0.1.5:8000/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://[::1]:11434/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://0.0.0.0:11434/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://ollama.local:11434/v1')).toBe(true);
    expect(isLocalEndpointUrl('https://openrouter.ai/api/v1')).toBe(false);
    expect(isLocalEndpointUrl('https://api.deepseek.com/v1')).toBe(false);
    expect(isLocalEndpointUrl('')).toBe(false);
  });

  it('allows empty or arbitrary non-whitespace keys for custom endpoints', () => {
    expect(validateApiKeyInput('', 'custom').validFormat).toBe(true);
    expect(validateApiKeyInput('my-local-token', 'custom').validFormat).toBe(true);
    expect(validateApiKeyInput('bad token with space', 'custom').validFormat).toBe(false);
  });

  it('omits Authorization header when key is blank and retries on non-OpenAI Ollama/FastAPI 400/422 errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            detail: [{ loc: ['body', 'response_format'], msg: 'response_format is unsupported' }],
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    '<think>Planning translation...</think>\n{"translations":[{"id":1,"text":"로컬 모델 번역"}]}',
                },
              },
            ],
            usage: { prompt_tokens: 40, completion_tokens: 12 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await customOpenAiAdapter.translateBatch({
      apiKey: '',
      model: 'qwen3:14b',
      baseUrl: 'http://localhost:11434/v1',
      items: [{ id: '1', text: 'Local model translation' }],
      targetLang: 'ko',
      stylePreset: 'natural',
    });

    expect(res.translations['1']).toBe('로컬 모델 번역');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, firstInit] = fetchMock.mock.calls[0]!;
    expect((firstInit.headers as Record<string, string>).Authorization).toBeUndefined();
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]![1].body));
    expect(secondBody.response_format).toBeUndefined();
  });

  it('maps HTTP 503 to RATE_LIMITED and HTTP 502 to NETWORK for retry & fallback eligibility', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Service Unavailable', { status: 503 })),
    );
    await expect(
      customOpenAiAdapter.translateBatch({
        apiKey: '',
        model: 'llama3',
        baseUrl: 'http://localhost:11434/v1',
        items: [{ id: '1', text: 'Hi' }],
        targetLang: 'ko',
        stylePreset: 'natural',
      }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Bad Gateway', { status: 502 })),
    );
    await expect(
      customOpenAiAdapter.translateBatch({
        apiKey: '',
        model: 'llama3',
        baseUrl: 'http://localhost:11434/v1',
        items: [{ id: '1', text: 'Hi' }],
        targetLang: 'ko',
        stylePreset: 'natural',
      }),
    ).rejects.toMatchObject({ code: 'NETWORK' });
  });
});

describe('Execution chain, local privacy guard, fallback & free budget bypass', () => {
  it('never falls back from a local LLM endpoint to cloud providers even when fallback is enabled', () => {
    const localSettings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      provider: 'custom',
      enableProviderFallback: true,
      customEndpoint: {
        baseUrl: 'http://localhost:11434/v1',
        model: 'qwen2.5:14b',
        apiKey: '',
        label: 'Ollama',
      },
      apiKeys: {
        gemini: 'AIzaSyTest1234567890abcdefghijk',
        openai: 'sk-proj-Test1234567890abcdefghijk',
      },
    };

    const chain = getExecutionChain(localSettings);
    expect(chain.map((t) => t.provider)).toEqual(['custom']);
  });

  it('fails over across cloud providers without polluting primary cache key', async () => {
    const geminiMock = vi.fn().mockRejectedValue(
      new ProviderError('QUOTA_EXCEEDED', 'Credits exhausted', { status: 429 }),
    );
    const openaiMock = vi.fn().mockResolvedValue({
      translations: { '1': '폴백 성공' },
      usage: { inputTokens: 20, outputTokens: 10 },
      model: 'gpt-6-luna',
    });

    const adapters: Record<ProviderId, ProviderAdapter> = {
      gemini: { id: 'gemini', translateBatch: geminiMock, ping: vi.fn() },
      openai: { id: 'openai', translateBatch: openaiMock, ping: vi.fn() },
      anthropic: { id: 'anthropic', translateBatch: vi.fn(), ping: vi.fn() },
      custom: { id: 'custom', translateBatch: vi.fn(), ping: vi.fn() },
    };

    const cache = new TranslationCache({ dbName: `fallback_cache_${Date.now()}` });
    const pipeline = new TranslationPipeline({
      cache,
      budgetGuard: new BudgetGuard(createMemoryStore()),
      adapterResolver: (p) => adapters[p],
    });

    const settings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      provider: 'gemini',
      enableProviderFallback: true,
      apiKeys: {
        gemini: 'AIzaSyTest1234567890abcdefghijk',
        openai: 'sk-proj-Test1234567890abcdefghijk',
      },
    };

    const outcome = await pipeline.translateItems({
      items: [{ id: '1', text: 'Fallback test' }],
      targetLang: 'ko',
      stylePreset: 'natural',
      settings,
    });

    expect(outcome.fallbackProvider).toBe('openai');
    expect(outcome.results[0]?.translatedText).toBe('폴백 성공');

    // Primary's cache must remain empty so once Gemini recovers it does not serve OpenAI's output
    const stats = await cache.getStats();
    expect(stats.entryCount).toBe(0);
  });

  it('allows free local LLM to bypass paid monthly budget cap', async () => {
    const budgetGuard = new BudgetGuard(createMemoryStore());
    const localSettings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      provider: 'custom',
      customEndpoint: {
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'qwen2.5:14b',
        apiKey: '',
      },
      monthlyBudgetUsd: 0.5,
      budgetHardStop: true,
    };

    // Exhaust budget from earlier paid cloud spend
    await budgetGuard.recordUsage({
      provider: 'openai',
      modelId: 'gpt-6-luna',
      usage: { inputTokens: 0, outputTokens: 1_200_000 },
      settings: localSettings,
    });

    const localTranslate = vi.fn().mockResolvedValue({
      translations: { '1': '무료 로컬 번역' },
      usage: { inputTokens: 10, outputTokens: 10 },
      model: 'qwen2.5:14b',
    });
    const pipeline = new TranslationPipeline({
      cache: new TranslationCache({ dbName: `local_free_${Date.now()}` }),
      budgetGuard,
      adapterResolver: () => ({ id: 'custom', translateBatch: localTranslate, ping: vi.fn() }),
    });

    const res = await pipeline.translateItems({
      items: [{ id: '1', text: 'Local free' }],
      targetLang: 'ko',
      stylePreset: 'natural',
      settings: localSettings,
    });
    expect(res.results[0]?.translatedText).toBe('무료 로컬 번역');
  });
});

describe('Glossary normalization, parser hardening & stream numeric IDs', () => {
  it('normalizes hosts (ports, wildcards, paths) and prioritizes specific subdomains deterministically', () => {
    expect(normalizeHost('https://*.Docs.React.dev:443/learn?x=1#top')).toBe('docs.react.dev');

    const active = resolveActiveGlossary(
      [
        { id: '1', source: 'Hook', target: '훅(전역)' },
        { id: '2', source: 'Hook', target: '훅(서브)', domain: 'docs.react.dev' },
        { id: '3', source: 'Hook', target: '훅(상위)', domain: 'react.dev' },
        { id: '4', source: 'Hydration', target: '하이드레이션', domain: 'react.dev' },
      ],
      'https://docs.react.dev/reference',
    );

    expect(active.map((e) => [e.source, e.target])).toEqual([
      ['Hook', '훅(서브)'],
      ['Hydration', '하이드레이션'],
    ]);
  });

  it('strips <think> blocks, skips decoy prose braces, and accepts numeric IDs in batch & stream parsers', () => {
    const raw =
      '<think>Using {example} format</think>\nNote {not json}: {"translations":[{"id":1,"text":"하나"}]}';
    expect(parseBatchTranslationResponse(raw, [{ id: '1', text: 'One' }])).toEqual({ '1': '하나' });

    const emitted: Array<[string, string]> = [];
    const streamParser = new IncrementalTranslationStreamParser(
      [{ id: '1', text: 'One' }],
      (id, txt) => emitted.push([id, txt]),
    );
    streamParser.push('{"translations":[{"id":1,"text":"하나"}]}');
    expect(emitted).toEqual([['1', '하나']]);
  });
});

describe('Hybrid Gemini TTS synthesis & pricing', () => {
  it('extracts WAV audio and estimates output tokens when total_output_tokens is omitted', async () => {
    // 44-byte header + 48,000 bytes PCM (~1 second at 24kHz 16-bit mono -> ~25 audio tokens)
    const fakeWavBase64 = 'A'.repeat(64_100);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            steps: [
              {
                type: 'model_output',
                content: [{ type: 'audio', data: fakeWavBase64, mime_type: 'audio/wav' }],
              },
            ],
            usage: { total_input_tokens: 12 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const speech = await synthesizeGeminiSpeech({
      apiKey: 'AIzaSyTest1234567890abcdefghijk',
      text: 'Hello pronunciation test',
    });

    expect(speech.mimeType).toBe('audio/wav');
    expect(speech.usage.outputTokens).toBeGreaterThanOrEqual(20);
    expect(estimateCostUsd(DEFAULT_GEMINI_TTS_MODEL, speech.usage)).toBeGreaterThan(0);
    expect(estimateCostUsd('gemini-3.8-flash-tts', speech.usage)).toBeGreaterThan(0);
  });
});

describe('Hover block extraction, Summary, Explain, CJK skip & Markup structural validation', () => {
  it('distinguishes Simplified vs Traditional Chinese in isAlreadyTargetLanguage', () => {
    expect(isAlreadyTargetLanguage('繁體中文網頁翻譯與軟體閱讀體驗', 'zh-CN')).toBe(false);
    expect(isAlreadyTargetLanguage('简体中文网页翻译与软件阅读体验', 'zh-TW')).toBe(false);
    expect(isAlreadyTargetLanguage('简体中文网页翻译与软件阅读体验', 'zh-CN')).toBe(true);
    expect(isAlreadyTargetLanguage('繁體中文網頁翻譯與軟體閱讀體驗', 'zh-TW')).toBe(true);
  });

  it('rejects inverted <t0> tags and strips duplicate id attributes on cloned inline elements', () => {
    const san = sanitizeTranslatedMarkup(
      'Open <t0>guide</t0>.',
      '</t0>가이드<t0>를 여세요.',
    );
    expect(san.sanitizedOk).toBe(false);
    expect(san.missingRequiredTags).toBeGreaterThan(0);

    const p = document.createElement('p');
    p.innerHTML = 'See <a id="dup-link" href="/a">docs</a> and <code id="dup-code">cli</code>.';
    const serialized = serializeBlockMarkup(p);
    expect(serialized.inlineElements.get(0)?.hasAttribute('id')).toBe(false);
    expect(serialized.opaqueElements.get(1)?.hasAttribute('id')).toBe(false);
  });

  it('extracts single hover block, cleans summary text, and supports restoreBlock + pruneDisconnected', () => {
    document.body.innerHTML = `
      <article>
        <p id="p1">First long English paragraph about distributed systems and caching.<script>window.evil=1;</script></p>
        <p id="p2">Second English paragraph discussing browser extension architecture.</p>
      </article>
    `;

    const summaryText = extractPageSummaryText(document.body);
    expect(summaryText).toContain('distributed systems');
    expect(summaryText).not.toContain('window.evil');

    const p1 = document.getElementById('p1')!;
    const block = extractSingleBlockFromTarget(p1, 'ko');
    expect(block).not.toBeNull();

    const renderer = new LosslessPageRenderer(document);
    renderer.setDisplayMode('bilingual');
    renderer.markLoading(block!);
    renderer.renderTranslation(block!.id, '첫 번째 번역입니다.', { lang: 'ko' });
    expect(p1.querySelector('[data-cl-translation="done"]')?.getAttribute('lang')).toBe('ko');

    // Restoring with keepMode=true preserves html[data-cl-mode]
    expect(renderer.restoreBlock(block!.id, true)).toBe(true);
    expect(document.documentElement.getAttribute('data-cl-mode')).toBe('bilingual');

    // Detached element pruning
    const p2 = document.getElementById('p2')!;
    const b2 = extractSingleBlockFromTarget(p2, 'ko')!;
    renderer.markLoading(b2);
    p2.remove();
    expect(renderer.pruneDisconnected()).toBe(1);
    renderer.restoreAll();
  });

  it('explains selections with title-scoped cache and summarizes pages with short-text guard', async () => {
    const translateBatch = vi.fn().mockImplementation(async (params) => {
      const id = params.items[0]!.id;
      return {
        translations: { [id]: id === 'exp' ? '• 핵심 뉘앙스 설명' : '핵심 요약\n\n• 포인트 1' },
        usage: { inputTokens: 30, outputTokens: 20 },
        model: 'gemini-3.5-flash-lite',
      };
    });

    const pipeline = new TranslationPipeline({
      cache: new TranslationCache({ dbName: `exp_sum_${Date.now()}` }),
      budgetGuard: new BudgetGuard(createMemoryStore()),
      adapterResolver: () => ({ id: 'gemini', translateBatch, ping: vi.fn() }),
    });

    const settings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      provider: 'gemini',
      apiKeys: { gemini: 'AIzaSyTest1234567890abcdefghijk' },
    };

    await expect(
      pipeline.explainSelection({ text: '   ', targetLang: 'ko', settings }),
    ).rejects.toThrow();

    const exp1 = await pipeline.explainSelection({
      text: 'bank',
      targetLang: 'ko',
      pageTitle: 'Finance Guide',
      settings,
    });
    expect(exp1.fromCache).toBe(false);

    // Different pageTitle must miss cache to preserve context-specific nuance
    const exp2 = await pipeline.explainSelection({
      text: 'bank',
      targetLang: 'ko',
      pageTitle: 'River Geography',
      settings,
    });
    expect(exp2.fromCache).toBe(false);

    await expect(
      pipeline.summarizePage({ title: 'Short', content: 'Too short', targetLang: 'ko', settings }),
    ).rejects.toMatchObject({ message: 'SUMMARY_TOO_SHORT' });

    const longBody = 'Distributed systems require careful consensus protocols. '.repeat(5);
    const sum1 = await pipeline.summarizePage({
      title: 'Systems',
      content: longBody,
      targetLang: 'ko',
      settings,
    });
    const sum2 = await pipeline.summarizePage({
      title: 'Systems',
      content: longBody,
      targetLang: 'ko',
      settings,
    });
    expect(sum1.fromCache).toBe(false);
    expect(sum2.fromCache).toBe(true);
  });
});
