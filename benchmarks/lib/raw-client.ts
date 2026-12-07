import { DEFAULT_MODELS } from '../../src/core/providers/pricing';
import type { ProviderId, TokenUsage } from '../../src/core/types';

export interface RawLlmCallParams {
  provider: ProviderId;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  /** Optional Gemini responseSchema for guaranteed valid JSON escaping */
  geminiResponseSchema?: Record<string, unknown>;
  /** Keep thinking minimal/low for translation; allow medium for Judge */
  reasoningMode?: 'translation' | 'judge';
  maxOutputTokens?: number;
  dryRun?: boolean;
}

export interface RawLlmResponse {
  text: string;
  usage: TokenUsage;
  latencyMs: number;
  model: string;
}

function getGeminiThinkingLevel(
  model: string,
  mode: 'translation' | 'judge',
): 'MINIMAL' | 'LOW' | 'MEDIUM' | null {
  const m = model.toLowerCase();
  if (mode === 'judge') {
    if (m.startsWith('gemini-3.') || m.startsWith('gemini-4-')) return 'LOW';
    return null;
  }
  if (
    m.startsWith('gemini-3.5-flash-lite') ||
    m.startsWith('gemini-3.6-flash') ||
    m.startsWith('gemini-3.1-flash-lite')
  ) {
    return 'MINIMAL';
  }
  if (m.startsWith('gemini-3.8-flash') || m.startsWith('gemini-4-')) {
    return 'LOW';
  }
  return null;
}

function getOpenAiReasoningEffort(model: string): 'none' | 'low' | null {
  const m = model.toLowerCase();
  if (m.startsWith('gpt-6-luna')) return 'none';
  if (m.startsWith('gpt-6') || m.startsWith('gpt-5')) return 'low';
  return null;
}

function approxTokens(text: string): number {
  return Math.max(8, Math.ceil(text.length / 3.6));
}

