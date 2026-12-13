SDH.addTopic({
  id: "nosql-types",
  track: "storage",
  kind: "concept",
  title: "NoSQL Families: KV, Document, Wide-Column, Graph",
  subtitle: "Four data models, four sweet spots, and the habit of modelling from queries instead of entities.",
  level: 2,
  minutes: 34,
  importance: 3,
  tags: ["nosql", "key-value", "document", "wide-column", "graph", "dynamodb", "cassandra"],
  prereqs: ["sql-vs-nosql"],
  related: ["indexing", "sharding-partitioning", "replication", "b-tree-vs-lsm", "db-selection-guide", "consistent-hashing"],
  summary: "NoSQL covers four distinct data models. Key-value stores give you the fastest lookups; document stores keep self-contained aggregates; wide-column stores spread huge sorted partitions across clusters; graph databases make relationships the first-class citizen. This topic shows each model with concrete data, ideal use cases and the access-pattern-first modelling that all of them demand.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: choose the shape of the container to match the thing you carry",
      blocks: [
        { t: "p", text: "A relational database is a good all-round suitcase: rectangular compartments (tables), clear rules, and you can rearrange the contents however you like. But sometimes the cargo has a very specific shape. If you only ever carry one item and need to grab it instantly, a coat hook beats a suitcase. If you carry self-contained kits (each a tool plus its manual plus spare parts), a toolbox with one box per kit is better. If you carry a library that grows by a billion shelves and must be spread over 500 trucks, you want shelves that are labelled so each truck owns a range. And if the value of your cargo is in how things connect (who knows whom), you want a corkboard with strings." },
        { t: "p", text: "Those four containers are the NoSQL families: **key-value**, **document**, **wide-column** and **graph**. They emerged because large web companies hit the limits of a single relational machine and noticed that their workloads were narrower than \"any query on any data\". Dropping generality bought scale, speed or a more natural fit." },
        { t: "callout", kind: "note", title: "One rule for all four", text: "Relational design starts from the entities and lets queries come later. NoSQL design starts from the **queries** (the access patterns) and shapes the data to answer each of them cheaply. If you do not know your access patterns yet, you are not ready to pick a NoSQL model, and that is itself an argument for starting relational ([[sql-vs-nosql]])." }
      ]
    },
    {
      id: "kv",
      title: "Key-value stores",
      blocks: [
        { t: "p", text: "The simplest model: a giant dictionary. `get(key)`, `put(key, value)`, `delete(key)`. The store treats the value as opaque bytes (or, in Redis, as a typed structure). Because the only access path is the key, the system can hash keys to nodes ([[consistent-hashing]]) and answer in constant time, which makes latency predictable and scale almost linear." },
        { t: "table", head: ["Key", "Value"], rows: [
          ["session:9f3a", "{ user: 7, cart: [...], expires: 1735000000 }"],
          ["ratelimit:ip:203.0.113.5:2025-03-02T10:15", "42"],
          ["feature:new-checkout", "on"],
          ["user:7:profile", "<serialized profile blob>"]
        ], caption: "Typical key-value contents. The key encodes the identity; the value is whatever the application needs." },
        { t: "h", text: "Flavours" },
        { t: "list", items: [
          "**In-memory (Redis, Memcached):** microsecond to sub-millisecond access. Redis adds rich values: strings, hashes, lists, sets, sorted sets, streams, bitmaps, HyperLogLog ([[probabilistic-structures]]), plus atomic operations such as `INCR`, so counters and leaderboards are one command. Used as cache ([[distributed-cache]]), session store, rate limiter and queue.",
          "**Durable, partitioned (DynamoDB, Riak, Aerospike, etcd for small config):** the primary store for key-shaped data at scale. DynamoDB, though often called key-value, is in practice a key-value and document hybrid with sort keys, covered below.",
          "**Embedded (RocksDB, LevelDB, BoltDB):** a library, not a server, used as the storage layer inside other databases ([[b-tree-vs-lsm]])."
        ] },
        { t: "h", text: "Strengths, limits, use cases" },
        { t: "list", items: [
          "**Strengths:** fastest and simplest; trivially shardable; atomic single-key operations; easy to reason about performance.",
          "**Limits:** no queries by value (you cannot ask \"all sessions for user 7\" unless you build a second key), no joins, no multi-key transactions in most stores. Key design is everything.",
          "**Use cases:** caching, sessions, rate limiting, feature flags, shopping carts, idempotency keys, distributed locks (with care, see [[distributed-locks]]), leaderboards (Redis sorted sets), metadata lookups such as short URL to long URL ([[cs-url-shortener]])."
        ] }
      ]
    },
    {
      id: "document",
      title: "Document stores",
      blocks: [
        { t: "p", text: "A document store keeps self-describing records (usually JSON or BSON) in collections, addressed by an id, and **understands the document's structure**, so you can index and query inside it. Documents may nest objects and arrays, so one document can hold what a relational design would spread across several tables. The key modelling idea is the **aggregate**: data that is read and written together lives together." },
        { t: "code", lang: "json", code: "{\n  \"_id\": \"order_9001\",\n  \"customer\": { \"id\": \"cust_7\", \"name\": \"Asha\" },\n  \"status\": \"paid\",\n  \"items\": [\n    { \"sku\": \"PEN-BLK\", \"qty\": 2, \"price_cents\": 150 },\n    { \"sku\": \"NOTE-A5\", \"qty\": 1, \"price_cents\": 400 }\n  ],\n  \"shipping\": { \"city\": \"Pune\", \"pin\": \"411001\" },\n  \"placed_at\": { \"$date\": \"2025-03-02T10:15:00Z\" }\n}", caption: "An order aggregate. One read returns everything the order page needs; the update is atomic because it touches one document." },
        { t: "h", text: "Embed or reference?" },
        { t: "p", text: "The central decision in document modelling. **Embed** when the child data is read with the parent, belongs to one parent, and is bounded in size (order items, an address). **Reference** (store an id and fetch separately) when the child is shared across many parents (a product referenced by thousands of orders), is large or unbounded (every comment on a viral post), or changes independently. Documents have size limits (16 MB in MongoDB, 400 KB per item in DynamoDB), so unbounded arrays are a design error." },
        { t: "compare", title: "Embed vs reference", items: [
          { name: "Embed", pros: ["One read, no join", "Atomic update of the whole aggregate", "Natural fit to the UI"], cons: ["Duplicates shared data", "Document grows without bound if misused", "Updating a child means rewriting the parent"], useWhen: "One-to-few relationships read together: order and its items, blog post and tags." },
          { name: "Reference", pros: ["Single source of truth", "Small, stable documents", "Child can be queried independently"], cons: ["Extra queries or $lookup joins", "No multi-document atomicity without transactions", "More round trips"], useWhen: "One-to-many with large cardinality or shared entities: user and their posts, product and reviews." }
        ] },
        { t: "list", items: [
          "**Systems:** MongoDB (the dominant one), Couchbase, Firestore, CouchDB, Amazon DocumentDB (MongoDB-compatible API), and PostgreSQL JSONB as a lightweight alternative.",
          "**Strengths:** flexible schema for evolving or variable data; rich secondary indexes and queries on nested fields; natural mapping to application objects.",
          "**Limits:** joins are weak or absent; denormalised copies drift; cross-document transactions exist but are costlier and bounded; schema flexibility becomes schema chaos without validation (MongoDB supports JSON-schema validation).",
          "**Use cases:** content management, product catalogues with varying attributes, user profiles and settings, mobile and offline-sync backends, event payload storage."
        ] }
      ]
    },
    {
      id: "wide-column",
      title: "Wide-column stores",
      blocks: [
        { t: "p", text: "Wide-column stores (Bigtable, HBase, Cassandra, ScyllaDB) look like tables but behave very differently. Data is organised by a **partition key** that determines which node owns the row, and within a partition rows are kept sorted by **clustering columns** (Cassandra) or column-family keys (HBase). Rows in the same table can have different sets of columns, and a partition can hold millions of rows. Think of a nested sorted map: `partition_key -> clustering_key -> columns`." },
        { t: "code", lang: "sql", code: "-- Cassandra CQL: model the query \"latest messages in a chat\"\nCREATE TABLE messages_by_chat (\n  chat_id    uuid,\n  day        date,            -- time bucket keeps partitions bounded\n  sent_at    timeuuid,\n  sender_id  uuid,\n  body       text,\n  PRIMARY KEY ((chat_id, day), sent_at)   -- partition key = (chat_id, day); clustering = sent_at\n) WITH CLUSTERING ORDER BY (sent_at DESC);\n\nSELECT * FROM messages_by_chat WHERE chat_id = ? AND day = '2025-03-02' LIMIT 50;   -- one partition, already sorted", caption: "The table is designed for exactly one query. A second query (messages by sender) would get its own table, written alongside this one." },
        { t: "diagram", dir: "LR", caption: "A wide-column cluster. The partition key is hashed to pick the owning nodes; inside a partition rows are stored sorted by the clustering key, so a range read is one sequential scan.", nodes: [
          { id: "c", label: "Client", kind: "client" },
          { id: "co", label: "Coordinator node", kind: "service", sub: "any node can coordinate" },
          { id: "n1", label: "Node 1", kind: "db", sub: "partition (chat 5, Mon)" },
          { id: "n2", label: "Node 2", kind: "db", sub: "replica of that partition" },
          { id: "n3", label: "Node 3", kind: "db", sub: "replica of that partition" }
        ], edges: [
          { from: "c", to: "co", label: "hash(chat_id, day)" }, { from: "co", to: "n1" }, { from: "co", to: "n2" }, { from: "co", to: "n3" }
        ] },
        { t: "list", items: [
          "**Strengths:** linear horizontal scale; very high write throughput thanks to LSM storage ([[b-tree-vs-lsm]]); multi-datacenter replication with tunable consistency in Cassandra ([[quorums]]); sorted data inside a partition gives cheap time-range reads.",
          "**Limits:** you must know your queries; secondary indexes are limited, so you write one table per query; joins and aggregations are not supported; very large or hot partitions cause trouble; deletes create tombstones.",
          "**Use cases:** messaging history, activity and audit logs, IoT and time-series ingest ([[time-series-dbs]]), feeds, user-event stores, product recommendations served by key.",
          "**Bigtable heritage:** HBase and Bigtable partition by sorted row key ranges (tablets or regions) which enables range scans across rows; Cassandra hash-partitions, which spreads load but gives up cross-partition ordering."
        ] },
        { t: "callout", kind: "warn", title: "Partition design rules of thumb", text: "Keep partitions bounded (a common guideline for Cassandra is to stay well under about 100 MB and a few hundred thousand cells per partition; verify for your version), spread writes across many partitions, and avoid one celebrity key. Add a time bucket or a hash suffix to the partition key to split growth and heat." }
      ]
    },
    {
      id: "graph",
      title: "Graph databases",
      blocks: [
        { t: "p", text: "A graph database stores **nodes** (entities), **edges** (typed, directed relationships) and **properties** on both. The query language expresses patterns and traversals: \"friends of friends who like jazz\". In a relational database that is a chain of self-joins whose cost grows with every hop. In native graph stores such as Neo4j, each node holds direct pointers to its adjacent edges (**index-free adjacency**), so traversing a hop costs time proportional to the neighbours visited, not to the size of the whole dataset." },
        { t: "code", lang: "text", code: "// Cypher (Neo4j): recommend people that Asha's friends follow, but Asha does not yet follow\nMATCH (a:Person {name: 'Asha'})-[:FRIEND]->(f)-[:FOLLOWS]->(rec)\nWHERE NOT (a)-[:FOLLOWS]->(rec) AND a <> rec\nRETURN rec.name, count(f) AS mutual_friends\nORDER BY mutual_friends DESC LIMIT 10;", caption: "A two-hop pattern. The equivalent SQL needs three joins over a relationship table and gets worse with each additional hop." },
        { t: "list", items: [
          "**Systems:** Neo4j, Amazon Neptune, JanusGraph (on top of Cassandra or HBase), TigerGraph, and graph layers in multi-model databases. Social networks at the largest scale (Facebook's TAO) use custom graph stores built on sharded MySQL and caches rather than a general graph database.",
          "**Strengths:** deep traversals, shortest path, pattern matching, flexible evolving relationship types.",
          "**Limits:** harder to partition across machines because traversals cross partitions; smaller ecosystem; aggregate analytics over the whole graph often belong in a batch graph processor; supernodes (a celebrity with 50 million followers) are hot spots.",
          "**Use cases:** fraud rings, recommendation, identity resolution, knowledge graphs, network and IT dependency maps, access control hierarchies."
        ] },
        { t: "callout", kind: "tip", title: "Do you really need a graph database?", text: "A one- or two-hop relationship (followers of a user, mutual friends) is usually a plain indexed edge table, perhaps sharded by user. Reach for a graph database when queries are many hops deep, variable in depth, or path-shaped. Ask: is the relationship the query, or just a lookup?" }
      ]
    },
    {
      id: "how-it-works",
      title: "Access-pattern-first modelling: a DynamoDB walkthrough",
      blocks: [
        { t: "p", text: "DynamoDB shows the discipline most clearly because it gives you almost nothing else. A table has a **partition key** (hashed to choose the partition) and optionally a **sort key** (items with the same partition key are stored together, sorted by it). The only efficient operations are `GetItem`, and `Query` on one partition key with an optional sort-key condition. Everything else is a full scan or goes through a secondary index." },
        { t: "steps", title: "Method", items: [
          { title: "1. List the queries with frequency", text: "For an e-commerce service: Q1 get customer profile (very frequent). Q2 list a customer's orders, newest first (frequent). Q3 get one order with its items (frequent). Q4 list orders by status for the fulfilment team (rare, internal)." },
          { title: "2. Choose keys so each query is one partition lookup", text: "Partition key = customer id. Sort key = a typed prefix plus sortable value so different entity types share a partition." },
          { title: "3. Add secondary indexes for the remaining patterns", text: "A global secondary index (GSI) on `status` plus `placed_at` serves Q4. A GSI has its own partition key, is updated asynchronously, and costs extra write capacity." },
          { title: "4. Check partition heat and size", text: "Will any key take disproportionate traffic? Will any partition grow without bound? If so, add a suffix or time bucket." }
        ] },
        { t: "table", head: ["PK (partition key)", "SK (sort key)", "Attributes", "Serves"], rows: [
          ["CUST#7", "PROFILE", "name, email", "Q1: GetItem(CUST#7, PROFILE)"],
          ["CUST#7", "ORDER#2025-03-02T10:15#9001", "status, total", "Q2: Query PK=CUST#7, SK begins_with ORDER#, ScanIndexForward=false"],
          ["ORDER#9001", "META", "customer, status, total", "Q3: Query PK=ORDER#9001 returns META plus items"],
          ["ORDER#9001", "ITEM#PEN-BLK", "qty, price", "(same query)"],
          ["ORDER#9001", "ITEM#NOTE-A5", "qty, price", "(same query)"]
        ], caption: "Single-table design. One table holds several entity types; the key encodes the query. A GSI with partition key status and sort key placed_at serves Q4." },
        { t: "p", text: "Notice what happened. The customer's order list (Q2) lives in the customer's partition, sorted by time, so listing is one request that returns an ordered page. The order detail (Q3) is a second partition keyed by order id. We **wrote the order twice** (once as a summary under the customer, once as the full aggregate), accepting duplication so that each read is one lookup. Writing both must be atomic: DynamoDB `TransactWriteItems` or a retry that is idempotent." },
        { t: "h", text: "Hot partitions" },
        { t: "p", text: "DynamoDB divides throughput among partitions, and each partition has a ceiling on the order of 3,000 read units and 1,000 write units per second (check current documentation). A key like `date=2025-03-02` receiving all of today's writes concentrates load on a single partition while others sit idle. Remedies: **write sharding** (append a suffix `date#0` to `date#9` and read all ten), choosing a high-cardinality key such as user id, or caching hot reads. The same issue appears in Cassandra and every partitioned system ([[sharding-partitioning]], [[resharding-hotspots]])." }
      ]
    },
    {
      id: "variants",
      title: "Side by side",
      blocks: [
        { t: "table", head: ["", "Key-value", "Document", "Wide-column", "Graph"], rows: [
          ["Model", "key -> opaque or typed value", "key -> nested JSON aggregate", "partition key + sorted clustering rows", "nodes, edges, properties"],
          ["Query power", "By key only", "By key and by indexed fields inside the document", "By partition key plus clustering range", "Pattern matching and traversal"],
          ["Scales out", "Very easily", "Yes (sharded, e.g. MongoDB)", "Very easily", "Hard (traversals cross partitions)"],
          ["Transactions", "Single key; Redis MULTI", "Single document; multi-document supported", "Single partition; lightweight transactions", "Full ACID in Neo4j"],
          ["Typical engines", "Redis, DynamoDB, Memcached", "MongoDB, Couchbase, Firestore", "Cassandra, HBase, Bigtable, ScyllaDB", "Neo4j, Neptune, JanusGraph"],
          ["Best for", "Cache, session, counters", "Aggregates, catalogues, profiles", "Huge write-heavy, time-ordered data", "Relationship-heavy queries"],
          ["Worst for", "Anything needing queries by value", "Highly relational, many-to-many data", "Ad hoc queries and aggregations", "Simple key lookups at massive scale"]
        ], caption: "Pick the model whose natural unit of access matches yours." },
        { t: "diagram", dir: "TB", caption: "A quick chooser from the dominant access pattern to the family.", nodes: [
          { id: "q", label: "Dominant access pattern?", kind: "user" },
          { id: "k", label: "Get / put by key", kind: "service" },
          { id: "d", label: "Aggregate + field queries", kind: "service" },
          { id: "w", label: "Heavy sorted writes", kind: "service" },
          { id: "g", label: "Multi-hop relationships", kind: "service" },
          { id: "kv", label: "Key-value (Redis, DynamoDB)", kind: "cache" },
          { id: "doc", label: "Document (MongoDB)", kind: "db" },
          { id: "wc", label: "Wide-column (Cassandra)", kind: "db" },
          { id: "gr", label: "Graph (Neo4j)", kind: "db" }
        ], edges: [
          { from: "q", to: "k" }, { from: "q", to: "d" }, { from: "q", to: "w" }, { from: "q", to: "g" },
          { from: "k", to: "kv" }, { from: "d", to: "doc" }, { from: "w", to: "wc" }, { from: "g", to: "gr" }
        ] }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs shared by all four",
      blocks: [
        { t: "list", items: [
          "**Query flexibility for scale.** Each family supports a narrow set of efficient queries. New queries may require a new table, a new index, or a backfill. Plan for schema evolution up front: version fields, dual writes, lazy migrations.",
          "**Denormalisation is the norm.** Duplicates must be updated together, using transactions where available or idempotent, retryable writes with reconciliation ([[relational-modeling]]).",
          "**Consistency is a dial.** Dynamo-style stores let you choose read and write quorums per request ([[quorums]]); DynamoDB offers eventually or strongly consistent reads; Mongo exposes read and write concerns. Know the default and what you gave up ([[consistency-models]]).",
          "**Secondary indexes are second-class.** Local indexes cover one partition; global indexes are sharded separately and often updated asynchronously, so they can lag ([[sharding-partitioning]]).",
          "**Operational surface.** Compaction (LSM stores), repair (Cassandra anti-entropy), rebalancing and hot-partition mitigation each need expertise. Managed services (DynamoDB, Atlas, Astra) remove some of this but not the modelling burden.",
          "**Polyglot is common.** Redis in front of a durable store, a search engine for text queries ([[search-engines]]), and a relational system of record for money. See [[db-selection-guide]]."
        ] }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**Amazon:** Dynamo (2007) inspired DynamoDB, now the primary store behind many Amazon services; the paper's shopping-cart example fits the key-value model.",
          "**Facebook / Meta:** Cassandra was created at Facebook for inbox search, later superseded internally by HBase for messages; RocksDB came from the same company; TAO is a graph-shaped cache and store in front of sharded MySQL.",
          "**Google:** Bigtable underlies products such as Search indexing, Maps and Gmail-era systems per the Bigtable paper; Spanner serves relational needs.",
          "**Netflix and Apple:** both are widely reported as large Cassandra operators for viewing history and other high-volume data.",
          "**Discord:** messages moved from MongoDB to Cassandra and later to ScyllaDB, keyed by channel and time bucket, as described on their engineering blog.",
          "**Twitter, GitHub, Stack Overflow, Snapchat and many others** use Redis for caches, queues, counters and timelines.",
          "**LinkedIn, Walmart, eBay and fraud teams** at many companies use graph databases for relationship-heavy queries such as recommendations and fraud rings."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"There are four NoSQL families. Key-value for single-key lookups at speed, like sessions and counters in Redis. Document for self-contained aggregates with flexible schema, like a product catalogue in MongoDB. Wide-column for huge write-heavy data partitioned by key and sorted inside the partition, like chat history in Cassandra. Graph for relationship traversals like fraud rings. In all of them I design tables from the list of queries: partition key to spread load and keep reads single-partition, sort key for ordering, bounded partitions, and a secondary index only for rare patterns. The price is flexibility, so I name which queries I cannot answer and where those would come from.\"" },
        { t: "p", text: "In case studies, name the table with its partition and sort key explicitly: \"messages: PK = (conversation_id, day), SK = message_id (time-sortable)\". It shows you understand that the key is the design ([[cs-chat-system]], [[cs-news-feed]], [[cs-twitter]], [[cs-key-value-store]])." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"How would you query messages by sender in Cassandra?\"** A second table keyed by sender, written at the same time (query-driven denormalisation), or a search index.",
          "**\"What is a hot partition and how do you fix it?\"** Too much traffic on one key; add suffix sharding, better key choice, caching, or adaptive capacity.",
          "**\"Why would you use a document store instead of PostgreSQL JSONB?\"** Mostly horizontal scale and operational features; if one node suffices, JSONB keeps you relational.",
          "**\"What is single-table design?\"** DynamoDB practice of storing several entity types in one table, with composite keys, to serve related reads in one query. Trade-off: harder to understand and evolve.",
          "**\"How do you handle a celebrity in a social graph?\"** Treat high-degree nodes specially: fan-out on read for them, cache their lists, split their edge partitions ([[cs-news-feed]])."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Modelling entities first.** In DynamoDB or Cassandra this yields many tables and joins in application code. Start with the query list.",
          "**Unbounded growth in one document or partition.** Chat logs in a single array, one partition per user forever. Bucket by time.",
          "**Low-cardinality or monotonically increasing partition keys.** `status`, `country`, or a timestamp send all load to a few partitions.",
          "**Scans as a design.** If a query needs a table scan, it is not an online query.",
          "**Overusing secondary indexes.** In Cassandra, indexing a low-cardinality column fans a read out across the cluster. In DynamoDB each GSI multiplies write cost.",
          "**Using Redis as the only copy of important data** without understanding persistence modes (RDB snapshots, AOF) and failover loss windows.",
          "**Treating eventual consistency as a bug later.** Decide up front which reads can be stale and which need strong or quorum reads.",
          "**Choosing a graph database for a two-hop lookup,** or for bulk analytics it was not built for."
        ] }
      ]
    }
  ],
  takeaways: [
    "NoSQL is four models: key-value (lookup by key), document (self-contained aggregates), wide-column (partitioned, sorted rows) and graph (relationships as first-class data).",
    "All of them are query-first: list the access patterns, then design keys so each query hits one partition or one document.",
    "Document modelling hinges on embed vs reference: embed bounded child data read together, reference shared or unbounded data.",
    "Wide-column and DynamoDB designs use a partition key for distribution and a sort or clustering key for in-partition ordering and range queries; keep partitions bounded and keys high-cardinality.",
    "Single-table design and query-per-table denormalisation trade write duplication and flexibility for single-lookup reads.",
    "Graph databases earn their keep on multi-hop, variable-depth traversals; shallow relationships are fine in an indexed edge table.",
    "Secondary indexes, transactions and consistency are narrower and costlier than in relational databases; know the defaults and limits of your engine."
  ],
  interviewQuestions: [
    { q: "Design the DynamoDB or Cassandra table for a chat app: show recent messages in a conversation, ordered, with pagination.", level: "SDE-2", hint: "Partition key spreads load, sort key orders; watch partition growth.", answer: ["Query: latest N messages in conversation C, then older pages.", "Partition key (conversation_id, time_bucket such as day or month) to bound partition size; sort key = time-sortable message id.", "Read newest bucket with descending order and limit; page backwards across buckets via a cursor.", "Hot conversations: bucket smaller, or cache the latest page ([[distributed-cache]]).", "Other queries (search, by sender) need separate tables or a search index."] },
    { q: "When would you pick MongoDB over Cassandra, and vice versa?", level: "SDE-2", hint: "Query flexibility versus write scale and availability.", answer: ["MongoDB: rich queries and secondary indexes on aggregates, moderate scale, evolving schema, transactions when needed.", "Cassandra: massive write throughput, multi-datacenter active-active, known partition-key queries, time-ordered data.", "Cassandra cost: query-per-table modelling, tombstones, limited indexes.", "Mongo cost: shard key choice, balancer, less natural for multi-region always-writable use.", "State access pattern and write rate before naming either."] },
    { q: "What is a hot partition, and how would you detect and mitigate it?", level: "SDE-2", hint: "Skew in key popularity, not total traffic.", answer: ["One partition key (a celebrity, a date, a tenant) receives disproportionate traffic and hits per-partition limits.", "Detect with per-partition metrics, throttling errors and latency percentiles by key.", "Mitigate: higher-cardinality key, write sharding with a suffix, caching for hot reads, splitting heavy tenants, adaptive capacity.", "Relate to [[resharding-hotspots]]."] },
    { q: "Embed or reference: a blog post with comments. Justify.", level: "SDE-2", hint: "Boundedness and independence of the child.", answer: ["A few comments, always shown with the post: embed is fine.", "Unbounded or high-volume comments: reference with a comments collection keyed by post id and time, paginated.", "Hybrid: embed the latest 5 comments plus counts, reference the rest (the subset pattern).", "Consider document size limits, update contention on the post document and independent moderation."] }
  ],
  quiz: [
    { q: "You model messages in Cassandra with PRIMARY KEY (chat_id, sent_at). One popular chat receives millions of messages over a year. What is the likely problem?", options: ["Reads by chat_id become impossible", "The partition for that chat grows without bound, becoming huge and slow to read, compact and repair", "Cassandra rejects duplicate chat_id values", "Messages lose ordering"], answer: 1, explain: "All rows with the same partition key live in one partition, which must fit on a node and is read and compacted as a unit. Adding a time bucket to the partition key, (chat_id, day), bounds growth. Reads by chat_id still work, and ordering inside the partition is by sent_at." },
    { q: "An order has up to 20 line items that are always shown with it, and each line has a copy of the product name and price at purchase. In a document store, the best modelling is:", options: ["Reference every line item by id into a separate collection", "Store each field of the order in its own document", "Put the order in a graph", "Embed the line items in the order document"], answer: 3, explain: "Line items are bounded, owned by one order, read together with it and represent a historical snapshot, so embedding gives single-read access and atomic updates. Referencing would add joins for no benefit." },
    { q: "Which workload most clearly justifies a graph database over a relational one?", options: ["Fetching a user by id", "Storing billions of sensor readings", "Finding all accounts connected to a suspicious account within 6 hops through shared devices, cards and addresses", "Counting page views per day"], answer: 2, explain: "Variable-depth, multi-hop traversal is the graph sweet spot; relational self-joins become slow and awkward as hops grow. The other options are key lookups, ingest and aggregation, better served by key-value, wide-column or analytical stores." },
    { q: "A DynamoDB table uses the date (YYYY-MM-DD) as its partition key for an event log. Today's traffic is 10x any previous day, and writes are throttled while the table's overall capacity is barely used. Best fix?", options: ["Use a higher-cardinality key or add a shard suffix to the date so writes spread across many partitions", "Buy more provisioned capacity for the whole table", "Switch the sort key to a random string only", "Enable strongly consistent reads"], answer: 0, explain: "All of today's writes land on one partition, which has its own throughput ceiling regardless of table capacity. Spreading writes with a suffix or a more distributed key fixes the skew. Reads' consistency mode is unrelated." },
    { q: "Why do wide-column stores like Cassandra usually need one table per query pattern?", options: ["They cannot store more than one table", "SQL is not supported so joins must be done by hand", "Tables are free to create and cheap to delete", "Efficient reads require the partition key to be known, and secondary indexes are limited, so each access path gets its own table written in parallel"], answer: 3, explain: "Queries are efficient only with the partition key. Alternative access paths therefore need their own partitioning, and Cassandra's secondary indexes scale poorly for most cases. The cost is write duplication, which is accepted." },
    { q: "Redis stores your only copy of shopping carts with default settings. What risk should you raise?", options: ["Redis cannot store hashes", "Redis queries are too slow", "A crash or failover can lose recent writes depending on persistence and replication settings, so durability is not that of a primary database by default", "Redis prevents multiple clients from connecting"], answer: 2, explain: "Redis keeps data in memory; RDB snapshots and AOF logging shorten but do not eliminate the loss window, and asynchronous replication can drop acknowledged writes on failover. Fine for caches and ephemeral state, risky as the sole record of important data." }
  ],
  flashcards: [
    { front: "Key-value store", back: "Maps a key to a value and supports get/put/delete by key. Fastest and simplest to scale; no queries by value. Examples: Redis, DynamoDB, Memcached." },
    { front: "Document store", back: "Stores nested JSON-like documents addressed by id and indexable by inner fields. Best for self-contained aggregates. Example: MongoDB." },
    { front: "Wide-column store", back: "Partitioned by key with rows sorted by clustering columns inside a partition. Built for huge, write-heavy, time-ordered data. Examples: Cassandra, HBase, Bigtable." },
    { front: "Graph database", back: "Stores nodes, edges and properties and supports traversals. Best for multi-hop relationship queries. Examples: Neo4j, Neptune." },
    { front: "Access-pattern-first modelling", back: "List queries first, then design keys and denormalised tables so each query is a single-partition read." },
    { front: "Partition key vs sort key", back: "The partition key picks the node (via hash); the sort key orders items within the partition and enables range queries." },
    { front: "Embed vs reference", back: "Embed bounded data read with its parent; reference shared, large or unbounded data." },
    { front: "Hot partition", back: "A partition receiving disproportionate traffic from a skewed key, throttled by per-partition limits. Fix with higher-cardinality keys, suffix sharding or caching." },
    { front: "Single-table design (DynamoDB)", back: "Several entity types in one table, using composite keys like CUST#7 / ORDER#..., so related data is fetched in one query." },
    { front: "Why bucket Cassandra partitions by time?", back: "To keep each partition bounded in size and to spread write load across partitions over time." },
    { front: "Index-free adjacency", back: "Graph storage where each node directly references its adjacent edges, so traversal cost depends on neighbours visited, not on total graph size." }
  ],
  resources: [
    { title: "Amazon DynamoDB: core components", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.CoreComponents.html", type: "docs", author: "AWS", why: "Vocabulary for tables, items, partition and sort keys; the foundation for the walkthrough above.", free: true },
    { title: "DynamoDB best practices for designing and architecting", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/best-practices.html", type: "docs", author: "AWS", why: "Official guidance on key design, hot keys and when to use secondary indexes.", free: true },
    { title: "The DynamoDB Book / single-table design primer", url: "https://www.alexdebrie.com/posts/dynamodb-single-table/", type: "article", author: "Alex DeBrie", why: "Clear, opinionated explanation of single-table design and when it is not worth it.", free: true },
    { title: "MongoDB: Data Model Design", url: "https://www.mongodb.com/docs/manual/core/data-model-design/", type: "docs", author: "MongoDB", why: "Embedded vs referenced documents with worked examples and the patterns catalogue.", free: true },
    { title: "Redis data types", url: "https://redis.io/docs/latest/develop/data-types/", type: "docs", author: "Redis", why: "See what a rich key-value store gives you beyond strings: sorted sets, streams, HyperLogLog.", free: true },
    { title: "Bigtable: A Distributed Storage System for Structured Data", url: "https://www.usenix.org/legacy/event/osdi06/tech/chang/chang.pdf", type: "paper", author: "Chang et al.", why: "The origin of the wide-column model and the sorted-map mental picture.", free: true }
  ],
  viz: []
});
