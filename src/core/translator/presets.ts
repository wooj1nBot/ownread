import type {
  ContextPair,
  GlossaryEntry,
  StylePresetId,
  TargetLanguage,
  TranslationItem,
  UiLanguage,
} from '../types';

export interface StylePresetDefinition {
  id: StylePresetId;
  nameKo: string;
  nameEn: string;
  descKo: string;
  descEn: string;
  names: Record<UiLanguage, string>;
  descs: Record<UiLanguage, string>;
  instruction: string;
}

export interface TargetLanguageEntry {
  code: TargetLanguage;
  nativeLabel: string;
  labelKo: string;
  labelEn: string;
  promptName: string;
}

export const TARGET_LANGUAGES: TargetLanguageEntry[] = [
  { code: 'ko', nativeLabel: '한국어', labelKo: '한국어', labelEn: 'Korean (한국어)', promptName: 'Korean' },
  { code: 'en', nativeLabel: 'English', labelKo: '영어 (English)', labelEn: 'English', promptName: 'English' },
  { code: 'ja', nativeLabel: '日本語', labelKo: '일본어 (日本語)', labelEn: 'Japanese (日本語)', promptName: 'Japanese' },
  { code: 'zh-CN', nativeLabel: '简体中文', labelKo: '중국어 간체 (简体中文)', labelEn: 'Chinese · Simplified (简体中文)', promptName: 'Simplified Chinese' },
  { code: 'zh-TW', nativeLabel: '繁體中文', labelKo: '중국어 번체 (繁體中文)', labelEn: 'Chinese · Traditional (繁體中文)', promptName: 'Traditional Chinese' },
  { code: 'es', nativeLabel: 'Español', labelKo: '스페인어 (Español)', labelEn: 'Spanish (Español)', promptName: 'Spanish' },
  { code: 'fr', nativeLabel: 'Français', labelKo: '프랑스어 (Français)', labelEn: 'French (Français)', promptName: 'French' },
  { code: 'de', nativeLabel: 'Deutsch', labelKo: '독일어 (Deutsch)', labelEn: 'German (Deutsch)', promptName: 'German' },
  { code: 'pt', nativeLabel: 'Português', labelKo: '포르투갈어 (Português)', labelEn: 'Portuguese (Português)', promptName: 'Portuguese' },
  { code: 'it', nativeLabel: 'Italiano', labelKo: '이탈리아어 (Italiano)', labelEn: 'Italian (Italiano)', promptName: 'Italian' },
  { code: 'ru', nativeLabel: 'Русский', labelKo: '러시아어 (Русский)', labelEn: 'Russian (Русский)', promptName: 'Russian' },
  { code: 'vi', nativeLabel: 'Tiếng Việt', labelKo: '베트남어 (Tiếng Việt)', labelEn: 'Vietnamese (Tiếng Việt)', promptName: 'Vietnamese' },
  { code: 'th', nativeLabel: 'ไทย', labelKo: '태국어 (ไทย)', labelEn: 'Thai (ไทย)', promptName: 'Thai' },
  { code: 'id', nativeLabel: 'Bahasa Indonesia', labelKo: '인도네시아어', labelEn: 'Indonesian', promptName: 'Indonesian' },
  { code: 'ar', nativeLabel: 'العربية', labelKo: '아랍어 (العربية)', labelEn: 'Arabic (العربية)', promptName: 'Arabic' },
  { code: 'hi', nativeLabel: 'हिन्दी', labelKo: '힌디어 (हिन्दी)', labelEn: 'Hindi (हिन्दी)', promptName: 'Hindi' },
];

export function getTargetLanguageLabel(entry: TargetLanguageEntry, uiLang: UiLanguage): string {
  if (uiLang === 'ko') return entry.labelKo;
  if (uiLang === 'en') return entry.labelEn;
  return entry.nativeLabel;
}