function simulateDryRun(params: RawLlmCallParams): RawLlmResponse {
  const isQuality =
    params.model === DEFAULT_MODELS[params.provider].quality ||
    params.model.includes('sonnet') ||
    params.model.includes('sol') ||
    params.model.includes('3.8-flash') ||
    params.model.includes('4-hydrogen');

  const inputTokens = approxTokens(params.systemPrompt + '\n' + params.userPrompt);
  // Simulate realistic prompt caching on shared document briefs
  const hasBrief = params.systemPrompt.includes('DOCUMENT BRIEF');
  const cachedTokens = hasBrief ? Math.floor(approxTokens(params.systemPrompt) * 0.85) : 0;

  // 1. Page Scout simulation
  if (params.systemPrompt.includes('Document Brief Extractor')) {
    const mockBrief = JSON.stringify({
      domain: 'Technology & AI Engineering',
      tone: 'Clear, precise Korean technical prose (~합니다/~이다)',
      glossary: [
        { source: 'local-first', target: '로컬 우선' },
        { source: 'optimistic UI', target: '낙관적 UI' },
        { source: 'tombstone', target: '툼스톤' },
        { source: 'compaction', target: '컴팩션' },
        { source: 'backpressure', target: '백프레셔' },
        { source: 'inference-time compute', target: '추론 시점 연산' },
        { source: 'token budget', target: '토큰 예산' },
        { source: 'tail latency', target: '꼬리 지연 시간' },
        { source: 'calibration', target: '보정(캘리브레이션)' },
        { source: 'selective escalation', target: '선택적 에스컬레이션' },
        { source: 'subscription fatigue', target: '구독 피로' },
        { source: 'bring-your-own-key', target: 'BYOK(직접 키 연동)' },
        { source: 'vendor lock-in', target: '벤더 종속' },
        { source: 'sticker shock', target: '요금 충격' },
      ],
      keepEnglish: ['IndexedDB', 'CRDT', 'Wi-Fi', 'Web Worker', 'GitHub'],
    });
    return {
      text: mockBrief,
      usage: { inputTokens, outputTokens: approxTokens(mockBrief), cachedTokens: 0 },
      latencyMs: 320,
      model: params.model,
    };
  }

  // 2. Blind Judge simulation
  if (params.systemPrompt.includes('blind translation quality evaluator')) {
    const judgeJson = JSON.stringify({
      scores: {
        accuracy: 8.8,
        fluency: 8.6,
        terminology: 9.1,
        tone: 8.7,
      },
      summary: '[DRY-RUN] 용어 일관성과 인라인 태그 보존이 안정적이며 문맥이 자연스럽습니다.',
    });
    return {
      text: judgeJson,
      usage: { inputTokens, outputTokens: approxTokens(judgeJson), cachedTokens: 0 },
      latencyMs: 410,
      model: params.model,
    };
  }

  // 3. Compact delimiter format simulation
  if (params.systemPrompt.includes('@@<id>@@')) {
    const lines = params.userPrompt
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('@@'));
    const outLines = lines.map((line) => {
      const m = line.match(/^@@([^@]+)@@\s*(.*)$/);
      if (!m) return line;
      const [, id, src] = m;
      return `@@${id}@@ [한국어 번역:${isQuality ? '고품질' : '경량'}] ${mockKoreanize(src ?? '', hasBrief)}`;
    });
    const text = outLines.join('\n');
    return {
      text,
      usage: { inputTokens, outputTokens: approxTokens(text), cachedTokens },
      latencyMs: isQuality ? 920 : 410,
      model: params.model,
    };
  }

  // 4. Standard JSON batch simulation (Translation or Post-Edit)
  let parsedItems: Array<{ id: string; text?: string; source?: string }> = [];
  try {
    const body = JSON.parse(params.userPrompt) as {
      items?: Array<{ id: string; text?: string; source?: string }>;
    };
    parsedItems = body.items ?? [];
  } catch {
    parsedItems = [];
  }

  const translations = parsedItems.map((item) => {
    const src = item.text ?? item.source ?? '';
    return {
      id: item.id,
      text: `[한국어 번역:${isQuality ? '고품질' : '경량'}] ${mockKoreanize(src, hasBrief)}`,
    };
  });
  const text = JSON.stringify({ translations });

  return {
    text,
    usage: { inputTokens, outputTokens: approxTokens(text), cachedTokens },
    latencyMs: isQuality ? 1050 : 480,
    model: params.model,
  };
}

function mockKoreanize(src: string, consistentGlossary: boolean): string {
  // Preserve placeholders verbatim and emit Korean-dominant simulated text so QE gate
  // realistically escalates only complex/idiomatic paragraphs in --dry-run mode.
  const placeholders = src.match(/\[\[(?:\/?[tc]\d+)\]\]|<(?:\/?[tc]\d+)>/g) ?? [];
  const pairs: Array<[RegExp, string, string]> = [
    [/local-first/gi, '로컬 우선', '로컬 퍼스트'],
    [/optimistic UI/gi, '낙관적 UI', '선반영 UI'],
    [/tombstone/gi, '툼스톤', '삭제 표시'],
    [/compaction/gi, '컴팩션', '압축 정리'],
    [/backpressure/gi, '백프레셔', '역압 제어'],
    [/inference-time compute/gi, '추론 시점 연산', '추론 연산'],
    [/token budget/gi, '토큰 예산', '토큰 한도'],
    [/tail latency/gi, '꼬리 지연 시간', '후미 지연'],
    [/calibration/gi, '보정(캘리브레이션)', '신뢰도 보정'],
    [/selective escalation/gi, '선택적 에스컬레이션', '선별적 상향 처리'],
    [/subscription fatigue/gi, '구독 피로', '구독 피로감'],
    [/bring-your-own-key/gi, 'BYOK(직접 키 연동)', '키 직접 입력 방식'],
    [/vendor lock-in/gi, '벤더 종속', '특정 업체 종속'],
    [/sticker shock/gi, '요금 충격', '가격 충격'],
  ];

  const matchedTerms: string[] = [];
  for (const [re, consistentTerm, driftTerm] of pairs) {
    if (re.test(src)) {
      matchedTerms.push(consistentGlossary ? consistentTerm : driftTerm);
    }
  }

  const termClause = matchedTerms.length > 0 ? ` 핵심 개념(${matchedTerms.join(', ')})을 포함하여` : '';
  const placeholderSuffix = placeholders.length > 0 ? ` ${placeholders.join(' ')}` : '';
  return `이 문단은 원문의 문맥과 어조를 자연스러운 한국어로 옮긴 시뮬레이션 번역이며,${termClause} 문서 전반의 일관성을 유지합니다.${placeholderSuffix}`;
}

