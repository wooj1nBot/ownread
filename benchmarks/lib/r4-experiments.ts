import { DEFAULT_MODELS, estimateCostUsd } from '../../src/core/providers/pricing';
import {
  buildBatchUserPrompt,
  getTargetLanguagePromptName,
  parseBatchTranslationResponse,
  STYLE_PRESETS,
} from '../../src/core/translator/presets';
import type {
  ProviderId,
  StylePresetId,
  TargetLanguage,
  TokenUsage,
  TranslationItem,
} from '../../src/core/types';
import type { BenchmarkArticle } from '../datasets/articles';
import { callRawLlm } from './raw-client';
import { formatBriefPrefix, runPageScout, type DocumentBrief } from './scout';

export type TagSyntax = 'bracket' | 'xml';

const BRACKET_TAG_REGEX = /\[\[(\/?[tc]\d+)\]\]/g;
const XML_TAG_REGEX = /<(\/?[tc]\d+)>/g;

export function convertBracketToXml(text: string): string {
  return text.replace(BRACKET_TAG_REGEX, '<$1>');
}

export function convertXmlToBracket(text: string): string {
  return text.replace(XML_TAG_REGEX, '[[$1]]');
}

export function stripAllTags(text: string, syntax: TagSyntax = 'bracket'): string {
  const re = syntax === 'xml' ? XML_TAG_REGEX : BRACKET_TAG_REGEX;
  return text.replace(re, '').replace(/\s+/g, ' ').trim();
}

export interface TagSanitizeResult {
  sanitizedText: string;
  rawOk: boolean;
  sanitizedOk: boolean;
  extraTagsStripped: number;
  missingRequiredTags: number;
}

/**
 * Zero-cost, 0ms deterministic client-side tag sanitizer:
 * - Compares translated tag multiset against source tag multiset.
 * - Strips any hallucinated/extra tag tokens (e.g. [[t1]] or <t1> not present in source)
 *   while preserving the translated Korean text inside.
 * - Flags missingRequiredTags ONLY when an actual source link/code tag was omitted.
 */
export function sanitizeTranslatedTags(
  source: string,
  translated: string,
  syntax: TagSyntax = 'bracket',
): TagSanitizeResult {
  const re = syntax === 'xml' ? XML_TAG_REGEX : BRACKET_TAG_REGEX;

  const srcQuota = new Map<string, number>();
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while ((m = re.exec(source)) !== null) {
    const token = m[0];
    srcQuota.set(token, (srcQuota.get(token) ?? 0) + 1);
  }

  const remaining = new Map(srcQuota);
  let extraTagsStripped = 0;

  re.lastIndex = 0;
  const sanitizedText = translated.replace(re, (token) => {
    const count = remaining.get(token) ?? 0;
    if (count > 0) {
      remaining.set(token, count - 1);
      return token;
    }
    extraTagsStripped += 1;
    return '';
  });

  let missingRequiredTags = 0;
  for (const left of remaining.values()) {
    missingRequiredTags += left;
  }

  return {
    sanitizedText: sanitizedText.replace(/[ \t]{2,}/g, ' ').trim(),
    rawOk: extraTagsStripped === 0 && missingRequiredTags === 0,
    sanitizedOk: missingRequiredTags === 0,
    extraTagsStripped,
    missingRequiredTags,
  };
}

export interface KoreanEndingStats {
  politeCount: number;
  plainCount: number;
  otherCount: number;
  dominantPct: number;
  /** Number of consecutive classified paragraphs that flipped between polite and plain */
  switches: number;
}

/**
 * Measures sentence-ending consistency across translated Korean paragraphs
 * (polite '~합니다/~요' vs plain '~다').
 */