export const STYLE_PRESETS: Record<StylePresetId, StylePresetDefinition> = {
  natural: {
    id: 'natural',
    nameKo: '자연스러운 의역',
    nameEn: 'Natural & Fluent',
    descKo: '블로그·에세이·일반 웹페이지에 어울리는 매끄러운 번역',
    descEn: 'Idiomatic, natural prose for blogs and general browsing',
    names: {
      ko: '자연스러운 의역',
      en: 'Natural & Fluent',
      ja: '自然な意訳',
      'zh-CN': '自然流畅',
      'zh-TW': '自然流暢',
      es: 'Natural y fluido',
    },
    descs: {
      ko: '블로그·에세이·일반 웹페이지에 어울리는 매끄러운 번역',
      en: 'Idiomatic, natural prose for blogs and general browsing',
      ja: 'ブログ・記事・一般Webページ向けの読みやすい自然な訳',
      'zh-CN': '适合博客、随笔与日常网页的自然地道译文',
      'zh-TW': '適合部落格、文章與日常網頁的自然流暢譯文',
      es: 'Prosa natural e idiomática para blogs y lectura diaria',
    },
    instruction:
      'Translate naturally and idiomatically so it reads smoothly to a native speaker while staying faithful to the original meaning and tone.',
  },
  tech: {
    id: 'tech',
    nameKo: 'IT · 기술 문서',
    nameEn: 'Tech & Docs',
    descKo: 'API·라이브러리·핵심 기술 용어는 원문을 유지하는 깔끔한 개발체',
    descEn: 'Preserves technical identifiers, APIs, and developer terminology',
    names: {
      ko: 'IT · 기술 문서',
      en: 'Tech & Docs',
      ja: 'IT・技術ドキュメント',
      'zh-CN': 'IT 与技术文档',
      'zh-TW': 'IT 與技術文件',
      es: 'Tecnología y Docs',
    },
    descs: {
      ko: 'API·라이브러리·핵심 기술 용어는 원문을 유지하는 깔끔한 개발체',
      en: 'Preserves technical identifiers, APIs, and developer terminology',
      ja: 'API・コード識別子・専門用語を適切に保つ開発者向け文体',
      'zh-CN': '保留 API、代码标识符与专业术语的清晰开发者译文',
      'zh-TW': '保留 API、程式碼識別字與專業術語的清晰開發者譯文',
      es: 'Conserva APIs, identificadores de código y terminología técnica',
    },
    instruction:
      'Translate for software engineers. Keep API names, CLI flags, code identifiers, library names, and standard developer terms in their original English when natural. Use concise, clear technical wording.',
  },
  news: {
    id: 'news',
    nameKo: '뉴스 · 아티클',
    nameEn: 'News & Editorial',
    descKo: '외신 기사·칼럼에 적합한 명확하고 객관적인 기사체',
    descEn: 'Clear, journalistic tone suitable for news and essays',
    names: {
      ko: '뉴스 · 아티클',
      en: 'News & Editorial',
      ja: 'ニュース・記事',
      'zh-CN': '新闻与专栏',
      'zh-TW': '新聞與專欄',
      es: 'Noticias y Artículos',
    },
    descs: {
      ko: '외신 기사·칼럼에 적합한 명확하고 객관적인 기사체',
      en: 'Clear, journalistic tone suitable for news and essays',
      ja: 'ニュース・論説に適した簡潔で客観的な報道文体',
      'zh-CN': '适合外媒报道与深度专栏的客观清晰新闻体',
      'zh-TW': '適合外媒報導與深度專欄的客觀清晰新聞體',
      es: 'Tono periodístico claro y objetivo para noticias y ensayos',
    },
    instruction:
      'Translate in a crisp, objective journalistic style. Preserve names, quotes, figures, and proper nouns accurately.',
  },
  academic: {
    id: 'academic',
    nameKo: '논문 · 학술',
    nameEn: 'Academic & Papers',
    descKo: '정확성 우선, 핵심 전문 용어는 번역어(원어) 형태로 병기',
    descEn: 'Precise scholarly tone with key technical terms kept alongside original',
    names: {
      ko: '논문 · 학술',
      en: 'Academic & Papers',
      ja: '論文・学術',
      'zh-CN': '学术与论文',
      'zh-TW': '學術與論文',
      es: 'Académico y Papers',
    },
    descs: {
      ko: '정확성 우선, 핵심 전문 용어는 번역어(원어) 형태로 병기',
      en: 'Precise scholarly tone with key technical terms kept alongside original',
      ja: '正確性重視。重要専門用語は原語を併記する学術文体',
      'zh-CN': '严谨准确，关键专业术语首次出现时附注英文原词',
      'zh-TW': '嚴謹準確，關鍵專業術語首次出現時附註英文原詞',
      es: 'Tono académico preciso con términos clave junto al original',
    },
    instruction:
      'Translate with high precision in a formal academic register. For specialized domain terminology, include the original term in parentheses on first mention when helpful.',
  },
  concise: {
    id: 'concise',
    nameKo: '간결 · 가독성 우선',
    nameEn: 'Concise & Scannable',
    descKo: '긴 만연체를 핵심 위주로 읽기 쉽게 다듬는 번역',
    descEn: 'Clean, tight phrasing that improves scannability of long sentences',
    names: {
      ko: '간결 · 가독성 우선',
      en: 'Concise & Scannable',
      ja: '簡潔・読みやすさ重視',
      'zh-CN': '简洁易读',
      'zh-TW': '簡潔易讀',
      es: 'Conciso y claro',
    },
    descs: {
      ko: '긴 만연체를 핵심 위주로 읽기 쉽게 다듬는 번역',
      en: 'Clean, tight phrasing that improves scannability of long sentences',
      ja: '長い複文を要点ごとに整理した素早く読める文体',
      'zh-CN': '拆解冗长长句，提炼清晰易扫读的精炼表达',
      'zh-TW': '拆解冗長長句，提煉清晰易掃讀的精煉表達',
      es: 'Redacción limpia y directa que facilita la lectura rápida',
    },
    instruction:
      'Translate concisely while preserving all factual information. Break overly convoluted clauses into clear, easy-to-scan phrasing.',
  },
};

