import { DEFAULT_MODELS, estimateCostUsd } from '../../src/core/providers/pricing';
import {
  buildBatchUserPrompt,
  buildTranslationSystemPrompt,
  parseBatchTranslationResponse,
} from '../../src/core/translator/presets';
import type { ProviderId, TargetLanguage, TokenUsage, TranslationItem } from '../../src/core/types';
import type { BenchmarkArticle } from '../datasets/articles';
import {
  buildCompactSystemPrompt,
  buildCompactUserPrompt,
  parseCompactBatchResponse,
} from './compact-format';
import {
  checkPlaceholdersPreserved,
  evaluateParagraphQe,
  extractPlaceholderSignature,
  selectDefectOnlyBatch,
  selectEscalationBatch,
  type QeAssessment,
} from './qe-gate';
import { callRawLlm } from './raw-client';
import { formatBriefPrefix, runPageScout, type DocumentBrief } from './scout';

export type StrategyId =
  | 'S0_baseline_fast'
  | 'S1_baseline_quality'
  | 'S2_scout_glossary'
  | 'S3_cascade_qe'
  | 'S4_compact_format'
  | 'S5_compact_repair';

export const ALL_STRATEGIES: StrategyId[] = [
  'S0_baseline_fast',
  'S1_baseline_quality',
  'S2_scout_glossary',
  'S3_cascade_qe',
  'S4_compact_format',
  'S5_compact_repair',
];

export const STRATEGY_LABELS: Record<StrategyId, string> = {
  S0_baseline_fast: 'S0: Baseline (Fast)',
  S1_baseline_quality: 'S1: Baseline (Quality)',
  S2_scout_glossary: 'S2: Scout + Glossary (Fast)',
  S3_cascade_qe: 'S3: Scout + QE Cascade',
  S4_compact_format: 'S4: Scout + Compact Output',
  S5_compact_repair: 'S5: Compact + Self-Repair (Fast)',
};

export interface StrategyRunMetrics {
  strategy: StrategyId;
  provider: ProviderId;
  articleId: string;
  fastModel: string;
  qualityModel: string;
  apiCalls: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  totalCostUsd: number;
  scoutCostUsd: number;
  escalationCostUsd: number;
  totalLatencyMs: number;
  firstBatchLatencyMs: number;
  placeholderIntegrityPct: number;
  glossaryCompliancePct: number | null;
  escalatedCount: number;
  totalParagraphs: number;
  escalatedIds: string[];
  compactFallbackCount: number;
  translations: Record<string, string>;
  brief?: DocumentBrief;
  qeAssessments?: QeAssessment[];
}

const BATCH_SIZE = 5;

function splitBatches<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function addUsage(acc: TokenUsage, delta: TokenUsage): void {
  acc.inputTokens += delta.inputTokens;
  acc.outputTokens += delta.outputTokens;
  acc.cachedTokens = (acc.cachedTokens ?? 0) + (delta.cachedTokens ?? 0);
}

async function runJsonBatches(params: {
  provider: ProviderId;
  apiKey: string;
  model: string;
  items: TranslationItem[];
  systemPrompt: string;
  dryRun?: boolean;
}): Promise<{
  translations: Record<string, string>;
  usage: TokenUsage;
  costUsd: number;
  totalLatencyMs: number;
  firstBatchLatencyMs: number;
  apiCalls: number;
}> {
  const batches = splitBatches(params.items, BATCH_SIZE);
  const translations: Record<string, string> = {};
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  let totalLatencyMs = 0;
  let firstBatchLatencyMs = 0;
  let apiCalls = 0;

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i]!;
    const res = await callRawLlm({
      provider: params.provider,
      apiKey: params.apiKey,
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPrompt: buildBatchUserPrompt(batch),
      jsonMode: true,
      reasoningMode: 'translation',
      dryRun: params.dryRun,
    });
    apiCalls += 1;
    addUsage(usage, res.usage);
    totalLatencyMs += res.latencyMs;
    if (i === 0) firstBatchLatencyMs = res.latencyMs;

    const parsed = parseBatchTranslationResponse(res.text, batch);
    Object.assign(translations, parsed);
  }

  return {
    translations,
    usage,
    costUsd: estimateCostUsd(params.model, usage, params.provider),
    totalLatencyMs,
    firstBatchLatencyMs,
    apiCalls,
  };
}

