import { getTargetLanguagePromptName } from '../../src/core/translator/presets';
import type { ProviderId, TargetLanguage, TokenUsage, TranslationItem } from '../../src/core/types';
import { callRawLlm } from './raw-client';

export interface GlossaryEntry {
  source: string;
  target: string;
}

export interface DocumentBrief {
  domain: string;
  tone: string;
  glossary: GlossaryEntry[];
  keepEnglish: string[];
}

export interface ScoutResult {
  brief: DocumentBrief;
  usage: TokenUsage;
  latencyMs: number;
  model: string;
}

const PLACEHOLDER_REGEX = /\[\[(?:\/?[tc]\d+)\]\]/g;

function stripPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_REGEX, '').replace(/\s+/g, ' ').trim();
}

export async function runPageScout(params: {
  provider: ProviderId;
  apiKey: string;
  model: string;
  title: string;
  sampleParagraphs: TranslationItem[];
  targetLang: TargetLanguage;
  dryRun?: boolean;
}): Promise<ScoutResult> {
  const targetName = getTargetLanguagePromptName(params.targetLang);

  const systemPrompt = [
    `You are a Document Brief Extractor for webpage translation into ${targetName}.`,
    'Return ONLY compact, valid JSON with:',
    '- "domain": 2-4 word domain label',
    `- "tone": ONE strict sentence specifying a single consistent ${targetName} ending style (for Korean, pick exactly one: "~합니다" OR "~다", never mix)`,
    `- "glossary": a JSON object mapping 5 to 8 MOST important recurring domain terms or idioms to concise natural ${targetName} translations without parenthetical English (e.g. {"local-first":"로컬 우선","tombstone":"삭제 마커"}). Do NOT include generic words (e.g. offline, background, token, conflict).`,
    '- "keepEnglish": up to 6 proper nouns, code APIs, or acronyms to leave untranslated. NEVER include a term that is already in "glossary".',
  ].join('\n');

  // Strip [[tN]]/[[cN]] placeholders before sending to Scout so they never leak into glossary rules
  const excerpt = params.sampleParagraphs
    .slice(0, 5)
    .map((p) => stripPlaceholders(p.text))
    .join('\n\n');

  const userPrompt = `Title: ${params.title}\n\nExcerpt:\n${excerpt}`;

  const res = await callRawLlm({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    systemPrompt,
    userPrompt,
    jsonMode: true,
    reasoningMode: 'translation',
    maxOutputTokens: 1024,
    dryRun: params.dryRun,
  });

  const brief = parseDocumentBrief(res.text);
  return {
    brief,
    usage: res.usage,
    latencyMs: res.latencyMs,
    model: res.model,
  };
}

export function parseDocumentBrief(rawText: string): DocumentBrief {
  const trimmed = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  const candidate = start !== -1 && end > start ? trimmed.slice(start, end + 1) : '{}';

  try {
    const obj = JSON.parse(candidate) as Record<string, unknown>;
    const seenSources = new Set<string>();
    const glossary: GlossaryEntry[] = [];

    const addGlossaryEntry = (rawSource: string, rawTarget: string): void => {
      if (glossary.length >= 10) return;
      const source = stripPlaceholders(rawSource);
      const target = stripPlaceholders(rawTarget);
      const lower = source.toLowerCase();
      if (source.length >= 3 && target.length >= 1 && !seenSources.has(lower)) {
        seenSources.add(lower);
        glossary.push({ source, target });
      }
    };

    if (Array.isArray(obj.glossary)) {
      for (const g of obj.glossary) {
        if (
          g &&
          typeof (g as GlossaryEntry).source === 'string' &&
          typeof (g as GlossaryEntry).target === 'string'
        ) {
          addGlossaryEntry((g as GlossaryEntry).source, (g as GlossaryEntry).target);
        }
      }
    } else if (obj.glossary && typeof obj.glossary === 'object') {
      for (const [k, v] of Object.entries(obj.glossary as Record<string, unknown>)) {
        if (typeof v === 'string') {
          addGlossaryEntry(k, v);
        }
      }
    }

    // Deduplicate keepEnglish against glossary to eliminate contradictory instructions
    const keepEnglish = Array.isArray(obj.keepEnglish)
      ? obj.keepEnglish
          .filter((x): x is string => typeof x === 'string')
          .map((x) => stripPlaceholders(x))
          .filter((x) => x.length >= 2 && !seenSources.has(x.toLowerCase()))
          .slice(0, 8)
      : [];

    return {
      domain: typeof obj.domain === 'string' ? obj.domain.trim() : 'General Web',
      tone: typeof obj.tone === 'string' ? obj.tone.trim() : 'Natural, fluent prose',
      glossary,
      keepEnglish,
    };
  } catch {
    return { domain: 'General Web', tone: 'Natural, fluent prose', glossary: [], keepEnglish: [] };
  }
}

/**
 * Formats a compact, deterministic document brief for Prompt Caching without triggering
 * extra tag hallucinations or verbose output.
 */
export function formatBriefPrefix(brief: DocumentBrief): string {
  const lines = [
    'DOCUMENT BRIEF (Apply domain, style, and glossary terms consistently across all paragraphs):',
    `- Domain: ${brief.domain}`,
    `- Style: ${brief.tone}`,
  ];

  if (brief.glossary.length > 0) {
    const pairs = brief.glossary.map((e) => `${e.source}=${e.target}`).join('; ');
    lines.push(`- Glossary: ${pairs}`);
  }

  if (brief.keepEnglish.length > 0) {
    lines.push(`- Keep in English: ${brief.keepEnglish.join(', ')}`);
  }

  return lines.join('\n');
}
