SDH.addTopic({
  id: "cs-rate-limiter",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Distributed Rate Limiter",
  subtitle: "Decide in under two milliseconds, across a fleet, whether this caller may proceed, and stay correct when Redis, clocks and regions misbehave.",
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ["rate-limiter", "token-bucket", "redis", "lua", "api-gateway", "fail-open", "sliding-window", "multi-region"],
  prereqs: ["rate-limiting-algorithms", "distributed-cache", "api-gateway"],
  related: ["consistent-hashing", "cache-pitfalls", "circuit-breaker-bulkhead", "timeouts-load-shedding", "multi-region-architecture", "time-and-clocks", "lld-rate-limiter", "cs-url-shortener", "cs-notification-system", "security-fundamentals"],
  summary: "A distributed rate limiter enforces per-user, per-key and per-endpoint request budgets across a whole fleet of servers with only a millisecond or two of added latency. The core design is an atomic token-bucket or sliding-window counter in a sharded Redis, called from the gateway, with a rules service, local fallbacks for when Redis fails, and an explicit fail-open versus fail-closed policy.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Every public API needs to say no sometimes. A buggy client loops and sends 50,000 requests a second. A scraper hammers the search endpoint. A free-tier customer shares one API key across a hundred machines. A login endpoint is under credential-stuffing attack. Without limits, one caller's behaviour degrades service for everyone, and a single bad day can cost real money (SMS sends, LLM calls, third-party API fees)." },
        { t: "p", text: "We are designing the **rate limiting service**: a component that, for each incoming request, answers 'allow or reject?' based on who is calling (user, API key, IP, tenant), what they are calling (endpoint, method, cost) and which rule applies (for example 100 requests per minute per user, 10 per second per IP on /login). The caller is typically an API gateway or a sidecar in front of a fleet of hundreds of stateless servers, so a limit of 100 per minute must hold **globally**, not 100 per server." },
        { t: "p", text: "The hard parts are not the algorithms (a token bucket is ten lines). They are doing the check atomically across many concurrent callers, keeping its latency negligible, deciding what to do when the limiter itself fails, and handling hot keys and multiple regions. For algorithm background see [[rate-limiting-algorithms]]; this case study is about the system around them. The class-level view is in [[lld-rate-limiter]]." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'The limiter sits on the critical path of every request, so it must be fast, it must not become a single point of failure, and it must be correct under concurrency. I will pick an algorithm, make the check atomic in Redis with a Lua script, and spend most of my time on failure behaviour and scale.'" }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Limit by identity: user id, API key, IP address, tenant", "Multiple dimensions can apply to one request (per user AND per IP)."],
          ["Functional", "Limit by resource: endpoint, HTTP method, request cost", "Heavy endpoints can cost 10 tokens, cheap ones 1."],
          ["Functional", "Configurable rules without redeploys", "Rules have limit, window, algorithm, and action. Changes take effect in seconds."],
          ["Functional", "Tell the client what happened", "429 Too Many Requests, `Retry-After`, and `RateLimit-*` headers."],
          ["Functional", "Support bursts", "Allow short spikes up to a configured burst size while holding a steady average rate."],
          ["Non-functional", "Added latency under 2 ms p99 (including network)", "The limiter is called for every request; slow means every API is slow."],
          ["Non-functional", "Highly available: no single point of failure", "The limiter must never be the reason the API is down."],
          ["Non-functional", "Accuracy: approximately right is fine", "Off by a few percent is acceptable for most rules; hard security limits (for example OTP) may need exactness."],
          ["Non-functional", "Scalable to hundreds of thousands of checks per second", "Horizontally, with state sharded."],
          ["Non-functional", "Graceful under failure", "Explicit fail-open or fail-closed policy per rule."]
        ], caption: "Requirements. Latency and availability outrank accuracy: a limiter that is exact but slow or fragile is worse than a slightly loose one." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "DDoS mitigation at network layers 3 and 4 (volumetric floods are absorbed by the CDN, anycast and scrubbing services before our limiter sees them; see [[security-fundamentals]]).",
          "Billing-grade usage metering (exact counting for invoices). That is a separate pipeline with durable, exactly-once counting.",
          "Bot detection and CAPTCHA decisions. The limiter provides signals; the decision engine is separate.",
          "Queueing or delaying requests (traffic shaping). We reject; a throttling proxy that queues is a variation discussed under trade-offs."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "What are we limiting by: user, IP, API key, tenant? Several at once?",
          "Where does the check run: inside the gateway, as a sidecar, or as a separate service called over the network?",
          "Is the limit a hard guarantee (security, cost control) or a soft guard for fairness?",
          "What should happen if the limiter is down: let traffic through or block it?",
          "Single region or multi-region? Must a global limit hold across regions?",
          "What traffic volume and how many distinct keys? (Decides sharding and memory.)",
          "Do clients need to see remaining quota in responses?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: a platform with **200 million daily active users** making **50 API requests per day each** through the gateway; each request triggers **one limiter decision** of up to 3 rules, normally one Redis call because the rules share a subject (a second subject such as IP is a second, parallel call; if that is common, double the ops figure, which 16 primaries at 50k still cover); peak is **3x average**; active state is kept only for keys seen in the last window, assume **10 million concurrently tracked keys** at peak, each key having up to **3 rule buckets**; Redis state per bucket about **100 bytes** including key overhead; a Redis shard comfortably does **50,000 Lua-script operations per second** (conservative; plain GET/SET reaches 100,000 and more per core) with sub-millisecond service time." },
        { t: "calc", title: "Rate limiter: decisions per second, memory, shards", lines: [
          { label: "Requests per day", expr: "2e8 x 50", result: "1e10" },
          { label: "Average decisions per second", expr: "1e10 / 86,400", result: "~115,700 /s (call it 116k)" },
          { label: "Peak decisions per second (3x)", expr: "116k x 3", result: "~350,000 /s" },
          { label: "Redis shards needed at 50k ops/s each", expr: "350,000 / 50,000", result: "7 shards at 100% utilisation" },
          { label: "Provision with 2x headroom (target 50% busy)", expr: "7 x 2", result: "~14 primaries, round to 16 for even slot split" },
          { label: "Buckets tracked", expr: "10e6 keys x 3 rules", result: "3e7 buckets" },
          { label: "Memory for state", expr: "3e7 x 100 B", result: "3 GB total (about 200 MB per shard across 16)" },
          { label: "Network, request side", expr: "350k x ~200 B", result: "70 MB/s = ~560 Mbps across the fleet" },
          { label: "Per-shard network", expr: "560 Mbps / 16", result: "~35 Mbps (trivial)" },
          { label: "Latency budget (p99)", expr: "network RTT in AZ 0.3-0.5 ms + script 0.1 ms + client overhead", result: "~1 ms, leaving 1 ms of slack in a 2 ms budget" },
          { label: "Cost of 1 ms on 350k rps", expr: "350k decisions/s x 1 ms of caller time", result: "350 caller-seconds of waiting per second, absorbed by async I/O (not CPU)" }
        ], note: "Assumptions are stated above; 50k Lua ops/s per shard is deliberately conservative and should be benchmarked. The key insight is that state is tiny (3 GB) while operations per second are large (350k), so the limiter is limited by ops/s and latency, never by memory." },
        { t: "viz", id: "rate-limiter-algos", caption: "Compare token bucket, leaky bucket, fixed window and sliding window on the same bursty traffic. Notice how the fixed window lets 2x the limit through at a boundary." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Memory is not the constraint; ops/s and latency are.** Shard by key across ~16 Redis primaries for throughput and availability, not for capacity.",
          "**Every request pays a network round trip**, so the caller must be in the same AZ as its Redis shard and the call must be a single round trip (one Lua script, not GET then SET).",
          "**The limiter sees every request**, so it must scale at least as well as everything behind it (350k decisions per second at peak). That justifies reducing remote calls with local batching (deep dive 2) for high-volume keys.",
          "**Availability requirement dominates.** If the limiter is on the path of every request and fails closed, its availability caps the whole API. This forces a failure policy, local fallback limits and replicas.",
          "**3 GB of state fits in memory trivially**, so we can afford Redis replicas and even keep a standby copy in another AZ."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "There are three interfaces: what the **end client sees** (HTTP headers), what the **gateway calls** (an internal decision RPC), and what **operators use** (a rules admin API)." },
        { t: "h", text: "What the client sees" },
        { t: "code", lang: "text", code: "HTTP/1.1 200 OK\nRateLimit-Limit: 100\nRateLimit-Remaining: 37\nRateLimit-Reset: 24\n\n--- rejected ---\n\nHTTP/1.1 429 Too Many Requests\nRetry-After: 1\nRateLimit-Limit: 100\nRateLimit-Remaining: 0\nRateLimit-Reset: 1\nContent-Type: application/json\n\n{ \"error\": { \"code\": \"rate_limited\", \"message\": \"Limit of 100 requests per minute exceeded\", \"retry_after_seconds\": 1 } }", caption: "Header names follow earlier versions of the IETF RateLimit header fields draft (later versions combine them into `RateLimit` and `RateLimit-Policy`); many APIs still use X-RateLimit-* prefixes. Reset values are seconds until the window or bucket refills." },
        { t: "p", text: "**429 vs 503.** Use 429 for a client exceeding its own quota (the client can fix it by slowing down) and 503 for server-side overload shedding ([[timeouts-load-shedding]]). Always include `Retry-After`: without it, clients retry immediately and make the storm worse, and with it well-behaved clients can implement backoff with jitter ([[retries-backoff-jitter]])." },
        { t: "h", text: "Internal decision RPC (gateway to limiter)" },
        { t: "code", lang: "json", code: "// gRPC or HTTP/2 call, modelled on Envoy's rate limit service\nPOST /v1/check\n{\n  \"domain\": \"public-api\",\n  \"descriptors\": [\n    { \"entries\": [ {\"key\": \"api_key\", \"value\": \"k_81f3...\"}, {\"key\": \"endpoint\", \"value\": \"POST /v1/orders\"} ] },\n    { \"entries\": [ {\"key\": \"ip\", \"value\": \"203.0.113.9\"} ] }\n  ],\n  \"cost\": 1\n}\n\n200 OK\n{\n  \"allowed\": false,\n  \"decisions\": [\n    { \"rule\": \"api_key+endpoint\", \"allowed\": false, \"limit\": 100, \"remaining\": 0, \"retry_after_ms\": 600 },\n    { \"rule\": \"ip\", \"allowed\": true, \"limit\": 1000, \"remaining\": 812, \"retry_after_ms\": 0 }\n  ],\n  \"degraded\": false\n}", caption: "A request can match several rules; it is allowed only if every matching rule allows it. The `degraded` flag tells the caller a fallback was used." },
        { t: "list", ordered: false, items: [
          "**Idempotency of the check.** A check consumes tokens, so it is not safely retryable: after a timeout you cannot tell whether the tokens were taken. Do not retry. Use a tight timeout and apply the rule's failure policy instead.",
          "**Cost.** Allow `cost > 1` so expensive endpoints (export, search) draw more tokens from the same bucket.",
          "**Auth.** The limiter is internal. Authenticate callers with mTLS or a service identity; never expose it publicly, otherwise an attacker can drain other users' budgets by sending checks for their keys."
        ] },
        { t: "h", text: "Rules admin API" },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["PUT /v1/rules/{domain}/{rule_id}", "Create or replace a rule", "Versioned; validated against a schema; requires admin role. Idempotent by id."],
          ["GET /v1/rules/{domain}?cursor=", "List rules", "Cursor pagination."],
          ["POST /v1/rules/{domain}/{rule_id}:dry-run", "Evaluate a rule in shadow mode", "Counts what would have been blocked without rejecting; essential before rolling out a new limit."],
          ["POST /v1/overrides", "Temporary per-key override (block or raise)", "For incident response: block a key immediately or grant a customer a temporary higher quota."]
        ], caption: "Rules are data, not code." },
        { t: "code", lang: "yaml", code: "domain: public-api\nrules:\n  - id: orders-per-key\n    match: { endpoint: \"POST /v1/orders\" }\n    key: [api_key]\n    algorithm: token_bucket\n    rate: 100/minute\n    burst: 20\n    on_limiter_failure: fail_open\n  - id: login-per-ip\n    match: { endpoint: \"POST /v1/login\" }\n    key: [ip]\n    algorithm: sliding_window_counter\n    rate: 10/minute\n    on_limiter_failure: fail_closed   # security-critical", caption: "Rule definition. The failure policy is a per-rule property, not a global switch." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "p", text: "There are two very different kinds of data: **rules** (small, read-mostly, rarely changed, must be consistent and auditable) and **counters/buckets** (tiny, written on every request, disposable, must be very fast). They get different stores." },
        { t: "table", head: ["Data", "Store", "Shape", "Why"], rows: [
          ["Rules", "Relational DB or etcd (with an audit table)", "rule_id, domain, match, key_spec, algorithm, rate, burst, failure_policy, version, updated_by", "Few thousand rows; needs transactions, history and review. Pushed to limiter nodes by watch or periodic poll."],
          ["Bucket state", "Redis (cluster mode)", "key `rl:{api_key:k_81f3}:orders-per-key` -> hash {tokens, ts}", "In-memory, atomic server-side scripts, per-key TTL, sub-millisecond ([[distributed-cache]])."],
          ["Sliding-window counters", "Redis", "key `rl:{u:42}:w:<window_start>` -> integer, TTL 2 windows", "INCR plus EXPIRE; two integers give the sliding approximation."],
          ["Overrides / blocklist", "Redis + rules DB", "key `rl:block:<id>` with TTL", "Instant incident response; replicated to local caches."],
          ["Decision logs / metrics", "Metrics system, sampled logs", "allowed/blocked counts per rule", "Observability and dry-run analysis ([[observability]])."]
        ], caption: "Data stores. Bucket state is disposable: losing it for a minute gives everyone a fresh budget, which is acceptable." },
        { t: "compare", title: "Where to keep bucket state", items: [
          { name: "Redis cluster (chosen)", pros: ["Atomic Lua scripts give a single-round-trip read-modify-write.", "Sub-millisecond latency; ops/s well above our need; TTL built in.", "Hash slots shard keys evenly; replicas give failover ([[consistent-hashing]] style placement)."], cons: ["A shared remote dependency on every request path.", "Failover can take seconds and may lose the last writes (async replication), so counters can reset."], useWhen: "Default for a shared multi-node limiter." },
          { name: "In-process memory in each gateway node", pros: ["Zero network latency, no dependency.", "Trivially scalable and available."], cons: ["The limit becomes per node: with N nodes the effective global limit is up to N times the intended one, and depends on how evenly the load balancer spreads a key.", "State lost on restart."], useWhen: "As a first-line local limiter and as a fallback when Redis is down." },
          { name: "Relational database counters", pros: ["Durable and transactional."], cons: ["Row-lock contention on hot keys; 10 to 100 times slower; wrong tool for ephemeral counters."], useWhen: "Quota billing that must not be lost." },
          { name: "Memcached increments", pros: ["Very fast, simple."], cons: ["No atomic multi-field scripts, so token buckets need CAS loops; weaker failover story."], useWhen: "Fixed-window counters only." },
          { name: "DynamoDB with conditional updates", pros: ["Fully managed, multi-AZ and global tables."], cons: ["Single-digit millisecond latency and per-request cost make it too slow and expensive at 350k ops/s for most uses."], useWhen: "Low-volume, strongly durable quotas." }
        ] },
        { t: "p", text: "**Shard key: the limiting key itself** (for example `api_key:k_81f3`), mapped to a Redis Cluster hash slot (CRC16 of the key, 16,384 slots). All rules for one subject share a **hash tag** (`{api_key:k_81f3}` in curly braces) so the several buckets one request touches live in the same slot and can be checked in a single script call. Sharding by key means one subject always hits one shard, which is what makes the count correct without cross-shard coordination. Different subjects (an API key and an IP) generally live on different shards, so they cannot be checked in one script: send one call per subject in parallel, and accept that when one rejects, the other may already have taken a token (or refund it)." },
        { t: "callout", kind: "tip", title: "TTL equals time-to-full", text: "A token bucket idle for `capacity / rate` seconds is full again, which is indistinguishable from a brand-new bucket. So the key's TTL can be exactly that duration: expired state equals fresh state, memory is bounded to active keys, and there is no cleanup job." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, scaled, hardened",
      blocks: [
        { t: "h", text: "Version 1: a counter in each server" },
        { t: "p", text: "Each API server keeps a `HashMap<userId, counter>` and rejects above 100 per minute. This is the fastest possible limiter and the right answer for a single server. With 50 servers behind a load balancer, a user's 100 per minute becomes 5,000 per minute in the worst case, and it depends on which servers the balancer picks. State is lost on every deploy. The limit is meaningless for fairness and useless for cost control." },
        { t: "h", text: "Version 2: shared state in Redis" },
        { t: "p", text: "Move counters to a shared Redis. The gateway reads the count, compares and writes it back. This fixes the global limit and introduces the central problem of this case study: two gateway nodes both read 99, both decide 'allowed', and both write 100, so 101 requests got through (a classic check-then-act race). The fix is to make the check-and-update a single **atomic** operation (deep dive 2)." },
        { t: "h", text: "Version 3: hardened and scalable" },
        { t: "list", ordered: true, items: [
          "A **rate limit library or filter in the gateway** (or sidecar) holds a local rules cache, computes the key, calls Redis with one Lua script, and enforces the response. No separate hop to a limiter service on the hot path unless you need language-neutral reuse.",
          "**Sharded Redis Cluster** with replicas in other AZs; client library with cluster-aware routing and short timeouts (for example 5 ms connect, 2 ms command).",
          "**Rules service** with a durable store; gateway nodes subscribe to changes and cache rules in memory.",
          "**Local fallback limiter** and a **circuit breaker** around Redis so failures degrade into approximate per-node limits rather than outages ([[circuit-breaker-bulkhead]]).",
          "**Local deny cache and token batching** for hot keys to cut Redis calls.",
          "**Metrics and shadow mode** so every rule change can be observed before it enforces."
        ] },
        { t: "diagram", dir: "LR", caption: "Distributed rate limiter. The gateway enforces; Redis holds the shared state; rules arrive asynchronously from a rules store.", nodes: [
          { id: "c", label: "Clients", kind: "client" },
          { id: "lb", label: "Load balancer", kind: "lb" },
          { id: "gw1", label: "API gateway node", kind: "gateway", sub: "limiter filter + local cache" },
          { id: "gw2", label: "API gateway node N", kind: "gateway", sub: "limiter filter + local cache" },
          { id: "rd", label: "Redis Cluster", kind: "cache", sub: "16 shards, replicas" },
          { id: "rules", label: "Rules service", kind: "service", sub: "admin API, validation" },
          { id: "rdb", label: "Rules store", kind: "db", sub: "versioned rules" },
          { id: "api", label: "Backend services", kind: "service" },
          { id: "met", label: "Metrics / alerts", kind: "external" }
        ], edges: [
          { from: "c", to: "lb" },
          { from: "lb", to: "gw1" },
          { from: "lb", to: "gw2" },
          { from: "gw1", to: "rd", label: "EVALSHA (1 round trip)" },
          { from: "gw2", to: "rd", label: "EVALSHA" },
          { from: "gw1", to: "api", label: "if allowed" },
          { from: "rules", to: "rdb" },
          { from: "rules", to: "gw1", label: "push / poll rules", dashed: true },
          { from: "rules", to: "gw2", dashed: true },
          { from: "gw1", to: "met", label: "decisions", dashed: true }
        ] },
        { t: "h", text: "Core flow: allow, reject, and degrade" },
        { t: "sequence", caption: "A request through the limiter, including the failure path.", actors: [{ id: "c", label: "Client" }, { id: "g", label: "Gateway filter" }, { id: "l", label: "Local cache" }, { id: "r", label: "Redis shard" }, { id: "b", label: "Backend" }], steps: [
          { from: "c", to: "g", text: "POST /v1/orders (api_key k_81f3)" },
          { from: "g", to: "l", text: "find rules for this endpoint; check local deny cache", note: "rules cached in memory; deny cache holds keys already known to be blocked" },
          { from: "l", to: "g", text: "rule: 100/min, burst 20, fail_open", dashed: true },
          { from: "g", to: "r", text: "EVALSHA token_bucket {api_key:k_81f3} rate burst cost", note: "atomic refill + take; Redis TIME as clock; timeout 2 ms" },
          { from: "r", to: "g", text: "{allowed=1, remaining=37, retry_ms=0}", dashed: true },
          { from: "g", to: "b", text: "forward request + RateLimit headers" },
          { from: "b", to: "g", text: "200 OK", dashed: true },
          { from: "g", to: "c", text: "200 + RateLimit-Remaining: 37", dashed: true },
          { from: "g", to: "r", text: "(blocked case) allowed=0, retry_ms=600", note: "gateway returns 429 + Retry-After and records the key in the local deny cache until reset" },
          { from: "g", to: "g", text: "(Redis timeout case) breaker opens; apply local fallback bucket per node; mark degraded", note: "fail_open: allow with local limit; fail_closed: reject 503" }
        ] },
        { t: "p", text: "Narration. The gateway first looks up which rules apply (in memory) and checks a local deny cache: a key that was just told 'retry in 600 ms' needs no Redis call until then, so a client looping thousands of times a second costs Redis only a couple of calls per second from each gateway node.Otherwise one Lua call atomically refills the bucket using Redis's own clock, takes the cost if available and returns the decision with the remaining count and retry hint. On rejection the gateway answers 429 itself; the backend never sees the request. If Redis times out, a breaker trips and the per-rule failure policy decides." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: choosing the algorithm",
      blocks: [
        { t: "p", text: "Five algorithms dominate; the choice affects burst behaviour, memory per key and accuracy ([[rate-limiting-algorithms]] covers each in depth). Compare them against our needs: bursts allowed, one atomic Redis operation, small per-key state." },
        { t: "table", head: ["Algorithm", "State per key", "Burst behaviour", "Accuracy", "Notes"], rows: [
          ["Fixed window counter", "1 integer (+ window id)", "Up to 2x the limit across a window boundary (100 at 12:00:59, 100 at 12:01:00)", "Poor at boundaries", "Cheapest; `INCR` + `EXPIRE`. Fine for coarse daily quotas."],
          ["Sliding window log", "A sorted set of timestamps (O(limit) memory per key)", "Exact", "Exact", "At 10k requests/min per key memory is 10k entries per key; too heavy at scale."],
          ["Sliding window counter", "2 integers (current and previous window)", "Smoothed; estimate = prev x (1 - elapsed fraction) + current", "Close (reported error well under 1% on real traffic; assumes even spread within the previous window)", "Good balance, used at large scale for simple request-count limits."],
          ["Token bucket", "2 numbers: tokens, last refill time", "Allows bursts up to capacity, then sustained rate", "Exact for the model", "Natural for APIs: 'steady 100/min, burst 20'. Used by many providers."],
          ["Leaky bucket (as a meter)", "2 numbers: level, last time", "Smooths output to a constant rate; rejects overflow", "Exact for the model", "Good for protecting a downstream with a fixed processing rate; as a queue it adds latency."]
        ], caption: "Algorithm comparison." },
        { t: "h", text: "The fixed window boundary problem with numbers" },
        { t: "p", text: "Limit 100 per minute, fixed windows at the minute boundary. A client sends 100 requests in the last second of minute 1 and 100 in the first second of minute 2. Each window counted 100, both pass, yet 200 requests arrived in two seconds, double the intended rate. Sliding window counter fixes it cheaply: at 12:01:15 (25% into the new window) with 80 requests in the previous window and 30 so far in the current, the estimate is 80 x 0.75 + 30 = 90, so 10 more are allowed. The approximation assumes the previous window's requests were spread evenly; if they all came in its last second, the estimate undercounts, which is why it is 'close', not exact." },
        { t: "h", text: "Decision: token bucket by default, sliding window counter where simple counts suffice" },
        { t: "list", ordered: false, items: [
          "**Token bucket** is the default for API rate limits because the business rule is almost always 'sustained rate with a burst allowance', which is precisely its parameters (rate and capacity). It supports variable cost naturally (take N tokens) and needs only two stored values.",
          "**Sliding window counter** for coarse 'N per minute, no bursts above' rules and for abuse limits like login attempts, where smoothness at the boundary matters and cost per request is uniform.",
          "**Leaky bucket** only when the downstream needs a perfectly smooth rate (an SMS gateway with a hard per-second cap) and queueing delay is acceptable.",
          "**Avoid** the sliding window log except for tiny limits (for example 5 per hour) where exactness and the audit trail matter."
        ] },
        { t: "p", text: "The math of token bucket at a glance: capacity B = 20, refill rate r = 100/min = 1.667 tokens/s. A client idle for 12 s has a full bucket of 20 and may burst 20 requests at once, then is limited to one every 0.6 seconds. Over any interval of length T, it can send at most B + r x T requests, here 20 + 1.667T: for T = 60 s that is 120. Document that bound; interviewers like candidates who can state the worst case precisely." },
        { t: "viz", id: "rate-limiter-algos", caption: "Switch between algorithms with the same burst. Look at what each admits during the burst and at the window boundary." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: atomicity, clocks and reducing Redis load",
      blocks: [
        { t: "h", text: "The race condition" },
        { t: "p", text: "The naive implementation reads the bucket (HGET), computes the new token count in the gateway, and writes it back (HSET). With 50 gateway nodes, two nodes can read the same state concurrently, each subtract a token and write; one subtraction is lost. Under load the limiter silently allows more than configured, and the error grows with concurrency, exactly when you most need it. This is a lost update ([[isolation-levels-mvcc]]); the problem is also the reason locks are the wrong answer: a distributed lock per key ([[distributed-locks]]) adds two round trips and a failure mode on every request." },
        { t: "compare", title: "Ways to make check-and-update atomic", items: [
          { name: "Redis Lua script (EVAL/EVALSHA) (chosen)", pros: ["Redis executes scripts atomically on one thread: no interleaving.", "One round trip for read, compute and write.", "Logic lives next to data, easy to include refill math and TTL."], cons: ["Script runs on the shard's single thread: keep it O(1) and tiny.", "In Redis Cluster all keys touched must be in one slot (use hash tags).", "Script cache must be loaded on each node and after failover (use EVALSHA with fallback to EVAL)."], useWhen: "Default." },
          { name: "WATCH / MULTI / EXEC optimistic transaction", pros: ["No scripting."], cons: ["Retry loops under contention; extra round trips; hot keys make it livelock-prone."], useWhen: "Low contention only." },
          { name: "Atomic primitives (INCR, DECR)", pros: ["Single command, atomic, fastest."], cons: ["Only fits counters (fixed window or sliding window counter), not token bucket refill."], useWhen: "Window counters." },
          { name: "Distributed lock per key", pros: ["Conceptually simple."], cons: ["3+ round trips, lock timeouts, fencing issues; defeats the latency budget."], useWhen: "Never for this." }
        ] },
        { t: "code", lang: "text", code: "-- KEYS[1] = bucket key; ARGV = rate (tokens/s), capacity, cost\nlocal t = redis.call('TIME')\nlocal now = t[1] * 1000 + math.floor(t[2] / 1000)      -- milliseconds, Redis clock\nlocal rate = tonumber(ARGV[1])\nlocal cap  = tonumber(ARGV[2])\nlocal cost = tonumber(ARGV[3])\nlocal d = redis.call('HMGET', KEYS[1], 'tokens', 'ts')\nlocal tokens = tonumber(d[1])\nlocal ts = tonumber(d[2])\nif tokens == nil then tokens = cap; ts = now end\ntokens = math.min(cap, tokens + math.max(0, now - ts) * rate / 1000)\nlocal allowed, retry = 0, 0\nif tokens >= cost then tokens = tokens - cost; allowed = 1\nelse retry = math.ceil((cost - tokens) * 1000 / rate) end\nredis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)\nredis.call('PEXPIRE', KEYS[1], math.ceil(cap / rate * 1000))   -- time-to-full\nreturn { allowed, math.floor(tokens), retry }", caption: "Token bucket in Lua (illustrative; production code also validates inputs and handles clock regression). Because the whole script is atomic, two gateways cannot interleave." },
        { t: "h", text: "Whose clock?" },
        { t: "p", text: "If each gateway passes its own `now`, clock skew between machines (often milliseconds, sometimes far more) makes refill uneven, and a node with a fast clock hands out extra tokens. Using Redis's `TIME` inside the script gives all callers one clock per shard, so gateway clocks no longer matter at all ([[time-and-clocks]]). The `max(0, now - ts)` clamp covers the remaining case: after a failover the new primary's clock may be slightly behind, and the small error is acceptable for rate limiting. Calling `TIME` before a write inside a script relies on effects replication, the default since Redis 5 and the only mode since Redis 7." },
        { t: "h", text: "Redis is a hot path: reduce calls" },
        { t: "p", text: "At 350k decisions per second, even sub-millisecond calls are a lot of traffic. Three layered optimisations, applied only where numbers justify them:" },
        { t: "steps", title: "Cutting Redis load", items: [
          { title: "Local deny cache", text: "When a key is rejected with a `retry_ms` hint (say a login limit that says 24,000 ms), store `blocked_until` in a small in-process map. Until then that key is rejected locally with zero Redis calls. This neutralises the most common load source, a misbehaving client retrying in a tight loop. The cost is that a rule change or manual override is not seen for that key until the entry expires, so cap the entry's lifetime." },
          { title: "Token leasing (batching)", text: "For high-volume keys, a gateway asks Redis for a batch of, say, 10% of a key's remaining tokens (or 20 tokens), then serves requests locally from that lease, returning unused tokens when the lease expires. Redis calls drop 20x for hot keys. Leased tokens are debited up front, so the long-run budget still holds. The costs are tokens stranded on an idle node (early rejections elsewhere) and leases spent later than they were granted, so a short burst can exceed capacity by up to one outstanding lease per node. Keep leases small and short-lived, and do not lease low-limit keys such as login." },
          { title: "Async counting for soft limits", text: "For limits where being off by 5% is fine, count locally and sync deltas to Redis every 100 ms (a gossip-style approximate global counter). Redis load becomes proportional to nodes, not requests. This is how some large providers keep per-request cost near zero. It must not be used for security limits." }
        ] },
        { t: "callout", kind: "warn", title: "Hot key, single shard", text: "One key lives on one shard, so a single customer making 100,000 checks per second saturates that shard's thread and degrades every other key on it. The local deny cache and token leasing are the primary defences. If still needed, split a hot tenant's budget across K sub-keys (`key#0..K-1`, with the suffix **inside** the hash tag, such as `{api_key:k_81f3#2}`, or they all land in the same slot), each granted 1/K of the limit, and pick one at random per request. The limit becomes approximate (K buckets that each reject independently), which is acceptable for the same customers who generate this much traffic." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: failure modes, placement and multi-region",
      blocks: [
        { t: "h", text: "Where does the limiter live?" },
        { t: "compare", title: "Placement options", items: [
          { name: "API gateway / edge proxy filter (chosen for most limits)", pros: ["Rejects early, before any backend work; one enforcement point; central rules.", "Language-agnostic for backends. Natural place for per-key and per-IP limits ([[api-gateway]])."], cons: ["The gateway becomes more critical; does not know business context (for example per-tenant plan) unless it can fetch it quickly.", "Cannot rate-limit internal service-to-service calls that bypass it."], useWhen: "Public API protection. Default." },
          { name: "Sidecar (service mesh)", pros: ["Covers service-to-service traffic uniformly; same code everywhere ([[service-mesh]])."], cons: ["Operational overhead of the mesh; one more hop in each pod."], useWhen: "Internal fairness and protecting shared dependencies." },
          { name: "Library inside each service", pros: ["Has full business context (plan, cost, user tier); no network hop for local limits."], cons: ["Re-implemented per language; upgrades require redeploys; inconsistent behaviour across services."], useWhen: "Fine-grained, context-heavy limits such as per-feature quotas." },
          { name: "Standalone limiter service over RPC", pros: ["Single implementation, scaled independently, many callers."], cons: ["Extra network hop (~1 ms) per check and one more service to keep available."], useWhen: "Many heterogeneous callers that cannot embed a library (this is Envoy's external rate-limit service model)." }
        ] },
        { t: "p", text: "A pragmatic layered answer: **edge limits at the gateway** (per IP, per API key, global emergency valves), **plan or quota limits in the service** that knows the tenant tier, and **concurrency limits at dependencies** (see bulkheads in [[circuit-breaker-bulkhead]]). Different layers protect different resources." },
        { t: "h", text: "Fail-open or fail-closed?" },
        { t: "p", text: "When Redis times out, should the gateway allow the request or reject it? There is no universal answer; it is a business decision per rule:" },
        { t: "table", head: ["Policy", "Behaviour on limiter failure", "Use for", "Risk"], rows: [
          ["Fail-open", "Allow, optionally under a local per-node fallback limit", "General API fairness, read endpoints, anything where downtime is worse than a temporary overload", "A real abuser or a runaway client gets through during the outage; backends may be overloaded (protect them with load shedding and circuit breakers)."],
          ["Fail-closed", "Reject (503 or 429)", "Login and OTP endpoints, SMS and email sends, paid third-party calls, anything where the limit prevents irreversible harm or large cost", "The limiter's outage becomes a product outage for those endpoints."],
          ["Degraded (recommended middle)", "Switch to a local in-memory limiter sized at limit divided by N nodes (or a stricter safe value)", "Most rules", "Approximate: uneven load balancing causes false rejects or over-admits. State the approximation."]
        ], caption: "Failure policy per rule. Defaults: fail-open with a local fallback for fairness rules, fail-closed for security and cost-critical rules." },
        { t: "list", ordered: false, items: [
          "**Timeouts:** 2 ms command timeout, no retries on checks (a retried check double-counts). Use a circuit breaker: after a burst of failures, skip Redis entirely for a few seconds and probe with a trickle ([[circuit-breaker-bulkhead]]).",
          "**Redis failover:** async replication means the last few milliseconds of writes can be lost when a replica is promoted; some buckets look fuller than they were. Users get a few extra tokens at most. Acceptable.",
          "**Redis restart or data loss:** all bucket state is gone, so every bucket reads as full. A brief 'amnesty' where everyone has a full budget; for abuse limits warm up by also keeping a short-lived local block-list.",
          "**Rules service down:** gateways keep serving with the last known rules (cached, with a long TTL), never with 'no rules'. A bad rule push is more dangerous than an outage, so roll out rules gradually and with shadow mode first ([[deployment-strategies]]).",
          "**Alerts:** limiter error rate, degraded flag rate, Redis p99, deny rate per rule. A sudden jump in rejections is either an attack or a bad rule."
        ] },
        { t: "h", text: "Multi-region" },
        { t: "p", text: "A global limit of 1,000 requests per second for a customer served from three regions poses a choice ([[multi-region-architecture]], [[cap-theorem]]). Cross-region Redis calls cost 50 to 150 ms, which blows the 2 ms budget, so a single global bucket checked on every request is out." },
        { t: "compare", title: "Global limit strategies", items: [
          { name: "Regional quotas (split the budget)", pros: ["Local decisions, no cross-region dependency, simple.", "Each region has an independent failure domain."], cons: ["A customer whose traffic is skewed to one region is limited below their global entitlement while other regions' quota goes unused.", "Needs a rebalancer that shifts quota as traffic patterns change."], useWhen: "Default. Allocate by recent share (for example 60/30/10) and rebalance every few seconds." },
          { name: "Async global sync (eventually consistent counters)", pros: ["Closer to the true global limit; regions share usage via periodic exchange of deltas (a CRDT-like counter, see [[crdts]]).", "Still local decisions."], cons: ["Overshoot bounded by sync interval x rate; more machinery."], useWhen: "High-value tenants with strict global limits and tolerance for small overshoot." },
          { name: "Home-region routing", pros: ["Each key has one home region that owns its bucket: exact."], cons: ["Cross-region latency for users outside their home region; home region outage affects them."], useWhen: "Low-volume keys with strict limits, such as login attempts per account." },
          { name: "Synchronous global store (Spanner-like)", pros: ["Strong global consistency."], cons: ["Tens to hundreds of milliseconds per check; too slow for per-request limits."], useWhen: "Daily quotas checked rarely, not per request." }
        ] },
        { t: "p", text: "State the pragmatic answer: **regional enforcement with budget splitting and asynchronous rebalancing**, accepting that a global limit may be exceeded by at most (sync interval x rate) and that a regional outage reduces a customer's total quota until the rebalancer reallocates. For security limits like login attempts, use home-region routing keyed by account so the count is exact." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale", "What breaks first", "Fix"], rows: [
          ["10x (3.5M decisions/s peak)", "Redis shard throughput and gateway-to-Redis connection counts", "Add shards (resharding is cheap since state is disposable: let buckets reset or migrate slots); connection pooling and pipelining per gateway; local deny cache and leasing for hot keys."],
          ["100x (35M decisions/s)", "Remote check per request is no longer economical", "Hierarchical limiting: coarse local token leases per gateway node, async sync to Redis, and per-region budgets. Use approximate counters for most keys; keep exact checks for security keys only."],
          ["Hot tenant", "One shard saturated by one key", "Sub-key splitting, local leasing, dedicated shard for known heavy tenants."],
          ["Rule explosion (per-user per-endpoint)", "Key cardinality and rule-evaluation CPU in the gateway", "Compile rules into a trie or hash lookup; evaluate only rules matching the route; cap descriptors per request."],
          ["Traffic from NAT or proxies sharing an IP", "IP-based limits block many legitimate users", "Prefer authenticated keys; use IP limits only as coarse safety valves and with generous values; combine IP with user-agent or device id carefully."]
        ], caption: "Scale and failure walk-through." },
        { t: "h", text: "Resharding the limiter" },
        { t: "p", text: "Because bucket state is disposable and self-healing (any missing bucket starts full, any stale bucket expires), the limiter reshards with little ceremony. Adding a shard moves hash slots. Redis Cluster's slot migration carries the keys across, but with simpler client-side sharding the keys that move just lose their state, giving affected callers a fresh budget once, and that is tolerable here. Contrast with a database where migration must preserve data. Use [[consistent-hashing]] or Redis Cluster slots to limit how many keys move, and move slots gradually to avoid a coordinated amnesty." },
        { t: "h", text: "Caching layers" },
        { t: "list", ordered: false, items: [
          "**Rules cache** in each gateway (seconds-old is fine).",
          "**Deny cache** keyed by subject with TTL equal to `retry_ms`.",
          "**Local lease cache** for hot keys.",
          "**Key-to-shard routing table** inside the Redis client (refreshed on MOVED responses)."
        ] },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "The limiter is deliberately an **eventually consistent, availability-first** system: decisions are exact on the owning shard, approximate across shards, regions, failovers and leases. We choose AP behaviour on the request path ([[pacelc]]: favour latency over consistency) and CP behaviour only for the rules store, where a wrong write can block all customers. If an interviewer asks 'how exact is it?', answer with the error sources: sliding-window estimation error, lease granularity, failover loss and sync interval." },
        { t: "h", text: "Security of the limiter itself" },
        { t: "p", text: "Key construction must be unforgeable: derive the key from authenticated identity, not from a client-supplied header an attacker can rotate (`X-User-Id`). For IP limits behind proxies, take the client IP from the trusted hop in `X-Forwarded-For`, not the leftmost value. A request flood from millions of distinct IPs defeats per-IP limits, which is why they are paired with global valves and upstream DDoS protection. Cap key cardinality: attackers who vary a key component create millions of buckets (a memory attack); the TTL on idle buckets bounds it, and per-tenant limits on distinct keys add protection." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not", "When it wins"], rows: [
          ["Per-server in-memory limits only", "Effective global limit becomes N times larger and depends on load balancer distribution.", "Protecting a single node's resources; fallback mode."],
          ["Sliding window log everywhere", "Memory proportional to the limit per key; heavy at 10k per minute.", "Tiny limits needing exactness and audit (5 password resets per day)."],
          ["Fixed window counter everywhere", "2x burst at boundaries.", "Coarse daily quotas where boundary bursts do not matter."],
          ["Distributed lock around read-modify-write", "Several round trips, failure modes, destroys latency budget.", "Never, for rate limiting."],
          ["Queueing excess requests instead of rejecting (traffic shaping)", "Adds latency and memory for queues; clients time out anyway; queues amplify overload.", "Backend protection for batch or background work where delay is acceptable ([[message-queues]])."],
          ["Strong global consistency across regions", "Cross-region RTT breaks the 2 ms budget.", "Rare, low-frequency quota checks."],
          ["Central limiter service called over RPC from every service", "Extra hop and shared fate; the gateway filter avoids it for edge limits.", "Many languages and no common gateway."],
          ["Fail-closed everywhere", "Limiter outage becomes a total outage.", "Security-critical endpoints only."],
          ["Adaptive limits (AIMD, load-based) instead of static", "Harder to explain to customers; needs feedback signals.", "Internal overload protection where capacity is dynamic ([[timeouts-load-shedding]], [[auto-scaling]])."]
        ], caption: "What we rejected and when it would win." },
        { t: "p", text: "The through-line: **a rate limiter is a fairness and protection device, not a ledger.** Spend precision only where harm is irreversible; otherwise buy latency and availability with approximation." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. Two gateway nodes check the same key at the same instant. How do you prevent both being allowed over the limit?" },
        { t: "p", text: "The check-and-update runs as one Lua script on the shard that owns the key. Redis executes scripts serially, so the second call sees the state left by the first. Without it (GET then SET) both read 99 and both pass. WATCH/MULTI works but retries under contention; locks cost too many round trips." },
        { t: "h", text: "2. Redis goes down. What happens to my API?" },
        { t: "p", text: "The client has a 2 ms timeout and a circuit breaker. For fail-open rules the gateway uses a local in-memory bucket sized limit / N and flags the decision degraded; for fail-closed rules (login, OTP) it rejects with 503. Redis has replicas in other AZs so most outages are a failover of a few seconds. Backends are protected by load shedding if a runaway client gets through during that window." },
        { t: "h", text: "3. How do you roll out a new rate limit safely?" },
        { t: "p", text: "Shadow mode first: evaluate and log the decision without enforcing; compare blocked-would-be volume against expectations; then enforce for 1% of keys or one region; watch error budgets and support tickets; ramp. Keep an instant override (a per-rule kill switch) and version rules so you can roll back." },
        { t: "h", text: "4. A customer has 10,000 machines behind one API key. How do you handle it?" },
        { t: "p", text: "The key is a single bucket, so one shard sees the whole load. Use token leasing so each gateway pulls batches instead of calling per request, and if the volume still saturates a shard, split into sub-buckets. Also talk to the customer: enterprise plans get higher limits and dedicated sub-keys per service account." },
        { t: "h", text: "5. How do you rate limit by IP when many users share an IP?" },
        { t: "p", text: "Do not use IP as the only dimension. Authenticated endpoints should key on user or API key. For anonymous endpoints use generous IP limits as a coarse valve, combined with other signals (device id, ASN reputation), and consider proof-of-work or CAPTCHA when a shared IP trips the limit instead of a hard block." },
        { t: "h", text: "6. How is the limit enforced across regions?" },
        { t: "p", text: "Regional enforcement with the global budget split by observed traffic share and rebalanced asynchronously; overshoot is bounded by sync interval times rate. Strict limits (login attempts) use a home region per account. A synchronous cross-region counter would add 50 to 150 ms per request, which the latency budget cannot afford." },
        { t: "h", text: "7. How would you rate limit by cost (for example expensive queries) rather than count?" },
        { t: "p", text: "Pass a `cost` into the token bucket script: a search costs 5 tokens, a read costs 1. For costs only known after execution (query time), charge an estimate up front and settle the difference afterwards (a refund or an extra debit), or use a concurrency limit on in-flight expensive calls instead." },
        { t: "h", text: "8. What metrics prove the limiter is healthy?" },
        { t: "p", text: "Decision latency p50/p99 and Redis error and timeout rate; fraction of decisions in degraded mode; deny rate per rule and per top-N key; shard CPU skew (hot shard indicator); rule version skew across gateway nodes; and shadow-vs-enforce deltas during rollout. Alert on sudden changes in deny rate in either direction ([[observability]], [[slo-sla-sli]])." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Scope", "Says 'limit requests per user'.", "Clarifies keys, hard vs soft limits, placement, failure policy and regions before designing."],
          ["Algorithms", "Names token bucket and fixed window.", "Compares five with memory and burst behaviour, quantifies the fixed-window 2x boundary burst, states the token-bucket bound B + rT, and picks per use case."],
          ["Concurrency", "Uses Redis INCR or a GET/SET pair.", "Identifies the check-then-act race, uses a Lua script for one atomic round trip, uses Redis TIME for a single clock, hash tags for multi-key rules."],
          ["Estimation", "Gives a QPS number.", "Derives ops/s per shard and shows state is 3 GB, so the constraint is throughput and latency, not memory."],
          ["Failure", "'Redis has replicas.'", "Chooses fail-open or closed per rule, adds a breaker and local fallback, explains amnesia on failover and a safe rules rollout."],
          ["Scale", "Adds more Redis.", "Local deny cache, token leasing, sub-key splitting for hot tenants, regional budget splitting."],
          ["Placement", "Gateway only.", "Layers: edge limits, service-level plan limits, dependency bulkheads, each with its purpose."],
          ["Client behaviour", "Returns 429.", "Includes Retry-After and RateLimit headers, advises backoff with jitter, and explains why retries make overload worse."]
        ], caption: "Calibration for the distributed rate limiter." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "A read-then-write sequence against Redis with no atomicity, or a lock around every check.",
          "Counting per server and calling it a global limit.",
          "Taking `now` from the application servers' clocks.",
          "No answer to 'what if the limiter is down?', or a blanket fail-closed that couples the API's availability to Redis.",
          "Retrying a failed check call, which double-charges.",
          "Trusting a client-supplied header as the rate-limit key.",
          "Synchronous cross-region calls on the request path.",
          "Quoting exactness the design cannot deliver (sliding-window counters, leases and failovers are all approximations; say so)."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "A limiter filter in the gateway looks up the matching rules from a local cache, rejects early from a local deny cache, and otherwise makes one atomic Lua call to a sharded Redis Cluster that refills and takes from a token bucket using Redis TIME. Bucket keys carry hash tags, TTL equals time-to-full, and state is disposable. On Redis timeouts a breaker applies a per-rule failure policy: local fallback and fail-open for fairness rules, fail-closed for security and cost rules. Hot keys use token leasing or sub-keys; multi-region uses budget splitting. Rules are versioned, shadow-tested and rolled out gradually." }
      ]
    }
  ],
  takeaways: [
    "The limiter is on the critical path of every request: budget about 2 ms, make it one round trip, and decide explicitly what happens when it fails.",
    "The classic bug is check-then-act: two nodes read 99 and both allow. Make the read-modify-write atomic with a Redis Lua script on the shard that owns the key.",
    "Token bucket is the default for APIs (rate plus burst, supports variable cost, 2 values per key); sliding window counter suits simple per-minute counts; fixed windows allow a 2x burst at the boundary.",
    "State is tiny (3 GB for 30 million buckets) but operations are large (350k/s peak), so shard by limiting key for throughput and set TTL equal to time-to-full so expired state equals fresh state.",
    "Use Redis TIME inside the script so all callers share one clock; never trust each gateway's clock for refill math.",
    "Fail-open versus fail-closed is a per-rule business decision: open with a local fallback for fairness, closed for login, OTP, SMS and other cost-critical endpoints.",
    "Cut load and tame hot keys with a local deny cache (honour retry_ms), token leasing, and sub-key splitting; across regions split the budget and rebalance asynchronously rather than calling a global counter per request.",
    "Return 429 with Retry-After and RateLimit headers, never retry check calls, derive keys from authenticated identity, and roll out new rules through shadow mode."
  ],
  interviewQuestions: [
    { q: "Design a distributed rate limiter for an API with hundreds of gateway nodes.", level: "SDE-2", hint: "Algorithm, atomic shared state, failure policy.", answer: ["Clarify keys, hard vs soft limits, placement and regions; estimate ~350k decisions/s peak and ~3 GB of state.", "Token bucket per key in sharded Redis, one Lua call per decision, Redis TIME as the clock, hash tags for multiple rules.", "Local deny cache and token leasing to cut Redis calls; rules service with versioning and shadow mode.", "Failure: timeout plus circuit breaker, local fallback, fail-open or fail-closed per rule.", "Multi-region: split budgets and rebalance asynchronously."] },
    { q: "Why does GET-then-SET against Redis break a rate limiter, and how do you fix it?", level: "SDE-2", hint: "Think of two concurrent requests with the count at 99.", answer: ["Both nodes read 99, both write 100, so 101 requests pass: a lost update that worsens with concurrency.", "Fix with a Lua script, which Redis executes atomically in one round trip, or INCR for pure counters.", "Locks and WATCH/MULTI cost extra round trips or retries and hurt latency.", "In Redis Cluster all keys in the script must share a slot, so use hash tags."] },
    { q: "Compare token bucket, leaky bucket, fixed window and sliding window counter.", level: "SDE-2", hint: "Memory, burst behaviour, boundary accuracy.", answer: ["Fixed window: 1 integer, cheap, 2x burst across the boundary.", "Sliding window counter: 2 integers, weighted estimate, close to exact if traffic is even within the window.", "Token bucket: rate plus capacity, allows controlled bursts, bound B + rT, variable cost.", "Leaky bucket: constant output rate, protects fixed-rate downstreams; as a queue adds latency.", "Pick token bucket for APIs, sliding window counter for login-style limits."] },
    { q: "What happens when the rate limiter's Redis is down? Should you fail open or closed?", level: "SDE-2", hint: "It depends on the rule.", answer: ["Per-rule policy: fairness limits fail open with a per-node fallback bucket (limit / N); security and cost limits (login, OTP, SMS) fail closed.", "Use short timeouts and a breaker so a slow Redis does not slow every request; do not retry checks (they double-count).", "Protect backends with load shedding if abusers get through; alert on degraded decisions.", "Replicas and multi-AZ reduce how often this happens; failover can reset some buckets, which is acceptable."] },
    { q: "One customer sends 200,000 requests per second with a single API key. How do you protect the system?", level: "SDE-2", hint: "A single key maps to a single shard.", answer: ["Local deny cache returns 429 for the blocked period with zero Redis calls.", "Token leasing lets each gateway take a batch of tokens and serve locally.", "If needed split the key into K sub-buckets with 1/K of the limit each; accept approximation.", "Upstream DDoS protection and an override to block the key immediately."] },
    { q: "How do you enforce a global per-customer limit across three regions?", level: "SDE-2", hint: "Cross-region latency versus exactness.", answer: ["A synchronous global counter adds 50 to 150 ms per request, which breaks the latency budget.", "Split the budget across regions by recent share, enforce locally, rebalance every few seconds.", "Alternatively, asynchronously exchange counter deltas; overshoot is bounded by sync interval x rate.", "For strict limits like login attempts, route to a home region per account for an exact count."] }
  ],
  quiz: [
    { q: "Your rate limiter allows 101 requests when the limit is 100, but only under high concurrency. The code does HGET tokens, subtracts in the gateway, then HSET. What is the right fix?", options: ["Add a retry loop that re-reads after writing", "Move the read-modify-write into a single Lua script executed on the shard", "Use a longer TTL on the key", "Add a second Redis replica and read from it"], answer: 1, explain: "The gap between read and write is a lost-update race. A Lua script is executed atomically by Redis in one round trip. Retry loops do not remove the window, TTL is unrelated, and reading from replicas makes staleness worse." },
    { q: "A client sends 100 requests at 12:00:59 and 100 at 12:01:00. The limit is 100 per minute with fixed windows. What happens?", options: ["The second batch is rejected because the first minute already used the budget", "Both batches pass, so 200 requests arrive in about two seconds", "Both batches are rejected as bursty", "Only 50 of each batch pass"], answer: 1, explain: "Fixed windows reset at the boundary, so each window sees only 100 requests. This 2x boundary burst is the main weakness; sliding window counter or token bucket smooth it." },
    { q: "Your rate limiter protects POST /login and POST /orders. Redis becomes unreachable. Which policy is most defensible?", options: ["Fail open for both so users are never blocked", "Fail closed for both to be safe", "Fail open with a local per-node fallback for /orders; fail closed for /login", "Retry each check three times and then fail open"], answer: 2, explain: "Choose per rule: login protects against credential stuffing, where being open invites harm, while orders fairness can degrade gracefully. Blanket policies are either unsafe or couple availability to Redis; retrying checks adds latency and double-counts." },
    { q: "Each gateway node uses its own system clock to compute token refill in the Lua call argument. What problem can appear?", options: ["Lua cannot accept timestamps", "Clock skew between nodes makes refill uneven so a node with a fast clock grants extra tokens", "Redis rejects timestamps older than 1 second", "Tokens cannot refill at all"], answer: 1, explain: "Skew across machines means the same bucket sees inconsistent elapsed times. Using Redis TIME inside the script gives a single clock per shard." },
    { q: "A single API key generates 150,000 limiter checks per second and the shard holding it slows down all other keys. What is the best first mitigation?", options: ["Add more shards", "Increase Redis memory", "Switch from token bucket to fixed window", "Local deny cache plus token leasing in the gateways to cut calls for that key"], answer: 3, explain: "One key maps to exactly one shard, so adding shards or memory does not relieve it, and changing the algorithm does not reduce the number of calls. A local deny cache and token leasing cut the calls reaching that shard." },
    { q: "Why should a rate-limit check call to Redis not be retried automatically after a timeout?", options: ["Redis does not support retries", "The first attempt may have already consumed tokens, so a retry double-charges and the added latency hurts every request", "Retries cause cluster slot migrations", "Lua scripts cannot be run twice"], answer: 1, explain: "A timeout does not tell you whether the script ran. Retrying can double-count, and the extra wait defeats the latency budget. Prefer a single attempt with a circuit breaker and a failure policy." },
    { q: "A global limit of 1,000 requests per second must hold for a customer in three regions. Which design keeps the p99 limiter latency under 2 ms?", options: ["One Redis in us-east checked synchronously by all regions", "Per-region budgets (for example 600/300/100) enforced locally and rebalanced asynchronously", "Distributed locks across all regions on every request", "Checking all three regional Redis clusters in parallel on each request"], answer: 1, explain: "Cross-region round trips take tens to hundreds of milliseconds. Local enforcement with asynchronous rebalancing keeps decisions local; the price is bounded overshoot or underuse." }
  ],
  flashcards: [
    { front: "Token bucket worst-case bound over a time T?", back: "Capacity B plus rate r times T: B + rT. With B=20 and r=100/min, any 60 seconds admits at most 120 requests." },
    { front: "Why use a Lua script for the limiter?", back: "Redis runs it atomically on one thread, so refill, compare and decrement happen in one round trip with no interleaving between gateway nodes." },
    { front: "What is the fixed window boundary problem?", back: "A client can send the full limit at the end of one window and again at the start of the next, getting up to 2x the limit in a short span." },
    { front: "Sliding window counter formula?", back: "estimate = previous_count x (1 - elapsed_fraction_of_current_window) + current_count. Approximate because it assumes even spread in the previous window." },
    { front: "What should the Redis key TTL be for a token bucket?", back: "Time to full, capacity / rate. An idle bucket that would be full is equal to a fresh one, so expiry loses nothing." },
    { front: "Fail-open vs fail-closed examples?", back: "Fail open for general API fairness limits (with local fallback); fail closed for login, OTP and SMS sends where abuse causes irreversible harm or cost." },
    { front: "Why use Redis TIME inside the script?", back: "To use one clock per shard instead of many skewed gateway clocks, and to clamp negative elapsed time." },
    { front: "What is token leasing?", back: "A gateway takes a batch of tokens for a key from Redis and serves requests locally from it, cutting Redis calls for hot keys at the cost of overshoot up to one lease per node." },
    { front: "Why add a local deny cache?", back: "After a rejection with retry_ms, the gateway can reject that key locally until then with no Redis call, neutralising tight retry loops." },
    { front: "How do you enforce a global limit across regions?", back: "Split the budget by traffic share, enforce locally, rebalance asynchronously (bounded overshoot); use home-region routing for strict limits such as login." },
    { front: "429 vs 503?", back: "429 means this client exceeded its own quota and should back off (with Retry-After); 503 means the server is overloaded or unavailable regardless of the client." }
  ],
  resources: [
    { title: "Stripe: Scaling your API with rate limiters", url: "https://stripe.com/blog/rate-limiters", type: "article", author: "Stripe", why: "Real production layers: request rate limiter, concurrent request limiter, fleet load shedder and worker utilization shedder, built on Redis.", free: true },
    { title: "Cloudflare: Counting things, a lot of different things", url: "https://blog.cloudflare.com/counting-things-a-lot-of-different-things/", type: "article", author: "Cloudflare", why: "The sliding window counter at massive scale, with its accuracy trade-off and the cost of exact counting.", free: true },
    { title: "Figma: An alternative approach to rate limiting", url: "https://www.figma.com/blog/an-alternative-approach-to-rate-limiting/", type: "article", author: "Figma", why: "A candid look at moving beyond fixed windows and the engineering trade-offs in a Redis-based limiter.", free: true },
    { title: "Redis: scripting with Lua (EVAL intro)", url: "https://redis.io/docs/latest/develop/interact/programmability/eval-intro/", type: "docs", author: "Redis", why: "The atomicity guarantees and rules (key declaration, cluster behaviour) behind the Lua-based limiter.", free: true },
    { title: "Envoy ratelimit service", url: "https://github.com/envoyproxy/ratelimit", type: "repo", author: "Envoy Proxy", why: "A real open-source external rate-limit service with descriptors, domains and Redis backing; compare its API with the one designed here.", free: true }
  ],
  viz: ["rate-limiter-algos"]
});
