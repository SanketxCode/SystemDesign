SDH.addTopic({
  id: 'lld-rate-limiter',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Rate Limiter Library',
  subtitle: 'One interface, four algorithms, a per-key registry and an injectable clock: the single-process library that maps cleanly onto a Redis-backed service.',
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ['lld', 'rate-limiter', 'token-bucket', 'sliding-window', 'strategy-pattern', 'thread-safety', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'rate-limiting-algorithms'],
  related: ['patterns-behavioral', 'patterns-creational', 'concurrency-basics', 'solid', 'api-gateway', 'lld-lru-cache', 'lld-notification', 'distributed-cache'],
  summary: 'Design an in-process rate limiter library that answers "may this caller proceed right now?" for many independent keys (users, API keys, endpoints). The algorithm is a Strategy, limits come from a pluggable configuration lookup, time comes from an injected clock, and each key has its own small lock. The same shape moves to Redis with atomic Lua scripts for the distributed version.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a rate limiter** as a reusable library. A service wraps its request handler with `limiter.tryAcquire(userId)`; if the answer is no, it returns HTTP 429 instead of doing the work. Limits protect shared resources from abusive or buggy clients, keep one tenant from starving others, and cap cost on expensive endpoints." },
        { t: 'p', text: "There are two different interview prompts hiding behind the same words. The **HLD** prompt is a distributed service (gateway, Redis, rules engine); see [[rate-limiting-algorithms]] and the case study on rate limiting. The **LLD** prompt, this topic, is the class design of the library: what are the interfaces, how are algorithms swapped, how are per-key limits stored, and how is it correct under concurrency. Ask which one you are in. If unsure, do the library and close with how it maps to Redis." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Can you separate the four things that vary (algorithm, per-key limit, time source, storage) and give each its own seam? And can you explain, for each algorithm, its memory cost, accuracy and burst behaviour in one sentence? Candidates who code only a token bucket miss half the point." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Limit by what: user id, API key, IP, endpoint, or a combination? (Assume an opaque string key, so any combination is just a key convention.)",
          "Different limits for different keys? (Yes: free vs premium, per endpoint. Limits come from a configuration lookup.)",
          "Which algorithms? (Support several behind one interface: token bucket, fixed window, sliding window log, sliding window counter.)",
          "Hard rejection or queueing/throttling? (Reject with a retry-after hint; queueing is a follow-up.)",
          "Single process or distributed? (Library first; discuss distributed at the end.)",
          "What precision is needed? (Exact for tests; some algorithms are approximate by design.)",
          "Memory: millions of keys? (Yes, so idle keys must be evictable.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "`tryAcquire(key)` returns a decision: allowed or denied, plus a suggested retry-after.",
          "Each key has an independent counter; one noisy key never affects another.",
          "Limits and algorithm are configurable per key through a resolver.",
          "Algorithms are interchangeable without changing callers."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Low overhead: the check sits on every request, so target microseconds and O(1) or small O(log n) work.",
          "Thread-safe and never over-admits beyond the configured limit (for exact algorithms).",
          "Deterministic tests via an injected clock.",
          "Bounded memory per key; idle keys can be dropped."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Cross-machine coordination (follow-up), dynamic reload of configuration from a remote store, and per-request weights beyond one permit."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['limiter', '`RateLimiter` interface', 'One method, `tryAcquire()`. Each instance guards exactly one key.'],
          ['algorithm', '`TokenBucket`, `FixedWindow`, `SlidingWindowLog`, `SlidingWindowCounter`', 'Interchangeable implementations of the interface; each holds its own state.'],
          ['limit / config', '`RateLimitConfig` record and `Algorithm` enum', 'Plain data: which algorithm, how many permits, over how long.'],
          ['decision', '`Decision` record', 'Allowed flag plus retry-after. Richer than a boolean, still immutable.'],
          ['key (user, API)', '`String` key', 'Opaque. Composite keys like `user42:/search` are a naming convention, not a class.'],
          ['per-key lookup', '`RateLimiterRegistry`', 'Owns the map from key to limiter and creates lazily.'],
          ['which limit for whom', '`Function<String, RateLimitConfig>` resolver', 'Free vs premium logic lives outside the registry.'],
          ['create a limiter', '`LimiterFactory`', 'Turns a config into the right algorithm object; the only place that knows the concrete classes.'],
          ['time', '`LongSupplier` clock', 'Fake time in tests; monotonic or wall time in production.']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Per-key objects, not one big limiter', text: "Model **one limiter object per key**, each with its own tiny lock, instead of one limiter with a map inside it. Then the algorithm classes are trivial (no maps), and lock contention is only between requests for the *same* key, which is the case where serialising is required anyway." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Registry resolves a key to a limiter; the factory picks the algorithm from configuration.', nodes: [
          { id: 'app', label: 'Request handler', kind: 'client' },
          { id: 'reg', label: 'RateLimiterRegistry', kind: 'service', sub: 'ConcurrentHashMap' },
          { id: 'res', label: 'ConfigResolver', kind: 'service', sub: 'key to config' },
          { id: 'fac', label: 'LimiterFactory', kind: 'service' },
          { id: 'rl', label: 'RateLimiter', kind: 'service', sub: 'interface' },
          { id: 'tb', label: 'TokenBucket', kind: 'worker' },
          { id: 'fw', label: 'FixedWindow', kind: 'worker' },
          { id: 'sl', label: 'SlidingWindowLog', kind: 'worker' },
          { id: 'sc', label: 'SlidingWindowCounter', kind: 'worker' },
          { id: 'clk', label: 'Clock (LongSupplier)', kind: 'external' }
        ], edges: [
          { from: 'app', to: 'reg', label: 'tryAcquire(key)' },
          { from: 'reg', to: 'res', label: 'which limit?' },
          { from: 'reg', to: 'fac', label: 'create once per key' },
          { from: 'fac', to: 'rl', label: 'returns' },
          { from: 'tb', to: 'rl', label: 'implements', dashed: true },
          { from: 'fw', to: 'rl', label: 'implements', dashed: true },
          { from: 'sl', to: 'rl', label: 'implements', dashed: true },
          { from: 'sc', to: 'rl', label: 'implements', dashed: true },
          { from: 'fac', to: 'clk', label: 'injects', dashed: true }
        ] },
        { t: 'p', text: "Dependencies point inward: the registry knows `RateLimiter`, the resolver and the factory, never a concrete algorithm. Only `LimiterFactory` constructs the four classes, so adding a fifth means a new class, a new `Algorithm` constant and one factory case." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`RateLimiter` and its four implementations', 'Algorithms differ in state and accuracy but share one question. Swap per key at configuration time.', 'One class with `if (algo == TOKEN_BUCKET)` branches and every algorithm field mixed together.'],
          ['Simple factory ([[patterns-creational]]; not the GoF Factory Method)', '`LimiterFactory.create(config)`', 'Centralises construction and the clock injection.', 'The registry calling `new TokenBucket(...)`: it would depend on every concrete class.'],
          ['Registry / flyweight-like cache', '`RateLimiterRegistry` with `computeIfAbsent`', 'One shared limiter per key, created lazily and atomically.', 'Creating a limiter per request: loses all state.'],
          ['Dependency injection', 'Clock, resolver, factory', 'Deterministic tests; per-tenant policy without editing the library.', 'Static `System.currentTimeMillis()` and hard-coded limits.'],
          ['Value objects', '`RateLimitConfig`, `Decision` records', 'Immutable and shareable between threads.', 'Mutable config objects that change under a running limiter.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'h', text: 'The four algorithms in one table' },
        { t: 'table', head: ['Algorithm', 'State per key', 'Burst behaviour', 'Accuracy', 'Use when'], rows: [
          ['Token bucket', 'tokens + last refill time', 'Allows a burst up to capacity, then the steady refill rate', 'Exact for its definition', 'APIs that tolerate short bursts (most public APIs)'],
          ['Fixed window', 'count + window start', 'Up to **2x** the limit across a window boundary', 'Cheap, coarse', 'Simple quotas where boundary bursts are acceptable'],
          ['Sliding window log', 'one timestamp per request', 'None: exact rolling window', 'Exact, but O(limit) memory', 'Small limits needing exactness (login attempts)'],
          ['Sliding window counter', 'previous and current counts', 'Smoothed; assumes even spread in the previous window', 'Approximate, O(1) memory', 'High-volume limits where small error is fine']
        ], caption: 'Trade-offs. See [[rate-limiting-algorithms]] for the full treatment.' },
        { t: 'viz', id: 'rate-limiter-algos', caption: 'Send bursts at each algorithm and watch the boundary-burst problem of the fixed window.' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Single file `Main.java`, compiled and run. Each algorithm instance guards one key and uses `synchronized` on itself, so contention exists only between requests for the same key." },
        { t: 'code', lang: 'java', caption: '1. Models and the strategy interface.', code: `import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.Function;
import java.util.function.LongSupplier;

enum Algorithm { TOKEN_BUCKET, FIXED_WINDOW, SLIDING_LOG, SLIDING_COUNTER }

/** limit permits per windowMillis. For TOKEN_BUCKET the capacity is limit and refill is limit/window. */
record RateLimitConfig(Algorithm algorithm, int limit, long windowMillis) {
    RateLimitConfig {
        if (limit <= 0 || windowMillis <= 0) throw new IllegalArgumentException("limit and window must be > 0");
    }
}

record Decision(boolean allowed, long retryAfterMillis) {
    static Decision allow() { return new Decision(true, 0); }
    static Decision deny(long retryAfterMillis) { return new Decision(false, Math.max(1, retryAfterMillis)); }
}

/** Strategy. One instance guards exactly one key. Implementations are thread-safe. */
interface RateLimiter {
    Decision tryAcquire();
}` },
        { t: 'code', lang: 'java', caption: '2. The four algorithms.', code: `/** Capacity = limit; refills continuously at limit/window. Allows bursts up to capacity. */
class TokenBucket implements RateLimiter {
    private final long limit;
    private final long window;
    private final LongSupplier clock;
    private long level;          // tokens * window: integer units, so no floating-point drift
    private long lastRefill;

    TokenBucket(RateLimitConfig c, LongSupplier clock) {
        this.limit = c.limit();
        this.window = c.windowMillis();
        this.clock = clock;
        this.level = limit * window;
        this.lastRefill = clock.getAsLong();
    }

    @Override public synchronized Decision tryAcquire() {
        long now = clock.getAsLong();
        long elapsed = Math.min(window, Math.max(0, now - lastRefill));  // one window refills everything
        level = Math.min(limit * window, level + elapsed * limit);
        lastRefill = Math.max(lastRefill, now);
        if (level >= window) { level -= window; return Decision.allow(); }   // window units = 1 token
        return Decision.deny((window - level + limit - 1) / limit);           // rounded up
    }
}

/** Count per aligned window. Cheap, but allows 2x limit around a boundary. */
class FixedWindow implements RateLimiter {
    private final int limit;
    private final long window;
    private final LongSupplier clock;
    private long windowStart = Long.MIN_VALUE;
    private int count;

    FixedWindow(RateLimitConfig c, LongSupplier clock) {
        this.limit = c.limit(); this.window = c.windowMillis(); this.clock = clock;
    }

    @Override public synchronized Decision tryAcquire() {
        long now = clock.getAsLong();
        long start = now - Math.floorMod(now, window);
        if (start > windowStart) { windowStart = start; count = 0; }
        if (count < limit) { count++; return Decision.allow(); }
        return Decision.deny(windowStart + window - now);
    }
}

/** Exact rolling window: keeps one timestamp per admitted request. O(limit) memory. */
class SlidingWindowLog implements RateLimiter {
    private final int limit;
    private final long window;
    private final LongSupplier clock;
    private final Deque<Long> stamps = new ArrayDeque<>();

    SlidingWindowLog(RateLimitConfig c, LongSupplier clock) {
        this.limit = c.limit(); this.window = c.windowMillis(); this.clock = clock;
    }

    @Override public synchronized Decision tryAcquire() {
        long now = clock.getAsLong();
        while (!stamps.isEmpty() && stamps.peekFirst() <= now - window) stamps.pollFirst();
        if (stamps.size() < limit) { stamps.addLast(now); return Decision.allow(); }
        return Decision.deny(stamps.peekFirst() + window - now);
    }
}

/** Two counters: estimate = previous * (1 - elapsedFraction) + current. O(1) memory, approximate. */
class SlidingWindowCounter implements RateLimiter {
    private final int limit;
    private final long window;
    private final LongSupplier clock;
    private long currentStart = Long.MIN_VALUE;
    private int current;
    private int previous;

    SlidingWindowCounter(RateLimitConfig c, LongSupplier clock) {
        this.limit = c.limit(); this.window = c.windowMillis(); this.clock = clock;
    }

    @Override public synchronized Decision tryAcquire() {
        long now = clock.getAsLong();
        long start = now - Math.floorMod(now, window);
        if (start > currentStart) {
            previous = (currentStart != Long.MIN_VALUE && start - currentStart == window) ? current : 0;
            current = 0;
            currentStart = start;
        }
        long elapsed = Math.max(0, now - currentStart);
        // previous * (1 - elapsed/window) + current + 1 <= limit, multiplied by window to stay exact
        if (previous * (window - elapsed) + (current + 1L) * window <= limit * (long) window) {
            current++;
            return Decision.allow();
        }
        return Decision.deny(retryAfter(elapsed));
    }

    /** Earliest moment the estimate leaves room, assuming no other request gets in first. */
    private long retryAfter(long elapsed) {
        if (current < limit) {   // only the previous window's weight has to decay further
            long spare = limit - 1 - current;
            return window - spare * window / previous - elapsed;
        }
        // this window is full: in the next one, today's count becomes the decaying one
        return (window - elapsed) + window - (limit - 1L) * window / current;
    }
}` },
        { t: 'code', lang: 'java', caption: '3. Factory and per-key registry.', code: `/** The only class that knows the concrete algorithms. */
class LimiterFactory {
    private final LongSupplier clock;
    LimiterFactory(LongSupplier clock) { this.clock = clock; }

    RateLimiter create(RateLimitConfig c) {
        return switch (c.algorithm()) {
            case TOKEN_BUCKET -> new TokenBucket(c, clock);
            case FIXED_WINDOW -> new FixedWindow(c, clock);
            case SLIDING_LOG -> new SlidingWindowLog(c, clock);
            case SLIDING_COUNTER -> new SlidingWindowCounter(c, clock);
        };
    }
}

/** key -> limiter. computeIfAbsent makes creation atomic, so two threads never get different limiters. */
class RateLimiterRegistry {
    private final ConcurrentMap<String, RateLimiter> limiters = new ConcurrentHashMap<>();
    private final Function<String, RateLimitConfig> resolver;
    private final LimiterFactory factory;

    RateLimiterRegistry(Function<String, RateLimitConfig> resolver, LimiterFactory factory) {
        this.resolver = resolver; this.factory = factory;
    }

    Decision tryAcquire(String key) {
        return limiters.computeIfAbsent(key, k -> factory.create(resolver.apply(k))).tryAcquire();
    }

    int trackedKeys() { return limiters.size(); }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver with a fake clock.', code: `public class Main {
    static long now = 0;

    static String run(RateLimiter l, int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n; i++) sb.append(l.tryAcquire().allowed() ? 'Y' : 'N');
        return sb.toString();
    }

    public static void main(String[] args) {
        LimiterFactory factory = new LimiterFactory(() -> now);
        RateLimitConfig three = new RateLimitConfig(Algorithm.TOKEN_BUCKET, 3, 3000);   // 1 token/sec, burst 3

        RateLimiter bucket = factory.create(three);
        System.out.println("bucket t=0     : " + run(bucket, 4));
        now = 1000;
        System.out.println("bucket t=1000  : " + run(bucket, 2));

        // Boundary burst: 3 requests at t=900 then 3 more at t=1000 (limit 3 per 1000 ms)
        now = 900;
        RateLimiter fixed = factory.create(new RateLimitConfig(Algorithm.FIXED_WINDOW, 3, 1000));
        RateLimiter log = factory.create(new RateLimitConfig(Algorithm.SLIDING_LOG, 3, 1000));
        RateLimiter counter = factory.create(new RateLimitConfig(Algorithm.SLIDING_COUNTER, 3, 1000));
        String f = run(fixed, 3), l = run(log, 3), c = run(counter, 3);
        now = 1000;
        f += "|" + run(fixed, 3); l += "|" + run(log, 3); c += "|" + run(counter, 3);
        System.out.println("fixed boundary : " + f);
        System.out.println("log boundary   : " + l);
        System.out.println("counter bndry  : " + c);

        // Per-key configuration: premium users get a larger limit
        RateLimiterRegistry registry = new RateLimiterRegistry(
            key -> key.startsWith("premium")
                ? new RateLimitConfig(Algorithm.SLIDING_LOG, 5, 1000)
                : new RateLimitConfig(Algorithm.SLIDING_LOG, 2, 1000),
            factory);
        int free = 0, premium = 0;
        for (int i = 0; i < 6; i++) {
            if (registry.tryAcquire("free:alice").allowed()) free++;
            if (registry.tryAcquire("premium:bob").allowed()) premium++;
        }
        System.out.println("free=" + free + " premium=" + premium + " keys=" + registry.trackedKeys());
    }
}
/* Expected output:
bucket t=0     : YYYN
bucket t=1000  : YN
fixed boundary : YYY|YYY
log boundary   : YYY|NNN
counter bndry  : YYY|NNN
free=2 premium=5 keys=2
*/` },
        { t: 'callout', kind: 'note', title: 'What the output teaches', text: "The fixed window admitted six requests within 100 ms because the window rolled over at t=1000: the 2x boundary burst. Both sliding algorithms rejected all three. If the interviewer asks for a demo of why we have four algorithms, this driver is it." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'First request for a key lazily creates its limiter; later ones reuse it.', actors: [
          { id: 'h', label: 'Handler' }, { id: 'r', label: 'Registry' }, { id: 'cfg', label: 'Resolver' }, { id: 'f', label: 'Factory' }, { id: 'l', label: 'RateLimiter' }
        ], steps: [
          { from: 'h', to: 'r', text: 'tryAcquire("premium:bob")' },
          { from: 'r', to: 'r', text: 'computeIfAbsent(key)', note: 'atomic per key' },
          { from: 'r', to: 'cfg', text: 'apply(key)' },
          { from: 'cfg', to: 'r', text: 'RateLimitConfig(SLIDING_LOG, 5, 1000)', dashed: true },
          { from: 'r', to: 'f', text: 'create(config)' },
          { from: 'f', to: 'r', text: 'SlidingWindowLog', dashed: true },
          { from: 'r', to: 'l', text: 'tryAcquire()', note: 'synchronized on this limiter only' },
          { from: 'l', to: 'h', text: 'Decision(allowed, retryAfter)', dashed: true }
        ] },
        { t: 'sequence', caption: 'Denied request inside the handler: return 429 with Retry-After.', actors: [
          { id: 'c', label: 'Client' }, { id: 'h', label: 'Handler' }, { id: 'r', label: 'Registry' }, { id: 'b', label: 'Business logic' }
        ], steps: [
          { from: 'c', to: 'h', text: 'GET /search' },
          { from: 'h', to: 'r', text: 'tryAcquire(userId)' },
          { from: 'r', to: 'h', text: 'Decision(false, 420 ms)', dashed: true },
          { from: 'h', to: 'c', text: '429 Retry-After: 1', note: 'business logic never runs' },
          { from: 'c', to: 'h', text: 'GET /search (after wait)' },
          { from: 'h', to: 'r', text: 'tryAcquire(userId)' },
          { from: 'r', to: 'h', text: 'Decision(true, 0)', dashed: true },
          { from: 'h', to: 'b', text: 'execute' }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['Leaky bucket or GCRA algorithm', 'A new `RateLimiter` class, a new enum constant and one factory case.', 'Registry, resolver, existing algorithms, callers.'],
          ['Different limits per tenant, endpoint or plan', 'A different resolver lambda (or one backed by a config cache). The registry keeps the old limiter after a plan change until that key is removed or its version is part of the key.', 'Every limiter class.'],
          ['Multiple limits at once (10/s and 1000/day)', 'A `CompositeLimiter` implementing `RateLimiter`. Calling each child in turn would spend budget in the first even when the second denies, so it needs a check step and a consume step under one lock (or a refund).', 'Interface and callers (Composite pattern).'],
          ['Weighted requests (a bulk call costs 5)', 'Change `tryAcquire()` to `tryAcquire(int permits)`; token bucket handles it naturally, window algorithms add `permits` to counts.', 'Registry shape.'],
          ['Queue instead of reject', 'A `BlockingRateLimiter` decorator that sleeps for `retryAfterMillis` and retries up to a deadline.', 'Algorithms.'],
          ['Metrics on allowed/denied', 'A decorating limiter that counts then delegates.', 'Algorithms and registry.']
        ], caption: 'Open/Closed: new behaviour arrives as new classes.' },
        { t: 'p', text: "One honest caveat: the weighted-permit change alters the interface signature, so it is a breaking change to every implementation. Design the interface with a `permits` parameter from day one if you suspect you will need it, and add a default method `tryAcquire()` that calls `tryAcquire(1)`." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and locking granularity',
      blocks: [
        { t: 'h', text: 'Races you must name' },
        { t: 'list', ordered: false, items: [
          "**Check-then-act on the counter.** Two threads read `count == limit - 1`, both pass the check, both increment: the limit is exceeded by one. Reading and updating the state must be one atomic step.",
          "**Lazy creation race.** `if (!map.containsKey(k)) map.put(k, new Limiter())` lets two threads create two limiters for one key; each gets a fresh budget, so the effective limit doubles. `computeIfAbsent` makes creation atomic.",
          "**Refill race in the token bucket.** Two threads each compute elapsed time from the same `lastRefill` and both add the same refill, minting tokens from nowhere.",
          "**Clock going backwards.** Wall-clock adjustments make `now - lastRefill` negative. Use a monotonic source (for example `() -> System.nanoTime() / 1_000_000`) for rate logic. The code also clamps negative elapsed time to zero."
        ] },
        { t: 'compare', title: 'Granularity of the fix', items: [
          { name: 'synchronized per limiter (our code)', pros: ['Simple and obviously correct', 'Contention only between requests for the same key', 'Works for all four algorithms, including the multi-field ones'], cons: ['One extremely hot key serialises its callers (but they must be ordered anyway)', 'Blocking lock on the request thread'], useWhen: 'Default. Critical sections are a few arithmetic operations.' },
          { name: 'Global lock around the registry', pros: ['Even simpler'], cons: ['All keys contend; one slow key hurts everyone', 'Throughput collapses on multi-core machines'], useWhen: 'Never in production; acceptable only to explain why per-key is better.' },
          { name: 'Lock-free with atomics (AtomicLong, CAS loop)', pros: ['No blocking; scales on hot keys', 'Counting inside one window is a single `AtomicInteger.incrementAndGet()`'], cons: ['Multi-field algorithms (token bucket with tokens + timestamp) need packing both into one long or an immutable state object in an `AtomicReference`', 'Harder to read and test'], useWhen: 'Hot keys with simple state, for example a per-endpoint global counter.' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Memory is a concurrency problem too', text: "With millions of keys the registry grows without bound. Evict idle limiters: a limiter whose state is indistinguishable from a fresh one (token bucket full, window empty) can be dropped safely. Keep a `lastUsed` stamp, or hold the registry in a bounded cache like [[lld-lru-cache]] with TTL slightly above the window length. Dropping a limiter that is not yet full would forgive past requests, so only evict when it is equal to fresh. Eviction also races with use: a thread may still hold the old object while another creates a new one, so do the idle check and the removal inside `computeIfPresent`, and run the permit check inside `compute` as well if that window matters." },
        { t: 'p', text: "`computeIfAbsent` runs the resolver and factory while other updates to that part of the map may wait, so keep the resolver a fast in-memory lookup; a resolver that calls a remote config service belongs behind a local cache." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed.** Several app servers share one limit per user. Keep the state in a shared store, typically Redis (see [[distributed-cache]]). Each `tryAcquire` becomes one atomic operation: a Lua script that reads state, refills or trims, decides and writes in a single server-side step, because a read-then-write from clients races. Key it as `rl:{user}:{endpoint}` with a TTL long enough that an expired key equals a fresh one (one window for a token bucket, two for the sliding counter), so idle keys disappear. Take the time from one source, such as the Redis server, not from each app server. Token bucket stores two fields (tokens, last refill) in a hash; fixed window is `INCR` plus `EXPIRE` inside one script, because a client that dies between the two commands leaves a counter that never expires; sliding log uses a sorted set with `ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`. The `RateLimiter` interface stays the same: you add a `RedisTokenBucket` that implements it. At very high volume, add a local pre-check or allocate each server a share of the budget and reconcile periodically, accepting small over-admission. Decide fail-open (allow if Redis is down) versus fail-closed per use case.",
          "**Fixed window allows 2x bursts. How exactly?** A client sends the full limit at the end of one window and again at the start of the next, so twice the limit arrives within a short span. Sliding window log or counter fixes it.",
          "**Why is the sliding window counter only an estimate?** It assumes the previous window's requests were evenly spread. If they all arrived at the end of that window the estimate under-counts; the error is bounded and commonly small in practice.",
          "**How do you pick token bucket versus leaky bucket?** Token bucket permits bursts and measures *admission*; leaky bucket smooths output to a constant rate and usually implies a queue. Choose by whether bursts are acceptable to the backend.",
          "**What do you return to the client?** HTTP 429 (defined in RFC 6585) with a `Retry-After` header, and optionally `X-RateLimit-Limit` and `X-RateLimit-Remaining`, which are a widespread convention rather than part of that RFC. Good clients back off with jitter ([[retries-backoff-jitter]]).",
          "**How do you test time-dependent code?** Inject the clock, as in the driver, and assert on exact boundaries such as t=999 and t=1000.",
          "**Where do you place the limiter?** At the API gateway for coarse per-client limits ([[api-gateway]]), and inside services for expensive operations or downstream protection."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Algorithms', 'Implements token bucket only', 'Offers four behind one interface and states burst, memory and accuracy for each, with a concrete boundary example'],
          ['Structure', 'One class with a switch', 'Strategy + factory + registry; only the factory knows concrete classes'],
          ['Per-key limits', 'Hard-coded constants', 'Resolver function, so plan or endpoint rules are data, not code'],
          ['Concurrency', 'Marks the method `synchronized` on a shared object', 'One lock per key, atomic creation, names the check-then-act and lazy-creation races, mentions lock-free for hot keys'],
          ['Time', 'Uses wall clock directly', 'Injected monotonic clock, deterministic tests at boundaries'],
          ['Distribution', 'Says "use Redis"', 'Explains why read-then-write races, uses an atomic Lua script, key design, TTL, fail-open vs fail-closed, and local budget sharing']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Model one limiter object per key and make the algorithm a Strategy; the registry resolves key to limiter and the factory is the only class that knows concrete algorithms.',
    'Token bucket allows bursts, fixed window allows a 2x boundary burst, sliding log is exact but O(limit) memory, sliding counter is O(1) and approximate.',
    'The core race is check-then-act: read, decide and update must be atomic per key. Lazy creation must use computeIfAbsent.',
    'Lock per key keeps contention to the same key, where serialising is needed anyway; a global lock collapses throughput.',
    'Inject a monotonic clock so boundary behaviour is testable without sleeping.',
    'Return a Decision with retry-after, not a bare boolean, so callers can send Retry-After.',
    'The distributed version keeps the same interface but runs the whole decision in one atomic Redis Lua script.'
  ],
  interviewQuestions: [
    { q: 'Design a rate limiter library supporting multiple algorithms and per-user limits.', level: 'SDE-2', hint: 'What varies, and where is the seam for each?', answer: ['RateLimiter interface (Strategy) with TokenBucket, FixedWindow, SlidingWindowLog and SlidingWindowCounter; each instance guards one key.', 'Registry with ConcurrentHashMap.computeIfAbsent, a resolver function for per-key config and a factory to build limiters.', 'Injected clock, a Decision with retry-after, and per-limiter locking.'] },
    { q: 'Compare token bucket and sliding window log for a login endpoint allowing 5 attempts per minute.', level: 'SDE-2', hint: 'Which one is exact, and what does it cost?', answer: ['Sliding log is exact and holds at most 5 timestamps, so memory is trivial at this limit.', 'Token bucket would permit a burst of 5 then 1 per 12 seconds, which is smoother but a different guarantee.', 'For security-sensitive low limits, prefer the exact log; for high-volume API traffic, prefer token bucket or the counter.'] },
    { q: 'Two servers each run your library. A user is limited to 10 req/s. What breaks and what do you do?', level: 'SDE-2', hint: 'Where does the state live?', answer: ['Each server counts separately, so the user can send 20 req/s; state must be shared.', 'Use Redis with an atomic Lua script per decision, keyed by user and endpoint with a TTL.', 'Discuss local budget slices to cut network hops, and fail-open versus fail-closed.'] },
    { q: 'How do you prevent the rate limiter from leaking memory?', level: 'SDE-2', hint: 'Millions of keys, most seen once.', answer: ['Drop limiters whose state equals a fresh limiter (bucket full, window empty).', 'Track last-used time or hold limiters in a TTL-bounded cache.', 'Dropping a non-fresh limiter would forgive past traffic, so never evict early.'] }
  ],
  quiz: [
    { q: 'A limit of 100 per minute uses a fixed window. A client sends 100 requests at 12:00:59 and 100 more at 12:01:01. What happens?', options: ['Both batches are admitted: 200 requests in two seconds', 'The second batch is rejected because 200 exceeds 100 per minute', 'Only 50 of the second batch are admitted', 'The limiter throws because the window rolled over'], answer: 0, explain: 'Fixed windows reset at fixed boundaries, so the counter is zero again at 12:01:00. This 2x boundary burst is the main reason to use a sliding window or token bucket.' },
    { q: 'Your registry does if (!map.containsKey(k)) map.put(k, new Limiter()) on a ConcurrentHashMap. What is the bug?', options: ['ConcurrentHashMap does not allow null values', 'Two threads can each create a limiter for the same key, each with a fresh budget', 'put is not atomic, so the map can be corrupted', 'containsKey always returns false for new keys'], answer: 1, explain: 'Each call is atomic but the pair is not. Both threads see absent, both put, and one limiter overwrites the other, so early requests are counted against a discarded object. Use computeIfAbsent.' },
    { q: 'You protect a single global counter with one lock shared by all 2 million keys. Traffic is mostly distinct users. What is the consequence?', options: ['Correctness is lost', 'Memory use grows linearly with keys', 'Token buckets stop refilling', 'Unrelated users contend on one lock, capping throughput'], answer: 3, explain: 'The lock is correct but over-broad: requests for different keys never need to be ordered relative to each other. A lock per key limits contention to the same key.' },
    { q: 'Which choice gives O(1) memory per key while avoiding the fixed-window boundary burst, at the cost of precision?', options: ['Sliding window log', 'Fixed window with a smaller window', 'Sliding window counter', 'Token bucket with capacity 1'], answer: 2, explain: 'The sliding counter weights the previous window by the remaining overlap and adds the current count. It is approximate because it assumes even spread. The log is exact but stores every timestamp.' },
    { q: 'In a Redis-backed limiter, a client does GET count, checks it, then SET count+1. Under load the limit is exceeded. Why?', options: ['Redis is single-threaded so this is impossible', 'Concurrent clients read the same value before either writes, so check-then-act races across the network', 'SET is not durable', 'Keys expire too fast'], answer: 1, explain: 'Redis executes each command atomically, but two commands from a client are not atomic together. Use INCR or a Lua script so the read, decision and write run as one step.' },
    { q: 'A token bucket computes elapsed time using System.currentTimeMillis() and the host syncs NTP backwards by 2 seconds. What can happen?', options: ['Nothing, time only moves forward', 'The bucket permanently doubles its capacity', 'Elapsed becomes negative, so tokens drop or the bucket stalls until time catches up', 'The registry evicts the key'], answer: 2, explain: 'Wall clocks can step backwards. Negative elapsed time subtracts tokens or freezes refill. Use a monotonic source such as System.nanoTime() behind the injected clock.' }
  ],
  flashcards: [
    { front: 'Token bucket in one line', back: 'A bucket of capacity N refills at a steady rate; each request takes a token. Allows bursts up to N, then the refill rate.' },
    { front: 'Fixed window weakness', back: 'A burst at the end of one window plus a burst at the start of the next admits up to 2x the limit in a short span.' },
    { front: 'Sliding window log vs counter', back: 'Log stores every timestamp: exact, O(limit) memory. Counter blends previous and current window counts: approximate, O(1) memory.' },
    { front: 'Why one limiter object per key?', back: 'Algorithm classes stay simple and the lock is per key, so only requests for the same key contend.' },
    { front: 'Why computeIfAbsent for lazy creation?', back: 'containsKey then put is a check-then-act race that can create two limiters and double the budget; computeIfAbsent is atomic.' },
    { front: 'Why inject the clock?', back: 'Tests can set exact times at window boundaries; production can supply a monotonic source immune to NTP adjustments.' },
    { front: 'Distributed token bucket on Redis', back: 'Store tokens and last-refill in a hash and run refill, check and decrement in one Lua script so the decision is atomic.' },
    { front: 'What HTTP response for a denied request?', back: '429 Too Many Requests, usually with a Retry-After header (in whole seconds, so round up), optionally X-RateLimit-Remaining.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'Redis docs: INCR (rate limiter patterns)', url: 'https://redis.io/docs/latest/commands/incr/', supports: 'INCR-based fixed-window limiters; a separate INCR then EXPIRE can leak a key and a Lua script fixes it.' },
    { title: 'Redis docs: Scripting with Lua', url: 'https://redis.io/docs/latest/develop/programmability/eval-intro/', supports: 'A script executes atomically and blocks other server activity while it runs.' },
    { title: 'RFC 6585: Additional HTTP Status Codes', url: 'https://www.rfc-editor.org/rfc/rfc6585', supports: '429 Too Many Requests signals rate limiting and may carry Retry-After.' },
    { title: 'System.nanoTime (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/System.html', supports: 'nanoTime measures elapsed time, is unrelated to wall-clock time and may be negative.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'computeIfAbsent is atomic and other updates may block while the function runs, so it should be short.' },
    { title: 'Stripe: Scaling your API with rate limiters', url: 'https://stripe.com/blog/rate-limiters', supports: 'Stripe rate limits with a token bucket.' }
  ],
  resources: [
    { title: 'Scaling your API with rate limiters', url: 'https://stripe.com/blog/rate-limiters', type: 'article', author: 'Stripe Engineering', why: 'Real production reasoning: request rate limiter, concurrent-request limiter and load shedders, built on token buckets.', free: true },
    { title: 'Redis INCR: rate limiter patterns', url: 'https://redis.io/docs/latest/commands/incr/', type: 'docs', author: 'Redis', why: 'Two fixed-window designs on Redis and the race that forces a script.', free: true },
    { title: 'What is rate limiting', url: 'https://redis.io/glossary/rate-limiting/', type: 'article', author: 'Redis', why: 'Primer on how limiters map onto Redis counters and scripts for the distributed version.', free: true },
    { title: 'Timeouts, retries and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Amazon Builders Library', why: 'What well-behaved clients do after a 429, so your limiter is not hammered by synchronized retries.', free: true }
  ]
});
