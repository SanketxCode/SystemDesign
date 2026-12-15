SDH.addTopic({
  id: "cs-key-value-store",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Distributed Key-Value Store",
  subtitle: "Build a Dynamo-style store: always writable, horizontally scalable, tunably consistent, and honest about what happens when nodes die.",
  level: 3,
  minutes: 55,
  importance: 3,
  tags: ["key-value-store", "dynamo", "cassandra", "consistent-hashing", "quorum", "vector-clocks", "gossip", "lsm-tree", "anti-entropy"],
  prereqs: ["consistent-hashing", "replication", "quorums", "b-tree-vs-lsm", "cap-theorem"],
  related: ["gossip-protocol", "failure-detection", "merkle-anti-entropy", "time-and-clocks", "crdts", "consistency-models", "pacelc", "consensus-raft-paxos", "probabilistic-structures", "nosql-types", "resharding-hotspots", "cs-distributed-cache", "cs-object-store"],
  summary: "A Dynamo-style key-value store partitions keys over a consistent-hashing ring, replicates each key to N nodes, and lets clients pick W and R to trade consistency against latency and availability. Failures are handled without a leader: sloppy quorums with hinted handoff keep writes flowing, vector clocks expose concurrent updates, gossip spreads membership, and Merkle-tree anti-entropy repairs divergence, all on top of an LSM-tree storage engine.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "A key-value store is the simplest database interface there is: `put(key, value)`, `get(key)`, `delete(key)`. The challenge is not the interface but the promises behind it at scale. The data no longer fits on one machine. Machines fail every day. The data centre may be partitioned from its twin. And the product (a shopping cart, a session store, a user profile service, a feature-flag table) must keep accepting writes through all of that." },
        { t: "p", text: "We are designing the store that sits underneath such products in the style of Amazon's Dynamo paper, whose ideas Apache Cassandra and Riak built on. DynamoDB, despite the name, has a different architecture (see trade-offs). It is a **leaderless, peer-to-peer, AP system with tunable consistency**. This question is a favourite for senior candidates because it forces you to combine many concept topics into one coherent design: [[consistent-hashing]] for partitioning, [[replication]] and [[quorums]] for durability, [[time-and-clocks]] for versioning, [[gossip-protocol]] and [[failure-detection]] for membership, [[merkle-anti-entropy]] for repair, and [[b-tree-vs-lsm]] for the storage engine. A good answer ties them together by one question: **what does each piece do when a node is down?**" },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'Before drawing anything: I will assume availability and partition tolerance matter more than strong consistency, so a Dynamo-style leaderless design with tunable quorums. I will also compare against a Raft-based CP design at the end, because the right answer depends on the product.' Naming the CAP-style choice up front shows you know it is a decision, not a default ([[cap-theorem]], [[pacelc]])." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "`put(key, value)`, `get(key)`, `delete(key)`", "Keys are opaque bytes (up to 1 KB); values are opaque blobs (average 1 KB, maximum 1 MB)."],
          ["Functional", "Single-key operations only", "No multi-key transactions, joins, or secondary indexes. Say so explicitly; it is what makes the design scalable."],
          ["Functional", "Per-request consistency choice (tunable N, R, W)", "Callers pick latency vs consistency per call or per table."],
          ["Functional", "Optional TTL per key", "Sessions and caches need expiry."],
          ["Non-functional", "Always writable: a write succeeds if any reasonable subset of replicas is reachable", "The Dynamo promise; 'shopping cart must never refuse an add'."],
          ["Non-functional", "Latency: p99 under 10 ms for reads and writes within a data centre", "Single-digit milliseconds on SSDs."],
          ["Non-functional", "Incremental horizontal scalability", "Add one node at a time; no downtime; data rebalances automatically."],
          ["Non-functional", "No single point of failure; symmetric nodes", "Every node can coordinate any request. No special master."],
          ["Non-functional", "Eventual convergence", "All replicas converge once failures heal, without operator action."],
          ["Non-functional", "Durability: acknowledged writes survive loss of any single node (and any single AZ with N=3 across AZs)", "Writes go to a commit log and are group-fsynced before ack."],
          ["Non-functional", "Multi-data-centre replication", "At least one geo-replicated configuration."]
        ], caption: "Requirements. The 'always writable' row is what rules out a single-leader design." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "**Multi-key ACID transactions** and secondary indexes. These need a different design (see the Raft-based comparison in trade-offs, and [[distributed-transactions]]).",
          "**Range scans across keys.** Hash partitioning scatters adjacent keys, so we offer only point lookups (and optionally scans within one partition key, as Cassandra does with clustering columns).",
          "**SQL, query planning, and analytics.** This is the storage layer beneath those.",
          "**Serving as a cache.** A cache ([[distributed-cache]], [[cs-distributed-cache]]) may lose data; this store must not."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "Is availability or strong consistency more important when the two conflict? Can the application resolve conflicts, or must the store do it?",
          "Typical and maximum value size? Read-write ratio? Dataset size and growth?",
          "Are there latency targets at p99 and p99.9?",
          "Single data centre or multi-region? Must writes succeed in the region that is cut off?",
          "Do we need TTLs, conditional writes (compare-and-set), or counters?",
          "Is it acceptable for a read to return stale data for a short while? Is read-your-writes needed?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10 billion objects**, **1 KB average value**, **replication factor N = 3**, **100,000 operations per second on average, 300,000 at peak (3x)**, **70% reads, 30% writes**, quorum settings **W = 2, R = 2**, and a conservative sizing of **10,000 replica-level operations per second per node** (a commodity node with NVMe SSDs and an LSM engine, with CPU, compaction and GC headroom already accounted for). Bloom filters at **10 bits per key** (about 1% false positives)." },
        { t: "calc", title: "Key-value store: throughput, storage, cluster size", lines: [
          { label: "Logical data size", expr: "1e10 objects x 1 KB", result: "1e13 B = 10 TB" },
          { label: "Replicated size (N = 3)", expr: "10 TB x 3", result: "30 TB" },
          { label: "Peak client ops/s", expr: "100,000 x 3", result: "300,000 /s" },
          { label: "Peak reads / writes (70/30)", expr: "300k x 0.7 ; 300k x 0.3", result: "210,000 reads/s ; 90,000 writes/s" },
          { label: "Replica write operations at peak", expr: "90,000 x N=3", result: "270,000 /s" },
          { label: "Replica read operations at peak (R = 2)", expr: "210,000 x 2", result: "420,000 /s" },
          { label: "Total replica operations at peak", expr: "270k + 420k", result: "690,000 /s" },
          { label: "Nodes for throughput", expr: "690,000 / 10,000", result: "69 -> round to 72 (24 per AZ x 3 AZs)" },
          { label: "Data per node", expr: "30 TB / 72", result: "~417 GB per node" },
          { label: "Disk provisioning (keep <= 50% full for compaction)", expr: "417 GB / 0.5", result: "~835 GB -> use 1.9 TB NVMe" },
          { label: "Bloom filter memory per node", expr: "(1e10 x 3 / 72) = 4.17e8 keys x 10 bits", result: "4.17e9 bits = ~521 MB" },
          { label: "Replica write bandwidth per node", expr: "270k x 1 KB / 72", result: "~3.75 MB/s (before LSM write amplification)" },
          { label: "Disk write rate with ~20x LSM write amplification", expr: "3.75 MB/s x 20", result: "~75 MB/s (comfortable for NVMe)" },
          { label: "Adding the 73rd node: data it must receive", expr: "30 TB / 73", result: "~411 GB" },
          { label: "Time to stream that at a throttled 100 MB/s", expr: "411 GB / 100 MB/s", result: "~4,100 s = ~68 minutes" }
        ], note: "Assumptions as stated; the 10k ops/s per node figure and the ~20x write amplification are planning numbers, to be benchmarked. The conclusion that matters: this cluster is sized by operations per second (72 nodes), not by data (30 TB would fit on about 32 of those 1.9 TB nodes at 50% fill), and node additions take about an hour of throttled streaming." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Replication multiplies work.** One client write becomes 3 replica writes; one client read becomes 2 replica reads at R = 2 (assuming the coordinator queries only R replicas, as Cassandra normally does; asking all 3, as the Dynamo paper does, would make it 630k and need more nodes). Quorum settings are throughput decisions as well as consistency decisions: R = 1 would cut replica reads from 420k to 210k per second.",
          "**Many small nodes beat a few big ones.** With 72 nodes, losing one node moves 1/72 of the load; rebuilding it streams from many peers in parallel. This pushes us to virtual nodes, so each physical node owns many small ranges.",
          "**Memory matters for reads.** About 0.5 GB of Bloom filters per node avoids most disk reads for absent keys and old SSTables ([[probabilistic-structures]]).",
          "**Rebalancing is slow and must be throttled.** An hour to add a node means elasticity is real but not instant; plan capacity before the peak, not during it.",
          "**Write amplification is the hidden cost** of the LSM engine; the disk write budget is 20x the logical write bandwidth, which we can afford but must monitor ([[b-tree-vs-lsm]])."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "The external interface is deliberately tiny. Nodes also speak an internal replica protocol (coordinator to replica) that clients never see. Clients use a REST/JSON or gRPC API through a smart client library that knows the ring and can route directly to a replica for a key, saving a hop ([[grpc-protobuf]], [[rest-api-design]])." },
        { t: "h", text: "Client API" },
        { t: "code", lang: "text", code: "PUT /v1/tables/carts/keys/user:42?w=2&ttl=2592000\nIf-Match: <context from earlier get>        // optional causal context\nContent-Type: application/octet-stream\n\n<value bytes>\n\n200 OK\nX-Context: eyJ2YyI6W1siU3giLDNd...    // opaque version context (vector clock)\nX-Replicas-Acked: 2", caption: "Write. `w` is the number of replica acks required before returning success (default from the table's configuration)." },
        { t: "code", lang: "text", code: "GET /v1/tables/carts/keys/user:42?r=2\n\n200 OK                                     // one version, no conflict\nX-Context: eyJ2YyI6W1siU3giLDNd...\n<value bytes>\n\n300 Multiple Choices                      // concurrent versions (siblings)\nContent-Type: multipart/mixed\nX-Context: eyJ2YyI6W1siU3giLDNdLFsiU3kiLDFd...\n<version A bytes>\n<version B bytes>\n\n404 Not Found                              // never written, expired or deleted", caption: "Read. When replicas hold concurrent versions the store returns all of them plus a merged context; the caller reconciles and writes back with that context." },
        { t: "table", head: ["Operation", "Semantics", "Notes"], rows: [
          ["PUT key value [context] [w]", "Stores a new version; returns success when W replicas have durably acknowledged", "Retries are safe only if the client fixes the write's identity (its own write timestamp or request id). If the coordinator stamps each attempt, a retry can create a spurious sibling or, under last-write-wins, override a newer write."],
          ["GET key [r]", "Reads from R replicas, returns the freshest version or all concurrent siblings", "Triggers read repair in the background if replicas disagree."],
          ["DELETE key [context] [w]", "Writes a tombstone version that replicates like any write", "Deletes are writes; the tombstone is garbage collected after a grace period."],
          ["CAS (optional): PUT with If-Match: <version>", "Succeeds only if the current version matches", "In a leaderless store this is best-effort unless you add lightweight transactions (a Paxos round per key, as Cassandra does) at higher cost."],
          ["Batch get/put (same partition)", "Amortises round trips", "Cross-partition batches are not atomic."]
        ], caption: "API semantics. There is intentionally no range scan or multi-key transaction." },
        { t: "list", ordered: false, items: [
          "**Auth.** TLS between clients and nodes and between nodes; per-table access control by service identity ([[authn-authz]]).",
          "**Pagination.** None for point operations; if a table supports partition-local scans, use opaque continuation tokens, never offsets ([[api-design-best-practices]]).",
          "**Errors.** 409 or 300 for conflicts, 503 `Unavailable` if fewer than W (or R) replicas are reachable under strict quorums, 504 on timeout (outcome unknown: the write may have been applied), 413 for values over the limit, 429 when a client exceeds its quota.",
          "**Timeouts are ambiguous.** A write that times out may have been applied on some replicas. This is why puts must be idempotent and why the client may retry.",
          "**Rate limiting and quotas** per table and client at the coordinator ([[rate-limiting-algorithms]])."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage engine",
      blocks: [
        { t: "p", text: "Logically, every table is a map from key to a **versioned value**. The record the engine stores for a key is `(key, value bytes, version metadata, tombstone flag, expiry)`. The version metadata is a vector clock (Dynamo) or a write timestamp (Cassandra), covered in deep dive 2." },
        { t: "table", head: ["Field", "Type", "Purpose"], rows: [
          ["key", "bytes (up to 1 KB)", "Hashed with a uniform hash (for example MD5 or Murmur3) to place it on the ring; the hash, not the key, determines the node."],
          ["value", "bytes (up to 1 MB)", "Opaque to the store. Large blobs should go to object storage with only a pointer here ([[object-storage]])."],
          ["version", "vector clock or timestamp", "Lets replicas decide which write supersedes which, or that they are concurrent."],
          ["tombstone", "bool", "Marks a delete; must replicate and live long enough to reach every replica."],
          ["ttl / expires_at", "timestamp", "Natural expiry without a cleanup job."]
        ], caption: "Stored record." },
        { t: "h", text: "Partitioning key" },
        { t: "p", text: "The partition key **is the key**, hashed. Hashing gives uniform distribution regardless of key patterns (sequential user ids, timestamps) and removes the hot-range problem of range partitioning. The price is losing range scans: we choose that deliberately because point operations are the workload. Clients that need range scans model them as many keys under one partition key or use a different store ([[sharding-partitioning]], [[nosql-types]])." },
        { t: "h", text: "Why an LSM-tree storage engine?" },
        { t: "compare", title: "Storage engine for a write-heavy replicated store", items: [
          { name: "LSM-tree (Cassandra, RocksDB, LevelDB) (chosen)", pros: ["Writes are sequential: append to a commit log, insert into an in-memory memtable. This gives very high write throughput and fits a design where every write is replicated 3x.", "Immutable SSTables simplify snapshots, backups and streaming data to a new node (just ship files).", "Bloom filters and block indexes keep point reads to 1 or 2 disk reads on average."], cons: ["Read amplification: a read may check the memtable and several SSTables.", "Write amplification and compaction I/O (roughly an order of magnitude or more) compete with foreground traffic.", "Space amplification during compaction; deletes linger as tombstones."], useWhen: "Write-heavy or mixed workloads on SSDs; the usual choice for Dynamo-style stores." },
          { name: "B-tree (BerkeleyDB, InnoDB; Dynamo itself used BDB and MySQL as pluggable engines)", pros: ["Predictable read latency (one or two page reads), in-place updates, lower read amplification."], cons: ["Random writes and page splits; write amplification from page-level updates; fragmentation."], useWhen: "Read-heavy workloads and range scans, or when operational maturity of an existing engine matters." },
          { name: "In-memory with snapshots (Redis style)", pros: ["Lowest latency."], cons: ["Dataset bounded by RAM (30 TB replicated is prohibitive); recovery from snapshots is slow."], useWhen: "Caches and small hot datasets." }
        ] },
        { t: "h", text: "The LSM write path and read path" },
        { t: "steps", title: "Write path on a replica", items: [
          { title: "1. Append to the commit log", text: "The mutation is appended sequentially to a write-ahead log. Whether it is fsynced before the ack is a durability versus latency choice: Cassandra's `batch` mode waits for the fsync, while its default `periodic` mode acknowledges at once and syncs every 10 seconds by default. We fsync in small groups before acking. A logged write survives a process crash; surviving power loss needs the fsync." },
          { title: "2. Insert into the memtable", text: "The record goes into a sorted in-memory structure (a skip list or balanced tree). The write is acknowledged to the coordinator now: no random disk I/O happened." },
          { title: "3. Flush to an SSTable", text: "When the memtable reaches a size threshold (for example 64 to 256 MB) it is written out as an immutable, sorted SSTable file with an index and a Bloom filter. The matching part of the commit log can then be discarded." },
          { title: "4. Compact", text: "A background process merges SSTables, dropping overwritten versions and expired tombstones. Size-tiered compaction favours write throughput; leveled compaction bounds read amplification at the cost of more write amplification." }
        ] },
        { t: "steps", title: "Read path on a replica", items: [
          { title: "1. Check the memtable", text: "The newest data is in memory; check it first." },
          { title: "2. Consult Bloom filters", text: "For each SSTable (newest first), ask its Bloom filter whether the key might be present. A 'no' is definitive and skips the file; a 'yes' is wrong about 1% of the time." },
          { title: "3. Read candidate SSTables", text: "Use the SSTable index to jump to the right block, read it, and collect versions. A row cache or block cache serves hot keys from memory." },
          { title: "4. Merge versions", text: "Combine memtable and SSTable results by version (latest timestamp or vector clock), applying tombstones. Return the result to the coordinator." }
        ] },
        { t: "p", text: "The engine background (see [[b-tree-vs-lsm]]) is a prerequisite; the point to make in the interview is how the engine's properties **shape the distributed design**: cheap, durable writes make 'accept the write and reconcile later' practical; immutable files make streaming for rebalancing and repair cheap; and tombstones make deletes a replicated write that needs a grace period (deep dive 3)." },
        { t: "callout", kind: "tip", title: "Why not a SQL database as the node engine?", text: "A relational engine can sit under each shard, and some systems do (Vitess, Citus). But it brings per-node transaction machinery and a query planner that a pure key-value contract does not need, and it does not give us leaderless replication, hinted handoff or anti-entropy. We use the LSM engine because the contract is simple and write-heavy." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: building it up",
      blocks: [
        { t: "p", text: "Evolve the design in steps; each step answers the failure of the previous one." },
        { t: "steps", title: "From one node to a ring", items: [
          { title: "1. Single node", text: "A hash map persisted by an LSM engine. Fast, simple, one disk failure from data loss and capped by one machine." },
          { title: "2. Primary-replica per shard", text: "Hash-partition into shards; each shard has a primary and followers. Standard, and a leader per shard means a failover pause and writes blocked while a new leader is elected: it violates 'always writable' ([[replication]], [[leader-election]])." },
          { title: "3. Consistent hashing ring", text: "Place nodes (many virtual nodes each) on a hash ring; a key belongs to the first node clockwise from its hash. Adding or removing a node moves only about 1/N of the keys ([[consistent-hashing]])." },
          { title: "4. Replicate to the next N distinct nodes", text: "The key is stored on the first node clockwise (the coordinator for that key) and the next N-1 distinct physical nodes, skipping virtual nodes of the same host or AZ. That list is the key's **preference list**." },
          { title: "5. Any node can coordinate; quorums decide success", text: "Clients contact any node (or a replica directly). The coordinator sends the request to all N replicas and waits for W (writes) or R (reads) responses ([[quorums]]). With R + W > N a read set overlaps the latest write set." },
          { title: "6. Handle failures without a leader", text: "If a replica is unreachable, **sloppy quorum**: write to the next healthy node on the ring with a hint to hand the data back later (hinted handoff). Repair long-term divergence with **read repair** and background **Merkle-tree anti-entropy**." },
          { title: "7. Membership without a master", text: "Nodes **gossip** their view of the ring and each other's health, converging in O(log N) rounds ([[gossip-protocol]]); failure detection is probabilistic ([[failure-detection]])." }
        ] },
        { t: "diagram", dir: "LR", caption: "Dynamo-style cluster. Any node coordinates; the key's preference list is the next N distinct nodes on the ring; gossip connects all nodes.", nodes: [
          { id: "c", label: "Client + smart library", kind: "client", sub: "knows ring, picks replica" },
          { id: "co", label: "Coordinator (any node)", kind: "service", sub: "routes, quorum, read repair" },
          { id: "n1", label: "Node A", kind: "db", sub: "replica 1 for key K" },
          { id: "n2", label: "Node B", kind: "db", sub: "replica 2 for key K" },
          { id: "n3", label: "Node C", kind: "db", sub: "replica 3 for key K" },
          { id: "n4", label: "Node D (hint holder)", kind: "db", sub: "next on ring" },
          { id: "g", label: "Gossip (all nodes)", kind: "service", sub: "membership, health, tokens" },
          { id: "ae", label: "Anti-entropy", kind: "cron", sub: "Merkle tree compare" },
          { id: "st", label: "Per-node storage", kind: "storage", sub: "commit log, memtable, SSTables" }
        ], edges: [
          { from: "c", to: "co", label: "put/get" },
          { from: "co", to: "n1", label: "replicate" },
          { from: "co", to: "n2", label: "replicate" },
          { from: "co", to: "n3", label: "replicate (down)", dashed: true },
          { from: "co", to: "n4", label: "hinted write", dashed: true },
          { from: "n1", to: "g", dashed: true },
          { from: "n2", to: "g", dashed: true },
          { from: "n4", to: "n3", label: "hint handoff on recovery", dashed: true },
          { from: "n1", to: "ae", dashed: true },
          { from: "n1", to: "st" }
        ] },
        { t: "viz", id: "consistent-hashing", caption: "Add and remove nodes and virtual nodes and watch how few keys move. This is why the ring is the right partitioning structure for a store that must grow one node at a time." },
        { t: "h", text: "Core flow 1: write with a failed replica" },
        { t: "sequence", caption: "Put with N=3, W=2. Replica C is down, so a hinted write goes to D and the client still gets success.", actors: [{ id: "c", label: "Client" }, { id: "co", label: "Coordinator A" }, { id: "b", label: "Replica B" }, { id: "cc", label: "Replica C (down)" }, { id: "d", label: "Node D (next on ring)" }], steps: [
          { from: "c", to: "co", text: "put(K, V, ctx)" },
          { from: "co", to: "co", text: "hash(K) -> preference list [A, B, C]; stamp new version (vector clock / timestamp)" },
          { from: "co", to: "co", text: "write to own commit log + memtable" },
          { from: "co", to: "b", text: "replicate(K, V, version)" },
          { from: "co", to: "cc", text: "replicate(K, V, version)", dashed: true, note: "no response: gossip says C is down" },
          { from: "co", to: "d", text: "hinted write (for C)", note: "sloppy quorum: D stores it in a hints store" },
          { from: "b", to: "co", text: "ack", dashed: true },
          { from: "d", to: "co", text: "ack (hint stored)", dashed: true },
          { from: "co", to: "c", text: "success: W=2 met by A and B; D holds the hint for C", dashed: true },
          { from: "d", to: "cc", text: "later, when C is back: deliver hint, then delete it", dashed: true }
        ] },
        { t: "p", text: "Narration. The coordinator hashes the key, finds its preference list and stamps the version. It sends to all three replicas in parallel and returns as soon as W acks arrive, so the slowest or dead replica does not affect latency. C is unreachable, so the coordinator writes the hint to D, which holds it labelled 'for C' and delivers it when gossip reports C alive. Strict quorums would count only the real replicas A and B (still 2 acks); the sloppy variant lets D substitute so that the write also succeeds when two of the three preferred nodes are down, at the cost that a later quorum read may not see this write until the hint is delivered." },
        { t: "h", text: "Core flow 2: read with read repair" },
        { t: "sequence", caption: "Get with R=2. The coordinator detects a stale replica and repairs it after responding.", actors: [{ id: "c", label: "Client" }, { id: "co", label: "Coordinator" }, { id: "a", label: "Replica A" }, { id: "b", label: "Replica B" }, { id: "cc", label: "Replica C" }], steps: [
          { from: "c", to: "co", text: "get(K)" },
          { from: "co", to: "a", text: "read full value" },
          { from: "co", to: "b", text: "read digest (hash of value + version)", note: "one full read, the others return digests to save bandwidth" },
          { from: "co", to: "cc", text: "read digest" },
          { from: "a", to: "co", text: "value V2, version v2", dashed: true },
          { from: "b", to: "co", text: "digest of v2", dashed: true, note: "R=2 reached with matching versions: respond now" },
          { from: "co", to: "c", text: "V2 + context", dashed: true },
          { from: "cc", to: "co", text: "digest of v1 (stale)", dashed: true },
          { from: "co", to: "cc", text: "read repair: write V2 to C", dashed: true, note: "asynchronous, off the client's latency path" }
        ] },
        { t: "p", text: "Narration. Reads follow the same fan-out. If the R responses agree, return immediately. If they differ, compare versions: if one dominates, return it and repair the stale replica; if they are concurrent (neither supersedes the other), return all siblings with a merged context for the client to reconcile. Read repair is opportunistic and fixes only keys that are actually read; background anti-entropy covers cold data. The diagram shows the Dynamo style of asking all N replicas; asking only R (plus a speculative extra when one is slow) saves replica reads but notices staleness less often." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: partitioning, replication and tunable quorums",
      blocks: [
        { t: "h", text: "Virtual nodes" },
        { t: "p", text: "Plain consistent hashing places each physical node at one random point on the ring. That gives uneven ranges (some nodes own 3x others) and, when a node dies, dumps its entire range onto its one clockwise neighbour. **Virtual nodes** place each machine at many points (say 128). Each machine owns many small ranges, so load evens out by the law of large numbers; when a machine fails its ranges are absorbed by many different peers; and a new machine takes small slices from many peers, so it joins in parallel. Heterogeneous hardware is handled by giving bigger machines more vnodes. The cost is more metadata (72 x 128 = 9,216 tokens) and more repair and streaming sessions, which is minor." },
        { t: "p", text: "Dynamo's paper evolved through three partitioning strategies. The key lesson: the strategy that decouples **partitioning** (how keys map to fixed-size partitions) from **placement** (which nodes hold which partitions) makes rebalancing and snapshotting far simpler, because you move whole partitions as files. Cassandra uses random tokens with vnodes; many other systems use a fixed number of partitions (for example 1,024 or 16,384 slots) assigned to nodes ([[sharding-partitioning]], [[resharding-hotspots]])." },
        { t: "h", text: "Replica placement" },
        { t: "p", text: "The preference list takes the first node for the key and then walks clockwise picking the next nodes **skipping any vnode whose physical node or availability zone already holds a replica**. With three AZs and N = 3 the list contains one replica per AZ, so losing an AZ still leaves 2 of 3 replicas. A rack-aware or AZ-aware strategy is part of the design, not an afterthought." },
        { t: "h", text: "Choosing N, W and R" },
        { t: "table", head: ["Configuration (N, W, R)", "R + W > N?", "Behaviour", "Use for"], rows: [
          ["3, 2, 2", "4 > 3 yes", "Reads see the latest acknowledged write if no failures interfere; tolerates 1 replica down for both reads and writes; the common default.", "General purpose; carts, profiles."],
          ["3, 3, 1", "4 > 3 yes", "Fast reads (one replica), slow and fragile writes (any replica down blocks them).", "Read-mostly, rarely written data."],
          ["3, 1, 3", "4 > 3 yes", "Fastest writes (one ack), slow and fragile reads.", "Write-heavy ingestion with rare reads."],
          ["3, 1, 1", "2 < 3 no", "Lowest latency and highest availability; reads can return stale data.", "Metrics, view counters, caches with tolerance for staleness."],
          ["3, 2, 1", "3 = 3 no", "Writes durable on two nodes, reads may hit the third, which might be stale.", "Fast reads where brief staleness is acceptable."],
          ["5, 3, 3", "6 > 5 yes", "Tolerates 2 failures for both; more replicas cost more throughput.", "Critical data across more failure domains."]
        ], caption: "Tunable consistency. The rule of thumb is R + W > N for overlap; N is typically 3." },
        { t: "viz", id: "quorum-rw", caption: "Vary N, W and R and kill replicas. Find a configuration where a read can still miss the latest write (R + W <= N), and one where an acknowledged write is invisible to a quorum read because of sloppy quorums." },
        { t: "callout", kind: "warn", title: "R + W > N is not linearizability", text: "Even with overlapping quorums, a leaderless store can return stale or non-monotonic data: concurrent writes with last-write-wins and clock skew, sloppy quorums writing to nodes outside the preference list, a write that failed on some replicas but succeeded on others (never rolled back), and replicas restored from older backups. Treat the quorum rule as a probabilistic freshness guarantee, not a proof of strong consistency ([[consistency-models]]). Kleppmann's DDIA chapter on replication catalogues these cases." },
        { t: "h", text: "Strict versus sloppy quorum" },
        { t: "p", text: "Under a **strict quorum** only the N preferred replicas count; if two are down, a W = 2 write fails. Under a **sloppy quorum**, any N healthy nodes at the front of the ring can stand in, with hints, so the write still succeeds. That maximises write availability (the Dynamo goal) but weakens the read-overlap guarantee until hints are delivered. Make it a table-level setting: shopping carts use sloppy, anything where a stale read hurts uses strict." },
        { t: "h", text: "How does this compare with a Raft-based design?" },
        { t: "compare", title: "Leaderless quorums (Dynamo) vs consensus groups (Raft)", items: [
          { name: "Dynamo-style leaderless", pros: ["No leader: no election pause, writes accepted with any W replicas reachable, even in a minority partition (with sloppy quorum).", "Latency is the W-th fastest replica, shielding you from slow nodes.", "Tunable per request."], cons: ["Conflicts are possible and must be resolved (vector clocks, LWW, CRDTs).", "No linearizability, no transactions, no compare-and-set without extra machinery.", "Operational complexity: repair, tombstones, hints."], useWhen: "Availability and write latency dominate, data is naturally mergeable (carts, sessions, profiles, counters)." },
          { name: "Raft/Paxos group per range (CockroachDB, TiKV, Spanner style; etcd runs a single group)", pros: ["Linearizable reads and writes through a leader; no conflicts to resolve.", "Natural fit for transactions, compare-and-set, and strict uniqueness ([[consensus-raft-paxos]])."], cons: ["A minority partition is unavailable for writes; leader failover pauses writes for an election timeout.", "Write latency is at least one majority round trip (cross-region: tens of milliseconds); throughput of a group is bounded by its leader."], useWhen: "Correctness over availability: metadata, locks, ledgers, inventory." }
        ] },
        { t: "p", text: "A good closing line for this comparison: 'Dynamo-style is **AP with eventual consistency**, Raft-based is **CP with linearizability**. I would put configuration and coordination data in the second kind and the large, high-volume application data in the first.'" }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: versioning and conflict resolution",
      blocks: [
        { t: "p", text: "Because any replica can accept a write independently and a partition can split a key's replicas into groups that both accept writes, two clients can update the same key concurrently and end up with divergent versions. The store needs a rule to decide, on reading, whether one version supersedes another or they are genuinely concurrent." },
        { t: "compare", title: "Conflict resolution strategies", items: [
          { name: "Last-write-wins (LWW) by timestamp", pros: ["Trivial: keep the version with the highest timestamp; no client logic, no extra metadata.", "Used by Cassandra, and by DynamoDB global tables in their default eventually consistent mode."], cons: ["Silently loses concurrent writes: if two clients update different fields of the same record, one update vanishes.", "Clock skew makes 'last' wrong: a node whose clock is 2 seconds fast wins over a later write elsewhere ([[time-and-clocks]]).", "Deletes can be resurrected or lost when timestamps tie."], useWhen: "Idempotent overwrites of a whole value where the latest is always right (cache entries, last-seen timestamps, sensor snapshots), and when you prefer simplicity." },
          { name: "Vector clocks with client-side merge (Dynamo, Riak)", pros: ["Exactly detects concurrency: causally later versions overwrite earlier ones; truly concurrent ones are both kept as siblings.", "The application merges with domain knowledge (union of cart items)."], cons: ["Clients must handle siblings; sibling explosion if clients never merge.", "Vector clock size grows with the number of coordinators; Dynamo truncates old entries, risking false concurrency.", "More complex API and metadata."], useWhen: "Data where silent loss is unacceptable and a merge function exists (shopping carts)." },
          { name: "CRDTs (conflict-free replicated data types)", pros: ["Merge is built into the data type: counters, sets, maps, registers converge automatically regardless of order ([[crdts]]).", "No application conflict code."], cons: ["Limited to data types with commutative, idempotent merges; metadata overhead (tombstones, per-replica counters).", "Not all semantics fit (for example 'balance must not go negative')."], useWhen: "Counters, sets, collaborative structures; Riak's data types and Redis Active-Active databases do this." },
          { name: "Single-writer per key (ownership)", pros: ["Avoids conflicts by routing all writes for a key through one owner at a time."], cons: ["Reintroduces a leader and its failover pause; the opposite of 'always writable'."], useWhen: "Not for this design; this is the primary-replica option from the build-up." }
        ] },
        { t: "h", text: "Vector clocks, step by step" },
        { t: "p", text: "A **vector clock** is a list of `(node, counter)` pairs attached to a version. When node X coordinates a write that descends from a version with clock C, X increments its own counter in C. Version A **descends from** B if every counter in B is less than or equal to the matching counter in A; if neither descends from the other, they are **concurrent**. The Dynamo paper's shopping-cart example:" },
        { t: "table", head: ["Step", "Who writes", "Resulting version and clock", "Relationship"], rows: [
          ["1", "Client 1 adds item via Sx", "D1 = [Sx,1]", "First write"],
          ["2", "Client 1 adds another item via Sx (read D1 first)", "D2 = [Sx,2]", "D2 descends from D1; D1 is discarded"],
          ["3", "Client 2 reads D2, writes via Sy", "D3 = [Sx,2][Sy,1]", "Descends from D2"],
          ["4", "Client 3 reads D2 (not D3), writes via Sz (a partition separates Sy and Sz)", "D4 = [Sx,2][Sz,1]", "Also descends from D2, but concurrent with D3"],
          ["5", "A later read finds D3 and D4: neither descends from the other", "Return both as siblings with a merged context [Sx,2][Sy,1][Sz,1]", "Concurrent: needs merge"],
          ["6", "Client merges (union of carts) and writes back via Sx using that context", "D5 = [Sx,3][Sy,1][Sz,1]", "Descends from both D3 and D4; siblings resolved"]
        ], caption: "Dynamo's vector clock example. The context returned by a read is what lets the following write supersede exactly the versions that were read." },
        { t: "viz", id: "vector-clocks", caption: "Step through events on three nodes and watch vector clocks order or fail to order versions; find the point where two versions become concurrent." },
        { t: "list", ordered: false, items: [
          "**Deletes and merges.** A union merge of two carts resurrects an item one client had deleted. Dynamo accepted this for carts ('add to cart never lost, delete may reappear') and recommended modelling deletes carefully; set CRDTs (OR-sets) are the principled fix.",
          "**Clock truncation.** To bound the size of vector clocks, Dynamo stored a timestamp per entry and dropped the oldest when the list exceeded a threshold (such as 10). Production experience reported that this rarely caused trouble, but it can create false concurrency.",
          "**Cassandra's choice.** Cassandra uses per-cell timestamps with last-write-wins, relying on synchronised clocks (NTP) and conflict-free data modelling (each write targets a distinct column or a new row). It trades correctness in concurrent update cases for far simpler operations, and offers lightweight transactions for the cases that need compare-and-set.",
          "**Pragmatic default.** In an interview, choose **LWW with a clear statement of the risk** for most tables, and vector clocks or CRDTs for tables where lost updates matter. Say which you would use for a cart, a session and a counter."
        ] }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: membership, failure handling and repair",
      blocks: [
        { t: "p", text: "A leaderless store needs four mechanisms that together keep replicas converged without a coordinator: **gossip** (who is in the cluster and who is alive), **hinted handoff** (short outages), **read repair** (hot data) and **anti-entropy with Merkle trees** (everything else)." },
        { t: "h", text: "Gossip membership and failure detection" },
        { t: "p", text: "Every node keeps a table of `(node, token ranges, status, heartbeat counter)`. Every second it picks a few random peers and exchanges tables, merging by taking the entry with the higher heartbeat. Information spreads epidemically: with N = 72 and a fanout of 1 to 3, news reaches everyone in roughly log2(72), about 6 to 8 rounds, a handful of seconds. New nodes learn the ring by contacting **seed nodes**; ring changes (joins, leaves, token ownership) spread the same way. No central registry is a single point of failure ([[gossip-protocol]])." },
        { t: "p", text: "Failure detection should not be a binary timeout. Cassandra uses the **phi accrual failure detector**: it tracks the distribution of heartbeat inter-arrival times and outputs a suspicion level phi that grows the longer a heartbeat is overdue, so the threshold adapts to network jitter. A node marked down is not immediately removed from the ring: **temporary down** (hints are stored, no data moves) is distinct from **decommissioned** (an operator action that triggers re-replication). This distinction avoids rebalancing storms after brief outages ([[failure-detection]])." },
        { t: "h", text: "Hinted handoff" },
        { t: "p", text: "When a replica is down, the coordinator writes the mutation to a hints store on another node, tagged with the intended target. When gossip reports the target alive, hints are replayed in order and deleted. Hints are bounded in time (a few hours is the usual window) and size: if the node is down longer, hints are dropped, and the node must be repaired by anti-entropy. Hints give fast convergence after short outages (a deploy, a reboot, a network blip) without needing a full repair, but they are a best-effort optimisation, not a durability guarantee." },
        { t: "h", text: "Merkle-tree anti-entropy" },
        { t: "p", text: "Read repair and hints cannot fix data that is never read or whose hints were lost. **Anti-entropy** periodically compares replicas of each key range and copies what is missing. Comparing every key would move terabytes, so each replica builds a **Merkle tree** over a range: leaves are hashes of buckets of keys, parents hash their children. Two replicas compare root hashes; equal roots mean identical ranges. If different, descend only into mismatching subtrees until the differing buckets are found, then exchange just those keys ([[merkle-anti-entropy]]). Building the trees still reads the data on each replica, but the network traffic for comparing and fixing them grows with the amount of difference, not with the data size." },
        { t: "table", head: ["Mechanism", "Repairs", "Trigger", "Cost", "Limits"], rows: [
          ["Hinted handoff", "Writes missed during a short outage", "Target node recovers", "Small hint store, replay traffic", "Window of hours; hints can be lost"],
          ["Read repair", "Stale replicas on keys that are read", "A read sees differing versions", "Extra writes on the read path (async)", "Cold keys never repaired"],
          ["Anti-entropy (Merkle)", "Any divergence, including cold keys, after long outages or bit rot", "Scheduled (for example weekly per range) or operator-run", "Tree building reads data; network proportional to the diff", "Heavy I/O; tree rebuild per range"]
        ], caption: "Three repair layers with different costs and coverage. Use all three." },
        { t: "h", text: "Deletes and tombstones" },
        { t: "p", text: "A delete cannot just remove the key: a replica that was down would still hold the old value and, on repair, re-spread it (the **zombie** or resurrected-data problem). Instead a delete writes a **tombstone** version that replicates like any write. Tombstones are kept for a grace period (Cassandra's default `gc_grace_seconds` is 10 days) that must exceed the longest time a replica can be down plus the interval between repairs; after that, compaction drops them. If a replica stays down longer than the grace period and then rejoins, it can resurrect deleted data, which is why operators must repair every range within the grace period and rebuild long-dead nodes rather than reconnect them. Heavy delete workloads also create tombstone-heavy reads that scan many dead cells, a known performance trap." },
        { t: "h", text: "Adding and removing nodes" },
        { t: "steps", title: "Bootstrapping a node", items: [
          { title: "Join", text: "The new node contacts a seed, receives the ring, picks its tokens (or is assigned) and announces them by gossip as 'joining'." },
          { title: "Stream", text: "For each range it will own, it streams the SSTable data from the current replicas, throttled so foreground traffic is not hurt (about 411 GB at the sizing above, roughly an hour). Writes for those ranges are also forwarded to it during the join so it does not miss new data." },
          { title: "Activate", text: "Once streaming completes the node becomes 'normal' and starts serving reads. Old replicas later clean up the ranges they no longer own." },
          { title: "Remove", text: "A decommission runs the reverse: stream the node's ranges to the new owners, then leave. An unplanned permanent loss is handled by replacing the node: a fresh node takes over its tokens and streams from surviving replicas." }
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale or failure", "What breaks", "Mitigation"], rows: [
          ["10x data (300 TB replicated)", "Per-node disk, compaction time, repair time, streaming time for node replacement", "Add nodes (smaller ranges per node); leveled or time-window compaction; incremental repair; keep per-node data under a few TB so replacement stays within hours."],
          ["10x traffic", "Coordinator CPU and network; replica op rate", "Token-aware clients that route to a replica directly (skip the extra hop); more nodes; reduce R and W where acceptable; local caching for hot reads."],
          ["Hot key (celebrity user, viral item)", "All requests land on the same N replicas", "Client-side or edge cache with short TTL; add replicas for the hot key (raise N for it); salt the key (`key#0..k`) and merge on read; rate limit per key ([[cache-pitfalls]])."],
          ["Large values", "Memtable pressure, compaction I/O, GC pauses, replication bandwidth", "Cap at 1 MB; store big blobs in object storage and keep a pointer ([[object-storage]])."],
          ["Compaction falls behind", "SSTable count grows, read latency spikes, disk fills", "Throttle writes with back-pressure, add disk headroom, tune compaction, add nodes ([[dead-letter-backpressure]])."],
          ["Node loss", "1/72 of capacity; hints accumulate", "Replicas absorb reads/writes; hinted handoff; replace the node and stream; alert if hints window is exceeded."],
          ["AZ loss", "A third of replicas", "Preference lists place one replica per AZ; W = 2, R = 2 still succeed; capacity must be sized to survive losing an AZ. The 72-node estimate is not: 48 survivors would each carry 12k to 14k ops/s at peak, so plan about 1.5x (roughly 105 nodes) if that must hold."],
          ["Network partition", "Ring splits into two groups", "Sloppy quorum: both sides can accept writes; conflicts reconciled after healing by versions; strict quorum: for each key, only a side that can reach W (or R) of its preference list proceeds."],
          ["Gray failure (slow, not dead, node)", "Tail latency: quorum waits for it", "Speculative retry: after the p99 of normal latency, send the read to another replica; dynamic snitching to prefer fast replicas; requests sent to all N and answered by the W-th or R-th fastest already hide one slow replica ([[timeouts-load-shedding]])."]
        ], caption: "Scale and failure matrix." },
        { t: "h", text: "Multi-data-centre" },
        { t: "p", text: "Configure replication per data centre (for example 3 replicas in each of 2 regions). Offer two quorum scopes: **local quorum** (W and R counted only in the coordinator's data centre) for low latency and survival of a remote outage, and **each quorum** or global quorum for strong cross-region guarantees at WAN latency. Cross-region replication is asynchronous from the local quorum's point of view. Conflicts across regions are resolved by the same version mechanism; LWW with synchronised clocks is common, and region-aware conflict-free types are better for counters and sets ([[multi-region-architecture]], [[disaster-recovery]])." },
        { t: "h", text: "Caching layers" },
        { t: "p", text: "A store like this has its own caches (memtable, key cache, block cache, row cache) and is often fronted by an application cache. Do not put a cache in front of it merely to hide poor modelling: for high-hit-ratio hot data ([[cache-strategies]]), a read-through cache with short TTLs removes load from hot replicas. Remember the staleness stacks: cache TTL adds to replication lag." },
        { t: "h", text: "Observability" },
        { t: "list", ordered: false, items: [
          "Per-node: p99 read and write latency, pending compactions, SSTable count per read, dropped mutations, hint backlog, GC pauses, disk fill.",
          "Cluster: gossip convergence, ring ownership skew, repair completion age (must stay below the tombstone grace period), read-repair rate (a rising rate signals replication problems).",
          "Client: timeouts, speculative retries, unavailable errors by table ([[observability]], [[slo-sla-sli]])."
        ] }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not chosen", "When it wins"], rows: [
          ["Primary-replica with a leader per shard (MySQL/Postgres style)", "Failover pause and a minority partition cannot write; violates always-writable.", "Strong consistency, transactions, familiar tooling ([[replication]])."],
          ["Consensus group per range (CockroachDB, TiKV, Spanner)", "Writes blocked in a minority partition; WAN write latency; leader bottleneck per range.", "Metadata, locks, inventory, ledgers, anything needing linearizability or multi-key transactions ([[consensus-raft-paxos]], [[distributed-transactions]])."],
          ["Range partitioning (Bigtable, HBase, Spanner)", "Hot ranges for sequential keys; needs splitting and a metadata service.", "Range scans, ordered iteration, time-series by key prefix."],
          ["Master-based membership (a coordinator service tracks the ring)", "Central dependency and bottleneck; gossip scales without one.", "Smaller clusters where a consistent store such as ZooKeeper/etcd is already run."],
          ["Last-write-wins everywhere", "Silent lost updates under concurrency and clock skew.", "Idempotent whole-value overwrites; simplicity first."],
          ["Strict quorums only", "A node or AZ outage can fail writes.", "Data where a stale or lost write is worse than refusing it."],
          ["B-tree engine", "Random write amplification and slower ingest for a write-heavy replicated load.", "Read-heavy, range-scan workloads."],
          ["Synchronous replication to all N", "Slowest replica sets latency; any failure blocks writes.", "Tiny systems that need all copies identical at ack time."],
          ["Treat it as a cache (no durability)", "Loses data on restart; clients cannot trust it.", "Pure caching use cases ([[cs-distributed-cache]])."]
        ], caption: "What we rejected and when it wins." },
        { t: "p", text: "Be explicit that **DynamoDB the service is not the Dynamo paper**: each partition is replicated by a Multi-Paxos group whose leader handles all writes and strongly consistent reads, and eventually consistent reads are offered as an option. Amazon's own DynamoDB paper says it kept most of the name but little of the architecture. The Dynamo paper's system is the design we built here. Mention this to show you can separate marketing names from architectures." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. A client writes a key and immediately reads it back but gets the old value. How is that possible with R + W > N?" },
        { t: "p", text: "Several ways: the write used a sloppy quorum and landed on stand-in nodes outside the preference list, so the read quorum did not overlap it; an earlier write that was reported failed had still landed on one replica, so reads flip between values depending on which replicas answer; concurrent writes with LWW and skewed clocks made an older write win; or the read hit a replica restored from an old backup. Fixes: strict quorums for that table, read-your-writes via session stickiness or by passing the write's version as a minimum, or a CP store for the data ([[replication-lag-patterns]])." },
        { t: "h", text: "2. Two clients update the same cart at the same time on opposite sides of a partition. What does the user see?" },
        { t: "p", text: "With vector clocks: the next read returns two siblings with a merged context. The application unions the items and writes back, producing a version that supersedes both. With LWW: one update is silently lost. For carts, vector clocks or an OR-set CRDT is the right choice, accepting that a removed item can reappear." },
        { t: "h", text: "3. How do you keep deleted data from reappearing?" },
        { t: "p", text: "Deletes write tombstones that are replicated and kept for a grace period longer than the maximum replica downtime and the repair interval. Run anti-entropy repair on every range within that period. Never bring a node back after it was down longer than the grace period without wiping and re-bootstrapping it." },
        { t: "h", text: "4. What happens when you add a node during peak traffic?" },
        { t: "p", text: "It streams about 1/73 of the data (about 411 GB) from many peers, throttled; reads for its ranges still go to the old replicas until it completes; writes are forwarded to it. Elasticity costs extra I/O on the donors, so scale ahead of peaks and cap streaming throughput. Smaller per-node data sizes and vnodes make joins faster and less disruptive." },
        { t: "h", text: "5. How would you reduce tail latency?" },
        { t: "p", text: "Rely on quorum (the W-th or R-th fastest replica sets latency), token-aware routing, speculative retries after a tail-latency threshold, dynamic snitching away from slow nodes, bounded compaction I/O, separate commit log disks, and keeping GC pauses small. Measure p99.9, not the mean ([[numbers-every-engineer-knows]])." },
        { t: "h", text: "6. Why use hashing instead of range partitioning for keys?" },
        { t: "p", text: "Hash partitioning spreads sequential or skewed keys uniformly and avoids hot ranges and split management, at the cost of range scans. If the workload needs ordered scans choose range partitioning with automatic splitting, accepting hot-range handling. Many systems offer a hybrid: hash the partition key, order within the partition by clustering key." },
        { t: "h", text: "7. How would you add compare-and-set or uniqueness?" },
        { t: "p", text: "Leaderless replication cannot provide it for free. Options: run a Paxos exchange per key per CAS (Cassandra lightweight transactions; the classic protocol takes four round trips, so it is much slower and lower throughput), route those keys to a Raft-based store, or avoid the need through data modelling (idempotent writes, per-request ids). State the cost honestly." },
        { t: "h", text: "8. How do you test and trust this system?" },
        { t: "p", text: "Property and fault-injection tests: Jepsen-style partitions and clock skew with a checker for the stated guarantees, kill-9 and disk-full chaos, long repair soak tests, and shadow reads comparing replicas. Canary tables with known writes verify convergence time after failures ([[chaos-engineering]])." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Framing", "Starts drawing a ring.", "States the CAP choice and the leaderless rationale, defines scope cuts (no transactions or scans) and compares with a Raft design at the end."],
          ["Estimation", "Counts data size.", "Shows the cluster is sized by replica operations per second (72 nodes), not capacity, and computes join time and Bloom filter memory."],
          ["Partitioning", "Consistent hashing.", "Explains vnodes, preference lists skipping same-AZ nodes, and the partition-versus-placement idea."],
          ["Replication", "Says N=3.", "Derives R + W > N overlap, tables of configurations, strict versus sloppy quorums, and names why it is still not linearizable."],
          ["Conflicts", "Last-write-wins.", "Contrasts LWW, vector clocks, CRDTs with an example (cart), and the clock-skew and sibling-explosion costs."],
          ["Failure handling", "Replicas take over.", "Gossip plus phi accrual detection, hinted handoff window, read repair, Merkle anti-entropy, tombstone grace period and zombie data."],
          ["Storage engine", "Mentions RocksDB.", "Walks write path (commit log, memtable, SSTable, compaction) and read path (Bloom filters), and ties LSM properties to the distributed design."],
          ["Operations", "Not discussed.", "Join and decommission streaming, repair schedule against tombstone grace, hot keys, gray failures, multi-DC local versus each quorum."]
        ], caption: "Calibration for the key-value store." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Using a single master for membership or writes and still calling it 'highly available' and 'always writable'.",
          "Claiming R + W > N gives strong consistency.",
          "Plain consistent hashing without virtual nodes, then being surprised by imbalance and failover load on the next node.",
          "Last-write-wins presented as conflict-free, with no mention of clock skew or lost updates.",
          "Hard-deleting rows with no tombstone story (zombie data).",
          "Ignoring write amplification and compaction in the capacity story.",
          "No plan for a node that is down longer than the hint window or the tombstone grace period.",
          "Offering range queries, joins or multi-key transactions without acknowledging that hash-partitioned, leaderless storage cannot support them cheaply."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "Hash keys onto a consistent-hashing ring with virtual nodes; replicate each key to N=3 distinct nodes across AZs (the preference list). Any node coordinates; writes need W acks, reads R, with R + W > N for overlap, sloppy quorum plus hinted handoff for availability. Versions are vector clocks (siblings merged by the app) or LWW where acceptable. Gossip tracks membership with a phi accrual failure detector; read repair and Merkle-tree anti-entropy converge replicas; tombstones with a grace period handle deletes. Each node stores data in an LSM engine (commit log, memtable, SSTables with Bloom filters, compaction). Choose a Raft-based store instead when you need linearizability or transactions." }
      ]
    }
  ],
  takeaways: [
    "A Dynamo-style store is leaderless and AP: a consistent-hashing ring with virtual nodes, N replicas per key on distinct nodes and AZs, any node can coordinate, and success needs only W or R replica responses.",
    "Quorum math: R + W > N makes read and write sets overlap, but sloppy quorums, partial failed writes, LWW with clock skew and restored backups mean it is not linearizability; N=3, W=2, R=2 is the common default.",
    "Capacity is driven by replica operations, not bytes: 300k client ops/s with N=3 and R=2 is 690k replica ops/s, about 72 nodes at 10k ops/s each, while 30 TB replicated data would fit on far fewer.",
    "Conflicts are resolved with last-write-wins (simple, loses concurrent updates, depends on clocks), vector clocks with client merge (exact, more complex) or CRDTs (automatic for suitable types).",
    "Failure handling is layered: gossip with a phi accrual detector, hinted handoff for short outages, read repair for hot keys, Merkle-tree anti-entropy for everything else.",
    "Deletes are tombstones kept for a grace period longer than max replica downtime and repair interval; otherwise a returning replica resurrects deleted data.",
    "The LSM engine (commit log, memtable, SSTables, Bloom filters, compaction) gives cheap durable writes and immutable files for streaming, at the price of read and write amplification.",
    "Choose a Raft-based CP store for metadata, locks, ledgers and transactions; use the Dynamo-style store for high-volume data that tolerates eventual consistency and must stay writable."
  ],
  interviewQuestions: [
    { q: "Design a distributed key-value store like Dynamo or Cassandra.", level: "SDE-2", hint: "Ring, replication, quorums, failure handling, storage engine.", answer: ["Hash keys on a consistent-hashing ring with virtual nodes; N=3 replicas on distinct nodes and AZs.", "Any node coordinates; W/R quorums with R + W > N; sloppy quorum plus hinted handoff for availability.", "Versioning via vector clocks or LWW; read repair and Merkle-tree anti-entropy; gossip for membership.", "LSM storage engine; tombstones with a grace period; capacity based on replica ops/s."] },
    { q: "Explain how a write succeeds when one of the three replicas is down.", level: "SDE-2", hint: "Coordinator, quorum, hints.", answer: ["Coordinator sends to all 3 and returns after W=2 acks; the dead replica does not block.", "With a sloppy quorum the coordinator stores a hint on the next healthy node.", "When gossip reports the node alive, the hint is replayed; hints expire after a bounded window.", "Anything beyond that window is repaired by Merkle-tree anti-entropy."] },
    { q: "How do you resolve conflicting writes in a leaderless store?", level: "SDE-2", hint: "LWW vs vector clocks vs CRDTs.", answer: ["LWW: highest timestamp wins; simple but loses concurrent updates and suffers clock skew.", "Vector clocks detect true concurrency; siblings are returned and merged by the application (cart union).", "CRDTs merge automatically for counters, sets and registers.", "Choose per table based on whether silent loss is acceptable."] },
    { q: "What is the difference between hinted handoff, read repair and anti-entropy?", level: "SDE-2", hint: "Trigger and coverage.", answer: ["Hinted handoff: replays missed writes after a short outage; bounded window.", "Read repair: fixes stale replicas discovered during a read; covers only keys that are read.", "Anti-entropy: Merkle trees compare ranges on a schedule and fix any divergence including cold keys.", "All three are needed; tombstone grace must exceed the repair interval."] },
    { q: "Why are tombstones needed and what can go wrong?", level: "SDE-2", hint: "A replica that was down during the delete.", answer: ["A delete must replicate; removing the row would let a stale replica re-spread the old value.", "Tombstones persist for a grace period (default 10 days in Cassandra) and are dropped by compaction after it.", "If a replica is down longer than the grace period and rejoins, deleted data can resurrect.", "Heavy delete workloads cause tombstone-laden reads; model data to avoid them."] },
    { q: "When would you pick a Raft-based store over a Dynamo-style one?", level: "SDE-2", hint: "Think about what correctness the data needs.", answer: ["When you need linearizable reads and writes, compare-and-set, uniqueness or multi-key transactions.", "Metadata, locks, leader election state, ledgers and inventory counts.", "Raft: minority partition unavailable, WAN write latency, leader bottleneck per range.", "Dynamo-style for large, mergeable, availability-first data."] }
  ],
  quiz: [
    { q: "A table uses N=3, W=1, R=1 for speed. A client writes to replica A and then reads from replica B before replication catches up. What does the read return?", options: ["The old value, because R + W = 2 does not exceed N = 3 so the sets need not overlap", "The new value, because W=1 is durable", "An error, because quorums are required", "The new value after the coordinator blocks until all replicas agree"], answer: 0, explain: "Overlap between the read set and the write set is only guaranteed when R + W > N. With 1 + 1 = 2 <= 3, the read can hit a replica that has not seen the write. It is a deliberate latency and availability trade-off." },
    { q: "Why does a plain consistent-hashing ring without virtual nodes cause trouble when a node fails?", options: ["Keys can no longer be hashed", "The ring must be rebuilt from scratch", "Replicas cannot be placed on distinct nodes", "All of the failed node's keys shift to its single clockwise neighbour, possibly overloading it, and ranges were uneven to begin with"], answer: 3, explain: "With one point per node, ranges are uneven and a failure dumps the whole range on one neighbour. Virtual nodes spread a failed node's ranges over many peers and even out load. Hashing and replica placement still work without them." },
    { q: "Two clients update the same shopping cart on opposite sides of a partition. The store uses last-write-wins with wall-clock timestamps. What is the outcome?", options: ["Both updates are merged", "The store returns both versions as siblings", "The update with the later timestamp survives and the other is silently lost, even if the later timestamp came from a skewed clock", "The store rejects the second write"], answer: 2, explain: "LWW keeps one version based on timestamps and discards the rest with no signal, and clock skew can pick the wrong one. Vector clocks or CRDTs retain both updates. Rejecting writes would sacrifice availability." },
    { q: "A node was down for 14 days. gc_grace is 10 days and repairs were skipped. It rejoins. What is the risk?", options: ["It will be rejected by the cluster automatically", "It may resurrect data that was deleted, because the tombstones have already been garbage collected on the other replicas", "Its Bloom filters will be invalid", "Nothing, because hinted handoff covers 14 days"], answer: 1, explain: "Once tombstones are purged on the other replicas, the returning node's old copy looks like the only version and gets re-replicated. Hints cover hours, not weeks. The fix is to wipe and re-bootstrap nodes down longer than the grace period and to repair on schedule." },
    { q: "You must choose between leaderless quorums and a Raft group per range for a table of unique usernames (no two users may share one). Which and why?", options: ["Leaderless; R + W > N guarantees uniqueness", "Leaderless with sloppy quorum for availability", "A Raft-based store, because uniqueness needs compare-and-set / linearizable writes that leaderless replication cannot guarantee cheaply", "Either; uniqueness is solved by hashing the username"], answer: 2, explain: "Two concurrent writers on opposite sides of a partition can both succeed on a leaderless store. Uniqueness needs consensus or a linearizable conditional write. Hashing only decides placement." },
    { q: "Why does Merkle-tree anti-entropy beat comparing every key between replicas?", options: ["Merkle trees are encrypted", "Matching root hashes prove ranges equal, and mismatches can be narrowed by descending subtrees so the cost scales with the number of differences", "It avoids the need for any version metadata", "It repairs data faster than read repair on hot keys"], answer: 1, explain: "Comparing hashes top-down lets replicas skip identical ranges entirely and exchange only the differing buckets. It does not remove the need for versions and is not meant to beat read repair for hot keys; it covers cold data." },
    { q: "Peak traffic requires 690,000 replica operations per second. Each node sustains 10,000. Data is 30 TB replicated and a node holds 2 TB comfortably. How many nodes should you plan for?", options: ["About 15, based on storage", "About 72, based on throughput, since 690k / 10k is about 69 rounded to a multiple of 3 AZs", "About 345, because each client op needs 5 replicas", "3, because N = 3"], answer: 1, explain: "Capacity planning takes the larger of the storage need (about 15 nodes) and the throughput need (about 69 nodes). Throughput dominates, so plan ~72 nodes and storage per node will be small." }
  ],
  flashcards: [
    { front: "Dynamo-style design in one sentence?", back: "A leaderless, AP, consistent-hashing ring with N replicas per key, tunable quorums, vector-clock versions, gossip membership, hinted handoff and Merkle-tree anti-entropy." },
    { front: "What does R + W > N guarantee, and what not?", back: "Read and write sets overlap, so a read can see the latest acknowledged write. Not linearizability: sloppy quorums, partial writes, LWW clock skew and stale restores can still violate it." },
    { front: "Why virtual nodes?", back: "Even out load, spread a failed node's ranges over many peers, let new nodes join in parallel, and weight heterogeneous hardware." },
    { front: "Strict vs sloppy quorum?", back: "Strict counts only the N preferred replicas; sloppy lets any healthy nodes stand in with hints, maximising write availability but weakening read overlap until hints are delivered." },
    { front: "How do vector clocks decide?", back: "Version A supersedes B if all of B's counters are <= A's; if neither descends from the other they are concurrent and both kept as siblings for the client to merge." },
    { front: "Hinted handoff?", back: "When a replica is down, another node stores the write with a hint and replays it on recovery. Time-bounded (hours); not a durability guarantee." },
    { front: "Read repair vs anti-entropy?", back: "Read repair fixes stale replicas for keys that are read; anti-entropy with Merkle trees scans ranges on a schedule and repairs everything including cold data." },
    { front: "Why tombstones, and how long are they kept?", back: "A delete must replicate so a stale replica cannot resurrect old data. Keep tombstones for a grace period (Cassandra default 10 days) longer than max downtime and the repair interval." },
    { front: "LSM write path?", back: "Append to commit log (durable), insert into memtable (ack), flush to immutable SSTable with index and Bloom filter, then compact in the background." },
    { front: "LSM read path?", back: "Check memtable, then use Bloom filters to skip SSTables that cannot contain the key, read candidate SSTables, merge versions and tombstones." },
    { front: "When choose Raft over Dynamo-style?", back: "When you need linearizability, compare-and-set, uniqueness or transactions: metadata, locks, ledgers. Accept unavailability in minority partitions and WAN write latency." },
    { front: "Why is this cluster sized by ops/s rather than bytes?", back: "Each client write costs N replica writes and each read R replica reads: 300k client ops/s becomes 690k replica ops/s (about 72 nodes), though 30 TB would fit on about 32 nodes with 1.9 TB drives half full." }
  ],
  resources: [
    { title: "Dynamo: Amazon's Highly Available Key-value Store (SOSP 2007)", url: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf", type: "paper", author: "DeCandia et al., Amazon", why: "The original: sloppy quorums, hinted handoff, vector clocks and Merkle trees in one design, plus the shopping-cart motivation.", free: true },
    { title: "Cassandra: A Decentralized Structured Storage System", url: "https://www.cs.cornell.edu/projects/ladis2009/papers/lakshman-ladis2009.pdf", type: "paper", author: "Lakshman and Malik, Facebook", why: "How Dynamo's distribution model was combined with Bigtable's LSM data model; shows the design choices made in the system most candidates will have used.", free: true },
    { title: "Apache Cassandra documentation: Dynamo architecture", url: "https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html", type: "docs", author: "Apache Cassandra", why: "Concrete definitions of partitioning, replication strategies, consistency levels, hinted handoff, read repair and gossip as implemented.", free: true },
    { title: "Bigtable: A Distributed Storage System for Structured Data", url: "https://research.google/pubs/bigtable-a-distributed-storage-system-for-structured-data/", type: "paper", author: "Chang et al., Google", why: "The memtable, SSTable and compaction model that LSM-based key-value stores inherit.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The chapters on replication, partitioning and consistency explain leaderless replication, quorums and why R + W > N is not strong consistency.", free: false },
    { title: "In Search of an Understandable Consensus Algorithm (Raft)", url: "https://raft.github.io/raft.pdf", type: "paper", author: "Ongaro and Ousterhout", why: "The alternative design to compare against: leader-based consensus for linearizable replicated state.", free: true }
  ],
  viz: ["consistent-hashing", "quorum-rw", "vector-clocks"],
  checked: '2026-12-13',
  sources: [
    { title: "Dynamo: Amazon's Highly Available Key-value Store", url: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf", supports: "Sloppy quorum, hinted handoff, vector clocks and the truncation threshold, Merkle anti-entropy, read repair, partitioning strategies, pluggable engines" },
    { title: "Apache Cassandra: Dynamo architecture", url: "https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html", supports: "Phi accrual detector, gossip each second, vnodes, last-write-wins with NTP, consistency levels, coordinator reading only as many replicas as needed" },
    { title: "Apache Cassandra: Storage engine", url: "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html", supports: "Commit log batch versus periodic sync modes and the default sync period" },
    { title: "Apache Cassandra: Hints", url: "https://cassandra.apache.org/doc/latest/cassandra/managing/operating/hints.html", supports: "Hints are best effort with a default 3 hour window" },
    { title: "Apache Cassandra: Tombstones", url: "https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/tombstones.html", supports: "Zombie data and the 864000 second default gc_grace_seconds" },
    { title: "DataStax: Lightweight transactions (Cassandra 3.x)", url: "https://docs.datastax.com/en/cassandra-oss/3.x/cassandra/dml/dmlLtwtTransactions.html", supports: "Lightweight transactions take four round trips in the classic Paxos protocol" },
    { title: "Amazon DynamoDB (USENIX ATC 2022)", url: "https://www.usenix.org/system/files/atc22-elhemali.pdf", supports: "Multi-Paxos leader per partition; DynamoDB differs architecturally from Dynamo" },
    { title: "AWS: How DynamoDB global tables work", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html", supports: "Default multi-Region eventual consistency resolves conflicts by last writer wins" }
  ]
});
