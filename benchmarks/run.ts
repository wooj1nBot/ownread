import fs from 'node:fs';
import path from 'node:path';
import type { ProviderId, TargetLanguage } from '../src/core/types';
import { BENCHMARK_ARTICLES } from './datasets/articles';
import { evaluateWithBlindJudge } from './lib/judge';
import { buildMarkdownReport, printConsoleSummary, type EvaluatedRun } from './lib/reporter';
import { ALL_STRATEGIES, runStrategy, type StrategyId } from './lib/strategies';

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

function parseCliArgs(argv: string[]): {
  providerFilter: ProviderId | 'all';
  articleFilter: string;
  strategies: StrategyId[];
  enableJudge: boolean;
  judgeProvider?: ProviderId;
  targetLang: TargetLanguage;
  dryRun: boolean;
} {
  let providerFilter: ProviderId | 'all' = 'all';
  let articleFilter = 'all';
  let strategies: StrategyId[] = [...ALL_STRATEGIES];
  let enableJudge = false;
  let judgeProvider: ProviderId | undefined;
  let targetLang: TargetLanguage = 'ko';
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--judge') enableJudge = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--provider=')) {
      providerFilter = arg.slice('--provider='.length) as ProviderId | 'all';
    } else if (arg.startsWith('--article=')) {
      articleFilter = arg.slice('--article='.length);
    } else if (arg.startsWith('--judge-provider=')) {
      judgeProvider = arg.slice('--judge-provider='.length) as ProviderId;
    } else if (arg.startsWith('--lang=')) {
      targetLang = arg.slice('--lang='.length) as TargetLanguage;
    } else if (arg.startsWith('--strategies=')) {
      const requested = arg.slice('--strategies='.length).split(',').map((s) => s.trim());
      strategies = ALL_STRATEGIES.filter((id) =>
        requested.some((r) => id === r || id.startsWith(`${r}_`)),
      );
    }
  }

  return {
    providerFilter,
    articleFilter,
    strategies: strategies.length > 0 ? strategies : [...ALL_STRATEGIES],
    enableJudge,
    judgeProvider,
    targetLang,
    dryRun,
  };
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(new URL('..', import.meta.url).pathname);
  loadDotEnv(path.join(repoRoot, '.env'));

  const opts = parseCliArgs(process.argv.slice(2));

  const envKeys: Partial<Record<ProviderId, string>> = {
    gemini: process.env.GEMINI_API_KEY?.trim(),
    openai: process.env.OPENAI_API_KEY?.trim(),
    anthropic: process.env.ANTHROPIC_API_KEY?.trim(),
  };

  let activeProviders: ProviderId[];
  if (opts.dryRun) {
    activeProviders = opts.providerFilter === 'all' ? ['gemini'] : [opts.providerFilter];
  } else {
    const allConfigured = (['gemini', 'openai', 'anthropic'] as ProviderId[]).filter((p) =>
      Boolean(envKeys[p]),
    );
    activeProviders =
      opts.providerFilter === 'all'
        ? allConfigured
        : allConfigured.filter((p) => p === opts.providerFilter);
  }

  if (activeProviders.length === 0) {
    console.error(
      [
        '❌ No API key found in .env or environment variables.',
        '   Copy .env.example to .env and fill in at least ONE of:',
        '   - GEMINI_API_KEY',
        '   - OPENAI_API_KEY',
        '   - ANTHROPIC_API_KEY',
        '   Or test the pipeline offline with: pnpm bench:dry',
      ].join('\n'),
    );
    process.exit(1);
  }

  const articles =
    opts.articleFilter === 'all'
      ? BENCHMARK_ARTICLES
      : BENCHMARK_ARTICLES.filter((a) => a.id === opts.articleFilter);

  if (articles.length === 0) {
    console.error(
      `❌ Unknown article "${opts.articleFilter}". Available: ${BENCHMARK_ARTICLES.map((a) => a.id).join(', ')}`,
    );
    process.exit(1);
  }

  const resolvedJudgeProvider: ProviderId =
    opts.judgeProvider && (opts.dryRun || envKeys[opts.judgeProvider])
      ? opts.judgeProvider
      : activeProviders[0]!;

  console.log(`\nOwnRead Agentic Translation Benchmark`);
  console.log(`- Mode:       ${opts.dryRun ? 'DRY-RUN (offline simulation)' : 'LIVE API'}`);
  console.log(`- Providers:  ${activeProviders.join(', ')}`);
  console.log(`- Articles:   ${articles.map((a) => a.id).join(', ')}`);
  console.log(`- Strategies: ${opts.strategies.join(', ')}`);
  console.log(
    `- Judge:      ${opts.enableJudge ? `Enabled (${resolvedJudgeProvider})` : 'Disabled (pass --judge to enable)'}\n`,
  );

  const evaluatedRuns: EvaluatedRun[] = [];

  for (const provider of activeProviders) {
    const apiKey = envKeys[provider] ?? 'dry-run-key';
    for (const article of articles) {
      for (const strategy of opts.strategies) {
        process.stdout.write(`▶ [${provider}] ${article.id} / ${strategy} ... `);
        const metrics = await runStrategy({
          strategy,
          provider,
          apiKey,
          article,
          targetLang: opts.targetLang,
          dryRun: opts.dryRun,
        });

        let judge;
        if (opts.enableJudge) {
          judge = await evaluateWithBlindJudge({
            judgeProvider: resolvedJudgeProvider,
            judgeApiKey: envKeys[resolvedJudgeProvider] ?? 'dry-run-key',
            article,
            candidateTranslations: metrics.translations,
            dryRun: opts.dryRun,
          });
        }

        evaluatedRuns.push({ metrics, judge });
        console.log(
          `done ($${metrics.totalCostUsd.toFixed(5)}, ${metrics.totalLatencyMs}ms${
            judge ? `, judge ${judge.overall.toFixed(2)}` : ''
          })`,
        );
      }
    }
  }

  console.log('\n=== Summary Table ===');
  printConsoleSummary(evaluatedRuns);

  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');
  fs.mkdirSync(resultsDir, { recursive: true });

  const mdReport = buildMarkdownReport({
    timestamp: now.toISOString(),
    dryRun: opts.dryRun,
    runs: evaluatedRuns,
    articles,
  });

  const mdPath = path.join(resultsDir, `${stamp}-report.md`);
  const jsonPath = path.join(resultsDir, `${stamp}-raw.json`);
  fs.writeFileSync(mdPath, mdReport, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify({ timestamp: now.toISOString(), evaluatedRuns }, null, 2), 'utf8');

  console.log(`\n✅ Report saved:`);
  console.log(`   - ${mdPath}`);
  console.log(`   - ${jsonPath}\n`);
}

main().catch((err) => {
  console.error('\n❌ Benchmark failed:', err);
  process.exit(1);
});
