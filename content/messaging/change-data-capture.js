SDH.addTopic({
  id: 'change-data-capture',
  track: 'messaging',
  kind: 'concept',
  title: 'Change Data Capture',
  subtitle: 'Turn a database into an event stream by reading the log it already writes.',
  level: 3,
  minutes: 30,
  importance: 2,
  tags: ['cdc', 'debezium', 'kafka-connect', 'wal', 'binlog', 'replication', 'outbox', 'cache-invalidation'],
  prereqs: ['message-queues', 'replication'],
  related: ['outbox-pattern', 'cqrs', 'event-sourcing', 'kafka-deep-dive', 'search-engines', 'cache-pitfalls', 'event-driven-architecture', 'delivery-semantics'],
  summary: 'Change data capture streams every committed insert, update and delete from a database to other systems. Log-based CDC (Debezium reading the Postgres WAL or MySQL binlog) is the robust form: low overhead, no application changes, ordered, and it captures deletes. It powers cache invalidation, search indexing, replicas, data-lake ingestion and the outbox relay.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the database already knows what changed',
      blocks: [
        { t: 'p', text: "A product database is the source of truth. Around it sit other systems that need to know when it changes: a search index, a Redis cache, an analytics warehouse, a recommendation service. How do they find out?" },
        { t: 'p', text: "**Option one: the application tells everyone.** After saving the row, the code also updates Elasticsearch, deletes the cache key and publishes a message. That is the **dual-write** problem. The database commit succeeds, then the process crashes before the search update, and the index is now silently wrong forever. Or the two writes race and land in different orders on two systems. Every new consumer means touching the application code again." },
        { t: 'p', text: "**Option two: everyone polls.** Each consumer runs `SELECT * FROM products WHERE updated_at > :last` every few seconds. This puts constant load on the database, misses hard deletes (a deleted row has no `updated_at` to query), can miss rows when transactions commit out of timestamp order, and always has a latency floor equal to the polling interval." },
        { t: 'p', text: "**Option three: read the log.** Every serious database already writes every change, in commit order, to a durable log so it can recover from crashes and feed its own replicas: the write-ahead log (WAL) in PostgreSQL, the binlog in MySQL, the oplog or change streams in MongoDB. That log is a perfectly ordered stream of every committed change. **Change data capture** taps it and republishes the changes as events." },
        { t: 'callout', kind: 'analogy', title: 'The security-camera version of bookkeeping', text: "Asking each employee to report every desk change to five departments will fail, because people forget. Installing a camera at the door that records every entry and exit, then letting the departments watch the recording, never misses one. CDC is the camera: it observes the single place where changes must pass." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How log-based CDC works',
      blocks: [
        { t: 'p', text: "A relational database can only commit by first writing to its log. Replicas are kept up to date by reading and replaying that log ([[replication]]). A CDC connector behaves like a special replica: it connects using the database's replication protocol, receives the stream of changes, decodes each into a structured event, and publishes it, typically to Kafka." },
        { t: 'diagram', dir: 'LR', caption: 'Debezium on Kafka Connect: the connector is a pseudo-replica that turns log records into topic events.',
          nodes: [
            { id: 'app', label: 'Application', kind: 'service' },
            { id: 'db', label: 'PostgreSQL', kind: 'db', sub: 'WAL + replication slot' },
            { id: 'dbz', label: 'Debezium connector', kind: 'worker', sub: 'on Kafka Connect' },
            { id: 'k', label: 'Kafka topics', kind: 'stream', sub: 'one per table' },
            { id: 'es', label: 'Elasticsearch', kind: 'search' },
            { id: 'rd', label: 'Redis cache', kind: 'cache' },
            { id: 'dw', label: 'Warehouse / lake', kind: 'storage' }
          ],
          edges: [
            { from: 'app', to: 'db', label: 'SQL writes' },
            { from: 'db', to: 'dbz', label: 'logical decoding' },
            { from: 'dbz', to: 'k', label: 'change events' },
            { from: 'k', to: 'es', label: 'sink' },
            { from: 'k', to: 'rd', label: 'invalidate' },
            { from: 'k', to: 'dw', label: 'sink' }
          ] },
        { t: 'h', text: 'The shape of a change event' },
        { t: 'p', text: "A Debezium row-change event contains the key of the row, the state **before** and **after**, an operation code (`c` create, `u` update, `d` delete, `r` snapshot read), a timestamp, and source metadata including the log position (for Postgres the LSN). Example for `UPDATE products SET price = 1799 WHERE id = 9`:" },
        { t: 'code', lang: 'json', caption: 'Simplified Debezium-style envelope (the exact field set depends on connector and configuration).', code: "{\n  \"key\": { \"id\": 9 },\n  \"value\": {\n    \"before\": { \"id\": 9, \"title\": \"Steel bottle\", \"price\": 1999 },\n    \"after\":  { \"id\": 9, \"title\": \"Steel bottle\", \"price\": 1799 },\n    \"op\": \"u\",\n    \"ts_ms\": 1765618867000,\n    \"source\": { \"db\": \"shop\", \"table\": \"products\", \"lsn\": 40391856 }\n  }\n}" },
        { t: 'p', text: "The Kafka message key is the row's primary key. Kafka preserves order per partition, so all changes to product 9 land in one partition in commit order ([[kafka-deep-dive]]). Different rows may be in different partitions, so there is **no global order** across rows, only per-key order. For most consumers this is exactly what is needed." },
        { t: 'h', text: 'Offsets and not losing changes' },
        { t: 'p', text: "The connector remembers how far it has read in the database log, as an offset stored by Kafka Connect in a Kafka topic. On restart it resumes from the stored position. In PostgreSQL a **replication slot** makes the server retain WAL until the connector has confirmed it. This protects against data loss and creates the most common operational hazard: if the connector is down for a long time, the WAL keeps growing and can fill the disk of the primary." },
        { t: 'callout', kind: 'warn', title: 'Orphaned slots fill disks', text: "An unused Postgres replication slot pins WAL forever. Monitor slot lag, alert on retained WAL size, and drop slots for decommissioned connectors. This is a classic production incident with CDC." },
        { t: 'p', text: "Delivery is **at-least-once**: after a crash the connector may re-emit a change it had published but not yet recorded the offset for. Consumers must be idempotent, which is natural for upserts keyed by primary key, and can compare the LSN or a version column ([[delivery-semantics]], [[idempotency-exactly-once]])." }
      ]
    },
    {
      id: 'snapshot-schema',
      title: 'Initial snapshot, ordering and schema changes',
      blocks: [
        { t: 'h', text: 'The initial snapshot' },
        { t: 'p', text: "The log only contains changes from some point onward, and old log segments are discarded. A new consumer that wants the full table needs both the existing rows and the changes since. Debezium handles this by first taking a **snapshot**: it reads the current rows of the captured tables (emitting `op = r` events) while recording the log position at the start, then switches to streaming from that position so no change is missed or duplicated beyond what idempotent upserts absorb." },
        { t: 'steps', title: 'Snapshot then stream', items: [
          { title: 'Record the log position', text: 'The connector notes the current LSN/binlog position as the handover point.' },
          { title: 'Read existing rows', text: 'It scans captured tables and emits each row as a read event (op=r) to the topic.' },
          { title: 'Switch to streaming', text: 'It begins reading the log from the recorded position, emitting inserts, updates and deletes in commit order.' },
          { title: 'Consumers converge', text: 'Because snapshot rows and log events both carry the primary key, an upsert-based consumer ends with the correct final state even if some rows appear twice.' }
        ] },
        { t: 'p', text: "Large tables make a blocking snapshot painful: hours of scanning, and the stream waits behind it. Newer Debezium versions support **incremental snapshots** that interleave chunked table reads with live streaming, triggered by a signal, so you can re-snapshot one table later without stopping the connector. Mention it as available, and check the docs for your version for the exact mechanism." },
        { t: 'h', text: 'Ordering guarantees in practice' },
        { t: 'list', ordered: false, items: [
          "**Per row:** changes to the same primary key arrive in commit order, provided the topic is keyed by the primary key and a single partition handles the key.",
          "**Per transaction:** a transaction touching three tables becomes events on three topics. Consumers that need atomic visibility must use the transaction metadata Debezium can emit, or tolerate brief inconsistency between tables.",
          "**Across rows:** no global order. A consumer joining orders and customers might see an order before its customer's latest update.",
          "**Re-partitioning pitfall:** if you change the key or partition count of a topic, ordering for in-flight keys is no longer guaranteed during the transition."
        ] },
        { t: 'h', text: 'Schema changes' },
        { t: 'p', text: "Tables evolve: `ALTER TABLE products ADD COLUMN weight_g INT`. The connector must keep decoding the log correctly across the change, and downstream consumers must cope with new shapes." },
        { t: 'list', ordered: false, items: [
          "**Additive changes** (new nullable columns) are the easy case. Use a schema registry with Avro or Protobuf and compatibility rules (backward compatible by default) so consumers of the topic are not broken.",
          "**Renames and type changes** look like a drop plus an add to downstream consumers. Prefer expand-and-contract migrations: add the new column, dual-populate, move consumers, then remove the old one.",
          "**Dropping a column** breaks any consumer that reads it. Coordinate before dropping.",
          "**Leaking the schema.** Raw CDC events mirror table structure. Making them a long-lived public contract couples every consumer to your internal tables. For cross-team contracts, put a translation layer in between, or use the outbox pattern, which publishes deliberate events instead of table rows ([[outbox-pattern]])."
        ] },
        { t: 'viz', id: 'kafka-partitions', caption: 'Keying change events by primary key keeps one row on one partition, which preserves per-row order. Try different keys and watch how events spread.' }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: log-based, trigger-based, query-based',
      blocks: [
        { t: 'p', text: "There are three ways to detect changes, and they differ in fidelity, cost and invasiveness." },
        { t: 'compare', title: 'Three CDC approaches', items: [
          { name: 'Log-based (WAL, binlog)', pros: ['Captures every committed change including deletes, in commit order', 'Negligible load on the database: it reads a file it writes anyway', 'No application or schema changes needed', 'Low latency, typically sub-second to a few seconds'], cons: ['Needs database privileges and configuration (logical replication, binlog row format)', 'Tied to each database engine; managed-DB support varies', 'Replication-slot and log-retention operations to manage', 'Events mirror table schema, not business events'], useWhen: 'Default for production CDC on a supported database.' },
          { name: 'Trigger-based', pros: ['Works on databases without accessible logs', 'Can capture business context inside the trigger', 'Simple concept: triggers write to a changes table'], cons: ['Triggers run inside every write transaction, adding latency and lock contention', 'Hard to maintain across schema changes', 'Changes table can grow without bound', 'Trigger logic can be bypassed by bulk loads in some setups'], useWhen: 'Legacy or restricted databases where the log is unavailable and write volume is modest.' },
          { name: 'Query-based (polling updated_at / version)', pros: ['Simplest; no special permissions', 'Works with any database via normal SQL', 'Easy to reason about and test'], cons: ['Misses hard deletes unless soft-deleted', 'Can miss updates when timestamps are not monotonic with commit order', 'Latency equals poll interval and load scales with table size', 'Cannot see intermediate states between polls'], useWhen: 'Small tables, batch-style sync, low freshness needs.' }
        ] },
        { t: 'table', head: ['Property', 'Log-based', 'Trigger-based', 'Query-based'], rows: [
          ['Sees deletes', 'Yes', 'Yes', 'Only with soft delete'],
          ['Sees every intermediate update', 'Yes', 'Yes', 'No, only latest per poll'],
          ['Load on source', 'Very low', 'Adds to each write', 'Grows with polling'],
          ['App/schema changes', 'None', 'Triggers + table', 'Needs reliable updated_at'],
          ['Ordering', 'Commit order', 'Trigger order, per row', 'By timestamp, can miss ties/late commits'],
          ['Typical latency', 'ms to seconds', 'seconds', 'poll interval']
        ], caption: 'Log-based wins on correctness and cost; the others exist because of constraints, not merits.' },
        { t: 'h', text: 'Native streams and managed options' },
        { t: 'list', ordered: false, items: [
          "**MongoDB change streams** expose changes from the oplog through the driver with resume tokens.",
          "**DynamoDB Streams** and **Kinesis Data Streams for DynamoDB** emit item-level changes; retention of the native stream is limited (on the order of a day), so consumers must keep up.",
          "**Cloud services** such as AWS DMS and managed Debezium offerings provide CDC for migrations and replication; check capabilities and limits per engine.",
          "**Postgres logical decoding** with plugins such as `pgoutput` is what Debezium's Postgres connector uses; MySQL connectors read the binlog and need `binlog_format=ROW`."
        ] }
      ]
    },
    {
      id: 'use-cases',
      title: 'What CDC is used for',
      blocks: [
        { t: 'table', head: ['Use case', 'How CDC helps', 'Watch out for'], rows: [
          ['Cache invalidation / refresh', 'Consumer deletes or updates the Redis key when a row changes, so even writes from batch jobs or other services invalidate the cache ([[cache-pitfalls]])', 'Race: stale value re-cached by a read just before the delete event is applied; use versions or short TTL as a backstop'],
          ['Search indexing', 'Stream rows to Elasticsearch/OpenSearch via Kafka Connect sink or custom consumer ([[search-engines]])', 'Reindexing from scratch needs snapshot; denormalizing joins across tables requires a stream processor'],
          ['Outbox relay', 'Service writes events to an outbox table in the same transaction; CDC publishes them to Kafka ([[outbox-pattern]])', 'Clean up the table; route events by aggregate id; decide how to handle duplicates'],
          ['Read-model / CQRS projections', 'Feed projectors from the write database without touching application code ([[cqrs]])', 'Consumers see table shapes, not intent'],
          ['Replication to analytics', 'Continuously land OLTP changes in a warehouse or lakehouse for near-real-time analytics ([[olap-data-warehouse]])', 'Merging updates and deletes into columnar files; late and duplicate events'],
          ['Zero-downtime migration', 'Stream old database to new while both run, then cut over', 'Verification of equivalence; sequence and type differences between engines'],
          ['Audit and compliance trail', 'Log of every row change with before/after, with timestamps', 'Missing "who": the log has row changes, not the application user, unless you write it into the row or a context table']
        ] },
        { t: 'h', text: 'Worked example: keeping a search index fresh' },
        { t: 'p', text: "The `products` table has 50 million rows and sees roughly 200 updates per second at peak. The search team wants an index that is at most a few seconds behind. With CDC, a Debezium connector publishes to the topic `shop.public.products` keyed by `id`. A sink connector (or a small consumer) reads each event: for `op in (c, u, r)` it upserts `after` into the index with `id` as document id and an external version equal to the LSN or a version column; for `op = d` it deletes the document. Ordering per key means a late delete cannot be overtaken by an older update, and external versioning in Elasticsearch rejects stale writes. Rebuilding the index after a mapping change is a new index plus a re-snapshot, with the alias swapped atomically when caught up." },
        { t: 'h', text: 'Worked example: outbox relay' },
        { t: 'p', text: "Placing an order inserts into `orders` and `outbox` in one transaction. Debezium captures inserts on `outbox` only, and its outbox event router transformation turns each row into a Kafka message: topic chosen from the row's aggregate type, key from the aggregate id, payload from the payload column. The application never talks to Kafka, and there is no dual write. The outbox table can be cleaned periodically, because Debezium reads inserts from the log and does not need the rows to persist." },
        { t: 'sequence', caption: 'Outbox plus CDC: atomic write, asynchronous reliable publish.',
          actors: [ { id: 'svc', label: 'Order service' }, { id: 'db', label: 'Database' }, { id: 'cdc', label: 'CDC connector' }, { id: 'k', label: 'Kafka' }, { id: 'sub', label: 'Subscriber' } ],
          steps: [
            { from: 'svc', to: 'db', text: 'BEGIN; INSERT order; INSERT outbox; COMMIT', note: 'single local transaction' },
            { from: 'db', to: 'db', text: 'commit written to WAL' },
            { from: 'cdc', to: 'db', text: 'reads WAL via replication slot' },
            { from: 'cdc', to: 'k', text: 'publish OrderPlaced (key = order id)' },
            { from: 'cdc', to: 'db', text: 'confirm LSN processed', dashed: true },
            { from: 'k', to: 'sub', text: 'deliver event (at-least-once)' },
            { from: 'sub', to: 'sub', text: 'idempotent handling by event id' }
          ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['You gain', 'You pay'], rows: [
          ['No dual writes; a single source of truth drives all derived stores', 'A new always-on pipeline (connector, Kafka, schema registry) to operate'],
          ['No application code changes to add consumers', 'Consumers couple to table schema unless an outbox/translation layer is used'],
          ['Captures deletes and every intermediate update, in order per row', 'No global ordering; transactions span topics'],
          ['Very low load on the source database', 'Replication slot and log-retention hazards; managed DB permission limits'],
          ['Replayable stream; new consumers can bootstrap via snapshot', 'Snapshots of huge tables are slow; replays depend on retention']
        ] },
        { t: 'h', text: 'When CDC is the wrong tool' },
        { t: 'list', ordered: false, items: [
          "**You need business-level events with intent** (`OrderCancelledByCustomer`). Row diffs do not carry that; use an outbox with deliberate events or an event-sourced model ([[event-sourcing]]).",
          "**One consumer, one small table, hourly freshness.** A scheduled query is simpler. Do not run Kafka to move 10,000 rows a day.",
          "**You cannot get log access** (some managed tiers, SaaS databases). Fall back to triggers or queries and accept their limits.",
          "**Heavy transformation joined across many tables** with strict transactional consistency; CDC gives eventual, per-table streams, and you will need a stream processor ([[stream-processing]]) to assemble them."
        ] },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Connector down:** changes accumulate in the log. Postgres WAL growth can exhaust disk. Alert on lag in both source retained WAL and Kafka Connect task status.",
          "**Log purged before the connector read it** (binlog retention too short): the connector cannot resume and needs a fresh snapshot.",
          "**Failover of the source database:** replication slots and positions may not survive a failover unless the setup replicates them; plan and test this specifically for your engine and managed offering.",
          "**Poison events or serialization errors:** use dead-letter handling and schema compatibility checks ([[dead-letter-backpressure]]).",
          "**Large transactions:** a bulk update of 10 million rows becomes 10 million events in a burst. Consumers need backpressure tolerance, and batch jobs may need to run in throttled chunks.",
          "**Sensitive columns:** CDC copies everything by default. Exclude or mask PII columns in connector configuration."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Debezium** is the open-source reference: connectors for PostgreSQL, MySQL, SQL Server, Oracle, MongoDB and others, typically deployed on Kafka Connect, with an outbox event router transformation and a snapshot mechanism.",
          "**Kafka Connect** is the framework that runs source and sink connectors with distributed workers, offset storage and a REST API for configuration. Debezium connectors are Kafka Connect source connectors, and sink connectors write topics into Elasticsearch, JDBC databases, object storage and more.",
          "**Maxwell and Canal** are MySQL binlog readers used in some large deployments in the same role.",
          "**Native database streams:** MongoDB change streams, DynamoDB Streams, and Cloud-provider equivalents provide the same capability inside their own ecosystems.",
          "**Large companies** have published about log-based replication frameworks feeding search, caches and warehouses from the transaction log (for example LinkedIn's Databus, Netflix's DBLog, and Uber and Airbnb's CDC-based ingestion). The common thread is that the database log is treated as the integration backbone rather than a private implementation detail."
        ] },
        { t: 'callout', kind: 'note', title: 'The log as the backbone', text: "This is the idea Jay Kreps articulated in his widely read essay on the log, and Martin Kleppmann in the 'inside-out database' talk: if every change is in an ordered log, caches, indexes and views are just derived data that consumers keep up to date. CDC is the practical way to get such a log out of a database that was not designed as one." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Mention CDC whenever a design has 'database changes, other systems must follow': search sync in an e-commerce or job-board design, cache invalidation, feeding an analytics store, a notification pipeline, or any place you would otherwise write to two systems. It is also the strongest answer to 'how do you publish an event reliably when you save to the database?'." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Change data capture streams a database's committed changes to other systems by reading its transaction log, the WAL or binlog, usually with Debezium on Kafka Connect. It avoids dual writes and polling, catches deletes, preserves per-row order and adds almost no load on the source. A new consumer first takes a snapshot of existing rows and then follows the log. Delivery is at-least-once, so consumers upsert idempotently by primary key. I would use it for search indexing, cache invalidation, warehouse sync and as the relay for a transactional outbox, and watch replication-slot lag so the primary's disk does not fill." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**Why not poll updated_at?** Misses deletes, can miss late-committed rows, adds load, has latency.",
          "**Ordering?** Per primary key via keyed partitions; no global order; transactions span topics.",
          "**How does a new consumer get history?** Snapshot, then stream from the recorded position; or re-snapshot via signals.",
          "**What if the connector is down for two days?** Replication slot retains WAL; resume catches up, but disk can fill. Monitor and cap retained WAL.",
          "**Schema change?** Additive with a registry and compatibility mode; expand/contract for renames.",
          "**Exactly-once?** No: at-least-once plus idempotent consumers.",
          "**CDC vs outbox?** CDC is the transport; outbox is the table design that makes the events intentional. They are used together."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Publishing raw CDC topics as a company-wide API.** Any column rename becomes a breaking change for many teams.",
          "**Forgetting deletes.** Consumers that only handle inserts and updates leave ghosts in search and cache. Handle `op = d` and tombstones.",
          "**Non-idempotent consumers.** Appending to a table or incrementing counters on each event double-counts after a retry.",
          "**Ignoring replication-slot lag.** The classic outage cause.",
          "**Assuming cross-table consistency.** Order and order_items arrive on different topics at different times.",
          "**Cache invalidation races.** A reader refills the cache with a stale row after the invalidation fires. Include versions, or accept TTL as a backstop.",
          "**Big-bang backfills.** A single UPDATE across a huge table floods the pipeline. Throttle batch writes.",
          "**No plan for re-snapshotting.** Know how to rebuild a consumer from scratch before you need to."
        ] }
      ]
    }
  ],
  takeaways: [
    'CDC turns committed database changes into an ordered event stream by reading the transaction log (WAL, binlog), avoiding dual writes and polling.',
    'Log-based CDC beats triggers and polling: it sees deletes and every update, adds almost no load, needs no app changes, and preserves commit order per row.',
    'Debezium on Kafka Connect is the standard open-source stack; events carry key, before, after, operation and log position.',
    'A new consumer starts from a snapshot of current rows, then follows the log from the recorded position; consumers must upsert idempotently because delivery is at-least-once.',
    'Ordering is per primary key (keyed partitions); there is no global order and a multi-table transaction spans several topics.',
    'Operational hazards: replication slots pin WAL and can fill the primary disk, log retention may expire before the connector resumes, and failover needs testing.',
    'Raw CDC events mirror table schema. For stable cross-team contracts use an outbox so events are deliberate, and manage schema changes with a registry and expand/contract migrations.',
    'Typical uses: search indexing, cache invalidation, outbox relay, warehouse ingestion, read models, migrations.'
  ],
  interviewQuestions: [
    { q: 'Users update their profile in Postgres and the search results show stale data for minutes. Redesign the sync.', level: 'SDE-2', hint: 'Avoid dual write and polling.',
      answer: ['Log-based CDC (Debezium on Kafka Connect) reads the WAL and publishes row changes to a Kafka topic keyed by user id.', 'Consumer upserts into Elasticsearch with external version (LSN or row version); handles deletes via op=d.', 'Per-key ordering and idempotent upserts give correctness under at-least-once delivery.', 'Rebuild: new index, re-snapshot, swap alias. Monitor connector and index lag.'] },
    { q: 'Compare log-based, trigger-based and query-based CDC. When would you choose each?', level: 'SDE-2', hint: 'Deletes, load, ordering.',
      answer: ['Log-based: commit order, deletes, low load, no app change; needs log access. Default.', 'Trigger-based: when the log is unavailable; adds write latency and maintenance burden.', 'Query-based: simple polling of updated_at; misses hard deletes and late commits; fine for small, non-urgent syncs.', 'Mention that soft deletes and monotonic version columns mitigate polling issues but not all.'] },
    { q: 'How do you publish an event reliably when you also update a database row, without 2PC?', level: 'SDE-2', hint: 'Single atomic write, asynchronous relay.',
      answer: ['Write the business row and an outbox row in one local transaction.', 'CDC (Debezium outbox router) reads the outbox insert from the log and publishes to Kafka.', 'Delivery is at-least-once; consumers dedupe by event id or are idempotent.', 'Alternative: polling publisher; trade-offs: latency, load, ordering.'] },
    { q: 'What can go wrong operationally with Debezium on Postgres, and how do you mitigate it?', level: 'SDE-3', hint: 'Think about the replication slot.',
      answer: ['Connector outage lets the slot retain WAL until disk fills; alert on retained WAL and slot lag, set limits, drop unused slots.', 'Failover may lose slot state unless handled; test and document procedure; possible re-snapshot.', 'Large transactions create event bursts; throttle backfills and size consumers.', 'Schema changes and PII columns: registry compatibility and column exclusion/masking.'] }
  ],
  quiz: [
    { q: 'A nightly job runs `DELETE FROM sessions WHERE expires_at < now()`. A team syncs sessions to a cache using a poller on `updated_at`. What is the consequence?', options: ['Deleted rows never appear in the poll results, so the cache keeps expired sessions', 'Deletions are propagated correctly because the rows change', 'The poller crashes on missing rows', 'Only the last deleted row is missed'], answer: 0, explain: 'A query-based poller sees only rows that still exist. Hard deletes leave nothing with a new updated_at, so the cache never learns of them. Log-based CDC emits an explicit delete event.' },
    { q: 'Debezium for Postgres has been stopped for a week during an incident, and the primary database starts running out of disk. Why?', options: ['Debezium wrote its offsets into the primary database', 'The replication slot forces Postgres to retain WAL the connector has not yet acknowledged', 'Kafka mirrored its topics into Postgres', 'Debezium holds locks on every table while stopped'], answer: 1, explain: 'A logical replication slot guarantees the consumer will not lose changes, so WAL accumulates until the slot advances. Monitoring slot lag or dropping unused slots prevents the outage. Connectors do not hold table locks while idle.' },
    { q: 'A consumer of Debezium events applies each event as `UPDATE stats SET total = total + :amount`. After a connector restart the totals are too high. What is the root cause and fix?', options: ['Kafka delivered events exactly once but the database miscounted', 'The connector should be configured to use triggers instead', 'Use a bigger consumer group', 'Delivery is at-least-once, so replays happened; make the consumer idempotent by storing processed position or event id with the update'], answer: 3, explain: 'After a restart the connector may re-emit events it already published. Increment-style handlers are not idempotent. Recording the LSN or event id atomically with the update makes replays harmless.' },
    { q: 'An orders table and an order_items table are changed in one transaction. A consumer joining the two topics sometimes sees new items without the matching order. Why is this expected?', options: ['CDC reorders events randomly', 'Each table has its own topic and partitions; ordering is per key, not across topics or tables, so the events may arrive at different times', 'The database commits tables sequentially, not atomically', 'Kafka drops messages under load'], answer: 1, explain: 'Debezium emits one topic per table; Kafka orders only within a partition. A transaction spanning tables becomes events in several partitions with no cross-topic order. Consumers must tolerate it or use transaction metadata.' },
    { q: 'A team wants other services to react to `OrderCancelledByCustomer` versus `OrderCancelledBySystemTimeout`. Raw CDC on the orders table shows only `status` changing to CANCELLED. What is the best fix?', options: ['Add more columns and have consumers guess from before/after diffs', 'Switch to polling for better detail', 'Write deliberate business events to an outbox table in the same transaction and capture those with CDC', 'Parse the WAL by hand in each consumer'], answer: 2, explain: 'Row diffs lack intent. An outbox lets the service write explicit events atomically with the state change, and CDC relays them. Guessing from diffs is brittle and polling gives less information, not more.' },
    { q: 'You must add a new search consumer for a 200 million row table whose binlog only keeps three days. How does the consumer get all existing data?', options: ['Replay the binlog from the beginning of time', 'The connector takes a snapshot of current rows, then streams changes from the log position recorded at snapshot start', 'Ask the application to resend every record via API', 'Run a trigger on every table'], answer: 1, explain: 'The log is truncated, so history cannot come from it. A snapshot supplies current state and the recorded position lets streaming continue without gaps; upserts absorb any overlap.' }
  ],
  flashcards: [
    { front: 'Change data capture', back: 'Streaming a database\'s committed row changes (inserts, updates, deletes) to other systems, ideally by reading its transaction log.' },
    { front: 'Why log-based over polling?', back: 'Sees deletes and every update in commit order, adds negligible load, needs no app changes, lower latency.' },
    { front: 'Debezium', back: 'Open-source CDC platform with connectors (Postgres, MySQL, SQL Server, Oracle, MongoDB...) usually running on Kafka Connect and writing change events to Kafka.' },
    { front: 'Replication slot hazard', back: 'In Postgres an unconsumed slot retains WAL indefinitely; a stopped connector can fill the primary disk. Monitor slot lag.' },
    { front: 'Initial snapshot', back: 'Reading current rows (op=r) while recording the log position, then streaming from that position, so a new consumer gets full state plus changes.' },
    { front: 'CDC ordering guarantee', back: 'Per-key commit order when keyed by primary key; no global order, and multi-table transactions spread over topics.' },
    { front: 'CDC delivery semantics', back: 'At-least-once. Consumers need idempotent upserts or position tracking.' },
    { front: 'Outbox + CDC', back: 'Write business row and outbox row in one transaction; CDC publishes the outbox rows to Kafka. No dual write, deliberate events.' },
    { front: 'Why not publish raw CDC as a public API?', back: 'It mirrors internal table schema, so any column change breaks consumers. Use an outbox or translation layer for stable contracts.' },
    { front: 'Debezium event op codes', back: 'c = create, u = update, d = delete, r = snapshot read. Envelope has before, after, source metadata and timestamp.' }
  ],
  resources: [
    { title: 'Debezium architecture', url: 'https://debezium.io/documentation/reference/stable/architecture.html', type: 'docs', author: 'Debezium', why: 'How connectors, Kafka Connect and the embedded engine fit together.', free: true },
    { title: 'Debezium PostgreSQL connector', url: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html', type: 'docs', author: 'Debezium', why: 'Snapshots, replication slots, event format and operational caveats in detail.', free: true },
    { title: 'Outbox Event Router', url: 'https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html', type: 'docs', author: 'Debezium', why: 'Reference for the transformation that turns an outbox table into clean Kafka events.', free: true },
    { title: 'Pattern: Transaction log tailing', url: 'https://microservices.io/patterns/data/transaction-log-tailing.html', type: 'article', author: 'Chris Richardson', why: 'A concise description of the pattern and its trade-offs in microservices.', free: true },
    { title: 'Turning the database inside-out with Apache Samza', url: 'https://www.confluent.io/blog/turning-the-database-inside-out-with-apache-samza/', type: 'article', author: 'Martin Kleppmann', why: 'The conceptual case for treating the change log as the backbone and everything else as derived views.', free: true }
  ],
  viz: ['kafka-partitions']
});