export function measureKoreanEndingConsistency(
  orderedIds: string[],
  translations: Record<string, string>,
): KoreanEndingStats {
  let politeCount = 0;
  let plainCount = 0;
  let otherCount = 0;
  let switches = 0;
  let prevStyle: 'polite' | 'plain' | null = null;

  for (const id of orderedIds) {
    const raw = (translations[id] ?? '').trim();
    const cleaned = raw
      .replace(/\[\[\/?[tc]\d+\]\]|<\/?[tc]\d+>/g, '')
      .replace(/["'”’)\]]+\s*$/g, '')
      .replace(/[.!?…]+\s*$/g, '')
      .trim();

    if (!cleaned) {
      otherCount += 1;
      continue;
    }

    let style: 'polite' | 'plain' | 'other' = 'other';
    if (/(?:습니다|ㅂ니다|합니다|됩니다|입니다|세요|십시오|까요|에요|예요|아요|어요|여요|군요|네요|죠|해요|돼요|나요|가요|래요)$/.test(cleaned)) {
      style = 'polite';
      politeCount += 1;
    } else if (/(?:다)$/.test(cleaned)) {
      style = 'plain';
      plainCount += 1;
    } else {
      otherCount += 1;
    }

    if (style === 'polite' || style === 'plain') {
      if (prevStyle && prevStyle !== style) {
        switches += 1;
      }
      prevStyle = style;
    }
  }

  const classified = politeCount + plainCount;
  const dominantPct =
    classified > 0
      ? Math.round((Math.max(politeCount, plainCount) / classified) * 1000) / 10
      : 100;

  return { politeCount, plainCount, otherCount, dominantPct, switches };
}

/**
 * Cache-friendly system prompt (no pageTitle inside system prompt so prefix caching works
 * across tabs/batches) with Korean Anti-Translationese rules and configurable tag syntax.
 */
export function buildEnhancedSystemPrompt(params: {
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  tagSyntax: TagSyntax;
  briefPrefix?: string;
  enableSlidingContext?: boolean;
}): string {
  const langName = getTargetLanguagePromptName(params.targetLang);
  const preset = STYLE_PRESETS[params.stylePreset] ?? STYLE_PRESETS.natural;

  const preferredEnding =
    params.stylePreset === 'academic' || params.stylePreset === 'news'
      ? '"~다" (declarative plain style)'
      : '"~합니다" (polite formal style)';

  const antiTranslationese =
    params.targetLang === 'ko'
      ? [
          'Korean naturalness & consistency rules:',
          '- Write crisp, idiomatic Korean that reads as if originally authored in Korean. Avoid translationese ("~하는 것은 ~입니다", "그것은", awkward passive "~되어지다", or literal English idiom calques).',
          `- Keep ONE consistent Korean sentence ending across EVERY item (${preferredEnding} unless a Document Brief or prior context specifies otherwise). Never mix "~합니다" and "~다".`,
        ].join('\n')
      : '';

  const tagRule =
    params.tagSyntax === 'xml'
      ? '1. Copy ONLY the exact inline XML tags (<t0>, </t0>, <c1>, </c1>) that appear in each input item, wrapping the matching translated phrase with the exact same tag IDs. Plain words without tags in the input must NEVER be wrapped in tags.'
      : '1. Copy ONLY the exact inline placeholder tokens ([[t0]], [[/t0]], [[c1]], [[/c1]]) that appear in each input item, wrapping the matching translated phrase with the exact same tag IDs. Plain words without brackets in the input must NEVER be wrapped in brackets.';

  const slidingRule = params.enableSlidingContext
    ? '4. If a [PRIOR CONTEXT] block appears before the JSON input, use it ONLY to match the exact Korean sentence ending, pronoun references, and terminology from the previous batch. Never include prior context lines in the JSON output.'
    : '';

  return [
    `You are an expert webpage translator translating into ${langName}.`,
    `Style: ${preset.instruction}`,
    antiTranslationese,
    params.briefPrefix ?? '',
    'Critical formatting rules:',
    tagRule,
    '2. Keep numbers, URLs, product names, and code identifiers intact.',
    '3. Return ONLY valid JSON with the exact shape: {"translations":[{"id":"<id>","text":"<translated text>"}]} matching every input item id 1-to-1. Do not add commentary or markdown.',
    slidingRule,
  ]
    .filter(Boolean)
    .join('\n');
}

export function splitByBatchPlan<T>(items: T[], plan: number[]): T[][] {
  const batches: T[][] = [];
  let idx = 0;
  let planIdx = 0;
  while (idx < items.length) {
    const size = plan[Math.min(planIdx, plan.length - 1)] ?? 8;
    batches.push(items.slice(idx, idx + size));
    idx += size;
    planIdx += 1;
  }
  return batches;
}

export interface R4RunResult {
  experiment: 'ExpA_FluencyContext' | 'ExpB_TagSyntax' | 'ExpC_LongScale';
  variant: string;
  label: string;
  provider: ProviderId;
  model: string;
  articleId: string;
  tagSyntax: TagSyntax;
  apiCalls: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  totalCostUsd: number;
  scoutCostUsd: number;
  totalLatencyMs: number;
  firstBatchLatencyMs: number;
  rawTagOkPct: number;
  sanitizedTagOkPct: number;
  extraTagsStripped: number;
  missingRequiredTags: number;
  glossaryCompliancePct: number | null;
  endingDominantPct: number;
  endingSwitches: number;
  /** Always normalized back to [[tN]] bracket form for unified blind judging */
  translations: Record<string, string>;
  /** Raw pre-sanitization translations (for inspection) */
  rawTranslations: Record<string, string>;
}

function addUsage(acc: TokenUsage, delta: TokenUsage): void {
  acc.inputTokens += delta.inputTokens;
  acc.outputTokens += delta.outputTokens;
  acc.cachedTokens = (acc.cachedTokens ?? 0) + (delta.cachedTokens ?? 0);
}

function computeGlossaryCompliance(
  paragraphs: TranslationItem[],
  translations: Record<string, string>,
  brief?: DocumentBrief,
): number | null {
  if (!brief || brief.glossary.length === 0) return null;
  let checked = 0;
  let matched = 0;
  for (const p of paragraphs) {
    const srcLower = stripAllTags(p.text, 'bracket').toLowerCase();
    const dstLower = stripAllTags(translations[p.id] ?? '', 'bracket').toLowerCase();
    for (const entry of brief.glossary) {
      if (entry.source.length < 3) continue;
      if (srcLower.includes(entry.source.toLowerCase())) {
        checked += 1;
        const primary = entry.target.replace(/\(.*?\)/g, '').trim().toLowerCase();
        if (
          dstLower.includes(entry.target.toLowerCase()) ||
          (primary.length >= 2 && dstLower.includes(primary))
        ) {
          matched += 1;
        }
      }
    }
  }
  return checked > 0 ? Math.round((matched / checked) * 1000) / 10 : null;
}

export async function executeR4Variant(params: {
  experiment: R4RunResult['experiment'];
  variant: string;
  label: string;
  provider: ProviderId;
  apiKey: string;
  model: string;
  article: BenchmarkArticle;
  targetLang: TargetLanguage;
  batchPlan: number[];
  useControlBaselinePrompt?: boolean;
  tagSyntax?: TagSyntax;
  enableSlidingContext?: boolean;
  fixedBrief?: DocumentBrief;
  runScout?: boolean;
  dryRun?: boolean;
}): Promise<R4RunResult> {
  const tagSyntax = params.tagSyntax ?? 'bracket';
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  let totalLatencyMs = 0;
  let firstBatchLatencyMs = 0;
  let apiCalls = 0;
  let scoutCostUsd = 0;
  let activeBrief = params.fixedBrief;

  if (params.runScout && !activeBrief) {
    const scoutModel = DEFAULT_MODELS[params.provider].fast;
    const scout = await runPageScout({
      provider: params.provider,
      apiKey: params.apiKey,
      model: scoutModel,
      title: params.article.title,
      sampleParagraphs: params.article.paragraphs.slice(0, 8),
      targetLang: params.targetLang,
      dryRun: params.dryRun,
    });
    activeBrief = scout.brief;
    apiCalls += 1;
    addUsage(usage, scout.usage);
    scoutCostUsd = estimateCostUsd(scoutModel, scout.usage, params.provider);
    totalLatencyMs += scout.latencyMs;
    firstBatchLatencyMs += scout.latencyMs;
  }

  const briefPrefix = activeBrief ? formatBriefPrefix(activeBrief) : undefined;

function buildV1ControlSystemPrompt(
  targetLang: TargetLanguage,
  stylePreset: StylePresetId,
  customInstruction?: string,
  pageTitle?: string,
): string {
  const langName = getTargetLanguagePromptName(targetLang);
  const preset = STYLE_PRESETS[stylePreset] ?? STYLE_PRESETS.natural;
  return [
    `You are an expert webpage translator translating into ${langName}.`,
    `Style: ${preset.instruction}`,
    customInstruction?.trim() ? `Additional user preference: ${customInstruction.trim()}` : '',
    pageTitle?.trim()
      ? `Page title for context only (do not translate unless in items): ${pageTitle.trim().slice(0, 140)}`
      : '',
    'Critical formatting rules:',
    '1. Copy ONLY the exact inline placeholder tokens (such as [[t0]], [[/t0]], [[c1]]) that appear in each input item, wrapping the corresponding translated phrase with the same tag IDs. NEVER invent, duplicate, or omit any [[tN]] or [[cN]] token.',
    '2. Keep numbers, URLs, product names, and code tokens intact.',
    '3. Return ONLY valid JSON with the exact shape: {"translations":[{"id":"<id>","text":"<translated text>"}]} matching every input item id 1-to-1. Do not add commentary or markdown.',
  ]
    .filter(Boolean)
    .join('\n');
}

  const systemPrompt = params.useControlBaselinePrompt
    ? buildV1ControlSystemPrompt(
        params.targetLang,
        params.article.stylePreset,
        briefPrefix,
        params.article.title,
      )
    : buildEnhancedSystemPrompt({
        targetLang: params.targetLang,
        stylePreset: params.article.stylePreset,
        tagSyntax,
        briefPrefix,
        enableSlidingContext: params.enableSlidingContext,
      });

  const preparedItems: TranslationItem[] = params.article.paragraphs.map((p) => ({
    id: p.id,
    text: tagSyntax === 'xml' ? convertBracketToXml(p.text) : p.text,
  }));

  const batches = splitByBatchPlan(preparedItems, params.batchPlan);
  const rawTranslations: Record<string, string> = {};
  const sanitizedNormalizedTranslations: Record<string, string> = {};
  const workerUsage: TokenUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };

  let prevTailContext: Array<{ source: string; translation: string }> = [];

  const translationSchema = {
    type: 'OBJECT',
    properties: {
      translations: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            id: { type: 'STRING' },
            text: { type: 'STRING' },
          },
          required: ['id', 'text'],
        },
      },
    },
    required: ['translations'],
  };

  const translateSingleBatch = async (
    batch: TranslationItem[],
    isFirstBatch: boolean,
  ): Promise<Record<string, string>> => {
    let userPrompt: string;
    if (params.useControlBaselinePrompt) {
      userPrompt = buildBatchUserPrompt(batch);
    } else {
      const headerParts: string[] = [`[PAGE TITLE FOR CONTEXT ONLY]: ${params.article.title}`];
      if (params.enableSlidingContext && prevTailContext.length > 0) {
        headerParts.push('[PRIOR CONTEXT — READ ONLY, DO NOT TRANSLATE]:');
        for (const pair of prevTailContext) {
          headerParts.push(`- EN: ${pair.source}\n  KO: ${pair.translation}`);
        }
      }
      headerParts.push('[TRANSLATE ONLY THE JSON ITEMS BELOW]:');
      headerParts.push(buildBatchUserPrompt(batch));
      userPrompt = headerParts.join('\n');
    }

    const res = await callRawLlm({
      provider: params.provider,
      apiKey: params.apiKey,
      model: params.model,
      systemPrompt,
      userPrompt,
      jsonMode: true,
      geminiResponseSchema: translationSchema,
      reasoningMode: 'translation',
      maxOutputTokens: 8192,
      dryRun: params.dryRun,
    });

    apiCalls += 1;
    addUsage(workerUsage, res.usage);
    addUsage(usage, res.usage);
    totalLatencyMs += res.latencyMs;
    if (isFirstBatch) {
      firstBatchLatencyMs += res.latencyMs;
    }

    try {
      return parseBatchTranslationResponse(res.text, batch);
    } catch (err) {
      if (batch.length > 1) {
        // Mirror production batcher.ts behavior: split malformed JSON batch in half
        const mid = Math.ceil(batch.length / 2);
        const left = await translateSingleBatch(batch.slice(0, mid), false);
        const right = await translateSingleBatch(batch.slice(mid), false);
        return { ...left, ...right };
      }
      throw err;
    }
  };

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i]!;
    const parsed = await translateSingleBatch(batch, i === 0);
    for (const item of batch) {
      rawTranslations[item.id] = parsed[item.id] ?? '';
    }

    // Build sliding read-only context from the last 2 items (stripped of markup tags so tags never leak)
    if (params.enableSlidingContext) {
      const tail = batch.slice(-2);
      prevTailContext = tail
        .map((item) => ({
          source: stripAllTags(item.text, tagSyntax),
          translation: stripAllTags(rawTranslations[item.id] ?? '', tagSyntax),
        }))
        .filter((pair) => pair.translation.length > 0);
    }
  }

  // Evaluate raw vs 0-cost client sanitized tag integrity
  let rawOkCount = 0;
  let sanitizedOkCount = 0;
  let totalExtraStripped = 0;
  let totalMissingRequired = 0;

  for (const item of preparedItems) {
    const rawOut = rawTranslations[item.id] ?? '';
    const check = sanitizeTranslatedTags(item.text, rawOut, tagSyntax);
    if (check.rawOk) rawOkCount += 1;
    if (check.sanitizedOk) sanitizedOkCount += 1;
    totalExtraStripped += check.extraTagsStripped;
    totalMissingRequired += check.missingRequiredTags;

    sanitizedNormalizedTranslations[item.id] =
      tagSyntax === 'xml' ? convertXmlToBracket(check.sanitizedText) : check.sanitizedText;
  }

  const totalParas = params.article.paragraphs.length;
  const rawTagOkPct = Math.round((rawOkCount / totalParas) * 1000) / 10;
  const sanitizedTagOkPct = Math.round((sanitizedOkCount / totalParas) * 1000) / 10;

  const endingStats = measureKoreanEndingConsistency(
    params.article.paragraphs.map((p) => p.id),
    sanitizedNormalizedTranslations,
  );
  const glossaryCompliancePct = computeGlossaryCompliance(
    params.article.paragraphs,
    sanitizedNormalizedTranslations,
    activeBrief,
  );

  const workerCostUsd = estimateCostUsd(params.model, workerUsage, params.provider);

  return {
    experiment: params.experiment,
    variant: params.variant,
    label: params.label,
    provider: params.provider,
    model: params.model,
    articleId: params.article.id,
    tagSyntax,
    apiCalls,
    inputTokens: usage.inputTokens,
    cachedTokens: usage.cachedTokens ?? 0,
    outputTokens: usage.outputTokens,
    totalCostUsd: Number((scoutCostUsd + workerCostUsd).toFixed(7)),
    scoutCostUsd,
    totalLatencyMs,
    firstBatchLatencyMs,
    rawTagOkPct,
    sanitizedTagOkPct,
    extraTagsStripped: totalExtraStripped,
    missingRequiredTags: totalMissingRequired,
    glossaryCompliancePct,
    endingDominantPct: endingStats.dominantPct,
    endingSwitches: endingStats.switches,
    translations: sanitizedNormalizedTranslations,
    rawTranslations,
  };
}