function computeDeterministicStats(
  article: BenchmarkArticle,
  translations: Record<string, string>,
  targetLang: TargetLanguage,
  brief?: DocumentBrief,
): { placeholderIntegrityPct: number; glossaryCompliancePct: number | null; assessments: QeAssessment[] } {
  let okPlaceholders = 0;
  let glossaryChecked = 0;
  let glossaryMatched = 0;
  const assessments: QeAssessment[] = [];

  for (const p of article.paragraphs) {
    const translated = translations[p.id] ?? '';
    if (checkPlaceholdersPreserved(p.text, translated)) {
      okPlaceholders += 1;
    }
    const qe = evaluateParagraphQe({
      id: p.id,
      source: p.text,
      translated,
      targetLang,
      brief,
      escalateComplexProse: true,
    });
    assessments.push(qe);
    glossaryChecked += qe.glossaryChecked;
    glossaryMatched += qe.glossaryMatched;
  }

  const placeholderIntegrityPct = Math.round((okPlaceholders / article.paragraphs.length) * 1000) / 10;
  const glossaryCompliancePct =
    glossaryChecked > 0 ? Math.round((glossaryMatched / glossaryChecked) * 1000) / 10 : null;

  return { placeholderIntegrityPct, glossaryCompliancePct, assessments };
}

