import { DEFAULT_MODELS, estimateCostUsd } from '../../src/core/providers/pricing';
import type { ProviderId } from '../../src/core/types';
import type { BenchmarkArticle } from '../datasets/articles';
import { callRawLlm } from './raw-client';

export interface JudgeScores {
  accuracy: number;
  fluency: number;
  terminology: number;
  tone: number;
  overall: number;
  summary: string;
  judgeModel: string;
  judgeCostUsd: number;
}

/**
 * Blind Rubric-MQM style LLM-as-a-Judge evaluation.
 * The judge never sees which model or strategy produced the candidate translation.
 */
export async function evaluateWithBlindJudge(params: {
  judgeProvider: ProviderId;
  judgeApiKey: string;
  article: BenchmarkArticle;
  candidateTranslations: Record<string, string>;
  dryRun?: boolean;
}): Promise<JudgeScores> {
  const judgeModel = DEFAULT_MODELS[params.judgeProvider].quality;

  const systemPrompt = [
    'You are a strict blind translation quality evaluator (Rubric-MQM inspired) for English-to-Korean web translation.',
    'Evaluate the full translated article objectively against the source text on 4 dimensions (1.0 to 10.0, decimals allowed):',
    '- accuracy: fidelity to meaning, zero omissions/hallucinations, intact [[tN]]/[[cN]] placeholders',
    '- fluency: natural, idiomatic Korean prose (penalize translationese / awkward literal phrasing)',
    '- terminology: consistent rendering of recurring domain terms across all paragraphs',
    '- tone: preservation of genre register, idioms, nuance, and authorial voice',
    'Return ONLY valid JSON: {"scores":{"accuracy":0,"fluency":0,"terminology":0,"tone":0},"summary":"1-sentence Korean critique"}',
  ].join('\n');

  const pairs = params.article.paragraphs.map((p) => ({
    id: p.id,
    source: p.text,
    translation: params.candidateTranslations[p.id] ?? '',
  }));

  const userPrompt = JSON.stringify({
    title: params.article.title,
    genre: params.article.genre,
    keyRecurringTerms: params.article.trackedTerms,
    paragraphs: pairs,
  });

  const res = await callRawLlm({
    provider: params.judgeProvider,
    apiKey: params.judgeApiKey,
    model: judgeModel,
    systemPrompt,
    userPrompt,
    jsonMode: true,
    reasoningMode: 'judge',
    maxOutputTokens: 1200,
    dryRun: params.dryRun,
  });

  const judgeCostUsd = estimateCostUsd(judgeModel, res.usage, params.judgeProvider);
  const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const jsonText = start !== -1 && end > start ? cleaned.slice(start, end + 1) : '{}';

  try {
    const parsed = JSON.parse(jsonText) as {
      scores?: Partial<Record<'accuracy' | 'fluency' | 'terminology' | 'tone', number>>;
      summary?: string;
    };
    const accuracy = Number(parsed.scores?.accuracy ?? 0);
    const fluency = Number(parsed.scores?.fluency ?? 0);
    const terminology = Number(parsed.scores?.terminology ?? 0);
    const tone = Number(parsed.scores?.tone ?? 0);
    const overall =
      Math.round((accuracy * 0.3 + fluency * 0.3 + terminology * 0.25 + tone * 0.15) * 100) / 100;

    return {
      accuracy,
      fluency,
      terminology,
      tone,
      overall,
      summary: parsed.summary ?? '',
      judgeModel,
      judgeCostUsd,
    };
  } catch {
    return {
      accuracy: 0,
      fluency: 0,
      terminology: 0,
      tone: 0,
      overall: 0,
      summary: 'Judge JSON parse failed',
      judgeModel,
      judgeCostUsd,
    };
  }
}
