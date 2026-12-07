import { getTargetLanguagePromptName, STYLE_PRESETS } from '../../src/core/translator/presets';
import type { StylePresetId, TargetLanguage, TranslationItem } from '../../src/core/types';

/**
 * Minimal output protocol designed to cut expensive output tokens by ~15-25%
 * relative to JSON object arrays while keeping 100% inline placeholder integrity.
 */
export function buildCompactSystemPrompt(params: {
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  briefPrefix?: string;
}): string {
  const langName = getTargetLanguagePromptName(params.targetLang);
  const preset = STYLE_PRESETS[params.stylePreset] ?? STYLE_PRESETS.natural;

  return [
    `You are an expert webpage translator translating into ${langName}.`,
    `Style: ${preset.instruction}`,
    params.briefPrefix ?? '',
    'Critical formatting rules:',
    '1. Copy each inline markup token ([[t0]], [[/t0]], [[c1]], [[/c1]]) that appears in an input line verbatim around the matching translated phrase. Plain text words without brackets in the input must NEVER be wrapped in brackets.',
    '2. Output ONLY one translated item per line prefixed with @@<id>@@ and a single space.',
    '3. Do NOT output JSON, quotes, markdown fences, or commentary.',
    'Example input:  @@p1@@ Read the [[t0]]guide[[/t0]] for [[c1]]API[[/c1]].',
    'Example output: @@p1@@ [[c1]]API[[/c1]]에 대한 [[t0]]가이드[[/t0]]를 읽어 보세요.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCompactUserPrompt(items: TranslationItem[]): string {
  return items.map((item) => `@@${item.id}@@ ${item.text.replace(/\n+/g, ' ')}`).join('\n');
}

export function parseCompactBatchResponse(
  rawText: string,
  expectedItems: TranslationItem[],
): { parsed: Record<string, string>; missingIds: string[] } {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:\w+)?\s*/i, '')
    .replace(/\s*```$/i, '');

  const expectedIds = new Set(expectedItems.map((i) => i.id));
  const parsed: Record<string, string> = {};

  const markerRegex = /^@@([^@\s]+)@@\s*(.*)$/;
  let currentId: string | null = null;

  for (const rawLine of cleaned.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(markerRegex);
    if (match && match[1]) {
      const id = match[1].trim();
      const body = (match[2] ?? '').trim();
      if (expectedIds.has(id)) {
        parsed[id] = body;
        currentId = id;
      } else {
        currentId = null;
      }
    } else if (currentId && parsed[currentId] !== undefined) {
      parsed[currentId] = `${parsed[currentId]} ${line}`.trim();
    }
  }

  const missingIds = expectedItems
    .map((i) => i.id)
    .filter((id) => !parsed[id] || parsed[id]!.length === 0);

  return { parsed, missingIds };
}
