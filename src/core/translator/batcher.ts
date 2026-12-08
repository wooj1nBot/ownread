import type { BudgetGuard } from '../budget/budget-guard';
import { buildCacheKey, type TranslationCache } from '../cache/translation-cache';
import {
  DEFAULT_MODELS,
  estimateSavedCostForChars,
  getProviderAdapter,
  isLocalEndpointUrl,
  resolveModelId,
  type ProviderAdapter,
} from '../providers';
import { getProviderApiKey, isProviderConfigured } from '../storage/settings';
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
import {
  buildEffectiveStyleInstruction,
  buildExplainSystemPrompt,
  buildExplainUserPrompt,
  buildPolishSystemPrompt,
  buildPolishUserPrompt,
  buildSummarySystemPrompt,
  buildSummaryUserPrompt,
} from './presets';

const FIRST_BATCH_MAX_ITEMS = 3;
const MAX_ITEMS_PER_BATCH = 10;
const MAX_CHARS_PER_BATCH = 3_200;
const MAX_RETRIES = 3;
const FALLBACK_PROVIDER_ORDER: ProviderId[] = ['gemini', 'openai', 'anthropic', 'custom'];

export interface BatchTranslateRequest {
  items: TranslationItem[];
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  pageTitle?: string;
  pageDomain?: string;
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
  fallbackProvider?: ProviderId;
}

export interface PolishParagraphRequest {
  blockId: string;
  sourceText: string;
  draftText: string;
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  pageTitle?: string;
  pageDomain?: string;
  priorContext?: ContextPair[];
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface PolishParagraphOutcome {
  translatedText: string;
  model: string;
  budget: BudgetCheckResult;
  fallbackProvider?: ProviderId;
}

export interface ExplainSelectionRequest {
  text: string;
  translatedText?: string;
  targetLang: TargetLanguage;
  pageTitle?: string;
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface ExplainSelectionOutcome {
  explanation: string;
  fromCache: boolean;
  budget: BudgetCheckResult;
  fallbackProvider?: ProviderId;
}

export interface SummarizePageRequest {
  title?: string;
  content: string;
  targetLang: TargetLanguage;
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface SummarizePageOutcome {
  summary: string;
  fromCache: boolean;
  budget: BudgetCheckResult;
  fallbackProvider?: ProviderId;
}

interface ProviderExecutionTarget {
  provider: ProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

function isFreeTarget(
  target: ProviderExecutionTarget,
  settings: ExtensionSettings,
): boolean {
  return (
    (target.provider === 'gemini' && settings.subscriptionPlan === 'gemini-free') ||
    (target.provider === 'custom' && isLocalEndpointUrl(target.baseUrl))
  );
}

function isFallbackEligibleError(err: unknown): boolean {
  if (!(err instanceof ProviderError)) return false;
  return (
    err.code === 'RATE_LIMITED' ||
    err.code === 'QUOTA_EXCEEDED' ||
    err.code === 'NETWORK' ||
    err.code === 'MODEL_NOT_FOUND'
  );
}

function buildProviderTarget(
  settings: ExtensionSettings,
  provider: ProviderId,
  forceQualityTier = false,
): ProviderExecutionTarget | null {
  if (!isProviderConfigured(settings, provider)) return null;
  const apiKey = getProviderApiKey(settings, provider);
  if (apiKey === null) return null;

  const model =
    forceQualityTier && provider !== 'custom'
      ? DEFAULT_MODELS[provider].quality
      : resolveModelId(
          provider,
          settings.qualityTier,
          settings.customModelOverrides,
          settings.customEndpoint?.model,
        );

  return {
    provider,
    apiKey,
    model,
    baseUrl: provider === 'custom' ? settings.customEndpoint?.baseUrl : undefined,
  };
}

export function getExecutionChain(
  settings: ExtensionSettings,
  forceQualityTier = false,
): ProviderExecutionTarget[] {
  const primary = settings.provider;
  if (!primary) return [];

  const primaryTarget = buildProviderTarget(settings, primary, forceQualityTier);
  if (!primaryTarget) return [];

  const chain: ProviderExecutionTarget[] = [primaryTarget];
  // Privacy guard: local LLM endpoints (Ollama / LM Studio) must never silently
  // fail over to cloud APIs even when automatic provider fallback is enabled.
  const isLocalPrimary = primary === 'custom' && isLocalEndpointUrl(primaryTarget.baseUrl);
  if (settings.enableProviderFallback && !isLocalPrimary) {
    for (const candidate of FALLBACK_PROVIDER_ORDER) {
      if (candidate === primary) continue;
      const target = buildProviderTarget(settings, candidate, forceQualityTier);
      if (target) chain.push(target);
    }
  }
  return chain;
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
      pageDomain,
      priorContext,
      progressive,
      onItemTranslated,
      signal,
    } = req;

