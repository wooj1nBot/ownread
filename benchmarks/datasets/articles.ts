import type { StylePresetId, TranslationItem } from '../../src/core/types';

export interface BenchmarkArticle {
  id: string;
  genre: 'tech' | 'academic' | 'editorial';
  title: string;
  stylePreset: StylePresetId;
  /** Recurring source terms expected to stay consistent across paragraphs */
  trackedTerms: string[];
  paragraphs: TranslationItem[];
}

export const BENCHMARK_ARTICLES: BenchmarkArticle[] = [
  {
    id: 'systems-sync',
    genre: 'tech',
    title: 'Designing Local-First Sync Engines Without Losing Your Mind',
    stylePreset: 'tech',
    trackedTerms: ['local-first', 'optimistic UI', 'tombstone', 'compaction', 'backpressure'],
    paragraphs: [
      {
        id: 'p1',
        text: 'Building a [[t0]]local-first[[/t0]] web app feels deceptively simple on day one: write mutations to [[c1]]IndexedDB[[/c1]], update the screen immediately with an optimistic UI, and push diffs to the server whenever the tab comes back online.',
      },
      {
        id: 'p2',
        text: 'The real trouble starts three months later when two offline laptops edit the same document, delete different blocks, and reconnect on flaky hotel Wi-Fi. Without a disciplined sync engine, naive "last write wins" overwrites quietly eat user work.',
      },
      {
        id: 'p3',
        text: 'Deleting records in a local-first store is harder than creating them. Instead of physically erasing a row, the client writes a [[t0]]tombstone[[/t0]] marker carrying a logical clock so replicas that were asleep for a week still learn the item is gone.',
      },
      {
        id: 'p4',
        text: 'Left unchecked, tombstones accumulate forever and bloat initial sync payloads. Most production engines schedule background [[t0]]compaction[[/t0]] once every active replica advances past a safe checkpoint watermark.',
      },
      {
        id: 'p5',
        text: 'An optimistic UI also changes how you model failure. If the server rejects a mutation because permissions changed mid-flight, the client must roll back only the conflicting patch without flickering unrelated inputs.',
      },
      {
        id: 'p6',
        text: 'Under bursty edits — such as pasting a 4,000-line table — your outbound queue needs explicit [[t0]]backpressure[[/t0]]. Coalescing rapid updates to the same key before serialization cuts wire traffic by an order of magnitude.',
      },
      {
        id: 'p7',
        text: 'In our benchmarks, pairing [[c0]]batchFlush()[[/c0]] with adaptive backpressure kept p99 frame time below 8ms even while compaction ran in a Web Worker.',
      },
      {
        id: 'p8',
        text: 'Notice how every piece reinforces the others: tombstones preserve causality, compaction keeps storage lean, and optimistic UI makes network jitter invisible to the reader.',
      },
      {
        id: 'p9',
        text: 'If you are shipping a browser extension or note-taking tool in 2026, local-first architecture is no longer an exotic research topic — it is table stakes for software that feels instant.',
      },
      {
        id: 'p10',
        text: 'Start with a tiny, deterministic state log, test conflict merges like your reputation depends on it, and only reach for a full [[c0]]CRDT[[/c0]] once simpler causal patches genuinely run out of steam.',
      },
    ],
  },
  {
    id: 'reasoning-compute',
    genre: 'academic',
    title: 'Why Reasoning Models Overthink Simple Tasks — and How to Budget Inference-Time Compute',
    stylePreset: 'academic',
    trackedTerms: ['inference-time compute', 'token budget', 'tail latency', 'calibration', 'selective escalation'],
    paragraphs: [
      {
        id: 'p1',
        text: 'Scaling [[t0]]inference-time compute[[/t0]] has transformed frontier model performance on mathematics, formal verification, and multi-file software engineering.',
      },
      {
        id: 'p2',
        text: 'Yet deploying the same default reasoning depth across routine production workloads — such as webpage translation or schema extraction — reveals a striking pathology: models frequently overthink unambiguous inputs, inflating both cost and tail latency.',
      },
      {
        id: 'p3',
        text: 'Because internal thought traces are billed at output-token rates, an unconstrained [[t0]]token budget[[/t0]] can quietly multiply per-request expenditure by five to ten times without measurable gains in semantic adequacy.',
      },
      {
        id: 'p4',
        text: 'Worse still, excessive deliberation occasionally induces "self-doubt drift," wherein a model replaces an idiomatic first translation with an overly literal, stilted paraphrase.',
      },
      {
        id: 'p5',
        text: 'Effective resource allocation therefore depends on [[t0]]calibration[[/t0]]: knowing when a fast, minimal-thinking pass is already sufficient and when deeper inference-time compute genuinely pays off.',
      },
      {
        id: 'p6',
        text: 'Recent routing studies demonstrate that [[t0]]selective escalation[[/t0]] — pairing a low-cost generator with deterministic verification gates — resolves over 80% of segments on the first pass while preserving flagship accuracy on dense prose.',
      },
      {
        id: 'p7',
        text: 'Crucially, naive per-sentence switching breaks server-side prompt caches. Batching escalated segments into a single post-editing pass preserves prefix caching and dramatically compresses tail latency.',
      },
      {
        id: 'p8',
        text: 'Across three multilingual benchmarks, enforcing a strict token budget alongside document-level glossaries cut blended API spend by 74% relative to uniform frontier decoding.',
      },
      {
        id: 'p9',
        text: 'Practitioners should treat reasoning effort not as a static global switch, but as a dynamic control signal governed by calibration confidence and task stakes.',
      },
      {
        id: 'p10',
        text: 'In high-volume interactive reading tools, the fastest path to human-grade quality is rarely throwing more compute at every line; it is concentrating selective escalation where ambiguity actually lives.',
      },
    ],
  },
  {
    id: 'pay-once-software',
    genre: 'editorial',
    title: 'The Quiet Return of Pay-Once Software and Bring-Your-Own-Key Tools',
    stylePreset: 'news',
    trackedTerms: ['subscription fatigue', 'bring-your-own-key', 'vendor lock-in', 'sticker shock'],
    paragraphs: [
      {
        id: 'p1',
        text: 'For nearly a decade, every utility on your laptop — from calendar widgets to screenshot tools — quietly morphed into a $9.99 monthly bill. Now, [[t0]]subscription fatigue[[/t0]] is finally pushing users to vote with their wallets.',
      },
      {
        id: 'p2',
        text: '"It is death by a thousand cuts," says Mina Park, a product designer in Seoul who recently audited her recurring charges and discovered she was paying for four overlapping AI wrappers on top of her main chatbot plan.',
      },
      {
        id: 'p3',
        text: 'That frustration has sparked a quiet renaissance in [[t0]]bring-your-own-key[[/t0]] utilities: lean desktop apps and browser extensions that charge nothing extra for AI tokens and instead plug straight into credits users already own.',
      },
      {
        id: 'p4',
        text: 'The timing is hardly accidental. As major AI labs began bundling generous monthly API credits into high-tier consumer plans, millions of dollars in unused developer credits started evaporating at the end of every billing cycle.',
      },
      {
        id: 'p5',
        text: 'Historically, bring-your-own-key software stayed trapped in a niche corner of GitHub because pasting raw credentials felt intimidating — and the fear of surprise [[t0]]sticker shock[[/t0]] scared off mainstream readers.',
      },
      {
        id: 'p6',
        text: 'A new wave of indie makers is flipping that script by pairing one-minute onboarding guides with hard client-side spending caps, turning an intimidating developer ritual into a calm, native-feeling setup.',
      },
      {
        id: 'p7',
        text: 'Just as important is what disappears from the equation: no middleman servers logging your reading history, and zero [[t0]]vendor lock-in[[/t0]] when a faster or cheaper model launches next quarter.',
      },
      {
        id: 'p8',
        text: 'Of course, all-in-one subscriptions are not vanishing overnight; convenience still commands a premium for teams that want centralized invoicing and zero configuration.',
      },
      {
        id: 'p9',
        text: 'Yet among individual power users worn down by subscription fatigue, the pitch is tough to beat: keep your keys on your own machine, dodge sticker shock with a local cap, and pay for software once — if at all.',
      },
      {
        id: 'p10',
        text: 'When switching AI models takes two clicks instead of canceling another membership, vendor lock-in loses its sharpest teeth — and indie tools suddenly look like the grown-up choice again.',
      },
    ],
  },
];
