import type { TargetLanguage } from '../../src/core/types';
import type { DocumentBrief } from './scout';

export type QeFailureReason =
  | 'empty_translation'
  | 'placeholder_mismatch'
  | 'length_ratio_anomaly'
  | 'untranslated_leak'
  | 'glossary_violation'
  | 'high_complexity_nuance';

export interface QeAssessment {
  id: string;
  shouldEscalate: boolean;
  isHardDefect: boolean;
  nuanceScore: number;
  reasons: QeFailureReason[];
  placeholderOk: boolean;
  glossaryChecked: number;
  glossaryMatched: number;
}

const PLACEHOLDER_REGEX = /\[\[(?:\/?[tc]\d+)\]\]/g;

export function extractPlaceholderSignature(text: string): string[] {
  return (text.match(PLACEHOLDER_REGEX) ?? []).sort();
}

export function checkPlaceholdersPreserved(source: string, translated: string): boolean {
  const srcTokens = extractPlaceholderSignature(source);
  const dstTokens = extractPlaceholderSignature(translated);
  if (srcTokens.length !== dstTokens.length) return false;
  return srcTokens.every((tok, idx) => tok === dstTokens[idx]);
}

function stripPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_REGEX, '').replace(/\s+/g, ' ').trim();
}

/**
 * Scores literary/idiomatic/rhetorical complexity (0..6) so the cascade can cap
 * nuance-only escalations to the top 15-20% hardest paragraphs instead of over-escalating.
 */
export function computeNuanceComplexityScore(source: string): number {
  const clean = stripPlaceholders(source);
  let score = 0;
  // Direct spoken quotes or scare quotes
  if (/"[^"]{8,}"/.test(clean)) score += 2;
  // Strong English idioms / rhetorical metaphors that cheap models tend to translate literally
  if (
    /\b(thousand cuts|vote with their wallets|sharpest teeth|run out of steam|table stakes|flipping that script|self-doubt drift|wherein|hardly accidental|equation)\b/i.test(
      clean,
    )
  ) {
    score += 2;
  }
  // Em-dash parenthetical or semicolon compound clause
  if (/—|;/.test(clean)) score += 1;
  // Very dense paragraph
  if (clean.length >= 220) score += 1;
  return score;
}

export function hasHighComplexityNuance(source: string): boolean {
  return computeNuanceComplexityScore(source) >= 3;
}

/**
 * Zero-cost local Quality Estimation gate used by cascade strategies.
 */
export function evaluateParagraphQe(params: {
  id: string;
  source: string;
  translated: string;
  targetLang: TargetLanguage;
  brief?: DocumentBrief;
  escalateComplexProse?: boolean;
}): QeAssessment {
  const reasons: QeFailureReason[] = [];
  const placeholderOk = checkPlaceholdersPreserved(params.source, params.translated);
  if (!placeholderOk) {
    reasons.push('placeholder_mismatch');
  }

  const cleanSrc = stripPlaceholders(params.source);
  const cleanDst = stripPlaceholders(params.translated);

  if (cleanSrc.length > 0 && cleanDst.length === 0) {
    reasons.push('empty_translation');
  }

  if (cleanSrc.length >= 40) {
    const ratio = cleanDst.length / cleanSrc.length;
    const minRatio = params.targetLang === 'ko' || params.targetLang === 'ja' ? 0.3 : 0.45;
    const maxRatio = params.targetLang === 'ko' || params.targetLang === 'ja' ? 1.85 : 2.1;
    if (ratio < minRatio || ratio > maxRatio) {
      reasons.push('length_ratio_anomaly');
    }
  }

  if (
    (params.targetLang === 'ko' || params.targetLang === 'ja' || params.targetLang.startsWith('zh')) &&
    cleanDst.length >= 30
  ) {
    const letters = cleanDst.replace(/[\p{P}\p{S}\p{N}\s]+/gu, '');
    const asciiLetters = (letters.match(/[A-Za-z]/g) ?? []).length;
    if (letters.length > 0 && asciiLetters / letters.length > 0.55) {
      reasons.push('untranslated_leak');
    }
  }

  let glossaryChecked = 0;
  let glossaryMatched = 0;
  if (params.brief && params.brief.glossary.length > 0) {
    const srcLower = cleanSrc.toLowerCase();
    const dstLower = cleanDst.toLowerCase();
    for (const entry of params.brief.glossary) {
      if (entry.source.length < 3) continue;
      if (srcLower.includes(entry.source.toLowerCase())) {
        glossaryChecked += 1;
        const primaryTarget = entry.target.replace(/\(.*?\)/g, '').trim().toLowerCase();
        if (
          dstLower.includes(entry.target.toLowerCase()) ||
          (primaryTarget.length >= 2 && dstLower.includes(primaryTarget))
        ) {
          glossaryMatched += 1;
        }
      }
    }
    if (glossaryChecked > 0 && glossaryMatched < glossaryChecked) {
      reasons.push('glossary_violation');
    }
  }

  const isHardDefect = reasons.length > 0;
  const nuanceScore = computeNuanceComplexityScore(params.source);

  if (params.escalateComplexProse && nuanceScore >= 3) {
    reasons.push('high_complexity_nuance');
  }

  return {
    id: params.id,
    shouldEscalate: reasons.length > 0,
    isHardDefect,
    nuanceScore,
    reasons,
    placeholderOk,
    glossaryChecked,
    glossaryMatched,
  };
}

/**
 * Selects paragraphs to escalate:
 * - Always escalates hard defects (placeholder corruption, glossary violations, leaks)
 * - Caps nuance-only escalations to maxNuanceRatio (default 20%) of paragraphs by highest nuanceScore
 */
export function selectEscalationBatch(
  assessments: QeAssessment[],
  maxNuanceRatio = 0.2,
): QeAssessment[] {
  const hardDefects = assessments.filter((a) => a.isHardDefect);
  const hardIds = new Set(hardDefects.map((a) => a.id));

  const maxNuance = Math.max(1, Math.floor(assessments.length * maxNuanceRatio));
  const nuanceOnly = assessments
    .filter((a) => !hardIds.has(a.id) && a.reasons.includes('high_complexity_nuance'))
    .sort((a, b) => b.nuanceScore - a.nuanceScore)
    .slice(0, maxNuance);

  return [...hardDefects, ...nuanceOnly];
}

/**
 * Selects ONLY deterministic hard defects (missing/corrupted tags, empty paragraphs,
 * untranslated leaks, or glossary violations) with zero speculative prose escalation.
 */
export function selectDefectOnlyBatch(assessments: QeAssessment[]): QeAssessment[] {
  return assessments.filter((a) => a.isHardDefect);
}
