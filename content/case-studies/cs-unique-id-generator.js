SDH.addTopic({
  id: "cs-unique-id-generator",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Unique ID Generator",
  subtitle: "Hand out billions of 64-bit, roughly time-ordered ids from many machines with no coordination on the hot path, and survive clocks that lie.",
  level: 2,
  minutes: 40,
  importance: 2,
  tags: ["snowflake", "id-generation", "uuid", "clock-skew", "zookeeper", "etcd", "ticket-server", "ordering"],
  prereqs: ["id-generation", "time-and-clocks", "back-of-envelope"],
  related: ["sharding-partitioning", "leader-election", "consensus-raft-paxos", "service-discovery", "consistent-hashing", "indexing", "b-tree-vs-lsm", "cs-url-shortener", "cs-twitter", "cs-chat-system"],
  summary: "A unique id generator gives every row, message and event in a distributed system a primary key that is globally unique, fits in 64 bits and sorts approximately by creation time. The Snowflake design packs a millisecond timestamp, a worker id and a per-millisecond sequence into one integer so each node can mint ids locally; the hard parts are assigning worker ids safely, handling clocks that jump backwards, and being honest about what ordering you actually get.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "On one database, a primary key is trivial: `AUTO_INCREMENT` hands out 1, 2, 3 and the database serialises it. The moment you have several database shards, several services creating records, or events produced by thousands of app servers, there is no longer one place that can say 'next'. Two shards both insert row 42, and a merge, a join or a message queue now has two different things with the same identity." },
        { t: "p", text: "We are building the facility that fixes this: a **unique id generator** for a large distributed system (think tweets, orders, chat messages, log events). Each id must be globally unique and fit in a 64-bit integer so indexes stay small and ids are cheap to compare and store. Ideally ids sort roughly by creation time, so 'newest first' queries and B-tree inserts behave well. And it must hand them out fast, without every caller waiting on a central lock." },
        { t: "p", text: "This is a deceptively rich interview question. It looks like 'use a UUID', and the discussion is really about **time**: what a clock is, why distributed clocks cannot be trusted, and what 'ordered' can honestly mean. For the concept background see [[id-generation]] and [[time-and-clocks]]; here we design the full service and its failure modes." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'Let me pin down the properties first: 64-bit, unique, roughly time-sortable, no central bottleneck, and ask whether strict global ordering is required, because that changes the design completely.' Asking about ordering early is the single best move on this problem." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Every id is unique across the whole system and all time", "The one non-negotiable property. Duplicate ids corrupt data silently."],
          ["Functional", "Numeric, fits in 64 bits (signed bigint)", "Half the size of a UUID in every primary and secondary index, and natively supported by every database and language."],
          ["Functional", "Roughly sortable by creation time (k-sorted)", "Newer ids are greater, except within a small window (milliseconds, across nodes). Enables time-ordered pagination and good index locality."],
          ["Functional", "Generate at least 10,000 ids per second per node and ~1M/s fleet-wide", "Fixed by the capacity math below."],
          ["Non-functional", "Latency under 1 ms (embedded) or 5 ms p99 (remote service)", "IDs are on the write path of everything."],
          ["Non-functional", "Highly available; no single point of failure", "If id generation is down, nothing can be created."],
          ["Non-functional", "No coordination between nodes on the request path", "Coordination (consensus, locks) costs latency and availability."],
          ["Non-functional", "Survive clock problems: skew, backward jumps, restarts", "The reason this is an interview question."]
        ], caption: "Requirements. 'Roughly sortable' is deliberately weaker than 'globally ordered'." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "**Strict global ordering or causal ordering.** If two events on different machines must be ordered by 'happened before', ids alone cannot give it. That needs a single sequencer, a consensus log or hybrid logical clocks ([[time-and-clocks]]). We state what we do provide and where it stops.",
          "**Gapless sequences** (invoice numbers with no holes). Distributed generators produce gaps (crashed nodes, skipped ranges). Legally required sequential numbers are a separate, transactional design on one database.",
          "**Unguessable ids.** Snowflake ids are predictable and leak creation time and volume. If ids appear in URLs as capabilities, use random tokens (see [[cs-pastebin]]) or encrypt/shuffle the id at the edge.",
          "**Human-friendly ids** (short links, order references). A 64-bit integer is 19 digits; vanity codes are a presentation layer, see [[cs-url-shortener]]."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "Must ids be strictly increasing across the whole system, or is 'roughly by time' enough? (The most important question.)",
          "How many ids per second at peak, and how many machines produce them?",
          "Is 64 bits a hard limit, or can we use 128 bits (UUID/ULID)?",
          "Can the id embed a timestamp, or is leaking creation time a problem?",
          "Do ids need to work across multiple data centres or regions?",
          "Is generation embedded in each service (library) or a separate service called over the network?",
          "What is the expected lifetime of the id space (decades)?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: a large consumer platform producing **500 million ids per day** (posts, messages, events), **3x peak factor**, a **5-year horizon for storage math**, and a **1,024 node cap** by design. We also derive the capacity of the Snowflake layout: 1 unused sign bit, **41 bits of milliseconds since a custom epoch**, **10 bits of machine id** (1,024 workers) and **12 bits of sequence** per millisecond. 1 + 41 + 10 + 12 = 64." },
        { t: "calc", title: "ID generator: demand and layout capacity", lines: [
          { label: "IDs per day", expr: "assumption", result: "5e8" },
          { label: "Average ids per second", expr: "5e8 / 86,400", result: "~5,787 /s" },
          { label: "Peak ids per second (3x)", expr: "5,787 x 3", result: "~17,400 /s" },
          { label: "IDs per node, 20 generator nodes at peak", expr: "17,400 / 20", result: "~870 /s per node" },
          { label: "Sequence capacity per ms per worker", expr: "2^12", result: "4,096 ids per millisecond" },
          { label: "Capacity per worker per second", expr: "4,096 x 1,000", result: "4.096e6 /s" },
          { label: "Headroom vs. peak demand per node", expr: "4.096e6 / 870", result: "~4,700x" },
          { label: "Workers addressable (10 bits)", expr: "2^10", result: "1,024" },
          { label: "Theoretical fleet capacity", expr: "1,024 x 4.096e6", result: "~4.19e9 ids/s" },
          { label: "Timestamp range (41 bits)", expr: "2^41 ms = 2,199,023,255,552 ms", result: "~2.2e12 ms" },
          { label: "Timestamp range in years", expr: "2.199e12 / (1,000 x 86,400 x 365.25)", result: "~69.7 years from the custom epoch" },
          { label: "IDs in 5 years", expr: "5e8 x 365 x 5", result: "9.1e11 (well under 2^63 = 9.2e18)" },
          { label: "Index bytes for ids only, 5 years, bigint", expr: "9.1e11 x 8 B", result: "~7.3 TB" },
          { label: "Same with UUID (16 B)", expr: "9.1e11 x 16 B", result: "~14.6 TB (2x)" },
          { label: "Network, remote service at peak", expr: "17,400 x ~100 B request+response", result: "~1.7 MB/s (negligible)" }
        ], note: "Assumptions as stated. Key insight: fleet-wide peak demand (about 17k ids/s) is more than two orders of magnitude (about 240x) below what a single worker can mint (4.1M/s), so the number of generator nodes is decided by availability and latency, not by capacity." },
        { t: "viz", id: "snowflake-id", caption: "Change the bit allocation between timestamp, worker id and sequence and watch lifetime, worker count and per-millisecond capacity trade off against each other." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**Throughput is a non-issue**, so do not design around it. Spend the design budget on correctness under clock and failure scenarios.",
          "**Timestamp bits set the lifetime.** 41 bits of milliseconds is about 69.7 years from a custom epoch (Twitter's was 2010; pick a recent date, such as the project start, to maximise remaining life). Running out is a decades-away problem but real: ids stop being valid when the clock passes epoch + 69.7 years.",
          "**Worker bits cap the fleet.** 10 bits is 1,024 workers. If you have 20,000 microservice instances each embedding a generator you will run out; either use fewer, larger generator pools, or take bits from the sequence (we have 4,700x headroom there).",
          "**Sequence bits are almost free to trade.** Moving 4 bits from sequence to worker id (8 bits of sequence = 256 ids/ms/worker = 256,000/s per worker, still about 290x our per-node peak) lets you address 16,384 workers.",
          "**64 bits vs 128 bits matters in aggregate:** 7.3 TB vs 14.6 TB of index bytes just for primary keys, before secondary indexes copy the key into every entry ([[indexing]])."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "There are two deployment shapes and the API follows from the choice. As an **embedded library**, the API is a function: `long id = generator.nextId()`, no network, sub-microsecond. As a **service**, ids are fetched over RPC, which costs a network hop but centralises worker-id management and keeps application services simple. Large systems usually do both: a library inside the id service, and the id service called by teams that cannot embed it." },
        { t: "code", lang: "text", code: "// gRPC (internal), one round trip, supports batches\nservice IdService {\n  rpc Next(NextRequest) returns (NextReply);\n  rpc NextBatch(BatchRequest) returns (BatchReply);\n}\n\nPOST /v1/ids                       (HTTP equivalent)\n{ \"count\": 100, \"namespace\": \"orders\" }\n\n200 OK\n{\n  \"ids\": [\"1791234567890123456\", \"1791234567890123457\", ... ],\n  \"issued_at\": \"2024-05-01T10:15:00.123Z\",\n  \"generator\": \"idgen-eu-1-17\"\n}", caption: "IDs are returned as strings in JSON. A 64-bit integer exceeds JavaScript's 2^53 safe-integer range, so numeric JSON ids silently lose precision in browsers and many JSON libraries." },
        { t: "list", ordered: false, items: [
          "**Batching.** Callers that insert many rows request `count` ids in one call (capped at, say, 1,000). It amortises the RPC; ids within a batch are consecutive in the same millisecond or successive ones.",
          "**Idempotency.** The call is intentionally *not* idempotent: each call returns fresh ids. A retried call after a timeout wastes the first batch, which is harmless because gaps are allowed. Do not add an idempotency key; callers that need 'same id on retry' should generate the id once and persist it with their own request id ([[idempotency-exactly-once]]).",
          "**Decode endpoint.** `GET /v1/ids/{id}` returns the timestamp, worker id and sequence for debugging ('which node issued this id?'). Extremely useful in incident response.",
          "**Auth and limits.** Internal service identity (mTLS); per-caller rate limits on batch size so one buggy caller cannot drain sequence space ([[rate-limiting-algorithms]]).",
          "**Errors.** `503 Unavailable` with retry hint if the node's clock is untrustworthy (see deep dive 1); the client library fails over to another generator. The service never returns an id it is unsure is unique."
        ] },
        { t: "callout", kind: "tip", title: "Library or service?", text: "Embedded library: fastest, no extra hop, but every service needs a worker id, so you need an assignment mechanism for thousands of processes. Dedicated service: a few dozen nodes with managed worker ids, simpler to reason about and monitor, at the cost of a network call per id or batch. Many companies start with a service because worker-id management is easier to get right once." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "p", text: "A Snowflake generator is almost stateless: ids are computed from the clock, a worker id and an in-memory counter. The only durable state is the **worker-id registry** (who currently owns which worker id) and, optionally, a **high-water-mark timestamp** per worker to survive restarts safely. That state is tiny (1,024 rows) but must be strongly consistent: two nodes holding the same worker id will produce duplicate ids." },
        { t: "table", head: ["Data", "Store", "Shape", "Why"], rows: [
          ["Worker id leases", "etcd or ZooKeeper (CP coordination service)", "key `/idgen/workers/{worker_id}` -> {owner}, held by an ephemeral node or lease; plus a **persistent** key `/idgen/last_ts/{worker_id}` that survives lease expiry", "Needs linearisable compare-and-set and automatic expiry if the owner dies ([[leader-election]], [[consensus-raft-paxos]], [[service-discovery]])."],
          ["Last issued timestamp", "Local disk (and periodically registry)", "single 8-byte value per worker, flushed every second", "After a crash and fast restart, never issue an id with a timestamp at or below one already issued."],
          ["Layout config", "Config store, versioned", "epoch, bit widths, datacenter map", "Changing it requires a new id format version; rarely changes."],
          ["The ids themselves", "Not stored by the generator", "-", "Consumers store ids in their own tables. The generator keeps no per-id record."]
        ], caption: "State the generator needs. There is no table of issued ids." },
        { t: "h", text: "Why a coordination service and not a regular database?" },
        { t: "compare", title: "Where to keep the worker-id registry", items: [
          { name: "etcd / ZooKeeper lease (chosen)", pros: ["Linearisable CAS plus leases (TTL) or ephemeral nodes: if the process dies, the id is released automatically after the session timeout.", "Built for small, critical, consistent data; watches notify others.", "Already present in most clusters (Kubernetes uses etcd)."], cons: ["An extra dependency, needed only at node startup and lease renewal, not per id.", "Session timeouts mean a crashed node's id is unavailable for seconds to tens of seconds."], useWhen: "Dynamic fleets with autoscaling and restarts." },
          { name: "Static configuration", pros: ["No dependency; deterministic; easy to audit."], cons: ["Operational discipline needed: duplicates from copy-paste mistakes are silent and catastrophic.", "Poor fit for autoscaling or containers."], useWhen: "A tiny fixed fleet, for example three or four ticket-server-like nodes." },
          { name: "Kubernetes StatefulSet ordinal", pros: ["Pod `idgen-17` has a stable identity; worker id = ordinal; the platform guarantees at most one pod with that name."], cons: ["Ties the scheme to Kubernetes semantics; scaling down and up reuses ids, so you still need the monotonic timestamp guard on restart."], useWhen: "Already on Kubernetes and the generator is a dedicated StatefulSet." },
          { name: "Derive from IP or MAC address hash", pros: ["Zero coordination."], cons: ["Hash collisions in 10 bits are likely (birthday bound near 40 nodes); private IPs repeat across data centres. A duplicate is silent data corruption."], useWhen: "Never for a 10-bit id; acceptable only with enough bits to make collisions astronomically unlikely." },
          { name: "Relational table with UNIQUE(worker_id)", pros: ["Familiar."], cons: ["No built-in lease expiry; you build heartbeats, fencing and cleanup yourself."], useWhen: "If no coordination service exists; add `lease_until` and compare-and-set updates." }
        ] },
        { t: "p", text: "**There is no shard key for the ids themselves**: the generator is horizontally scaled by adding workers, each of which owns a disjoint slice of the id space defined by its worker id. That disjointness is the entire uniqueness argument: two ids from different workers differ in the worker bits, two ids from one worker differ in timestamp or sequence. See deep dive 1." },
        { t: "callout", kind: "note", title: "Consumers' view of the data model", text: "Because ids are time-prefixed, rows in a table keyed by them are inserted in nearly increasing key order. In a B-tree that is ideal: appends go to the right-most leaf and pages fill densely. In a hash-partitioned store it spreads evenly. In a range-partitioned store (HBase, Bigtable) it creates a hot tail partition; there you prefix the key with a hash or reverse the bits ([[sharding-partitioning]], [[resharding-hotspots]])." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: from auto-increment to Snowflake",
      blocks: [
        { t: "p", text: "Walk the interviewer through the evolution. Each step fixes a concrete failure of the previous one." },
        { t: "steps", title: "Evolution of the design", items: [
          { title: "1. Single database AUTO_INCREMENT", text: "Unique, gapless-ish, strictly increasing. Single point of failure and a write bottleneck: every id is a database write. Dead end for a distributed system." },
          { title: "2. Multi-master auto-increment with step", text: "N databases, each `auto_increment_increment = N` with a distinct offset (server 1 emits 1, 3, 5...; server 2 emits 2, 4, 6...). No coordination and survives a failure, but adding a server means reconfiguring all steps, ids from different servers are not time-ordered, and ids are small sequential integers (guessable)." },
          { title: "3. Ticket servers (Flickr)", text: "Two dedicated databases with a single-row `REPLACE INTO Tickets64 (stub) VALUES ('a')` followed by `SELECT LAST_INSERT_ID()`, one handing out odd numbers and one even. Simple and proven for years (variants hand out a batch per call); still a central choke point and not time-sortable." },
          { title: "4. UUIDs", text: "128 bits generated anywhere with no coordination. UUIDv4 is random, which scatters inserts across the whole B-tree (page splits, cache misses) and is twice the size. UUIDv7 (RFC 9562) puts a 48-bit millisecond timestamp first and fixes locality, but is still 128 bits." },
          { title: "5. Snowflake: pack time, worker and sequence into 64 bits", text: "Every node mints ids locally from its clock, its worker id and a counter. No network on the hot path, 64 bits, sortable by time. The cost is that we now depend on clocks and on worker-id assignment, which the deep dives address." }
        ] },
        { t: "diagram", dir: "LR", caption: "Production shape: a fleet of Snowflake generator nodes with worker-id leases in etcd, clock discipline via NTP/chrony, and client libraries that fail over.", nodes: [
          { id: "svc", label: "Application services", kind: "service", sub: "orders, messages, ..." },
          { id: "lib", label: "ID client library", kind: "service", sub: "batching, failover" },
          { id: "lb", label: "Service discovery / LB", kind: "lb" },
          { id: "g1", label: "ID generator node A", kind: "worker", sub: "worker id 17" },
          { id: "g2", label: "ID generator node B", kind: "worker", sub: "worker id 18" },
          { id: "g3", label: "ID generator node C", kind: "worker", sub: "worker id 19" },
          { id: "etcd", label: "etcd cluster", kind: "db", sub: "worker-id leases" },
          { id: "ntp", label: "Time source", kind: "external", sub: "chrony, GPS/PTP" },
          { id: "mon", label: "Monitoring", kind: "external", sub: "skew, backward jumps" }
        ], edges: [
          { from: "svc", to: "lib" },
          { from: "lib", to: "lb", label: "NextBatch RPC" },
          { from: "lb", to: "g1" },
          { from: "lb", to: "g2" },
          { from: "lb", to: "g3" },
          { from: "g1", to: "etcd", label: "acquire / renew lease", dashed: true },
          { from: "g2", to: "etcd", dashed: true },
          { from: "g3", to: "etcd", dashed: true },
          { from: "ntp", to: "g1", label: "time sync", dashed: true },
          { from: "g1", to: "mon", label: "metrics", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: node boot and worker-id acquisition" },
        { t: "sequence", caption: "A generator node starts, claims a worker id, and only then starts serving.", actors: [{ id: "n", label: "Generator node" }, { id: "e", label: "etcd" }, { id: "d", label: "Local disk" }, { id: "t", label: "Time source" }], steps: [
          { from: "n", to: "t", text: "verify clock synchronised (offset < 5 ms)", note: "refuse to start if chrony reports unsynchronised" },
          { from: "n", to: "e", text: "find a free worker id: CAS create /idgen/workers/17 with lease TTL 30s" },
          { from: "e", to: "n", text: "granted; persistent last_ts/17 = 1714558500123 from previous owner", dashed: true },
          { from: "n", to: "d", text: "read local last issued timestamp (if any)" },
          { from: "n", to: "n", text: "wait until clock > max(last_ts from registry, local) + safety margin", note: "a stored value lags what was really issued; margin covers the write gap and clock skew (lease TTL is a safe choice)" },
          { from: "n", to: "e", text: "renew lease every 10s; write last_ts every 1s", dashed: true },
          { from: "n", to: "n", text: "start serving; stop immediately if a renewal fails and the lease may be lost", note: "fencing: never issue ids without a valid lease" }
        ] },
        { t: "p", text: "Narration. Nothing is issued before the node proves two things: its clock is healthy, and it exclusively owns a worker id. The lease is renewed in the background; if the node cannot renew (network partition from etcd), it stops serving **before** the lease could expire in etcd and be given to someone else, which is the fencing rule that prevents two live nodes sharing a worker id. The wait on `last_ts` handles a crash and restart within the same few milliseconds on a clock that stepped backwards." },
        { t: "h", text: "Core flow 2: generating an id" },
        { t: "sequence", caption: "The hot path is entirely in-process: read clock, compare with last timestamp, assemble bits.", actors: [{ id: "c", label: "Caller" }, { id: "n", label: "Generator (in memory)" }, { id: "k", label: "Clock" }], steps: [
          { from: "c", to: "n", text: "nextId()" },
          { from: "n", to: "k", text: "read monotonic-adjusted time in ms" },
          { from: "k", to: "n", text: "t = 1714558500124", dashed: true },
          { from: "n", to: "n", text: "t == last? seq = (seq+1) & 4095; if seq wrapped, spin until next ms. t > last? seq = 0", note: "t < last means the clock moved backwards: wait if tiny, reject if large" },
          { from: "n", to: "n", text: "id = ((t - EPOCH) << 22) | (workerId << 12) | seq" },
          { from: "n", to: "c", text: "return 64-bit id", dashed: true }
        ] },
        { t: "p", text: "Narration. The method needs one lock (or a compare-and-swap on a single `long` that packs last timestamp and sequence) to keep `last` and `seq` consistent across threads. Per-id cost is tens of nanoseconds, which is why one worker can mint millions per second." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: the Snowflake layout, and clocks that go backwards",
      blocks: [
        { t: "h", text: "Why this layout works" },
        { t: "code", lang: "text", code: " 0 | 41 bits: ms since custom epoch | 10 bits: worker id | 12 bits: sequence\n[S]  [timestamp .......................] [worker .........] [sequence ......]\n bit 63                                                           bit 0\n\nid = ((now_ms - EPOCH) << 22) | (worker_id << 12) | sequence", caption: "Twitter Snowflake layout (the original split the 10 worker bits into 5 datacenter + 5 machine). The sign bit stays 0 so ids are positive in signed 64-bit types." },
        { t: "list", ordered: false, items: [
          "**Uniqueness by partitioning the space.** Different workers differ in bits 12-21. The same worker in different milliseconds differs in the timestamp. The same worker in the same millisecond differs in the sequence. No two ids can be equal unless the same worker issues the same sequence in the same millisecond, which the generator prevents by construction.",
          "**Sortability.** The timestamp occupies the high bits, so comparing ids as integers compares time first. Two ids from the same worker are strictly increasing. Across workers, order is correct to within clock skew plus one millisecond: if node A's clock is 3 ms ahead of node B's, an id minted later on B can be smaller than one minted earlier on A.",
          "**Local epoch.** Subtracting a custom epoch keeps the 41-bit field from being wasted on the 1970 to 2010 gap. Moving the epoch is a one-way decision: all existing ids assume it.",
          "**Instagram's variant** uses 41 bits of time, 13 bits for a logical shard id (8,192 shards) and 10 bits of a per-shard sequence generated inside PostgreSQL, so the database shard that stores the row also mints its id; ids then map directly to shards and need no separate generator fleet."
        ] },
        { t: "h", text: "Clock problems: the real difficulty" },
        { t: "p", text: "The generator's correctness depends on time never repeating or going backwards on one worker. Real clocks break that promise. NTP can **step** the clock backwards when it finds a large offset (slewing, which adjusts the rate gradually, is safe; stepping is not). Virtual machines pause and resume. Unsmeared leap seconds, operator mistakes and hypervisor migration can all cause jumps. If the clock moves back by 2 ms and you keep issuing ids with `(now - epoch)`, you re-issue timestamps with sequences you already used: **duplicate ids**." },
        { t: "compare", title: "Handling a backwards clock", items: [
          { name: "Wait it out (small offsets)", pros: ["Preserves strict monotonicity on this worker; trivial to implement: sleep for the offset and retry."], cons: ["Blocks callers for the duration. Fine for 1 to 5 ms; unacceptable for seconds."], useWhen: "Offset under a small threshold such as 5 ms." },
          { name: "Reject and fail over (large offsets)", pros: ["Never issues a suspect id. The client library retries on another node while this node alarms and removes itself from rotation."], cons: ["Reduced capacity until the clock recovers; requires a healthy peer set."], useWhen: "Offset above the threshold. Our default for anything over 5 ms." },
          { name: "Use a monotonic clock source", pros: ["Anchor wall-clock time once at startup and advance it with `System.nanoTime()` (Java) or `CLOCK_MONOTONIC`, which cannot step backwards; absorbs NTP steps entirely."], cons: ["The ids drift from real time between syncs, so 'timestamp in the id' is approximate; a long-running process accumulates error unless you periodically re-anchor with a slew."], useWhen: "Good defence in depth: combine with waiting and rejection." },
          { name: "Use the logical clock (borrow the last timestamp)", pros: ["Keep issuing at `last_timestamp` and keep incrementing the sequence; never blocks."], cons: ["Sequence space for that millisecond is limited (4,096), so it can overflow quickly; ids no longer reflect real time (hybrid logical clock behaviour, see [[time-and-clocks]])."], useWhen: "Short disturbances where continuing is better than stopping." },
          { name: "Persist and wait at restart", pros: ["Handles the case where the process restarts after a backward step: refuse to serve until clock > last persisted timestamp."], cons: ["Needs a durable high-water mark and the discipline to flush it frequently."], useWhen: "Always, in addition to the above." }
        ] },
        { t: "code", lang: "java", code: "public final class SnowflakeGenerator {\n  private static final long EPOCH = 1704067200000L;   // 2024-01-01T00:00:00Z, project-chosen\n  private static final int WORKER_BITS = 10, SEQ_BITS = 12;\n  private static final long MAX_SEQ = (1L << SEQ_BITS) - 1;\n  private static final long MAX_BACKWARD_WAIT_MS = 5;\n\n  private final long workerId;\n  private long lastTs = -1L;\n  private long seq = 0L;\n\n  public SnowflakeGenerator(long workerId) {\n    if (workerId < 0 || workerId >= (1L << WORKER_BITS)) throw new IllegalArgumentException(\"worker id\");\n    this.workerId = workerId;\n  }\n\n  public synchronized long nextId() throws InterruptedException {\n    long ts = now();\n    if (ts < lastTs) {                       // clock moved backwards\n      long skew = lastTs - ts;\n      if (skew > MAX_BACKWARD_WAIT_MS) throw new ClockMovedBackwardsException(skew);\n      Thread.sleep(skew);\n      ts = now();\n      if (ts < lastTs) throw new ClockMovedBackwardsException(lastTs - ts);\n    }\n    if (ts == lastTs) {\n      seq = (seq + 1) & MAX_SEQ;\n      if (seq == 0) {                        // 4096 ids already used in this millisecond\n        while ((ts = now()) <= lastTs) { Thread.onSpinWait(); }\n      }\n    } else {\n      seq = 0;\n    }\n    lastTs = ts;\n    return ((ts - EPOCH) << (WORKER_BITS + SEQ_BITS)) | (workerId << SEQ_BITS) | seq;\n  }\n\n  private long now() { return System.currentTimeMillis(); }   // production: monotonic-anchored time\n}", caption: "A compact, correct Snowflake core (single-threaded section via synchronized). Production adds monotonic anchoring, metrics, and a startup guard against clock < persisted high-water mark." },
        { t: "callout", kind: "warn", title: "Sequence starts at 0 every millisecond", text: "If most milliseconds see only one id, most ids end in sequence 0. Sharding by `id % N` then piles load on a few shards. Fix by hashing the id before taking the modulus, or by starting each millisecond's sequence at a random offset (careful: random start reduces usable sequence space unless you wrap and track it)." },
        { t: "p", text: "**Clock forward jumps** matter too: if the clock leaps ahead an hour and the node issues ids, then NTP corrects it, you are now 'in the past' relative to ids already issued and stuck waiting or rejecting for an hour. Monitoring should alert on offset beyond a threshold, and nodes should refuse to start with an unsynchronised clock. Many production incidents with Snowflake-style generators are exactly this." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: assigning worker ids safely",
      blocks: [
        { t: "p", text: "Uniqueness rests on one invariant: **no two live generators share a worker id at the same time, and a reused worker id never reuses a timestamp**. Violate either and duplicates appear silently, days later, as unique-constraint errors or, worse, overwritten rows." },
        { t: "h", text: "The lease protocol" },
        { t: "steps", title: "Worker-id lifecycle", items: [
          { title: "Acquire", text: "On startup, find a free worker id with a compare-and-set in the coordination service: create `/idgen/workers/{id}` if absent, with the node's identity and a lease TTL (for example 30 s). Linearisable CAS means two nodes racing for id 17 cannot both succeed ([[consensus-raft-paxos]])." },
          { title: "Renew", text: "A background thread renews the lease every TTL/3 (10 s). The node also writes its current high-water timestamp, about once a second, to a separate persistent key (not one attached to the lease, which vanishes on expiry) so a successor knows roughly when this id was last used." },
          { title: "Fence", text: "If renewal fails (partition, etcd unavailable), the node stops issuing **before** the lease could expire from etcd's point of view. Because both sides measure time on their own clocks, leave a margin: stop at 2/3 of the TTL without a successful renewal. This is the same safety argument as in [[distributed-locks]]: a paused process must not keep acting on a lease it no longer holds." },
          { title: "Release", text: "On clean shutdown, write the final timestamp to the persistent key and delete the lease key so the id can be reused immediately." },
          { title: "Reuse safely", text: "A new owner of id 17 reads `last_ts`, then waits until its own clock exceeds `last_ts` plus a safety margin before issuing. The stored value can be stale (the old owner kept issuing after its last write), so the margin must exceed that gap plus clock skew; the lease TTL is a safe choice. Without the wait, a replacement node whose clock is a few ms behind could mint an id the dead node already minted at the same millisecond and sequence." }
        ] },
        { t: "compare", title: "Strategies compared on the failure that matters: two nodes with the same worker id", items: [
          { name: "Lease in etcd/ZooKeeper with fencing and last_ts wait", pros: ["Mutual exclusion enforced by a consensus-backed store; automatic recovery after crashes; auditable."], cons: ["Startup depends on etcd; lease TTL delays reuse; correct fencing is subtle."], useWhen: "Autoscaled or containerised fleets (our choice)." },
          { name: "Static config per host", pros: ["Simple; no runtime dependency."], cons: ["A cloned VM image or copied config creates duplicates with no detection."], useWhen: "Small fixed fleet with strong deployment tooling and a startup uniqueness check." },
          { name: "StatefulSet ordinal", pros: ["Platform enforces unique, stable names."], cons: ["Still needs the last_ts wait on restart; coupling to the orchestrator."], useWhen: "A dedicated generator StatefulSet." },
          { name: "Random worker id with collision detection", pros: ["No assignment service."], cons: ["10-bit random ids collide among 40 nodes with about 50% probability (birthday bound), so you still need a registry to detect it."], useWhen: "Only with large id spaces, for example 128-bit layouts." }
        ] },
        { t: "h", text: "How many nodes, and what about data centres?" },
        { t: "p", text: "Our demand needs far fewer generators than 1,024; run a dedicated pool of, say, 3 per availability zone across 3 zones in each region (9 nodes) behind discovery, each with its own worker id. Reserve some of the 10 worker bits for the **region or data centre** (for example 2 bits for 4 regions plus 8 bits for nodes within the region, or Twitter's 5+5). Each region then issues ids with no cross-region coordination, and the id also tells you where it was issued. This needs only that worker ids are unique *within* a region's registry, so each region can run its own etcd cluster ([[multi-region-architecture]])." },
        { t: "callout", kind: "sde2", title: "Call out the safety argument", text: "'Uniqueness needs two things: exclusive ownership of a worker id, enforced by a lease with fencing, and monotonic time per worker, enforced by waiting at restart and rejecting when the clock goes backwards. Everything else is performance.' That single sentence shows you understand why the design is correct." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: ordering guarantees and the alternatives",
      blocks: [
        { t: "h", text: "What ordering do Snowflake ids really give?" },
        { t: "table", head: ["Property", "Holds?", "Explanation"], rows: [
          ["Unique across the system", "Yes", "By partitioned bit layout plus lease and monotonic time."],
          ["Strictly increasing per worker", "Yes", "Timestamp then sequence, enforced by the generator."],
          ["Sorted by creation time across workers", "Approximately", "Correct to within clock skew (typically a few ms with NTP/chrony, tens of microseconds with PTP) plus 1 ms granularity."],
          ["Happens-before (causal) order", "No", "If event B was caused by A on another node but that node's clock is behind, id(B) may be less than id(A). Use a single sequencer or hybrid logical clocks for causality ([[time-and-clocks]])."],
          ["Gapless", "No", "Crashed nodes, abandoned batches and unused sequence numbers leave gaps."],
          ["Unguessable", "No", "Time and worker id are visible; consecutive ids are guessable."]
        ], caption: "Be precise about what you promise. Naming the 'No' rows is part of a strong answer." },
        { t: "p", text: "For most product needs, 'sort by id' as a proxy for 'sort by created_at' is exactly right (feeds, message history, cursor pagination). For correctness-critical ordering such as a ledger or per-conversation sequence, do not use ids; use a per-entity sequence number assigned by the single writer for that entity (for example a chat conversation's owning shard assigns `seq` in order, see [[cs-chat-system]])." },
        { t: "h", text: "The alternatives, compared" },
        { t: "table", head: ["Scheme", "Size", "Unique by", "Time-sortable", "Coordination", "Main weakness"], rows: [
          ["DB AUTO_INCREMENT", "64-bit", "Single writer", "Yes (strict)", "Central DB on every id", "SPOF, write bottleneck, guessable"],
          ["Multi-master with step", "64-bit", "Offsets", "No", "Config only", "Painful to add nodes; not ordered"],
          ["Ticket server (Flickr)", "64-bit", "Central counter, two servers odd/even", "Roughly", "A central call per id or batch", "Central choke point; two servers needed for HA"],
          ["UUIDv4", "128-bit", "122 random bits", "No", "None", "Random index inserts; double the size; unreadable"],
          ["UUIDv7 / ULID", "128-bit", "48-bit ms time + random bits", "Yes (ms)", "None", "128-bit; clock skew only affects order, not uniqueness"],
          ["MongoDB ObjectId", "96-bit", "4-byte time + 5-byte random + 3-byte counter", "Yes (seconds)", "None", "Odd size; 1-second granularity"],
          ["Snowflake", "64-bit", "Time + worker + sequence", "Yes (ms)", "Worker-id lease only at startup", "Clock dependence; worker-id management"],
          ["Sonyflake-style (10 ms units)", "63-bit", "39-bit time (10 ms) + 8-bit sequence + 16-bit machine", "Yes (10 ms)", "Same", "Fewer ids per tick; more machines and longer life"],
          ["Segment/range allocation from DB (Leaf-segment style)", "64-bit", "Each service leases a range of 1,000 or more ids from a central counter", "Within a range", "One DB call per range", "Not time ordered across nodes; lost ranges on crash"]
        ], caption: "Alternatives. Uniqueness arguments differ; sortability and size are the usual tie-breakers." },
        { t: "p", text: "**Why UUIDv4 hurts databases.** A random primary key in a B-tree ([[b-tree-vs-lsm]]) inserts at a random leaf each time; with a table larger than memory, nearly every insert is a cache miss and causes page splits, and the clustered index of an InnoDB table fragments. With time-prefixed ids the hot leaf stays in cache and pages fill densely. Measured differences vary, but the direction is consistent and well documented. **UUIDv7** closes most of the gap at the price of 16 bytes." },
        { t: "p", text: "**Decision:** Snowflake-style 64-bit ids from a small dedicated generator service with an embeddable library, worker ids leased from etcd. Choose UUIDv7 instead when ids must be minted by untrusted or disconnected clients (mobile apps, offline-first) where there is no way to lease a worker id, or when 128 bits is acceptable and operations simplicity wins." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale or failure", "What breaks", "Mitigation"], rows: [
          ["10x demand (170k ids/s peak)", "Nothing: one worker can mint 4.1M/s", "Add nodes for availability, not capacity; use batching to cut RPC overhead."],
          ["100x demand, 10k+ producing instances embedding the library", "Worker-id space (1,024) exhausted", "Move 4 to 5 bits from sequence to worker (16,384 to 32,768 workers; sequence drops from 4,096/ms to 256 or 128/ms per worker), or stop embedding and call a pool of generator nodes."],
          ["One node's clock jumps back 50 ms", "That node would issue duplicates", "Node rejects (over 5 ms), alarms, drains itself; clients fail over to peers; restart waits for clock > high-water mark."],
          ["etcd outage", "New nodes cannot acquire ids; existing nodes cannot renew", "Nodes keep serving until 2/3 of the lease TTL, so make TTL long enough for realistic etcd outages (30 to 60 s) and keep etcd highly available (5 members across zones)."],
          ["Network partition: node cut off from etcd but serving", "Lease may expire and be taken by another node", "Fencing: node stops before expiry. Never rely on the node to learn it lost the lease after the fact."],
          ["Datacentre failure", "All workers in the region unavailable", "Other regions mint ids with their own region bits; callers fail over; no cross-region coordination needed."],
          ["Time to epoch exhaustion (~69.7 years)", "41-bit timestamp overflows", "Plan a format version bump decades ahead: new id layout with a new epoch, kept distinguishable (for example by the sign bit or a leading version bit reserved from the start)."]
        ], caption: "What breaks, and what to do." },
        { t: "h", text: "Consumer-side pitfalls at scale" },
        { t: "list", ordered: false, items: [
          "**JavaScript precision.** 64-bit ids exceed 2^53 and become corrupted if parsed as JSON numbers. Always serialise as strings in APIs (Twitter's API returns both `id` and `id_str` for this reason).",
          "**Hot partitions in range-partitioned stores.** Monotonic ids concentrate writes on the newest range. Hash-prefix the key, or reverse bits, or use hash partitioning ([[sharding-partitioning]]).",
          "**Modulo sharding skew** from sequence starting at 0 each millisecond: hash the id first.",
          "**Leaking information.** Timestamp bits reveal creation time and worker bits reveal topology; sequence bits reveal volume per millisecond. Do not expose raw ids when this is sensitive; encrypt or map them at the edge.",
          "**Merging data across systems** that used different epochs or layouts: carry a layout version, or keep old ids in their own namespace."
        ] },
        { t: "h", text: "Caching and availability" },
        { t: "p", text: "There is nothing to cache on the generation path, but client libraries should **prefetch batches** (for example 100 ids at a time) so that a generator outage of a few seconds is invisible: callers drain their local batch while the library fails over. Ids from a prefetched batch are slightly older than their use time, which is harmless because they are still unique and only slightly out of time order." },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Per request there is no consistency protocol: the design is intentionally AP on the data path (every node can serve independently) and CP only on the worker-id registry ([[cap-theorem]]). Uniqueness is guaranteed by construction, which is the strongest form of consistency available without coordination." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not chosen", "When it wins"], rows: [
          ["Single DB AUTO_INCREMENT", "SPOF and write bottleneck; ids only unique per database.", "One database, one writer; small systems."],
          ["Ticket servers", "Central dependency per batch; not time-ordered; operating a dedicated pair of databases.", "Teams with strong MySQL ops that want strictly increasing small ids and low rate."],
          ["UUIDv4", "Random B-tree inserts, 128-bit, not sortable.", "Clients with no coordination possible and no sort need; ids that must be unguessable."],
          ["UUIDv7 / ULID", "128-bit: 2x index size; otherwise attractive.", "Offline clients, minimal ops, ids generated in many untrusted places. A very reasonable default if 128-bit is acceptable."],
          ["Consensus-based sequencer (Raft leader hands out strictly increasing ids)", "Single leader throughput and latency per id (or batch leasing); an availability hit during election.", "Needs a true total order (ledgers, version numbers) at modest rates ([[consensus-raft-paxos]])."],
          ["Hybrid logical clock timestamps as ids", "More bits than 64 for HLC plus node id; more complex.", "Causality matters across nodes ([[time-and-clocks]])."],
          ["TrueTime-style bounded uncertainty (commit wait)", "Needs GPS and atomic clocks.", "Spanner-like external consistency."],
          ["Random worker ids with collision detection", "Birthday collisions at 10 bits.", "Wide layouts (for example 64 random node bits in a 128-bit id)."]
        ], caption: "What we rejected and when it wins." },
        { t: "p", text: "The summary is that **Snowflake trades a hard problem (distributed coordination on every id) for two manageable ones (clock hygiene and worker-id leasing)**. The fact that these are manageable is why the pattern is so widely copied: Twitter's Snowflake, Instagram's shard-embedded ids, Discord's snowflake-style ids and Baidu's and Sonyflake's variants all use the same idea with different bit widths." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. What happens if the clock moves backwards?" },
        { t: "p", text: "Without handling, the node reuses timestamps and sequence numbers it already issued: duplicate ids. Defence in depth: anchor to a monotonic clock so NTP steps cannot reach the generator; if the wall clock does regress, wait for tiny offsets (a few ms), reject for larger ones and fail over to another node; persist a high-water timestamp and wait at restart until the clock passes it by more than the flush interval; alert on any backward event." },
        { t: "h", text: "2. Two nodes accidentally get the same worker id. How bad is it and how do you prevent it?" },
        { t: "p", text: "Very bad: they will emit identical ids whenever they pick the same millisecond and sequence, which at low load happens constantly because sequence usually starts at 0. Prevention is a lease in a consistent store with fencing, so a node stops before its lease can be reassigned. Detection: a periodic canary that writes ids to a uniqueness-checked table, and monitoring for unique-constraint violations on id columns." },
        { t: "h", text: "3. Can I sort events by id to get the order they happened?" },
        { t: "p", text: "Approximately, yes: to within clock skew plus a millisecond across nodes, exactly within one node. If you need true causal order (B happened because of A) you need a different mechanism: a single sequencer for the entity, a version vector, or an HLC. Say clearly which guarantee you give." },
        { t: "h", text: "4. How would you make ids work for a mobile app creating records offline?" },
        { t: "p", text: "The client cannot hold a worker lease from a coordination service reliably. Use UUIDv7 (time-ordered, 74 random bits per RFC 9562 layout) generated on the device and treated as the record's id, or have the server issue a block of ids when online. Server-side validation rejects duplicates via a unique index." },
        { t: "h", text: "5. We have 100,000 microservice instances. 1,024 workers is not enough." },
        { t: "p", text: "Do not make each instance a generator. Run a pool of dedicated generator nodes and let the instances call them with batching; capacity is plentiful (4.1M/s per node). If you must embed, reallocate bits: for example 41 time + 17 worker + 5 sequence (32 per ms per worker, 32,000/s) which supports 131,072 workers, if per-instance demand fits." },
        { t: "h", text: "6. Why do you need the sign bit unused?" },
        { t: "p", text: "So that ids are positive in signed 64-bit types (Java long, SQL BIGINT, Go int64). A set top bit would make ids negative and break ordering and comparison in signed contexts. We pay one bit of the 64 for portability." },
        { t: "h", text: "7. How do you test an id generator?" },
        { t: "p", text: "Property tests: generate 10 million ids across many threads and assert uniqueness and per-thread monotonicity. Inject a fake clock to simulate backward steps, sequence overflow in one millisecond, and restart at the same millisecond. Chaos tests that kill nodes and partition etcd while a canary checks uniqueness end to end." },
        { t: "h", text: "8. Would you rather use a database sequence with range allocation?" },
        { t: "p", text: "It is a legitimate design: each node leases a range of, say, 10,000 ids from a central counter and issues locally. Simple and strictly ordered within a range; ids across nodes are not time-ordered and a crash wastes the unused part of a range (harmless). Snowflake wins when you want time sortability and no central counter, range allocation when you want small dense integers and already have a reliable counter store." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Requirements", "Assumes 'unique, 64-bit'.", "Asks about ordering strength, embedding vs service, regions, and explicitly scopes out gapless and unguessable."],
          ["Options", "Names Snowflake or UUID.", "Walks auto-increment, multi-master, ticket servers, UUIDv4/v7 and Snowflake, saying what each fixes and breaks."],
          ["Capacity math", "Recites the 41/10/12 split.", "Derives 69.7 years, 4,096 ids per ms per worker, 4.1M/s, 1,024 workers, and shows demand is more than two orders of magnitude below even one worker's capacity."],
          ["Clock handling", "'Use NTP.'", "Distinguishes slew vs step, handles backward jumps (wait / reject / monotonic anchor / persisted high-water mark), and refuses to start unsynchronised."],
          ["Worker ids", "'Assign them manually' or 'use the IP'.", "Leases in etcd/ZooKeeper with fencing, waits on last_ts at reuse, and explains the consequences of duplicates."],
          ["Ordering", "'IDs are ordered.'", "States exactly what holds (per worker strict, cross-worker within skew), what does not (causality, gapless), and where HLC or a sequencer is needed."],
          ["Consumer concerns", "Not mentioned.", "JSON precision at 2^53, range-partition hot tails, modulo skew, information leakage."],
          ["Failure thinking", "Replicate the generator.", "Covers etcd outage, partition, region failure, prefetch batching, epoch exhaustion."]
        ], caption: "Calibration for the ID generator." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Using `System.currentTimeMillis()` directly and never discussing what happens when it goes backwards.",
          "Assigning worker ids from the IP address or hostname hash with no collision story.",
          "Claiming Snowflake ids give a total order of events.",
          "Putting a central counter or consensus round on every id request and still calling the design scalable.",
          "Returning 64-bit ids as JSON numbers to a browser.",
          "Choosing a layout without computing the lifetime or worker limit.",
          "Using random UUIDv4 as a clustered primary key at high insert rates without noting the index cost."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "64-bit ids: 41 bits of milliseconds since a custom epoch (about 69.7 years), 10 bits of worker id, 12 bits of sequence (4,096 per ms per worker, 4.1M per second). Each node mints ids locally, so there is no hot-path coordination. Uniqueness depends on exclusive worker ids, leased from etcd with fencing, and monotonic time per worker, guarded by waiting, rejecting large backward jumps, monotonic anchoring and a persisted high-water mark. Ordering is per worker strict and cross-worker within clock skew; causality or gapless needs a different tool. Use UUIDv7 when ids must be minted by disconnected clients." }
      ]
    }
  ],
  takeaways: [
    "A Snowflake id packs 41 bits of milliseconds since a custom epoch (about 69.7 years), 10 bits of worker id (1,024 workers) and 12 bits of sequence (4,096 ids per millisecond, 4.1 million per second per worker) into 63 usable bits; no coordination is needed per id.",
    "Uniqueness rests on two invariants: no two live nodes share a worker id (lease with fencing in etcd or ZooKeeper) and time is monotonic per worker (wait on small backward jumps, reject large ones, persist a high-water mark).",
    "Demand (tens of thousands of ids per second) is orders of magnitude below one worker's capacity, so the number of generators is set by availability and failure domains, not throughput.",
    "Ids are k-sorted: strictly increasing per worker, ordered across workers only to within clock skew plus a millisecond; they do not give causal order and they are not gapless or unguessable.",
    "Random UUIDv4 keys hurt B-tree locality and cost 16 bytes; UUIDv7 and ULID fix locality but stay 128-bit; ticket servers and range allocation are simple but centralise a call per batch.",
    "Serialise 64-bit ids as strings in JSON, hash ids before modulo sharding, and avoid monotonic keys on range-partitioned stores without a hash prefix.",
    "Prefetch batches in the client library so a short generator outage is invisible, and give each region its own bits so regions mint ids independently.",
    "Choose UUIDv7 over Snowflake when ids must be created by disconnected or untrusted clients that cannot hold a worker lease."
  ],
  interviewQuestions: [
    { q: "Design a service that generates unique 64-bit ids for a distributed system.", level: "SDE-2", hint: "Start with what ordering you need, then pick a layout.", answer: ["Clarify ordering (k-sorted vs strict), rate, regions and embed vs service.", "Snowflake layout: 41-bit ms time, 10-bit worker, 12-bit sequence; derive 69.7 years and 4.1M/s per worker.", "Worker ids leased from etcd with fencing; wait on last_ts at reuse; reject or wait on backward clock jumps.", "Compare auto-increment, ticket servers, UUIDv4/v7; state ordering limits and consumer pitfalls (JSON precision, hot tails)."] },
    { q: "What can go wrong with Snowflake ids and how do you defend against it?", level: "SDE-2", hint: "Think clocks and worker ids.", answer: ["Clock stepping backwards produces duplicate ids: use a monotonic clock, wait for small skew, reject large skew, persist the high-water mark.", "Duplicate worker ids: lease with fencing from etcd/ZooKeeper, never derive from IP hashes.", "Sequence overflow in a millisecond: spin to the next ms.", "Epoch exhaustion in ~70 years and worker exhaustion at 1,024: plan a layout version."] },
    { q: "UUIDv4 vs UUIDv7 vs Snowflake: which would you choose and when?", level: "SDE-2", hint: "Size, sortability, coordination, index behaviour.", answer: ["UUIDv4: no coordination, 128-bit, random inserts hurt B-tree locality.", "UUIDv7: 48-bit ms time prefix gives locality, still 128-bit, no coordination, good for offline clients.", "Snowflake: 64-bit, time-sortable, needs worker-id leases and clock hygiene.", "Pick Snowflake for server-side high-volume keys, UUIDv7 for client-generated ids."] },
    { q: "Can you order events by Snowflake id?", level: "SDE-2", hint: "Per node versus across nodes versus causality.", answer: ["Within one worker: strictly increasing.", "Across workers: ordered to within clock skew plus 1 ms.", "Not causal: a later dependent event on a lagging clock can have a smaller id.", "For causal or strict order use a single sequencer per entity, HLC or consensus."] },
    { q: "How do you assign worker ids to autoscaled containers?", level: "SDE-2", hint: "Mutual exclusion plus safe reuse.", answer: ["CAS lease in etcd/ZooKeeper with TTL and background renewal.", "Fencing: stop issuing before the lease can expire when renewals fail.", "On reuse, wait until the local clock exceeds the previous owner's last persisted timestamp by a margin (the stored value may lag).", "Alternatively a StatefulSet ordinal with the same timestamp guard."] },
    { q: "Our JavaScript front end shows wrong ids for some records. Why?", level: "SDE-2", hint: "What is the largest exactly representable integer in a double?", answer: ["JS numbers are IEEE doubles; integers above 2^53 lose precision when parsed from JSON.", "Snowflake ids use up to 63 bits, so low digits are rounded.", "Serialise ids as strings in APIs (and keep numeric types server-side).", "Add contract tests that round-trip ids through the browser's JSON parser."] }
  ],
  quiz: [
    { q: "A generator node's clock steps back 3 ms after an NTP correction. The node keeps using (now - epoch) and a sequence counter that resets on a new timestamp. What happens?", options: ["IDs become unsorted but remain unique", "The node can reissue ids it already minted for those milliseconds, producing duplicates", "The worker id changes automatically", "Nothing, because the sequence bits are random"], answer: 1, explain: "Uniqueness comes from (timestamp, worker, sequence). Re-entering a millisecond the node already used with a restarted sequence repeats triples, creating duplicates. The generator must wait or reject when time goes backwards." },
    { q: "You allocate 41 bits to time, 10 to worker id and 12 to sequence. Demand is 20,000 ids per second across 10 generator nodes. Which statement is correct?", options: ["Each node needs about 2,000 ids/s, far below its 4.1 million/s ceiling, so node count is driven by availability", "The sequence must be widened to cope with 2,000 ids/s", "10 nodes exceed the worker id limit", "The timestamp will overflow in under a year"], answer: 0, explain: "12 bits give 4,096 ids per ms, or 4.096 million per second per worker. 2,000 per second per node is three orders of magnitude lower. 10 workers is far below 1,024, and 41 bits of ms last about 69.7 years." },
    { q: "A table keyed by random UUIDv4 is slowing down on inserts once it exceeds memory. What is the best explanation and fix?", options: ["UUIDs are too long to compare; use shorter strings", "The database lacks a unique index; add one", "Random keys insert at random leaves of the B-tree causing cache misses and page splits; use a time-prefixed id such as Snowflake or UUIDv7", "UUIDs cannot be sharded; switch to modulo sharding"], answer: 2, explain: "Random primary keys destroy index locality. Time-prefixed ids append to a hot right edge of the index. Length matters less than locality, and UUIDs shard fine via hashing." },
    { q: "Two generator pods are accidentally given worker id 17 and both serve low traffic. What is the likely symptom?", options: ["Immediate crash at startup", "Sporadic duplicate-key errors, because both pods often produce sequence 0 in the same millisecond", "Ids from both pods are slightly larger", "None; the datacentre bits disambiguate"], answer: 1, explain: "With low traffic most milliseconds have only sequence 0, so if both pods mint within the same ms their ids are identical. It shows up as rare, random unique violations, which is why leases with fencing are essential." },
    { q: "A browser UI shows ids like 1791234567890123456 as 1791234567890123400 after JSON parsing. What is the root cause?", options: ["The database truncated them", "Snowflake ids contain non-numeric digits", "The server sent them in hexadecimal", "Numbers above 2^53 cannot be represented exactly by JavaScript doubles"], answer: 3, explain: "JavaScript parses JSON numbers into 64-bit floating point values, which have 53 bits of integer precision. Send 64-bit ids as strings." },
    { q: "Node A is leased worker id 17 but is partitioned from etcd for 40 seconds (lease TTL 30 s). It keeps serving. Another node acquires id 17 after expiry. What design rule was violated?", options: ["Fencing: a node must stop issuing before its lease can expire when it cannot renew", "Ids should be random", "Worker ids must be assigned from the IP address", "The sequence should be 16 bits"], answer: 0, explain: "A node cannot know it lost the lease while partitioned, so it must stop issuing ids proactively (for example after 2/3 of the TTL without renewal). Otherwise two live nodes share a worker id." },
    { q: "Which requirement most clearly pushes you from Snowflake toward UUIDv7?", options: ["Time-sortable ids", "Ids minted on offline mobile clients with no way to lease a worker id", "64-bit storage", "Millions of ids per second"], answer: 1, explain: "Snowflake needs an exclusively owned worker id, which disconnected clients cannot obtain safely. UUIDv7 uses a timestamp plus random bits, needing no coordination; Snowflake already gives sortability, 64-bit size and high throughput." }
  ],
  flashcards: [
    { front: "Snowflake bit layout?", back: "1 unused sign bit, 41 bits of milliseconds since a custom epoch, 10 bits of worker id, 12 bits of sequence: id = (t << 22) | (worker << 12) | seq." },
    { front: "How long does 41 bits of milliseconds last?", back: "2^41 ms = about 2.2e12 ms = roughly 69.7 years from the custom epoch." },
    { front: "Capacity of 12 sequence bits?", back: "4,096 ids per millisecond per worker = 4.096 million per second per worker." },
    { front: "What invariants guarantee Snowflake uniqueness?", back: "No two live nodes share a worker id (lease with fencing) and time is monotonic per worker (wait or reject on backward jumps, persist a high-water mark)." },
    { front: "Slew vs step in NTP?", back: "Slewing adjusts clock rate gradually and never goes backwards; stepping jumps the clock and can move it back, which is dangerous for time-based ids." },
    { front: "Why not derive worker ids from the IP hash?", back: "With 10 bits the birthday bound makes collisions likely among a few dozen nodes, and duplicates are silent data corruption." },
    { front: "What ordering do Snowflake ids give?", back: "Strictly increasing per worker, time-ordered across workers only within clock skew plus 1 ms. Not causal, not gapless, not unguessable." },
    { front: "Why are UUIDv4 keys bad for B-trees?", back: "Random inserts hit random leaves: cache misses and page splits. Time-prefixed ids (Snowflake, UUIDv7) append to a hot edge." },
    { front: "Why return 64-bit ids as strings in JSON?", back: "JavaScript doubles represent integers exactly only up to 2^53, so large ids lose precision when parsed as numbers." },
    { front: "What is a Flickr-style ticket server?", back: "A dedicated MySQL table with REPLACE INTO plus LAST_INSERT_ID(); two servers hand out odd and even ids. Simple and proven, but a central call to get ids and not strictly time-sortable." },
    { front: "When choose UUIDv7 over Snowflake?", back: "When ids are generated on clients or in places that cannot hold a worker-id lease, or when 128-bit size is acceptable and operations simplicity matters most." }
  ],
  resources: [
    { title: "Twitter Snowflake (archived repository)", url: "https://github.com/twitter-archive/snowflake", type: "repo", author: "Twitter", why: "The original service and the 41/10/12 layout, including its approach to worker ids and clock regression handling.", free: true },
    { title: "Ticket Servers: Distributed Unique Primary Keys on the Cheap", url: "https://code.flickr.net/2010/02/08/ticket-servers-distributed-unique-primary-keys-on-the-cheap/", type: "article", author: "Flickr Engineering", why: "The classic central-counter alternative, with the REPLACE INTO trick and the odd/even pair; know it to contrast with Snowflake.", free: true },
    { title: "RFC 9562: Universally Unique IDentifiers (UUIDs)", url: "https://www.rfc-editor.org/rfc/rfc9562", type: "docs", author: "IETF", why: "The standard that defines UUIDv7 and its time-ordered layout, including guidance on monotonicity and clock handling.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The chapter on the trouble with distributed clocks explains why timestamps cannot be trusted for ordering, the root of every clock-handling decision here.", free: false },
    { title: "etcd documentation", url: "https://etcd.io/docs/latest/", type: "docs", author: "etcd", why: "Leases, compare-and-swap transactions and watches: the primitives behind the worker-id registry.", free: true }
  ],
  viz: ["snowflake-id"]
});
