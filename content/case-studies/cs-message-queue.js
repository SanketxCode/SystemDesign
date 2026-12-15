SDH.addTopic({
  id: "cs-message-queue",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Distributed Message Queue",
  subtitle: "Build Kafka and SQS from first principles: a partitioned, replicated, append-only log that accepts a million writes a second, survives broker death, and lets consumers replay history.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["kafka", "sqs", "partitioned-log", "replication", "isr", "consumer-groups", "delivery-semantics", "storage-engine"],
  prereqs: ["message-queues", "kafka-deep-dive", "replication", "delivery-semantics"],
  related: ["pub-sub", "dead-letter-backpressure", "consensus-raft-paxos", "leader-election", "quorums", "idempotency-exactly-once", "event-sourcing", "stream-processing", "sharding-partitioning", "consistent-hashing", "failure-detection", "cs-metrics-monitoring", "cs-ad-click-aggregator", "cs-job-scheduler"],
  summary: "A distributed message queue stores messages durably on disk, spreads them across brokers as partitioned append-only logs, replicates each partition for fault tolerance, and lets many independent consumers read at their own pace using offsets. The hard parts are the replication protocol (ISR, high watermark, leader election), the storage layout that makes sequential disk beat random memory access, consumer group coordination, and honest delivery semantics.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Services need to hand work and facts to each other without being online at the same moment. An order service emits 'order placed'; billing, inventory, email and analytics each need it, at different speeds, and none of them should slow down checkout. A **message queue** is the durable buffer in the middle: producers append, consumers read later, and the buffer absorbs bursts and outages on either side." },
        { t: "p", text: "We are designing the broker itself, the thing Kafka, Pulsar, RocketMQ, SQS and RabbitMQ are, not an application that uses one. The target is a cluster that ingests on the order of a million messages per second, keeps them for days, survives the loss of a machine or an availability zone without losing acknowledged data, and serves many consumer applications, each reading independently. If you have only used queues as a client, read [[message-queues]] and [[kafka-deep-dive]] first; this walkthrough rebuilds those systems from the inside so every knob you have turned as a user has a reason." },
        { t: "callout", kind: "interview", title: "How to frame it in the room", text: "Say early: 'There are two families. A **queue** deletes a message once one worker acknowledges it, good for task distribution (SQS, RabbitMQ). A **log** keeps messages for a retention period and consumers just move a position, good for event streams and replay (Kafka). I will build the log because a queue can be layered on it, and the reverse is much harder.' That one sentence shows you know the design space." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Producers publish messages to a named **topic**; messages carry an optional key, a value (bytes), and headers", "The unit of publishing and of access control"],
          ["Functional", "Consumers subscribe to a topic as part of a **consumer group**; each message goes to one member of each group (redelivery is possible after failures)", "Scale-out consumption plus independent applications"],
          ["Functional", "Per-key ordering: all messages with the same key are read in the order they were written", "Needed for state machines per entity (one order, one account)"],
          ["Functional", "Retention by time or size, and optional **log compaction** (keep the latest value per key)", "Replay, new consumers catching up, changelog topics"],
          ["Functional", "Consumers can seek: rewind to an offset or timestamp, and replay", "Recovery from consumer bugs"],
          ["Non-functional", "Throughput: 1M msg/s peak, ~1 KB messages, 1 GB/s ingest", "Drives partitions, brokers, disks, NICs"],
          ["Non-functional", "Durability: an acknowledged message survives any single broker failure (and a whole AZ with the right config)", "The core contract; violating it makes the system useless as a system of record"],
          ["Non-functional", "Latency: p99 produce under 10 ms with full replication, end-to-end under 50 ms", "Interactive pipelines depend on it"],
          ["Non-functional", "Availability: producers can keep writing through broker failures, failover under about 10-30 s", "Brokers sit on the critical path of many services"],
          ["Non-functional", "Horizontal scale: add brokers and partitions without downtime", "Growth"]
        ], caption: "Requirements for a Kafka-style log broker." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "Message transformation, routing by content and exchanges (RabbitMQ-style topology). We keep routing to topic plus key.",
          "Stream processing (joins, windows). That is a client of the broker: see [[stream-processing]].",
          "Multi-region active-active replication (mentioned in follow-ups; the tool is a mirroring service, not the core protocol).",
          "Schema registry and multi-tenant billing (noted, not designed).",
          "Cross-topic transactions beyond a brief mention in delivery semantics."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: false, items: [
          "Is ordering required globally, per key, or not at all? (Global ordering caps throughput at one partition; per key is almost always enough.)",
          "Do consumers need replay and multiple independent readers, or is this competing-consumers task distribution? (Log versus queue.)",
          "What is the loss tolerance? A log of clicks may accept loss on a crash; payments may not. This sets default acks.",
          "How big are messages and how long must they be kept? (Sizes the disks.)",
          "Do we need exactly-once? (Answer: exactly-once **effect** with idempotent producers plus transactions, not magic.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: peak **1,000,000 messages/s**, average **400,000 messages/s** (peak is 2.5x average), **1 KB** per message after headers, replication factor **3**, retention **7 days**, **3 consumer groups** each reading the full stream, **12 TB of log data per broker** (a planning limit on roughly 18 TB of disk, so free space is left over), with the 61 broker count below rounded up for headroom (rebalancing, compaction and growth need free space). Per-partition sustainable throughput we target: **10 MB/s** write. Decimal units (1 GB = 1e9 B) throughout." },
        { t: "calc", title: "Message queue: throughput, storage, brokers, partitions", lines: [
          { label: "Peak ingest bandwidth", expr: "1e6 msg/s x 1 KB", result: "1e9 B/s = 1 GB/s" },
          { label: "Average ingest bandwidth", expr: "4e5 msg/s x 1 KB", result: "400 MB/s" },
          { label: "Data per day (average)", expr: "400 MB/s x 86,400 s", result: "34.56 TB/day" },
          { label: "Retained data, 7 days (one copy)", expr: "34.56 TB x 7", result: "241.92 TB" },
          { label: "With replication factor 3", expr: "241.92 TB x 3", result: "725.76 TB on disk" },
          { label: "Brokers for storage", expr: "725.76 TB / 12 TB per broker", result: "60.5, so 61 brokers; round to 64 for headroom and even AZ split" },
          { label: "Replication traffic (follower fetches)", expr: "1 GB/s x 2 followers", result: "2 GB/s inside the cluster at peak" },
          { label: "Consumer egress", expr: "1 GB/s x 3 groups", result: "3 GB/s at peak" },
          { label: "Total bytes out of brokers at peak", expr: "2 GB/s replication + 3 GB/s consumers", result: "5 GB/s" },
          { label: "Per-broker egress at peak", expr: "5 GB/s / 64", result: "~78 MB/s, about 0.63 Gbps, trivial for 10 GbE" },
          { label: "Partitions for write throughput", expr: "1 GB/s / 10 MB/s per partition", result: "100 partitions minimum for the hottest topic" },
          { label: "Partitions for consumer parallelism", expr: "1e6 msg/s / 10,000 msg/s per consumer thread", result: "100 consumers, so at least 100 partitions" },
          { label: "Provisioned partitions (topic fleet)", expr: "assume 5,000 partitions x RF 3", result: "15,000 replicas, 15,000 / 64 = ~235 replicas per broker" },
          { label: "Sparse index size per 1 GiB segment", expr: "1 GiB / 4 KiB per entry x 8 B per entry", result: "262,144 entries x 8 B = 2 MiB" },
          { label: "Page cache needed to serve tail reads from memory", expr: "30 s of data at peak = 1 GB/s x 30 s, spread over 64 brokers", result: "30 GB total, under 0.5 GB per broker" }
        ], note: "Storage, not CPU or network, sizes the cluster: about 726 TB on disk drives 64 brokers, while network is under 1 Gbps per broker. If retention doubled to 14 days we would need roughly 128 brokers for disk even though throughput would be unchanged, which is why real clusters tier old segments to object storage. The index overhead is negligible (2 MiB per GiB) so indexes always sit in page cache." },
        { t: "viz", id: "estimation-calculator", caption: "Change the retention period and replication factor and watch the broker count move. Throughput barely matters; retention times replication does." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Disk capacity and per-partition throughput set the layout, not CPU.** Plan partitions for 10 MB/s each and brokers for disk; network is comfortable.",
          "**A write must be sequential and batched.** 1 GB/s of 1 KB messages is a million tiny writes a second; only an append-only log with batching and the page cache makes that cheap on spinning or SSD disks.",
          "**Replication doubles internal traffic** (2 GB/s). Followers must fetch with the same pull protocol consumers use, so replication is just another consumer of the log.",
          "**Consumers read the recent tail.** 30 seconds of data fits in the page cache across the fleet, so most reads never touch the disk. Lagging consumers (reading old data) are the expensive case and must not evict the hot tail.",
          "**Thousands of partitions per cluster, hundreds per broker** means failover cost scales with partitions per broker: the controller must elect leaders in bulk, which is why we plan for batched metadata."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Clients speak a binary protocol over persistent TCP connections (Kafka uses its own request/response protocol; SQS uses HTTPS and JSON). Binary framing matters here: at 1M msg/s the cost of parsing and allocating dominates, so we batch many messages into one request and compress the batch as a unit. The logical API has three groups: produce, fetch/consume, and admin." },
        { t: "h", text: "Producer" },
        { t: "code", lang: "json", code: `// Produce request (logical form of a binary frame)
{
  "producer_id": 4711, "producer_epoch": 3,       // for idempotence
  "acks": "all",                                   // 0 | 1 | all
  "timeout_ms": 30000,
  "topics": [{
    "name": "orders",
    "partitions": [{
      "partition": 17,
      "base_sequence": 120394,                     // per-partition sequence for dedup
      "compression": "lz4",
      "records": [
        { "key": "order-9981", "value": "<bytes>", "headers": {"trace":"abc"}, "ts": 1760000000123 },
        { "key": "order-9981", "value": "<bytes>" }
      ]
    }]
  }]
}

// Response
{ "partition": 17, "error": null, "base_offset": 88231907, "log_append_time": 1760000000130 }`, caption: "The client picks the partition (hash of key, or round robin), so a produce request goes straight to that partition's leader with no proxy hop." },
        { t: "list", ordered: false, items: [
          "**acks=0**: fire and forget, may lose on any failure. **acks=1**: leader wrote it to its log, lost if the leader dies before followers copy it. **acks=all**: acknowledged only after every replica in the in-sync set has it. Pair `acks=all` with `min.insync.replicas=2` (see deep dive 1).",
          "**Idempotent producer**: the broker tracks `(producer_id, partition) -> last sequence` and silently drops a retried batch it already appended. This removes duplicates caused by the producer's own automatic retries. It does not cover an application that sends the same event a second time.",
          "**Partitioner**: `partition = hash(key) mod N` for keyed messages (ordering per key), sticky round robin for keyless ones (fills a batch for one partition before moving on, which improves batching)."
        ] },
        { t: "h", text: "Consumer" },
        { t: "code", lang: "json", code: `// Fetch request: pull model, long-poll
{ "group": "billing", "member": "billing-7", "generation": 12,
  "fetch": [{ "topic": "orders", "partition": 17, "offset": 88231907, "max_bytes": 1048576 }],
  "max_wait_ms": 500, "min_bytes": 65536 }

// Commit request
{ "group": "billing", "generation": 12,
  "offsets": [{ "topic": "orders", "partition": 17, "offset": 88232400, "metadata": "" }] }`, caption: "Consumers pull. The broker holds the fetch open up to max_wait_ms until min_bytes are available, which gives batching without polling storms." },
        { t: "p", text: "**Why pull, not push.** A pushing broker has to guess each consumer's speed, so it either overruns slow consumers or under-delivers to fast ones. A pulling consumer asks only when it has capacity, which gives natural backpressure ([[dead-letter-backpressure]]) and lets each group move at its own pace. The cost is an idle poll for sparse topics, solved by the long-poll `max_wait_ms`. SQS also long-polls (`WaitTimeSeconds` up to 20 s) for the same reason." },
        { t: "h", text: "Admin and control plane" },
        { t: "list", ordered: false, items: [
          "`CreateTopic(name, partitions, replication_factor, configs)`, `AlterConfigs`, `DeleteTopic`, `AddPartitions` (never remove: removing breaks key-to-partition mapping).",
          "`Metadata(topics)` returns, for each partition, the leader broker, replica list and ISR. Clients cache it and refresh on `NOT_LEADER` errors.",
          "Auth: mutual TLS or SASL for identity; ACLs per `(principal, topic, operation)` enforced at the broker. Quotas per client id (bytes/s) protect the cluster from one noisy producer."
        ] },
        { t: "h", text: "Queue-mode API (SQS-style) as an alternative surface" },
        { t: "code", lang: "text", code: `SendMessage(queue, body, delay_s, dedup_id, group_id)     -> message_id
ReceiveMessage(queue, max=10, visibility_timeout_s=30, wait_s=20) -> [message, receipt_handle]
DeleteMessage(queue, receipt_handle)                       // the ack
ChangeVisibility(queue, receipt_handle, extra_s)           // heartbeat for slow jobs`, caption: "In queue mode each message has its own lifecycle (invisible while in flight, deleted on ack, redelivered after the visibility timeout). A log has no per-message state, only a consumer position." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "There are two stores with very different needs: the **data plane** (message bytes, huge, append-only) and the **control plane** (cluster metadata, tiny, strongly consistent). Mixing them is the classic mistake." },
        { t: "h", text: "Data plane: partitions as segmented logs on local disk" },
        { t: "p", text: "A **topic** is split into **partitions**; a partition is one ordered, immutable sequence of records, each with a monotonically increasing 64-bit **offset**. On disk a partition is a directory of **segment** files." },
        { t: "code", lang: "text", code: `orders-17/
  00000000000087183331.log        # records 87,183,331..88,231,906 (name = base offset)
  00000000000087183331.index      # sparse: offset -> byte position, one entry per ~4 KiB
  00000000000087183331.timeindex  # sparse: timestamp -> offset
  00000000000088231907.log        # active segment: only this one is appended to
  00000000000088231907.index
  leader-epoch-checkpoint         # (epoch, start offset) history for safe truncation
  partition.metadata` , caption: "Segment files roll at about 1 GiB or 7 days. Deleting old data is deleting whole files, which is O(1) and does not fragment anything." },
        { t: "p", text: "**Record batch format.** Producers send batches, and the broker stores the batch as-is: a header (base offset, length, CRC, producer id/epoch/sequence, compression codec, timestamps) followed by the compressed records. Storing the producer's bytes without re-encoding is what lets the broker use zero-copy transfer to consumers." },
        { t: "p", text: "**Lookup by offset.** To read offset 88,500,000: binary-search the list of segment base offsets (file names, held in memory) to find the right segment, binary-search the **sparse index** (an entry about every 4 KiB of log, so at most 4 KiB to scan) for the largest indexed offset at or below the target, then scan forward from that byte position. The index is memory-mapped; at 2 MiB per GiB it always lives in page cache." },
        { t: "compare", title: "Why not a database or a linked list of individual messages?", items: [
          { name: "Append-only segmented log", pros: ["Sequential writes: spinning disks do hundreds of MB/s sequentially but only hundreds of random IOPS (SSDs narrow the gap but still favor sequential writes)", "Lets the OS page cache be the cache: no double buffering", "Retention is deleting whole files", "Replication is copying a byte range, offset-addressed"], cons: ["No random delete or update: queue-mode per-message acks must be layered on top", "Compaction must be done by rewriting segments"], useWhen: "Throughput and replay matter (Kafka, Pulsar's BookKeeper storage, Redpanda)." },
          { name: "B-tree or LSM store per message (database as queue)", pros: ["Per-message state, priorities, delays and deletes are natural", "Easy to build on an existing RDBMS (Postgres with SKIP LOCKED)"], cons: ["Every message costs index maintenance and, in LSM, compaction write amplification", "Per-node throughput is typically far below a sequential log, because every message costs several index and row updates", "Deletes leave tombstones and bloat"], useWhen: "Low volume, you already run the database, and you want transactional enqueue with business data (see [[outbox-pattern]])." }
        ] },
        { t: "h", text: "Partitioning: topic to partitions to brokers" },
        { t: "p", text: "Partitions are the unit of **parallelism** (one consumer per partition per group), **ordering** (total order inside one partition only), **replication** and **placement** (each partition's replicas live on distinct brokers, spread across racks/AZs). Message to partition is `hash(key) mod N`. Changing N later reshuffles keys, so teams over-provision partitions up front (the 100-partition minimum above, usually rounded to 120 or 256). Partition to broker assignment is not a hash ring but an explicit table in the control plane, so the controller can move individual replicas ([[sharding-partitioning]], [[consistent-hashing]] contrasts that with ring placement)." },
        { t: "h", text: "Control plane: metadata store" },
        { t: "table", head: ["Metadata", "Stored as", "Written by"], rows: [
          ["Topics, partition counts, configs", "Replicated metadata log", "Admin requests via the controller"],
          ["Partition to replica list, leader, ISR, leader epoch", "Replicated metadata log", "Controller (on failure) and leaders (ISR changes)"],
          ["Broker registrations and liveness", "Heartbeats to the controller", "Brokers"],
          ["Consumer group membership and committed offsets", "Internal compacted topic `__consumer_offsets` (key = group+topic+partition)", "Group coordinator broker"]
        ], caption: "Offsets are stored in the broker itself as a compacted log. That removes any external database from the consume path." },
        { t: "p", text: "The metadata store needs linearizable writes and a single source of truth, so it runs on a [[consensus-raft-paxos]] quorum: ZooKeeper in older Kafka, an internal Raft quorum (KRaft) in newer Kafka (Kafka 4.0 removed ZooKeeper entirely). Three or five controller nodes; one is the active controller. Brokers consume the metadata log like any other log, so each broker holds a full cached copy of the cluster map and clients get metadata from any broker." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "p", text: "We build up in layers so each component appears for a reason." },
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: one broker, one log", text: "A process with an append-only file per topic. Producers append, consumers read from an offset. Fast and simple, but one disk (limited throughput and capacity) and one machine (single point of failure)." },
          { title: "Version 1: partitions across brokers", text: "Split each topic into partitions placed on many brokers. Throughput and capacity now scale with broker count. Ordering is kept per partition. Cost: a broker death loses its partitions." },
          { title: "Version 2: replication", text: "Each partition gets a leader and followers on other brokers. Producers write to the leader, followers pull from it. Now a broker death costs a leader election, not data." },
          { title: "Version 3: a controller and metadata quorum", text: "Someone must decide who the leader is, notice dead brokers and reassign. A Raft-based controller owns that decision, so there is never a split brain over leadership." },
          { title: "Version 4: consumer groups and a coordinator", text: "Many consumers should share partitions and survive each other's death. A group coordinator (a broker) assigns partitions and stores committed offsets in an internal topic." },
          { title: "Version 5: retention, compaction, tiering", text: "Old segments are deleted by age or size, optionally compacted by key, or offloaded to object storage so brokers hold only hot data." }
        ] },
        { t: "diagram", dir: "LR", caption: "Full architecture: clients talk directly to partition leaders; the controller quorum owns metadata; followers replicate by pulling.", nodes: [
          { id: "p", label: "Producers", kind: "client", sub: "batching, partitioner" },
          { id: "b1", label: "Broker 1", kind: "stream", sub: "leader P0, follower P1" },
          { id: "b2", label: "Broker 2", kind: "stream", sub: "leader P1, follower P0" },
          { id: "b3", label: "Broker 3", kind: "stream", sub: "follower P0,P1; coordinator" },
          { id: "ctl", label: "Controller quorum", kind: "service", sub: "Raft, metadata log" },
          { id: "cg", label: "Consumer group A", kind: "worker", sub: "members own partitions" },
          { id: "ch", label: "Consumer group B", kind: "worker", sub: "independent offsets" },
          { id: "obj", label: "Tiered storage", kind: "storage", sub: "old segments" },
          { id: "mon", label: "Metrics / lag", kind: "external" }
        ], edges: [
          { from: "p", to: "b1", label: "produce (acks=all)" },
          { from: "p", to: "b2", label: "produce" },
          { from: "b1", to: "b2", label: "replicate (pull)", dashed: true, bidir: true },
          { from: "b1", to: "b3", label: "replicate", dashed: true },
          { from: "b2", to: "b3", label: "replicate", dashed: true },
          { from: "ctl", to: "b1", label: "leader/ISR changes", dashed: true },
          { from: "ctl", to: "b2", label: "metadata log", dashed: true },
          { from: "b1", to: "cg", label: "fetch" },
          { from: "b2", to: "ch", label: "fetch" },
          { from: "b3", to: "cg", label: "group coordination", dashed: true },
          { from: "b1", to: "obj", label: "offload", dashed: true },
          { from: "b2", to: "mon", label: "lag, ISR size", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: a produce with acks=all" },
        { t: "sequence", caption: "Produce path. The acknowledgement waits for the high watermark, not just the leader's local write.", actors: [{ id: "p", label: "Producer" }, { id: "l", label: "Leader (B1)" }, { id: "f1", label: "Follower (B2)" }, { id: "f2", label: "Follower (B3)" }], steps: [
          { from: "p", to: "l", text: "Produce batch to partition 0 (acks=all)", note: "Client chose partition by hash(key); metadata cache says B1 leads it" },
          { from: "l", to: "l", text: "Validate, dedup by (producer id, sequence), assign offsets, append to active segment", note: "Write goes to page cache; fsync is left to the OS and replication, not per message" },
          { from: "f1", to: "l", text: "Fetch from offset X (long poll)", note: "Followers are constantly fetching; this fetch returns the new batch" },
          { from: "f2", to: "l", text: "Fetch from offset X" },
          { from: "l", to: "f1", text: "Batch bytes", dashed: true },
          { from: "l", to: "f2", text: "Batch bytes", dashed: true },
          { from: "f1", to: "l", text: "Next fetch at X+n (implicit ack of replication)", note: "Leader learns follower log end offset from the fetch offset" },
          { from: "f2", to: "l", text: "Next fetch at X+n" },
          { from: "l", to: "l", text: "All ISR members reached X+n, advance high watermark", note: "Only now is the batch visible to consumers" },
          { from: "l", to: "p", text: "Ack with base offset", dashed: true }
        ] },
        { t: "h", text: "Core flow 2: a consumer group reads and commits" },
        { t: "sequence", caption: "Consume path with group membership and at-least-once commit.", actors: [{ id: "c", label: "Consumer" }, { id: "gc", label: "Group coordinator" }, { id: "l", label: "Partition leader" }], steps: [
          { from: "c", to: "gc", text: "JoinGroup(group billing, subscribed topics)", note: "Coordinator is the leader of the __consumer_offsets partition for hash(group)" },
          { from: "gc", to: "c", text: "Assignment: you own partitions 17 and 18, generation 12", dashed: true },
          { from: "c", to: "gc", text: "FetchCommittedOffsets", note: "Starting point; falls back to earliest/latest policy if none" },
          { from: "c", to: "l", text: "Fetch partition 17 from offset 88,231,907" },
          { from: "l", to: "c", text: "Records up to the high watermark", dashed: true, note: "sendfile zero-copy from page cache" },
          { from: "c", to: "c", text: "Process records (side effects here)" },
          { from: "c", to: "gc", text: "CommitOffset(17, 88,232,400, generation 12)", note: "Commit after processing = at-least-once; before = at-most-once" },
          { from: "c", to: "gc", text: "Heartbeat every 3 s", dashed: true, note: "Missed heartbeats for session timeout trigger a rebalance" }
        ] },
        { t: "p", text: "**Walkthrough.** The producer buffers messages per partition for up to a few milliseconds (`linger`) to form a batch, compresses the batch, and sends it to the leader. The leader appends and returns only after the **in-sync replicas** have copied it. A message is visible to consumers only below the **high watermark**, the offset replicated to all ISR members, so a consumer can never read something that a leader crash could still erase. On the consume side, the group coordinator assigns partitions, consumers pull batches from partition leaders, process, and commit offsets back into the internal offsets topic." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: replication, ISR and leader election",
      blocks: [
        { t: "p", text: "This is the heart of the durability contract. The question to answer: **when we say a message is committed, what exactly is guaranteed, and what happens when the leader dies at the worst moment?**" },
        { t: "h", text: "Options for replication" },
        { t: "compare", title: "How to replicate a partition log", items: [
          { name: "Quorum replication (Raft/Paxos per partition)", pros: ["Latency hides the slowest replica: commit on majority", "Well-understood proof of correctness, no ISR bookkeeping"], cons: ["Tolerating f failures needs 2f+1 replicas, so f=1 needs 3 and f=2 needs 5", "Each partition runs its own consensus group; thousands of partitions mean thousands of Raft groups with heartbeats", "Reads that need the latest data go through the leader anyway"], useWhen: "Smaller partition counts and you want a proven protocol (Redpanda uses Raft per partition; Kafka's KRaft uses Raft for metadata only)." },
          { name: "Primary-backup with an in-sync replica set (Kafka ISR)", pros: ["Tolerates f failures with f+1 replicas while they are all in sync: data committed to a full ISR of 3 survives losing 2 brokers (the guaranteed floor is min.insync.replicas copies)", "Lightweight: followers just fetch, there is no per-partition election traffic", "Controller (one Raft group) handles all leader elections"], cons: ["A slow replica must be ejected from the ISR or it stalls commits, requiring a lag-based eviction policy", "Correctness depends on subtle details: high watermark, leader epochs, unclean election policy", "Commit latency is gated by the slowest ISR member, not a majority"], useWhen: "Many partitions, throughput-first, cost-sensitive replication (Kafka, Pulsar's bookie quorum has a similar flavour)." },
          { name: "Chain replication", pros: ["High throughput, strong consistency, tail serves reads"], cons: ["Latency grows with chain length; any slow node stalls the chain", "Reconfiguration is more complex"], useWhen: "Storage systems prioritising throughput over tail latency." }
        ] },
        { t: "p", text: "**Decision: primary-backup with an ISR**, with leadership decided by a Raft-based controller. The numbers above (5,000 partitions, RF 3) would otherwise mean 5,000 Raft groups, and with a healthy ISR RF 3 keeps committed data through two failures, where a 3-replica quorum guarantees only one (a quorum needs RF 5 to survive two). Be precise: with `min.insync.replicas=2` the guaranteed floor after an ISR shrink is two copies, so only one failure is promised." },
        { t: "h", text: "The protocol in detail" },
        { t: "list", ordered: true, items: [
          "Each partition has a **replica list** [B1, B2, B3] and an **ISR** (in-sync replicas) that is a subset including the leader. A follower is in the ISR if it has fetched up to the leader's log end within `replica.lag.time.max` (about 30 s). Slow followers are removed by the leader, which reports the new ISR to the controller.",
          "**Log end offset (LEO)** is the next offset to write on each replica. The leader knows each follower's LEO from the offset in its fetch request.",
          "**High watermark (HW)** = min(LEO over the ISR). Consumers can read only below the HW. The leader piggybacks the HW on fetch responses so followers learn it too.",
          "A produce with `acks=all` completes when HW passes the batch. If the ISR has fewer than `min.insync.replicas` members, the leader rejects writes with `NOT_ENOUGH_REPLICAS` rather than acknowledge a write with weaker durability. This is a deliberate trade of availability for durability (a CAP choice, [[cap-theorem]]).",
          "On leader failure the controller picks a new leader **from the ISR**. Every ISR member has all committed messages (by definition of HW), so no committed data is lost.",
          "Each leadership term has a **leader epoch** (monotonic integer). Followers that restart do not blindly truncate to their HW; they ask the new leader 'where did epoch e end?' and truncate precisely to that point. This fixes a family of bugs in which a replica could diverge or lose committed data after quick consecutive failures."
        ] },
        { t: "code", lang: "text", code: `Partition 0, RF=3, min.insync.replicas=2, acks=all

Time  B1(leader)   B2          B3        HW   Event
t0    [0..9]       [0..9]      [0..9]    10   steady state
t1    [0..12]      [0..11]     [0..9]    10   leader got 3 more; B3 slow
t2    [0..12]      [0..12]     [0..9]    10   B3 lag exceeds limit -> ISR shrinks to {B1,B2}
t3    [0..12]      [0..12]     [0..9]    13   HW = min(13,13) = 13; produces acked
t4    B1 crashes
t5    controller elects B2 (in ISR), epoch 5->6; B2 has [0..12], no loss
t6    B3 rejoins, asks B2 for end of epoch 5, truncates/fetches to match, catches up, re-enters ISR`, caption: "Tracing offsets through an ISR shrink and a leader failure. Messages 10-12 were acknowledged after the shrink and survive because B2 had them." },
        { t: "h", text: "The unclean election dilemma" },
        { t: "p", text: "What if the ISR is just {B1} and B1 dies, while B2 and B3 are alive but behind? Choose one: **wait** for B1 to return (unavailable, no loss) or **elect B2** anyway (available, messages the old leader acknowledged and B2 lacks are gone, and consumers that already read them see offsets that now differ). That is `unclean.leader.election.enable`. Default to **false** for data that matters; true is defensible for metrics and logs. The best defence is `min.insync.replicas=2`, which makes the ISR shrinking to one a hard write-stop rather than a silent durability downgrade." },
        { t: "table", head: ["Config", "Durability", "Availability", "Use for"], rows: [
          ["acks=all, RF=3, min.isr=2, unclean=false", "No loss with 1 broker down; writes stop if 2 down", "Tolerates 1 failure for writes, 2 for reads if the survivor was in sync", "Payments, orders, system of record"],
          ["acks=1, RF=3", "Loses acked data if leader dies before followers copy", "Higher: no wait on followers", "Clickstream, telemetry"],
          ["acks=all, RF=3, min.isr=1", "Silent downgrade to single copy when followers lag", "Writes continue with one replica", "Rarely a good idea; shows why min.isr exists"],
          ["acks=all, unclean=true", "May lose acked data on total ISR loss", "Always has a leader if any replica is alive", "Metrics where a gap beats an outage"]
        ], caption: "Durability versus availability is a configuration, not a fixed property." },
        { t: "h", text: "Failure detection and the controller" },
        { t: "p", text: "Brokers heartbeat to the controller; a broker whose session expires (`broker.session.timeout.ms`, 9 s by default in KRaft, see [[failure-detection]]) is declared dead. The controller then computes new leaders for every partition the broker led (as a batch of metadata records, not thousands of separate election rounds), appends it to the Raft metadata log, and brokers apply it. Clients that hit the old leader receive `NOT_LEADER_OR_FOLLOWER`, refresh metadata and retry. If the **controller** itself dies, the Raft quorum elects another in seconds ([[leader-election]]); partitions keep serving since leaders do not need the controller for the data path. This is the key architectural point: **the controller is on the control path only**." },
        { t: "callout", kind: "warn", title: "Fsync is not what makes it durable", text: "Brokers usually do not fsync every write. Durability comes from the data being on **multiple machines' memory and disks**, with fsync happening in the background. A simultaneous power loss on all replicas (same rack, same AZ) can lose unflushed data. Spread replicas across racks and AZs (rack-aware placement) so correlated failures do not hit the whole ISR." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: why the log is fast, and retention and compaction",
      blocks: [
        { t: "p", text: "A common intuition says 'disk is slow, memory is fast, so a fast broker must keep messages in memory.' The log design is the counterexample: it keeps **everything on disk** and is still faster than most in-memory designs, because of how it uses the hardware." },
        { t: "h", text: "The five mechanisms" },
        { t: "steps", items: [
          { title: "Sequential I/O", text: "Appending to the end of a file is sequential. A disk streams hundreds of MB/s sequentially but serves only a few hundred to a few thousand random operations per second, and SSDs still prefer sequential writes (less write amplification). The log never seeks to write." },
          { title: "Page cache as the cache", text: "The broker writes through the OS page cache and does not maintain a JVM-heap copy. A write lands in memory and is flushed asynchronously; a fetch for recently written data is served from the same pages. No double caching, no GC pressure from millions of message objects, and the cache survives a broker process restart (the OS keeps it)." },
          { title: "Batching and compression", text: "Producers batch many records per request, compress the whole batch (LZ4, Snappy, ZSTD), and the broker stores that batch unchanged. Network, disk and replication all move compressed batches. The ratio depends on the data. If your payloads compress 3x, network and disk needs drop by about that factor; the estimation above conservatively assumes no compression." },
          { title: "Zero-copy reads", text: "A fetch response is just a file range. With `sendfile`, the kernel moves bytes from the page cache straight to the socket without copying them through user space. That is why a broker can saturate a 10 GbE NIC with modest CPU. (Caveat: with TLS the bytes must pass through user space for encryption, so zero-copy is lost and CPU cost rises; plan for it.)" },
          { title: "Simple structure, no per-message state", text: "The broker does not track which consumer got which message. A consumer position is one integer per partition per group. Delivery bookkeeping, which dominates traditional brokers, costs nearly nothing." }
        ] },
        { t: "callout", kind: "tip", title: "One thing breaks it", text: "A consumer reading very old data pulls cold segments from disk into the page cache and can evict the hot tail that all the tailing consumers and followers need. Mitigations: quotas on fetch bandwidth per client, separating bulk-reprocessing onto a tier (read from object storage), and keeping an eye on page cache hit ratio as a first-class SLI." },
        { t: "h", text: "Retention" },
        { t: "p", text: "Deletion is per segment: a background task deletes any closed segment whose newest record is older than the retention time, or deletes oldest segments while the partition is over its size limit. Because it removes whole files there is no compaction pause and no fragmentation. Deletion works on whole segments, so data can outlive the limit until its segment is closed. Kafka forces a roll after `segment.ms` (7 days by default) so that quiet partitions still age out." },
        { t: "h", text: "Log compaction" },
        { t: "p", text: "For changelog-style topics (latest user profile, latest config, the offsets topic itself), time-based deletion is wrong: you want the **latest record per key forever**. Compaction rewrites closed segments, keeping only the newest record for each key. A delete is a record with a null value (a **tombstone**), kept for `delete.retention.ms` so slow consumers see it, then removed." },
        { t: "code", lang: "text", code: `Before compaction (key:value):   After compaction:
off 0  A:1                        off 3  B:2
off 1  B:1                        off 4  A:3      (A:1, B:1, A:2 dropped)
off 2  A:2                        off 5  C:null   (tombstone, dropped after delete.retention)
off 3  B:2                        off 6  D:1
off 4  A:3
off 5  C:null
off 6  D:1

Offsets are preserved (gaps appear); a consumer reading from offset 0 simply sees the survivors.`, caption: "Compaction keeps offsets stable. That matters: consumer positions and replicas still agree on what offset 4 means." },
        { t: "p", text: "The cleaner builds an in-memory map `key hash -> last offset` over the log tail, then copies segments, skipping records superseded by the map. It is throttled so it does not starve foreground I/O." },
        { t: "h", text: "Tiered storage" },
        { t: "p", text: "From the estimation, 7-day retention at RF 3 drives 64 brokers while network needs maybe 20. Tiering offloads closed segments to object storage ([[object-storage]]): brokers keep the last few hours locally (the hot tail, a few TB), older reads fetch from the object store, and replication only has to move hot data. Disk cost per GB drops by an order of magnitude, broker replacement becomes fast (little data to copy), and retention becomes effectively unbounded. The cost is higher latency for deep reads, and an additional metadata index mapping offset ranges to remote objects." },
        { t: "viz", id: "lsm-vs-btree", caption: "Compare an append-only log (LSM-like write path) against in-place B-tree updates: the log never rewrites old pages on the write path." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: consumer groups, offsets and delivery semantics",
      blocks: [
        { t: "h", text: "Group membership and rebalancing" },
        { t: "p", text: "Rule: within a group, **each partition is read by exactly one member at a time**. That gives per-partition order and no coordination between consumers. Corollary: parallelism is capped by partition count; a 101st consumer for 100 partitions sits idle. A **group coordinator**, the broker leading the offsets-topic partition for `hash(group)`, tracks members by heartbeat. A membership change (join, leave, session timeout) triggers a **rebalance**: partitions are redistributed and the group's **generation** increments. This describes Kafka's classic protocol. Kafka 4.0 made a newer one generally available (`group.protocol=consumer`), in which the coordinator computes assignments and rebalances incrementally." },
        { t: "compare", title: "Rebalance strategies", items: [
          { name: "Eager (stop the world)", pros: ["Simple: everyone revokes all partitions, then receives a fresh assignment"], cons: ["The entire group pauses during every join or leave; a rolling deploy of 100 consumers causes 100 pauses", "A flapping member stalls everyone"], useWhen: "Small groups; legacy clients." },
          { name: "Cooperative incremental", pros: ["Only partitions that move are revoked; others keep processing", "Rolling restarts barely disturb throughput"], cons: ["Needs two rounds of rebalance; more client complexity"], useWhen: "Default for large groups." },
          { name: "Static membership (stable member id)", pros: ["A restarting consumer within the session timeout gets its old partitions back with no rebalance"], cons: ["Failure of a static member is only detected after the full session timeout"], useWhen: "Stateful consumers with big local caches or state stores." }
        ] },
        { t: "p", text: "The **generation** is a fencing token ([[distributed-locks]]). A consumer that was paused (a long GC), removed from the group and replaced, wakes up and tries to commit offsets for a partition it no longer owns; the coordinator compares its generation, rejects the commit, and the zombie stops. Without this, the zombie's stale commit would rewind the new owner." },
        { t: "h", text: "Offsets and delivery semantics" },
        { t: "table", head: ["Order of operations in the consumer", "Crash between the two steps", "Semantics"], rows: [
          ["Commit offset, then process", "Messages committed but never processed are skipped on restart", "At-most-once"],
          ["Process, then commit offset", "Messages processed but not committed are processed again", "At-least-once (default, safe)"],
          ["Process and commit atomically in the same transaction (offset stored with the result in the same DB)", "Both or neither", "Exactly-once effect for that sink"],
          ["Kafka transactions: consume, produce results, and commit offsets in one atomic transaction", "Aborted transaction invisible to `read_committed` consumers", "Exactly-once for read-process-write pipelines inside the broker"]
        ], caption: "Delivery semantics are decided by the order of ack and side effect, not by a broker flag." },
        { t: "p", text: "State it plainly in the interview: **exactly-once delivery over an unreliable network is impossible; exactly-once effect is achievable** with idempotent producers (dedup by producer id and sequence), idempotent or transactional consumers, and atomic offset commits ([[delivery-semantics]], [[idempotency-exactly-once]]). The idempotent producer window is bounded (Kafka brokers keep at most five batches per producer per partition), and it survives a leader change because the sequence state is part of the replicated log." },
        { t: "h", text: "Queue mode on top of the log" },
        { t: "p", text: "Task queues need things a log lacks: **per-message** acknowledgement, retry of one failed message without blocking the ones behind it, delays, priorities and dead-lettering. A log with a single offset per partition suffers **head-of-line blocking**: one poison message stalls the partition if you retry it in place." },
        { t: "compare", title: "Log mode vs queue mode", items: [
          { name: "Log mode (Kafka)", pros: ["Replay, multiple groups, high throughput", "Ordering per partition", "Trivial broker state"], cons: ["Head-of-line blocking on a slow or poison message", "With consumer groups, parallelism is capped by partition count, not by number of workers", "No per-message delay or priority"], useWhen: "Event streams, pipelines, CDC, anything you might replay." },
          { name: "Queue mode (SQS, RabbitMQ)", pros: ["Per-message ack, visibility timeout, redelivery and dead-letter queue", "Worker count independent of partitions: add 500 workers instantly", "Delays and priorities supported"], cons: ["Per-message state limits throughput (SQS standard queues still scale very high, but by sharding internally)", "No replay after delete", "FIFO queues have lower throughput quotas, and strict order serialises work within a message group"], useWhen: "Background jobs, task distribution, where each message is a unit of work." }
        ] },
        { t: "p", text: "To build queue semantics on our log: keep a per-queue index of **in-flight** messages `(offset, deadline)` and an **ack set**. On receive, mark the message in-flight until `now + visibility_timeout`; on ack, record it in an ack bitmap, and advance the committed 'floor' offset when the lowest contiguous range is acked; on timeout, make it visible again with a bumped delivery count; after N deliveries, republish to a DLQ topic. Delays use a timer wheel or a delay topic partitioned by minute. The in-flight and ack state must itself be written to a replicated log, or a coordinator failover forgets acks and redelivers. Kafka now ships this idea as **share groups** (KIP-932, production-ready in 4.2): several consumers can read one partition, acknowledge records individually, and have delivery attempts counted. Pragmatically: **run a log, and layer a queue API on it where needed**; the reverse costs you throughput." },
        { t: "viz", id: "kafka-partitions", caption: "Add consumers to a group and watch partitions get assigned; add more consumers than partitions and see the extras idle. Try producing keyed messages and see per-partition order." },
        { t: "viz", id: "consumer-lag-backpressure", caption: "Slow the consumers and watch lag grow while the retained log keeps absorbing the burst. Lag is the number to alert on." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["What breaks", "At what scale", "Mitigation"], rows: [
          ["One hot partition (a celebrity key, or a skewed hash)", "Single leader capped at about 10-50 MB/s", "Salt the key (key plus random suffix) when per-key order is not required; split hot keys into sub-partitions; custom partitioner; monitor per-partition bytes in"],
          ["Too many partitions per broker", "ZooKeeper-era guidance: about 4,000 partitions per broker and 200,000 per cluster", "Cap partitions per broker (we used 235). Failover time and metadata size grow with the count; KRaft was designed to support more partitions"],
          ["Controller failover time", "Seconds, scaling with partition count", "Metadata in a replicated log means a new controller starts hot; bulk leader election records"],
          ["Replication saturates NIC during rebalance or broker replacement", "Moving a 12 TB broker's data at 1 GB/s still takes hours", "Throttle reassignment bandwidth; use tiered storage so there is less to copy; add brokers early"],
          ["Cold consumer evicts page cache", "A single backfill job", "Fetch quotas, dedicated read replicas or serve from tiered storage"],
          ["Consumer lag growth", "Consumers slower than producers", "Add consumers up to partition count; raise partitions (preserve ordering caveat); scale processing downstream; alert on lag in time, not just messages"],
          ["Large messages", "Messages over a few MB", "Store the payload in [[object-storage]] and send a reference; large messages hurt batching and memory"],
          ["Rack or AZ loss", "Whole AZ down", "Rack-aware replica placement with RF 3 over 3 AZs and `min.isr=2` keeps writes available through one AZ loss"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (10M msg/s):** partitions and brokers scale roughly linearly because partitions are independent; the architecture does not change but the operational envelope does: bulk reassignments, tiered storage becomes mandatory, and the cluster is probably split by workload class. **100x:** a single cluster becomes a blast-radius problem more than a technical one. Very large users run **many clusters** (LinkedIn reported over 100, handling 7 trillion messages a day, in 2019), split by region and use case, with mirroring between them. The design question changes from 'how big can one cluster get' to 'how do we isolate failures'." },
        { t: "h", text: "Backpressure" },
        { t: "list", ordered: false, items: [
          "**Producer side:** per-client byte-rate quotas; when exceeded the broker delays the response (throttle time) rather than rejecting, so clients slow down without dropping data. A bounded in-memory buffer in the client blocks or errors the application instead of growing without limit.",
          "**Consumer side:** the pull model is itself backpressure. Consumers pause partitions when downstream is slow (`pause()/resume()`), and lag grows instead of memory.",
          "**Broker side:** request queue limits, a separate thread pool for replication so followers are not starved by client traffic, and reject-early when the log disk is full (stop accepting, never corrupt)."
        ] },
        { t: "h", text: "Observability" },
        { t: "p", text: "Alert on: **under-replicated partitions** (ISR smaller than replicas), **offline partitions** (no leader), **consumer lag in seconds**, request latency percentiles, page-cache hit ratio, disk usage, controller election count, and per-partition skew. Under-replicated partitions is the first signal of almost every incident. See [[cs-metrics-monitoring]] for how those metrics themselves flow, and note that a metrics pipeline usually rides on a queue like this one, so monitor the queue out-of-band." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "We chose", "Alternative", "Why not the alternative"], rows: [
          ["Storage structure", "Segmented append-only log on local disk", "Database table or per-message store", "Very hard to reach 1M msg/s; per-message index cost and delete bloat"],
          ["Replication", "Leader plus follower pull, ISR", "Per-partition Raft (Redpanda) or quorum writes (BookKeeper)", "Valid alternatives. Raft per partition gives simpler reasoning but means many groups and needs RF 5 to tolerate 2 failures; BookKeeper decouples storage from serving at the price of an extra component and hop"],
          ["Delivery", "Pull with long poll", "Push to consumers", "Push needs per-consumer flow control, drops slow consumers or overruns them"],
          ["Metadata", "Raft quorum inside the cluster (KRaft)", "External ZooKeeper/etcd", "External store is one more system to run and slows metadata at high partition counts; but it is the simpler thing to build on day one"],
          ["Ordering", "Per partition, key based", "Global total order", "A global order serialises all writes through one node"],
          ["Semantics", "At-least-once default, idempotent producer, optional transactions", "Claim exactly-once always", "Cannot be provided across arbitrary side effects; costs latency and complexity"],
          ["Mode", "Log, with a queue API layered on if needed", "Pure queue (RabbitMQ/SQS style)", "Loses replay and multi-group reads; fine for task queues"],
          ["Brokers store everything locally", "Hot tail local, cold on object storage (tiering)", "All local", "Disk-bound sizing, slow broker replacement"]
        ] },
        { t: "p", text: "**Managed alternatives.** SQS is a queue-mode service with at-least-once standard queues and FIFO queues with deduplication and per-group ordering; Amazon Kinesis is a sharded log close to this design; Google Pub/Sub acknowledges messages individually but can replay retained ones with seek, so it sits between the two. Pulsar separates stateless serving brokers from BookKeeper storage nodes, so compute and storage scale independently and moving a topic between brokers copies no data, at the cost of an extra layer. In an interview, choosing 'use Kafka' for event streams and 'use SQS' for task queues is a perfectly good answer; the point of this design is to know what you bought." },
        { t: "p", text: "**What breaks the pure-log answer.** Per-message delays, priorities, very large worker pools and poison-message isolation are queue features. If the requirement list leans there, start from queue mode and say you would give up replay. See also [[pub-sub]] for fan-out semantics and [[event-sourcing]] for treating the log as the source of truth." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. How do you guarantee ordering?" },
        { t: "p", text: "Only within a partition, and only if the producer sends them to the same partition in order. Use the entity id as the key. With retries, an in-flight batch can be reordered (batch 1 fails, batch 2 succeeds, batch 1 retries); the idempotent producer with `max.in.flight <= 5` preserves order across retries because the broker enforces sequence numbers. Global ordering across partitions needs a single partition, or a downstream merge by timestamp or a sequencer ([[time-and-clocks]])." },
        { t: "h", text: "2. A broker dies in the middle of a produce. What does the producer see and what is the state?" },
        { t: "p", text: "The producer's request times out or gets a connection error. It retries (with the same producer id and sequence number) after refreshing metadata. Cases: (a) leader had not replicated: new leader lacks the batch, retry appends it, no duplicate; (b) leader had replicated and the ack was lost: new leader has it, the retry's sequence is a duplicate, the broker returns success without appending. The idempotent producer makes both cases correct. Without it, case (b) creates a duplicate." },
        { t: "h", text: "3. How do you add a broker, and how do you move data?" },
        { t: "p", text: "A new broker holds nothing until the controller reassigns replicas to it. A reassignment adds the new broker as a follower of a partition, waits until it has caught up and joined the ISR, then removes the old replica and optionally moves leadership. Throttle the replication bandwidth so foreground traffic survives. Cruise-control style tools compute balanced moves by disk, bytes in, and leader count. Tiered storage makes this far faster." },
        { t: "h", text: "4. How would you implement a delayed message, 'deliver in 10 minutes'?" },
        { t: "p", text: "A log cannot reorder, so put delayed messages in separate **delay buckets** (topics per delay tier, or per minute), have a scheduler consume the bucket, hold until due time, and republish to the target topic. For large delay ranges use a time-wheel or sorted store keyed by due time ([[cs-job-scheduler]] covers this in depth). RocketMQ 5 accepts a delivery timestamp, up to 24 hours ahead by default; SQS delay queues go up to 15 minutes." },
        { t: "h", text: "5. How do you handle a poison message?" },
        { t: "p", text: "Do not block the partition forever. After N failed attempts, publish the message plus error metadata to a dead-letter topic, commit past it, alert, and provide tooling to inspect and replay. Retry with backoff using separate retry topics (retry-1m, retry-10m) so the main partition keeps moving ([[dead-letter-backpressure]], [[retries-backoff-jitter]])." },
        { t: "h", text: "6. How do you do cross-region replication?" },
        { t: "p", text: "Run a cluster per region and mirror topics asynchronously. MirrorMaker 2 consumes from the source and produces to the target, so offsets can differ and it has to translate consumer group offsets for failover. Confluent's Cluster Linking instead copies topics byte for byte and preserves offsets. Active-active needs topic naming (`us.orders`) to avoid loops and idempotent consumers, since failover replays some data ([[multi-region-architecture]], [[disaster-recovery]]). A single cluster stretched over a WAN would add 50-100 ms to every acks=all produce." },
        { t: "h", text: "7. Why can't I just use a database table as a queue?" },
        { t: "p", text: "You can, up to tens of thousands of messages per second, and it gives you transactional enqueue with business data, which Kafka cannot. It breaks when polling queries contend on hot rows (use `SELECT ... FOR UPDATE SKIP LOCKED`), when the table bloats with deleted rows, and when you need many independent consumers and replay. Use it for low volume, and use the [[outbox-pattern]] to bridge to a real broker." },
        { t: "h", text: "8. What would you monitor and alert on first?" },
        { t: "p", text: "Offline partitions (page), under-replicated partitions (page after a few minutes), consumer lag in time per critical group, disk usage per broker over 70%, produce and fetch p99, ISR shrink and expand rate (flapping means a slow disk or network), and controller changes." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Draws producers, brokers, consumers and says topics are partitioned", "Mentions replication and that Kafka is fast because of sequential writes", "Knows consumer groups and offsets"], cons: ["Treats replication as 'copy to two other nodes' with no protocol", "Cannot say what happens if the leader dies after acking", "Says Kafka is exactly-once without qualification", "No numbers: partitions and brokers are asserted, not derived"], useWhen: "Passing, but not distinguishing." },
          { name: "Strong answer", pros: ["Derives brokers from storage (about 726 TB, 64 brokers) and partitions from per-partition throughput", "Explains ISR, high watermark, min.insync.replicas, leader epochs and the unclean-election trade-off", "Separates data plane and control plane and says the controller is not on the data path", "Explains why disk plus page cache plus zero-copy is fast, and what breaks it", "States delivery semantics as consumer ordering of commit and side effect; exactly-once effect through idempotence", "Compares log and queue modes and knows when to layer one on the other", "Names hot partitions, rebalances and consumer lag as the real operational failures"], cons: [], useWhen: "Strong hire signal for infrastructure-heavy teams." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "'Messages are stored in memory for speed.' (The opposite is true.)",
          "'We use acks=all so we never lose data' with no mention of min.insync.replicas or the ISR shrinking to one.",
          "Increasing partitions to fix ordering or lag without noting that it changes key mapping.",
          "Push delivery with no flow-control story.",
          "'Exactly once' as a checkbox on the broker.",
          "One controller process with no failover plan, or ZooKeeper as an unexamined black box.",
          "Ignoring poison messages and head-of-line blocking."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Topics split into partitions, each an append-only segmented log on a broker, replicated RF 3 with a leader and an ISR. A produce is acked once the high watermark covers it, with min.insync.replicas 2 so we never silently drop to one copy. A Raft controller elects leaders from the ISR, off the data path. Consumers in a group pull from partition leaders and commit offsets to an internal compacted topic; commit after processing gives at-least-once, and idempotent producers plus transactions give exactly-once effect. It is fast because it is sequential, batched, compressed and served by the page cache with zero-copy. Sizing: 1 GB/s ingest, 7 days, RF 3 is about 726 TB, so 64 brokers, disk-bound, with tiering as the next lever.'" }
      ]
    }
  ],
  takeaways: [
    "A log broker is a partitioned, replicated, append-only commit log; consumers keep their own offsets, which is why it scales and supports replay.",
    "Sizing is disk-driven: 400 MB/s average, 7 days, RF 3 is about 726 TB, so retention times replication sets broker count, not throughput.",
    "Durability comes from replication and the high watermark, not fsync: acknowledge only when the whole ISR has the data, and refuse writes if the ISR drops below min.insync.replicas.",
    "Leader election picks only from the ISR so committed data is never lost; unclean election trades availability for possible loss and should be off for data that matters.",
    "Separate the control plane (Raft metadata quorum, controller) from the data plane (partition leaders); a controller outage must not stop reads and writes.",
    "Speed comes from sequential I/O, the page cache, batching, compression and zero-copy; cold readers and TLS are what erode it.",
    "Ordering exists only per partition; delivery semantics are set by the order of 'commit offset' and 'process', and exactly-once is an effect built from idempotence and atomic commits.",
    "Layer queue semantics (per-message ack, visibility timeout, delay, DLQ) on a log when needed; pure queue brokers give up replay and throughput."
  ],
  interviewQuestions: [
    { q: "A producer uses acks=all with a replication factor of 3. Is an acknowledged message guaranteed to survive a broker failure?", level: "SDE-2", hint: "Think about what the ISR is when the write is acked.", answer: ["Only if min.insync.replicas is at least 2. Otherwise the ISR may have shrunk to just the leader and acks=all degenerates to acks=1.", "With min.isr=2, an acked message is on at least two brokers, so one failure cannot lose it, provided unclean leader election is disabled.", "A correlated failure of all replicas (same rack or AZ) can still lose data not yet flushed, so spread replicas across racks."] },
    { q: "Design how a consumer group rebalances without losing or duplicating work.", level: "SDE-2", hint: "Generations, revocation before assignment, and commit-before-revoke.", answer: ["A coordinator broker assigns each partition to at most one member and bumps a generation number on every membership change.", "Members commit their offsets for partitions being revoked before releasing them; commits carry the generation so a zombie's commit is rejected.", "Use cooperative incremental rebalancing or static membership to avoid stop-the-world pauses; expect at-least-once, so downstream must be idempotent."] },
    { q: "Why is a log-based broker faster than an in-memory queue that is tuned for low latency?", level: "SDE-2", hint: "Sequential vs random access; who caches.", answer: ["It performs only sequential appends and sequential reads, which disks and SSDs do well, and the OS page cache serves recent data from memory.", "Batching and compression amortise per-message overhead; zero-copy sendfile avoids user-space copies.", "No per-message broker state: consumer position is one offset, so there is almost no bookkeeping per message."] },
    { q: "Your consumer lag keeps growing during peak. Walk through the diagnosis and fixes.", level: "SDE-2", hint: "Is it the consumer, the partition count, or one hot partition?", answer: ["Check per-partition lag: uniform lag means consumers are too slow overall, a few partitions means hot keys or a stuck consumer.", "Scale consumers up to the partition count; if already at the limit, increase partitions (understanding key remapping) or fan out processing inside the consumer with ordered per-key queues.", "Fix slow processing (batching DB writes, async I/O), add backpressure and alert on lag in seconds; check for a poison message looping retries."] },
    { q: "How do you build SQS-style per-message acknowledgements on a Kafka-style log?", level: "SDE-3", hint: "In-flight set plus ack bitmap plus timers.", answer: ["Keep per-queue state: an in-flight map offset to deadline, an ack set, and a committed floor that advances over the contiguous acked prefix.", "On timeout, redeliver with an incremented delivery count; after N attempts, publish to a DLQ topic.", "Delays use timers or delay topics; the trade-off is per-message state, which lowers throughput relative to a plain log."] }
  ],
  quiz: [
    { q: "A topic has 12 partitions and a consumer group has 15 members. What happens?", options: ["12 members each own one partition and 3 sit idle", "All 15 consume, each getting some messages from shared partitions", "The broker automatically creates 3 more partitions", "Messages are duplicated to the extra 3 members"], answer: 0, explain: "Within a group, a partition is read by exactly one member, so parallelism is capped by partition count. Extra members stay idle until another member fails. Brokers never create partitions automatically, and sharing a partition would break per-partition ordering and offset tracking." },
    { q: "RF=3, acks=all, min.insync.replicas=2. Two followers fall far behind and leave the ISR. What do producers experience?", options: ["Writes continue, acknowledged by the leader alone", "The leader elects itself again and discards the followers", "Writes are silently buffered on the broker and acked later", "Writes are rejected with a not-enough-replicas error until a follower catches up"], answer: 3, explain: "With the ISR at size 1 (below min.insync.replicas=2) the leader refuses acks=all writes. That is the purpose of min.isr: turn a silent durability downgrade into an explicit availability loss. Continuing with the leader alone is what happens with min.isr=1, which defeats the setting." },
    { q: "The leader of a partition crashes. The ISR was {B1, B2}; B3 was out of sync. Which is the correct next step for no-data-loss behaviour?", options: ["Elect B3 because it is alive", "Wait for B1 to return before any election", "Elect B2 from the ISR; B3 may rejoin later and truncate to match", "Let producers choose a leader by first write"], answer: 2, explain: "Every ISR member contains all committed messages, so electing B2 loses nothing. Electing B3, which lacks recent acknowledged data, is an unclean election and can lose acknowledged messages. Waiting for B1 is only needed when no ISR member is alive." },
    { q: "A consumer processes a message, writes to its database, and crashes before committing the offset. What happens on restart?", options: ["The message is skipped, causing loss", "The broker deletes the message automatically", "The message is redelivered and processed again, so the handler must be idempotent", "The database write is rolled back by the broker"], answer: 2, explain: "Process-then-commit gives at-least-once: the uncommitted offset means the same message is fetched again. The broker has no control over the consumer's database. Idempotent writes (dedup key) or committing the offset in the same DB transaction yield exactly-once effect." },
    { q: "Why does the broker serve consumers only up to the high watermark rather than the leader's log end?", options: ["To save bandwidth on recent data", "So a consumer never reads data that a leader failure could still erase", "Because followers cannot read past the watermark", "To keep consumers from outrunning producers"], answer: 1, explain: "Data above the HW exists only on the leader (or not all ISR members). If the leader died, that data could vanish, and a consumer would have seen a message that then never existed. Exposing only committed data keeps reads consistent across failover." },
    { q: "A single customer id accounts for 40% of messages and all messages are keyed by customer id. What is the first problem?", options: ["Too many consumer groups", "Compaction cannot run", "The ISR grows too large", "One partition leader and one consumer become the bottleneck"], answer: 3, explain: "Hash partitioning sends all messages for one key to one partition, so one broker and one consumer thread carry 40% of the traffic. Salt the key if per-customer ordering is not needed, or split the customer into sub-keys. Other options are unrelated to key skew." }
  ],
  flashcards: [
    { front: "Partition", back: "One ordered, immutable, append-only log inside a topic; the unit of parallelism, ordering, replication and placement." },
    { front: "ISR (in-sync replicas)", back: "The set of replicas, including the leader, that are caught up within a lag limit. Only ISR members may become leader; the high watermark is the minimum log end across the ISR." },
    { front: "High watermark", back: "The highest offset replicated to every ISR member. Consumers may read only below it, so they never see data a failover could erase." },
    { front: "min.insync.replicas", back: "The minimum ISR size required to accept acks=all writes. With RF 3 and min.isr 2, one broker can fail without losing writes or availability." },
    { front: "Unclean leader election", back: "Electing a replica outside the ISR when none is available: trades possible loss of acknowledged data for availability. Off by default for important data." },
    { front: "Why is a log broker fast?", back: "Sequential appends, OS page cache as the cache, batching and compression, zero-copy sendfile, and no per-message broker state." },
    { front: "Consumer group rule", back: "Each partition is consumed by exactly one member of a group at a time; parallelism is capped by partition count and each group has independent offsets." },
    { front: "Log compaction", back: "Retention policy keeping only the latest record per key (tombstone = delete), preserving offsets; used for changelogs and the offsets topic." },
    { front: "Exactly-once effect", back: "Not exactly-once delivery. Idempotent producer (producer id plus sequence) and atomic read-process-commit or idempotent sinks make repeated delivery harmless." },
    { front: "Leader epoch", back: "A monotonic term number for each leadership period, used by followers to truncate their logs to the exact divergence point after failover." },
    { front: "Log vs queue mode", back: "Log: messages retained, consumers track offsets, replay, high throughput, head-of-line blocking. Queue: per-message ack, visibility timeout, delays, DLQ, no replay." }
  ],
  resources: [
    { title: "Apache Kafka documentation: Design and Replication", url: "https://kafka.apache.org/documentation/#design", type: "docs", author: "Apache Kafka", why: "The authoritative description of the log, ISR, high watermark, and delivery semantics, written by the designers.", free: true },
    { title: "Exactly-once Semantics are Possible: Here's How Kafka Does it", url: "https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/", type: "article", author: "Neha Narkhede, Confluent", why: "Explains idempotent producers and transactions and exactly what guarantee they provide.", free: true },
    { title: "Amazon SQS Developer Guide", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html", type: "docs", author: "AWS", why: "The queue-mode counterpart: visibility timeout, standard versus FIFO queues, dead-letter queues.", free: true },
    { title: "How Kafka Works (Confluent)", url: "https://developer.confluent.io/what-is-apache-kafka/", type: "article", author: "Confluent", why: "Beginner-friendly tour of topics, partitions, brokers and consumer groups before the deep design details.", free: true },
    { title: "Apache RocketMQ repository", url: "https://github.com/apache/rocketmq", type: "repo", author: "Apache RocketMQ", why: "A production broker with delay messages, retry topics and transactional messages to compare against Kafka's choices.", free: true }
  ],
  viz: ["kafka-partitions", "consumer-lag-backpressure", "estimation-calculator", "lsm-vs-btree"],
  checked: '2026-12-13',
  sources: [
    { title: "Apache Kafka 4.3: Design", url: "https://kafka.apache.org/43/design/design/", supports: "ISR and replication, no fsync per write, page cache, sendfile not used with TLS, quotas delaying responses, share groups, static membership" },
    { title: "Apache Kafka 4.3: Broker configs", url: "https://kafka.apache.org/43/configuration/broker-configs/", supports: "30 s replica lag limit, 9 s broker session timeout, 1 GiB segments, 7 day roll, 4 KiB index interval" },
    { title: "Apache Kafka 4.3: Producer configs", url: "https://kafka.apache.org/43/configuration/producer-configs/", supports: "Idempotence needs acks=all and at most 5 in-flight requests; broker retains at most 5 batches per producer" },
    { title: "Apache Kafka 4.0.0 release announcement", url: "https://kafka.apache.org/blog/2025/03/18/apache-kafka-4.0.0-release-announcement/", supports: "ZooKeeper removed; next-generation consumer rebalance protocol" },
    { title: "Apache Kafka 4.2.0 release announcement", url: "https://kafka.apache.org/blog/2026/02/17/apache-kafka-4.2.0-release-announcement/", supports: "Share groups (Queues for Kafka) are production-ready" },
    { title: "Confluent: 200K partitions per cluster", url: "https://www.confluent.io/blog/apache-kafka-supports-200k-partitions-per-cluster/", supports: "ZooKeeper-era partition limits per broker and cluster" },
    { title: "Confluent: Cluster Linking", url: "https://docs.confluent.io/platform/current/multi-dc-deployments/cluster-linking/index.html", supports: "Mirror topics preserve offsets" },
    { title: "LinkedIn: Kafka at 7 trillion messages per day", url: "https://www.linkedin.com/blog/engineering/open-source/apache-kafka-trillion-messages", supports: "Over 100 clusters handling 7 trillion messages a day (2019)" },
    { title: "Amazon SQS: Delay queues", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html", supports: "Maximum delay of 15 minutes" },
    { title: "Apache RocketMQ: Delay messages", url: "https://rocketmq.apache.org/docs/featureBehavior/02delaymessage/", supports: "Timestamp-based delayed delivery, 24 hour default maximum" }
  ]
});