export async function callRawLlm(params: RawLlmCallParams): Promise<RawLlmResponse> {
  if (params.dryRun) {
    return simulateDryRun(params);
  }

  const started = performance.now();
  const mode = params.reasoningMode ?? 'translation';

  if (params.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model,
    )}:generateContent`;

    const generationConfig: Record<string, unknown> = {};
    if (params.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
      if (params.geminiResponseSchema) {
        generationConfig.responseSchema = params.geminiResponseSchema;
      }
    }
    if (params.maxOutputTokens) {
      generationConfig.maxOutputTokens = params.maxOutputTokens;
    }
    const thinkingLevel = getGeminiThinkingLevel(params.model, mode);
    if (thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
        generationConfig,
      }),
    });

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
        cachedContentTokenCount?: number;
      };
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}: ${data.error?.message ?? 'Unknown error'}`);
    }

    return {
      text: data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '',
      usage: {
        inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
        outputTokens:
          (data.usageMetadata?.candidatesTokenCount ?? 0) +
          (data.usageMetadata?.thoughtsTokenCount ?? 0),
        cachedTokens: data.usageMetadata?.cachedContentTokenCount ?? 0,
      },
      latencyMs: Math.round(performance.now() - started),
      model: params.model,
    };
  }

  if (params.provider === 'openai') {
    const payload: Record<string, unknown> = {
      model: params.model,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    };
    if (params.jsonMode) {
      payload.response_format = { type: 'json_object' };
    }
    if (params.maxOutputTokens) {
      payload.max_completion_tokens = params.maxOutputTokens;
    }
    const effort = getOpenAiReasoningEffort(params.model);
    if (effort) {
      payload.reasoning_effort = effort;
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
      };
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(`OpenAI HTTP ${res.status}: ${data.error?.message ?? 'Unknown error'}`);
    }

    return {
      text: data.choices?.[0]?.message?.content ?? '',
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
        cachedTokens: data.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
      latencyMs: Math.round(performance.now() - started),
      model: params.model,
    };
  }

  // Anthropic Claude Messages API with ephemeral system prompt caching + 5.x thinking control
  const lowerModel = params.model.toLowerCase();
  const thinkingControls: Record<string, unknown> =
    mode === 'judge'
      ? lowerModel.includes('sonnet-5') || lowerModel.includes('haiku-5')
        ? { output_config: { effort: 'low' } }
        : {}
      : lowerModel.includes('haiku-5')
        ? { thinking: { type: 'disabled' }, output_config: { effort: 'low' } }
        : lowerModel.includes('sonnet-5') || lowerModel.includes('opus-5')
          ? { thinking: { type: 'between_tools' }, output_config: { effort: 'low' } }
          : {};

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': params.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxOutputTokens ?? 4096,
      ...thinkingControls,
      system: [
        {
          type: 'text',
          text: params.systemPrompt,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [{ role: 'user', content: params.userPrompt }],
    }),
  });

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(`Anthropic HTTP ${res.status}: ${data.error?.message ?? 'Unknown error'}`);
  }

  const cachedTokens = data.usage?.cache_read_input_tokens ?? 0;
  const inputTokens =
    (data.usage?.input_tokens ?? 0) +
    cachedTokens +
    (data.usage?.cache_creation_input_tokens ?? 0);

  return {
    text:
      data.content
        ?.filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join('') ?? '',
    usage: {
      inputTokens,
      outputTokens: data.usage?.output_tokens ?? 0,
      cachedTokens,
    },
    latencyMs: Math.round(performance.now() - started),
    model: params.model,
  };
}
