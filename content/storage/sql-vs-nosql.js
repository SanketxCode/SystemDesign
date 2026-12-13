SDH.addTopic({
  id: "sql-vs-nosql",
  track: "storage",
  kind: "concept",
  title: "SQL vs NoSQL",
  subtitle: "A decision framework built on access patterns, consistency needs and scale, not on folklore.",
  level: 1,
  minutes: 28,
  importance: 3,
  tags: ["sql", "nosql", "database-selection", "data-modeling"],
  prereqs: [],
  related: ["relational-modeling", "nosql-types", "db-selection-guide", "transactions-acid", "sharding-partitioning"],
  summary: "SQL and NoSQL are not rival religions. They are different bets about how your data is shaped, how it is queried, how much consistency you need and how far one machine can take you. This topic gives you a framework to decide from requirements and to defend the choice in an interview.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: a filing cabinet vs a warehouse of labelled boxes",
      blocks: [
        { t: "p", text: "Imagine a small accounting office. Every client, invoice and payment sits in a filing cabinet with strict forms: each invoice must name an existing client, each payment must point at an invoice. When the owner asks, \"which clients owe more than 10,000 and have an invoice older than 60 days?\", a clerk can answer by walking across the cabinet's cross-references, even though nobody planned that exact question in advance. This is the **relational model**: data in rigid tables, relationships expressed as references, questions answered by a declarative query language (SQL)." },
        { t: "p", text: "Now imagine a parcel warehouse that ships a million boxes a day. Every box has one label, and the label tells a robot exactly which shelf it lives on. The robot can fetch a box in a second no matter how big the warehouse grows, and you can add more robots and more shelves in parallel. But if you ask \"which boxes contain anything fragile and heavier than 5 kg?\", the robots have to open every box, because nobody planned that question. This is the spirit of many **NoSQL** systems: data is stored in the shape of the questions you already know you will ask, and in exchange the system scales out easily." },
        { t: "p", text: "Neither picture is better. The first optimises for **flexibility of questions** and **correctness guarantees**. The second optimises for **predictable performance at huge scale** for a **known set of questions**. Most database arguments are people with different workloads talking past each other." },
        { t: "callout", kind: "note", title: "What the words actually mean", text: "\"SQL\" is a query language, and by extension the relational databases that speak it (PostgreSQL, MySQL, SQL Server, Oracle). \"NoSQL\" is not a technology. It is a label for everything else: key-value stores, document stores, wide-column stores, graph databases. They share almost nothing except that they dropped one or more relational features to gain something else. See [[nosql-types]] for the four families." },
        { t: "h", text: "What breaks without a deliberate choice" },
        { t: "p", text: "Teams that pick a database by reputation get hurt in predictable ways. A startup picks a document store because \"schemaless is faster to build\", then discovers six months later that their data is deeply relational (users, orders, products, coupons), that they are re-implementing joins in application code, and that a refund must update three documents atomically. Another team picks PostgreSQL for a write-heavy sensor firehose, sizes one big machine, and hits the ceiling of a single node's disk bandwidth when volume grows tenfold. Both teams chose from tribal beliefs. Neither wrote down their access patterns first." },
        { t: "p", text: "The goal of this topic is to replace beliefs with a short checklist you can run in five minutes at a whiteboard." }
      ]
    },
    {
      id: "how-it-works",
      title: "How the two worlds actually differ",
      blocks: [
        { t: "p", text: "The honest comparison is along five axes. Everything else you have heard (\"SQL does not scale\", \"NoSQL has no transactions\", \"NoSQL is faster\") is a corollary of these, and most of those slogans are outdated or wrong." },
        { t: "h", text: "Axis 1: the data model and where the structure lives" },
        { t: "p", text: "In a relational database the **schema** is enforced by the database. A column has a type, a foreign key must point to a real row, a `NOT NULL` is a promise. You decompose data into many narrow tables (see [[relational-modeling]]) and reassemble it with joins. In most NoSQL stores the schema is enforced, if at all, by your application code. A document store lets you save a whole order with its line items nested inside one JSON-like document. A key-value store treats the value as an opaque blob. Moving structure into the application is flexible when the shape changes often, and dangerous when five services write the same collection with different assumptions." },
        { t: "h", text: "Axis 2: the query model" },
        { t: "p", text: "SQL is **declarative and ad hoc**: you describe what you want, and the planner chooses how to get it (which index, which join order). You can ask a question nobody anticipated, as long as the data is there. Most NoSQL systems are **access-pattern-first**: you list your queries up front and design keys and layouts so each query is a single lookup or a range scan on one partition. A question outside the design requires a full scan, a secondary index you add later, or a separate analytics pipeline." },
        { t: "h", text: "Axis 3: transactions and consistency" },
        { t: "p", text: "Relational engines give you multi-row, multi-table **ACID transactions** by default ([[transactions-acid]], [[isolation-levels-mvcc]]). Many NoSQL systems historically offered atomicity only for a single key or document and eventual consistency across replicas. This gap has narrowed: MongoDB has multi-document transactions, DynamoDB has `TransactWriteItems`, and Cassandra has lightweight transactions for compare-and-set. But these features come with limits on size, scope or latency, and the system is still designed around the single-partition case." },
        { t: "h", text: "Axis 4: scaling model" },
        { t: "p", text: "A classic relational database scales **up** (a bigger machine) and **out for reads** (replicas, see [[replication]]). Scaling writes beyond one primary requires [[sharding-partitioning]], which you must design, and which breaks cross-shard joins and transactions. Systems like Cassandra, DynamoDB and HBase were designed from day one to partition data across many nodes, so horizontal write scaling is the default and the data model is shaped to make it work. Note the arrow: the NoSQL systems did not discover a free lunch. They **removed** the features (arbitrary joins, cross-partition transactions) that make partitioning hard." },
        { t: "p", text: "And the counterweight: distributed SQL systems (Google Spanner, CockroachDB, YugabyteDB, TiDB) give you SQL and serializable transactions across partitions, at the cost of higher commit latency (consensus across replicas, possibly across regions) and operational complexity. Vitess shards MySQL transparently for the common single-shard queries. So \"SQL cannot scale\" is false. \"Scaling SQL writes is not free\" is true." },
        { t: "h", text: "Axis 5: workload shape" },
        { t: "p", text: "Ask what dominates. Point reads by key, huge write throughput, time-ordered appends, graph traversals, full text search and analytical scans over billions of rows are different workloads, and each has a family of systems tuned for it. The relational engine is the best general-purpose compromise, which is exactly why it is the right default." }
      ]
    },
    {
      id: "side-by-side",
      title: "The same data in both worlds",
      blocks: [
        { t: "p", text: "Take a tiny shop: customer Asha places an order for two items. Here is the relational shape." },
        { t: "code", lang: "sql", code: "CREATE TABLE customers (id BIGINT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE);\nCREATE TABLE orders    (id BIGINT PRIMARY KEY, customer_id BIGINT NOT NULL REFERENCES customers(id), placed_at TIMESTAMPTZ);\nCREATE TABLE order_items (order_id BIGINT REFERENCES orders(id), sku TEXT, qty INT, price_cents INT, PRIMARY KEY (order_id, sku));\n\n-- Ad hoc question nobody planned for:\nSELECT c.name, SUM(i.qty * i.price_cents) AS spend\nFROM customers c JOIN orders o ON o.customer_id = c.id\n                 JOIN order_items i ON i.order_id = o.id\nWHERE o.placed_at > now() - interval '30 days'\nGROUP BY c.id, c.name ORDER BY spend DESC LIMIT 10;", caption: "Normalised: three tables, any question answerable with a join." },
        { t: "p", text: "And here is the same data modelled for a document store, optimised for the single most common read, \"show me order 9001\":" },
        { t: "code", lang: "json", code: "{\n  \"_id\": 9001,\n  \"customer\": { \"id\": 7, \"name\": \"Asha\" },\n  \"placed_at\": \"2025-03-02T10:15:00Z\",\n  \"items\": [\n    { \"sku\": \"PEN-BLK\", \"qty\": 2, \"price_cents\": 150 },\n    { \"sku\": \"NOTE-A5\", \"qty\": 1, \"price_cents\": 400 }\n  ]\n}", caption: "Denormalised: one read returns everything the order page needs, on one partition." },
        { t: "p", text: "Reading one order is now a single lookup with no join. The price you pay: the customer's name is copied into every order, so if Asha changes her name the old orders keep the old name (maybe that is even correct for an invoice, maybe it is a bug), and the question \"top 10 customers by 30-day spend\" now requires scanning or a pre-built aggregate." },
        { t: "diagram", dir: "LR", caption: "The two shapes of the same data. Relational spreads it out and reassembles at read time; the document store pre-assembles it at write time.", nodes: [
          { id: "q1", label: "Read order 9001", kind: "client" },
          { id: "sql", label: "SQL engine", kind: "service", sub: "3 tables + joins" },
          { id: "c", label: "customers", kind: "db" },
          { id: "o", label: "orders", kind: "db" },
          { id: "i", label: "order_items", kind: "db" },
          { id: "doc", label: "Document store", kind: "service", sub: "1 lookup by _id" },
          { id: "d", label: "orders collection", kind: "db", sub: "nested items" }
        ], edges: [
          { from: "q1", to: "sql" }, { from: "sql", to: "c", label: "join" }, { from: "sql", to: "o", label: "join" }, { from: "sql", to: "i", label: "join" },
          { from: "q1", to: "doc" }, { from: "doc", to: "d" }
        ] }
      ]
    },
    {
      id: "variants",
      title: "A decision framework",
      blocks: [
        { t: "p", text: "Work through these questions in order. The first one that gives a strong signal usually decides it." },
        { t: "steps", title: "Five questions to pick a database", items: [
          { title: "1. Do you need multi-entity invariants?", text: "If a single business action must change several rows or entities atomically (transfer money, reserve inventory and charge a card, enforce uniqueness across a table), you want real transactions and constraints. That points to a relational database, or a distributed SQL system if you also need scale." },
          { title: "2. Are your queries known and key-shaped, or exploratory?", text: "Product teams, analysts and future features will ask questions you cannot predict. If that is your situation, SQL's ad hoc querying is worth a lot. If the entire workload is \"get by id\", \"get latest N for user\", \"increment counter\", a key-oriented NoSQL store is a clean fit." },
          { title: "3. What is the real write volume and data size?", text: "Do the arithmetic ([[back-of-envelope]]). A single well-tuned PostgreSQL or MySQL primary on modern hardware can sustain on the order of thousands to tens of thousands of simple writes per second and hold multiple terabytes. Below that, scale is not a reason to leave SQL. Above hundreds of thousands of writes per second or petabytes, you need partition-native storage." },
          { title: "4. How do you want to fail across regions or zones?", text: "If the product must stay writable in every region during a partition and can tolerate conflict resolution (shopping carts, presence, counters), systems that accept writes in several places, such as Cassandra (leaderless) or DynamoDB global tables (multi-active), fit. If you cannot tolerate lost or conflicting writes (balances, inventory), pick a system with a single authoritative writer per item." },
          { title: "5. Does the data have a special shape?", text: "Graph traversals, time series, full-text search, geospatial queries and blobs each have purpose-built engines. Use them for that slice, not for everything. A common mature architecture is one relational source of truth plus derived stores (search index, cache, analytics warehouse)." }
        ] },
        { t: "diagram", dir: "TB", caption: "A decision path. Real answers often land in the last box: one relational truth plus derived stores.", nodes: [
          { id: "start", label: "List queries and invariants", kind: "user" },
          { id: "inv", label: "Multi-entity invariants?", kind: "service" },
          { id: "rel", label: "Relational / distributed SQL", kind: "db" },
          { id: "scale", label: "Beyond one node's writes?", kind: "service" },
          { id: "kv", label: "Partition-native store", kind: "db", sub: "DynamoDB, Cassandra" },
          { id: "replicas", label: "Relational + replicas", kind: "db" },
          { id: "poly", label: "Add derived stores", kind: "search", sub: "search, cache, warehouse" }
        ], edges: [
          { from: "start", to: "inv" }, { from: "inv", to: "rel", label: "yes" }, { from: "inv", to: "scale", label: "no" }, { from: "rel", to: "poly" },
          { from: "scale", to: "kv", label: "yes, key-shaped" }, { from: "scale", to: "replicas", label: "no" },
          { from: "replicas", to: "poly" }, { from: "kv", to: "poly" }
        ] },
        { t: "compare", title: "Relational vs non-relational at a glance", items: [
          { name: "Relational (PostgreSQL, MySQL)", pros: ["Ad hoc queries and joins", "Strong constraints and ACID transactions", "Mature tooling, 40 years of operational knowledge", "Flexible when requirements change"], cons: ["Write scaling beyond one node needs sharding or distributed SQL", "Schema migrations on huge tables need care", "Rigid for deeply nested or highly variable records"], useWhen: "Default for business data: users, orders, payments, inventory, anything with relationships and invariants." },
          { name: "Non-relational (Dynamo-style, Cassandra, MongoDB)", pros: ["Horizontal scale built in", "Predictable latency for key-based access", "Flexible or no schema, good for variable records", "Easy multi-region replication in several systems"], cons: ["Queries limited to modelled access patterns", "Weaker or narrower transactions", "Denormalised data means duplicate updates", "Analytical questions need a separate pipeline"], useWhen: "Massive key-based workloads, known access patterns, event or time-ordered data, or availability-first multi-region designs." }
        ] },
        { t: "table", head: ["Workload", "Natural fit", "Why"], rows: [
          ["Banking ledger, orders, inventory", "PostgreSQL, MySQL, CockroachDB, Spanner", "Multi-row invariants, auditability, ad hoc reporting"],
          ["Session store, rate-limit counters, leaderboard", "Redis", "Sub-millisecond key access, atomic increments, sorted sets"],
          ["User profile / product catalogue with varying attributes", "MongoDB, DynamoDB, or PostgreSQL JSONB", "Each entity read whole; attributes differ per record"],
          ["Chat history, IoT telemetry, activity feeds", "Cassandra, ScyllaDB, DynamoDB, HBase", "Very high write rate, partition by user/device, time-ordered clustering"],
          ["Social graph, fraud rings, recommendations by path", "Neo4j or a graph layer", "Multi-hop traversals are the query"],
          ["Search box with ranking and facets", "Elasticsearch / OpenSearch", "Inverted index, see [[search-engines]]"],
          ["Dashboards over billions of rows", "Columnar warehouse (BigQuery, Snowflake, ClickHouse)", "Scans and aggregates, see [[olap-data-warehouse]]"]
        ], caption: "Rule of thumb mapping. The last column matters more than the first." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs, myths and the real costs",
      blocks: [
        { t: "h", text: "Myths worth retiring" },
        { t: "list", items: [
          "**\"SQL does not scale.\"** Instagram (PostgreSQL), GitHub and Shopify (MySQL) have run enormous workloads on relational databases, using replicas, partitioning and sharding layers (for example Vitess for MySQL). It scales with work. What you give up when sharded is cross-shard joins and transactions, and that is a property of any partitioned store.",
          "**\"NoSQL is schemaless.\"** The schema still exists. It just lives in your code and in every reader of the data. \"Schema-on-read\" means every consumer must handle every historical shape. That is a real cost during migrations.",
          "**\"NoSQL is faster.\"** A key lookup in DynamoDB and a primary-key lookup in PostgreSQL are both fast. NoSQL wins on predictable latency under massive parallel load, not on single-query speed. A badly modelled NoSQL scan is far slower than a well-indexed SQL query.",
          "**\"NoSQL means no transactions / eventual consistency.\"** Many offer transactions, and many can be configured for strong reads. The honest statement is that their guarantees are narrower and cost more latency.",
          "**\"The CAP theorem says pick two.\"** CAP only describes behaviour during a network partition. Day to day, the useful trade-off is latency vs consistency. See [[cap-theorem]] and [[pacelc]]."
        ] },
        { t: "h", text: "What you give up going NoSQL" },
        { t: "list", items: [
          "**Joins and ad hoc queries.** You will either duplicate data into each query's shape or fetch and combine in application code.",
          "**Referential integrity.** Nothing stops you deleting a customer while orders still point at them. You write cleanup jobs.",
          "**Flexible re-querying.** The day product asks a new question, you may need a backfill into a new table or a new index. In DynamoDB, a new access pattern can mean a new global secondary index or a full re-modelling.",
          "**Operational familiarity.** Fewer engineers know how to debug hot partitions or compaction storms than a slow SQL query."
        ] },
        { t: "h", text: "What you give up staying relational" },
        { t: "list", items: [
          "**Easy write scaling.** Beyond one primary you take on [[sharding-partitioning]] or a distributed SQL product.",
          "**Cheap multi-region writes.** A single-leader database forces a choice: remote writes pay cross-region latency, or you accept a failover window.",
          "**Pure schema freedom.** Migrations on a table with a billion rows need online-schema-change tools and discipline."
        ] },
        { t: "callout", kind: "sde2", title: "Polyglot persistence is the mature answer", text: "Real systems rarely pick one store. A typical design is PostgreSQL as the system of record, Redis for cache and counters, Elasticsearch for search, Kafka to fan changes out ([[change-data-capture]]) and a warehouse for analytics. The risk is consistency between the copies, so name which store is the source of truth and make the others rebuildable derived views." },
        { t: "callout", kind: "warn", title: "The hidden cost: two systems to operate", text: "Every additional database engine adds backups, upgrades, monitoring, on-call knowledge and a new class of failure. \"Use the best tool for each job\" has a price. Prefer PostgreSQL's built-in features (JSONB, full-text search, partitioning, `LISTEN/NOTIFY`) until measurements say otherwise." }
      ]
    },
    {
      id: "real-world",
      title: "How real systems chose",
      blocks: [
        { t: "p", text: "These are widely documented patterns. Treat them as illustrations of reasoning, not as universal prescriptions." },
        { t: "list", items: [
          "**Amazon's shopping cart and the Dynamo paper (2007).** The cart had a simple access pattern (get and update by customer key), needed to always accept writes, and could tolerate merge conflicts. That led to a leaderless, eventually consistent design. It inspired Cassandra and the DynamoDB service. Note that Amazon's order and payment flows are a different problem with different needs.",
          "**Discord's messages.** Messages are written at very high rates, always read by channel in time order, and never need cross-channel joins. They have publicly described moving message storage from MongoDB to Cassandra and later to ScyllaDB, partitioning by channel and a time bucket. The access pattern is the whole story.",
          "**Instagram and many web companies on PostgreSQL / MySQL.** Core entities (users, photos, relationships) live in relational stores, sharded by user when needed, with Redis and Memcached for hot reads.",
          "**Ledgers and payment systems in general.** Money movement needs strict invariants and auditability, so strongly consistent relational or distributed-SQL storage is the norm, with idempotency keys to make retries safe. (Choices vary by company; some build their own document-database layer, but the invariants requirement is the same.)",
          "**Google Spanner and CockroachDB.** Prove you can have SQL, secondary indexes and serializable transactions on a partitioned, replicated store, paying commit latency for cross-node consensus ([[consensus-raft-paxos]]).",
          "**Uber and Pinterest.** Both have described running MySQL at large scale with custom sharding layers on top, and using specialised stores for specific workloads. The relational core survives because it is flexible."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "p", text: "The database choice is one of the most visible decisions in any design. Interviewers do not grade on which database you name. They grade on whether your justification traces back to requirements you stated earlier. A mid-level answer says \"I will use Cassandra because it scales\". A strong answer says \"writes are 200k/s partitioned by user, reads are the last 50 messages per conversation, and we never join across users, so a partition-native store fits; the cost is we lose ad hoc queries, which we serve from a derived search index.\"" },
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"I start from access patterns and invariants, not technology. If the data has relationships and we need multi-row transactions or ad hoc queries, I default to a relational database like PostgreSQL, add read replicas, and shard later if write volume demands it. If the workload is huge, key-based, and time-ordered, with a small set of known queries and tolerance for eventual consistency, I use a partition-native store like DynamoDB or Cassandra and model tables around each query. Often I use both: a relational source of truth and derived stores for search or cache. The cost I name out loud is what I gave up: joins, or strong transactions, whichever the choice dropped.\"" },
        { t: "h", text: "Follow-ups to be ready for" },
        { t: "list", items: [
          "**\"Why not just use MongoDB for everything?\"** Cross-document invariants, joins and reporting become application code. Fine for self-contained aggregates, painful for relational domains.",
          "**\"How would you scale PostgreSQL writes?\"** Vertical first, then batching and indexes, then partitioning tables, then sharding by a key such as tenant or user, accepting that cross-shard queries need scatter-gather ([[sharding-partitioning]]). Mention Citus, Vitess or a distributed SQL database as options.",
          "**\"What if the requirements change and we need a new query?\"** In SQL, add an index or write a join. In a key-oriented store, add a secondary index or a new projection table and backfill. This is why access patterns must be settled early.",
          "**\"Can NoSQL do transactions?\"** Yes, in a narrow form. Know the examples (MongoDB multi-document, DynamoDB TransactWriteItems) and say that they trade throughput for atomicity.",
          "**\"CAP?\"** Describe behaviour during a partition for your choice, then move to the everyday latency trade-off ([[pacelc]])."
        ] },
        { t: "callout", kind: "tip", text: "Say the sentence \"I would choose X because the dominant query is Y, and I accept losing Z.\" It shows you understand that every choice drops something. For the structured version of this skill, see [[db-selection-guide]] and [[tradeoff-thinking]]." }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Choosing by resume.** Picking a database because the team wants to learn it. Resume-driven design is a top cause of re-platforming projects.",
          "**Premature sharding or premature NoSQL.** Most products never outgrow one well-run relational primary plus replicas and a cache. Design for 10x, not 1000x, and write down the trigger that makes you revisit.",
          "**Modelling NoSQL like SQL.** Normalising data across many DynamoDB tables and joining in code gives you the downsides of both worlds.",
          "**Ignoring the read-modify-write race.** Without transactions or conditional writes, two concurrent updates lose one. Know the compare-and-set or version-column pattern ([[isolation-levels-mvcc]]).",
          "**Using one store for OLTP and analytics.** A giant reporting query on the primary can starve live traffic. Route analytics to a replica or a warehouse.",
          "**Treating the cache or search index as source of truth.** Derived stores must be rebuildable from the system of record.",
          "**Forgetting the migration path.** A document store with ten shapes of the same entity needs version fields and lazy migrations. Plan how a field gets renamed."
        ] }
      ]
    }
  ],
  takeaways: [
    "SQL vs NoSQL is a decision about access patterns, invariants, scale and consistency, not about fashion.",
    "Default to a relational database for business data: it gives ad hoc queries, constraints and ACID transactions, and it scales further than folklore claims.",
    "Pick a partition-native NoSQL store when the workload is huge, key-based and time-ordered, with known queries and tolerance for eventual consistency.",
    "NoSQL systems scale writes by removing features (joins, cross-partition transactions). Distributed SQL such as Spanner and CockroachDB gets those features back by paying commit latency.",
    "\"Schemaless\" moves the schema into application code; it does not remove it.",
    "Mature architectures are polyglot: one source of truth plus derived stores for cache, search and analytics, each rebuildable.",
    "In interviews, justify the choice by tracing it to stated requirements and name what you gave up."
  ],
  interviewQuestions: [
    { q: "You are designing a chat app with 100M users. Which database for messages and why?", level: "SDE-2", hint: "Write the dominant read and write first, then see which store fits it.", answer: ["State the access pattern: append messages, read last N per conversation, no cross-conversation joins.", "Partition-native wide-column or key-value store (Cassandra, ScyllaDB, DynamoDB) partitioned by conversation id with time-ordered clustering.", "Keep users, accounts and billing in a relational database where invariants matter.", "Name the cost: no ad hoc queries, so search comes from a derived index ([[search-engines]]).", "Mention bucketing by time to avoid unbounded partitions."] },
    { q: "A teammate says \"SQL does not scale, let us use NoSQL.\" How do you respond?", level: "SDE-2", hint: "Quantify before you decide, and separate read scaling from write scaling.", answer: ["Ask for numbers: reads/sec, writes/sec, data size, growth.", "Relational databases scale reads with replicas and caches, and writes with vertical scaling, batching, partitioning, then sharding.", "NoSQL scales writes by dropping joins and cross-partition transactions; check whether the product needs them.", "Consider distributed SQL as a middle path.", "Recommend measuring and set a trigger threshold for migration."] },
    { q: "When would you store the same data in more than one database?", level: "SDE-2", hint: "Think source of truth and derived views.", answer: ["When different query shapes need different engines: relational truth, search index, cache, analytics warehouse.", "Designate one system of record; replicate via change data capture or an outbox ([[change-data-capture]]).", "Derived stores must be rebuildable and tolerate staleness.", "Cost: more operational surface and consistency lag between copies."] },
    { q: "What does it cost you to denormalise into a document model?", level: "SDE-2", hint: "Think about updates, not reads.", answer: ["Reads become one lookup, but copies of shared data must be updated in many documents.", "No joins, so reporting across entities needs scans or pre-aggregation.", "Atomic updates across documents may need transactions or sagas ([[saga-pattern]]).", "Decide per field whether the copy should be frozen (price at purchase time) or kept fresh (display name)."] }
  ],
  quiz: [
    { q: "An e-commerce checkout must decrement inventory, create an order and record a payment intent so that either all happen or none do. Which statement best guides the database choice?", options: ["Use a key-value store because checkout is a hot path and KV is fastest", "Use a store with multi-row ACID transactions, typically relational, because the invariant spans several entities", "Use a document store because orders are nested documents", "Any store works because the application can retry until it succeeds"], answer: 1, explain: "The deciding factor is the multi-entity invariant. Relational databases (or distributed SQL) give atomic multi-row transactions natively. Retrying in application code does not give atomicity: a crash between steps leaves a half-completed checkout. Speed is not the constraint here." },
    { q: "A team stores sensor readings: 300k writes/s, always read as the last hour for one device, never joined. They propose Cassandra. What is the main cost they are accepting?", options: ["They lose ad hoc and cross-device queries, which must come from another system", "Reads by device become slow because there is no index", "Writes are not durable", "They can no longer replicate across zones"], answer: 0, explain: "Cassandra serves partition-key queries very well, so by-device reads are fast, and it is durable and replicated. What the team gives up is flexible querying: questions like fleet-wide averages need a derived pipeline or warehouse." },
    { q: "Which claim about NoSQL is most accurate?", options: ["NoSQL databases have no schema, so changing data shape is free", "NoSQL databases cannot do any transactions", "NoSQL systems scale writes mostly by dropping features such as arbitrary joins and cross-partition transactions", "NoSQL systems are always faster than relational ones for the same query"], answer: 2, explain: "Partitioning is easy when queries and transactions stay within one partition, so partition-native stores restrict the model. Schema responsibility moves to code, many offer limited transactions, and speed depends on workload and modelling." },
    { q: "Your PostgreSQL primary is at 70% CPU from writes and growing 20% per quarter. What is the best first move?", options: ["Migrate immediately to a NoSQL database", "Shard into 16 databases now", "Add read replicas, which spread write load", "Profile and fix slow queries and indexes, batch writes, scale up the instance, and plan sharding or partitioning with a trigger"], answer: 3, explain: "Cheap, reversible steps come first: tuning, batching, a bigger machine. Read replicas help reads only; every write still goes through the primary. Sharding and rewrites to NoSQL are expensive and should be triggered by data, not panic." },
    { q: "A product catalogue has items with wildly different attributes (shoes have size, laptops have RAM). Most reads fetch one item whole. What is a sensible choice?", options: ["A graph database", "A document store, or a relational table with a JSONB column for the variable attributes", "A column per possible attribute in a relational table", "A separate table per product type with no shared key"], answer: 1, explain: "Variable-shape entities read whole fit documents or JSONB well. Hundreds of mostly NULL columns are brittle, a table per type makes browsing across types painful, and nothing here is a graph traversal problem." },
    { q: "Why can a document model go wrong when the same customer name is embedded in millions of orders?", options: ["Documents cannot contain strings that repeat", "Reads become slower because documents are larger", "Updating a shared fact means rewriting many documents, and some copies may be missed or intentionally frozen", "Documents lose their ACID properties at that size"], answer: 2, explain: "Duplication trades read simplicity for write complexity. You must decide whether each copy should stay historical or be kept in sync, and implement the sync. Document size is a minor concern compared with update anomalies." }
  ],
  flashcards: [
    { front: "What is NoSQL, precisely?", back: "A catch-all label for non-relational stores (key-value, document, wide-column, graph) that dropped some relational features to gain scale, flexibility or specialised performance." },
    { front: "Why do partition-native stores scale writes easily?", back: "They restrict queries and transactions to one partition, so data can be spread across nodes without cross-node coordination for most operations." },
    { front: "Access-pattern-first modelling", back: "Design tables or keys from the list of queries the application will run, not from the entities. Typical in DynamoDB and Cassandra." },
    { front: "Schema-on-write vs schema-on-read", back: "Relational databases enforce structure on write. Many NoSQL stores accept anything and every reader must cope with each historical shape." },
    { front: "Polyglot persistence", back: "Using several databases, each for what it does best, with one designated source of truth and derived, rebuildable copies elsewhere." },
    { front: "Can SQL databases scale horizontally?", back: "Yes, with replicas for reads and sharding for writes (Vitess, Citus), or distributed SQL systems such as Spanner and CockroachDB. It costs cross-shard queries or commit latency." },
    { front: "Default database choice for business data?", back: "A relational database such as PostgreSQL: ad hoc queries, constraints and ACID transactions, with plenty of headroom for most products." },
    { front: "Main cost of denormalisation?", back: "Update anomalies: shared facts are duplicated, so changes must be applied to many places." },
    { front: "What does the CAP theorem actually describe?", back: "The choice between consistency and availability only while a network partition is happening. Day to day the trade-off is latency vs consistency (PACELC)." }
  ],
  resources: [
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "Chapters 2 and 3 are the best treatment of data models and query languages; read them to ground this whole track.", free: false },
    { title: "Dynamo: Amazon's Highly Available Key-value Store", url: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf", type: "paper", author: "DeCandia et al.", why: "The origin story of the 'known access pattern, always writable' design that started the NoSQL wave.", free: true },
    { title: "Amazon DynamoDB: core components", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.CoreComponents.html", type: "docs", author: "AWS", why: "Short, concrete introduction to partition and sort keys, the vocabulary of key-oriented modelling.", free: true },
    { title: "MongoDB data modeling introduction", url: "https://www.mongodb.com/docs/manual/data-modeling/", type: "docs", author: "MongoDB", why: "Official guidance on embedding vs referencing, the core document-modelling decision.", free: true },
    { title: "How Discord Stores Trillions of Messages", url: "https://discord.com/blog/how-discord-stores-trillions-of-messages", type: "article", author: "Discord Engineering", why: "A real case of choosing a store from the access pattern and then re-choosing as scale grew.", free: true }
  ],
  viz: []
});