export function getStylePresetName(id: StylePresetId, uiLang: UiLanguage): string {
  const preset = STYLE_PRESETS[id] ?? STYLE_PRESETS.natural;
  return preset.names[uiLang] ?? preset.nameEn;
}

export function getStylePresetDesc(id: StylePresetId, uiLang: UiLanguage): string {
  const preset = STYLE_PRESETS[id] ?? STYLE_PRESETS.natural;
  return preset.descs[uiLang] ?? preset.descEn;
}

export function getTargetLanguagePromptName(lang: TargetLanguage): string {
  return TARGET_LANGUAGES.find((l) => l.code === lang)?.promptName ?? 'Korean';
}

export function normalizeHost(raw?: string): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\*\./, '')
    .replace(/^www\./, '')
    .replace(/^\.+|\.+$/g, '');
}

/**
 * Resolves global + domain-scoped glossary terms for the active webpage.
 * Domain-specific rules override global entries with the same source term (with more
 * specific subdomains winning over parent domains), and results are sorted deterministically
 * by code point so Prompt Caching stays hot across all OS locales.
 */
export function resolveActiveGlossary(
  glossary: GlossaryEntry[] | undefined,
  pageDomain?: string,
): GlossaryEntry[] {
  if (!glossary || glossary.length === 0) return [];
  const host = normalizeHost(pageDomain);

  const bySource = new Map<string, GlossaryEntry>();

  // Pass 1: global entries
  for (const entry of glossary) {
    const src = entry.source.trim();
    const tgt = entry.target.trim();
    if (!src || !tgt) continue;
    if (!normalizeHost(entry.domain)) {
      bySource.set(src.toLowerCase(), { ...entry, source: src, target: tgt });
    }
  }

  // Pass 2: domain-scoped entries sorted by domain length ascending so more specific
  // subdomains (e.g. docs.react.dev) always override parent domains (e.g. react.dev).
  if (host) {
    const matchingDomainEntries: Array<{ entry: GlossaryEntry; src: string; tgt: string; domain: string }> = [];
    for (const entry of glossary) {
      const src = entry.source.trim();
      const tgt = entry.target.trim();
      const entryDomain = normalizeHost(entry.domain);
      if (!src || !tgt || !entryDomain) continue;
      if (host === entryDomain || host.endsWith(`.${entryDomain}`)) {
        matchingDomainEntries.push({ entry, src, tgt, domain: entryDomain });
      }
    }
    matchingDomainEntries.sort((a, b) => a.domain.length - b.domain.length);
    for (const item of matchingDomainEntries) {
      bySource.set(item.src.toLowerCase(), {
        ...item.entry,
        source: item.src,
        target: item.tgt,
        domain: item.domain,
      });
    }
  }

  return Array.from(bySource.values()).sort((a, b) => {
    const ak = a.source.toLowerCase();
    const bk = b.source.toLowerCase();
    return ak < bk ? -1 : ak > bk ? 1 : 0;
  });
}

/**
 * Combines user custom style instruction with active glossary terms into one deterministic
 * prompt string used for both systemPrompt and cache-key isolation.
 */
