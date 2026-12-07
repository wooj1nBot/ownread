import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MODELS } from '../src/core/providers/pricing';
import type { ProviderId, TargetLanguage } from '../src/core/types';
import { BENCHMARK_ARTICLES, type BenchmarkArticle } from './datasets/articles';
import { LONG_ENGINEERING_ARTICLE } from './datasets/long-article';
import { evaluateWithBlindJudge, type JudgeScores } from './lib/judge';
import {
  executeR4Variant,
  FIXED_BRIEFS_FOR_EXP_B,
  type R4RunResult,
} from './lib/r4-experiments';

interface R4EvaluatedRun {
  run: R4RunResult;
  judge?: JudgeScores;
}

function loadDotEnv(envPath: string): void {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

function fmtUsd(v: number): string {
  if (v === 0) return '$0.0000';
  if (v < 0.01) return `$${v.toFixed(5)}`;
  return `$${v.toFixed(4)}`;
}

function buildR4MarkdownReport(params: {
  timestamp: string;
  dryRun: boolean;
  runs: R4EvaluatedRun[];
}): string {
  const lines: string[] = [];
  lines.push('# OwnRead Round 4 Deep Experiments Report (Exp A · Exp B · Exp C)');
  lines.push('');
  lines.push(`- **Run Time:** ${params.timestamp}${params.dryRun ? ' *(DRY-RUN)*' : ''}`);
  lines.push('');

  const experiments: Array<{ id: R4RunResult['experiment']; title: string }> = [
    {
      id: 'ExpA_FluencyContext',
      title: 'Experiment A: Anti-Translationese Prompt & Read-Only Sliding Context (3 Articles, 30 Paragraphs)',
    },
    {
      id: 'ExpB_TagSyntax',
      title: 'Experiment B: Inline Tag Syntax A/B (`[[t0]]` vs `<t0>`) + 0-Cost Client Tag Sanitizer (With Fixed Glossary)',
    },
    {
      id: 'ExpC_LongScale',
      title: 'Experiment C: 40-Paragraph Long-Article Scale + Progressive Batching (3+10+10+10+7) + Prompt Caching',
    },
  ];

  const providers = Array.from(new Set(params.runs.map((r) => r.run.provider)));

  for (const exp of experiments) {
    const expRuns = params.runs.filter((r) => r.run.experiment === exp.id);
    if (expRuns.length === 0) continue;

    lines.push(`## ${exp.title}`);
    lines.push('');

    for (const provider of providers) {
      const pRuns = expRuns.filter((r) => r.run.provider === provider);
      if (pRuns.length === 0) continue;

      lines.push(`### Provider: \`${provider}\``);
      lines.push('');
      lines.push(
        '| Variant | Total Cost | In / Cached / Out | Avg Lat | 1st Batch | Raw Tags | Sanitized Tags | Extra Stripped / Missing | Ending Consist. (Switches) | Glossary | Judge (Acc/Flu/Term/Tone) |',
      );
      lines.push(
        '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      );

      const variants = Array.from(new Set(pRuns.map((r) => r.run.variant)));
      for (const variant of variants) {
        const vRuns = pRuns.filter((r) => r.run.variant === variant);
        const label = vRuns[0]!.run.label;
        const cost = vRuns.reduce((s, r) => s + r.run.totalCostUsd, 0);
        const inTok = vRuns.reduce((s, r) => s + r.run.inputTokens, 0);
        const cacheTok = vRuns.reduce((s, r) => s + r.run.cachedTokens, 0);
        const outTok = vRuns.reduce((s, r) => s + r.run.outputTokens, 0);
        const avgLat = Math.round(vRuns.reduce((s, r) => s + r.run.totalLatencyMs, 0) / vRuns.length);
        const firstLat = Math.round(
          vRuns.reduce((s, r) => s + r.run.firstBatchLatencyMs, 0) / vRuns.length,
        );
        const rawTag = vRuns.reduce((s, r) => s + r.run.rawTagOkPct, 0) / vRuns.length;
        const sanTag = vRuns.reduce((s, r) => s + r.run.sanitizedTagOkPct, 0) / vRuns.length;
        const extra = vRuns.reduce((s, r) => s + r.run.extraTagsStripped, 0);
        const missing = vRuns.reduce((s, r) => s + r.run.missingRequiredTags, 0);
        const endingPct = vRuns.reduce((s, r) => s + r.run.endingDominantPct, 0) / vRuns.length;
        const switches = vRuns.reduce((s, r) => s + r.run.endingSwitches, 0);

        const gVals = vRuns
          .map((r) => r.run.glossaryCompliancePct)
          .filter((v): v is number => v !== null);
        const glossText =
          gVals.length > 0
            ? `${(gVals.reduce((s, v) => s + v, 0) / gVals.length).toFixed(1)}%`
            : '—';

        const jRuns = vRuns.map((r) => r.judge).filter((j): j is JudgeScores => Boolean(j));
        let judgeText = '—';
        if (jRuns.length > 0) {
          const avgOverall = jRuns.reduce((s, j) => s + j.overall, 0) / jRuns.length;
          const avgAcc = jRuns.reduce((s, j) => s + j.accuracy, 0) / jRuns.length;
          const avgFlu = jRuns.reduce((s, j) => s + j.fluency, 0) / jRuns.length;
          const avgTerm = jRuns.reduce((s, j) => s + j.terminology, 0) / jRuns.length;
          const avgTone = jRuns.reduce((s, j) => s + j.tone, 0) / jRuns.length;
          judgeText = `**${avgOverall.toFixed(2)}** (${avgAcc.toFixed(1)}/${avgFlu.toFixed(1)}/${avgTerm.toFixed(1)}/${avgTone.toFixed(1)})`;
        }

        lines.push(
          `| ${label} | ${fmtUsd(cost)} | ${inTok.toLocaleString()} / ${cacheTok.toLocaleString()} / ${outTok.toLocaleString()} | ${avgLat}ms | ${firstLat}ms | ${rawTag.toFixed(1)}% | ${sanTag.toFixed(1)}% | ${extra} / ${missing} | ${endingPct.toFixed(1)}% (${switches}) | ${glossText} | ${judgeText} |`,
        );
      }

      lines.push('');
    }
  }

  // Human inspection samples for Exp A (pay-once-software p1 idiom) & Exp C (edge-cache-40 boundary p14/p15/p36)
  lines.push('## Human Inspection Samples');
  lines.push('');
  const payOnce = BENCHMARK_ARTICLES.find((a) => a.id === 'pay-once-software')!;
  lines.push(`### Exp A Idiom Sample (\`pay-once-software\` p1):`);
  lines.push(`> **Source:** ${payOnce.paragraphs[0]!.text}`);
  lines.push('');
  for (const r of params.runs.filter(
    (x) => x.run.experiment === 'ExpA_FluencyContext' && x.run.articleId === 'pay-once-software',
  )) {
    lines.push(`- **${r.run.provider} / ${r.run.variant}**: ${r.run.translations.p1 ?? ''}`);
  }
  lines.push('');

  lines.push(`### Exp C Long-Article Quote & Boundary Samples (\`edge-cache-40\` p15 & p38):`);
  lines.push(`> **Source (p15):** ${LONG_ENGINEERING_ARTICLE.paragraphs[14]!.text}`);
  lines.push('');
  for (const r of params.runs.filter((x) => x.run.experiment === 'ExpC_LongScale')) {
    lines.push(`- **${r.run.provider} / ${r.run.variant}**: ${r.run.translations.p15 ?? ''}`);
  }
  lines.push('');
  lines.push(`> **Source (p38):** ${LONG_ENGINEERING_ARTICLE.paragraphs[37]!.text}`);
  lines.push('');
  for (const r of params.runs.filter((x) => x.run.experiment === 'ExpC_LongScale')) {
    lines.push(`- **${r.run.provider} / ${r.run.variant}**: ${r.run.translations.p38 ?? ''}`);
  }

  return lines.join('\n');
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(new URL('..', import.meta.url).pathname);
  loadDotEnv(path.join(repoRoot, '.env'));

  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const enableJudge = argv.includes('--judge');
  const providerArg = argv.find((a) => a.startsWith('--provider='))?.slice('--provider='.length) as
    | ProviderId
    | 'all'
    | undefined;
  const targetLang: TargetLanguage = 'ko';

  const envKeys: Partial<Record<ProviderId, string>> = {
    gemini: process.env.GEMINI_API_KEY?.trim(),
    openai: process.env.OPENAI_API_KEY?.trim(),
    anthropic: process.env.ANTHROPIC_API_KEY?.trim(),
  };

  const allConfigured = (['gemini', 'openai', 'anthropic'] as ProviderId[]).filter((p) =>
    Boolean(envKeys[p]),
  );
  const activeProviders: ProviderId[] = dryRun
    ? providerArg && providerArg !== 'all'
      ? [providerArg]
      : ['gemini', 'openai', 'anthropic']
    : providerArg && providerArg !== 'all'
      ? allConfigured.filter((p) => p === providerArg)
      : allConfigured;

  if (activeProviders.length === 0) {
    console.error('❌ No matching API key found in .env');
    process.exit(1);
  }

  const judgeProvider: ProviderId = envKeys.gemini ? 'gemini' : activeProviders[0]!;
  const judgeKey = dryRun ? 'dry-run' : envKeys[judgeProvider]!;

  console.log('\nOwnRead Round 4 Deep Experiments (Exp A · Exp B · Exp C)');
  console.log(`- Mode:      ${dryRun ? 'DRY-RUN' : 'LIVE API'}`);
  console.log(`- Providers: ${activeProviders.join(', ')}`);
  console.log(`- Judge:     ${enableJudge ? `Enabled (${judgeProvider})` : 'Disabled'}\n`);

  const evaluatedRuns: R4EvaluatedRun[] = [];

  async function recordAndJudge(run: R4RunResult, article: BenchmarkArticle): Promise<void> {
    let judge: JudgeScores | undefined;
    if (enableJudge) {
      judge = await evaluateWithBlindJudge({
        judgeProvider,
        judgeApiKey: judgeKey,
        article,
        candidateTranslations: run.translations,
        dryRun,
      });
    }
    evaluatedRuns.push({ run, judge });
    console.log(
      `  ✓ [${run.provider}] ${run.experiment} / ${run.articleId} / ${run.variant}: ` +
        `${fmtUsd(run.totalCostUsd)}, 1st=${run.firstBatchLatencyMs}ms, tot=${run.totalLatencyMs}ms, ` +
        `rawTag=${run.rawTagOkPct}%, sanTag=${run.sanitizedTagOkPct}% (strip=${run.extraTagsStripped},miss=${run.missingRequiredTags}), ` +
        `end=${run.endingDominantPct}%(sw=${run.endingSwitches})` +
        (judge ? `, judge=${judge.overall.toFixed(2)} [flu=${judge.fluency.toFixed(1)}]` : ''),
    );
  }

  for (const provider of activeProviders) {
    const apiKey = dryRun ? 'dry-run' : envKeys[provider]!;
    const fastModel = DEFAULT_MODELS[provider].fast;
    const qualityModel = DEFAULT_MODELS[provider].quality;

    // ─── Experiment A: Anti-Translationese & Sliding Context (3 articles × 3 variants) ───
    console.log(`\n▶ [${provider}] Experiment A: Anti-Translationese & Sliding Context`);
    for (const article of BENCHMARK_ARTICLES) {
      const a0 = await executeR4Variant({
        experiment: 'ExpA_FluencyContext',
        variant: 'A0_control',
        label: 'A0: Baseline Control (S0)',
        provider,
        apiKey,
        model: fastModel,
        article,
        targetLang,
        batchPlan: [5],
        useControlBaselinePrompt: true,
        dryRun,
      });
      await recordAndJudge(a0, article);

      const a1 = await executeR4Variant({
        experiment: 'ExpA_FluencyContext',
        variant: 'A1_anti_translationese',
        label: 'A1: Anti-Translationese Prompt',
        provider,
        apiKey,
        model: fastModel,
        article,
        targetLang,
        batchPlan: [5],
        enableSlidingContext: false,
        dryRun,
      });
      await recordAndJudge(a1, article);

      const a2 = await executeR4Variant({
        experiment: 'ExpA_FluencyContext',
        variant: 'A2_sliding_context',
        label: 'A2: Anti-Trans. + Sliding Context',
        provider,
        apiKey,
        model: fastModel,
        article,
        targetLang,
        batchPlan: [5],
        enableSlidingContext: true,
        dryRun,
      });
      await recordAndJudge(a2, article);
    }

    // ─── Experiment B: Tag Syntax A/B ([[t0]] vs <t0>) + 0-Cost Tag Sanitizer (Fixed Glossary) ───
    console.log(`\n▶ [${provider}] Experiment B: Tag Syntax A/B ([[t0]] vs <t0>) With Fixed Glossary`);
    const expBArticles = BENCHMARK_ARTICLES.filter(
      (a) => a.id === 'systems-sync' || a.id === 'reasoning-compute',
    );
    for (const article of expBArticles) {
      const fixedBrief = FIXED_BRIEFS_FOR_EXP_B[article.id]!;

      const b0 = await executeR4Variant({
        experiment: 'ExpB_TagSyntax',
        variant: 'B0_bracket_tags',
        label: 'B0: Bracket [[t0]] + Fixed Glossary',
        provider,
        apiKey,
        model: fastModel,
        article,
        targetLang,
        batchPlan: [5],
        tagSyntax: 'bracket',
        fixedBrief,
        dryRun,
      });
      await recordAndJudge(b0, article);

      const b1 = await executeR4Variant({
        experiment: 'ExpB_TagSyntax',
        variant: 'B1_xml_tags',
        label: 'B1: XML <t0> + Fixed Glossary',
        provider,
        apiKey,
        model: fastModel,
        article,
        targetLang,
        batchPlan: [5],
        tagSyntax: 'xml',
        fixedBrief,
        dryRun,
      });
      await recordAndJudge(b1, article);
    }

    // ─── Experiment C: 40-Paragraph Long-Article Scale + Progressive Batching + Caching ───
    console.log(`\n▶ [${provider}] Experiment C: 40-Paragraph Long-Article Scale`);
    const c0 = await executeR4Variant({
      experiment: 'ExpC_LongScale',
      variant: 'C0_fixed8_baseline',
      label: 'C0: Fixed-8 Baseline (Fast)',
      provider,
      apiKey,
      model: fastModel,
      article: LONG_ENGINEERING_ARTICLE,
      targetLang,
      batchPlan: [8],
      useControlBaselinePrompt: true,
      dryRun,
    });
    await recordAndJudge(c0, LONG_ENGINEERING_ARTICLE);

    const c1 = await executeR4Variant({
      experiment: 'ExpC_LongScale',
      variant: 'C1_progressive_sliding',
      label: 'C1: Prog(3+10) + Anti-Trans + Sliding',
      provider,
      apiKey,
      model: fastModel,
      article: LONG_ENGINEERING_ARTICLE,
      targetLang,
      batchPlan: [3, 10],
      enableSlidingContext: true,
      dryRun,
    });
    await recordAndJudge(c1, LONG_ENGINEERING_ARTICLE);

    const c2 = await executeR4Variant({
      experiment: 'ExpC_LongScale',
      variant: 'C2_progressive_scout_cached',
      label: 'C2: Prog(3+10) + Scout + Cached Prefix',
      provider,
      apiKey,
      model: fastModel,
      article: LONG_ENGINEERING_ARTICLE,
      targetLang,
      batchPlan: [3, 10],
      runScout: true,
      enableSlidingContext: false,
      dryRun,
    });
    await recordAndJudge(c2, LONG_ENGINEERING_ARTICLE);

    const c3 = await executeR4Variant({
      experiment: 'ExpC_LongScale',
      variant: 'C3_quality_reference',
      label: 'C3: Fixed-8 Quality Reference',
      provider,
      apiKey,
      model: qualityModel,
      article: LONG_ENGINEERING_ARTICLE,
      targetLang,
      batchPlan: [8],
      useControlBaselinePrompt: true,
      dryRun,
    });
    await recordAndJudge(c3, LONG_ENGINEERING_ARTICLE);
  }

  const timestamp = new Date().toISOString();
  const safeTs = timestamp.replace(/[:.]/g, '-').slice(0, 19);
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');
  fs.mkdirSync(resultsDir, { recursive: true });

  const reportMd = buildR4MarkdownReport({ timestamp, dryRun, runs: evaluatedRuns });
  const mdPath = path.join(resultsDir, `${safeTs}-r4-report.md`);
  const jsonPath = path.join(resultsDir, `${safeTs}-r4-raw.json`);
  fs.writeFileSync(mdPath, reportMd, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify({ timestamp, dryRun, evaluatedRuns }, null, 2), 'utf8');

  console.log(`\n✅ Round 4 report saved:\n   - ${mdPath}\n   - ${jsonPath}\n`);
}

main().catch((err) => {
  console.error('❌ Round 4 benchmark failed:', err);
  process.exit(1);
});
