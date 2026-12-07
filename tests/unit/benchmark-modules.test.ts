import { describe, expect, it } from 'vitest';
import {
  buildCompactUserPrompt,
  parseCompactBatchResponse,
} from '../../benchmarks/lib/compact-format';
import {
  checkPlaceholdersPreserved,
  evaluateParagraphQe,
  hasHighComplexityNuance,
  selectDefectOnlyBatch,
} from '../../benchmarks/lib/qe-gate';
import {
  convertBracketToXml,
  convertXmlToBracket,
  measureKoreanEndingConsistency,
  sanitizeTranslatedTags,
  splitByBatchPlan,
} from '../../benchmarks/lib/r4-experiments';
import { formatBriefPrefix, parseDocumentBrief } from '../../benchmarks/lib/scout';

describe('Benchmark Scout & Glossary Prefix', () => {
  it('parses both array and object-map DocumentBrief JSON and strips closing [[/cN]] tags', () => {
    const briefArr = parseDocumentBrief(
      '```json\n{"domain":"Distributed Systems","tone":"Crisp tech","glossary":[{"source":"tombstone","target":"툼스톤"}],"keepEnglish":["CRDT"]}\n```',
    );
    expect(briefArr.domain).toBe('Distributed Systems');
    expect(briefArr.glossary).toEqual([{ source: 'tombstone', target: '툼스톤' }]);

    const briefObj = parseDocumentBrief(
      '{"domain":"Sync","tone":"~합니다","glossary":{"local-first":"로컬 우선","IndexedDB[[/c1]]":"IndexedDB"},"keepEnglish":["IndexedDB","local-first"]}',
    );
    expect(briefObj.glossary).toEqual([
      { source: 'local-first', target: '로컬 우선' },
      { source: 'IndexedDB', target: 'IndexedDB' },
    ]);
    expect(briefObj.keepEnglish).toEqual([]);

    const prefix = formatBriefPrefix(briefArr);
    expect(prefix).toContain('DOCUMENT BRIEF');
    expect(prefix).toContain('tombstone=툼스톤');
    expect(prefix).toContain('CRDT');
    expect(prefix).not.toContain('[[tN]]');
  });
});

describe('Deterministic QE Gate', () => {
  it('detects placeholder corruption, glossary violations, and untranslated leaks', () => {
    expect(
      checkPlaceholdersPreserved(
        'Use [[t0]]local-first[[/t0]] with [[c1]]IndexedDB[[/c1]].',
        '[[c1]]IndexedDB[[/c1]]와 함께 [[t0]]로컬 우선[[/t0]]을 쓰세요.',
      ),
    ).toBe(true);

    expect(
      checkPlaceholdersPreserved(
        'Use [[t0]]local-first[[/t0]] with [[c1]]IndexedDB[[/c1]].',
        '[[c1]]IndexedDB와 함께 [[t0]]로컬 우선[[/t0]]을 쓰세요.',
      ),
    ).toBe(false);

    expect(
      checkPlaceholdersPreserved(
        'Use [[t0]]local-first[[/t0]] with [[c1]].',
        '로컬 우선을 쓰세요.',
      ),
    ).toBe(false);

    const flagged = evaluateParagraphQe({
      id: 'p3',
      source: 'Instead of erasing rows, the client writes a [[t0]]tombstone[[/t0]] marker for offline replicas.',
      translated: '행을 지우는 대신 클라이언트는 오프라인 복제본을 위해 삭제 마커를 기록합니다.',
      targetLang: 'ko',
      brief: {
        domain: 'Systems',
        tone: 'Tech',
        glossary: [{ source: 'tombstone', target: '툼스톤' }],
        keepEnglish: [],
      },
    });

    expect(flagged.shouldEscalate).toBe(true);
    expect(flagged.reasons).toContain('placeholder_mismatch');
    expect(flagged.reasons).toContain('glossary_violation');
    expect(selectDefectOnlyBatch([flagged])).toHaveLength(1);

    expect(
      hasHighComplexityNuance(
        '"It is death by a thousand cuts," says Mina — an idiomatic critique that pushes users to vote with their wallets.',
      ),
    ).toBe(true);
  });
});

describe('Compact Delimiter Output Format', () => {
  it('encodes and parses @@id@@ lines while preserving inline placeholders and tracking missing IDs', () => {
    const items = [
      { id: 'p1', text: 'Use [[c0]]IndexedDB[[/c0]] locally.' },
      { id: 'p2', text: 'Second paragraph.' },
      { id: 'p3', text: 'Third paragraph.' },
    ];
    expect(buildCompactUserPrompt(items)).toContain('@@p1@@ Use [[c0]]IndexedDB[[/c0]] locally.');

    const raw = [
      '@@p1@@ 로컬에서 [[c0]]IndexedDB[[/c0]]를 사용합니다.',
      '@@p2@@ 두 번째 문단입니다.',
      '이어지는 줄입니다.',
    ].join('\n');

    const { parsed, missingIds } = parseCompactBatchResponse(raw, items);
    expect(parsed.p1).toBe('로컬에서 [[c0]]IndexedDB[[/c0]]를 사용합니다.');
    expect(parsed.p2).toBe('두 번째 문단입니다. 이어지는 줄입니다.');
    expect(missingIds).toEqual(['p3']);
  });
});

describe('Round 4 Tag Sanitizer, Ending Checker, and Progressive Batching', () => {
  it('strips hallucinated extra tags at 0 cost while flagging genuinely missing tags', () => {
    const src = 'Writes a [[t0]]tombstone[[/t0]] marker with logical clock.';
    const hallucinated = '[[t0]]삭제 마커[[/t0]]와 [[t1]]논리 시계[[/t1]]를 기록합니다.';
    const res = sanitizeTranslatedTags(src, hallucinated, 'bracket');
    expect(res.rawOk).toBe(false);
    expect(res.sanitizedOk).toBe(true);
    expect(res.extraTagsStripped).toBe(2);
    expect(res.missingRequiredTags).toBe(0);
    expect(res.sanitizedText).toBe('[[t0]]삭제 마커[[/t0]]와 논리 시계를 기록합니다.');

    const xmlSrc = convertBracketToXml(src);
    expect(xmlSrc).toBe('Writes a <t0>tombstone</t0> marker with logical clock.');
    const xmlMissing = '삭제 마커와 <t1>논리 시계</t1>를 기록합니다.';
    const xmlRes = sanitizeTranslatedTags(xmlSrc, xmlMissing, 'xml');
    expect(xmlRes.sanitizedOk).toBe(false);
    expect(xmlRes.missingRequiredTags).toBe(2);
    expect(convertXmlToBracket('<t0>삭제 마커</t0>')).toBe('[[t0]]삭제 마커[[/t0]]');
  });

  it('measures Korean sentence ending consistency and batch-boundary switches', () => {
    const stats = measureKoreanEndingConsistency(['p1', 'p2', 'p3', 'p4'], {
      p1: '첫 번째 문단입니다.',
      p2: '두 번째 문단입니다.',
      p3: '세 번째 문단이다.',
      p4: '네 번째 문단입니다.',
    });
    expect(stats.politeCount).toBe(3);
    expect(stats.plainCount).toBe(1);
    expect(stats.dominantPct).toBe(75);
    expect(stats.switches).toBe(2);
  });

  it('splits 40 items into progressive 3+10+10+10+7 batches', () => {
    const items = Array.from({ length: 40 }, (_, i) => i + 1);
    const batches = splitByBatchPlan(items, [3, 10]);
    expect(batches.map((b) => b.length)).toEqual([3, 10, 10, 10, 7]);
  });
});
