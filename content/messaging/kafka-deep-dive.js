SDH.addTopic({
  id: 'kafka-deep-dive',
  track: 'messaging',
  kind: 'concept',
  title: 'Kafka Deep Dive',
  subtitle: 'A replicated, partitioned, append-only commit log that many consumers can read at their own pace and replay.',
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ['kafka', 'log', 'partitions', 'consumer-groups', 'replication', 'isr', 'exactly-once', 'streaming'],
  prereqs: ['message-queues', 'pub-sub'],
  related: ['delivery-semantics', 'dead-letter-backpressure', 'event-driven-architecture', 'outbox-pattern', 'change-data-capture', 'stream-processing', 'replication', 'consensus-raft-paxos', 'consistent-hashing', 'cs-message-queue'],
  summary: 'Kafka stores messages in topics split into partitions, each a replicated append-only log addressed by offset. Producers append, consumers in groups read by tracking offsets, and data is retained by time or size rather than deleted on ack. Sequential disk IO, the page cache, batching and zero-copy make it very fast. Its guarantees are per partition: ordering, replication safety through acks and min.insync.replicas, and exactly-once only inside Kafka.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a ledger everyone reads at their own pace',
      blocks: [
        { t: 'p', text: "A traditional queue ([[message-queues]]) is a to-do list: once an item is done, it is crossed out and gone. That is perfect for task distribution and bad for three things a growing company starts to need. First, **many teams want the same data**: orders are needed by billing, search, analytics and fraud, and a queue gives each message to only one reader. Second, **replay**: a bug is found in the analytics job, and you want to reprocess the last three days, but the messages were deleted when they were acked. Third, **scale**: a single queue is a single bottleneck." },
        { t: 'p', text: "Kafka takes a different view. It is a **commit log**: an ordered, append-only sequence of records stored on disk, like the ledger at a shop. Writers only add to the end. Readers keep a **bookmark** (an **offset**, the position in the log) and move it forward as they go. Reading does not delete anything, so ten readers can read the same ledger at ten different speeds, and any reader can put the bookmark back and reread. Records are removed only by **retention** (for example, delete after 7 days)." },
        { t: 'p', text: "To scale, the ledger is split into several ledgers called **partitions**, each independently ordered and each living on a different machine. Messages with the same key go to the same partition, so everything about one customer or one order stays in order, while different customers are processed in parallel. Every partition is replicated to other machines so that a dead machine loses nothing." },
        { t: 'callout', kind: 'analogy', title: 'Security camera tape', text: "A queue is a mailbox: letters are taken out and gone. Kafka is a security camera recording on a loop: the tape keeps running and holds the last N days. Anyone can start watching from any moment, at their own speed, without affecting anyone else. The tape only gets overwritten when it ages out." },
        { t: 'h', text: 'What it is used for' },
        { t: 'p', text: "Kafka came out of LinkedIn, which needed a way to move activity and metrics data between many systems without building point-to-point pipelines. Today it is the backbone for event-driven systems ([[event-driven-architecture]]), data pipelines, change data capture ([[change-data-capture]]), stream processing ([[stream-processing]]), log aggregation and metrics. It is rarely the right tool for a simple task queue with per-message retries and delays, where SQS or RabbitMQ are easier." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: brokers, topics, partitions and offsets',
      blocks: [
        { t: 'p', text: "A **broker** is a Kafka server. A **cluster** is several brokers. A **topic** is a named stream, such as `orders`. A topic is divided into **partitions**; each partition is a single ordered log, stored as files on one broker (the **leader**) and copied to other brokers (**followers**). Each record in a partition gets a sequential number, its **offset**: 0, 1, 2, and so on. The pair (topic, partition, offset) uniquely identifies a record. Ordering exists **only inside a partition**; across partitions there is no global order." },
        { t: 'viz', id: 'kafka-partitions', caption: 'Publish keyed messages and watch the key choose the partition, then add consumers to a group and see partitions reassigned.' },
        { t: 'h', text: 'A tiny worked example' },
        { t: 'p', text: "Topic `orders` has 3 partitions (P0, P1, P2). The producer uses the customer id as the **key**. The default partitioner hashes the key (murmur2) and takes it modulo the partition count, so the same customer always lands on the same partition. Six events arrive:" },
        { t: 'table', head: ['Event', 'Key', 'Partition (hash mod 3)', 'Offset assigned'], rows: [
          ['OrderPlaced #1', 'cust-7', 'P1', 'P1:0'],
          ['OrderPlaced #2', 'cust-3', 'P0', 'P0:0'],
          ['OrderPaid #1', 'cust-7', 'P1', 'P1:1'],
          ['OrderPlaced #3', 'cust-9', 'P2', 'P2:0'],
          ['OrderShipped #1', 'cust-7', 'P1', 'P1:2'],
          ['OrderPlaced #4', 'cust-3', 'P0', 'P0:1']
        ], caption: 'The partition numbers are illustrative; the point is that all of cust-7 land on P1 in order (placed, paid, shipped), while cust-3 and cust-9 are independent.' },
        { t: 'p', text: "A consumer reading P1 will always see cust-7's events in the order they were produced, never shipped-before-paid. A consumer that reads all three partitions sees no guaranteed relative order between cust-3 and cust-7, and that is fine because they are unrelated." },
        { t: 'h', text: 'On disk: segments and indexes' },
        { t: 'p', text: "A partition is not one giant file. It is a directory of **segment** files. The active segment receives appends; when it reaches `log.segment.bytes` (default 1 GiB) or a time limit, Kafka rolls to a new one. Each segment is named after the first offset it holds, e.g. `00000000000000368769.log`, and has a sparse **offset index** and a **time index** next to it. To find offset 370,000, Kafka picks the segment whose base offset is the largest one not above 370,000, binary-searches the sparse index to the nearest position, then scans forward a short way. Retention deletes whole old segments, which is a cheap file delete rather than a per-record operation." },
        { t: 'h', text: 'Retention and log compaction' },
        { t: 'p', text: "Topics have a `cleanup.policy`. With `delete` (the default), segments older than `retention.ms` (default 7 days) or beyond `retention.bytes` are removed. With `compact`, Kafka keeps **at least the latest record for each key** and cleans older ones in the background. A record with a key and a **null value** is a **tombstone** that tells compaction to eventually drop that key. Compaction suits topics that represent state, such as 'current profile for user X' or the changelog behind a table; consumers that read from the start rebuild current state without reading every historical update. Offsets never change; compaction just leaves gaps." },
        { t: 'diagram', dir: 'LR', caption: 'Partitions of one topic are spread across brokers. Each partition has one leader and followers on other brokers (replication factor 3).', nodes: [
          { id: 'prod', label: 'Producers', kind: 'service' },
          { id: 'b1', label: 'Broker 1', kind: 'stream', sub: 'P0 leader, P1 follower, P2 follower' },
          { id: 'b2', label: 'Broker 2', kind: 'stream', sub: 'P1 leader, P0 follower, P2 follower' },
          { id: 'b3', label: 'Broker 3', kind: 'stream', sub: 'P2 leader, P0 follower, P1 follower' },
          { id: 'cg', label: 'Consumer group: billing', kind: 'worker' },
          { id: 'cg2', label: 'Consumer group: search', kind: 'worker' }
        ], edges: [
          { from: 'prod', to: 'b1', label: 'write P0' },
          { from: 'prod', to: 'b2', label: 'write P1' },
          { from: 'prod', to: 'b3', label: 'write P2' },
          { from: 'b1', to: 'b2', label: 'replicate', dashed: true },
          { from: 'b2', to: 'b3', label: 'replicate', dashed: true },
          { from: 'b3', to: 'b1', label: 'replicate', dashed: true },
          { from: 'b1', to: 'cg', label: 'fetch' },
          { from: 'b2', to: 'cg2', label: 'fetch' }
        ] },
        { t: 'h', text: 'Consumer groups and offsets' },
        { t: 'p', text: "A **consumer group** is a set of consumers that share a `group.id` and jointly read a topic. Kafka assigns each partition to **at most one consumer in the group**, so a group of 3 consumers on 3 partitions has one partition each. A 4th consumer would sit idle: **parallelism within a group is capped by partition count**. A different group, with a different `group.id`, reads the whole topic independently; that is how Kafka does pub-sub ([[pub-sub]]) and queue semantics at once." },
        { t: 'p', text: "Each group tracks its progress by **committing offsets**: 'for orders-P1, I have processed up to offset 41, next read 42'. Committed offsets are stored in an internal compacted topic called `__consumer_offsets`. If a consumer crashes and another takes over the partition, it resumes at the last committed offset. **When you commit relative to processing decides your delivery semantics**: commit before processing is at-most-once, commit after is at-least-once ([[delivery-semantics]])." },
        { t: 'h', text: 'Rebalancing' },
        { t: 'p', text: "When consumers join, leave or crash, the group **rebalances**: partitions are redistributed, coordinated by a broker called the **group coordinator**. Consumers prove they are alive by heartbeating (`session.timeout.ms`) and by calling `poll()` regularly (`max.poll.interval.ms`); a consumer that processes a batch too slowly is considered dead, kicked out, and its partitions move, which causes duplicates when it comes back and tries to commit. In the old **eager** protocol every consumer gave up all its partitions during a rebalance (a 'stop the world' pause). The **cooperative** (incremental) protocol moves only the partitions that need to move. **Static membership** (`group.instance.id`) lets a consumer restart quickly without triggering a rebalance at all." },
        { t: 'sequence', caption: 'Consumer C2 joins a group that has one consumer. The partitions are redistributed; offsets committed before the rebalance are where the new owner resumes.', actors: [{ id: 'c1', label: 'Consumer C1' }, { id: 'c2', label: 'Consumer C2' }, { id: 'gc', label: 'Group coordinator' }, { id: 'b', label: 'Partition leaders' }], steps: [
          { from: 'c1', to: 'b', text: 'poll: P0, P1 (offsets 40..49)' },
          { from: 'c2', to: 'gc', text: 'JoinGroup (group billing)', note: 'triggers a rebalance' },
          { from: 'gc', to: 'c1', text: 'rebalance: revoke P1', dashed: true },
          { from: 'c1', to: 'gc', text: 'commit P1 offset 50, rejoin' },
          { from: 'gc', to: 'c2', text: 'assign P1', dashed: true },
          { from: 'c2', to: 'b', text: 'fetch P1 from committed offset 50' },
          { from: 'c1', to: 'b', text: 'continue P0 (cooperative: never paused)' }
        ] }
      ]
    },
    {
      id: 'durability',
      title: 'Replication, ISR, acks and what survives a crash',
      blocks: [
        { t: 'p', text: "Each partition has a **replication factor** (commonly 3): one **leader** that handles all reads and writes for that partition by default, and followers that continuously fetch from the leader and copy its log. The **in-sync replicas (ISR)** are the leader plus the followers that are caught up within `replica.lag.time.max.ms`. A follower that falls behind is dropped from the ISR and rejoins when it catches up. The **high watermark** is the highest offset that every ISR member has copied; consumers can only read up to it, so they never see a record that could still be lost in a leader failover." },
        { t: 'h', text: 'Producer acks' },
        { t: 'table', head: ['acks', 'Producer waits for', 'Loses data when', 'Use for'], rows: [
          ['0', 'Nothing. Fire and forget.', 'Leader down, network blip, or any error: producer never knows.', 'Metrics and logs where loss is fine'],
          ['1', 'Leader has written to its local log.', 'Leader crashes after ack and before followers copy; a follower without the record becomes leader.', 'Lower latency when occasional loss is acceptable'],
          ['all (-1)', 'All current ISR members have the record.', 'Only if the whole ISR is lost. With min.insync.replicas, protects against ISR shrinking to just the leader.', 'Anything you cannot lose: orders, payments, events of record']
        ], caption: 'Since Kafka 3.0 the producer defaults to acks=all and enable.idempotence=true; older clients defaulted to acks=1.' },
        { t: 'p', text: "`acks=all` alone has a loophole: if followers fall out of the ISR, 'all' can shrink to 'only the leader', and you are back to acks=1 safety. The broker/topic setting `min.insync.replicas` closes it. With replication factor 3 and `min.insync.replicas=2`, a write is accepted only if at least 2 replicas (leader plus one follower) have it. If fewer are in sync, the producer gets a `NotEnoughReplicas` error rather than a silent downgrade of safety. This setup (RF=3, min.insync=2, acks=all) tolerates one broker failure with no data loss **and** no unavailability for writes; losing two brokers makes the partition reject writes, which is the CP choice ([[cap-theorem]])." },
        { t: 'callout', kind: 'warn', title: 'Unclean leader election', text: "If every ISR replica is gone, Kafka can either stay unavailable for that partition or elect an out-of-sync replica as leader (`unclean.leader.election.enable`). The latter restores availability but permanently loses the records the new leader never copied. It is off by default for good reason; turn it on only for data you can afford to lose." },
        { t: 'h', text: 'Failure walk-through' },
        { t: 'p', text: "Partition P1 has leader B2, followers B1 and B3, RF=3, min.insync=2, producer acks=all. The producer writes offset 100. B2 and B3 copy it; B1 lags. ISR is {B2, B3}; the write is acked. Then B2 dies. The controller elects B3 (in the ISR, has offset 100) as the new leader. The producer retries to B3. No acked record is lost. If instead the producer had used acks=1 and B2 died before B3 copied offset 100, B3 would take over without it and the producer, which already saw an ack, believes offset 100 exists. That is the loss window acks=all closes." },
        { t: 'h', text: 'Controller and KRaft' },
        { t: 'p', text: "One broker acts as the **controller**: it tracks which brokers are alive, elects partition leaders, and stores cluster metadata. Historically the metadata and controller election lived in Apache ZooKeeper, a separate cluster to operate. **KRaft** (Kafka Raft) replaces it with a Raft-based quorum of controller nodes that store metadata in an internal log inside Kafka itself ([[consensus-raft-paxos]]). KRaft became production-ready in the 3.x series and, as far as I know, ZooKeeper support was removed in Kafka 4.0; check the release notes for your version before relying on this. Operationally it means one system instead of two and faster controller failover with large partition counts." }
      ]
    },
    {
      id: 'producers',
      title: 'Producers: batching, idempotence and transactions',
      blocks: [
        { t: 'p', text: "A producer does not send records one by one. It groups records per partition into **batches** (`batch.size`, waiting up to `linger.ms` to fill them), optionally **compresses** each batch (gzip, snappy, lz4, zstd) and sends it in one request. A little added latency (a few milliseconds of linger) buys a large throughput gain, because the per-request overhead is shared by hundreds of records." },
        { t: 'h', text: 'Idempotent producer' },
        { t: 'p', text: "Without protection, a producer retry can create duplicates: the broker writes the record, the ack is lost, the producer retries, and the record exists twice. With **idempotence** on (`enable.idempotence=true`), the broker assigns the producer a **producer id (PID)** and the producer numbers each record per partition with a **sequence number**. The broker remembers the latest sequences per PID and partition, drops duplicates, and rejects out-of-order sends. Retries then cannot duplicate or reorder within a partition (up to 5 in-flight requests are safe with idempotence). The guarantee is scoped to **one producer session and one partition**: if the producer process restarts it gets a new PID, so duplicates across restarts are not prevented by idempotence alone." },
        { t: 'h', text: 'Transactions and exactly-once inside Kafka' },
        { t: 'p', text: "Kafka **transactions** let a producer write to several partitions and topics, and commit consumer offsets, **atomically**: either all of it becomes visible or none of it. The producer sets a stable `transactional.id`, calls `beginTransaction()`, sends records, calls `sendOffsetsToTransaction()` with the offsets it consumed, then `commitTransaction()`. A transaction coordinator uses the id to fence zombie instances (an old copy of the app that was presumed dead). Consumers using `isolation.level=read_committed` see only committed records and skip aborted ones." },
        { t: 'p', text: "This yields the classic **consume-transform-produce** loop with exactly-once effect: read from topic A, write results to topic B, and advance A's offset in one atomic step. Kafka Streams enables it with `processing.guarantee=exactly_once_v2`." },
        { t: 'callout', kind: 'warn', title: 'The scope of Kafka exactly-once', text: "It covers Kafka-to-Kafka pipelines. The moment your consumer writes to a database, calls an HTTP API or sends an email, that side effect is outside the transaction and can be repeated after a retry. For those you still need an idempotent consumer or a transactional sink. See [[delivery-semantics]] and [[idempotency-exactly-once]]." },
        { t: 'code', lang: 'java', caption: 'A producer configured for safety. Keys keep per-order events in one partition.', code: "Properties p = new Properties();\np.put(\"bootstrap.servers\", \"broker1:9092,broker2:9092\");\np.put(\"key.serializer\", \"org.apache.kafka.common.serialization.StringSerializer\");\np.put(\"value.serializer\", \"org.apache.kafka.common.serialization.StringSerializer\");\np.put(\"acks\", \"all\");                    // wait for the full ISR\np.put(\"enable.idempotence\", \"true\");     // no duplicates from retries\np.put(\"linger.ms\", \"5\");                 // batch for up to 5 ms\np.put(\"compression.type\", \"lz4\");\ntry (KafkaProducer<String, String> producer = new KafkaProducer<>(p)) {\n    producer.send(new ProducerRecord<>(\"orders\", \"cust-7\", \"{\\\"event\\\":\\\"OrderPaid\\\"}\"),\n        (meta, err) -> { if (err != null) { /* retry or alert */ } });\n}" },
        { t: 'code', lang: 'java', caption: 'A consumer that commits after processing: at-least-once by design, so the handler must be idempotent.', code: "props.put(\"group.id\", \"billing\");\nprops.put(\"enable.auto.commit\", \"false\");\nprops.put(\"auto.offset.reset\", \"earliest\");\ntry (KafkaConsumer<String, String> c = new KafkaConsumer<>(props)) {\n    c.subscribe(List.of(\"orders\"));\n    while (true) {\n        ConsumerRecords<String, String> batch = c.poll(Duration.ofMillis(500));\n        for (ConsumerRecord<String, String> r : batch) {\n            handleIdempotently(r.key(), r.value(), r.partition(), r.offset());\n        }\n        c.commitSync();   // advance the bookmark after the work is durable\n    }\n}" }
      ]
    },
    {
      id: 'fast',
      title: 'Why Kafka is fast, and how to size partitions',
      blocks: [
        { t: 'p', text: "People are surprised that a system that writes everything to disk can move hundreds of thousands to millions of records per second per cluster. The reasons are design choices, not magic." },
        { t: 'list', ordered: false, items: [
          "**Sequential IO.** Appending to the end of a file and reading forward are the access patterns disks (including spinning ones) and SSDs handle best. There are no random seeks inside a partition, in contrast to a B-tree update ([[b-tree-vs-lsm]]).",
          "**The OS page cache.** Kafka does not keep its own cache of messages. It writes to files and lets the operating system keep recent data in memory. Readers close to the tail are served from memory, and the cache survives a Kafka process restart.",
          "**Zero-copy.** To serve a fetch, a broker can call `sendfile`, which moves bytes from the page cache straight to the network socket without copying through user space. This applies when the data is sent unchanged (no TLS in the broker path; with TLS, the copy cost returns).",
          "**Batching and compression end to end.** Producers batch and compress; the broker stores the batch as is; consumers receive the batch and decompress. One batch means one disk write, one network packet burst, one replication fetch.",
          "**Simple, partition-local design.** No per-message indexes, no per-message acks, no broker-side tracking of who has read what. A consumer's position is just a number."
        ] },
        { t: 'h', text: 'Choosing the number of partitions' },
        { t: 'p', text: "Partitions are the unit of parallelism, so the count is the most consequential topic setting. The rule of thumb: measure what one partition can do on one producer and one consumer for your message size, then take the larger of `target throughput / producer throughput per partition` and `target throughput / consumer throughput per partition`." },
        { t: 'calc', title: 'Sizing the orders topic', lines: [
          { label: 'Target ingest', expr: '60,000 msg/s x 1 KB', result: '60 MB/s' },
          { label: 'Measured per-partition producer throughput', expr: 'assumption', result: '10 MB/s' },
          { label: 'Partitions needed for writes', expr: '60 / 10', result: '6' },
          { label: 'Consumer: processing is 500 msg/s per thread (DB writes)', expr: '60000 / 500', result: '120 consumers needed' },
          { label: 'Partitions needed for consumer parallelism', expr: 'at least 120', result: '120' },
          { label: 'Headroom for growth (2x)', expr: '120 x 2', result: '240 partitions' }
        ], note: 'The consumer side, not the broker, is often the binding constraint: slow per-message work forces many partitions. Alternatives are batching the DB writes or fanning out inside a consumer with a thread pool, at the cost of per-partition ordering. Numbers here are assumptions, not benchmarks; measure your own.' },
        { t: 'list', ordered: false, items: [
          "**You can add partitions, not remove them.** Adding partitions changes `hash(key) mod N`, so keyed ordering breaks across the change: a key may jump to a new partition while old records for that key remain in the old one. Plan the count up front and over-provision modestly.",
          "**More partitions have costs.** More open files, more replication traffic, longer leader election and recovery after a broker failure, more memory on clients, and more end-to-end latency in some setups. Tens of thousands of partitions per cluster is a routine operating range; hundreds of thousands starts to need care and the specific Kafka version matters.",
          "**Hot keys.** If one customer produces 40 percent of events, one partition gets 40 percent of the traffic no matter how many partitions exist. Fix with a compound key (customer plus a small salt), accepting the loss of strict per-customer order, or a custom partitioner.",
          "**Keyless records** are spread across partitions in batches (the sticky partitioner) for efficiency but have no ordering."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: ordering, limits and what Kafka does not give you',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Per-partition order is guaranteed**: records with the same key go to the same partition and are read in the order written, provided the producer is idempotent (or `max.in.flight.requests.per.connection=1`) so that retries do not reorder.",
          "**No global order across partitions.** If you truly need a total order, use one partition and accept its throughput ceiling, or rethink: most 'global order' needs are really per-entity order.",
          "**Order and consumer parallelism.** Within a group, a partition is read by one consumer at a time, so order holds as long as that consumer processes sequentially. If it hands records to a thread pool, order is gone.",
          "**Order and retries.** A failed record that is re-queued to a retry topic is processed after later records of the same key, breaking order for that key. Strict ordering and non-blocking retry cannot both be had; see [[dead-letter-backpressure]]."
        ] },
        { t: 'h', text: 'Limits and operational realities' },
        { t: 'table', head: ['Topic', 'What to know'], rows: [
          ['Message size', 'Default broker limit is about 1 MB per record (`message.max.bytes`). Large blobs belong in object storage with a reference in the message.'],
          ['Slow message blocks a partition', 'A consumer that cannot process offset 41 does not skip it by itself. The partition is stuck until you handle the failure (skip, retry topic, DLQ).'],
          ['Consumer count cap', 'Active consumers in a group are at most the number of partitions.'],
          ['No per-message ack, delay or priority', 'Those are queue features. Build delay with timer topics or use a queue.'],
          ['Not a database', 'You can read by offset or timestamp, not query by field. Pair it with a store, or use ksqlDB or Kafka Streams state stores.'],
          ['Operational weight', 'Capacity planning, disk, partition reassignment, upgrades, quotas, ACLs. Managed offerings (Confluent Cloud, Amazon MSK, Aiven and others) reduce it, not eliminate it.'],
          ['Multi-datacentre', 'Cross-cluster mirroring (MirrorMaker 2, Cluster Linking) is asynchronous; stretching one cluster over distant regions hurts latency.']
        ] },
        { t: 'compare', title: 'Kafka vs a traditional queue', items: [
          { name: 'Kafka (log)', pros: ['Replay and independent consumer groups.', 'Very high sustained throughput; strict per-partition order.', 'Strong ecosystem: Connect, Streams, Schema Registry ([[stream-processing]], [[change-data-capture]]).'], cons: ['Parallelism limited by partitions; head-of-line blocking per partition.', 'No per-message retry, delay or priority.', 'Heavier to run and tune.'], useWhen: 'Event backbone, pipelines, CDC, many consumers, replay needed, ordering by key.' },
          { name: 'SQS / RabbitMQ (queue)', pros: ['Per-message ack, retry, delay and DLQ.', 'Scale consumers freely; no partition planning.', 'Managed SQS: nothing to operate.'], cons: ['No replay after ack; fan-out needs extra topology.', 'Ordering weaker.'], useWhen: 'Background jobs, work distribution, simple async decoupling ([[message-queues]]).' }
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**LinkedIn** created Kafka to carry activity and operational data between systems and open-sourced it; it remains central there.",
          "**Event backbones at large online companies.** Uber, Netflix, Airbnb, Shopify and many banks have described Kafka as the main event bus feeding stream processors, data lakes and services. Treat specific volumes quoted in talks as marketing-era figures and check the source before citing them.",
          "**Debezium and CDC.** Debezium reads database transaction logs and publishes row changes to Kafka topics, which is the relay in the [[outbox-pattern]] and the feed for search indexes and caches ([[change-data-capture]]).",
          "**Kafka Streams and Flink** read topics, keep state, and write results back, enabling windowed aggregates and joins ([[stream-processing]]).",
          "**Alternatives with the same shape.** Apache Pulsar (separate compute and storage via BookKeeper, built-in multi-tenancy and per-message ack subscriptions), Amazon Kinesis Data Streams (shards with a managed model), Redpanda (Kafka-API-compatible, single binary, no JVM) and Redis Streams (in-memory log with consumer groups). The mental model transfers directly."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Bring Kafka up when you need: replay, several independent consumers of the same data, very high write throughput, ordering per entity, or a durable event backbone. Case studies that lean on it: [[cs-ad-click-aggregator]], [[cs-metrics-monitoring]], [[cs-notification-system]], [[cs-twitter]], [[cs-uber]], [[cs-message-queue]]. Do not name it by reflex for a small background-job need." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Kafka is a partitioned, replicated commit log. A topic is split into partitions; each is an ordered append-only file with offsets. Producers pick the partition by key, so one customer's events stay in order. Consumers in a group split the partitions and commit offsets, so a group scales up to the partition count, and other groups read the same data independently and can replay. For durability I use replication factor 3, acks=all and min.insync.replicas=2, which survives one broker loss with no data loss. Exactly-once is real inside Kafka with idempotent producers and transactions, but once a consumer writes to a database I make the write idempotent.\"" },
        { t: 'h', text: 'Follow-ups to prepare' },
        { t: 'list', ordered: false, items: [
          "**'How many partitions?'** Derive from target throughput over measured per-partition throughput and consumer parallelism, with headroom, and say you cannot easily shrink and that adding breaks key mapping.",
          "**'A consumer is slow. What happens?'** Lag grows on its partitions; add consumers up to partition count, optimise handler, batch, or fix the poison message ([[dead-letter-backpressure]]).",
          "**'How do you avoid losing messages?'** acks=all, min.insync.replicas=2, RF=3, no unclean election, commit offsets after processing.",
          "**'What happens when a broker dies?'** Controller elects a new leader from the ISR; clients refresh metadata and retry; no acked data is lost under the setting above.",
          "**'Why is there no ordering guarantee across the whole topic?'** Only per partition; choose the key to match the entity needing order.",
          "**'Is Kafka exactly-once?'** Within Kafka-to-Kafka via idempotence plus transactions; end to end only with idempotent or transactional sinks ([[delivery-semantics]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Signals of depth', text: "Naming the ISR and min.insync.replicas interaction, saying that consumer parallelism is capped by partitions, flagging hot keys, and being explicit that ordering is per key and exactly-once is bounded in scope. Weak answers say 'Kafka guarantees exactly-once delivery' or 'Kafka keeps order'." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Auto-commit hides the semantics.** With `enable.auto.commit=true` the client commits the offsets returned by earlier polls on a timer. If you process everything before the next `poll()`, a crash means duplicates; if you hand records to other threads and keep polling, offsets can pass unfinished work and records are lost. Commit manually after processing.",
          "**Long processing inside poll loop.** Exceeding `max.poll.interval.ms` causes a rebalance and duplicate processing. Reduce batch size (`max.poll.records`), process faster, or hand off carefully.",
          "**Too few partitions at launch.** You discover the ceiling after traffic grows, and repartitioning breaks ordering. Over-provision a little.",
          "**Skewed keys.** Using country or tenant id as the key puts most traffic on a few partitions.",
          "**Acks=1 on important data**, or min.insync.replicas left at 1, silently permits loss.",
          "**Assuming exactly-once covers side effects.** It does not extend to databases or HTTP calls.",
          "**Consumer lag unmonitored.** Lag is the primary health signal; alert on its growth and on time-lag.",
          "**Producing from a DB commit path without an outbox.** The dual-write window loses or invents events ([[outbox-pattern]]).",
          "**Treating retention as a backup.** Retention is for consumers to catch up, not for disaster recovery of business data."
        ] }
      ]
    }
  ],
  takeaways: [
    'Kafka is a partitioned, replicated, append-only log: records are addressed by (topic, partition, offset) and retained by time or size, not deleted on ack.',
    'Ordering is guaranteed only within a partition; use the entity id as key so everything that must stay ordered shares a partition.',
    'A consumer group splits partitions among its members, so parallelism is capped by partition count, and different groups read independently and can replay.',
    'Durability needs the trio: replication factor 3, acks=all, min.insync.replicas=2, with unclean leader election off.',
    'The idempotent producer removes retry duplicates per partition and session; transactions give atomic multi-partition writes and offset commits, but exactly-once is scoped to Kafka-to-Kafka.',
    'Speed comes from sequential disk IO, the page cache, zero-copy sends and end-to-end batching and compression.',
    'Partitions can be added but not removed, and adding them reshuffles key placement; size them from throughput and consumer parallelism with headroom.',
    'Commit offsets after processing, keep handlers idempotent, and watch consumer lag.'
  ],
  interviewQuestions: [
    { q: 'Walk me through what happens from producer.send() to a consumer reading the record, and how a broker crash is handled.', level: 'SDE-2', hint: 'Partition choice, leader append, ISR replication, high watermark.', answer: ['Producer picks partition by key hash, batches, sends to the partition leader.', 'Leader appends to its log; followers fetch and copy; with acks=all the ack is sent once the ISR (at least min.insync.replicas) has it; high watermark advances.', 'Consumers read up to the high watermark and commit offsets to __consumer_offsets.', 'If the leader dies, the controller elects an in-sync follower; acked records are not lost under acks=all and min.insync.replicas=2.'] },
    { q: 'You have 12 partitions and 20 consumers in one group. What happens, and how would you scale processing?', level: 'SDE-2', hint: 'One partition goes to one consumer in a group.', answer: ['Only 12 consumers get partitions; 8 sit idle.', 'To scale: add partitions (accepting key remapping), make each consumer faster, batch downstream writes, or split work after consume with a thread pool if order is not needed.', 'Plan partitions from throughput and consumer parallelism up front.'] },
    { q: 'How do you get exactly-once processing with Kafka into a database?', level: 'SDE-2', hint: 'Where does the Kafka guarantee stop?', answer: ['Kafka transactions cover Kafka-to-Kafka only.', 'For a database sink make the write idempotent (upsert by event id) or store the offset in the same DB transaction as the data and seek to it on start.', 'Alternatively use a sink connector with transactional semantics or the outbox/inbox pattern.', 'Explain at-least-once plus idempotence equals effectively-once.'] },
    { q: 'Explain min.insync.replicas and what happens with RF=3, min.insync=2 when two brokers fail.', level: 'SDE-2', hint: 'Safety versus availability.', answer: ['min.insync.replicas is the minimum number of replicas that must hold a write when acks=all.', 'With one failure, ISR has 2, writes continue and nothing acked is lost.', 'With two failures, ISR has 1 < 2, producers get NotEnoughReplicas and writes are rejected; reads of committed data may continue.', 'This is the consistency-over-availability choice; relaxing min.insync trades safety for availability.'] }
  ],
  quiz: [
    { q: 'RF=3, acks=all, min.insync.replicas=1. Followers fall behind and the ISR shrinks to the leader only. The leader acks a write and then dies. What happens?', options: ['The write is safe because acks=all waited for all replicas', 'The write can be lost because the ISR was only the leader when it acked', 'The producer receives NotEnoughReplicas', 'The write is recovered from ZooKeeper'], answer: 1, explain: 'acks=all waits for the current ISR, which had shrunk to one member. With min.insync.replicas=1 that is accepted, so the single copy can disappear. Setting min.insync.replicas=2 would have rejected the write instead of silently downgrading safety.' },
    { q: 'A topic has 6 partitions and a consumer group has 9 consumers. What is the result?', options: ['Six consumers are active and three are idle', 'All 9 consumers share the 6 partitions evenly by message', 'Kafka creates 3 extra partitions automatically', 'The group rebalances forever'], answer: 0, explain: 'A partition is assigned to at most one consumer in a group, so parallelism caps at the partition count. The extra three wait as standbys and take over on failure.' },
    { q: 'You increase a topic from 6 to 12 partitions. Records are keyed by customer id. What is the consequence?', options: ['Nothing; Kafka rebalances existing data across new partitions', 'All old records are deleted', 'New records for some keys land in different partitions than their older records, so per-key order across the change is lost', 'Consumers must be restarted from offset 0'], answer: 2, explain: 'The default partitioner uses hash(key) mod partition count, so changing the count remaps keys, and Kafka does not move existing records. Per-key ordering across the boundary is no longer guaranteed. Over-provision up front instead.' },
    { q: 'A consumer reads from topic orders, writes rows to PostgreSQL, then commits its offset. It crashes after the DB write but before the commit. What does the next consumer do?', options: ['Skips the record because the DB already has it', 'The Kafka transaction rolls back the DB write', 'The record moves to a DLQ automatically', 'Re-reads the record and repeats the DB write unless it is idempotent'], answer: 3, explain: 'Commit-after-processing is at-least-once, so the record is redelivered. Kafka transactions do not include PostgreSQL, so nothing rolls back. Use an upsert or a processed-ids table to make the repeat harmless.' },
    { q: 'Which statement about Kafka ordering is correct?', options: ['Records with the same key are ordered because they go to one partition, assuming a single sequential reader', 'Records are globally ordered across a topic', 'Ordering holds across partitions if timestamps are set', 'Ordering is guaranteed even if the consumer uses a thread pool'], answer: 0, explain: 'Ordering is per partition. Cross-partition order does not exist, timestamps do not enforce it, and a thread pool inside the consumer reintroduces reordering.' },
    { q: 'Why can Kafka sustain high throughput while persisting every message to disk?', options: ['It keeps all data in JVM heap and flushes rarely', 'It writes only to memory and replicates instead of using disks', 'Sequential appends, OS page cache, batching, compression and zero-copy sends', 'Each message is stored in a B-tree for fast lookup'], answer: 2, explain: 'The log is append-only and read mostly sequentially, so disks are used at their strongest. The OS page cache serves recent data and sendfile avoids copying. It does not use heap caching or per-message B-trees.' },
    { q: 'A consumer takes 6 minutes to process a batch, max.poll.interval.ms is 5 minutes. What is the likely outcome?', options: ['Nothing, heartbeats keep it alive', 'Kafka extends the interval automatically', 'The broker kills the topic', 'It is removed from the group, a rebalance moves its partitions, and its late commit may fail or cause duplicates'], answer: 3, explain: 'Heartbeats prove the process is alive, but poll() must also be called within max.poll.interval.ms. Missing it triggers a rebalance, so another consumer reprocesses the batch. Lower max.poll.records or raise the interval.' }
  ],
  flashcards: [
    { front: 'Offset', back: 'The sequential position of a record within one partition. (topic, partition, offset) identifies a record. Consumers store the next offset they will read.' },
    { front: 'ISR (in-sync replicas)', back: 'The leader plus followers caught up with it. acks=all waits for the ISR; leader election picks from it.' },
    { front: 'Safe durability config', back: 'replication.factor=3, acks=all, min.insync.replicas=2, unclean.leader.election disabled, idempotent producer on.' },
    { front: 'Log compaction', back: 'Keeps at least the latest record per key and removes older ones; a null-value record is a tombstone that deletes the key. Used for changelogs and state topics.' },
    { front: 'Consumer group parallelism limit', back: 'Each partition goes to at most one consumer in a group, so active consumers are at most the partition count.' },
    { front: 'Idempotent producer', back: 'Broker tracks producer id plus per-partition sequence numbers to drop duplicate retries and keep order. Scope: one producer session, one partition.' },
    { front: 'Kafka transactions', back: 'Atomic writes to multiple partitions plus consumer offset commits using a transactional.id; consumers use read_committed. Exactly-once for Kafka-to-Kafka only.' },
    { front: 'Why Kafka is fast', back: 'Sequential IO, OS page cache, zero-copy (sendfile), batching and compression, and a broker that does not track per-message state.' },
    { front: 'Changing partition count', back: 'You can add but not remove partitions. Adding changes hash(key) mod N and breaks key-to-partition continuity.' },
    { front: 'Rebalance', back: 'Redistribution of partitions among group members when someone joins, leaves or is deemed dead. Cooperative rebalancing and static membership reduce the disruption.' }
  ],
  resources: [
    { title: 'Apache Kafka Documentation: Design', url: 'https://kafka.apache.org/documentation/#design', type: 'docs', author: 'Apache Kafka', why: 'The primary source on persistence, efficiency, producers, consumers, replication and delivery semantics, written by the designers.', free: true },
    { title: 'Exactly-once Semantics are Possible: Here is How Apache Kafka Does it', url: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/', type: 'article', author: 'Neha Narkhede (Confluent)', why: 'Explains idempotent producers and transactions and exactly what is and is not promised.', free: true },
    { title: 'Transactions in Apache Kafka', url: 'https://www.confluent.io/blog/transactions-apache-kafka/', type: 'article', author: 'Apurva Mehta, Jason Gustafson (Confluent)', why: 'Deep dive into the transaction coordinator, fencing and read_committed.', free: true },
    { title: 'How to choose the number of topics/partitions in a Kafka cluster', url: 'https://www.confluent.io/blog/how-choose-number-topics-partitions-kafka-cluster/', type: 'article', author: 'Jun Rao (Confluent)', why: 'The trade-offs behind partition count: throughput, latency, availability and recovery.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 11 puts log-based messaging in the context of streams, databases and replay.', free: false }
  ],
  viz: ['kafka-partitions']
});
