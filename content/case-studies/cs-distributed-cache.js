SDH.addTopic({
  id: "cs-distributed-cache",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Distributed Cache",
  subtitle: "Serve ten million lookups a second from memory spread over a fleet, keep a single hot key or a dead node from taking down the database behind it, and grow without a cold-cache stampede.",
  level: 3,
  minutes: 55,
  importance: 3,
  tags: ["distributed-cache", "redis", "memcached", "consistent-hashing", "hash-slots", "eviction", "hot-keys", "thundering-herd"],
  prereqs: ["caching-fundamentals", "consistent-hashing", "replication", "cache-eviction"],
  related: ["distributed-cache", "cache-strategies", "cache-pitfalls", "sharding-partitioning", "resharding-hotspots", "failure-detection", "gossip-protocol", "leader-election", "multi-tenancy", "cs-key-value-store", "cs-rate-limiter", "lld-lru-cache", "replication-lag-patterns", "probabilistic-structures", "cap-theorem", "cs-url-shortener"],
  summary: "A distributed cache keeps hot data in memory across many nodes to cut latency and protect the database. The design covers key partitioning (virtual nodes or hash slots), client versus proxy routing, asynchronous replication and failover, eviction, hot keys, rebalancing without a miss storm, optional persistence, consistency with the database, stampede protection, tenant quotas and monitoring.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "A product page that needs twenty database queries takes 200 milliseconds and melts the database at peak. Most of that data changes rarely and is read constantly. Put it in memory close to the application and reads take under a millisecond, while the database serves a fraction of the traffic. One server's memory and network are not enough, so we need a **cluster** that behaves like one large, fast hash map." },
        { t: "p", text: "We are designing the cache service itself: something like Redis Cluster or a Memcached fleet with a routing layer. The clients are application servers. Cache semantics matter from the start: it may lose data at any time, and the database remains the source of truth ([[caching-fundamentals]]). The hard questions are what happens when a node dies, when one key is absurdly popular, when you add capacity, and when the cache and database disagree. The concept page [[distributed-cache]] explains how Redis and Memcached work as tools; here we build one." },
        { t: "callout", kind: "interview", title: "Set the contract", text: "Say up front: 'It is a cache, not a database. It can drop entries, replication is asynchronous, and we accept stale reads for a bounded time. If the interviewer wants a durable, strongly consistent store, that is a different design ([[cs-key-value-store]]).' This avoids designing Dynamo by accident." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "`get`, `set` with TTL, `delete`, atomic `incr`, `set-if-absent`, multi-get", "Covers read-through caching, counters and locks-lite"],
          ["Functional", "Values up to 1 MB (typical 1 KB); string keys up to 250 bytes", "Bounds memory and network"],
          ["Functional", "Eviction when memory is full (LRU/LFU) and expiry by TTL", "Cache behaviour"],
          ["Functional", "Add or remove nodes online", "Elasticity and maintenance"],
          ["Non-functional", "10M operations/s peak, 90% reads", "Sizing"],
          ["Non-functional", "p99 latency under 2 ms within a zone", "It is on every request's path"],
          ["Non-functional", "High availability: a node failure should not take down the cache or stampede the database", "The cache protects the database"],
          ["Non-functional", "Horizontal scale to terabytes of data", "Growth"],
          ["Non-functional", "Multi-tenant with isolation and quotas", "Shared platform"],
          ["Non-functional", "Bounded staleness; no strong consistency promise", "Explicit trade-off"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Rich data structures (sorted sets, streams) and scripting; mention Redis offers them.",
          "Cross-region strong consistency.",
          "Using the cache as the system of record or as a message broker.",
          "Query result invalidation logic inside the application (we give the mechanisms)."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Is it a general-purpose service for many teams, or one application's cache? (Multi-tenancy.)",
          "How stale can data be, and can the application invalidate on write?",
          "What is the cost of a cache miss? A cheap primary-key lookup or an expensive aggregation? (Stampede severity.)",
          "Do we need persistence for warm restarts?",
          "What read/write ratio and value sizes?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10 million ops/s** peak, **90% reads**; **1 billion** live keys; average key **100 bytes**, value **1 KB**, plus about **100 bytes** of per-entry overhead; a single-threaded cache process sustains about **100,000 ops/s** (conservative); replication factor **2** (one primary, one replica); **8 cache processes per host**; hit ratio target **95%**." },
        { t: "calc", title: "Distributed cache: memory, shards, hosts, database load", lines: [
          { label: "Bytes per entry", expr: "100 (key) + 1,000 (value) + 100 (overhead)", result: "1,200 B" },
          { label: "Data set", expr: "1e9 x 1,200 B", result: "1.2 TB" },
          { label: "With one replica", expr: "1.2 TB x 2", result: "2.4 TB of RAM" },
          { label: "Shards needed for memory (48 GB usable each)", expr: "1.2 TB / 48 GB", result: "25 shards" },
          { label: "Shards needed for throughput", expr: "1e7 ops/s / 1e5 per process", result: "100 shards (binding constraint)" },
          { label: "Choose shard count with headroom", expr: "power of two >= 100", result: "128 primaries, 128 replicas" },
          { label: "Data per primary", expr: "1.2 TB / 128", result: "~9.4 GB" },
          { label: "Hosts", expr: "256 processes / 8 per host", result: "32 hosts" },
          { label: "Memory per host", expr: "8 x 9.4 GB", result: "~75 GB (needs 128 GB hosts)" },
          { label: "Client bandwidth at peak", expr: "1e7 x ~1.1 KB", result: "~11 GB/s = 88 Gbps across the fleet" },
          { label: "Per-host bandwidth", expr: "88 Gbps / 32", result: "~2.8 Gbps (10-25 GbE is fine)" },
          { label: "Database reads at 95% hit", expr: "9e6 reads/s x 5%", result: "450,000 reads/s reach the database" },
          { label: "Database reads at 99% hit", expr: "9e6 x 1%", result: "90,000 reads/s" },
          { label: "Extra database load from losing one of 128 shards", expr: "9e6 x 1/128, and hit ratio drops from 95% to 0% for those keys", result: "~70,000 reads/s of new misses" }
        ], note: "Throughput, not memory, sets the shard count here. Place each replica on a different host from its primary, or one host failure takes both. Hit ratio is the most sensitive number in the system: each percentage point is 90,000 database reads per second, and a 4 point drop is the difference between a healthy database and an outage." },
        { t: "viz", id: "estimation-calculator", caption: "Change value size or QPS and watch whether memory or throughput becomes the binding constraint." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**128 shards** give room to grow and keep each shard small (about 9 GB), so failover and resync are fast.",
          "**The database must survive a partial cache failure.** Losing a shard without a replica sends about 70,000 extra reads/s to the database; replicas exist for that reason.",
          "**Single-threaded processes keep commands atomic without locks**, so we scale by running more processes rather than more threads (or use a multithreaded design such as Memcached).",
          "**Network and connections** matter at 10M ops/s: pipelining, connection pooling and binary protocol.",
          "**Monitor hit ratio as an SLI**, not just latency."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "A compact binary or text protocol over long-lived TCP connections; HTTP would add overhead many times larger than the work itself." },
        { t: "code", lang: "text", code: `GET key                              -> value | nil
SET key value [EX seconds] [NX|XX]   -> OK | nil          # NX = only if absent
DEL key [key ...]                    -> number removed
INCR key [by]                        -> new value         # atomic on the owning shard
MGET k1 k2 k3                        -> [v1, nil, v3]
TTL key                              -> seconds remaining
CAS key value version                -> OK | STALE        # compare-and-set using a version token
SCAN cursor [MATCH tenant:*] COUNT n -> (next_cursor, keys)   # never KEYS * in production

Errors: -MOVED 8712 10.0.3.9:6379   (slot lives elsewhere now; update your map)
        -ASK 8712 10.0.3.9:6379     (slot is migrating; ask the target once)
        -OOM / -QUOTA tenant limit exceeded`, caption: "MOVED and ASK redirects are how a smart client learns that the routing table changed, the pattern Redis Cluster uses." },
        { t: "list", ordered: false, items: [
          "**Multi-get** across shards is split by the client or proxy and sent in parallel; latency is the slowest shard, so very large batches are worse, not better (the *multiget hole*: adding servers can raise fan-out without reducing per-request work).",
          "**Hash tags** such as `user:{42}:cart` and `user:{42}:prefs` force related keys onto one slot so multi-key atomic operations work; overuse creates hot shards.",
          "**Auth and tenancy**: each client authenticates with a tenant credential; keys are namespaced `tenant:...` and quotas apply per namespace.",
          "**Idempotency**: `GET`, `SET` and `DEL` are safe to retry; `INCR` is not, so a timed-out increment may or may not have applied. Say this and use a request id if counts matter ([[idempotency-exactly-once]])."
        ] },
        { t: "h", text: "Admin API" },
        { t: "p", text: "`AddNode`, `RemoveNode`, `Rebalance`, `Failover`, `SetQuota(tenant, max_bytes, max_ops)`, `GetStats`. These are low-rate operations through a control plane, never on the data path." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "Inside one node, the cache is a hash table plus the bookkeeping for expiry and eviction. Everything is in RAM." },
        { t: "list", ordered: false, items: [
          "**Hash table**: key to entry `{value pointer, expiry, access metadata, version}`. Incremental rehashing avoids a long pause when it resizes.",
          "**Expiry**: lazy (check on access) plus active sampling of keys with TTLs, so dead entries do not sit forever. A timing wheel is an alternative.",
          "**Memory allocator**: slab classes (Memcached) reduce fragmentation by allocating fixed chunk sizes, at the cost of some internal waste; general allocators (jemalloc in Redis) need monitoring of the fragmentation ratio.",
          "**Version per entry**: used for compare-and-set and for dropping stale writes."
        ] },
        { t: "h", text: "Eviction" },
        { t: "compare", title: "Eviction policy when memory is full", items: [
          { name: "Exact LRU (linked list)", pros: ["Simple, evicts the least recently used"], cons: ["Two pointers per entry and list updates on every read contend in multithreaded caches"], useWhen: "Single-threaded or small caches ([[lld-lru-cache]])." },
          { name: "Approximate LRU (sampling)", pros: ["Sample a few random keys (Redis defaults to 5) and evict the oldest; near-LRU behaviour with tiny memory overhead"], cons: ["Occasionally evicts a warm key"], useWhen: "Our default." },
          { name: "LFU (frequency with decay)", pros: ["Keeps popular keys during a scan of one-off keys"], cons: ["Needs a counter with decay; slow to forget formerly popular keys"], useWhen: "Skewed, scan-heavy workloads." },
          { name: "TTL-based only (volatile-ttl)", pros: ["Predictable"], cons: ["Fails when keys have no TTL"], useWhen: "All entries have TTL and freshness dominates." }
        ] },
        { t: "p", text: "Run with `maxmemory` set **below** physical memory. Leave room for replication buffers, fragmentation and fork-based snapshots, or the kernel will swap or kill the process, which is far worse than evicting. See [[cache-eviction]] for the policies." },
        { t: "viz", id: "cache-eviction", caption: "Run a scan of one-off keys against LRU and LFU and watch which one keeps the hot set." },
        { t: "h", text: "Partitioning keys" },
        { t: "compare", title: "Mapping keys to nodes", items: [
          { name: "`hash(key) mod N`", pros: ["Trivial"], cons: ["Changing N remaps almost every key: a cache-wide miss storm"], useWhen: "Never for an elastic cache." },
          { name: "Consistent hashing with virtual nodes", pros: ["Adding or removing a node moves about 1/N of keys", "Virtual nodes smooth the distribution and let bigger hosts take more"], cons: ["Membership must be agreed by all routers, or two clients write the same key to different nodes"], useWhen: "Client-side routing, Memcached fleets ([[consistent-hashing]])." },
          { name: "Fixed hash slots with an explicit slot map (chosen)", pros: ["16,384 slots, `CRC16(key) mod 16384`; slots are assigned to primaries and can be moved one by one", "Easy to reason about, migrate gradually and rebalance by load"], cons: ["The map must be distributed and versioned"], useWhen: "Managed clusters (Redis Cluster)." }
        ] },
        { t: "viz", id: "consistent-hashing", caption: "Add a node and see how few keys move, then turn virtual nodes down and watch the load become lopsided." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: a cache on one server", text: "A hash map with TTL. Fast, but limited by one machine's memory and throughput, and a restart empties it." },
          { title: "Version 1: shard across nodes", text: "Clients hash keys to nodes. Capacity and throughput scale. A node failure loses its share and sends misses to the database." },
          { title: "Version 2: replicas and failover", text: "Each shard has a replica; a failure detector promotes it. Memory doubles, outages shrink to seconds." },
          { title: "Version 3: a control plane", text: "Configuration (slot map) and membership managed centrally or by gossip, so routing changes are consistent." },
          { title: "Version 4: proxy or smart client", text: "Decide where routing logic lives." },
          { title: "Version 5: protection layers", text: "Local near-caches for hot keys, request coalescing, leases, quotas and monitoring." }
        ] },
        { t: "diagram", dir: "LR", caption: "A sharded, replicated cache with a proxy tier and a control plane.", nodes: [
          { id: "app", label: "Application servers", kind: "client", sub: "near-cache, single-flight" },
          { id: "px", label: "Cache proxy (optional)", kind: "gateway", sub: "routing, pooling, quotas" },
          { id: "p1", label: "Primary shard 1", kind: "cache" },
          { id: "r1", label: "Replica 1", kind: "cache" },
          { id: "p2", label: "Primary shard 2..128", kind: "cache" },
          { id: "r2", label: "Replicas 2..128", kind: "cache" },
          { id: "cp", label: "Control plane", kind: "service", sub: "slot map, failover" },
          { id: "db", label: "Database", kind: "db", sub: "source of truth" },
          { id: "inv", label: "Invalidation stream", kind: "stream", sub: "CDC from DB" },
          { id: "mon", label: "Metrics", kind: "external" }
        ], edges: [
          { from: "app", to: "px", label: "get/set" },
          { from: "px", to: "p1", label: "by slot" },
          { from: "px", to: "p2" },
          { from: "p1", to: "r1", label: "async replicate", dashed: true },
          { from: "p2", to: "r2", label: "async replicate", dashed: true },
          { from: "cp", to: "px", label: "slot map", dashed: true },
          { from: "cp", to: "p1", label: "health, promote", dashed: true },
          { from: "app", to: "db", label: "on miss" },
          { from: "db", to: "inv", label: "changes", dashed: true },
          { from: "inv", to: "px", label: "delete keys", dashed: true },
          { from: "p1", to: "mon", label: "hit ratio, memory", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: a cache-aside read with coalescing" },
        { t: "sequence", caption: "A miss is served once, even when many requests arrive together.", actors: [{ id: "a", label: "App instance" }, { id: "c", label: "Cache shard" }, { id: "d", label: "Database" }], steps: [
          { from: "a", to: "c", text: "GET product:88" },
          { from: "c", to: "a", text: "nil (miss) plus lease token L1", note: "First miss gets the lease; others get a short 'wait and retry' or stale value", dashed: true },
          { from: "a", to: "d", text: "SELECT ... WHERE id = 88" },
          { from: "d", to: "a", text: "row (version 14)", dashed: true },
          { from: "a", to: "c", text: "SET product:88 value EX 300+jitter, lease L1, version 14" },
          { from: "c", to: "c", text: "Accept only if lease L1 is still valid (no delete since the miss)", note: "A concurrent delete invalidates the lease, so a stale fill is rejected" },
          { from: "c", to: "a", text: "OK", dashed: true }
        ] },
        { t: "h", text: "Core flow 2: failover" },
        { t: "sequence", caption: "Primary dies; the replica is promoted and clients learn the new map.", actors: [{ id: "cp", label: "Control plane" }, { id: "p", label: "Primary 7" }, { id: "r", label: "Replica 7" }, { id: "x", label: "Proxy / client" }], steps: [
          { from: "cp", to: "p", text: "Heartbeats fail for N seconds", note: "Require agreement from several monitors to avoid false failover" },
          { from: "cp", to: "r", text: "Promote; bump config epoch" },
          { from: "cp", to: "x", text: "New slot map: slots of shard 7 -> Replica 7", dashed: true },
          { from: "x", to: "r", text: "Requests resume (some recent writes may be missing)", note: "Async replication loses the last few ms of writes; acceptable for a cache" },
          { from: "p", to: "cp", text: "Recovers later, rejoins as replica and resyncs", dashed: true }
        ] },
        { t: "p", text: "**Narrative.** Reads go to the shard that owns the key. On a miss the application (or the cache, for read-through) loads from the database and fills. Writes update the database first, then delete the cached key, with a CDC-driven invalidation stream as a safety net ([[change-data-capture]]). The control plane only changes maps; it is never on the request path." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: routing, replication, failover and rebalancing",
      blocks: [
        { t: "h", text: "Where does routing logic live?" },
        { t: "compare", title: "Client-side versus proxy routing", items: [
          { name: "Smart client (knows the slot map)", pros: ["One network hop: lowest latency", "No extra tier to scale"], cons: ["Every language needs a good client; map changes must reach thousands of processes", "Each app process opens connections to every shard: connection explosion (1,000 app servers x 128 shards)"], useWhen: "Few languages, latency critical (Redis Cluster clients, Memcached client libs)." },
          { name: "Proxy tier (twemproxy, mcrouter, Envoy)", pros: ["Apps speak a simple protocol; connections are multiplexed; central place for quotas, failover, shadow traffic"], cons: ["Extra hop (about 0.2-0.5 ms) and a tier to run and scale"], useWhen: "Large, polyglot organisations; Facebook's mcrouter is the well-known example." },
          { name: "Server-side redirection", pros: ["Any node accepts and redirects (MOVED/ASK)"], cons: ["Extra round trip until the client learns"], useWhen: "Combined with smart clients as the correction mechanism." }
        ] },
        { t: "p", text: "**Decision:** smart clients in the latency-critical service, and a proxy for the rest of the company. The proxy can run as a sidecar on the application host, which keeps the hop local." },
        { t: "h", text: "Replication" },
        { t: "p", text: "**Asynchronous** primary-to-replica streaming: the primary replies before replicas confirm. This keeps writes fast, and it means a failover may lose the last few milliseconds of writes. For a cache that is fine: the entry will be refetched or may be slightly stale until TTL ([[replication]], [[replication-lag-patterns]]). Synchronous replication would add a round trip to every write for a guarantee nobody needs. Redis offers `WAIT` for callers that want to check replica acknowledgement, which reduces but does not eliminate loss." },
        { t: "h", text: "Failure detection and split brain" },
        { t: "p", text: "A node that is merely slow must not be declared dead too easily, or you get failover flapping. Require a **quorum of observers** to agree (Redis Cluster masters vote; Sentinel uses a quorum), use a config epoch so the newest map wins, and have an isolated old primary stop accepting writes (Redis Cluster primaries do so when cut off from the majority of primaries, and `min-replicas-to-write` makes a primary refuse writes when it has too few healthy replicas), which bounds how much can be lost in a partition. See [[failure-detection]] and [[gossip-protocol]]." },
        { t: "h", text: "Adding and removing nodes without a stampede" },
        { t: "steps", title: "Live slot migration", items: [
          { title: "Plan", text: "Pick slots to move to the new node (roughly 1/N of them), preferring hot ones for balance." },
          { title: "Copy", text: "Mark the slot as migrating on the source and importing on the target. Copy keys in small batches; reads and writes for keys still on the source are served by the source." },
          { title: "Redirect", text: "A request for a key that is no longer on the source (already moved, or new) returns ASK, sending that request only to the target." },
          { title: "Flip", text: "When empty, assign the slot to the target in the map, bump the epoch; old clients get MOVED and refresh." },
          { title: "Throttle", text: "Limit migration rate so copying does not starve normal traffic; large values are moved carefully or left to expire." }
        ] },
        { t: "p", text: "A simpler alternative for pure caches: **add the node cold** and let misses fill it, but warm it gently: route a small percentage of traffic first, or let a miss on the new owner fall back to the old owner for a while (Meta's mcrouter has a cold cache warmup feature that refills a new cache from a warm one). Migration keeps the hit ratio; cold start costs database load. With 128 shards and a 9 GB shard size, both are fast." },
        { t: "h", text: "Persistence" },
        { t: "table", head: ["Option", "What you get", "Cost", "When"], rows: [
          ["None", "Fastest, simplest", "Cold restart, database load spike", "Pure cache with cheap rebuild"],
          ["Snapshots (Redis RDB)", "Compact point-in-time file; fast reload", "Loses writes since last snapshot; the fork can stall serving briefly and needs extra copy-on-write memory under heavy writes", "Warm restarts"],
          ["Append-only log (AOF, everysec)", "Loses about a second on crash", "More disk I/O, longer replay, rewrite needed", "Cache-as-buffer use cases that hate loss"],
          ["Warm from replica", "Full data without disk", "Needs a healthy peer", "Our default: replicas plus periodic snapshot"]
        ], caption: "Persistence is for warm restarts and safety margins, not to make the cache a database." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: hot keys and the thundering herd",
      blocks: [
        { t: "h", text: "Hot keys" },
        { t: "p", text: "One key (a viral post, a flash-sale product, a global config) receives a large share of traffic. It lives on one shard, so one CPU core takes it: 500,000 ops/s on a key exceeds the 100,000 a process handles, and adding shards does not help ([[cache-pitfalls]], [[resharding-hotspots]])." },
        { t: "compare", title: "Mitigations", items: [
          { name: "Near-cache in the application", pros: ["Serves from local memory with zero network; absorbs almost all reads of the hot key"], cons: ["Per-instance copies go stale; needs short TTL (seconds) or invalidation push"], useWhen: "Read-heavy, tolerates a few seconds of staleness. First choice." },
          { name: "Replicate the key to several shards", pros: ["Write `k#0..k#N-1` on different shards; readers pick a random suffix; spreads load N ways"], cons: ["Writes and deletes must update all copies; only for detected hot keys"], useWhen: "Hot key with rare writes, too big for local caching." },
          { name: "Read from replicas", pros: ["Cheap, built in"], cons: ["Replica staleness; only multiplies capacity by the replica count"], useWhen: "Modest skew." },
          { name: "Split the value", pros: ["A counter split into shards, or a huge list into pages"], cons: ["Application-level complexity"], useWhen: "Hot writes (counters)." }
        ] },
        { t: "p", text: "**Detect them** rather than guess: sample requests in the proxy or client, keep a heavy-hitters structure (Count-Min sketch plus heap, [[probabilistic-structures]]), and when a key exceeds a threshold, enable local caching or replication for it automatically." },
        { t: "h", text: "Thundering herd (cache stampede)" },
        { t: "p", text: "A popular key expires. In the same millisecond a thousand requests miss and all run the same expensive query. The database, sized for the 5% miss rate, is hit with the whole load, slows down, and more requests pile up." },
        { t: "compare", title: "Stampede defences", items: [
          { name: "Single-flight (request coalescing)", pros: ["One in-process caller loads; the rest wait on the same promise", "Simple"], cons: ["Only per process: 1,000 servers can still send 1,000 queries"], useWhen: "Always, as the first layer." },
          { name: "Lease or lock in the cache", pros: ["Cluster-wide: the first miss gets a token, others wait briefly or receive the stale value"], cons: ["Protocol support needed; the lease holder can die (give it a timeout)"], useWhen: "Expensive keys; a lease that a delete invalidates also stops stale fills." },
          { name: "Stale-while-revalidate", pros: ["Serve the old value past soft expiry while one worker refreshes"], cons: ["Returns stale data briefly; need a hard expiry too"], useWhen: "Freshness is soft." },
          { name: "Probabilistic early refresh (XFetch)", pros: ["Each reader decides randomly to refresh slightly before expiry, more likely as expiry nears; no coordination"], cons: ["Tuning; wasted refreshes for cold keys"], useWhen: "Hot keys with predictable recompute time." },
          { name: "TTL jitter", pros: ["Spreads expirations so many keys do not expire together (avalanche)"], cons: ["Does not protect one hot key"], useWhen: "Always." }
        ] },
        { t: "code", lang: "java", code: `// Single-flight: many threads miss, one loads
private final ConcurrentHashMap<String, CompletableFuture<String>> inFlight = new ConcurrentHashMap<>();

String getOrLoad(String key, Supplier<String> loader) {
    String cached = cache.get(key);
    if (cached != null) return cached;

    CompletableFuture<String> mine = new CompletableFuture<>();
    CompletableFuture<String> running = inFlight.putIfAbsent(key, mine);
    if (running != null) return running.join();        // somebody else is loading

    try {
        String value = loader.get();
        int ttl = 300 + ThreadLocalRandom.current().nextInt(60);   // jitter
        cache.set(key, value, ttl);
        mine.complete(value);
        return value;
    } catch (RuntimeException | Error e) {     // never leave waiters hanging
        mine.completeExceptionally(e);
        throw e;
    } finally {
        inFlight.remove(key, mine);
    }
}`, caption: "Per-process coalescing. Combine with a cluster lease for keys expensive enough that even one load per server hurts." },
        { t: "viz", id: "cache-stampede", caption: "Let a hot key expire with and without a lock and watch how many requests hit the database." },
        { t: "p", text: "Two related failures: **penetration** (requests for keys that do not exist always miss; cache the negative result briefly or check a Bloom filter first) and **avalanche** (many keys expire or a shard dies together; jitter TTLs, keep replicas, and rate-limit database fallbacks with a circuit breaker, [[circuit-breaker-bulkhead]])." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: consistency with the database, quotas and monitoring",
      blocks: [
        { t: "h", text: "Keeping cache and database close" },
        { t: "p", text: "The cache is a copy, so some staleness is unavoidable. The goal is that staleness is **bounded and short**. The default is **cache-aside with delete on write**: update the database, then delete the key. Why delete rather than update? Two concurrent writers can set the cache in the opposite order from their database commits, leaving an old value permanently; a delete cannot install a wrong value ([[cache-strategies]])." },
        { t: "code", lang: "text", code: `The classic race that survives delete-on-write:
T1  reader R misses, reads DB: value = old
T2  writer W commits new value to DB
T3  W deletes the cache key
T4  R writes "old" into the cache            <- stale until TTL

Fixes: a lease/version check (the delete invalidates R's lease, so T4 is rejected),
       a delayed second delete, CDC-based invalidation, and always a TTL as the backstop.` },
        { t: "compare", title: "Invalidation strategies", items: [
          { name: "TTL only", pros: ["No coupling"], cons: ["Stale for up to TTL"], useWhen: "Data where minutes of staleness are fine." },
          { name: "Delete on write by the application", pros: ["Fresh quickly, simple"], cons: ["Missed if the process dies between DB commit and delete, or in other write paths"], useWhen: "Most services, with TTL as backstop." },
          { name: "CDC-driven invalidation from the database log", pros: ["Every committed change invalidates, regardless of which code wrote it; retried until successful"], cons: ["Pipeline to run; adds propagation delay"], useWhen: "Many writers." },
          { name: "Write-through", pros: ["Cache updated on every write"], cons: ["Write latency; caches data that is never read; ordering problems"], useWhen: "Read-after-write critical, single writer." }
        ] },
        { t: "p", text: "Do not promise more than this. If a read must reflect the latest write, **bypass the cache** and read the primary, or use a versioned key (`user:42:v17`) where the version is fetched from the authoritative store." },
        { t: "viz", id: "cache-strategies-flow", caption: "Step through cache-aside, write-through and write-back and note where each can lose or serve stale data." },
        { t: "h", text: "Multi-tenancy and quotas" },
        { t: "list", ordered: false, items: [
          "**Memory quota per namespace**, so one team's bulk load cannot evict another's hot set; either separate pools (strong isolation, poorer utilisation) or per-tenant accounting with eviction within the tenant.",
          "**Operation rate limits** per tenant at the proxy ([[rate-limiting-algorithms]]), plus connection limits.",
          "**Command restrictions**: ban `KEYS`, `FLUSHALL`, huge values and unbounded scans.",
          "**Pools by workload**: a low-latency pool, a bulk pool; critical tenants on dedicated shards ([[multi-tenancy]])."
        ] },
        { t: "h", text: "Monitoring" },
        { t: "table", head: ["Signal", "Why", "Alert when"], rows: [
          ["Hit ratio per tenant and key class", "Database protection", "Drops several points suddenly"],
          ["Latency p99 by command", "Slow commands block a single thread", "Above 2 ms"],
          ["Memory used vs maxmemory, fragmentation ratio", "OOM or swapping", "Over 90% or fragmentation above 1.5"],
          ["Evicted and expired keys per second", "Undersized cache or TTL problem", "Evictions rise sharply"],
          ["Replication lag and link status", "Failover safety", "Replica disconnected or far behind"],
          ["Ops/s per shard and hot keys", "Skew", "One shard above 2x the median"],
          ["Connection count and rejected connections", "Client leaks, storms", "Near the limit"]
        ], caption: "Monitor the cache as a tier with its own SLO ([[observability]])." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Problem", "Appears when", "Mitigation"], rows: [
          ["CPU on a shard", "Hot keys, expensive commands (O(n) operations on big collections)", "Local cache, key replication, forbid slow commands, split big values"],
          ["Memory pressure", "Data growth", "More shards, better eviction, smaller serialisation, compression for big values"],
          ["Network saturation", "Large values, heavy multi-get", "Compress, chunk, keep values small, locality of the app and cache in one AZ"],
          ["Connections", "Thousands of app instances", "Proxy multiplexing, pooling, pipelining"],
          ["Cross-AZ latency and cost", "Replicas in another zone", "Read from same-zone replica where staleness is acceptable; write to primary"],
          ["Multiget fan-out", "Many keys per request across many shards", "Group related keys with hash tags; cap batch size; fewer bigger shards for that pool"],
          ["Full cluster restart", "Deploy or power event", "Staggered rolling restarts, warm from replica, throttle database fallbacks"],
          ["Cold start after region failover", "Traffic shifts to an empty region", "Pre-warm, gradual shift, request coalescing, database capacity reserved"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (100M ops/s):** about 1,000 shards, which with replicas is past the roughly 1,000 nodes Redis Cluster is designed to scale to, so run several clusters; proxy tier mandatory, local near-caches carry the head of the distribution, and hot-key detection automated. **100x:** multiple independent cache clusters per region and per product, with a routing layer. Cross-region: keep a cache per region, invalidate from the database replication stream, and use a marker to route reads of just-written data to the primary region until replicas catch up." },
        { t: "h", text: "Failure behaviour" },
        { t: "list", ordered: false, items: [
          "**Cache unavailable**: the application must degrade, not die. Fail to the database with a concurrency limiter so the database is not crushed, shed non-essential features, and use timeouts of a few milliseconds ([[timeouts-load-shedding]]).",
          "**One shard down, no replica**: its keys miss; others are unaffected. A small spare 'gutter' pool can absorb the dead shard's traffic for a short TTL so misses do not all go to the database (often called a gutter pool).",
          "**Network partition**: prefer availability; accept that a stale replica may serve reads for a while."
        ] }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why"], rows: [
          ["Partitioning", "Hash slots with a map", "Consistent hashing ring", "Explicit control over moves and balancing; a ring is fine for client-only fleets"],
          ["Routing", "Smart client, sidecar proxy for others", "Central proxy", "Fewer hops; proxy adds control at latency cost"],
          ["Replication", "Asynchronous, one replica", "Synchronous or none", "Sync slows every write; no replica means miss storms"],
          ["Process model", "Single thread per process, many processes", "Multithreaded (Memcached, KeyDB, Dragonfly)", "Threads use big machines better with more locking complexity; both valid"],
          ["Consistency", "Cache-aside, delete on write, TTL, CDC", "Write-through or distributed transactions", "Simplicity and bounded staleness"],
          ["Persistence", "Snapshots plus replicas", "AOF everywhere", "A cache can be rebuilt"],
          ["Eviction", "Sampled LRU or LFU", "Exact LRU", "Saves memory and CPU"]
        ] },
        { t: "p", text: "**Redis versus Memcached.** Redis: rich types, replication, persistence, scripting, single-threaded command execution. Memcached: simple, multithreaded, very memory efficient for small values, no replication. Choose Memcached for a huge pure key-value read cache; choose Redis when you want data structures, replication or persistence. In an interview, pick Redis Cluster for a managed design and explain what you would build on top." },
        { t: "p", text: "**Not caching at all** is sometimes correct: a low-traffic service, strongly consistent data, or a database that already serves the working set from its buffer pool. A cache adds a consistency problem and a new dependency." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. A node is added. Why does consistent hashing move only 1/N of the keys?" },
        { t: "p", text: "Each node owns arcs of the ring. A new node takes over pieces of arcs from existing nodes, only the keys falling in those pieces change owner, on average K/N of K keys. With `mod N` the result changes for almost every key. Virtual nodes spread the taken arcs across all existing nodes so the new load comes evenly." },
        { t: "h", text: "2. What happens to writes in flight during failover?" },
        { t: "p", text: "Writes acknowledged by the old primary but not yet replicated are lost; writes during the switch get errors and the client retries. For a cache this means a possibly stale or missing entry, bounded by TTL. If that is unacceptable for a particular key class, do not cache it or require replica acknowledgement." },
        { t: "h", text: "3. How would you implement a distributed lock on this cache? Should you?" },
        { t: "p", text: "`SET lock NX PX 30000` with a random token and a compare-and-delete release works for efficiency locks (avoid duplicate work). It is not safe for correctness: failover can lose the lock and a paused holder can act after expiry. Use fencing tokens with a consensus store for correctness ([[distributed-locks]])." },
        { t: "h", text: "4. How do you handle a 5 MB value?" },
        { t: "p", text: "It blocks a single-threaded server while serialising, hogs the network and skews memory. Compress, split into chunks under separate keys with a manifest, or store it in object storage or a CDN and cache only the pointer." },
        { t: "h", text: "5. Hit ratio dropped from 96% to 70% overnight. How do you debug?" },
        { t: "p", text: "Check evictions (memory too small or a new bulk writer), TTLs (a deploy that shortened them), key format changes (a deploy that changed the prefix or version so everything is new), traffic mix (crawler hitting cold keys), a shard restart or failover, and hot-key changes. Compare per tenant and key prefix." },
        { t: "h", text: "6. How do you do multi-key transactions?" },
        { t: "p", text: "Only when all keys are on one slot (hash tags). Cross-shard transactions would need coordination that defeats the latency goal; design keys so related data is colocated, or do not rely on atomicity across keys." },
        { t: "h", text: "7. Should the cache be in the same AZ as the application?" },
        { t: "p", text: "Yes for latency and cost: cross-AZ round trips add around a millisecond and data charges. Replicate across AZs for survival, read from the local replica when staleness is fine, and write to the primary wherever it is." },
        { t: "h", text: "8. What is the 'multiget hole'?" },
        { t: "p", text: "A request that needs many keys contacts many shards; adding shards increases the number of servers per request while each still does per-request overhead, so throughput does not improve. Fix by grouping related keys, using fewer larger servers for that workload, or batching in the client." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["LRU in a hash map plus list, sharded with consistent hashing", "Adds replicas", "Mentions TTL"], cons: ["No numbers about hit ratio and database load", "Ignores hot keys and stampede", "No consistency story with the database", "No failure behaviour"], useWhen: "Pass; often reveals gaps on follow-ups." },
          { name: "Strong answer", pros: ["Sizes by both memory and throughput and names which one binds", "Explains hash slots or vnodes and live migration", "Client versus proxy trade-off", "Async replication, detection, epochs, and what is lost", "Hot key and stampede defences with code or protocol detail", "Delete-on-write, the race that remains, leases and CDC", "Says what the database sees when the cache fails", "Quotas, monitoring, and when not to cache"], cons: [], useWhen: "Strong hire." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "`hash mod N` for a cache that grows.",
          "Claiming the cache is consistent with the database.",
          "Using a cache lock for correctness-critical mutual exclusion.",
          "Assuming the database can take the full load if the cache dies.",
          "Unbounded memory without an eviction policy."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'128 primaries with one replica each, keys mapped to 16,384 hash slots, smart clients or a sidecar proxy routing by slot map managed by a control plane. Replication is asynchronous, a quorum of monitors promotes a replica, clients learn via redirects. Each node is a hash table with TTL and sampled LRU under a memory cap. Sizing: 1.2 TB and 10M ops/s, so throughput sets the shard count. Cache-aside with delete on write plus TTL, leases against stale fills and stampedes, single-flight in the app, local caches or key replication for hot keys, live slot migration to scale, and hit ratio as the headline SLI because every point is 90,000 database reads a second.'" }
      ]
    }
  ],
  takeaways: [
    "A cache is a disposable copy: design for loss and bounded staleness, never for durability.",
    "Size by both memory and throughput; here 1.2 TB fits in 25 shards but 10M ops/s needs about 100, so throughput sets 128.",
    "Never use `mod N`: use consistent hashing with virtual nodes or fixed hash slots so scaling moves only about 1/N of keys.",
    "Replicate asynchronously and promote with a quorum and config epochs; accept losing the last few writes.",
    "Hot keys need local caching or key replication because one shard cannot be split.",
    "Protect the database from stampedes with single-flight, leases, stale-while-revalidate and TTL jitter.",
    "Write the database first, then delete the cache key; keep TTL and CDC invalidation as backstops and understand the remaining race.",
    "Hit ratio is the most important SLI: each point is 90,000 database reads per second in this design."
  ],
  interviewQuestions: [
    { q: "A single key receives 800,000 reads per second and its shard is at 100% CPU. What do you do?", level: "SDE-2", hint: "Sharding cannot split one key.", answer: ["Add a short-TTL local cache in application instances (absorbs most reads) with invalidation or acceptance of seconds of staleness.", "Or replicate the key under several suffixes across shards and pick one randomly on read; update all on write.", "Detect hot keys automatically and apply only to those; monitor."] },
    { q: "Explain the stale-cache race with cache-aside and how you would prevent it.", level: "SDE-2", hint: "Reader fills after writer deletes.", answer: ["Reader misses and reads old data; writer updates DB and deletes the key; reader then stores the old value.", "Use a lease or version check so a delete invalidates the pending fill; optionally a delayed second delete or CDC invalidation.", "Keep a TTL so any leftover staleness is bounded."] },
    { q: "Why delete the cache entry on write instead of updating it?", level: "SDE-2", hint: "Concurrent writers.", answer: ["Two writers may update the cache in a different order than they committed, leaving an old value permanently.", "Delete is idempotent and order independent; the next read loads the current value.", "The cost is one extra miss, which can be protected by coalescing."] },
    { q: "How do you add capacity to a cache cluster without overloading the database?", level: "SDE-2", hint: "Migrate or warm.", answer: ["Move only about 1/N of keys using consistent hashing or slot migration, copying keys while serving from the source.", "Or add cold nodes gradually and let them fill, with request coalescing and database capacity headroom.", "Throttle migration and watch hit ratio."] }
  ],
  quiz: [
    { q: "A cluster uses hash(key) mod 10 and you add an eleventh node. What happens to hit ratio immediately?", options: ["It barely changes", "It collapses because about 10/11 of keys now map to a different node", "Only 1/11 of keys miss", "It improves since there is more memory"], answer: 1, explain: "Changing the modulus remaps most keys, so most lookups miss until refilled, sending a flood to the database. Consistent hashing or hash slots would move only about 1/11." },
    { q: "Your cache fails over to a replica after the primary dies. Which statement is correct with asynchronous replication?", options: ["No writes can be lost", "The replica must replay the database", "The cache must halt until the primary returns", "The last writes not yet replicated may be missing, which is acceptable for a cache"], answer: 3, explain: "Asynchronous replication means the primary acknowledged before the replica had the data. For a cache the consequence is a missing or older entry, bounded by TTL and refilled from the database." },
    { q: "1,000 servers each use in-process single-flight. A very popular key expires. How many database queries can result?", options: ["Up to about 1,000, one per server", "1", "1,000,000", "None"], answer: 0, explain: "Coalescing is per process: each server's first miss loads. To get to one you need a cluster-wide lease or serve-stale strategy. It is still far better than one query per request." },
    { q: "Requests keep arriving for product ids that do not exist and always hit the database. What is the right fix?", options: ["Increase TTL on existing keys", "Add more cache replicas", "Cache a short-lived 'not found' marker and/or check a Bloom filter of valid ids", "Use write-back caching"], answer: 2, explain: "This is cache penetration: absent keys never populate the cache. Negative caching or a Bloom filter stops them early. Longer TTLs or more replicas do not help keys that are never stored." },
    { q: "Many keys were loaded at deploy time with TTL exactly 3600 s. An hour later the database spikes. Which change prevents it?", options: ["Use a bigger value size", "Add random jitter to TTLs", "Disable replication", "Switch to LFU"], answer: 1, explain: "Synchronised expiry causes a cache avalanche. Jitter spreads expirations over time. Eviction policy and replication do not change when TTLs expire." },
    { q: "Why does the design choose 128 shards although memory would fit in 25?", options: ["To spend more money on replicas", "Because consistent hashing requires a power of two", "Because each key needs 128 copies", "Because 10M ops/s needs about 100 single-threaded processes, so throughput is the binding constraint"], answer: 3, explain: "At 100k ops/s per process, 10M ops/s needs 100 processes, four times what memory alone needs. A power of two with headroom (128) is chosen; consistent hashing has no such requirement." }
  ],
  flashcards: [
    { front: "Hash slots", back: "A fixed number of slots (16,384 in Redis Cluster), key to slot by CRC16 mod 16384, slots assigned to nodes and movable one at a time." },
    { front: "Virtual nodes", back: "Multiple positions per physical node on a consistent hash ring, smoothing load and spreading moves." },
    { front: "Cache-aside", back: "App reads cache, on miss reads DB and fills; on write updates DB then deletes the key." },
    { front: "Thundering herd / stampede", back: "Many concurrent misses on one expired key hitting the database; fix with single-flight, leases, stale-while-revalidate, early refresh." },
    { front: "Cache penetration vs avalanche", back: "Penetration: requests for nonexistent keys bypass the cache. Avalanche: many keys expire or a node dies at once." },
    { front: "Hot key mitigations", back: "Local near-cache, replicate the key under suffixes, read replicas, split the value; detect with heavy-hitter sampling." },
    { front: "Why delete, not update, on write?", back: "Deletes cannot install a stale value from out-of-order writers; updates can." },
    { front: "Lease (memcache)", back: "Token given on a miss; the fill is accepted only if no delete happened since, preventing stale sets and herds." },
    { front: "Sampled LRU", back: "Evict the oldest of a few random keys; near-LRU results with no linked list per entry." },
    { front: "Proxy vs smart client", back: "Proxy: central control and connection pooling at an extra hop. Smart client: lowest latency but complexity in every language." }
  ],
  resources: [
    { title: "Scaling Memcache at Facebook", url: "https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala", type: "paper", author: "Nishtala et al., NSDI 2013", why: "Leases, gutter pools, mcrouter, regional invalidation: the best account of a cache at huge scale.", free: true },
    { title: "Redis Cluster: scaling", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/scaling/", type: "docs", author: "Redis", why: "Hash slots, MOVED and ASK redirection, resharding and failover in practice.", free: true },
    { title: "Redis key eviction", url: "https://redis.io/docs/latest/develop/reference/eviction/", type: "docs", author: "Redis", why: "The maxmemory policies and how approximate LRU and LFU work.", free: true },
    { title: "Redis replication", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/replication/", type: "docs", author: "Redis", why: "Asynchronous replication, WAIT and what can be lost.", free: true },
    { title: "Memcached wiki", url: "https://github.com/memcached/memcached/wiki", type: "docs", author: "Memcached", why: "The simpler alternative: slab allocation, client-side hashing and design goals.", free: true }
  ],
  viz: ["consistent-hashing", "cache-eviction", "cache-stampede", "cache-strategies-flow", "estimation-calculator"],
  checked: "2026-12-13",
  sources: [
    { title: "Redis: Cluster specification", url: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/", supports: "16,384 slots by CRC16, design limit of about 1,000 nodes, write loss windows, minority side stops accepting writes" },
    { title: "Redis: Replication", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/replication/", supports: "Asynchronous by default, WAIT does not give strong consistency, min-replicas-to-write" },
    { title: "Redis: Key eviction", url: "https://redis.io/docs/latest/develop/reference/eviction/", supports: "Approximated LRU with 5 samples by default, LFU with decay, maxmemory headroom for buffers" },
    { title: "Redis: Persistence", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/", supports: "RDB fork cost and data loss window, AOF everysec, rewrite" },
    { title: "Redis: Distributed locks", url: "https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/", supports: "SET NX PX with compare-and-delete release, loss on failover, fencing tokens" },
    { title: "Meta Engineering: Introducing mcrouter", url: "https://engineering.fb.com/2014/09/15/web/introducing-mcrouter-a-memcached-protocol-router-for-scaling-memcached-deployments/", supports: "Proxy routing, connection pooling, cold cache warmup, delete stream" },
    { title: "Cloudflare: Sometimes I cache", url: "https://blog.cloudflare.com/sometimes-i-cache/", supports: "Probabilistic early expiration and its trade-off against locking" }
  ]
});
