import type { BenchmarkArticle } from './articles';

export const LONG_ENGINEERING_ARTICLE: BenchmarkArticle = {
  id: 'edge-cache-40',
  title: 'How We Built a Sub-10ms Multi-Region Edge Cache Without Losing Read-Your-Writes Consistency',
  genre: 'tech',
  stylePreset: 'tech',
  trackedTerms: [
    'read-your-writes',
    'lease token',
    'invalidation storm',
    'stale-while-revalidate',
    'cold start',
    'write-through',
  ],
  paragraphs: [
    {
      id: 'p1',
      text: 'Every fast web product eventually runs headfirst into the same wall: your primary database lives in one region, while half your users sit an ocean away waiting 180 milliseconds for every round trip.',
    },
    {
      id: 'p2',
      text: 'The textbook fix is to park a [[t0]]multi-region edge cache[[/t0]] in front of the API. On paper, pushing reads to thirty points of presence turns sluggish dashboards into instant experiences.',
    },
    {
      id: 'p3',
      text: 'In practice, naive caching breaks user trust in the most infuriating way possible: someone edits their billing address, hits refresh, and watches the old street number stare back at them because [[t0]]read-your-writes[[/t0]] consistency vanished.',
    },
    {
      id: 'p4',
      text: 'That single bug — seemingly minor in a load test — generates more support tickets than actual downtime. Once users doubt whether a save button really worked, they hammer it three times and trigger duplicate mutations.',
    },
    {
      id: 'p5',
      text: 'Last spring, our infrastructure team set out to cut p95 read latency below 10ms globally while preserving strict [[t0]]read-your-writes[[/t0]] guarantees for every signed-in session.',
    },
    {
      id: 'p6',
      text: 'Before touching any caching code, we audited six months of production traces in [[c0]]ClickHouse[[/c0]]. Ninety-two percent of requests were pure reads, yet the remaining eight percent of writes touched hot tenant records shared across entire teams.',
    },
    {
      id: 'p7',
      text: 'Our first prototype tried synchronous global purges: whenever a write landed in Virginia, the origin broadcast a delete message to every edge node before returning HTTP 200.',
    },
    {
      id: 'p8',
      text: 'It looked clean on a whiteboard, and it collapsed on day two of staging. A single bulk CSV import emitted forty thousand purges per second and sparked an [[t0]]invalidation storm[[/t0]] that saturated our control plane.',
    },
    {
      id: 'p9',
      text: 'Even worse, that broadcast model tied every write to the slowest edge region on earth. Whenever a fiber cut added jitter in São Paulo, customers in Tokyo waited two full seconds just to toggle a checkbox.',
    },
    {
      id: 'p10',
      text: 'We realized we were solving the wrong problem. Users almost never need global linearizability across strangers; they need [[t0]]read-your-writes[[/t0]] for their own session plus bounded staleness for everyone else.',
    },
    {
      id: 'p11',
      text: 'That insight led us to our core primitive: a lightweight [[t0]]lease token[[/t0]] issued by the primary database on every committed write and tucked into a signed HTTP-only cookie.',
    },
    {
      id: 'p12',
      text: 'Each [[t0]]lease token[[/t0]] encodes just three integers: the tenant shard ID, a monotonic commit sequence number, and a ten-second expiry timestamp serialized via [[c0]]base64url[[/c0]].',
    },
    {
      id: 'p13',
      text: 'When a subsequent read hits the nearest edge node, the worker compares the cookie sequence number against the version stamped on its local cache entry.',
    },
    {
      id: 'p14',
      text: 'If the cached copy is equal or newer, the edge serves it in under 2ms with zero origin traffic. If it lags behind the [[t0]]lease token[[/t0]], the node seamlessly falls back to a targeted origin fetch.',
    },
    {
      id: 'p15',
      text: '"You stop paying for global consensus on every keystroke," explained Hana Choi, our staff storage engineer. "Only the writer who just changed state pays a single origin hop, and even that disappears once replication catches up."',
    },
    {
      id: 'p16',
      text: 'To keep that catch-up window tiny, we replaced synchronous purges with a [[t0]]write-through[[/t0]] journal streamed over regional [[c0]]NATS JetStream[[/c0]] clusters.',
    },
    {
      id: 'p17',
      text: 'Rather than deleting keys and forcing a stampede of simultaneous misses, the [[t0]]write-through[[/t0]] pipeline pushes compact JSON patches directly into edge memory within roughly 120 milliseconds.',
    },
    {
      id: 'p18',
      text: 'Notice what this avoids during traffic spikes. When a popular creator updates their profile bio, ten thousand followers do not simultaneously slam the origin after an [[t0]]invalidation storm[[/t0]]; they simply read the patched entry.',
    },
    {
      id: 'p19',
      text: 'Still, patch streams are not magic. Network partitions happen, consumers lag behind during deploys, and freshly booted PoPs suffer a brutal [[t0]]cold start[[/t0]] when their RAM is completely empty.',
    },
    {
      id: 'p20',
      text: 'During our first canary deploy in Frankfurt, a single [[t0]]cold start[[/t0]] sent origin CPU from 18% to 94% in eleven seconds flat because thousands of identical cache misses raced in parallel.',
    },
    {
      id: 'p21',
      text: 'To tame that thundering herd, we implemented single-flight request coalescing inside [[c0]]fetchOrCoalesce()[[/c0]] on every edge worker.',
    },
    {
      id: 'p22',
      text: 'When fifty incoming requests miss on the exact same cache key within the same millisecond, only the first caller hits the origin; the other forty-nine await its shared promise and get populated together.',
    },
    {
      id: 'p23',
      text: 'We paired coalescing with [[t0]]stale-while-revalidate[[/t0]] semantics for read-only public pages where ten seconds of lag is completely invisible to readers.',
    },
    {
      id: 'p24',
      text: 'Under [[t0]]stale-while-revalidate[[/t0]], an expired entry is still returned immediately while a single background coroutine refreshes it asynchronously. Tail latency dropped off a cliff overnight.',
    },
    {
      id: 'p25',
      text: 'However, mixing [[t0]]stale-while-revalidate[[/t0]] with authenticated [[t1]]lease token[[/t1]] checks introduced a subtle edge case that nearly bit us in production.',
    },
    {
      id: 'p26',
      text: 'If a user edited a document and reloaded before background revalidation finished, the stale branch originally fired first and hid their fresh edit for up to three seconds.',
    },
    {
      id: 'p27',
      text: 'The fix was one strict precedence rule: a valid [[t0]]lease token[[/t0]] always overrides [[t1]]stale-while-revalidate[[/t1]]. Freshness for the active author is non-negotiable; background refresh applies only when the reader holds no newer watermark.',
    },
    {
      id: 'p28',
      text: 'Next came memory pressure. Edge workers live inside tight RAM ceilings, and naive LRU eviction kept throwing away compact metadata records whenever a single customer downloaded a bloated 4MB report.',
    },
    {
      id: 'p29',
      text: 'We switched to a segmented [[t0]]S3-FIFO[[/t0]] eviction queue with a hard 128KB admission cap. Oversized payloads bypass edge RAM entirely, which boosted our small-object hit ratio from 81% to 96.4%.',
    },
    {
      id: 'p30',
      text: 'Even better, we added automatic [[t0]]cold start[[/t0]] warming: whenever a new edge instance boots, it pulls a compressed snapshot of the top two thousand hot tenant manifests from regional object storage before joining the load balancer.',
    },
    {
      id: 'p31',
      text: 'That snapshot weighs under 9MB compressed and hydrates in 340 milliseconds. Since rolling it out, Frankfurt deploys no longer leave even a ripple on our origin CPU graphs.',
    },
    {
      id: 'p32',
      text: 'Observability proved just as critical as the data structures themselves. Every edge response now attaches a compact [[c0]]Server-Timing[[/c0]] header showing cache hit state, lease comparison result, and upstream fetch duration.',
    },
    {
      id: 'p33',
      text: 'Whenever a support engineer investigates a stale-data complaint, they can inspect that single header in DevTools and tell within five seconds whether the miss happened at the cookie layer, the [[t0]]write-through[[/t0]] stream, or the browser itself.',
    },
    {
      id: 'p34',
      text: 'Before cutting over 100% of production traffic, we ran a two-week shadow comparison that replayed real user reads against both the legacy origin path and the new edge cluster.',
    },
    {
      id: 'p35',
      text: 'Our automated verifier flagged zero [[t0]]read-your-writes[[/t0]] violations across 420 million replayed requests, while cutting median origin database queries by 88%.',
    },
    {
      id: 'p36',
      text: 'The financial side effect was an unexpected bonus: shedding those read replicas shaved nearly $14,000 off our monthly cloud database bill — more than three times what the entire edge fleet costs to run.',
    },
    {
      id: 'p37',
      text: 'Looking back, the hardest part was resisting the urge to build a general-purpose distributed cache that tries to satisfy every theoretical consistency model at once.',
    },
    {
      id: 'p38',
      text: 'Once we drew a hard line between per-session [[t0]]read-your-writes[[/t0]] via a tiny [[t1]]lease token[[/t1]] and asynchronous [[t2]]write-through[[/t2]] propagation for everyone else, every scary failure mode became boring and debuggable.',
    },
    {
      id: 'p39',
      text: 'If you are facing a similar scaling wall, do not start by sprinkling global purges everywhere and praying you survive your first [[t0]]invalidation storm[[/t0]].',
    },
    {
      id: 'p40',
      text: 'Measure your real read-to-write ratio, carry the writer’s watermark right on the session cookie, warm every [[t0]]cold start[[/t0]] cleanly, and let the edge do what it does best: answer fast and stay out of the user’s way.',
    },
  ],
};