export function buildEffectiveStyleInstruction(
  customStyleInstruction?: string,
  glossary?: GlossaryEntry[],
  pageDomain?: string,
): string {
  const parts: string[] = [];
  const base = customStyleInstruction?.trim();
  if (base) parts.push(base);

  const activeGlossary = resolveActiveGlossary(glossary, pageDomain);
  if (activeGlossary.length > 0) {
    const rules = activeGlossary
      .slice(0, 60)
      .map((g) => `- ${g.source} => ${g.target}`)
      .join('\n');
    parts.push(
      `Mandatory terminology glossary (always translate these exact source terms as specified):\n${rules}`,
    );
  }

  return parts.join('\n');
}

function buildLanguageNaturalnessRules(
  targetLang: TargetLanguage,
  stylePreset: StylePresetId,
): string {
  const isFormalPlain = stylePreset === 'academic' || stylePreset === 'news';

  switch (targetLang) {
    case 'ko': {
      const register = isFormalPlain
        ? 'declarative plain register (해라체, e.g. ~다 / ~했다 / ~한다 — preserve original tense and mood faithfully)'
        : 'polite formal register (합쇼체, e.g. ~습니다 / ~했습니다 / ~하십시오 — preserve original tense and imperative mood faithfully)';
      return [
        'Korean naturalness & consistency rules:',
        '- Write crisp, idiomatic Korean that reads as if originally authored in Korean. Avoid translationese ("~하는 것은 ~입니다", "그것은", awkward passive "~되어지다", or literal idiom calques).',
        `- Keep ONE consistent speech level across EVERY item (${register}, unless user preference or prior context uses another level). Never mix polite and plain endings.`,
      ].join('\n');
    }

    case 'ja': {
      const register = isFormalPlain
        ? 'plain literary form (だ・である調 — preserve original tense and mood faithfully)'
        : 'polite form (です・ます調 — preserve original tense and imperative mood faithfully)';
      return [
        'Japanese naturalness & consistency rules:',
        '- Write crisp, idiomatic Japanese that reads naturally to native readers. Avoid stiff translationese (excessive pronouns like "それは/あなたは", unnatural passive "〜される", or literal idiom calques).',
        `- Keep ONE consistent speech level across EVERY item (${register}, unless user preference or prior context uses another level). Never mix です・ます and だ・である.`,
      ].join('\n');
    }

    case 'zh-CN':
      return [
        'Simplified Chinese naturalness & consistency rules:',
        '- Write crisp, idiomatic Mainland Simplified Chinese. Avoid stiff translationese ("当…的时候", excessive "的" chains, or literal passive "被…所" calques).',
        '- Use Simplified Chinese characters consistently and keep one unified register, tense, and terminology across every item.',
      ].join('\n');

    case 'zh-TW':
      return [
        'Traditional Chinese naturalness & consistency rules:',
        '- Write crisp, idiomatic Taiwan Traditional Chinese with natural local terminology. Avoid translationese and Mainland-only phrasing.',
        '- Use Traditional Chinese characters consistently and keep one unified register, tense, and terminology across every item.',
      ].join('\n');

    case 'en':
      return [
        'English naturalness & consistency rules:',
        '- Write crisp, idiomatic native English prose. Avoid stiff word-for-word calques, awkward syntax, or redundant filler.',
        '- Maintain one consistent tone, tense, and recurring technical terminology across every item.',
      ].join('\n');

    default: {
      const langName = getTargetLanguagePromptName(targetLang);
      return [
        `${langName} naturalness & consistency rules:`,
        `- Write crisp, idiomatic ${langName} that reads as if originally authored by a native speaker. Avoid literal source-language calques and awkward passive voice.`,
        '- Maintain ONE consistent formality/register (never mix formal and informal pronouns), tense, and recurring terminology across every item.',
      ].join('\n');
    }
  }
}