    const chain = getExecutionChain(settings);
    const primaryTarget = chain[0];
    if (!primaryTarget) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    if (items.length === 0) {
      const budget = await this.budgetGuard.check(settings);
      return { results: [], budget };
    }

    const effectiveStyleInstruction = buildEffectiveStyleInstruction(
      settings.customStyleInstruction,
      settings.glossary,
      pageDomain,
    );

    // 1. Lookup cache using concrete modelId + active glossary instruction (+ custom baseUrl)
    const cacheKeys = await Promise.all(
      items.map((item) =>
        buildCacheKey({
          text: item.text,
          targetLang,
          stylePreset,
          customStyleInstruction: effectiveStyleInstruction,
          provider: primaryTarget.provider,
          modelTier: settings.qualityTier,
          modelId: primaryTarget.model,
          baseUrl: primaryTarget.baseUrl,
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
      const savedUsd = isFreeTarget(primaryTarget, settings)
        ? 0
        : estimateSavedCostForChars(cachedChars, primaryTarget.provider, settings.qualityTier);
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

    // 2. Enforce monthly budget cap BEFORE calling paid API (free local/Gemini Free targets bypass cap)
    const preBudget = await this.ensureTargetBudget(primaryTarget, settings);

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
    const chunks = chunkTranslationItems(
      uniqueItems,
      MAX_ITEMS_PER_BATCH,
      MAX_CHARS_PER_BATCH,
      progressive ? FIRST_BATCH_MAX_ITEMS : undefined,
    );
    let latestBudget = preBudget;
    let usedFallbackProvider: ProviderId | undefined;

    const maxParallel =
      settings.subscriptionPlan === 'gemini-free' ||
      primaryTarget.provider === 'custom' ||
      chunks.length > 1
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

        await this.ensureTargetBudget(primaryTarget, settings);

        const chunkById = new Map(chunk.map((c) => [c.id, c]));
        const streamedCleanMap = new Map<string, string>();

        const { translations: translatedMap, providerUsed, defectiveIds } =
          await this.translateChunkWithFallback({
            chain,
            chunk,
            targetLang,
            stylePreset,
            effectiveStyleInstruction,
            pageTitle,
            priorContext: rollingContext,
            settings,
            signal,
            onPartialItem: onItemTranslated
              ? (id, rawTranslated) => {
                  const srcItem = chunkById.get(id);
                  if (!srcItem) return;
                  const san = sanitizeTranslatedMarkup(srcItem.text, rawTranslated);
                  if (
                    san.sanitizedOk &&
                    !hasForeignScriptLeak(srcItem.text, san.sanitizedText, targetLang)
                  ) {
                    streamedCleanMap.set(id, san.sanitizedText);
                    emitForRepresentative(id, san.sanitizedText);
                  }
                }
              : undefined,
            onBudgetUpdated: (b) => {
              latestBudget = b;
            },
          });

        if (providerUsed !== primaryTarget.provider) {
          usedFallbackProvider = providerUsed;
        }

        const toCache: Array<{ key: string; translatedText: string }> = [];
        for (const rep of chunk) {
          const translatedText = translatedMap[rep.id];
          if (translatedText !== undefined) {
            if (streamedCleanMap.get(rep.id) !== translatedText) {
              emitForRepresentative(rep.id, translatedText);
            }
            const key = repIdToKey.get(rep.id);
            if (key && providerUsed === primaryTarget.provider && !defectiveIds.has(rep.id)) {
              toCache.push({ key, translatedText });
            }
          }
        }
        if (toCache.length > 0) {
          await this.cache.setMany(toCache);
        }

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
      fallbackProvider: usedFallbackProvider,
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
      pageDomain,
      priorContext,
      settings,
      signal,
    } = req;

    const qualityChain = getExecutionChain(settings, true);
    const primaryActive = getExecutionChain(settings, false)[0];
    if (qualityChain.length === 0 || !primaryActive) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    await this.ensureTargetBudget(qualityChain[0]!, settings);

    const effectiveStyleInstruction = buildEffectiveStyleInstruction(
      settings.customStyleInstruction,
      settings.glossary,
      pageDomain,
    );

    let lastErr: unknown;
    for (let idx = 0; idx < qualityChain.length; idx++) {
      const target = qualityChain[idx]!;
      if (idx > 0) {
        await this.ensureTargetBudget(target, settings);
      }
      const adapter = this.adapterResolver(target.provider);
      try {
        const res = await this.executeSingleCallWithRetry(
          () =>
            adapter.translateBatch({
              apiKey: target.apiKey,
              model: target.model,
              baseUrl: target.baseUrl,
              items: [{ id: blockId, text: sourceText }],
              targetLang,
              stylePreset,
              customStyleInstruction: effectiveStyleInstruction,
              systemPromptOverride: buildPolishSystemPrompt(
                targetLang,
                stylePreset,
                effectiveStyleInstruction,
              ),
              userPromptOverride: buildPolishUserPrompt({
                id: blockId,
                sourceText,
                draftText,
                pageTitle,
                priorContext,
              }),
              signal,
            }),
          idx < qualityChain.length - 1 ? 0 : 1,
          signal,
        );

        const { budget } = await this.budgetGuard.recordUsage({
          provider: target.provider,
          modelId: res.model,
          usage: res.usage,
          settings,
        });

        const rawPolished = res.translations[blockId] ?? draftText;
        const sanitized = sanitizeTranslatedMarkup(sourceText, rawPolished);
        const finalText = sanitized.sanitizedOk ? sanitized.sanitizedText : draftText;

        if (target.provider === primaryActive.provider && sanitized.sanitizedOk) {
          const cacheKey = await buildCacheKey({
            text: sourceText,
            targetLang,
            stylePreset,
            customStyleInstruction: effectiveStyleInstruction,
            provider: primaryActive.provider,
            modelTier: settings.qualityTier,
            modelId: primaryActive.model,
            baseUrl: primaryActive.baseUrl,
          });
          await this.cache.setMany([{ key: cacheKey, translatedText: finalText }]);
        }

        return {
          translatedText: finalText,
          model: res.model,
          budget,
          fallbackProvider:
            target.provider !== primaryActive.provider ? target.provider : undefined,
        };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastErr = err;
        if (idx < qualityChain.length - 1 && isFallbackEligibleError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastErr;
  }

  /**
   * 1-Click Selection Explainer: provides a concise nuance, idiom, and jargon breakdown
   * for a highlighted phrase, cached locally under a dedicated explain namespace.
   */
  async explainSelection(req: ExplainSelectionRequest): Promise<ExplainSelectionOutcome> {
    const { text, translatedText, targetLang, pageTitle, settings, signal } = req;
    const cleanText = text.trim();
    if (!cleanText) {
      throw new ProviderError('UNKNOWN', 'Empty text for explanation.');
    }

    const chain = getExecutionChain(settings);
    const primary = chain[0];

    if (!primary) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    const cleanTitle = (pageTitle ?? '').trim().slice(0, 140);
    const cacheKey = await buildCacheKey({
      text: cleanText,
      targetLang,
      stylePreset: 'natural',
      customStyleInstruction: `__ownread_explain_v1__:${cleanTitle}`,
      provider: primary.provider,
      modelTier: settings.qualityTier,
      modelId: primary.model,
      baseUrl: primary.baseUrl,
    });

    const cachedHits = await this.cache.getMany([cacheKey]);
    const hit = cachedHits.get(cacheKey);
    if (hit !== undefined) {
      const savedUsd = isFreeTarget(primary, settings)
        ? 0
        : estimateSavedCostForChars(cleanText.length, primary.provider, settings.qualityTier);
      await this.budgetGuard.recordCacheHits({
        hitCount: 1,
        estimatedSavedUsd: savedUsd,
        settings,
      });
      const budget = await this.budgetGuard.check(settings);
      return { explanation: hit, fromCache: true, budget };
    }

    await this.ensureTargetBudget(primary, settings);

    let lastErr: unknown;
    for (let idx = 0; idx < chain.length; idx++) {
      const target = chain[idx]!;
      if (idx > 0) {
        await this.ensureTargetBudget(target, settings);
      }
      const adapter = this.adapterResolver(target.provider);
      try {
        const res = await this.executeSingleCallWithRetry(
          () =>
            adapter.translateBatch({
              apiKey: target.apiKey,
              model: target.model,
              baseUrl: target.baseUrl,
              items: [{ id: 'exp', text: cleanText }],
              targetLang,
              stylePreset: 'natural',
              systemPromptOverride: buildExplainSystemPrompt(targetLang),
              userPromptOverride: buildExplainUserPrompt({
                text: cleanText,
                translatedText,
                pageTitle: cleanTitle,
              }),
              signal,
            }),
          idx < chain.length - 1 ? 0 : 1,
          signal,
        );

        const { budget } = await this.budgetGuard.recordUsage({
          provider: target.provider,
          modelId: res.model,
          usage: res.usage,
          settings,
        });

        const explanation = (res.translations.exp ?? '').trim();
        if (!explanation) {
          throw new ProviderError('PARSE_ERROR', 'Model returned an empty explanation.');
        }

        if (target.provider === primary.provider) {
          await this.cache.setMany([{ key: cacheKey, translatedText: explanation }]);
        }
        return {
          explanation,
          fromCache: false,
          budget,
          fallbackProvider: target.provider !== primary.provider ? target.provider : undefined,
        };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastErr = err;
        if (idx < chain.length - 1 && isFallbackEligibleError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastErr;
  }

  /**
   * 1-Click Webpage TL;DR Summarizer: condenses the page's main body into a 1-line overview
   * + 3–5 bullet takeaways in the user's target language, cached locally for instant reopen.
   */
  async summarizePage(req: SummarizePageRequest): Promise<SummarizePageOutcome> {
    const { title, content, targetLang, settings, signal } = req;
    const chain = getExecutionChain(settings);
    const primary = chain[0];

    if (!primary) {
      throw new ProviderError(
        'NO_PROVIDER',
        'No AI provider or API key is configured. Please finish the 1-minute setup first.',
      );
    }

    const cleanContent = content.trim().slice(0, 10_000);
    if (cleanContent.length < 40) {
      throw new ProviderError('UNKNOWN', 'SUMMARY_TOO_SHORT');
    }

    const cacheKey = await buildCacheKey({
      text: `${title ?? ''}\n${cleanContent}`,
      targetLang,
      stylePreset: 'concise',
      customStyleInstruction: '__ownread_summary_v1__',
      provider: primary.provider,
      modelTier: settings.qualityTier,
      modelId: primary.model,
      baseUrl: primary.baseUrl,
    });

    const cachedHits = await this.cache.getMany([cacheKey]);
    const hit = cachedHits.get(cacheKey);
    if (hit !== undefined) {
      const savedUsd = isFreeTarget(primary, settings)
        ? 0
        : estimateSavedCostForChars(cleanContent.length, primary.provider, settings.qualityTier);
      await this.budgetGuard.recordCacheHits({
        hitCount: 1,
        estimatedSavedUsd: savedUsd,
        settings,
      });
      const budget = await this.budgetGuard.check(settings);
      return { summary: hit, fromCache: true, budget };
    }

    await this.ensureTargetBudget(primary, settings);

    let lastErr: unknown;
    for (let idx = 0; idx < chain.length; idx++) {
      const target = chain[idx]!;
      if (idx > 0) {
        await this.ensureTargetBudget(target, settings);
      }
      const adapter = this.adapterResolver(target.provider);
      try {
        const res = await this.executeSingleCallWithRetry(
          () =>
            adapter.translateBatch({
              apiKey: target.apiKey,
              model: target.model,
              baseUrl: target.baseUrl,
              items: [{ id: 'sum', text: cleanContent }],
              targetLang,
              stylePreset: 'concise',
              systemPromptOverride: buildSummarySystemPrompt(targetLang),
              userPromptOverride: buildSummaryUserPrompt({ title, content: cleanContent }),
              signal,
            }),
          idx < chain.length - 1 ? 0 : 1,
          signal,
        );

        const { budget } = await this.budgetGuard.recordUsage({
          provider: target.provider,
          modelId: res.model,
          usage: res.usage,
          settings,
        });

        const summary = (res.translations.sum ?? '').trim();
        if (!summary) {
          throw new ProviderError('PARSE_ERROR', 'Model returned an empty summary.');
        }

        if (target.provider === primary.provider) {
          await this.cache.setMany([{ key: cacheKey, translatedText: summary }]);
        }
        return {
          summary,
          fromCache: false,
          budget,
          fallbackProvider: target.provider !== primary.provider ? target.provider : undefined,
        };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastErr = err;
        if (idx < chain.length - 1 && isFallbackEligibleError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastErr;
  }

  private async ensureTargetBudget(
    target: ProviderExecutionTarget,
    settings: ExtensionSettings,
  ): Promise<BudgetCheckResult> {
    const budget = await this.budgetGuard.check(settings);
    if (!isFreeTarget(target, settings) && !budget.allowed) {
      throw new ProviderError(
        'BUDGET_EXCEEDED',
        `Monthly budget limit ($${budget.limitUsd.toFixed(2)}) reached.`,
      );
    }
    return budget;
  }

  private async executeSingleCallWithRetry<T>(
    run: () => Promise<T>,
    maxRetries: number,
    signal?: AbortSignal,
  ): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await run();
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastErr = err;
        if (attempt < maxRetries && err instanceof ProviderError) {
          if (err.code === 'RATE_LIMITED') {
            await sleep(Math.min(err.retryAfterMs ?? 2_000, 10_000), signal);
            continue;
          }
          if (err.code === 'NETWORK') {
            await sleep(1_200 * (attempt + 1), signal);
            continue;
          }
        }
        throw err;
      }
    }
    throw lastErr;
  }

  private async translateChunkWithFallback(params: {
    chain: ProviderExecutionTarget[];
    chunk: TranslationItem[];
    targetLang: TargetLanguage;
    stylePreset: StylePresetId;
    effectiveStyleInstruction: string;
    pageTitle?: string;
    priorContext?: ContextPair[];
    settings: ExtensionSettings;
    signal?: AbortSignal;
    onPartialItem?: (id: string, translatedText: string) => void;
    onBudgetUpdated: (budget: BudgetCheckResult) => void;
  }): Promise<{
    translations: Record<string, string>;
    providerUsed: ProviderId;
    defectiveIds: Set<string>;
  }> {
    let lastError: unknown;

    for (let idx = 0; idx < params.chain.length; idx++) {
      const target = params.chain[idx]!;
      if (idx > 0) {
        await this.ensureTargetBudget(target, params.settings);
      }
      const adapter = this.adapterResolver(target.provider);
      // When a fallback backup provider is available, fail over faster on 429 instead of sleeping 3 times
      const maxRetriesForTarget = idx < params.chain.length - 1 ? 1 : MAX_RETRIES;

      try {
        const { translations, defectiveIds } = await this.translateChunkWithRetry({
          adapter,
          target,
          chunk: params.chunk,
          targetLang: params.targetLang,
          stylePreset: params.stylePreset,
          effectiveStyleInstruction: params.effectiveStyleInstruction,
          pageTitle: params.pageTitle,
          priorContext: params.priorContext,
          settings: params.settings,
          signal: params.signal,
          maxRetries: maxRetriesForTarget,
          onPartialItem: params.onPartialItem,
          onBudgetUpdated: params.onBudgetUpdated,
        });
        return { translations, providerUsed: target.provider, defectiveIds };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err;
        if (idx < params.chain.length - 1 && isFallbackEligibleError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  private async translateChunkWithRetry(params: {
    adapter: ProviderAdapter;
    target: ProviderExecutionTarget;
    chunk: TranslationItem[];
    targetLang: TargetLanguage;
    stylePreset: StylePresetId;
    effectiveStyleInstruction: string;
    pageTitle?: string;
    priorContext?: ContextPair[];
    settings: ExtensionSettings;
    signal?: AbortSignal;
    maxRetries?: number;
    onPartialItem?: (id: string, translatedText: string) => void;
    onBudgetUpdated: (budget: BudgetCheckResult) => void;
  }): Promise<{ translations: Record<string, string>; defectiveIds: Set<string> }> {
    const {
      adapter,
      target,
      chunk,
      targetLang,
      stylePreset,
      effectiveStyleInstruction,
      pageTitle,
      priorContext,
      settings,
      signal,
      onPartialItem,
      onBudgetUpdated,
    } = params;
    const { apiKey, model, baseUrl } = target;
    const retryLimit = params.maxRetries ?? MAX_RETRIES;

    let lastError: unknown;

    for (let attempt = 0; attempt <= retryLimit; attempt++) {
      try {
        const res = await adapter.translateBatch({
          apiKey,
          model,
          baseUrl,
          items: chunk,
          targetLang,
          stylePreset,
          customStyleInstruction: effectiveStyleInstruction,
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

        const sanitizedMap: Record<string, string> = {};
        const defectiveItems: TranslationItem[] = [];
        const stillDefectiveIds = new Set<string>();

        for (const item of chunk) {
          const rawOut = res.translations[item.id];
          if (rawOut === undefined || rawOut.trim().length === 0) {
            defectiveItems.push(item);
            stillDefectiveIds.add(item.id);
            continue;
          }
          const san = sanitizeTranslatedMarkup(item.text, rawOut);
          sanitizedMap[item.id] = san.sanitizedText;

          if (!san.sanitizedOk || hasForeignScriptLeak(item.text, san.sanitizedText, targetLang)) {
            defectiveItems.push(item);
            stillDefectiveIds.add(item.id);
          }
        }

        if (defectiveItems.length > 0) {
          for (const single of defectiveItems) {
            if (signal?.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            if (!isFreeTarget(target, settings)) {
              const repairBudget = await this.budgetGuard.check(settings);
              if (!repairBudget.allowed) {
                break;
              }
            }
            try {
              const singleRes = await adapter.translateBatch({
                apiKey,
                model,
                baseUrl,
                items: [single],
                targetLang,
                stylePreset,
                customStyleInstruction: [
                  effectiveStyleInstruction,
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
                const repairedClean =
                  repairedSan.sanitizedOk &&
                  !hasForeignScriptLeak(single.text, repairedSan.sanitizedText, targetLang);
                if (repairedClean) {
                  sanitizedMap[single.id] = repairedSan.sanitizedText;
                  stillDefectiveIds.delete(single.id);
                } else if (!sanitizedMap[single.id]) {
                  sanitizedMap[single.id] = repairedSan.sanitizedText;
                }
              }
            } catch (repairErr) {
              if ((repairErr as Error).name === 'AbortError') throw repairErr;
              // Keep best-effort sanitized translation if repair call fails
            }
          }
        }

        return { translations: sanitizedMap, defectiveIds: stillDefectiveIds };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err;

        if (err instanceof ProviderError) {
          if (err.code === 'RATE_LIMITED') {
            this.adaptiveConcurrency = 1;
            if (attempt < retryLimit) {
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
            if (signal?.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            await this.ensureTargetBudget(target, settings);
            const right = await this.translateChunkWithRetry({
              ...params,
              chunk: chunk.slice(mid),
            });
            const mergedDefects = new Set<string>([...left.defectiveIds, ...right.defectiveIds]);
            return {
              translations: { ...left.translations, ...right.translations },
              defectiveIds: mergedDefects,
            };
          } else if (err.code === 'NETWORK' && attempt < Math.min(2, retryLimit)) {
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
