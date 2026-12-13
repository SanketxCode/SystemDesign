SDH.addTopic({
  id: "replication",
  track: "storage",
  kind: "concept",
  title: "Database Replication",
  subtitle: "Keeping copies of the same data on several machines, and what you trade for each way of doing it.",
  level: 2,
  minutes: 36,
  importance: 3,
  tags: ["replication", "leader-follower", "failover", "quorum", "replication-lag"],
  prereqs: ["transactions-acid"],
  related: ["sharding-partitioning", "quorums", "replication-lag-patterns", "consistency-models", "leader-election", "change-data-capture", "multi-region-architecture", "cap-theorem"],
  summary: "Replication copies data across machines for durability, read scale and low latency. This topic covers single-leader, multi-leader and leaderless designs, synchronous, asynchronous and semi-synchronous shipping, statement, WAL and logical replication formats, failover hazards, and the replication-lag anomalies every read-replica design must handle.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: three reasons to keep more than one copy",
      blocks: [
        { t: "p", text: "Imagine the only copy of your company's customer ledger sits on one server. The disk fails and the business is gone. That is the first reason to replicate: **durability and availability**. Keep copies on other machines (ideally other racks and zones) so that losing one machine loses nothing, and a copy can take over serving traffic." },
        { t: "p", text: "The ledger server is also busy: 95 percent of requests are reads, and one machine cannot answer them all. Copies can serve reads in parallel: **read scalability**. And your users in Singapore are 200 ms away from a server in Virginia. A copy in Singapore gives them local reads: **latency**. Replication is the tool for all three." },
        { t: "p", text: "The catch is the hard part. The moment data lives in two places, someone must decide how a change reaches the other copy, what a reader sees while the change is in flight, and what happens if the machine that accepts writes dies. All of replication design is about those decisions. Note that replication copies the **same** data to several nodes, whereas [[sharding-partitioning]] splits **different** data across nodes. Real systems do both: each shard is replicated." },
        { t: "callout", kind: "analogy", title: "The head office and its branches", text: "Single-leader replication is a head office that publishes every price change; branches copy them with some delay and answer customer questions locally. Multi-leader is several regional offices that each set prices and exchange updates, with arguments when they disagree. Leaderless is a committee where any member can write and a decision needs a majority to confirm." }
      ]
    },
    {
      id: "how-it-works",
      title: "Single-leader replication (leader and followers)",
      blocks: [
        { t: "p", text: "The most common design, used by PostgreSQL, MySQL, SQL Server, Oracle, MongoDB replica sets and Redis. One node, the **leader** (primary, master), accepts all writes. It records each change in a replication log and ships it to **followers** (replicas, secondaries), which apply changes in the same order. Reads can go to the leader or to followers." },
        { t: "diagram", dir: "LR", caption: "Single-leader replication. Writes go to the leader; the log streams to followers; reads can be spread over followers.", nodes: [
          { id: "app", label: "Application", kind: "client" },
          { id: "lead", label: "Leader", kind: "db", sub: "accepts writes" },
          { id: "f1", label: "Follower 1", kind: "db", sub: "same zone" },
          { id: "f2", label: "Follower 2", kind: "db", sub: "other zone" },
          { id: "f3", label: "Follower 3", kind: "db", sub: "other region" }
        ], edges: [
          { from: "app", to: "lead", label: "writes" }, { from: "lead", to: "f1", label: "log stream" }, { from: "lead", to: "f2", label: "log stream" }, { from: "lead", to: "f3", label: "log stream" },
          { from: "app", to: "f1", label: "reads", dashed: true }, { from: "app", to: "f2", label: "reads", dashed: true }
        ] },
        { t: "h", text: "Synchronous, asynchronous and semi-synchronous" },
        { t: "p", text: "When does the leader tell the client \"committed\"? That choice defines the durability and latency of the whole system." },
        { t: "sequence", caption: "Synchronous follower: the commit waits for the follower. Asynchronous follower: the commit does not wait, so the follower lags.", actors: [{ id: "c", label: "Client" }, { id: "l", label: "Leader" }, { id: "fs", label: "Sync follower" }, { id: "fa", label: "Async follower" }], steps: [
          { from: "c", to: "l", text: "INSERT ... COMMIT" },
          { from: "l", to: "fs", text: "ship log record" },
          { from: "l", to: "fa", text: "ship log record (not awaited)", dashed: true },
          { from: "fs", to: "l", text: "ack: durable on follower" },
          { from: "l", to: "c", text: "COMMIT OK", note: "async follower may still be behind" }
        ] },
        { t: "table", head: ["Mode", "Commit waits for", "If leader dies right after commit", "Cost"], rows: [
          ["Asynchronous", "Only the leader's own log flush", "Recent acknowledged writes may be lost if no follower had them", "None; lowest latency; followers lag"],
          ["Synchronous (all)", "Every follower", "No acknowledged write is lost", "One slow or dead follower blocks writes; poor availability"],
          ["Semi-synchronous", "At least one follower (or a quorum)", "Lost only if both leader and that follower fail together", "Commit latency includes one round trip; the standard compromise"]
        ], caption: "MySQL calls the middle option semi-sync; PostgreSQL offers synchronous_standby_names with quorum syntax; MongoDB uses write concern w:majority; Raft-based systems always commit on a majority." },
        { t: "p", text: "Fully synchronous replication to all followers is rare because availability becomes the product of all node availabilities. The pragmatic design is **one synchronous follower (or a majority) plus asynchronous others**: one hot standby always has every committed write, and if it falls over, another follower is promoted to synchronous." },
        { t: "h", text: "What exactly is shipped: three log formats" },
        { t: "list", items: [
          "**Statement-based:** the leader sends the SQL statements. Compact, but non-deterministic functions (`NOW()`, `RAND()`, auto-increment ordering, triggers) can produce different results on followers. Old MySQL default; mostly replaced.",
          "**Physical (WAL shipping):** the byte-level write-ahead log of page changes ([[transactions-acid]]). Exactly reproduces the leader, fast and simple, but ties followers to the same storage-engine version and layout, so upgrades and cross-version replication are hard. PostgreSQL streaming replication and Oracle Data Guard work this way.",
          "**Logical (row-based):** a description of row-level changes (\"table T, row with key 7: column x from 3 to 4\"), decoupled from the storage format. Allows replication across versions, to different engines and to downstream consumers such as caches and search indexes. MySQL's row-based binlog, PostgreSQL logical replication and logical decoding, and the foundation of [[change-data-capture]] (Debezium) use it."
        ] },
        { t: "h", text: "Adding a follower and catching up" },
        { t: "steps", items: [
          { title: "1. Take a consistent snapshot of the leader", text: "A backup or a snapshot tied to an exact log position (PostgreSQL LSN, MySQL binlog coordinates or GTID)." },
          { title: "2. Restore on the new node", text: "Copy the snapshot; the follower now holds the data as of position P." },
          { title: "3. Stream from position P", text: "The follower connects to the leader and requests every change after P, applying them in order." },
          { title: "4. Caught up", text: "When it has applied everything, it follows the live stream. Until then it must not serve reads that need fresh data." }
        ] },
        { t: "h", text: "Read replicas" },
        { t: "p", text: "Routing read-only queries to followers is the easiest way to scale a read-heavy workload (see also [[caching-fundamentals]]). A router, proxy (ProxySQL, PgBouncer with a router, RDS Proxy) or the driver sends writes to the leader and reads to replicas. It does **not** help write throughput, since every write still goes through the leader and must also be applied on every replica. And it brings replication lag into your read path." }
      ]
    },
    {
      id: "lag",
      title: "Replication lag and the anomalies it creates",
      blocks: [
        { t: "p", text: "With asynchronous followers, a write committed on the leader reaches followers a moment later: milliseconds normally, seconds or minutes under load, a long transaction or a network hiccup. During that window a follower is **stale**. The system is **eventually consistent**: if writes stop, followers converge. The danger is not staleness itself, it is the strange behaviour users see when consecutive requests hit different replicas." },
        { t: "sequence", caption: "Read-your-writes violation. Asha updates her profile, then reloads the page and is routed to a lagging follower.", actors: [{ id: "u", label: "Asha" }, { id: "l", label: "Leader" }, { id: "f", label: "Follower (lagging)" }], steps: [
          { from: "u", to: "l", text: "POST /profile name=Asha K." },
          { from: "l", to: "u", text: "200 OK" },
          { from: "l", to: "f", text: "replication in flight (delay 800 ms)", dashed: true },
          { from: "u", to: "f", text: "GET /profile", note: "routed to follower" },
          { from: "f", to: "u", text: "name=Asha (old value)", note: "she thinks the save failed" }
        ] },
        { t: "table", head: ["Anomaly", "What the user sees", "Typical fix"], rows: [
          ["Read-your-writes violation", "You update something and your next read shows the old value", "Read your own recent writes from the leader (for N seconds after a write, or for data you own); or track the last write's log position and only read from a replica that has reached it"],
          ["Monotonic reads violation", "Reload twice and the second page is older than the first, because the two reads hit replicas at different lag", "Pin each user or session to one replica (hash user id to replica)"],
          ["Consistent prefix violation", "See an answer before the question it replies to, because causally related writes landed on different shards and replicate at different speeds", "Keep causally related writes in the same partition, or use causal consistency tracking"],
          ["Stale decision", "A job reads a balance from a replica, then acts on it", "Read from the leader for anything that feeds a write decision"]
        ], caption: "The three named guarantees come from Terry et al. session guarantees and DDIA chapter 5. Deeper treatment: [[replication-lag-patterns]]." },
        { t: "viz", id: "replication-lag", caption: "Change the lag and the read routing and watch users see stale data, then apply read-your-writes and monotonic-read routing to fix it." },
        { t: "callout", kind: "tip", title: "Measure lag in bytes and in seconds", text: "PostgreSQL exposes `pg_stat_replication` (sent, write, flush and replay LSNs and lag columns). MySQL has `SHOW REPLICA STATUS` (`Seconds_Behind_Source`, which is coarse and can mislead). Alert on lag and have the router automatically stop sending reads to a replica beyond a threshold." }
      ]
    },
    {
      id: "failover",
      title: "Failover: promoting a follower, and everything that can go wrong",
      blocks: [
        { t: "p", text: "When the leader dies, a follower must become the new leader. A manual or scripted **failover** has several steps, and every step is a hazard." },
        { t: "steps", title: "Failover steps", items: [
          { title: "1. Detect the failure", text: "Heartbeats and timeouts ([[failure-detection]]). Too short a timeout causes needless failovers during a load spike or GC pause; too long prolongs the outage." },
          { title: "2. Choose a new leader", text: "Usually the follower with the most up-to-date log, via consensus or an orchestrator ([[leader-election]], [[consensus-raft-paxos]])." },
          { title: "3. Reconfigure clients and followers", text: "Point writers at the new leader and make the other followers replicate from it. Via DNS, a virtual IP, a proxy or service discovery." },
          { title: "4. Handle the old leader", text: "If it comes back it must learn it is no longer leader and rejoin as a follower." }
        ] },
        { t: "h", text: "The hazards" },
        { t: "list", items: [
          "**Lost writes.** With asynchronous replication, the promoted follower may lack the last acknowledged commits. If the old leader returns, those writes conflict with what the new leader has accepted since. Usually they are discarded, which violates durability expectations and may violate other systems' expectations, for example a cache or a downstream consumer that already saw them.",
          "**Split brain.** Two nodes both believe they are leader and both accept writes, producing divergent data that cannot be merged automatically. Prevent it with **fencing**: the old leader is shut down or isolated (STONITH, \"shoot the other node in the head\"), or writes carry a monotonically increasing term or epoch that storage rejects if stale ([[distributed-locks]]). Consensus-based systems (Raft, Paxos) prevent it structurally with majority terms.",
          "**Identifier reuse.** If the new leader's auto-increment counter is behind the old leader's, it reuses ids that were already handed to external systems, such as a cache or a foreign key in another service. Prefer ids that do not depend on a single counter ([[id-generation]]).",
          "**False failover.** A timeout fires during a transient slowdown, a new leader is elected, and the extra load of recovery makes things worse. Use sensible timeouts and cooldowns.",
          "**Failover as a large blast radius event.** Applications must reconnect, retry in-flight transactions safely ([[idempotency-exactly-once]]) and tolerate a window of failed writes."
        ] },
        { t: "callout", kind: "sde2", title: "A famous example", text: "GitHub's October 2018 incident is widely cited: a brief network partition between datacenters caused an automated MySQL failover to a cluster in another region, leaving each side with writes the other lacked. Reconciling the data took many hours of degraded service. The lesson interviewers want: automated failover is safe only when you have decided, in advance, what you do about writes that exist on only one side. (Details are in GitHub's public post-incident report.)" },
        { t: "p", text: "Managed services (Amazon RDS Multi-AZ, Aurora, Cloud SQL) automate failover with a synchronous or storage-level standby in another zone, typically recovering in tens of seconds to a couple of minutes, with a DNS or endpoint change. Know that **\"Multi-AZ\" is for availability and durability, while \"read replicas\" are for read scale**; in RDS they are configured as different features (although the newer Multi-AZ DB cluster option does have readable standbys)." }
      ]
    },
    {
      id: "variants",
      title: "Multi-leader and leaderless replication",
      blocks: [
        { t: "h", text: "Multi-leader" },
        { t: "p", text: "Several nodes accept writes and replicate to each other. The typical reasons: **one leader per datacenter** so writes stay local to each region, **offline-capable clients** (a calendar app on a phone is effectively a leader that syncs later), and **collaborative editing**. Examples: MySQL group or circular replication, PostgreSQL BDR, CouchDB, Active Directory, multi-region DynamoDB global tables and Cassandra-style multi-DC setups." },
        { t: "p", text: "The new problem is **write conflicts**: two leaders accept different updates to the same row concurrently, and neither knew of the other's write." },
        { t: "table", head: ["Strategy", "How it works", "Catch"], rows: [
          ["Avoid conflicts", "Route all writes for a given record to its home leader (a user's data lives in one region)", "Only works if ownership is clean; failover reintroduces the problem"],
          ["Last write wins (LWW)", "Highest timestamp wins, the rest are discarded", "Silent data loss; depends on clocks ([[time-and-clocks]]). Used by Cassandra and some DynamoDB configurations"],
          ["Version vectors / siblings", "Detect concurrent writes and keep both versions for the application or user to merge", "Pushes merge logic to the application (Riak, the original Dynamo shopping cart)"],
          ["CRDTs / operational transform", "Data types or algorithms whose merge is automatic and convergent", "Limited to certain types; see [[crdts]]"],
          ["Custom merge function", "Application hook, such as union of carts or sum of counters", "Easy to get subtly wrong"]
        ], caption: "Conflict handling is the heart of multi-leader replication." },
        { t: "p", text: "Multi-leader gives low-latency local writes and region-level fault tolerance, but also surprising behaviours: constraints and auto-increment keys can conflict across leaders, and a **replication topology** (circle, star, all-to-all) matters, because in all-to-all some updates can arrive before the updates they depend on. Most teams avoid multi-leader inside one datacenter; it earns its place in multi-region designs ([[multi-region-architecture]])." },
        { t: "h", text: "Leaderless (Dynamo style)" },
        { t: "p", text: "No leader at all. A client (or a coordinator node) sends each write to several replicas and reads from several, using **quorums**. With `N` replicas, a write must be acknowledged by `W` of them and a read must consult `R`. If `W + R > N`, every read set overlaps every write set in at least one node, so a read sees the latest acknowledged write (subject to caveats)." },
        { t: "calc", title: "Quorum arithmetic with N = 3", lines: [
          { label: "N = 3, W = 2, R = 2", expr: "2 + 2 > 3", result: "overlap guaranteed; tolerates 1 node down for both reads and writes" },
          { label: "N = 3, W = 3, R = 1", expr: "3 + 1 > 3", result: "fast reads, but any node down blocks writes" },
          { label: "N = 3, W = 1, R = 1", expr: "1 + 1 < 3", result: "fast and available, but reads may be stale" },
          { label: "Write succeeds on nodes A and B; node C missed it. Read asks B and C", expr: "B has new, C has old", result: "coordinator returns the newer version (by timestamp or vector) and repairs C" }
        ], note: "Quorums do not make the system linearizable: sloppy quorums, concurrent writes, clock-based LWW and failed partial writes can still produce stale or lost data. Details in [[quorums]]." },
        { t: "viz", id: "quorum-rw", caption: "Set N, W and R, take nodes down, and see when reads are guaranteed to observe the latest write." },
        { t: "p", text: "Leaderless systems repair divergence in two ways: **read repair** (when a read sees a stale replica, write the fresh value back) and **anti-entropy** background processes comparing replicas, often using Merkle trees ([[merkle-anti-entropy]]). **Hinted handoff** stores writes destined for a down node on another node to deliver when it returns. Cassandra, ScyllaDB, Riak and the original Dynamo work this way; they trade strict consistency for availability and low tail latency." },
        { t: "compare", title: "Three replication architectures", items: [
          { name: "Single-leader", pros: ["Simple mental model, no write conflicts", "Strong consistency easy via the leader", "Mature tooling in most databases"], cons: ["Leader is a write bottleneck and a failover event", "Remote writers pay cross-region latency", "Async followers are stale"], useWhen: "Default for transactional systems with a clear primary region." },
          { name: "Multi-leader", pros: ["Local writes in every region", "Survives a region outage without promotion", "Fits offline and collaborative clients"], cons: ["Write conflicts need a resolution strategy", "Constraints and ids hard to keep unique", "Hard to reason about and test"], useWhen: "Multi-region active-active, offline-first apps, collaborative editing." },
          { name: "Leaderless (quorum)", pros: ["No failover, any node can take writes", "High availability and low tail latency", "Tunable consistency per request"], cons: ["Weaker guarantees, conflicts and read repair", "No multi-key transactions", "Clock reliance for LWW"], useWhen: "Always-writable, huge-scale key-value or wide-column workloads such as carts, feeds, telemetry." }
        ] }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs and when not to replicate more",
      blocks: [
        { t: "list", items: [
          "**Consistency vs latency vs availability.** Synchronous commit gives durability and consistent failover but couples your latency and availability to the slowest required replica. The deeper framing is [[cap-theorem]] and [[pacelc]].",
          "**Write throughput does not scale with replicas.** Every replica applies every write. If writes are the bottleneck, you need [[sharding-partitioning]], not more replicas.",
          "**Cross-region replication is bounded by the speed of light.** A synchronous commit between Virginia and Frankfurt costs roughly an 80 to 90 ms round trip. Most systems replicate cross-region asynchronously and accept a recovery point objective of seconds ([[disaster-recovery]]).",
          "**Replication is not backup.** A bad `DELETE` or a dropped table replicates instantly to every copy. You also need point-in-time recovery from WAL archives and snapshots.",
          "**Replica apply can be single-threaded.** A busy leader with many concurrent writers can outrun a follower that applies serially; modern engines add parallel apply, but lag under write bursts is a classic production problem.",
          "**Cost.** N copies means N times storage plus network egress between zones and regions.",
          "**Operational complexity.** Monitoring lag, rotating replicas for maintenance, schema changes that must replicate safely (large `ALTER TABLE` can stall replicas), and tested failover runbooks."
        ] },
        { t: "callout", kind: "warn", title: "Test your failover", text: "A failover procedure you have never run is a hypothesis. Practice it regularly in staging and with game days ([[chaos-engineering]]). Measure how long clients take to reconnect, whether any writes were lost, and whether the old leader can rejoin safely." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**PostgreSQL:** physical streaming replication (async by default, sync optional via `synchronous_standby_names`), logical replication with publications and subscriptions, replication slots to retain WAL for slow followers; failover typically orchestrated by Patroni or a managed service.",
          "**MySQL:** row-based binary-log replication, GTIDs for easy re-pointing, semi-synchronous plugin, Group Replication and InnoDB Cluster (Paxos-based); Orchestrator and Vitess are common at scale.",
          "**MongoDB:** replica sets with automatic election (Raft-like protocol), `w: majority` write concern and read preferences (`primary`, `secondaryPreferred`) plus causal consistency sessions.",
          "**Redis:** asynchronous primary-replica, Sentinel or Cluster for failover; acknowledged writes can be lost on failover, and `WAIT` can reduce but not eliminate that.",
          "**Cassandra / DynamoDB:** leaderless-style replication across nodes (Cassandra tunable per query: ONE, QUORUM, LOCAL_QUORUM, ALL); DynamoDB replicates each partition across three Availability Zones, and global tables replicate between regions, by default asynchronously with last-writer-wins conflict resolution (a multi-Region strong consistency mode also exists).",
          "**Spanner and CockroachDB:** each range is a Raft group; commits wait for a majority, giving synchronous replication with automatic leader election, and cross-region latency is paid on commit ([[consensus-raft-paxos]]).",
          "**Kafka:** partitions are replicated leader-to-follower with an in-sync replica set; `acks=all` plus `min.insync.replicas` is semi-sync in spirit ([[kafka-deep-dive]])."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"I replicate for durability, availability and read scale. Default is single-leader: writes go to the leader, which streams its log to followers. I use one semi-synchronous follower so a committed write exists on two machines and failover loses nothing, plus asynchronous replicas for reads. The cost is replication lag, so I route reads that must be fresh, like read-your-own-writes, to the leader or track log positions, and I pin sessions to a replica for monotonic reads. Failover needs fencing to avoid split brain. For multi-region active-active I would consider multi-leader or leaderless with a conflict strategy, and I would say plainly what that costs in consistency.\"" },
        { t: "p", text: "Replication shows up in nearly every design once you reach \"what if the database dies?\". State the replication factor (commonly 3), the sync mode, where replicas live (different zones), and which reads are allowed to be stale ([[cs-url-shortener]], [[cs-twitter]], [[cs-chat-system]], [[cs-payment-system]]). Tie it to RPO and RTO ([[disaster-recovery]])." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"What happens to in-flight writes when the leader dies?\"** Async: possibly lost. Sync: safe if the promoted node was the sync follower. Clients need idempotent retries.",
          "**\"How do you prevent split brain?\"** Majority-based election with terms (Raft), fencing tokens, STONITH, a lease with clock safety margins.",
          "**\"How do you guarantee a user sees their own post right after publishing?\"** Read from the leader for a short window after writes, sticky session to the leader, or compare log positions.",
          "**\"Why not make every replica synchronous?\"** Availability and latency suffer: writes stall when any replica is slow or down.",
          "**\"Quorum with W + R > N, is that linearizable?\"** Not necessarily; sloppy quorums, concurrent writes and clocks break it. Raft-style consensus or additional read steps are needed for linearizability.",
          "**\"Replication vs sharding?\"** Replication copies the same data for availability and read scale; sharding splits data for write scale and capacity; production systems combine them."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Treating read replicas as free read scaling** without handling staleness: users see their updates vanish.",
          "**Assuming async replication is durable.** Acknowledged does not mean replicated.",
          "**Reading from a replica to make a decision that is then written to the leader.** Time-of-check to time-of-use across lag.",
          "**Automatic failover without fencing,** producing split brain and divergent data.",
          "**Heavy queries on replicas that cause replication conflicts or lag** (PostgreSQL cancels queries that conflict with replay unless you tune `hot_standby_feedback` and `max_standby_streaming_delay`).",
          "**One huge transaction or schema change** that stalls replicas for minutes.",
          "**Forgetting to monitor slots and WAL retention.** A stuck replication slot can fill the leader's disk.",
          "**Using last-write-wins on important data** with unsynchronised clocks, silently discarding user changes.",
          "**Believing replication is a backup.** It replicates mistakes instantly."
        ] }
      ]
    }
  ],
  takeaways: [
    "Replication provides durability, availability and read scale (and, with regional replicas, lower latency), but it does not scale writes and is not a backup.",
    "Single-leader is the default: one writer, followers apply the log in order. Semi-synchronous replication (one sync follower plus async others) is the common compromise.",
    "Logs can be statement-based, physical (WAL) or logical (row-based); logical replication enables cross-version replication and change data capture.",
    "Asynchronous replication creates lag; the user-visible anomalies are read-your-writes, monotonic-read and consistent-prefix violations, each with a known routing or tracking fix.",
    "Failover hazards: lost writes, split brain (prevent with fencing or consensus), id reuse, and false failovers from aggressive timeouts.",
    "Multi-leader and leaderless designs allow writes in several places and therefore need a conflict strategy (avoidance, LWW, version vectors, CRDTs).",
    "Quorum replication with W + R > N guarantees read and write set overlap but does not by itself give linearizability.",
    "Combine replication (copies) with sharding (splits) in real systems, and test your failover."
  ],
  interviewQuestions: [
    { q: "Your primary database is at 90 percent CPU, mostly from reads. Users also complain that profile edits sometimes appear not to save. Design the fix.", level: "SDE-2", hint: "Read replicas fix the first problem and cause the second.", answer: ["Add asynchronous read replicas and route read-only queries through a proxy or driver.", "The profile symptom is a read-your-writes violation caused by lag.", "Fix: read from the leader for a window after a user's own writes, or carry the last write's log position and read from replicas that have caught up.", "Pin sessions to a replica for monotonic reads; stop routing to replicas beyond a lag threshold.", "Mention caching as an alternative and that writes will not scale this way."] },
    { q: "The leader fails. Walk through a safe automated failover and the risks.", level: "SDE-2", hint: "Detect, choose, reconfigure, fence.", answer: ["Detect with heartbeats and a sensible timeout to avoid false positives.", "Elect the follower with the most complete log (a semi-sync follower guarantees no acknowledged loss).", "Redirect clients (proxy, DNS, service discovery) and repoint other followers.", "Fence the old leader so it cannot accept writes: STONITH or epoch tokens; consensus-based election avoids split brain.", "Risks: lost async writes, id reuse, retries, and the old leader's divergent tail needing reconciliation."] },
    { q: "Compare single-leader, multi-leader and leaderless replication. Which would you choose for a globally distributed shopping cart?", level: "SDE-2", hint: "Availability and mergeability of the data.", answer: ["Single-leader: simple, strongly consistent, but remote writes are slow and failover is an event.", "Multi-leader: local writes per region, needs conflict resolution.", "Leaderless: always writable with quorums and read repair; weaker guarantees.", "Cart: always-writable, mergeable by set union, so leaderless or multi-leader with a merge function (the Dynamo origin story).", "Contrast with payments, which need single-leader or consensus."] },
    { q: "What does W + R > N guarantee, and what does it not?", level: "SDE-2", hint: "Overlap, not ordering.", answer: ["Every read quorum intersects every write quorum, so a read contacts at least one replica that has the latest acknowledged write.", "It does not give linearizability: concurrent writes, sloppy quorums with hinted handoff, partial failed writes and clock-based LWW can still return stale or lost data.", "Latency and availability depend on W and R: W=N blocks on any failure.", "See [[quorums]]."] }
  ],
  quiz: [
    { q: "A user posts a comment, the API returns 200, and the page reload immediately shows the comment missing, then present a second later. Reads are served by asynchronous replicas. What is the best targeted fix?", options: ["Make all replicas synchronous", "Route the user's reads to the leader (or a caught-up replica) for a short period after their write", "Increase the replica count", "Disable the cache"], answer: 1, explain: "This is a read-your-writes violation from replication lag. Directing a user's recent reads to the leader or to a replica known to have applied their write fixes the symptom cheaply. Fully synchronous replicas hurt availability and latency, and more replicas do not reduce lag." },
    { q: "An automated failover promotes an asynchronous follower that was 2 seconds behind. The old leader later restarts. What is the main risk?", options: ["Acknowledged writes from the last 2 seconds exist only on the old leader and may be lost or conflict with the new leader's history", "The old leader will refuse to start", "The followers will all become leaders", "Replication slots will fill the disk"], answer: 0, explain: "Async replication acknowledges before followers have the data. After promotion, the missing tail exists only on the old leader, and the cluster's new history has diverged. Typically that tail is discarded, violating durability, unless a synchronous follower had it." },
    { q: "Which log format lets you replicate from PostgreSQL 15 to a PostgreSQL 17 instance and also feed a search index via CDC?", options: ["Physical WAL shipping", "Statement-based replication", "Logical (row-based) replication", "Snapshot copying with rsync"], answer: 2, explain: "Logical replication describes row changes independent of the on-disk format, so it works across major versions and can be consumed by downstream systems. Physical WAL shipping requires the same major version and binary layout, and statement-based replication has determinism problems." },
    { q: "In a leaderless store with N=5, which configuration best guarantees a read sees the latest acknowledged write while tolerating two node failures?", options: ["W=1, R=1", "W=2, R=2", "W=3, R=3", "W=5, R=1"], answer: 2, explain: "W+R must exceed N: 3+3=6>5 gives overlap, and with 5 nodes you can lose 2 and still reach 3 for both reads and writes. W=2,R=2 sums to 4 and does not overlap; W=5 blocks on any failure; W=1,R=1 gives no guarantee." },
    { q: "Why does adding read replicas not fix a database whose bottleneck is write throughput?", options: ["Replicas cannot be written to, so they lower the leader's disk speed", "Every write must still go through the single leader and be applied on every replica", "Replicas double the number of fsyncs on the client", "Read replicas are limited to 2 per leader"], answer: 1, explain: "Replication copies the same data. The leader processes all writes and each follower replays them, so write load is unchanged or slightly worse. Write scale needs partitioning of the data (sharding)." },
    { q: "A team claims their nightly replica is their backup. A developer accidentally runs DELETE FROM orders without a WHERE clause at 14:00. What is the problem?", options: ["The replica is read-only so the delete failed", "Replicas keep a copy of deleted rows for 24 hours", "The leader will refuse the delete because replicas exist", "The delete replicated to the replica within moments, so neither copy has the data; they need point-in-time recovery or snapshots"], answer: 3, explain: "Replication faithfully copies destructive changes. Backups need to be independent, versioned copies (snapshots plus WAL archive) allowing recovery to a point before the mistake. Some setups use delayed replicas as an extra safety net, but that is not the default." }
  ],
  flashcards: [
    { front: "Single-leader replication", back: "One node accepts writes and streams its log to followers, which apply it in order. Reads may be served by followers." },
    { front: "Semi-synchronous replication", back: "The leader waits for at least one follower to confirm before acknowledging a commit; other followers are asynchronous." },
    { front: "Statement vs WAL vs logical replication", back: "Statement: ship SQL (non-determinism risks). Physical/WAL: ship page-level log (same version needed). Logical: ship row changes (flexible, enables CDC)." },
    { front: "Read-your-writes", back: "A guarantee that a user always sees their own writes; violated when reads hit a lagging replica. Fix by reading from the leader or a caught-up replica after a write." },
    { front: "Monotonic reads", back: "A user never sees data go backward in time. Fix by pinning a user to one replica." },
    { front: "Split brain", back: "Two nodes both act as leader and accept writes. Prevent with fencing, epochs or consensus." },
    { front: "Quorum rule", back: "With N replicas, W write acks and R read responses, W + R > N guarantees overlap of read and write sets." },
    { front: "Read repair and anti-entropy", back: "Leaderless repair mechanisms: fix stale replicas when a read notices divergence, and compare replicas in the background (Merkle trees)." },
    { front: "Last write wins", back: "Conflict resolution keeping the update with the highest timestamp and discarding others; simple but loses data and depends on clocks." },
    { front: "Is replication a backup?", back: "No. It copies mistakes instantly; you also need snapshots and point-in-time recovery." },
    { front: "Does replication scale writes?", back: "No. Every replica applies every write. Writes scale by sharding." }
  ],
  resources: [
    { title: "Designing Data-Intensive Applications, chapter 5: Replication", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "The standard reference: leaders, followers, lag anomalies, multi-leader conflicts and leaderless quorums in one chapter.", free: false },
    { title: "Dynamo: Amazon's Highly Available Key-value Store", url: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf", type: "paper", author: "DeCandia et al.", why: "Primary source for leaderless replication, sloppy quorums, hinted handoff and vector clocks.", free: true },
    { title: "PostgreSQL: High Availability, Load Balancing, and Replication", url: "https://www.postgresql.org/docs/current/high-availability.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Compares the real options (streaming, logical, synchronous) and their trade-offs.", free: true },
    { title: "PostgreSQL: Log-Shipping Standby Servers", url: "https://www.postgresql.org/docs/current/warm-standby.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Concrete mechanics of streaming replication, synchronous standbys and failover.", free: true },
    { title: "PostgreSQL: Logical Replication", url: "https://www.postgresql.org/docs/current/logical-replication.html", type: "docs", author: "PostgreSQL Global Development Group", why: "How row-level replication differs from physical and what it enables.", free: true },
    { title: "Jepsen: Consistency Models", url: "https://jepsen.io/consistency", type: "article", author: "Kyle Kingsbury", why: "Precise vocabulary for the guarantees (monotonic reads, read-your-writes, causal) that replication anomalies violate.", free: true }
  ],
  viz: ["replication-lag", "quorum-rw"]
});
