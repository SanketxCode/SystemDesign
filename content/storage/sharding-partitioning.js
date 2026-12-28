SDH.addTopic({
  id: "sharding-partitioning",
  track: "storage",
  kind: "concept",
  title: "Sharding & Partitioning",
  subtitle: "Splitting one dataset across many machines: how to choose the key, what you lose, and when not to do it at all.",
  level: 2,
  minutes: 36,
  importance: 3,
  tags: ["sharding", "partitioning", "shard-key", "scalability", "hotspots"],
  prereqs: ["replication"],
  related: ["consistent-hashing", "resharding-hotspots", "indexing", "nosql-types", "distributed-transactions", "id-generation", "multi-tenancy"],
  summary: "Sharding splits a dataset across machines so that storage and write load scale beyond a single node. This topic covers range, hash, directory and geographic partitioning, how to choose a shard key, the price you pay in cross-shard queries, joins, transactions and secondary indexes, hotspots, and the cheaper options to exhaust first.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: one library, too many books",
      blocks: [
        { t: "p", text: "A town library holds 50,000 books on one set of shelves with one librarian. As the town grows to a city, the building fills, the librarian is swamped, and everyone queues at one desk. You can buy a bigger building and hire faster staff (**vertical scaling**), and that works for a long while. Eventually there is no bigger building. So you open branches. Books A to H go to branch 1, I to P to branch 2, Q to Z to branch 3. Each branch has its own librarian, and a reader goes straight to the right branch by the title's first letter. That is **sharding** (also called horizontal partitioning): each shard holds a **subset** of the rows, has its own CPU, memory, disk and write capacity, and together the shards hold the whole dataset." },
        { t: "p", text: "The branches add capacity almost linearly, but they also add rules. A reader who wants \"every book published in 1999\" must now visit all three branches. A reader who borrows a book from branch 1 and returns a book to branch 3 in one atomic act needs the two branches to coordinate. The whole craft of sharding is choosing the splitting rule so that **almost every request touches exactly one branch**." },
        { t: "callout", kind: "note", title: "Terminology", text: "**Partitioning** is the general word for splitting a table or dataset. **Sharding** usually means partitions spread across **different machines**, each running its own database instance. PostgreSQL's declarative partitioning splits a table into child tables on **one** server (useful for pruning and maintenance). MongoDB and Cassandra say shard or partition for the cross-machine version. In interviews, say shard when you mean cross-machine. Do not confuse with [[replication]], which copies the **same** data to several nodes. Production systems do both: each shard has replicas." }
      ]
    },
    {
      id: "when-not",
      title: "When NOT to shard (do this first)",
      blocks: [
        { t: "p", text: "Sharding is the most expensive scaling move available to a relational system. It complicates every query, every migration, every transaction and every operational runbook, and it is hard to undo. Exhaust the cheaper options first, in roughly this order:" },
        { t: "steps", title: "The ladder before sharding", items: [
          { title: "1. Fix the queries and indexes", text: "A missing index or an N+1 query pattern can cost 100x more than a hardware generation. Read EXPLAIN plans ([[indexing]])." },
          { title: "2. Cache hot reads", text: "A cache in front of the database removes most read load for read-heavy products ([[caching-fundamentals]], [[cache-strategies]])." },
          { title: "3. Scale up", text: "Modern single machines offer terabytes of RAM, dozens of cores and NVMe storage delivering hundreds of thousands of IOPS. Vertical scaling is boring and effective. It is bounded, but the bound is high." },
          { title: "4. Add read replicas", text: "Offload reads to followers and heavy reports to a dedicated replica ([[replication]]). Handle lag." },
          { title: "5. Archive and prune", text: "Move old rows (orders from five years ago, logs, soft-deleted data) to cheap storage or a warehouse. A table that is 90 percent cold does not need a bigger machine." },
          { title: "6. Partition the table on one server", text: "Time-based partitioning makes old data cheap to drop and keeps indexes small and hot. This is not sharding but often delivers part of the benefit." },
          { title: "7. Split by function (vertical partitioning)", text: "Move independent domains to their own databases: users, orders, analytics. Different services own different data ([[data-management-microservices]])." },
          { title: "8. Then shard", text: "When one primary cannot sustain the write rate or hold the data, and the steps above are spent, shard." }
        ] },
        { t: "calc", title: "When does a single node run out?", lines: [
          { label: "Sustained writes one tuned primary can often handle (order of magnitude)", expr: "thousands to tens of thousands per second", result: "10^3 to 10^4 /s" },
          { label: "Dataset a well-provisioned node can hold with good performance", expr: "several to tens of terabytes", result: "order of 10 TB" },
          { label: "Your estimate: 5,000 writes/s peak, 2 TB in three years", expr: "within both bounds", result: "no sharding needed" },
          { label: "Your estimate: 200,000 writes/s, 500 TB", expr: "exceeds both", result: "shard (or use a partition-native store)" }
        ], note: "These bounds depend on row size, indexes and hardware; measure on your own workload. The point is to do the arithmetic ([[back-of-envelope]]) before saying \"we will shard\" in an interview." },
        { t: "callout", kind: "sde2", title: "Say this in interviews", text: "\"I would not shard on day one. I would start with a primary and replicas, cache, and partition by time, and shard by user id when write throughput or size demands it. Here are the numbers where that happens.\" Interviewers reward knowing the cost of sharding, not reaching for it reflexively." }
      ]
    },
    {
      id: "how-it-works",
      title: "How to split: range, hash, directory and geographic",
      blocks: [
        { t: "p", text: "A **shard key** (partition key) is the column or columns used to decide which shard owns a row. A **partitioning function** maps the key to a shard. Four families of function cover nearly everything." },
        { t: "h", text: "1. Range partitioning" },
        { t: "p", text: "Keys are divided into contiguous ranges, each owned by a shard. With a `user_id` range scheme, shard 1 owns ids 1 to 1,000,000; shard 2 owns 1,000,001 to 2,000,000; and so on. Alphabetical ranges and date ranges work similarly. Strength: **range scans stay on one or a few shards** (all orders in March), and you can split a range in two when it grows. Weakness: **hotspots** when the key is monotonic. If the key is a timestamp or auto-increment id, all new writes hit the last shard while older shards sit idle. HBase and Bigtable partition this way (regions or tablets with automatic splitting), and so do Spanner and CockroachDB." },
        { t: "h", text: "2. Hash partitioning" },
        { t: "p", text: "Apply a hash function to the key and use the result to pick the shard: `shard = hash(key) mod N`. The hash scrambles keys, so load spreads evenly even if keys are sequential. Weakness: **range queries scatter** (neighbouring keys land on different shards), and naive `mod N` makes changing N catastrophic, because almost every key moves ([[consistent-hashing]] solves this). Cassandra, DynamoDB, Redis Cluster (16,384 hash slots) and MongoDB hashed sharding all use hashing." },
        { t: "calc", title: "Worked example: 6 keys on 3 shards", lines: [
          { label: "Keys (user ids)", expr: "101, 102, 103, 104, 105, 106", result: "6 keys" },
          { label: "Hash-style placement with key mod 3 (stand-in for hash)", expr: "101%3=2, 102%3=0, 103%3=1, 104%3=2, 105%3=0, 106%3=1", result: "S2, S0, S1, S2, S0, S1: 2 per shard" },
          { label: "Range placement: ids 101-102 -> S0, 103-104 -> S1, 105-106 -> S2", expr: "contiguous", result: "2 per shard" },
          { label: "Query: users 103 to 105", expr: "hash: S1, S2, S0 ; range: S1, S2", result: "hash touches all 3, range touches 2" },
          { label: "Now a new shard joins: key mod 4", expr: "101%4=1, 102%4=2, 103%4=3, 104%4=0, 105%4=1, 106%4=2", result: "all six keys change shard" }
        ], note: "Hash spreads load, range preserves locality. The last line is why mod N is dangerous when N changes: all six of these keys move, and in general about 3 in 4 keys move when going from 3 to 4 shards. See [[consistent-hashing]] and [[resharding-hotspots]]." },
        { t: "h", text: "3. Directory (lookup) partitioning" },
        { t: "p", text: "A **lookup service** stores an explicit map from key (or key range, or tenant) to shard. Total flexibility: move one tenant to its own shard, put a celebrity on dedicated hardware, rebalance gradually by editing entries. Cost: the directory is an extra hop (usually cached in routers), a new critical component to keep consistent and highly available, and a potential bottleneck. Used by Vitess (its topology service and vschema), MongoDB (config servers hold chunk-to-shard maps) and many multi-tenant SaaS systems." },
        { t: "h", text: "4. Geographic partitioning" },
        { t: "p", text: "The shard is chosen by location: EU users on EU servers, US users on US servers. Benefits: low latency for local users, and **data residency** compliance (GDPR-style rules). Costs: users who move or collaborate across regions; global queries and global uniqueness; uneven regional load. Spanner, CockroachDB (regional-by-row) and Cassandra rack and datacenter awareness make this possible ([[multi-region-architecture]]). Geographic **index** schemes like geohash are different, they partition by spatial cell for proximity queries ([[geospatial-indexing]])." },
        { t: "compare", title: "Which partitioning function?", items: [
          { name: "Range", pros: ["Efficient range scans and ordered iteration", "Simple to split a hot range", "Predictable data locality"], cons: ["Hotspots with monotonic keys", "Needs split and merge machinery", "Skew from uneven key distribution"], useWhen: "Time-ordered or ordered-scan workloads, ensuring the key is not purely monotonic (prefix with a hash or tenant)." },
          { name: "Hash", pros: ["Even distribution by default", "No central map", "Good for point lookups"], cons: ["Range queries scatter", "mod N reshuffles on resize, so use consistent hashing or fixed slots", "Hot keys remain hot"], useWhen: "Large key-value or user-centric workloads with point access." },
          { name: "Directory", pros: ["Complete control, moves one tenant at a time", "Any placement policy, heterogeneous shards", "Easy gradual rebalancing"], cons: ["Extra lookup hop and a critical service", "Must be cached and kept consistent", "More moving parts"], useWhen: "Multi-tenant SaaS, uneven tenants, frequent rebalancing needs." }
        ] },
        { t: "viz", id: "sharding-strategies", caption: "Insert keys under range, hash and directory strategies, then skew the key distribution and watch which shard gets hot." },
        { t: "diagram", dir: "LR", caption: "A typical sharded architecture. A router (or smart client) maps each request to the owning shard using the shard key; every shard has its own replicas.", nodes: [
          { id: "app", label: "Application", kind: "client" },
          { id: "rt", label: "Shard router", kind: "gateway", sub: "mongos / vtgate / client lib" },
          { id: "map", label: "Shard map", kind: "db", sub: "config / topology service" },
          { id: "s1", label: "Shard 1", kind: "db", sub: "primary + replicas" },
          { id: "s2", label: "Shard 2", kind: "db", sub: "primary + replicas" },
          { id: "s3", label: "Shard 3", kind: "db", sub: "primary + replicas" }
        ], edges: [
          { from: "app", to: "rt", label: "query with shard key" }, { from: "rt", to: "map", label: "lookup", dashed: true },
          { from: "rt", to: "s1" }, { from: "rt", to: "s2" }, { from: "rt", to: "s3" }
        ] }
      ]
    },
    {
      id: "shard-key",
      title: "Choosing the shard key",
      blocks: [
        { t: "p", text: "The shard key is the most consequential decision in a sharded design, because it is nearly impossible to change later (changing it means re-distributing all data). Evaluate candidates against five criteria:" },
        { t: "list", items: [
          "**High cardinality.** Enough distinct values to spread across many shards now and later. `country` (200 values) cannot fill 500 shards. `user_id` can.",
          "**Even distribution of load, not just of rows.** A key can spread rows evenly but concentrate traffic: a celebrity user, a very large tenant, or today's date. Look at the distribution of **requests**, not only storage.",
          "**Query alignment.** The key should appear in your most frequent and latency-critical queries so they hit **one shard**. If you shard orders by order_id but always query by customer, every query is a scatter-gather.",
          "**Co-location of related data.** Rows that are read or updated together should share a shard key (orders and order items by customer id) so joins and transactions stay local.",
          "**Non-monotonic.** Avoid timestamps or auto-increment ids as the leading key in range schemes, since they funnel all inserts to one shard. Prefix with a hash or a tenant, or use hash partitioning."
        ] },
        { t: "table", head: ["System", "Candidate shard key", "Verdict"], rows: [
          ["Social network posts", "user_id", "Good: the profile and timeline queries are per user; skew from celebrities needs special handling"],
          ["Social network posts", "post_id (hash)", "Even load, but listing a user's posts scatters to every shard"],
          ["Chat messages", "(conversation_id, time bucket)", "Good: one conversation is one partition, bounded by the bucket"],
          ["E-commerce orders", "customer_id", "Good for customer history; admin queries by date need a secondary index or analytics store"],
          ["Multi-tenant SaaS", "tenant_id", "Natural isolation and easy co-location; large tenants become hotspots, so use a directory to place them"],
          ["Event log", "timestamp", "Bad as the leading key: all writes hit the newest range"],
          ["Ride bookings", "city or geohash", "Locality for dispatch; dense cities are hot and need splitting"]
        ], caption: "The same data has different right answers for different access patterns." },
        { t: "callout", kind: "tip", title: "Compound keys", text: "Use a **composite** shard key to get the best of both worlds. `(tenant_id, hash(user_id))` keeps a tenant's data together at coarse granularity but spreads a giant tenant across shards. In Cassandra, the partition key can be composite while clustering columns order rows within it ([[nosql-types]])." }
      ]
    },
    {
      id: "costs",
      title: "What you pay: cross-shard queries, joins, transactions and indexes",
      blocks: [
        { t: "h", text: "Cross-shard queries: scatter-gather" },
        { t: "p", text: "If a query does not include the shard key, the router must send it to **every shard** and merge the results. Latency becomes that of the slowest shard (tail latency amplification: with 50 shards, the chance that at least one is slow is high), and load multiplies by the shard count. Fine for rare admin queries, fatal for hot paths. Sorted, limited queries (`ORDER BY created_at LIMIT 20`) need each shard to return its top 20 and the router to merge them." },
        { t: "h", text: "Cross-shard joins" },
        { t: "p", text: "Joins between tables sharded by different keys require shipping data between shards or between the shard and the application. Strategies: **co-locate** by sharding related tables on the same key, **replicate small reference tables** to every shard (country codes, product categories), **denormalise** ([[relational-modeling]]), or join in the application with two lookups. Vitess and Citus provide distributed query planners, and they work best when joins are on the shard key." },
        { t: "h", text: "Cross-shard transactions" },
        { t: "p", text: "A transaction touching two shards needs a distributed protocol: [[distributed-transactions]] with two-phase commit (coordinator failure can block participants, latency doubles), or a [[saga-pattern]] with compensations (no isolation). Best practice: **design the shard key so that the transactions you need most are single-shard** (a payment between two accounts is the hard case, since the accounts may live on different shards). Spanner and CockroachDB provide cross-shard ACID natively and charge commit latency for it." },
        { t: "h", text: "Secondary indexes: local vs global" },
        { t: "p", text: "You shard by `user_id` but also need to look up users by `email`. The email index can be organised two ways." },
        { t: "compare", title: "Local vs global secondary indexes", items: [
          { name: "Local (document-partitioned)", pros: ["Index lives with the data on each shard", "Writes touch one shard and are atomic with the row", "Simple"], cons: ["A lookup by email must query every shard (scatter-gather)", "Read cost grows with shard count"], useWhen: "Writes are frequent, index queries are rare or can be restricted by the shard key. Cassandra secondary indexes, MongoDB per-shard indexes, Elasticsearch work this way." },
          { name: "Global (term-partitioned)", pros: ["A lookup by email goes to one index shard", "Reads are cheap and predictable"], cons: ["One write updates the row's shard and the index's shard (cross-shard), often asynchronously", "Index can be stale; consistency and failure handling are harder"], useWhen: "Reads by the secondary attribute are frequent. DynamoDB global secondary indexes (asynchronous), Spanner (transactional) and CockroachDB global indexes." }
        ] },
        { t: "p", text: "A common homemade version of a global index is a **lookup table** `email -> user_id` itself sharded by email: first resolve the id, then go to the user's shard. Keep it consistent with the main data using a transaction where possible, or an outbox and a repair job. Unique constraints across shards need the same trick (a unique-key table, sharded by the unique value)." },
        { t: "h", text: "Other costs" },
        { t: "list", items: [
          "**Global ids.** Auto-increment no longer works across shards; use Snowflake-style or UUID ids ([[id-generation]]), or embed the shard id in the key so it self-routes.",
          "**Schema changes and migrations** run on every shard and must be rolled out safely and in order.",
          "**Backups, monitoring and on-call** multiply. A fleet of 64 shards has 64 times the failure surface.",
          "**Aggregations** (counts, sums across the whole dataset) need map-reduce style merging or a separate analytics pipeline ([[olap-data-warehouse]], [[change-data-capture]]).",
          "**Rebalancing** when shards grow unevenly or new shards are added is a project of its own ([[resharding-hotspots]])."
        ] }
      ]
    },
    {
      id: "hotspots",
      title: "Hotspots and skew",
      blocks: [
        { t: "p", text: "Even with a good key, real traffic is skewed. A celebrity with 100 million followers, a viral post, a flash-sale SKU, a giant tenant or the \"current\" time bucket all produce a **hot shard** that saturates while the rest idle. Adding shards does not help, because the hot key still lives on exactly one of them." },
        { t: "list", items: [
          "**Detect:** per-shard and per-key metrics (QPS, CPU, p99), top-N key sampling, throttling errors.",
          "**Salt or suffix the key.** Write to `hotkey#0..#9` and read all ten, merging. Trades read cost for write spread.",
          "**Cache and replicate hot reads.** A hot key that is mostly read is best served from cache or extra read replicas ([[cache-pitfalls]]).",
          "**Isolate heavy tenants** on dedicated shards using a directory.",
          "**Split ranges** automatically when load or size crosses a threshold (HBase, Bigtable, Spanner, CockroachDB, MongoDB's balancer).",
          "**Application-level strategies** such as fan-out on read for celebrity accounts in feeds ([[cs-news-feed]]), or batching counters."
        ] },
        { t: "p", text: "Rebalancing, splitting shards, moving data online and detecting skew are the subject of [[resharding-hotspots]]." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs summary",
      blocks: [
        { t: "table", head: ["You gain", "You pay"], rows: [
          ["Near-linear write and storage scale", "Most queries must include the shard key"],
          ["Smaller indexes and working sets per node", "Scatter-gather latency and load for non-key queries"],
          ["Fault isolation: one shard down affects a fraction of users", "Cross-shard joins and transactions are hard or slow"],
          ["Independent maintenance and placement (tenant isolation, data residency)", "Global uniqueness, global ordering and global aggregates need extra machinery"],
          ["Ability to place data near users", "Resharding is a major, risky operation; shard key is hard to change"]
        ], caption: "The honest ledger." },
        { t: "p", text: "A related consideration is **fault isolation versus blast radius**. With 100 shards and a bad deploy that corrupts one, you lose 1 percent of users, not everyone. This is why some companies shard even below the throughput limits: for **cell-based architecture**, where each cell is a self-contained slice of the product with its own data ([[multi-tenancy]], [[multi-region-architecture]])." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**Vitess (YouTube, Slack, GitHub, others):** a sharding layer on top of MySQL. `vtgate` routes queries using a vschema that defines the sharding key and function; resharding workflows split shards online with minimal downtime.",
          "**MongoDB:** sharded clusters with `mongos` routers and config servers holding chunk ranges. Ranged or hashed shard keys, an automatic balancer, and zone sharding for data residency.",
          "**Cassandra and DynamoDB:** hash partitioning with the partition key. In Cassandra, adding nodes redistributes token ranges of the hash ring ([[consistent-hashing]]); the managed DynamoDB service splits partitions automatically by size and traffic.",
          "**HBase and Bigtable:** range-partitioned by row key into tablets or regions that split as they grow; salting the row key avoids hotspots on sequential keys.",
          "**Redis Cluster:** 16,384 hash slots assigned to nodes; clients route by slot; multi-key operations require keys in the same slot (hash tags).",
          "**Spanner and CockroachDB:** range-partitioned automatically, each range replicated with consensus, with SQL and cross-range transactions ([[consensus-raft-paxos]]).",
          "**Citus (PostgreSQL extension):** distributed tables by a distribution column, with co-location of related tables and reference tables replicated to all nodes.",
          "**Pinterest and Instagram:** both have publicly described sharding MySQL or PostgreSQL by user or object id, embedding a shard id inside each object's 64-bit id so it self-routes ([[id-generation]])."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"If a single primary cannot handle the write rate or data size after indexing, caching, replicas and archiving, I shard. I pick the shard key from the dominant queries: it should be high cardinality, spread load evenly, appear in the hot queries and co-locate related rows, for example user id for a social app or conversation id plus time bucket for chat. I use hash partitioning for even spread and point lookups, or range if I need ordered scans, and a directory if tenants differ a lot. The cost is that queries without the key become scatter-gather, cross-shard joins and transactions are hard, secondary indexes are local or global with trade-offs, and resharding is painful, so I use consistent hashing or many small virtual shards to make it incremental.\"" },
        { t: "p", text: "Sharding is a central step in most large case studies: URL shortener, chat, feed, ride-hailing, payments, metrics ([[cs-url-shortener]], [[cs-chat-system]], [[cs-twitter]], [[cs-uber]], [[cs-payment-system]]). State the key, the function, the replication factor and what queries become scatter-gather." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"How do you shard a table that you also need to query by a different column?\"** Local scatter-gather, a global index or lookup table, or a second copy of the data sharded by that column (denormalised, CQRS-style).",
          "**\"What if one user generates 50 percent of traffic?\"** Hot key: salt, cache, isolate on a dedicated shard, special-case in application logic.",
          "**\"How do you add shards without downtime?\"** Many small logical shards mapped to physical nodes so you move whole logical shards; double-write or snapshot plus log catch-up; switch routing ([[resharding-hotspots]]).",
          "**\"How do you generate unique ids across shards?\"** Snowflake-style ids or UUIDs, not per-shard auto-increment.",
          "**\"How do you do a transfer between accounts on different shards?\"** Avoid by co-location; otherwise 2PC, a saga, or a ledger with idempotent double-entry and reconciliation.",
          "**\"Hash or range?\"** Hash for uniform point access, range for scans and locality; compound keys and hash prefixes can blend them."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Sharding too early.** The operational cost arrives immediately; the benefit arrives only at scale.",
          "**Picking a monotonic key (timestamp, auto-increment) with range partitioning.** All writes hit the latest shard.",
          "**Low-cardinality keys** such as country or status, which cap parallelism and create giant shards.",
          "**Hash mod N with fixed N.** Adding a shard remaps almost all keys; use many virtual shards or consistent hashing.",
          "**Ignoring the second-most-common query.** Every secondary access path needs an index strategy from day one.",
          "**Relying on cross-shard transactions casually.** They are slow and fragile; design them out.",
          "**Forgetting to shard the caches and queues** consistently with the database, which causes hot caches and ordering issues.",
          "**No plan for the shard that outgrows its box.** Pre-split into many more logical shards than machines (for example 1,024 logical shards on 8 machines) so rebalancing means moving logical shards, not re-hashing keys."
        ] }
      ]
    }
  ],
  takeaways: [
    "Sharding splits different data across machines for write and storage scale; replication copies the same data. Production systems combine them.",
    "Exhaust cheaper options first: query and index fixes, caching, scaling up, read replicas, archiving, time-based partitioning and functional splits.",
    "Four partitioning functions: range (ordered scans, hotspot risk), hash (even spread, scattered ranges), directory (flexible, extra hop), geographic (latency and residency).",
    "A good shard key has high cardinality, even load, query alignment, co-locates related rows and is not monotonic; it is very hard to change later.",
    "Queries without the shard key become scatter-gather; cross-shard joins and transactions are expensive, so design the key to keep common ones local.",
    "Secondary indexes are either local (cheap writes, scatter reads) or global (cheap reads, cross-shard and often asynchronous writes).",
    "Hotspots need explicit tactics: key salting, caching, isolating big tenants, and automatic range splits.",
    "Use many small logical shards or consistent hashing so resharding means moving a few units, not re-hashing everything."
  ],
  interviewQuestions: [
    { q: "You have a messaging app with 500M users and 20B messages per day. How would you shard the message store?", level: "SDE-2", hint: "Dominant query: recent messages for one conversation.", answer: ["Shard key: conversation_id, with a time bucket in the partition key to bound partitions.", "Hash partitioning for even spread; a partition-native store (Cassandra, ScyllaDB, DynamoDB) with replication factor 3.", "User-level 'all my conversations' query uses a second table keyed by user_id.", "Hot group chats: bucket smaller, cache the latest page.", "Resharding via virtual nodes / many logical shards."] },
    { q: "Why not just use hash(key) mod N for sharding? What would you use instead?", level: "SDE-2", hint: "What happens when N changes?", answer: ["Changing N remaps almost every key (about (N-1)/N of them), forcing a massive data migration and cache miss storm.", "Use consistent hashing with virtual nodes so adding a node moves roughly 1/N of keys.", "Or fixed number of logical shards or hash slots (Redis Cluster 16,384) mapped to physical nodes by a directory; moving a slot is a bounded operation.", "See [[consistent-hashing]]."] },
    { q: "You sharded orders by customer_id. Finance needs 'all orders placed yesterday'. What are your options?", level: "SDE-2", hint: "Scatter-gather versus a derived store.", answer: ["Scatter-gather over all shards works for rare, offline use but loads every shard and has slow tail latency.", "Better: stream changes (CDC) into a warehouse or a time-partitioned analytics store and query there ([[change-data-capture]], [[olap-data-warehouse]]).", "Or maintain a global secondary index sharded by date, accepting async lag and hot partition issues for the current day.", "Keep operational queries on the shard key; analytics elsewhere."] },
    { q: "When is a directory-based scheme better than hashing?", level: "SDE-2", hint: "Uneven tenants and migrations.", answer: ["Tenants vary hugely in size, so you want to place large ones on dedicated shards and pack small ones.", "Frequent rebalancing: edit a mapping instead of rehashing.", "Heterogeneous hardware or regional placement and residency rules.", "Cost: lookup hop, cache invalidation, and the directory becomes a critical, highly available component (often replicated via consensus, or cached in the client)."] }
  ],
  quiz: [
    { q: "A time-series table is range-partitioned by timestamp across 10 shards. Write throughput is limited to what one shard can handle. Why?", options: ["Range partitioning cannot spread writes at all", "Timestamps are not unique", "New rows always have the largest timestamps, so all writes land on the shard owning the newest range", "Each shard rejects writes from other shards"], answer: 2, explain: "With a monotonic key, the 'current' range receives every insert, creating a write hotspot while older shards sit idle. Prefixing the key with a hash or tenant, or hashing the key, spreads writes at the price of efficient time-range scans." },
    { q: "You shard users by user_id across 8 shards and need login by email, which must be unique across the whole system. Best design?", options: ["Query all 8 shards for the email on each login and hope the index is fast", "Maintain a lookup (global index) table sharded by email that maps to user_id, and enforce uniqueness there", "Make email the shard key for all tables", "Drop the uniqueness requirement"], answer: 1, explain: "A global index sharded by the lookup attribute gives one-hop login and a single place to enforce uniqueness. Scatter-gather works but multiplies load and tail latency; making email the shard key breaks all the user_id-oriented queries; dropping uniqueness is a correctness failure." },
    { q: "You use hash(user_id) mod 8 with 8 shards and add a 9th. Roughly what fraction of keys move?", options: ["About 8/9 of them", "About 1/9 of them", "None, because hashes are stable", "Exactly half"], answer: 0, explain: "A key stays put only if hash mod 8 equals hash mod 9, which is true for roughly 1 in 9 keys. So about 8/9 (89 percent) change shards. Consistent hashing or fixed logical slots reduce movement to about 1/9." },
    { q: "Which situation best justifies sharding over scaling up and adding replicas?", options: ["Read latency is high because of a missing index", "The working set fits in memory but dashboards are slow", "Sustained write throughput and data size exceed what the largest practical primary can handle, after indexing and archiving", "The team wants to look more scalable"], answer: 2, explain: "Sharding is the answer to write volume and size beyond a single node. Missing indexes and slow dashboards have much cheaper fixes (indexes, replicas, a warehouse), and sharding for appearances adds cost without benefit." },
    { q: "In a multi-tenant SaaS, one customer produces 40 percent of all traffic and sits on a shard that is overloaded. What is the most appropriate fix with minimal disruption?", options: ["Add more shards with the same hash function and wait", "Use a directory mapping to move that tenant to a dedicated shard, or split its data across shards with a composite key", "Switch all tenants to range partitioning", "Increase the replica count of every shard"], answer: 1, explain: "A single hot tenant stays on one shard however many shards you add. A directory lets you move the tenant to dedicated capacity, and a composite key such as (tenant, hash(user)) can spread its load. Replicas help reads only; blanket repartitioning is overkill." },
    { q: "A query for the 20 most recent posts across all users runs on a table sharded by user_id. What does the router have to do?", options: ["Ask one shard chosen at random", "Ask each shard for all its posts and sort them in the router", "Reject the query because it lacks the shard key", "Ask every shard for its 20 most recent posts and merge to the top 20"], answer: 3, explain: "Without the shard key the query must scatter to all shards, and since the global top 20 is contained within the union of each shard's top 20, each shard returns only 20 rows to be merged. Latency is that of the slowest shard; a derived timeline store avoids this on hot paths." }
  ],
  flashcards: [
    { front: "Sharding vs replication", back: "Sharding splits different data across nodes for scale; replication copies the same data across nodes for availability and read scale." },
    { front: "Shard key", back: "The column(s) used to decide which shard owns a row. Hard to change later; choose for cardinality, load spread, query alignment and co-location." },
    { front: "Range partitioning", back: "Contiguous key ranges per shard. Great for range scans; risks hotspots with monotonic keys." },
    { front: "Hash partitioning", back: "shard = hash(key) mod N or via ring/slots. Even spread; range queries scatter; naive mod N reshuffles on resize." },
    { front: "Directory-based sharding", back: "A lookup service maps keys or tenants to shards. Maximum flexibility; costs an extra hop and a critical service." },
    { front: "Scatter-gather", back: "Sending a query to all shards and merging results, needed when the query lacks the shard key. Latency is the slowest shard." },
    { front: "Local vs global secondary index", back: "Local: index per shard, cheap writes, scatter reads. Global: index partitioned by the indexed term, cheap reads, cross-shard (often async) writes." },
    { front: "Hot shard remedies", back: "Salt or suffix keys, cache hot reads, isolate big tenants via directory, split ranges, fan-out strategies." },
    { front: "What to try before sharding", back: "Indexes and query fixes, caching, scale up, read replicas, archiving, time partitioning, functional split into services." },
    { front: "Why use many logical shards per physical node?", back: "So rebalancing moves whole logical shards instead of re-hashing keys, making growth incremental." },
    { front: "Redis Cluster hash slots", back: "16,384 slots assigned to nodes; a key maps to a slot via CRC16, so rebalancing moves slots." }
  ],
  resources: [
    { title: 'takeUforward: Data partitioning techniques', url: 'https://takeuforward.org/blogs/system-design/data-partitioning-techniques-in-system-design', type: 'article', author: 'takeUforward', why: 'Defines partitioning against sharding and replication, then covers horizontal and range-based techniques.', free: true },
    { title: "Designing Data-Intensive Applications, chapter 6: Partitioning", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "Clear treatment of key-range vs hash partitioning, secondary indexes and rebalancing strategies.", free: false },
    { title: "Vitess: What is Vitess", url: "https://vitess.io/docs/overview/whatisvitess/", type: "docs", author: "Vitess / CNCF", why: "A real sharding layer for MySQL; see how routing, vschema and resharding workflows are structured.", free: true },
    { title: "MongoDB: Sharding", url: "https://www.mongodb.com/docs/manual/sharding/", type: "docs", author: "MongoDB", why: "Shows routers, config servers, chunks and the balancer in a production sharded database.", free: true },
    { title: "MongoDB: Shard Keys", url: "https://www.mongodb.com/docs/manual/core/sharding-shard-key/", type: "docs", author: "MongoDB", why: "Concrete guidance on choosing keys by cardinality, frequency and monotonicity.", free: true },
    { title: "DynamoDB: Partition key design", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html", type: "docs", author: "AWS", why: "Practical advice on avoiding hot partitions, including write sharding.", free: true },
    { title: "PostgreSQL: Table Partitioning", url: "https://www.postgresql.org/docs/current/ddl-partitioning.html", type: "docs", author: "PostgreSQL Global Development Group", why: "The single-server precursor to sharding: range, list and hash partitions with pruning.", free: true }
  ],
  viz: ["sharding-strategies"]
});