export async function runStrategy(params: {
  strategy: StrategyId;
  provider: ProviderId;
  apiKey: string;
  article: BenchmarkArticle;
  targetLang: TargetLanguage;
  dryRun?: boolean;
}): Promise<StrategyRunMetrics> {
  const { strategy, provider, apiKey, article, targetLang, dryRun } = params;
  const fastModel = DEFAULT_MODELS[provider].fast;
  const qualityModel = DEFAULT_MODELS[provider].quality;

  if (strategy === 'S0_baseline_fast' || strategy === 'S1_baseline_quality') {
    const model = strategy === 'S0_baseline_fast' ? fastModel : qualityModel;
    const systemPrompt = buildTranslationSystemPrompt(
      targetLang,
      article.stylePreset,
      undefined,
      article.title,
    );
    const run = await runJsonBatches({
      provider,
      apiKey,
      model,
      items: article.paragraphs,
      systemPrompt,
      dryRun,
    });
    const stats = computeDeterministicStats(article, run.translations, targetLang);

    return {
      strategy,
      provider,
      articleId: article.id,
      fastModel,
      qualityModel,
      apiCalls: run.apiCalls,
      inputTokens: run.usage.inputTokens,
      cachedTokens: run.usage.cachedTokens ?? 0,
      outputTokens: run.usage.outputTokens,
      totalCostUsd: run.costUsd,
      scoutCostUsd: 0,
      escalationCostUsd: 0,
      totalLatencyMs: run.totalLatencyMs,
      firstBatchLatencyMs: run.firstBatchLatencyMs,
      placeholderIntegrityPct: stats.placeholderIntegrityPct,
      glossaryCompliancePct: stats.glossaryCompliancePct,
      escalatedCount: 0,
      totalParagraphs: article.paragraphs.length,
      escalatedIds: [],
      compactFallbackCount: 0,
      translations: run.translations,
    };
  }

  // Shared Phase 0: Page Scout (1 call on fastModel)
  const scout = await runPageScout({
    provider,
    apiKey,
    model: fastModel,
    title: article.title,
    sampleParagraphs: article.paragraphs,
    targetLang,
    dryRun,
  });
  const scoutCostUsd = estimateCostUsd(fastModel, scout.usage, provider);
  const briefPrefix = formatBriefPrefix(scout.brief);

  if (strategy === 'S4_compact_format' || strategy === 'S5_compact_repair') {
    const systemPrompt = buildCompactSystemPrompt({
      targetLang,
      stylePreset: article.stylePreset,
      briefPrefix,
    });
    const batches = splitBatches(article.paragraphs, BATCH_SIZE);
    const translations: Record<string, string> = {};
    const workerUsage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    let totalLatencyMs = scout.latencyMs;
    let firstBatchLatencyMs = scout.latencyMs;
    let apiCalls = 1;
    let compactFallbackCount = 0;

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      const res = await callRawLlm({
        provider,
        apiKey,
        model: fastModel,
        systemPrompt,
        userPrompt: buildCompactUserPrompt(batch),
        jsonMode: false,
        reasoningMode: 'translation',
        dryRun,
      });
      apiCalls += 1;
      addUsage(workerUsage, res.usage);
      totalLatencyMs += res.latencyMs;
      if (i === 0) firstBatchLatencyMs = scout.latencyMs + res.latencyMs;

      const { parsed, missingIds } = parseCompactBatchResponse(res.text, batch);
      Object.assign(translations, parsed);

      if (missingIds.length > 0) {
        compactFallbackCount += missingIds.length;
        const missingItems = batch.filter((b) => missingIds.includes(b.id));
        const fallbackPrompt = buildTranslationSystemPrompt(
          targetLang,
          article.stylePreset,
          briefPrefix,
          article.title,
        );
        const fb = await runJsonBatches({
          provider,
          apiKey,
          model: fastModel,
          items: missingItems,
          systemPrompt: fallbackPrompt,
          dryRun,
        });
        apiCalls += fb.apiCalls;
        addUsage(workerUsage, fb.usage);
        totalLatencyMs += fb.totalLatencyMs;
        Object.assign(translations, fb.translations);
      }
    }

    const workerCostUsd = estimateCostUsd(fastModel, workerUsage, provider);

    if (strategy === 'S4_compact_format') {
      const stats = computeDeterministicStats(article, translations, targetLang, scout.brief);
      return {
        strategy,
        provider,
        articleId: article.id,
        fastModel,
        qualityModel,
        apiCalls,
        inputTokens: scout.usage.inputTokens + workerUsage.inputTokens,
        cachedTokens: (scout.usage.cachedTokens ?? 0) + (workerUsage.cachedTokens ?? 0),
        outputTokens: scout.usage.outputTokens + workerUsage.outputTokens,
        totalCostUsd: Number((scoutCostUsd + workerCostUsd).toFixed(7)),
        scoutCostUsd,
        escalationCostUsd: 0,
        totalLatencyMs,
        firstBatchLatencyMs,
        placeholderIntegrityPct: stats.placeholderIntegrityPct,
        glossaryCompliancePct: stats.glossaryCompliancePct,
        escalatedCount: 0,
        totalParagraphs: article.paragraphs.length,
        escalatedIds: [],
        compactFallbackCount,
        translations,
        brief: scout.brief,
      };
    }

    // S5_compact_repair: Deterministic hard-defect gate -> surgical self-repair on Fast model (zero speculative escalation)
    const initialStats = computeDeterministicStats(article, translations, targetLang, scout.brief);
    const toEscalate = selectDefectOnlyBatch(initialStats.assessments);
    const finalTranslations = { ...translations };

    let escUsage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    let escCostUsd = 0;
    let escLatencyMs = 0;

    if (toEscalate.length > 0) {
      const postEditSystem = [
        buildCompactSystemPrompt({
          targetLang,
          stylePreset: article.stylePreset,
          briefPrefix,
        }),
        'You are REPAIRING draft translations that failed deterministic checks (exact inline tags or glossary terms).',
        'Fix every listed issue accurately while keeping natural prose. Return ONLY repaired @@<id>@@ lines.',
      ].join('\n');

      const postEditUser = toEscalate
        .map((qe) => {
          const src = article.paragraphs.find((p) => p.id === qe.id)!;
          const requiredTags = extractPlaceholderSignature(src.text);
          const tagHint =
            requiredTags.length > 0
              ? `REQUIRED_TAGS=[${requiredTags.join(' ')}]`
              : 'REQUIRED_TAGS=[NONE - use zero bracket tags]';
          return `@@${qe.id}@@ [FIX: ${qe.reasons.join(', ')}; ${tagHint}] SOURCE: ${src.text} || DRAFT: ${finalTranslations[qe.id] ?? ''}`;
        })
        .join('\n');

      const postRes = await callRawLlm({
        provider,
        apiKey,
        model: fastModel,
        systemPrompt: postEditSystem,
        userPrompt: postEditUser,
        jsonMode: false,
        reasoningMode: 'translation',
        dryRun,
      });
      apiCalls += 1;
      escUsage = postRes.usage;
      escCostUsd = estimateCostUsd(fastModel, postRes.usage, provider);
      escLatencyMs = postRes.latencyMs;

      const escItems = toEscalate.map((q) => article.paragraphs.find((p) => p.id === q.id)!);
      const { parsed: refined } = parseCompactBatchResponse(postRes.text, escItems);
      Object.assign(finalTranslations, refined);
    }

    const finalStats = computeDeterministicStats(article, finalTranslations, targetLang, scout.brief);
    return {
      strategy,
      provider,
      articleId: article.id,
      fastModel,
      qualityModel,
      apiCalls,
      inputTokens: scout.usage.inputTokens + workerUsage.inputTokens + escUsage.inputTokens,
      cachedTokens:
        (scout.usage.cachedTokens ?? 0) +
        (workerUsage.cachedTokens ?? 0) +
        (escUsage.cachedTokens ?? 0),
      outputTokens: scout.usage.outputTokens + workerUsage.outputTokens + escUsage.outputTokens,
      totalCostUsd: Number((scoutCostUsd + workerCostUsd + escCostUsd).toFixed(7)),
      scoutCostUsd,
      escalationCostUsd: escCostUsd,
      totalLatencyMs: totalLatencyMs + escLatencyMs,
      firstBatchLatencyMs,
      placeholderIntegrityPct: finalStats.placeholderIntegrityPct,
      glossaryCompliancePct: finalStats.glossaryCompliancePct,
      escalatedCount: toEscalate.length,
      totalParagraphs: article.paragraphs.length,
      escalatedIds: toEscalate.map((q) => q.id),
      compactFallbackCount,
      translations: finalTranslations,
      brief: scout.brief,
      qeAssessments: initialStats.assessments,
    };
  }

  // S2_scout_glossary & S3_cascade_qe share Scout + Cached-Prefix Fast Worker
  const briefSystemPrompt = buildTranslationSystemPrompt(
    targetLang,
    article.stylePreset,
    briefPrefix,
    article.title,
  );
  const fastRun = await runJsonBatches({
    provider,
    apiKey,
    model: fastModel,
    items: article.paragraphs,
    systemPrompt: briefSystemPrompt,
    dryRun,
  });

  if (strategy === 'S2_scout_glossary') {
    const stats = computeDeterministicStats(article, fastRun.translations, targetLang, scout.brief);
    return {
      strategy,
      provider,
      articleId: article.id,
      fastModel,
      qualityModel,
      apiCalls: 1 + fastRun.apiCalls,
      inputTokens: scout.usage.inputTokens + fastRun.usage.inputTokens,
      cachedTokens: (scout.usage.cachedTokens ?? 0) + (fastRun.usage.cachedTokens ?? 0),
      outputTokens: scout.usage.outputTokens + fastRun.usage.outputTokens,
      totalCostUsd: Number((scoutCostUsd + fastRun.costUsd).toFixed(7)),
      scoutCostUsd,
      escalationCostUsd: 0,
      totalLatencyMs: scout.latencyMs + fastRun.totalLatencyMs,
      firstBatchLatencyMs: scout.latencyMs + fastRun.firstBatchLatencyMs,
      placeholderIntegrityPct: stats.placeholderIntegrityPct,
      glossaryCompliancePct: stats.glossaryCompliancePct,
      escalatedCount: 0,
      totalParagraphs: article.paragraphs.length,
      escalatedIds: [],
      compactFallbackCount: 0,
      translations: fastRun.translations,
      brief: scout.brief,
    };
  }

  // S3_cascade_qe: Run zero-cost local QE gate -> batch post-edit ONLY flagged paragraphs on Quality model
  const initialStats = computeDeterministicStats(
    article,
    fastRun.translations,
    targetLang,
    scout.brief,
  );
  const toEscalate = selectEscalationBatch(initialStats.assessments, 0.2);
  const finalTranslations = { ...fastRun.translations };

  let escalationUsage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  let escalationCostUsd = 0;
  let escalationLatencyMs = 0;
  let escalationCalls = 0;

  if (toEscalate.length > 0) {
    const postEditSystem = [
      buildTranslationSystemPrompt(targetLang, article.stylePreset, briefPrefix, article.title),
      'You are performing high-precision POST-EDITING on draft translations flagged by a quality gate.',
      'Fix every flagged issue (glossary adherence, inline [[tN]]/[[cN]] placeholders, idioms, register, and natural flow).',
      'Return ONLY valid JSON: {"translations":[{"id":"<id>","text":"<refined translation>"}]}.',
    ].join('\n');

    const postEditPayload = JSON.stringify({
      items: toEscalate.map((qe) => {
        const src = article.paragraphs.find((p) => p.id === qe.id)!;
        return {
          id: qe.id,
          source: src.text,
          draft: finalTranslations[qe.id] ?? '',
          issues: qe.reasons,
        };
      }),
    });

    const postRes = await callRawLlm({
      provider,
      apiKey,
      model: qualityModel,
      systemPrompt: postEditSystem,
      userPrompt: postEditPayload,
      jsonMode: true,
      reasoningMode: 'translation',
      dryRun,
    });

    escalationCalls = 1;
    escalationUsage = postRes.usage;
    escalationCostUsd = estimateCostUsd(qualityModel, postRes.usage, provider);
    escalationLatencyMs = postRes.latencyMs;

    const refinedItems = toEscalate.map((q) => article.paragraphs.find((p) => p.id === q.id)!);
    const parsedRefined = parseBatchTranslationResponse(postRes.text, refinedItems);
    Object.assign(finalTranslations, parsedRefined);
  }

  const finalStats = computeDeterministicStats(
    article,
    finalTranslations,
    targetLang,
    scout.brief,
  );

  return {
    strategy,
    provider,
    articleId: article.id,
    fastModel,
    qualityModel,
    apiCalls: 1 + fastRun.apiCalls + escalationCalls,
    inputTokens:
      scout.usage.inputTokens + fastRun.usage.inputTokens + escalationUsage.inputTokens,
    cachedTokens:
      (scout.usage.cachedTokens ?? 0) +
      (fastRun.usage.cachedTokens ?? 0) +
      (escalationUsage.cachedTokens ?? 0),
    outputTokens:
      scout.usage.outputTokens + fastRun.usage.outputTokens + escalationUsage.outputTokens,
    totalCostUsd: Number((scoutCostUsd + fastRun.costUsd + escalationCostUsd).toFixed(7)),
    scoutCostUsd,
    escalationCostUsd,
    totalLatencyMs: scout.latencyMs + fastRun.totalLatencyMs + escalationLatencyMs,
    firstBatchLatencyMs: scout.latencyMs + fastRun.firstBatchLatencyMs,
    placeholderIntegrityPct: finalStats.placeholderIntegrityPct,
    glossaryCompliancePct: finalStats.glossaryCompliancePct,
    escalatedCount: toEscalate.length,
    totalParagraphs: article.paragraphs.length,
    escalatedIds: toEscalate.map((q) => q.id),
    compactFallbackCount: 0,
    translations: finalTranslations,
    brief: scout.brief,
    qeAssessments: initialStats.assessments,
  };
}
