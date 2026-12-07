import type { BudgetGuard } from '../budget/budget-guard';
import { buildCacheKey, type TranslationCache } from '../cache/translation-cache';
import {
  DEFAULT_MODELS,
  estimateSavedCostForChars,
  getProviderAdapter,
  resolveModelId,
  type ProviderAdapter,
} from '../providers';
import { getActiveApiKey } from '../storage/settings';
import {
  ProviderError,
  type BudgetCheckResult,
  type ContextPair,
  type ExtensionSettings,
  type ProviderId,
  type StylePresetId,
  type TargetLanguage,
  type TranslationItem,
  type TranslationResultItem,
} from '../types';
import {
  hasForeignScriptLeak,
  sanitizeTranslatedMarkup,
  stripMarkupTokens,
} from './inline-markup';
import { buildPolishSystemPrompt, buildPolishUserPrompt } from './presets';

const FIRST_BATCH_MAX_ITEMS = 3;
const MAX_ITEMS_PER_BATCH = 10;
const MAX_CHARS_PER_BATCH = 3_200;
const MAX_RETRIES = 3;

export interface BatchTranslateRequest {
  items: TranslationItem[];
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  pageTitle?: string;
  priorContext?: ContextPair[];
  /** Use 3-item fast first batch followed by 10-item batches for faster first paint */
  progressive?: boolean;
  /** Emitted as soon as an individual item is ready (cached or streamed via SSE) */
  onItemTranslated?: (item: TranslationResultItem) => void;
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface BatchTranslateOutcome {
  results: TranslationResultItem[];
  budget: BudgetCheckResult;
}

export interface PolishParagraphRequest {
  blockId: string;
  sourceText: string;
  draftText: string;
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  pageTitle?: string;
  priorContext?: ContextPair[];
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface PolishParagraphOutcome {
  translatedText: string;
  model: string;
  budget: BudgetCheckResult;
}

/**
 * Splits items into batches bounded by item count and character budget.
 * When `firstBatchMaxItems` is set (e.g. 3), the first viewport batch stays small for
 * rapid first paint while subsequent batches scale to 10 items to cut overhead.
 */
export function chunkTranslationItems(
  items: TranslationItem[],
  maxItems = MAX_ITEMS_PER_BATCH,
  maxChars = MAX_CHARS_PER_BATCH,
  firstBatchMaxItems?: number,
): TranslationItem[][] {
  const chunks: TranslationItem[][] = [];
  let current: TranslationItem[] = [];
  let currentChars = 0;

  for (const item of items) {
    const len = item.text.length;
    const activeLimit =
      chunks.length === 0 && firstBatchMaxItems !== undefined ? firstBatchMaxItems : maxItems;
    if (
      current.length > 0 &&
      (current.length >= activeLimit || currentChars + len > maxChars)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += len;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class TranslationPipeline {
  private readonly cache: TranslationCache;
  private readonly budgetGuard: BudgetGuard;
  private readonly adapterResolver: (provider: ProviderId) => ProviderAdapter;
  private adaptiveConcurrency = 2;

  constructor(deps: {
    cache: TranslationCache;
    budgetGuard: BudgetGuard;
    adapterResolver?: (provider: ProviderId) => ProviderAdapter;
  }) {
    this.cache = deps.cache;
    this.budgetGuard = deps.budgetGuard;
    this.adapterResolver = deps.adapterResolver ?? getProviderAdapter;
  }

  getConcurrency(): number {
    return this.adaptiveConcurrency;
  }

  async translateItems(req: BatchTranslateRequest): Promise<BatchTranslateOutcome> {
    const {
      items,
      settings,
      targetLang,
      stylePreset,
      pageTitle,
      priorContext,
      progressive,
      onItemTranslated,
      signal,
    } = req;
    const provider = settings.provider;
    const apiKey = getActiveApiKey(settings);

    if (!provider || !apiKey) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    if (items.length === 0) {
      const budget = await this.budgetGuard.check(settings);
      return { results: [], budget };
    }

    const model = resolveModelId(provider, settings.qualityTier, settings.customModelOverrides);

    // 1. Lookup cache using concrete modelId so custom model overrides never collide
    const cacheKeys = await Promise.all(
      items.map((item) =>
        buildCacheKey({
          text: item.text,
          targetLang,
          stylePreset,
          customStyleInstruction: settings.customStyleInstruction,
          provider,
          modelTier: settings.qualityTier,
          modelId: model,
        }),
      ),
    );

    const itemKeyMap = new Map<string, string>();
    items.forEach((item, idx) => {
      const key = cacheKeys[idx];
      if (key) itemKeyMap.set(item.id, key);
    });

    const cachedHits = await this.cache.getMany(cacheKeys);
    const resultsMap = new Map<string, TranslationResultItem>();
    const uncachedItems: TranslationItem[] = [];
    let cachedChars = 0;

    for (const item of items) {
      const key = itemKeyMap.get(item.id)!;
      const hit = cachedHits.get(key);
      if (hit !== undefined) {
        const resItem: TranslationResultItem = {
          id: item.id,
          translatedText: hit,
          fromCache: true,
        };
        resultsMap.set(item.id, resItem);
        onItemTranslated?.(resItem);
        cachedChars += item.text.length;
      } else {
        uncachedItems.push(item);
      }
    }

    if (resultsMap.size > 0) {
      const savedUsd =
        settings.subscriptionPlan === 'gemini-free'
          ? 0
          : estimateSavedCostForChars(cachedChars, provider, settings.qualityTier);
      await this.budgetGuard.recordCacheHits({
        hitCount: resultsMap.size,
        estimatedSavedUsd: savedUsd,
        settings,
      });
    }

    // All items resolved from local cache — 0 API calls, 0 cost!
    if (uncachedItems.length === 0) {
      const budget = await this.budgetGuard.check(settings);
      return {
        results: items.map((i) => resultsMap.get(i.id)!),
        budget,
      };
    }

    // 2. Enforce monthly budget cap BEFORE calling paid API
    const preBudget = await this.budgetGuard.check(settings);
    if (!preBudget.allowed) {
      throw new ProviderError(
        'BUDGET_EXCEEDED',
        `Monthly budget limit ($${preBudget.limitUsd.toFixed(2)}) reached.`,
      );
    }

    // 3. In-flight deduplication: translate each unique text only once, fan out to duplicates
    const uniqueItems: TranslationItem[] = [];
    const keyToDuplicateItems = new Map<string, TranslationItem[]>();
    const repIdToKey = new Map<string, string>();

    for (const item of uncachedItems) {
      const key = itemKeyMap.get(item.id)!;
      const group = keyToDuplicateItems.get(key);
      if (group) {
        group.push(item);
      } else {
        keyToDuplicateItems.set(key, [item]);
        uniqueItems.push(item);
        repIdToKey.set(item.id, key);
      }
    }

    // 4. Chunk unique items (progressive 3 -> 10 when enabled)
    const adapter = this.adapterResolver(provider);
    const chunks = chunkTranslationItems(
      uniqueItems,
      MAX_ITEMS_PER_BATCH,
      MAX_CHARS_PER_BATCH,
      progressive ? FIRST_BATCH_MAX_ITEMS : undefined,
    );
    let latestBudget = preBudget;

    // Sequential when propagating sliding context across multiple internal chunks OR on free tier
    const maxParallel =
      settings.subscriptionPlan === 'gemini-free' || chunks.length > 1
        ? 1
        : this.adaptiveConcurrency;

    let rollingContext: ContextPair[] = (priorContext ?? []).slice(-2);
    let cursor = 0;

    const emitForRepresentative = (repId: string, translatedText: string) => {
      const key = repIdToKey.get(repId);
      const group = key ? keyToDuplicateItems.get(key) : undefined;
      if (!group) return;
      for (const dup of group) {
        const resItem: TranslationResultItem = {
          id: dup.id,
          translatedText,
          fromCache: false,
        };
        resultsMap.set(dup.id, resItem);
        onItemTranslated?.(resItem);
      }
    };

    const workers = Array.from({ length: Math.min(maxParallel, chunks.length) }, async () => {
      while (cursor < chunks.length) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const chunk = chunks[cursor++];
        if (!chunk) break;

        const midBudget = await this.budgetGuard.check(settings);
        if (!midBudget.allowed) {
          throw new ProviderError(
            'BUDGET_EXCEEDED',
            `Monthly budget limit ($${midBudget.limitUsd.toFixed(2)}) reached.`,
          );
        }

        const chunkById = new Map(chunk.map((c) => [c.id, c]));

        const translatedMap = await this.translateChunkWithRetry({
          adapter,
          apiKey,
          model,
          chunk,
          targetLang,
          stylePreset,
          pageTitle,
          priorContext: rollingContext,
          settings,
          signal,
          onPartialItem: onItemTranslated
            ? (id, rawTranslated) => {
                const srcItem = chunkById.get(id);
                if (!srcItem) return;
                const san = sanitizeTranslatedMarkup(srcItem.text, rawTranslated);
                // Stream immediately if clean; defective items wait for surgical auto-repair
                if (
                  san.sanitizedOk &&
                  !hasForeignScriptLeak(srcItem.text, san.sanitizedText, targetLang)
                ) {
                  emitForRepresentative(id, san.sanitizedText);
                }
              }
            : undefined,
          onBudgetUpdated: (b) => {
            latestBudget = b;
          },
        });

        const toCache: Array<{ key: string; translatedText: string }> = [];
        for (const rep of chunk) {
          const translatedText = translatedMap[rep.id];
          if (translatedText !== undefined) {
            emitForRepresentative(rep.id, translatedText);
            const key = repIdToKey.get(rep.id);
            if (key) {
              toCache.push({ key, translatedText });
            }
          }
        }
        if (toCache.length > 0) {
          await this.cache.setMany(toCache);
        }

        // Advance rolling read-only sliding context (last 2 clean pairs, tags stripped)
        const nextTail = chunk
          .slice(-2)
          .map((rep) => ({
            source: stripMarkupTokens(rep.text),
            translation: stripMarkupTokens(translatedMap[rep.id] ?? ''),
          }))
          .filter((pair) => pair.source.length > 0 && pair.translation.length > 0);
        if (nextTail.length > 0) {
          rollingContext = nextTail;
        }
      }
    });

    await Promise.all(workers);

    const orderedResults: TranslationResultItem[] = [];
    for (const item of items) {
      const res = resultsMap.get(item.id);
      if (res) orderedResults.push(res);
    }

    return {
      results: orderedResults,
      budget: latestBudget,
    };
  }

  /**
   * 1-Click Quality Polish: upgrades a single already-translated paragraph using the
   * provider's flagship Quality model and updates the local cache with the refined result.
   */
  async polishParagraph(req: PolishParagraphRequest): Promise<PolishParagraphOutcome> {
    const {
      blockId,
      sourceText,
      draftText,
      targetLang,
      stylePreset,
      pageTitle,
      priorContext,
      settings,
      signal,
    } = req;
    const provider = settings.provider;
    const apiKey = getActiveApiKey(settings);

    if (!provider || !apiKey) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    const preBudget = await this.budgetGuard.check(settings);
    if (!preBudget.allowed) {
      throw new ProviderError(
        'BUDGET_EXCEEDED',
        `Monthly budget limit ($${preBudget.limitUsd.toFixed(2)}) reached.`,
      );
    }

    // Always use the provider's Quality tier model for 1-click polish
    const qualityModel = DEFAULT_MODELS[provider].quality;
    const activeModel = resolveModelId(provider, settings.qualityTier, settings.customModelOverrides);
    const adapter = this.adapterResolver(provider);

    const res = await adapter.translateBatch({
      apiKey,
      model: qualityModel,
      items: [{ id: blockId, text: sourceText }],
      targetLang,
      stylePreset,
      customStyleInstruction: settings.customStyleInstruction,
      systemPromptOverride: buildPolishSystemPrompt(
        targetLang,
        stylePreset,
        settings.customStyleInstruction,
      ),
      userPromptOverride: buildPolishUserPrompt({
        id: blockId,
        sourceText,
        draftText,
        pageTitle,
        priorContext,
      }),
      signal,
    });

    const { budget } = await this.budgetGuard.recordUsage({
      provider,
      modelId: res.model,
      usage: res.usage,
      settings,
    });

    const rawPolished = res.translations[blockId] ?? draftText;
    const sanitized = sanitizeTranslatedMarkup(sourceText, rawPolished);
    const finalText = sanitized.sanitizedOk ? sanitized.sanitizedText : draftText;

    // Persist polished result into active cache slot so revisits keep the refined prose
    const cacheKey = await buildCacheKey({
      text: sourceText,
      targetLang,
      stylePreset,
      customStyleInstruction: settings.customStyleInstruction,
      provider,
      modelTier: settings.qualityTier,
      modelId: activeModel,
    });
    await this.cache.setMany([{ key: cacheKey, translatedText: finalText }]);

    return {
      translatedText: finalText,
      model: res.model,
      budget,
    };
  }

  private async translateChunkWithRetry(params: {
    adapter: ProviderAdapter;
    apiKey: string;
    model: string;
    chunk: TranslationItem[];
    targetLang: TargetLanguage;
    stylePreset: StylePresetId;
    pageTitle?: string;
    priorContext?: ContextPair[];
    settings: ExtensionSettings;
    signal?: AbortSignal;
    onPartialItem?: (id: string, translatedText: string) => void;
    onBudgetUpdated: (budget: BudgetCheckResult) => void;
  }): Promise<Record<string, string>> {
    const {
      adapter,
      apiKey,
      model,
      chunk,
      targetLang,
      stylePreset,
      pageTitle,
      priorContext,
      settings,
      signal,
      onPartialItem,
      onBudgetUpdated,
    } = params;

    let lastError: unknown;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await adapter.translateBatch({
          apiKey,
          model,
          items: chunk,
          targetLang,
          stylePreset,
          customStyleInstruction: settings.customStyleInstruction,
          pageTitle,
          priorContext,
          onPartialItem,
          signal,
        });

        const { budget } = await this.budgetGuard.recordUsage({
          provider: adapter.id,
          modelId: res.model,
          usage: res.usage,
          settings,
        });
        onBudgetUpdated(budget);

        if (this.adaptiveConcurrency < 3 && settings.subscriptionPlan !== 'gemini-free') {
          this.adaptiveConcurrency = Math.min(3, this.adaptiveConcurrency + 1);
        }

        // Apply 0-cost client tag sanitizer & detect genuinely defective items (missing tags / script leaks / omissions)
        const sanitizedMap: Record<string, string> = {};
        const defectiveItems: TranslationItem[] = [];

        for (const item of chunk) {
          const rawOut = res.translations[item.id];
          if (rawOut === undefined || rawOut.trim().length === 0) {
            defectiveItems.push(item);
            continue;
          }
          const san = sanitizeTranslatedMarkup(item.text, rawOut);
          sanitizedMap[item.id] = san.sanitizedText;

          if (!san.sanitizedOk || hasForeignScriptLeak(item.text, san.sanitizedText, targetLang)) {
            defectiveItems.push(item);
          }
        }

        // Surgical single-item repair ONLY for omitted items, dropped required tags, or foreign script leaks
        if (defectiveItems.length > 0) {
          for (const single of defectiveItems) {
            try {
              const singleRes = await adapter.translateBatch({
                apiKey,
                model,
                items: [single],
                targetLang,
                stylePreset,
                customStyleInstruction: [
                  settings.customStyleInstruction?.trim(),
                  'CRITICAL: Preserve EVERY exact <tN>/</tN>/<cN/> inline tag from the input and output pure target-language script with zero foreign character glitches.',
                ]
                  .filter(Boolean)
                  .join(' '),
                pageTitle,
                priorContext,
                signal,
              });
              const { budget: singleBudget } = await this.budgetGuard.recordUsage({
                provider: adapter.id,
                modelId: singleRes.model,
                usage: singleRes.usage,
                settings,
              });
              onBudgetUpdated(singleBudget);
              const repairedRaw = singleRes.translations[single.id];
              if (repairedRaw !== undefined && repairedRaw.trim().length > 0) {
                const repairedSan = sanitizeTranslatedMarkup(single.text, repairedRaw);
                sanitizedMap[single.id] = repairedSan.sanitizedText;
              }
            } catch {
              // Keep best-effort sanitized translation if repair call fails
            }
          }
        }

        return sanitizedMap;
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err;

        if (err instanceof ProviderError) {
          if (err.code === 'RATE_LIMITED') {
            this.adaptiveConcurrency = 1;
            if (attempt < MAX_RETRIES) {
              const backoff = (err.retryAfterMs ?? 2_000) * Math.pow(1.6, attempt);
              await sleep(Math.min(backoff, 20_000), signal);
              continue;
            }
          } else if (err.code === 'PARSE_ERROR' && chunk.length > 1 && attempt === 0) {
            const mid = Math.ceil(chunk.length / 2);
            const left = await this.translateChunkWithRetry({
              ...params,
              chunk: chunk.slice(0, mid),
            });
            const right = await this.translateChunkWithRetry({
              ...params,
              chunk: chunk.slice(mid),
            });
            return { ...left, ...right };
          } else if (err.code === 'NETWORK' && attempt < 2) {
            await sleep(1_200 * (attempt + 1), signal);
            continue;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    throw lastError;
  }
}