/**
 * Fixed high-quality DocumentBriefs for Experiment B so tag syntax ([[t0]] vs <t0>)
 * is isolated as the sole independent variable with zero Scout variance.
 */
export const FIXED_BRIEFS_FOR_EXP_B: Record<string, DocumentBrief> = {
  'systems-sync': {
    domain: 'Local-First Distributed Sync Systems',
    tone: 'Consistent polite Korean technical prose ("~합니다")',
    glossary: [
      { source: 'local-first', target: '로컬 우선' },
      { source: 'optimistic UI', target: '낙관적 UI' },
      { source: 'tombstone', target: '삭제 마커' },
      { source: 'logical clock', target: '논리 시계' },
      { source: 'compaction', target: '압축 정리' },
      { source: 'backpressure', target: '역압 제어' },
    ],
    keepEnglish: ['IndexedDB', 'CRDT', 'Wi-Fi', 'Web Worker', 'batchFlush()'],
  },
  'reasoning-compute': {
    domain: 'AI Inference-Time Scaling Research',
    tone: 'Consistent formal Korean academic prose ("~다")',
    glossary: [
      { source: 'inference-time compute', target: '추론 시점 연산량' },
      { source: 'token budget', target: '토큰 예산' },
      { source: 'tail latency', target: '꼬리 지연 시간' },
      { source: 'calibration', target: '보정' },
      { source: 'selective escalation', target: '선택적 에스컬레이션' },
      { source: 'prefix caching', target: '접두사 캐싱' },
    ],
    keepEnglish: ['frontier model', 'prompt cache'],
  },
};
