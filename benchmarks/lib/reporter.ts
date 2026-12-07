import type { BenchmarkArticle } from '../datasets/articles';
import type { JudgeScores } from './judge';
import { STRATEGY_LABELS, type StrategyRunMetrics } from './strategies';

export interface EvaluatedRun {
  metrics: StrategyRunMetrics;
  judge?: JudgeScores;
}

function fmtUsd(v: number): string {
  if (v === 0) return '$0.0000';
  if (v < 0.01) return `$${v.toFixed(5)}`;
  return `$${v.toFixed(4)}`;
}

function fmtPct(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(1)}%`;
}

export function buildMarkdownReport(params: {
  timestamp: string;
  dryRun: boolean;
  runs: EvaluatedRun[];
  articles: BenchmarkArticle[];
}): string {
  const lines: string[] = [];
  lines.push(`# OwnRead Agentic Translation Benchmark Report`);
  lines.push('');
  lines.push(
    `- **Run Time:** ${params.timestamp}${params.dryRun ? ' *(DRY-RUN SIMULATION)*' : ''}`,
  );
  lines.push(`- **Articles:** ${params.articles.map((a) => `\`${a.id}\``).join(', ')}`);
  lines.push('');

  // Group by provider
  const providers = Array.from(new Set(params.runs.map((r) => r.metrics.provider)));

  for (const provider of providers) {
    const providerRuns = params.runs.filter((r) => r.metrics.provider === provider);
    const sample = providerRuns[0]?.metrics;
    lines.push(
      `## Provider: \`${provider}\` (Fast: \`${sample?.fastModel}\` · Quality: \`${sample?.qualityModel}\`)`,
    );
    lines.push('');

    // Aggregate across all tested articles per strategy
    const strategies = Array.from(new Set(providerRuns.map((r) => r.metrics.strategy)));
    const qualityRef = providerRuns.filter((r) => r.metrics.strategy === 'S1_baseline_quality');
    const qualityTotalCost = qualityRef.reduce((s, r) => s + r.metrics.totalCostUsd, 0);

    lines.push('### Aggregate Summary (All Tested Articles)');
    lines.push('');
    lines.push(
      '| Strategy | Total Cost | vs S1 Quality | In / Cached / Out Tokens | Avg Latency | First Batch | Tags OK | Glossary Match | Escalated | Judge Overall |',
    );
    lines.push(
      '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    );

    const aggMap = new Map<string, { cost: number; outTok: number; judge: number | null }>();

    for (const strategy of strategies) {
      const sRuns = providerRuns.filter((r) => r.metrics.strategy === strategy);
      const totalCost = sRuns.reduce((s, r) => s + r.metrics.totalCostUsd, 0);
      const totalIn = sRuns.reduce((s, r) => s + r.metrics.inputTokens, 0);
      const totalCached = sRuns.reduce((s, r) => s + r.metrics.cachedTokens, 0);
      const totalOut = sRuns.reduce((s, r) => s + r.metrics.outputTokens, 0);
      const avgLatency = Math.round(
        sRuns.reduce((s, r) => s + r.metrics.totalLatencyMs, 0) / sRuns.length,
      );
      const avgFirst = Math.round(
        sRuns.reduce((s, r) => s + r.metrics.firstBatchLatencyMs, 0) / sRuns.length,
      );
      const avgTags =
        sRuns.reduce((s, r) => s + r.metrics.placeholderIntegrityPct, 0) / sRuns.length;

      const glossaryVals = sRuns
        .map((r) => r.metrics.glossaryCompliancePct)
        .filter((v): v is number => v !== null);
      const avgGlossary =
        glossaryVals.length > 0
          ? glossaryVals.reduce((s, v) => s + v, 0) / glossaryVals.length
          : null;

      const totalEsc = sRuns.reduce((s, r) => s + r.metrics.escalatedCount, 0);
      const totalPara = sRuns.reduce((s, r) => s + r.metrics.totalParagraphs, 0);
      const escText = totalEsc > 0 ? `${totalEsc}/${totalPara} (${Math.round((totalEsc / totalPara) * 100)}%)` : '—';

      const judged = sRuns.map((r) => r.judge?.overall).filter((v): v is number => v !== undefined);
      const avgJudge =
        judged.length > 0 ? Math.round((judged.reduce((s, v) => s + v, 0) / judged.length) * 100) / 100 : null;

      const vsQuality =
        qualityTotalCost > 0
          ? `${Math.round(((totalCost - qualityTotalCost) / qualityTotalCost) * 100)}%`
          : '—';

      aggMap.set(strategy, { cost: totalCost, outTok: totalOut, judge: avgJudge });

      lines.push(
        `| ${STRATEGY_LABELS[strategy]} | ${fmtUsd(totalCost)} | ${vsQuality} | ${totalIn.toLocaleString()} / ${totalCached.toLocaleString()} / ${totalOut.toLocaleString()} | ${avgLatency}ms | ${avgFirst}ms | ${avgTags.toFixed(1)}% | ${fmtPct(avgGlossary)} | ${escText} | ${avgJudge !== null ? `${avgJudge.toFixed(2)} / 10` : '—'} |`,
      );
    }

    lines.push('');

    // Automated key takeaways
    const s2 = aggMap.get('S2_scout_glossary');
    const s3 = aggMap.get('S3_cascade_qe');
    const s4 = aggMap.get('S4_compact_format');
    const s1 = aggMap.get('S1_baseline_quality');

    lines.push('### Key Observations');
    if (s1 && s2 && s1.cost > 0) {
      const save = Math.round((1 - s2.cost / s1.cost) * 100);
      lines.push(`- **S2 (Scout + Glossary)** cut total cost by **${save}%** vs S1 (Full Quality).`);
    }
    if (s1 && s3 && s1.cost > 0) {
      const save = Math.round((1 - s3.cost / s1.cost) * 100);
      lines.push(`- **S3 (Scout + QE Cascade)** cut total cost by **${save}%** vs S1 while selectively post-editing flagged paragraphs.`);
    }
    if (s2 && s4 && s2.outTok > 0) {
      const tokSave = Math.round((1 - s4.outTok / s2.outTok) * 100);
      lines.push(`- **S4 (Compact Output)** changed output tokens by **${tokSave > 0 ? `-${tokSave}%` : `+${Math.abs(tokSave)}%`}** vs S2 JSON batches.`);
    }
    lines.push('');

    // Side-by-side paragraph samples for human inspection
    lines.push('### Human Inspection Samples (Paragraph `p1` & `p3` per Article)');
    lines.push('');
    for (const article of params.articles) {
      lines.push(`#### Article: \`${article.id}\` — ${article.title}`);
      lines.push('');
      for (const pid of ['p1', 'p3']) {
        const src = article.paragraphs.find((p) => p.id === pid);
        if (!src) continue;
        lines.push(`> **Source (${pid}):** ${src.text}`);
        lines.push('');
        for (const strategy of strategies) {
          const run = providerRuns.find(
            (r) => r.metrics.articleId === article.id && r.metrics.strategy === strategy,
          );
          if (!run) continue;
          const escalatedTag = run.metrics.escalatedIds.includes(pid) ? ' *(escalated)*' : '';
          lines.push(`- **${strategy}**${escalatedTag}: ${run.metrics.translations[pid] ?? '(missing)'}`);
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}

export function printConsoleSummary(runs: EvaluatedRun[]): void {
  const rows = runs.map((r) => ({
    Provider: r.metrics.provider,
    Article: r.metrics.articleId,
    Strategy: r.metrics.strategy,
    Cost: fmtUsd(r.metrics.totalCostUsd),
    'In/Cache/Out': `${r.metrics.inputTokens}/${r.metrics.cachedTokens}/${r.metrics.outputTokens}`,
    Latency: `${r.metrics.totalLatencyMs}ms`,
    Tags: `${r.metrics.placeholderIntegrityPct}%`,
    Glossary: fmtPct(r.metrics.glossaryCompliancePct),
    Esc: r.metrics.escalatedCount > 0 ? `${r.metrics.escalatedCount}/${r.metrics.totalParagraphs}` : '-',
    Judge: r.judge ? r.judge.overall.toFixed(2) : '-',
  }));
  console.table(rows);
}