export function buildTranslationSystemPrompt(
  targetLang: TargetLanguage,
  stylePreset: StylePresetId,
  customInstruction?: string,
  _pageTitleMovedToUser?: string,
): string {
  const langName = getTargetLanguagePromptName(targetLang);
  const preset = STYLE_PRESETS[stylePreset] ?? STYLE_PRESETS.natural;
  const languageRules = buildLanguageNaturalnessRules(targetLang, stylePreset);

  // Keep systemPrompt 100% static across pages (pageTitle is sent in userPrompt) so Prompt Caching stays hot
  const lines = [
    `You are an expert webpage translator translating into ${langName}.`,
    `Style: ${preset.instruction}`,
    languageRules,
    customInstruction?.trim() ? `Additional user preference: ${customInstruction.trim()}` : '',
    'Critical formatting rules:',
    '1. Copy ONLY the exact inline XML placeholder tags (such as <t0>, </t0>, <c1/>) that appear in each input item, wrapping the matching translated phrase with the exact same tag IDs. Plain words without tags in the input must NEVER be wrapped in tags.',
    '2. Keep numbers, URLs, product names, and code identifiers intact.',
    '3. If [PAGE TITLE] or [PRIOR CONTEXT] appears above the JSON input, treat it as read-only reference to match terminology, pronoun reference, and speech level — NEVER translate or emit context items in the JSON output.',
    '4. Return ONLY valid JSON with the exact shape: {"translations":[{"id":"<id>","text":"<translated text>"}]} matching every input item id 1-to-1. Do not add commentary or markdown.',
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildBatchUserPrompt(
  items: TranslationItem[],
  options?: {
    pageTitle?: string;
    priorContext?: ContextPair[];
  },
): string {
  const jsonBody = JSON.stringify({
    items: items.map((item) => ({ id: item.id, text: item.text })),
  });

  const headerParts: string[] = [];
  const cleanTitle = options?.pageTitle?.trim().slice(0, 140);
  if (cleanTitle) {
    headerParts.push(`[PAGE TITLE — CONTEXT ONLY]: ${cleanTitle}`);
  }

  const validContext = (options?.priorContext ?? [])
    .filter((pair) => pair.source.trim().length > 0 && pair.translation.trim().length > 0)
    .slice(-2);
  if (validContext.length > 0) {
    headerParts.push('[PRIOR CONTEXT — READ ONLY, DO NOT TRANSLATE]:');
    for (const pair of validContext) {
      headerParts.push(`- SRC: ${pair.source.slice(0, 320)}\n  TR: ${pair.translation.slice(0, 320)}`);
    }
  }

  if (headerParts.length === 0) {
    return jsonBody;
  }

  headerParts.push('[TRANSLATE ONLY THE JSON ITEMS BELOW]:');
  headerParts.push(jsonBody);
  return headerParts.join('\n');
}

/**
 * High-precision post-editing prompt used when the user clicks "정밀 다듬기" on a paragraph
 * (runs on the provider's Quality model for that single paragraph only).
 */
export function buildPolishSystemPrompt(
  targetLang: TargetLanguage,
  stylePreset: StylePresetId,
  customInstruction?: string,
): string {
  return [
    buildTranslationSystemPrompt(targetLang, stylePreset, customInstruction),
    'You are performing high-precision editorial POST-EDITING on a single draft translation.',
    'Elevate idiomatic flow, technical precision, and nuance while preserving every exact <tN>/</tN>/<cN/> inline XML tag from SOURCE.',
  ].join('\n');
}

export function buildPolishUserPrompt(params: {
  id: string;
  sourceText: string;
  draftText: string;
  pageTitle?: string;
  priorContext?: ContextPair[];
}): string {
  const headerParts: string[] = [];
  if (params.pageTitle?.trim()) {
    headerParts.push(`[PAGE TITLE — CONTEXT ONLY]: ${params.pageTitle.trim().slice(0, 140)}`);
  }
  const validContext = (params.priorContext ?? []).slice(-2);
  if (validContext.length > 0) {
    headerParts.push('[PRIOR CONTEXT — READ ONLY]:');
    for (const pair of validContext) {
      headerParts.push(`- SRC: ${pair.source.slice(0, 320)}\n  TR: ${pair.translation.slice(0, 320)}`);
    }
  }
  headerParts.push(
    JSON.stringify({
      items: [
        {
          id: params.id,
          source: params.sourceText,
          draft: params.draftText,
        },
      ],
    }),
  );
  return headerParts.join('\n');
}

/**
 * Concise nuance/idiom/jargon explainer prompt for the Selection Card's "Explain" button.
 * Reuses the exact structured JSON output contract so all 3 provider adapters work identically.
 */
export function buildExplainSystemPrompt(targetLang: TargetLanguage): string {
  const langName = getTargetLanguagePromptName(targetLang);
  return [
    `You are a concise, helpful reading companion explaining a highlighted phrase or sentence in ${langName}.`,
    'Guidelines:',
    `- Write entirely in clear, natural ${langName} (keep key foreign idioms, expressions, or technical terms in quotes when explaining them).`,
    '- Format as 2 to 4 short plain-text bullet lines starting with "• " (under ~120 words total). Do NOT use markdown headings (#) or bold (**).',
    '- Cover: (1) core nuance / real meaning in context, (2) any idioms, cultural references, grammar, or technical jargon worth noting, and (3) a quick plain-language takeaway if helpful.',
    '- Return ONLY valid JSON with the exact shape: {"translations":[{"id":"exp","text":"<bulleted explanation>"}]}. Do not add commentary or markdown fences.',
  ].join('\n');
}

export function buildExplainUserPrompt(params: {
  text: string;
  translatedText?: string;
  pageTitle?: string;
}): string {
  const parts: string[] = [];
  const cleanTitle = params.pageTitle?.trim().slice(0, 140);
  if (cleanTitle) {
    parts.push(`[PAGE TITLE — CONTEXT ONLY]: ${cleanTitle}`);
  }
  parts.push(
    JSON.stringify({
      items: [
        {
          id: 'exp',
          source: params.text,
          ...(params.translatedText?.trim() ? { translation: params.translatedText.trim() } : {}),
        },
      ],
    }),
  );
  return parts.join('\n');
}

/**
 * Crisp 1-click webpage TL;DR summary prompt reusing the exact JSON output contract
 * across Gemini, OpenAI, Anthropic, and Custom/Local OpenAI-compatible endpoints.
 */
export function buildSummarySystemPrompt(targetLang: TargetLanguage): string {
  const langName = getTargetLanguagePromptName(targetLang);
  return [
    `You are an expert reading assistant producing a crisp webpage TL;DR summary in ${langName}.`,
    'Guidelines:',
    `- Write entirely in natural, scannable ${langName}.`,
    '- Format: start with ONE concise overview sentence summarizing the page, followed by a blank line and 3 to 5 short plain-text bullet lines starting with "• " capturing the key takeaways, arguments, or numbers.',
    '- Do NOT use markdown headings (#), bold (**), or extra preambles.',
    '- Return ONLY valid JSON with the exact shape: {"translations":[{"id":"sum","text":"<summary>"}]}.',
  ].join('\n');
}

export function buildSummaryUserPrompt(params: {
  title?: string;
  content: string;
}): string {
  const parts: string[] = [];
  const cleanTitle = params.title?.trim().slice(0, 180);
  if (cleanTitle) {
    parts.push(`[PAGE TITLE]: ${cleanTitle}`);
  }
  parts.push(
    JSON.stringify({
      items: [
        {
          id: 'sum',
          content: params.content.slice(0, 10_000),
        },
      ],
    }),
  );
  return parts.join('\n');
}

/**
 * Resiliently parses structured JSON batch translation responses from cloud or local LLMs,
 * stripping reasoning blocks (`<think>...</think>`) and markdown code fences, scanning all
 * top-level JSON objects, and coercing numeric IDs to strings.
 */
export function parseBatchTranslationResponse(
  rawText: string,
  expectedItems: TranslationItem[],
): Record<string, string> {
  const withoutThinking = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cleaned = stripCodeFences(withoutThinking);
  const candidates = extractJsonObjects(cleaned);
  if (candidates.length === 0) {
    throw new Error('Response did not contain a valid JSON object');
  }

  const expectedIds = new Set(expectedItems.map((i) => i.id));
  let parsedAnyJson = false;
  let lastParseError = '';

  for (const candidate of candidates) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidate);
      parsedAnyJson = true;
    } catch (err) {
      lastParseError = (err as Error).message;
      continue;
    }

    const result: Record<string, string> = {};
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.translations)) {
        for (const entry of obj.translations) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as Record<string, unknown>;
          const rawId = rec.id;
          const id =
            typeof rawId === 'string'
              ? rawId
              : typeof rawId === 'number'
                ? String(rawId)
                : null;
          if (id !== null && typeof rec.text === 'string' && expectedIds.has(id)) {
            result[id] = rec.text;
          }
        }
      } else {
        // Fallback: handle direct map shape {"0": "...", "1": "..."} if a model simplifies the schema
        for (const [key, val] of Object.entries(obj)) {
          if (expectedIds.has(key) && typeof val === 'string') {
            result[key] = val;
          }
        }
      }
    }

    if (Object.keys(result).length > 0) {
      return result;
    }
  }

  if (!parsedAnyJson) {
    throw new Error(`Invalid JSON payload: ${lastParseError}`);
  }
  throw new Error('Parsed JSON contained zero matching translation IDs');
}

function stripCodeFences(text: string): string {
  const match = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1] ? match[1].trim() : text;
}

function extractJsonObjects(text: string): string[] {
  const results: string[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else {
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        if (depth === 0) {
          start = i;
        }
        depth++;
      } else if (ch === '}') {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start !== -1) {
            results.push(text.slice(start, i + 1));
            start = -1;
          }
        }
      }
    }
  }

  return results;
}
