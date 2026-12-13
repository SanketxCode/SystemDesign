SDH.addTopic({
  id: "tradeoff-cheat-sheet",
  track: "toolkit",
  kind: "cheatsheet",
  title: "Trade-off Cheat Sheet",
  subtitle: "Twenty decisions you will face in every design round, each with a default, the cost, and the condition that flips it",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["cheat-sheet", "trade-offs", "interview", "decisions"],
  prereqs: ["tradeoff-thinking"],
  related: ["pattern-to-problem-map", "common-mistakes", "final-week-revision", "db-selection-guide", "sde2-expectations"],
  summary: "A scannable reference of the decisions that recur in system design interviews: SQL vs NoSQL, cache strategy, push vs pull, queue vs log, consistency level, replication mode, sharding scheme, load-balancing algorithm, API style, realtime transport, 2PC vs saga, and more. Every row gives strengths, costs, a 'pick it when' rule and a link to the deep topic, followed by sentences you can say out loud to justify a choice.",
  sections: [
    {
      id: "how-to-use",
      title: "How to use this sheet",
      blocks: [
        { t: "p", text: "This page does not teach any mechanism from scratch. Each row compresses a topic you can read in full through the link. Its job is to be the thing you scan the night before an interview, and the thing you mentally replay when an interviewer says 'why that and not the other one?'. If a row surprises you, follow the link before trusting the row." },
        { t: "p", text: "Every table follows the same shape: **option**, **strengths**, **costs**, **pick it when**, **deep topic**. Under each table is a one-line ruling of the form 'default to X unless Y'. A default is not a law. It is the answer that is right most of the time, so that you can state it quickly and spend your minutes on the cases where it is wrong. The skill of [[tradeoff-thinking]] is knowing which requirement flips the default, so always say the flipping condition out loud." },
        { t: "callout", kind: "tip", title: "The three-part sentence", text: "Almost every justification you give should fit this shape: 'I choose X because requirement R matters most here; the cost is C; I accept it because Z, and I would switch to Y if the requirement changes to Q.' The tables below are organised so that R, C and Q are easy to find." },
        { t: "diagram", dir: "TB", caption: "A rough order for the big decisions. Most designs make the choices on the left first because they constrain everything on the right.",
          nodes: [
            { id: "req", label: "Requirements + scale", kind: "user", sub: "reads vs writes, latency, consistency" },
            { id: "data", label: "Data store", kind: "db", sub: "SQL / KV / wide-column" },
            { id: "part", label: "Partitioning + replication", kind: "storage", sub: "shard key, copies" },
            { id: "cache", label: "Caching layer", kind: "cache", sub: "strategy, TTL, invalidation" },
            { id: "comm", label: "Communication", kind: "gateway", sub: "sync vs async, API style" },
            { id: "coord", label: "Coordination", kind: "service", sub: "locks, sagas, consensus" },
            { id: "ops", label: "Failure + operations", kind: "cron", sub: "retries, limits, monitoring" }
          ],
          edges: [
            { from: "req", to: "data" }, { from: "data", to: "part" }, { from: "part", to: "cache" },
            { from: "cache", to: "comm" }, { from: "comm", to: "coord" }, { from: "coord", to: "ops" }
          ] },
        { t: "p", text: "Companion pages: [[pattern-to-problem-map]] tells you which of these decisions each famous problem leans on, [[common-mistakes]] covers how candidates misuse them, and [[final-week-revision]] puts this sheet in a study schedule." }
      ]
    },
    {
      id: "data-decisions",
      title: "Data and storage decisions",
      blocks: [
        { t: "h", text: "1. SQL vs NoSQL" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Relational (Postgres, MySQL)", "Joins, transactions, constraints, flexible ad-hoc queries, mature tooling", "Scaling writes beyond one primary needs sharding you build yourself; schema changes need care", "Data is relational, correctness matters (money, inventory, bookings), data is up to a few TB and writes are at most a few thousand per second per primary", "[[sql-vs-nosql]], [[relational-modeling]]"],
          ["Key-value (DynamoDB, Redis, Riak)", "Predictable single-digit-ms lookups by key, horizontal scale, simple operational model", "No joins or ad-hoc queries; you design access patterns first", "Access is almost always by one key: sessions, carts, profiles, URL mappings", "[[nosql-types]]"],
          ["Wide-column (Cassandra, Bigtable, HBase)", "Very high write throughput, linear scale, time-ordered rows per partition", "Query by partition key only; denormalised tables per query; weak transactions", "Write-heavy append data: messages, events, time series, activity feeds", "[[nosql-types]], [[b-tree-vs-lsm]]"],
          ["Document (MongoDB, Firestore)", "Nested records fetched in one read, flexible schema", "Cross-document consistency is weaker; unbounded documents become hot", "Entities that are read and written as a whole: catalogues, content, user settings", "[[nosql-types]]"],
          ["Graph (Neo4j and friends)", "Multi-hop traversals are cheap", "Hard to shard; niche operational skills", "Relationship queries dominate: recommendations, fraud rings", "[[nosql-types]]"]
        ], caption: "Default to a relational database unless the access pattern is a single key at huge scale, or write volume exceeds what one primary plus replicas can absorb." },
        { t: "p", text: "The tempting wrong answer is to say 'NoSQL scales, SQL does not'. A single well-indexed Postgres primary can typically absorb on the order of a few thousand durable writes per second (more with batching), and read replicas multiply read capacity, which covers many interview problems. State your numbers from the [[back-of-envelope]] step, then pick. If you must choose without data, choose the store whose failure mode you can explain." },
        { t: "h", text: "2. B-tree vs LSM-tree storage engines" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["B-tree (Postgres, MySQL InnoDB)", "Fast point and range reads, in-place updates, predictable read latency", "Random write I/O, page splits, write amplification on hot pages", "Read-heavy or mixed OLTP, many secondary indexes", "[[b-tree-vs-lsm]], [[indexing]]"],
          ["LSM-tree (Cassandra, RocksDB, LevelDB, HBase)", "Sequential writes, high ingest rate, good compression", "Reads may touch several files (mitigated by Bloom filters); compaction consumes I/O and causes latency spikes", "Write-heavy ingest: logs, metrics, messages, event stores", "[[b-tree-vs-lsm]], [[probabilistic-structures]]"]
        ], caption: "Default to B-tree via a mainstream relational database. Move to LSM-based stores when writes dominate and you accept slower, more variable reads." },
        { t: "h", text: "3. Replication mode" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Single leader, async followers", "Simple, fast writes, read scaling", "Replication lag; a failover can lose the last acknowledged writes", "Most read-heavy systems; staleness of a second or so is acceptable", "[[replication]], [[replication-lag-patterns]]"],
          ["Single leader, synchronous (or semi-sync) follower", "No loss of acknowledged writes on failover to that follower, as long as it has not fallen back to async", "Write latency includes follower round trip; a slow follower can stall writes", "Money, ledgers, anything where lost writes are unacceptable", "[[replication]], [[disaster-recovery]]"],
          ["Multi-leader", "Local writes in each region, tolerant of inter-region partitions", "Write conflicts must be resolved (last-write-wins, merge, CRDT)", "Multi-region active-active, offline-capable clients, collaborative editing", "[[replication]], [[crdts]], [[multi-region-architecture]]"],
          ["Leaderless with quorums (Dynamo style)", "No failover step, tunable consistency, high availability", "Needs read repair and anti-entropy; conflicts need versioning", "Always-writable stores: carts, sessions, large key-value fleets", "[[quorums]], [[merkle-anti-entropy]]"]
        ], caption: "Default to single leader with async followers, and add a synchronous replica only for data you cannot lose." },
        { t: "h", text: "4. Sharding scheme" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Range partitioning", "Efficient range scans and ordered access", "Hot spots on monotonic keys (timestamps, auto-increment ids)", "Queries are range-based: time windows, alphabetical lookups", "[[sharding-partitioning]]"],
          ["Hash partitioning (hash mod N)", "Even spread, trivial routing", "Changing N remaps nearly every key; range scans impossible", "Fixed shard count chosen up front, or logical shards mapped to nodes", "[[sharding-partitioning]]"],
          ["Consistent hashing / virtual nodes", "Adding or removing a node moves only about 1/N of the keys", "Slightly more routing state; hot keys still hot", "Caches, key-value stores, anything that scales out and in", "[[consistent-hashing]]"],
          ["Directory (lookup table)", "Full control, easy to move a single tenant", "Lookup service is an extra dependency and a possible bottleneck", "Multi-tenant systems with uneven tenant sizes", "[[multi-tenancy]], [[resharding-hotspots]]"],
          ["Geographic", "Data lives near users, supports residency rules", "Cross-region queries are expensive; uneven load per region", "Ride-hailing, delivery, regulated data", "[[geospatial-indexing]], [[multi-region-architecture]]"]
        ], caption: "Default to hash on the primary access key, with many more logical shards than machines. Pick the key from the dominant query, then check for hot keys." },
        { t: "h", text: "5. Distributed ID generation" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["DB auto-increment", "Dense, ordered, trivial", "Single point of contention; leaks volume; hard to shard", "Single database, internal ids", "[[id-generation]]"],
          ["UUID v4", "No coordination, collision-safe in practice", "128-bit, random, poor index locality, not sortable", "Ids created on many clients or services with no ordering need", "[[id-generation]]"],
          ["Time-ordered ids (Snowflake, UUID v7, ULID)", "Roughly sortable by creation time, index friendly, 64 or 128 bit", "Clock dependence; Snowflake needs worker-id assignment", "Primary keys on large tables, feeds, anything that sorts by recency", "[[id-generation]], [[time-and-clocks]], [[cs-unique-id-generator]]"],
          ["Ticket server / range allocation", "Dense ids, easy to reason about, short strings after base62", "Allocator is a dependency; batches lost on crash leave gaps", "Short, human-friendly ids such as URL shorteners", "[[cs-url-shortener]], [[id-generation]]"]
        ], caption: "Default to a time-ordered 64-bit id when you need sortability, UUID v4 when you need nothing else." },
        { t: "callout", kind: "interview", title: "Say the data decision in two breaths", text: "'Orders and payments go in Postgres because we need transactions and constraints, about 2,000 writes per second fits one primary. The product catalogue is read-heavy and nested, so a document store behind a cache is fine. I would not shard Postgres until a single primary can no longer keep up; when it does, I shard by user id.' That is requirement, number, choice and the trigger to change." }
      ]
    },
    {
      id: "consistency-decisions",
      title: "Consistency, transactions and coordination",
      blocks: [
        { t: "h", text: "6. Strong vs eventual consistency" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Strong (linearizable)", "Every read sees the latest write; easiest to reason about", "Higher latency (coordination across replicas), reduced availability during partitions", "Balances, inventory counts, seat booking, uniqueness constraints, leader election", "[[consistency-models]], [[cap-theorem]]"],
          ["Read-your-writes / session", "Users see their own changes; cheap", "Other users may see stale data; needs sticky reads or version tokens", "Profile edits, posting a comment, settings pages", "[[replication-lag-patterns]]"],
          ["Eventual", "Highest availability and speed, works across regions", "Stale reads, conflicting writes, anomalies must be tolerated or repaired", "Feeds, view counts, likes, search indexes, recommendations", "[[consistency-models]], [[quorums]]"]
        ], caption: "Default to strong consistency for the money, stock and identity paths, eventual for everything that is a read model or a counter people will not audit." },
        { t: "p", text: "Do not declare a whole system 'AP' or 'CP'. Say which operations need which level. A ticketing system is strongly consistent when decrementing seats and eventually consistent when showing 'approximately 40 left'. [[pacelc]] adds the useful half of the story: even without a partition, you trade latency for consistency." },
        { t: "h", text: "7. Quorum settings (N replicas, W writes, R reads)" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["W + R > N (for example N=3, W=2, R=2)", "Every read overlaps the latest successful write; tolerates one node down", "Slower than W=1 or R=1; still not linearizable without extra care", "Default for Dynamo-style stores that need fresh reads", "[[quorums]]"],
          ["W=1, R=1 (or R=N, W=1)", "Fastest writes; R=N makes reads authoritative", "Stale reads possible when R=1; R=N is fragile to node loss", "Metrics, logs, caches of derived data", "[[quorums]]"],
          ["W=N, R=1", "Fast reads, all replicas current", "A single node down blocks writes", "Rare; mostly read-only reference data", "[[quorums]]"]
        ], caption: "Default to N=3, W=2, R=2, then relax toward W=1 for write-heavy data you can repair." },
        { t: "h", text: "8. Distributed transaction: 2PC vs saga vs avoid it" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Keep it in one database transaction", "ACID for free, no coordination", "Requires related data to live in one shard or service", "Always try first: redesign boundaries so the invariant lives in one place", "[[transactions-acid]], [[data-management-microservices]]"],
          ["Two-phase commit (2PC)", "Atomic across participants, familiar semantics", "Blocking if the coordinator dies, holds locks, hurts availability and latency", "A few trusted databases in one datacentre, where atomicity is non-negotiable", "[[distributed-transactions]]"],
          ["Saga with compensations", "No global locks, services stay independent, scales", "Intermediate states are visible; compensations must be written and idempotent; no isolation", "Cross-service business flows: orders, bookings, payments, travel packages", "[[saga-pattern]], [[outbox-pattern]]"]
        ], caption: "Default to a saga with an outbox for cross-service flows; 2PC only inside a boundary you control and where latency is not a concern." },
        { t: "h", text: "9. Locks: optimistic vs pessimistic vs distributed" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Optimistic (version column / compare-and-set)", "No lock held, scales, retries are cheap", "Wasted work under high contention", "Low to moderate conflict: profile edits, document saves, inventory with CAS", "[[transactions-acid]], [[isolation-levels-mvcc]]"],
          ["Pessimistic (SELECT FOR UPDATE)", "Prevents conflicts outright", "Holds connections and row locks; deadlocks; throughput drops", "High contention on a few rows with short critical sections", "[[isolation-levels-mvcc]]"],
          ["Distributed lock (Redis, ZooKeeper, etcd)", "Mutual exclusion across processes", "Expiry, pauses and clock skew can break it; needs fencing tokens", "Efficiency locks (avoid duplicate work) are fine; correctness locks need fencing", "[[distributed-locks]], [[leader-election]]"]
        ], caption: "Default to optimistic concurrency in the database. If the only correct answer needs a distributed lock, add a fencing token." },
        { t: "h", text: "10. Consensus vs gossip" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Consensus (Raft, Paxos, ZooKeeper's ZAB)", "One agreed order of decisions, safe leader election, linearizable metadata", "Needs a majority, writes funnel through a leader, small clusters (3 to 7 nodes)", "Metadata, configuration, locks, leader election, coordination", "[[consensus-raft-paxos]], [[leader-election]]"],
          ["Gossip (SWIM style, Cassandra, Consul)", "Scales to thousands of nodes, no leader, robust to failures", "Eventually consistent knowledge, convergence takes rounds, only approximate failure detection", "Membership, failure detection, spreading hints and state", "[[gossip-protocol]], [[failure-detection]]"]
        ], caption: "Default: consensus for the small control plane that must agree, gossip for the large data plane that must merely converge." }
      ]
    },
    {
      id: "traffic-decisions",
      title: "Caching and traffic decisions",
      blocks: [
        { t: "h", text: "11. Cache strategy" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Cache-aside (lazy loading)", "Only caches what is read; cache failure degrades to DB; simple", "First read is a miss; stale until TTL or explicit invalidation; stampedes", "The default for read-heavy lookups", "[[cache-strategies]], [[cache-pitfalls]]"],
          ["Read-through", "Application code is simpler; cache owns loading", "Needs a cache library or provider that supports it; same staleness", "Shared cache layers with many readers", "[[cache-strategies]]"],
          ["Write-through", "Cache and DB are consistent on write; reads always warm", "Every write pays both; caches data that may never be read", "Read-after-write matters and writes are modest", "[[cache-strategies]]"],
          ["Write-back (write-behind)", "Very fast writes; batches to the DB", "Data loss if the cache node dies before flush; harder to reason about", "Counters, view counts, telemetry where small loss is acceptable", "[[cache-strategies]], [[lld-lru-cache]]"],
          ["Refresh-ahead", "Hot keys never expire under load", "Wasted refreshes for keys that go cold; more moving parts", "Known hot, expensive-to-compute keys: homepage, leaderboards", "[[cache-strategies]]"]
        ], caption: "Default to cache-aside with a TTL, delete (not update) on write, and a stampede guard for hot keys." },
        { t: "h", text: "12. Eviction policy" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["LRU", "Simple, matches temporal locality", "One scan of cold data can flush the working set", "General purpose default", "[[cache-eviction]], [[lld-lru-cache]]"],
          ["LFU", "Keeps stably popular items", "Slow to adapt when popularity shifts; counters cost memory", "Skewed, stable popularity: top products, popular videos", "[[cache-eviction]]"],
          ["TTL only", "Bounds staleness explicitly", "Does not bound memory by itself", "Combine with LRU for correctness-bounded caching", "[[cache-eviction]]"]
        ], caption: "Default to LRU plus TTL. Mention LFU only when you can name the skew." },
        { t: "h", text: "13. Load-balancing algorithm" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Round robin / weighted round robin", "Trivial, even for similar short requests; weights handle mixed hardware", "Ignores actual load and request cost", "Stateless services with uniform requests", "[[load-balancing]]"],
          ["Least connections / least outstanding requests", "Adapts to slow nodes and uneven request cost", "Needs live connection counts; new nodes can be flooded", "Long-lived or variable-cost requests", "[[load-balancing]]"],
          ["Power of two choices", "Near-optimal balance with almost no state", "Slightly less intuitive to explain", "Large fleets, client-side balancing", "[[load-balancing]], [[service-discovery]]"],
          ["IP or key hash (consistent hash)", "Same client or key reaches the same node, enabling local caches", "Uneven load when keys are skewed; reshuffles on membership change unless consistent", "Cache tiers, sticky sessions, sharded stateful services", "[[consistent-hashing]], [[stateless-vs-stateful]]"]
        ], caption: "Default to least-outstanding-requests behind an L7 balancer, or round robin if requests are uniform. Hash only when locality is the goal." },
        { t: "h", text: "14. Rate-limiting algorithm" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Token bucket", "Allows controlled bursts, tiny state (tokens + timestamp), widely used", "Burst size is a second parameter to tune", "The default for API limits", "[[rate-limiting-algorithms]], [[cs-rate-limiter]]"],
          ["Leaky bucket", "Smooth constant outflow, protects downstream", "Bursts queue or drop; added latency", "Shaping traffic into a fragile backend", "[[rate-limiting-algorithms]]"],
          ["Fixed window counter", "Cheapest, one counter per window", "Up to twice the limit across a window boundary", "Coarse quotas where precision is unimportant", "[[rate-limiting-algorithms]]"],
          ["Sliding window log", "Exact", "Stores every timestamp; memory heavy", "Low limits where exactness matters", "[[rate-limiting-algorithms]]"],
          ["Sliding window counter", "Good approximation, two counters", "Assumes uniform spread within a window", "Precision without the memory cost of a log", "[[rate-limiting-algorithms]]"]
        ], caption: "Default to token bucket in Redis, keyed by user or API key, enforced at the gateway. Fail open or closed deliberately, and say which." },
        { t: "h", text: "15. CDN push vs pull" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Pull (origin pull, lazy)", "No upload step; cache fills on demand", "First request per edge hits origin; cold-start latency", "Default for websites, images, API responses with cache headers", "[[cdn]]"],
          ["Push (pre-populate)", "No cold misses; predictable origin load", "You manage uploads and invalidation; storage cost on edges", "Large, predictable assets: software releases, premieres, video segments", "[[cdn]], [[cs-youtube-netflix]]"]
        ], caption: "Default to pull with long TTLs on versioned URLs. Push when a known spike would stampede the origin." }
      ]
    },
    {
      id: "communication-decisions",
      title: "Communication and messaging decisions",
      blocks: [
        { t: "h", text: "16. Sync vs async" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Synchronous request/response", "Simple, immediate result and error, easy tracing", "Caller is coupled to callee latency and availability; failure cascades", "The user needs the answer now and the work is short", "[[api-design-best-practices]], [[timeouts-load-shedding]]"],
          ["Asynchronous via queue", "Absorbs spikes, isolates failures, retries independently", "Eventual results, need status APIs or callbacks, ordering and duplicates to handle", "Work taking more than a few hundred ms or tolerating delay: email, thumbnails, fan-out, billing", "[[message-queues]], [[dead-letter-backpressure]]"],
          ["Asynchronous via events", "Many independent consumers, producers unaware of them", "Hard to trace flows, schema evolution, eventual consistency everywhere", "Multiple downstream systems react to one fact", "[[event-driven-architecture]], [[pub-sub]]"]
        ], caption: "Default to sync on the user-facing critical path and async for everything that can happen after you reply 'accepted'." },
        { t: "h", text: "17. Queue vs log" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Traditional queue (SQS, RabbitMQ)", "Per-message ack, visibility timeout, easy retries and DLQ, competing consumers", "Messages are deleted when consumed, so no replay; ordering is limited", "Task distribution: jobs, emails, work items", "[[message-queues]], [[dead-letter-backpressure]]"],
          ["Partitioned log (Kafka, Kinesis, Pulsar)", "Replay, many independent consumer groups, ordering within a partition, very high throughput", "Ordering only per partition; consumers manage offsets; heavier to run; hot partitions", "Event streams, analytics, CDC, audit, multiple consumers reading the same data", "[[kafka-deep-dive]], [[stream-processing]], [[change-data-capture]]"]
        ], caption: "Default to a managed queue for tasks, and a log when more than one consumer needs the same stream or you need replay." },
        { t: "h", text: "18. Delivery guarantee" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["At-most-once", "No duplicates, lowest overhead", "Messages can be lost", "Metrics samples, best-effort telemetry", "[[delivery-semantics]]"],
          ["At-least-once + idempotent consumer", "No loss; duplicates are neutralised", "You must design idempotency keys or dedupe", "The default for almost everything", "[[delivery-semantics]], [[idempotency-exactly-once]]"],
          ["Exactly-once (transactional within one system)", "Clean results within a bounded pipeline", "Only holds inside the system's boundary; extra latency and complexity", "Stream processing with transactional sinks; never as an end-to-end claim", "[[delivery-semantics]], [[stream-processing]]"]
        ], caption: "Default to at-least-once with idempotent handlers. Say 'effectively once' rather than promising exactly-once." },
        { t: "h", text: "19. Push vs pull (fan-out on write vs on read)" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["Push (fan-out on write)", "Reads are one cache lookup; fast feeds", "Write amplification (one post becomes millions of writes); wasted work for inactive users", "Most users have few followers; read latency is the priority", "[[cs-news-feed]], [[cs-twitter]]"],
          ["Pull (fan-out on read)", "Cheap writes; always fresh; no celebrity problem", "Slow reads: gather and merge from many sources at request time", "Users follow many accounts, or the author has huge reach", "[[cs-news-feed]]"],
          ["Hybrid", "Push for normal accounts, pull for celebrities, merged at read", "Two code paths; threshold tuning", "Production feeds with skewed follower counts", "[[cs-twitter]], [[cs-instagram]]"]
        ], caption: "Default to hybrid for social feeds: push below a follower threshold, pull above it. The same logic applies to notifications and timelines." },
        { t: "h", text: "20. API style, and realtime transport" },
        { t: "table", head: ["Option", "Strengths", "Costs", "Pick it when", "Deep topic"], rows: [
          ["REST over HTTP/JSON", "Universal, cacheable, debuggable, easy for public clients", "Chatty for nested data; over/under-fetching; weaker typing", "Public and mobile APIs, CRUD, anything cacheable", "[[rest-api-design]]"],
          ["gRPC (HTTP/2 + protobuf)", "Compact, typed contracts, streaming, low latency", "Not browser-native without a proxy; harder to debug by eye", "Internal service-to-service calls with strict contracts", "[[grpc-protobuf]]"],
          ["GraphQL", "Client picks fields, one round trip for composed data", "Caching is harder; query cost control; N+1 resolvers", "Many client types with varied data needs; BFF layers", "[[graphql]]"],
          ["Short polling", "Trivial, works anywhere", "Wasteful and slow to notice changes", "Rare updates, or status checks with a backoff", "[[realtime-comms]]"],
          ["Long polling", "Near real-time over plain HTTP", "Holds connections; reconnect overhead", "Fallback when WebSockets are blocked", "[[realtime-comms]]"],
          ["Server-Sent Events (SSE)", "One-way server push over HTTP, automatic reconnect", "Server to client only; connection count limits on HTTP/1.1", "Notifications, live scores, progress updates", "[[realtime-comms]]"],
          ["WebSocket", "Full duplex, low overhead per message", "Stateful connections, harder to load balance and scale, needs heartbeats", "Chat, collaboration, games, trading UIs", "[[realtime-comms]], [[cs-chat-system]]"]
        ], caption: "Default: REST at the edge, gRPC inside, SSE for one-way push, WebSocket only when the client must also send frequently." }
      ]
    },
    {
      id: "architecture-decisions",
      title: "Architecture and processing decisions",
      blocks: [
        { t: "table", head: ["Decision", "Default", "Flip it when", "Cost of the flip", "Deep topic"], rows: [
          ["Monolith vs microservices", "Modular monolith, split only along clear ownership or scaling seams", "Teams block each other's deploys, or parts need very different scaling or runtime", "Network calls, distributed data, observability, and operational load all appear at once", "[[monolith-vs-microservices]], [[microservice-patterns]]"],
          ["Batch vs stream", "Batch for reports and anything that can wait an hour", "Latency target is seconds: fraud, live dashboards, alerts", "Windows, watermarks, late data, state management", "[[batch-processing]], [[stream-processing]], [[lambda-kappa]]"],
          ["Serverless vs containers", "Containers or managed services for steady load", "Spiky, low-duty-cycle, event-driven work", "Cold starts, execution limits, vendor coupling", "[[serverless]], [[auto-scaling]]"],
          ["Single region vs multi-region", "Single region, multiple zones", "A region outage must not stop you, or users are globally spread and latency matters", "Replication lag, conflicts, data residency, cost", "[[multi-region-architecture]], [[disaster-recovery]]"],
          ["Vertical vs horizontal scaling", "Scale up first while it is cheap", "A single node hits a ceiling or is a single point of failure", "Statelessness, partitioning and coordination", "[[vertical-vs-horizontal]], [[stateless-vs-stateful]]"],
          ["Normalise vs denormalise", "Normalised source of truth", "A read path needs a join across shards or services", "Duplicate data that must be kept in sync", "[[relational-modeling]], [[cqrs]]"],
          ["Search in the database vs a search engine", "Database LIKE or full-text for small sets", "Ranking, typo tolerance, facets, large corpora", "A second store kept in sync by CDC or events", "[[search-engines]], [[change-data-capture]]"],
          ["Cache vs read replica", "Cache for hot keys and expensive computations", "Query patterns are varied and freshness matters more than speed", "Replica lag and cost versus invalidation logic", "[[caching-fundamentals]], [[replication]]"],
          ["Object store vs database for blobs", "Object storage with metadata in a database", "Tiny objects needing transactions with their metadata", "Orphans, two-step upload, consistency between metadata and object", "[[object-storage]], [[cs-dropbox]]"],
          ["Polling workers vs event-triggered", "Event-triggered with a queue", "Strict schedules or no event source", "Scheduler complexity and clock handling", "[[task-scheduling-workflows]], [[cs-job-scheduler]]"]
        ], caption: "Defaults for architecture-level choices. If you pick the non-default, name the requirement that forced it." },
        { t: "callout", kind: "warn", title: "Defaults that interviewers mark down", text: "Microservices for a team of five, Kafka for a 50 QPS workflow, Cassandra for data that needs joins, a distributed lock for something a unique constraint would solve, and multi-region active-active for an internal tool. Each is a legitimate technology used without a requirement that demands it. See [[common-mistakes]]." },
        { t: "h", text: "Fast failure-handling defaults" },
        { t: "table", head: ["Concern", "Default technique", "Say this", "Deep topic"], rows: [
          ["Transient failure", "Timeout, retry with exponential backoff and jitter, retry only idempotent calls", "'Retries are bounded, jittered and the operation is idempotent.'", "[[retries-backoff-jitter]], [[idempotency-exactly-once]]"],
          ["Failing dependency", "Circuit breaker, bulkhead, fallback", "'We fail fast and degrade instead of queueing behind a dead service.'", "[[circuit-breaker-bulkhead]]"],
          ["Overload", "Rate limit, load shed, backpressure", "'We reject early with 429 or 503 rather than collapse.'", "[[timeouts-load-shedding]], [[dead-letter-backpressure]]"],
          ["Hot key", "Cache replication, key salting, local cache, request coalescing", "'The top key is cached in process and requests are coalesced.'", "[[cache-pitfalls]], [[resharding-hotspots]]"],
          ["Node loss", "Replication, health checks, automatic failover", "'No single node holds the only copy or the only role.'", "[[failure-modes-spof]], [[failure-detection]]"],
          ["Bad deploy", "Canary, feature flag, fast rollback", "'We ship to 1 percent first and watch the error budget.'", "[[deployment-strategies]], [[slo-sla-sli]]"],
          ["Regional outage", "Replicate state across regions, DNS or anycast failover, rehearsed runbook", "'RPO is seconds, RTO minutes, and we exercised it.'", "[[disaster-recovery]], [[multi-region-architecture]]"]
        ], caption: "One row per failure class. Pair the technique with what you observe: [[observability]]." }
      ]
    },
    {
      id: "justify-phrases",
      title: "Phrases to justify a choice",
      blocks: [
        { t: "p", text: "Interviewers listen for reasons attached to choices. These sentence frames are short enough to say without breaking your flow. Replace the placeholders with your own numbers and requirements; reciting them without substance is worse than silence." },
        { t: "table", head: ["Situation", "Sentence frame"], rows: [
          ["Stating a default", "'I would start with X, because at our scale of N it is the simplest thing that meets requirement R.'"],
          ["Naming the cost", "'The price of X is C. For this system C is acceptable because Z.'"],
          ["Showing the flip", "'If the requirement changes to Q, for example we need cross-region writes, I would move to Y.'"],
          ["Rejecting an alternative", "'I considered Y, but it adds C2 and our load of N does not justify it.'"],
          ["Quantifying", "'That is roughly N requests per second, so one node is enough, and I would add a replica for availability rather than for capacity.'"],
          ["Splitting by data type", "'Money needs strong consistency; the activity feed can lag by seconds, so they get different stores.'"],
          ["Facing uncertainty", "'I do not know the exact figure, so I will assume N and note it; the design survives if it is off by 5x.'"],
          ["Taking a hint", "'That is a good point: it breaks assumption A. Let me adjust by doing B.'"],
          ["Choosing technology", "'Any store with property P works. I will use Postgres here, because the team and tooling already exist.'"],
          ["Closing a section", "'To summarise: X for writes, Y for reads, the main risk is R, and I would watch metric M.'"]
        ], caption: "Frames, not scripts. Variety and real numbers make them sound like you." },
        { t: "compare", title: "Weak versus strong justification", items: [
          { name: "Weak", pros: ["Fast to say"], cons: ["'I will use Kafka because it is scalable.' No requirement, no cost, no alternative.", "Interviewer must pull the reasoning out of you", "Signals memorised architecture"], useWhen: "Never. This is the pattern [[common-mistakes]] warns about." },
          { name: "Strong", pros: ["'Notifications can be delayed by seconds and may spike 50x during a campaign, so I put a queue between the API and the senders. It absorbs bursts and lets each channel retry on its own. The cost is eventual delivery and duplicate handling, so each message carries an idempotency key.'", "Requirement, mechanism, cost and mitigation in four sentences"], cons: ["Takes 20 seconds, which you must budget for"], useWhen: "Every significant component. Use the long form for the two or three decisions that carry the design, and the short form elsewhere." }
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "How defaults get misapplied",
      blocks: [
        { t: "list", items: [
          "**Quoting the default without the number.** 'Cache-aside' means little until you say the hit ratio you expect and what happens on the cold start. Pair each pick with one figure.",
          "**Treating a table row as exclusive.** Real systems mix: Postgres for orders, Redis for sessions, Kafka for events, S3 for blobs. Different data, different rows.",
          "**Choosing by brand name.** 'We use DynamoDB' is a product, not a property. Name the property (single-key lookup, tunable consistency) so the interviewer can see the reasoning even if they use a different product.",
          "**Ignoring the operational row.** Every extra component is more to deploy, monitor and page about. Count it as a cost, as in [[monolith-vs-microservices]].",
          "**Forgetting the flip condition.** A default presented as absolute sounds dogmatic. A default with its flip condition sounds experienced.",
          "**Over-applying 'exactly-once'.** It is a property inside a boundary. Everywhere else, build idempotency. See [[idempotency-exactly-once]]."
        ] },
        { t: "callout", kind: "sde2", title: "What separates SDE-2 from SDE-1 here", text: "An SDE-1 names a good component. An SDE-2 names it, states what it costs, says what they would watch to know it is failing, and mentions the condition under which they would replace it. The cheat sheet gives you the first half of that sentence; your numbers and your system give you the rest. The ladder is described in [[sde2-vs-sde1-vs-sde3]]." }
      ]
    }
  ],
  takeaways: [
    "Every decision needs four things said aloud: the choice, the requirement that drives it, the cost, and the condition that would change it.",
    "Defaults that win most of the time: relational DB, cache-aside with TTL, single-leader async replication, hash sharding with many logical shards, at-least-once plus idempotency, saga over 2PC, REST outside and gRPC inside, hybrid fan-out for feeds.",
    "Decide consistency per operation, not per system: strong for money, stock and uniqueness, eventual for feeds, counters and search.",
    "A queue distributes tasks; a log distributes facts that many consumers may replay. Pick by whether you need replay and multiple readers.",
    "Consensus for the small control plane, gossip for the large data plane.",
    "Do not pay for complexity you cannot justify with a number: monolith before microservices, one region before many, batch before stream.",
    "A cheat sheet is a lookup for the default. The interview score comes from the flip conditions and numbers you add."
  ],
  interviewQuestions: [
    { q: "You proposed Kafka between two services. Why not a plain queue, or a direct call?", level: "SDE-2", hint: "Tie the choice to replay, fan-out and ordering requirements, not to popularity.",
      answer: ["Direct call: fine if the caller needs the answer now and the callee is reliable; otherwise failure and latency cascade, so add a buffer.", "Plain queue: right for task distribution with per-message retries and DLQ, no replay needed.", "Log (Kafka): chosen only if multiple independent consumers read the same events, replay or reprocessing is needed, or throughput is very high; ordering is per partition, so choose the partition key by the entity needing order.", "Cost: operating a cluster, consumer offset management, hot partitions; I would use a managed queue if none of those requirements exist."] },
    { q: "Defend strong consistency for part of your system and eventual consistency for another part.", level: "SDE-2", hint: "Split by operation and consequence of a stale read.",
      answer: ["Identify operations where a stale read causes an incorrect irreversible outcome: oversell, double spend, duplicate username.", "Serve those from the leader or a quorum, or inside a transaction; accept higher latency and lower availability under partitions.", "For feeds, counts and search, use replicas, caches and async pipelines; staleness is bounded by lag and users cannot tell.", "Provide read-your-writes for the user's own changes so the eventual path still feels correct."] },
    { q: "When would you pick 2PC over a saga?", level: "SDE-3", hint: "Think about who controls the participants and what you can tolerate during failure.",
      answer: ["2PC when all participants are databases you control in one failure domain, atomicity is a hard requirement, and short blocking is tolerable.", "Costs: coordinator is a blocking point, locks held across phases, poor availability and cross-service coupling.", "Saga for cross-service flows: local transactions plus compensations, eventually consistent, with idempotent steps and an outbox so events are not lost.", "In both cases, design so the invariant lives in one place if possible, which avoids either."] },
    { q: "Pick a rate-limiting algorithm for a public API and defend it.", level: "SDE-2", hint: "Burst tolerance, state size, accuracy, and where it runs.",
      answer: ["Token bucket: allows bursts up to capacity, steady refill rate, two numbers of state per key.", "Run it in the gateway with Redis for shared state (atomic script) so all gateway nodes agree; local approximations if exact limits are not required.", "Choose the failure mode: fail open to protect availability, or fail closed to protect the backend; say which and why.", "Mention alternatives: sliding window counter for fewer boundary artefacts, leaky bucket to shape load into a fragile backend."] }
  ],
  quiz: [
    { q: "Your product catalogue is read 500 times for every write, items are nested documents, and slight staleness is fine. What is the most defensible first design?", options: ["Shard a relational database by product id from day one", "Primary store of your choice with a cache-aside layer and TTL in front of it, add read replicas if needed", "Write-back cache with asynchronous persistence to the database", "Distributed lock around every read to ensure freshness"], answer: 1, explain: "Read-heavy, tolerant of staleness: cache-aside with TTL is the default. Sharding before measuring is premature, write-back risks losing writes for no benefit, and locking reads destroys the throughput you are trying to gain." },
    { q: "A notification service must send 50 million push messages after a marketing campaign starts, and each message may be retried. The sender providers rate-limit you. Which structure fits?", options: ["Write to a queue, workers pull with per-provider rate limits and retry with backoff plus idempotency keys", "Call the provider synchronously from the API handler", "Use 2PC between the API and each provider", "Store all messages in the user's browser and wait for them to poll"], answer: 0, explain: "A queue absorbs the spike, workers control the rate the providers see, and retries are safe with idempotency keys. A synchronous call couples API latency to provider limits, 2PC cannot include external providers, and polling is not a delivery mechanism for push." },
    { q: "You use hash(key) mod N to place keys on N cache nodes and then add one node. What is the likely effect?", options: ["About 1/N of the keys move and the hit rate barely changes", "Nothing, because caches are rebuilt on demand and cannot be affected", "Only the new node's keys miss", "Almost every key maps to a different node and the hit rate collapses until the cache warms"], answer: 3, explain: "With mod N, changing N remaps most keys, so most lookups miss and the database takes the load. Consistent hashing is chosen precisely so that only about 1/N of keys move. The tempting wrong answer is the first, which describes consistent hashing, not mod N." },
    { q: "A seat-booking system shows 'about 40 seats left' on the browse page and confirms a seat at checkout. Which consistency mix is right?", options: ["Strong consistency everywhere, including the browse page counter", "Eventual consistency everywhere because it is faster", "Eventual for the browse counter, strong (transactional or conditional write) for the seat reservation itself", "Strong for browse, eventual for the reservation"], answer: 2, explain: "A stale count is harmless, a double-sold seat is not. Splitting by operation gives the browse page cache-friendly speed while the reservation uses a conditional update or transaction. The reverse of the correct answer would oversell." },
    { q: "Three teams each need to consume the same stream of order events, and one team needs to rebuild its read model from last month's events. Which fits best?", options: ["A partitioned log with one consumer group per team and retention long enough to replay", "A traditional queue with one consumer group, since each message is delivered once", "Direct service-to-service calls from the order service to each team", "A shared database table polled by everyone every second"], answer: 0, explain: "Independent consumers plus replay is what a log is for. A traditional queue deletes messages after consumption, so it cannot support replay or independent readers without duplicating queues. Direct calls couple the producer to every consumer, and polling a shared table is a fragile, load-heavy imitation of a log." },
    { q: "A social feed has users with 200 followers on average and a few accounts with 30 million followers. Which fan-out approach is the best default?", options: ["Pure fan-out on write for every account", "Pure fan-out on read for every account", "Hybrid: push for normal accounts, pull and merge at read time for the very large ones", "Broadcast every post to every user's device through WebSockets"], answer: 2, explain: "Pure push multiplies one celebrity post into 30 million writes, pure pull makes every ordinary read slow. A threshold-based hybrid keeps the common case fast and avoids the amplification spike." }
  ],
  flashcards: [
    { front: "Default database choice and when to deviate", back: "Relational by default. Deviate to key-value or wide-column when access is by one key at huge scale or write volume outgrows one primary; deviate to document for whole-entity reads." },
    { front: "Default cache strategy", back: "Cache-aside with a TTL, delete on write, stampede protection for hot keys. Write-back only for tolerable-loss counters." },
    { front: "Queue vs log in one sentence", back: "A queue hands each task to one worker and forgets it; a log keeps ordered facts per partition so many consumers can read and replay them." },
    { front: "2PC vs saga", back: "2PC is atomic but blocking and couples participants; a saga uses local transactions and compensations, scales, and exposes intermediate states." },
    { front: "Consensus vs gossip", back: "Consensus gives a single agreed order from a small majority-based cluster; gossip spreads state to thousands of nodes eventually without a leader." },
    { front: "Default fan-out strategy for a feed", back: "Hybrid: push for normal accounts, pull and merge at read time for celebrity accounts above a follower threshold." },
    { front: "Default rate limiter", back: "Token bucket in Redis keyed per user or API key at the gateway; decide fail-open or fail-closed explicitly." },
    { front: "Default delivery guarantee", back: "At-least-once with idempotent consumers; call it effectively once and never promise end-to-end exactly-once." },
    { front: "Quorum rule for fresh reads", back: "W + R > N so read and write sets overlap; N=3, W=2, R=2 is the common starting point." },
    { front: "Four parts of a justified choice", back: "The choice, the requirement that drives it, its cost, and the condition under which you would switch." },
    { front: "When to pick WebSocket over SSE", back: "When the client also sends frequent messages (chat, collaboration, games). For one-way server push SSE is simpler and works over plain HTTP." }
  ],
  resources: [
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "A free, widely used overview with trade-off notes for each building block; good for gap-filling after this sheet.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The authoritative treatment of replication, partitioning, consistency and transactions behind most rows here.", free: false },
    { title: "Google SRE Book: Embracing Risk", url: "https://sre.google/sre-book/embracing-risk/", type: "book", author: "Google SRE", why: "Shows how to reason about reliability as a cost trade-off rather than an absolute, which is the mindset behind every 'default unless' ruling.", free: true },
    { title: "System Design 101", url: "https://github.com/ByteByteGoHq/system-design-101", type: "repo", author: "ByteByteGo", why: "Illustrated one-page explanations for many of the comparisons in this sheet.", free: true }
  ]
});
