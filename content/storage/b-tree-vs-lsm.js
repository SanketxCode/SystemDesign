SDH.addTopic({
  id: "b-tree-vs-lsm",
  track: "storage",
  kind: "concept",
  title: "Storage Engines: B-Tree vs LSM-Tree",
  subtitle: "Update pages in place, or append everything and clean up later: the two ideas behind nearly every database on disk.",
  level: 3,
  minutes: 34,
  importance: 2,
  tags: ["storage-engine", "b-tree", "lsm-tree", "write-amplification", "compaction"],
  prereqs: ["indexing"],
  related: ["probabilistic-structures", "transactions-acid", "nosql-types", "time-series-dbs", "replication"],
  summary: "Every database sits on a storage engine, and nearly all engines descend from one of two designs. B-trees update fixed-size pages in place; LSM-trees buffer writes in memory and append sorted immutable files that are merged in the background. This topic explains the write and read paths of each, the three amplification costs, compaction strategies and bloom filters, and how to choose.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: a notebook with an index vs a pile of dated pages",
      blocks: [
        { t: "p", text: "Two ways to keep a team's records. **Strategy one:** a big ring binder organised alphabetically by client. To record a change you find the client's page and edit it in place. Finding anything is easy, but every edit means flipping to a specific page, erasing and rewriting, and if you are interrupted halfway the page is a mess." },
        { t: "p", text: "**Strategy two:** a stack of loose daily sheets. Every change is written at the bottom of today's sheet, never erasing anything. Writing is trivially fast, one place and always appending. Reading is harder: the latest note about a client might be on any sheet, so you check today's sheet, then yesterday's, then older ones. To keep reading from getting slower, a clerk periodically merges old sheets into fewer, sorted, consolidated sheets and throws away superseded notes." },
        { t: "p", text: "Strategy one is a **B-tree**. Strategy two is a **log-structured merge tree (LSM-tree)**. Storage hardware is why this matters: disks, and to a lesser degree SSDs, are far faster at **sequential** writes than at scattered random ones, and SSDs wear out with every write. The two designs make opposite bets about how to spend those scarce resources." },
        { t: "callout", kind: "note", title: "Where this sits", text: "[[indexing]] explained B+trees as an index over a table. Here we zoom out: the same ideas decide how a whole database persists data. PostgreSQL, MySQL/InnoDB, SQL Server, Oracle and SQLite use B-trees. Cassandra, HBase, RocksDB, LevelDB, ScyllaDB, Bigtable and CockroachDB's Pebble use LSM-trees. DynamoDB's internals are not public in detail, so do not assert them." }
      ]
    },
    {
      id: "how-it-works",
      title: "How the B-tree engine writes and reads",
      blocks: [
        { t: "p", text: "A B-tree engine divides the file into fixed-size pages (4-16 KB) and keeps a balanced tree of them. To change a row, the engine finds the leaf page, modifies it **in place**, and writes the page back. Reads walk root to leaf, a handful of pages ([[indexing]])." },
        { t: "h", text: "The crash-safety problem and the write-ahead log" },
        { t: "p", text: "Modifying a page in place is dangerous. A split touches several pages (the old leaf, the new leaf, the parent), and if the machine dies midway the tree is corrupt. So B-tree engines add a **write-ahead log (WAL)**: before changing any page, append a description of the change to a sequential log and flush it to disk. The commit is durable once the log record is on disk. The modified page itself can be written lazily. After a crash, replay the log to redo changes that had not reached their pages. Uncommitted changes are then either rolled back using undo records (InnoDB) or simply left invisible to every reader (PostgreSQL, which never undoes pages) ([[transactions-acid]])." },
        { t: "steps", title: "B-tree write path (InnoDB / PostgreSQL style)", items: [
          { title: "1. Append to the WAL", text: "A small sequential write describing the change; fsync on commit. This is the durability point." },
          { title: "2. Modify the page in the buffer pool", text: "The needed leaf page is read from disk if absent, then changed in memory and marked dirty." },
          { title: "3. Flush dirty pages later", text: "A background checkpointer writes dirty pages to their home locations. This is random I/O but off the commit path." },
          { title: "4. Guard against torn pages", text: "An 8-16 KB page write is not atomic on disk. InnoDB uses a doublewrite buffer; PostgreSQL writes a full-page image to the WAL the first time a page is modified after a checkpoint." },
          { title: "5. Split when full", text: "If the leaf has no room, it splits and the parent gets a new separator, logged as one atomic operation." }
        ] },
        { t: "p", text: "Some engines (LMDB, BoltDB) avoid a WAL by **copy-on-write**: never modify a page, write a new version and a new path to the root, then atomically swing the root pointer. This is simple and gives cheap snapshots but writes the whole path for every update." },
        { t: "h", text: "Write amplification in a B-tree" },
        { t: "p", text: "Changing a 100-byte row dirties an 8 KB page, so about 80 times more data is eventually written back than the row itself, plus the WAL record, plus possibly a full-page image. That is **write amplification**: bytes physically written divided by bytes the application wrote. Random page writes also hurt SSD lifetime and throughput." }
      ]
    },
    {
      id: "lsm",
      title: "How the LSM-tree writes and reads",
      blocks: [
        { t: "p", text: "An LSM-tree never updates anything in place. It turns all writes into sequential appends and pays later, in the background." },
        { t: "diagram", dir: "LR", caption: "LSM write path: log for durability, memtable for ordering, flush to an immutable SSTable, compaction to merge.", nodes: [
          { id: "w", label: "Write(key, value)", kind: "client" },
          { id: "wal", label: "WAL", kind: "storage", sub: "sequential append" },
          { id: "mem", label: "Memtable", kind: "cache", sub: "sorted, in memory" },
          { id: "l0", label: "L0 SSTables", kind: "storage", sub: "flushed, overlapping" },
          { id: "l1", label: "L1 SSTables", kind: "storage", sub: "sorted, non-overlapping" },
          { id: "l2", label: "L2 ... Ln", kind: "storage", sub: "10x larger each level" }
        ], edges: [
          { from: "w", to: "wal", label: "1. append" }, { from: "w", to: "mem", label: "2. insert" },
          { from: "mem", to: "l0", label: "3. flush when full" }, { from: "l0", to: "l1", label: "compaction" }, { from: "l1", to: "l2", label: "compaction" }
        ] },
        { t: "steps", title: "LSM write path", items: [
          { title: "1. Append to the WAL", text: "A sequential record on disk so that the in-memory data can be rebuilt after a crash. This is the durability point, exactly as in a B-tree." },
          { title: "2. Insert into the memtable", text: "An in-memory sorted structure (a skip list in LevelDB and RocksDB, a sorted tree or similar elsewhere). Updates and deletes are just new entries; a delete writes a **tombstone** marker." },
          { title: "3. Flush to an SSTable", text: "When the memtable reaches a size such as 64 MB, it is frozen, a fresh memtable takes over, and the frozen one is written sequentially as an **SSTable** (sorted string table): an immutable file of key-sorted entries with a sparse index and a bloom filter. The matching WAL segment can then be deleted." },
          { title: "4. Compact in the background", text: "Many SSTables accumulate. A compaction process merge-sorts several into fewer, discarding overwritten values and expired tombstones." }
        ] },
        { t: "h", text: "The read path and why it is harder" },
        { t: "p", text: "A key might live in the memtable, in an immutable memtable awaiting flush, or in any SSTable. The engine checks the memtable first, then SSTables from newest to oldest, and the **first hit wins**. Without help, a missing key costs a lookup in every file. Two tools prevent that." },
        { t: "list", items: [
          "**Sparse index per SSTable.** Entries are sorted, so a small in-memory index (one key per 4 KB block) lets you binary-search to the right block, then read just that block.",
          "**Bloom filter per SSTable.** A compact probabilistic set ([[probabilistic-structures]]) that answers \"is this key definitely not in this file?\" A filter with about 10 bits per key gives a false-positive rate near 1 percent, so a lookup for an absent key skips nearly every file without touching disk. The filter never gives a false negative.",
          "**Block cache.** Hot data blocks are cached in memory, as in a B-tree buffer pool."
        ] },
        { t: "calc", title: "Worked example: reading key K with 5 SSTables", lines: [
          { label: "Files to consider", expr: "memtable + 5 SSTables", result: "6 places" },
          { label: "Without bloom filters, key absent", expr: "5 block reads", result: "5 I/Os" },
          { label: "With bloom filters at 1 percent false-positive rate", expr: "5 x 0.01", result: "0.05 extra I/Os expected" },
          { label: "Key present in the newest SSTable", expr: "bloom says yes, 1 block read", result: "1 I/O" },
          { label: "Key present only in the oldest SSTable", expr: "4 filters say no, 1 says yes", result: "about 1 I/O" }
        ], note: "Bloom filters are why LSM point reads are acceptable. They do not help range scans, which must merge iterators across all overlapping files." },
        { t: "viz", id: "lsm-vs-btree", caption: "Write a stream of keys into both engines. Compare the I/O each performs for writes, point reads and range scans." }
      ]
    },
    {
      id: "compaction",
      title: "Compaction strategies",
      blocks: [
        { t: "p", text: "Compaction is the heart of an LSM engine, and its policy sets the trade-off between write cost, read cost and space. Two classic families:" },
        { t: "compare", title: "Size-tiered vs leveled compaction", items: [
          { name: "Size-tiered (STCS)", pros: ["Lowest write amplification: each byte is rewritten roughly once per tier it climbs", "Great for write-heavy and append-heavy workloads", "Simple"], cons: ["Many overlapping SSTables, so reads may check many files", "Space amplification can reach up to about 2x during compaction, since a merge needs room for old and new files", "Large, bursty compactions"], useWhen: "Write-dominated workloads and fast storage. Cassandra's default; HBase and RocksDB offer a similar universal style." },
          { name: "Leveled (LCS)", pros: ["Within each level above L0, SSTables have disjoint key ranges, so a point read checks at most one file per level", "Low space amplification (often about 1.1x)", "Predictable read latency"], cons: ["High write amplification: with a size ratio of 10 between levels, a byte may be rewritten up to about 10 times per level on its way down", "Heavy background I/O", "Slower sustained write rates"], useWhen: "Read-heavy or mixed workloads where read latency and disk space matter. RocksDB and LevelDB default; optional in Cassandra." }
        ] },
        { t: "p", text: "Other policies: **time-window compaction** (Cassandra TWCS) groups SSTables by time bucket, ideal for time-series data with TTL because whole files expire and are deleted without rewriting ([[time-series-dbs]]). **FIFO compaction** simply drops oldest files, for caches and logs. **Hybrid** schemes use tiering at the top levels and leveling at the bottom, which is what many modern engines do." },
        { t: "h", text: "A tiny leveled-compaction example" },
        { t: "p", text: "Suppose L0 flushes produce 64 MB files and L1 holds 640 MB, with a size ratio of 10. Four L0 files totalling 256 MB hit the trigger. The engine picks them plus all overlapping L1 files (say 300 MB), merge-sorts the 556 MB, and writes new non-overlapping L1 files. Data that overwrote older values collapses. When L1 exceeds 640 MB, one L1 file at a time is merged into the overlapping part of L2 (6.4 GB), and so on. Because the next level is 10x bigger, each file typically merges with about 10 files below, which is where the roughly 10x-per-level write amplification comes from." },
        { t: "callout", kind: "warn", title: "Tombstones and deletes", text: "Deleting in an LSM writes a tombstone, not a removal. The data and the tombstone must both survive until compaction merges them together at the bottom level, and in Cassandra, until after gc_grace_seconds so that replicas that missed the delete cannot resurrect the data during repair. Workloads that delete or overwrite heavily, and queue-like patterns, can leave read paths scanning past masses of tombstones. This is a classic production incident." }
      ]
    },
    {
      id: "amplification",
      title: "The three amplification costs",
      blocks: [
        { t: "p", text: "Every engine design pays in three currencies. You cannot minimise all three, which is the real content of the B-tree vs LSM debate (this is often framed as the RUM conjecture: reads, updates, memory/space)." },
        { t: "list", items: [
          "**Write amplification (WA):** bytes written to storage per byte of user data. Drives SSD wear and caps write throughput.",
          "**Read amplification (RA):** I/Os or bytes read per logical read. For a B-tree: tree depth. For an LSM: files checked, mitigated by bloom filters.",
          "**Space amplification (SA):** bytes on disk per byte of live data. Dead versions, tombstones, B-tree page slack (fill factor), and compaction headroom all inflate it."
        ] },
        { t: "table", head: ["", "B-tree", "LSM, size-tiered", "LSM, leveled"], rows: [
          ["Write amplification", "High for small updates (whole page plus WAL, often tens of x)", "Low (a handful of x)", "Highest of the three for sustained writes (about 10x per level, tens overall)"],
          ["Read amplification (point)", "Low: depth 3-4 pages, predictable", "Medium: many overlapping files, bloom filters help", "Low to medium: one file per level, bloom filters help"],
          ["Range scans", "Excellent: linked leaves", "Poor to medium: merge many files", "Good: few overlapping files"],
          ["Space amplification", "Medium: pages about 50-70 percent full, fragmentation", "High: up to about 2x during compaction", "Low: about 1.1x"],
          ["Write latency", "Steady, but random I/O on checkpoint", "Very low (append), with stalls if compaction falls behind", "Low, with write stalls under pressure"],
          ["Predictability", "High", "Compaction spikes", "Compaction spikes, more steady I/O"]
        ], caption: "Qualitative comparison. Numbers vary heavily with workload and tuning; benchmark your own." },
        { t: "calc", title: "Illustrative write amplification", lines: [
          { label: "B-tree: user updates a 100 B row in an 8 KB page", expr: "8192 / 100 plus WAL record", result: "about 80x for the page, if flushed each time" },
          { label: "B-tree reality: many updates to the same hot page are batched in the buffer pool before flush", expr: "amortised", result: "often much lower for hot pages" },
          { label: "Leveled LSM with 5 levels, ratio 10", expr: "up to about 10 per level", result: "tens of x in the worst case" },
          { label: "Size-tiered LSM with 4 tiers", expr: "each byte rewritten about once per tier", result: "about 4 to 8x" }
        ], note: "Do not quote any of these as universal. They show why neither engine \"wins\" on write cost: it depends on update size, locality and compaction policy. LSMs shine when writes are small, random and spread widely, because B-trees then dirty a distinct page per write." },
        { t: "callout", kind: "sde2", title: "Write stalls", text: "If writes arrive faster than compaction can merge, SSTables pile up in L0 and the engine must throttle or stop accepting writes (RocksDB has slowdown and stop triggers). The symptom is sudden latency cliffs under sustained load. Capacity-plan for compaction I/O, not just for the foreground write rate." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs: choosing between them",
      blocks: [
        { t: "compare", title: "B-tree engine vs LSM engine", items: [
          { name: "B-tree (InnoDB, PostgreSQL, SQL Server)", pros: ["Predictable low-latency point reads and range scans", "Mature transactional behaviour and locking", "Each key lives in exactly one place, which makes locking ranges simple", "Lower space overhead, no compaction storms"], cons: ["Random I/O on writes, whole-page rewrites", "Fragmentation and page splits over time", "Write amplification on small updates"], useWhen: "OLTP with a balanced or read-heavy mix, rich secondary indexes, strong transactional needs." },
          { name: "LSM-tree (RocksDB, Cassandra, HBase)", pros: ["Excellent sustained write throughput", "Sequential I/O friendly to disks and SSDs, good compression since files are immutable and sorted", "Cheap snapshots because files never change"], cons: ["Read amplification and tail latency from compaction", "Write stalls and tombstone problems", "Extra tuning knobs; space overhead during compaction"], useWhen: "Ingest-heavy workloads: logs, events, time series, messaging, key-value stores that must absorb writes." }
        ] },
        { t: "list", items: [
          "**Compression:** immutable sorted files compress very well (prefix compression, LZ4 or Zstd per block). B-tree pages are updated in place, so compression is harder; many B-tree engines offer it with caveats.",
          "**Transactions:** B-trees pair naturally with locking and MVCC ([[isolation-levels-mvcc]]). LSMs can support transactions too (CockroachDB and TiKV do, on top of RocksDB or Pebble), but the engine alone offers atomic batches and snapshots, with isolation added above it.",
          "**Secondary indexes:** in an LSM an index update is just another blind write, with no read-modify-write. That is a notable advantage for write-heavy data with many indexes. (MyRocks, RocksDB under MySQL, was built by Facebook mainly to save space and write volume compared with InnoDB.)",
          "**SSD wear:** lower write amplification extends drive life. Hardware choice and the engine interact.",
          "**Hybrid options exist:** MySQL's MyRocks (RocksDB under MySQL), MongoDB's WiredTiger (B-tree by default, LSM supported historically), and Facebook's use of RocksDB as the base of several stores."
        ] },
        { t: "callout", kind: "tip", title: "A decision rule that works", text: "Default to a B-tree engine (any mainstream relational database). Reach for an LSM-based store when profiling shows write throughput or write volume as the bottleneck, when data is naturally append-heavy with expiry, or when the system is a partitioned key-value or wide-column store ([[nosql-types]])." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**PostgreSQL:** heap plus B-tree indexes, WAL with periodic full-page images, background checkpointer and VACUUM for dead versions.",
          "**MySQL InnoDB:** clustered B+tree, redo log, doublewrite buffer, buffer pool with LRU variant.",
          "**SQLite:** B-tree file with either a rollback journal or a WAL mode; the engine inside every phone.",
          "**Bigtable and HBase:** memtable plus SSTables on a distributed file system, with compactions; the Bigtable paper introduced the SSTable vocabulary used everywhere now.",
          "**Cassandra and ScyllaDB:** memtable, commit log, SSTables, STCS by default, LCS and TWCS available; each node is an LSM engine and replication spreads data across nodes ([[replication]]).",
          "**RocksDB:** a Facebook fork of Google's LevelDB, embedded as the storage layer of many systems, including TiKV, and used by Kafka Streams state stores and Flink state backends. CockroachDB moved to its own LSM engine, Pebble.",
          "**Lucene / Elasticsearch:** a segment-based design with the same flavour: immutable segments written once and merged in the background ([[search-engines]]).",
          "**Kafka:** a segmented append-only log, which is the pure append half of the idea without sorting."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"A B-tree engine, like InnoDB or PostgreSQL, keeps data in fixed pages updated in place, with a WAL for crash safety. Point reads and ranges are fast and predictable, but small random writes dirty whole pages. An LSM engine, like RocksDB or Cassandra, appends writes to a WAL and a memtable, flushes sorted immutable SSTables, and compacts them in the background. Writes are sequential and fast, reads may check several files, reduced by bloom filters, and I pay in compaction I/O and space. I pick B-tree for general OLTP, and LSM when the workload is write-heavy, append-like, or a partitioned key-value store.\"" },
        { t: "p", text: "This topic matters most when the interviewer asks \"why did you choose Cassandra here?\" or \"why is that write path so fast?\" For example: a chat system with 200k writes/s, a metrics store, an activity feed, a message queue's metadata. In those designs, say that the engine is LSM based, that you partition by key, and name the compaction strategy you would pick: time-window for TTL'd time series, leveled if read latency matters." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"What happens on a crash in each?\"** Replay the WAL. B-tree: redo against pages, then deal with uncommitted work (InnoDB rolls it back with undo records; PostgreSQL just treats it as invisible). LSM: rebuild the memtable from the WAL; SSTables are immutable so they are never half-written.",
          "**\"How do you delete in an LSM?\"** Tombstones, removed in compaction, with gc_grace in Cassandra.",
          "**\"Why do bloom filters not help range scans?\"** They answer point membership only.",
          "**\"What is write amplification and why do SSDs care?\"** Bytes written over bytes the app wrote; flash has finite erase cycles.",
          "**\"Can an LSM be ACID?\"** Yes, with transactions layered above (CockroachDB, TiKV); the engine gives atomic batches and snapshots."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**\"LSM is faster\" as a slogan.** It is faster for ingest, often slower for reads and always dependent on compaction health. Benchmarks that ignore compaction debt flatter LSMs.",
          "**Ignoring write stalls.** Provision disk bandwidth for compaction, and alert on pending compaction bytes and L0 file count.",
          "**Delete-heavy or queue-like workloads on an LSM.** Tombstone accumulation degrades scans. Use TTL with time-window compaction or a different store.",
          "**Random UUID keys on a B-tree.** Page splits and poor cache locality; use time-ordered ids ([[id-generation]]).",
          "**Forgetting fsync semantics.** Durability depends on the WAL being flushed; async commit modes trade it for latency. Know what your setting promises.",
          "**Sizing only for live data.** Space amplification means you need headroom: up to about 2x for size-tiered compaction, VACUUM and bloat for PostgreSQL.",
          "**Assuming SSDs make this irrelevant.** Sequential writes still win on SSDs because of erase-block behaviour and write amplification in the flash translation layer."
        ] }
      ]
    }
  ],
  takeaways: [
    "B-tree engines update fixed-size pages in place and rely on a WAL for crash safety; reads are predictable, but small writes cause whole-page rewrites.",
    "LSM engines append to a WAL and memtable, flush immutable sorted SSTables, and merge them in the background with compaction.",
    "LSM point reads check the memtable and then SSTables newest to oldest; per-file bloom filters (about 10 bits per key for roughly 1 percent false positives) skip files that cannot contain the key.",
    "Size-tiered compaction gives low write amplification but high read and space amplification; leveled compaction gives low read and space amplification at the cost of heavy rewriting.",
    "Tombstones make deletes lazy; delete-heavy workloads can slow reads until compaction catches up.",
    "The three costs are write, read and space amplification, and no engine minimises all of them.",
    "Default to B-tree engines for general OLTP; choose LSM for write-heavy, append-like or partitioned key-value workloads."
  ],
  interviewQuestions: [
    { q: "Walk through what happens when a write reaches a Cassandra node, and what happens when it is read back.", level: "SDE-2", hint: "Commit log, memtable, SSTable, then bloom filters on the read.", answer: ["Write: append to commit log (durability), insert into memtable, acknowledge.", "Memtable flush produces an immutable SSTable with index and bloom filter; the commit log segment is released.", "Read: check memtable, then candidate SSTables; bloom filters skip files that cannot contain the partition; merge results by timestamp.", "Compaction (size-tiered, leveled or time-window) merges SSTables in the background.", "Deletes are tombstones kept until gc_grace_seconds passes."] },
    { q: "Why can an LSM-tree sustain higher write throughput than a B-tree, and what is the catch?", level: "SDE-2", hint: "Sequential vs random I/O, and who pays later.", answer: ["Writes become sequential appends to a log and an in-memory table; no random page updates on the write path.", "Immutable files compress well and avoid torn pages.", "The cost moves to compaction I/O, read amplification, space amplification and write stalls.", "Leveled compaction can rewrite each byte tens of times, so sustained rate is bounded by compaction bandwidth.", "B-trees can win when updates are hot-spot and cache well."] },
    { q: "How would you choose a storage engine for (a) a payments ledger, (b) a time-series metrics store with 30-day retention, (c) a social graph edge store?", level: "SDE-2", hint: "Map each workload to its dominant operation.", answer: ["Ledger: B-tree relational engine, strong transactions, constraints, moderate write rate.", "Metrics: LSM with time-window compaction so expired files drop whole; high ingest.", "Edge store: could be either; if write-heavy at huge scale, an LSM-based key-value store (RocksDB-like) partitioned by source id; if modest scale, MySQL/InnoDB.", "State the access pattern and name the trade you accept."] },
    { q: "What is a bloom filter doing in an LSM engine and what are its limits?", level: "SDE-2", hint: "False positives allowed, false negatives never.", answer: ["Per-SSTable bit array with k hashes, answers \"definitely not here\" or \"maybe here\".", "Turns absent-key lookups from N file reads into about N times the false-positive rate.", "Costs memory, roughly 10 bits per key for about 1 percent false positives.", "Useless for range scans, and less useful when most lookups hit.", "Link: [[probabilistic-structures]]."] }
  ],
  quiz: [
    { q: "A service ingests 300k small writes per second into Cassandra and sometimes reads by key. Writes are fast, but reads for keys that do not exist are slow. What most directly speeds those reads?", options: ["Bloom filters on each SSTable, which let the engine skip files that cannot contain the key", "Switching the memtable to a hash map", "Increasing the WAL size", "Converting SSTables to B-tree pages"], answer: 0, explain: "A missing key forces a check of every candidate SSTable. Bloom filters answer \"definitely absent\" for most files without disk I/O. The WAL and memtable structure are on the write path, and SSTables are immutable sorted files, not B-tree pages." },
    { q: "Which compaction strategy best fits a write-heavy time-series workload with 7-day TTL in Cassandra?", options: ["Leveled compaction, to minimise space amplification", "Time-window compaction, so whole expired files can be dropped without rewriting", "Never compact, to avoid write amplification", "Size-tiered compaction with a TTL of zero"], answer: 1, explain: "Time-series data arrives ordered and expires together. Time-window compaction groups SSTables by time bucket, so an expired bucket is deleted as a whole file. Leveled compaction would rewrite data pointlessly, and never compacting makes reads degrade without bound." },
    { q: "Why does an InnoDB-style B-tree engine need both a redo log and a doublewrite mechanism?", options: ["To store two copies of the data for replication", "To speed up range scans", "The log makes commits durable cheaply and sequentially, and the doublewrite protects against pages torn by a crash mid-write", "Because B-trees cannot recover from crashes without them"], answer: 2, explain: "The WAL or redo log makes a commit durable with one sequential write while page flushes are deferred. Page writes are larger than the disk's atomic unit, so a crash can leave a half-written page; doublewrite (or full-page images in PostgreSQL) gives recovery a clean copy to start from." },
    { q: "A queue-like table in an LSM store has items inserted and deleted constantly. Latency for listing the oldest items climbs over hours. Most likely cause?", options: ["Bloom filters have a rising false-positive rate", "Memtable flushes have stopped", "The WAL is too large", "Tombstones for deleted items accumulate, so scans must skip over them until compaction removes them"], answer: 3, explain: "Deletes are tombstones. A scan for the oldest live items must read past all the tombstones that precede them, and they persist until compaction merges them with the data they shadow. This is the classic queue anti-pattern in Cassandra-style stores." },
    { q: "Compared with leveled compaction, size-tiered compaction typically has:", options: ["Higher write amplification and lower space amplification", "Lower write amplification and higher space and read amplification", "The same amplification but simpler code", "Lower read and write amplification but needs more memory"], answer: 1, explain: "Tiering merges similar-sized files less often, so each byte is rewritten fewer times, but overlapping files make reads touch more of them and a merge needs room for old and new files. Leveling reverses this trade." },
    { q: "You must pick an engine for a general-purpose relational OLTP database with many secondary indexes and range queries, moderate write rate. Best default?", options: ["LSM-tree with leveled compaction, because writes are always faster", "An append-only log with no index", "B-tree engine, because predictable reads, ranges and mature transactions fit the workload", "A hash table on disk"], answer: 2, explain: "Moderate writes do not justify LSM trade-offs. B-tree engines give low, predictable read latency and efficient range scans with mature transactional support. LSM wins when write throughput or ingest volume is the bottleneck." }
  ],
  flashcards: [
    { front: "LSM-tree in one sentence", back: "Buffer writes in a sorted in-memory memtable (with a WAL), flush to immutable sorted SSTables, and merge them in the background via compaction." },
    { front: "SSTable", back: "Sorted String Table: an immutable file of key-sorted entries with a sparse index and usually a bloom filter." },
    { front: "Memtable", back: "The in-memory sorted structure receiving recent writes in an LSM engine, flushed to an SSTable when full." },
    { front: "Why does an LSM need a WAL?", back: "The memtable lives in RAM; the WAL lets it be rebuilt after a crash." },
    { front: "Write amplification", back: "Bytes physically written to storage divided by bytes the application wrote. Compaction (LSM) and whole-page rewrites (B-tree) both create it." },
    { front: "Size-tiered vs leveled compaction", back: "Size-tiered: lower write amp, higher read and space amp. Leveled: non-overlapping files per level, low read and space amp, high write amp." },
    { front: "Tombstone", back: "A marker written on delete in an LSM; the data disappears only when compaction merges the tombstone with the older entries." },
    { front: "Bloom filter in an LSM", back: "Per-SSTable probabilistic set that says definitely-not-present or maybe-present; skips most files on lookups. About 10 bits per key gives about 1 percent false positives." },
    { front: "Why B-trees need a WAL", back: "In-place page updates, especially splits touching several pages, can be interrupted by a crash; replaying the log restores a consistent tree." },
    { front: "Copy-on-write B-tree", back: "Never modify pages in place; write new pages along the path to the root and atomically swap the root (LMDB, BoltDB). No WAL needed, cheap snapshots." },
    { front: "Which popular databases use LSM engines?", back: "Cassandra, ScyllaDB, HBase, Bigtable, RocksDB-based systems such as TiKV, and CockroachDB (Pebble)." }
  ],
  resources: [
    { title: "Designing Data-Intensive Applications, chapter 3", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "The clearest narrative comparison of LSM-trees and B-trees, including WAL and SSTables.", free: false },
    { title: "Bigtable: A Distributed Storage System for Structured Data", url: "https://www.usenix.org/legacy/event/osdi06/tech/chang/chang.pdf", type: "paper", author: "Chang et al.", why: "Introduced the memtable plus SSTable vocabulary that Cassandra, HBase and RocksDB inherit.", free: true },
    { title: "The Log-Structured Merge-Tree (LSM-Tree)", url: "https://www.cs.umb.edu/~poneil/lsmtree.pdf", type: "paper", author: "O'Neil et al.", why: "The original 1996 paper; read the introduction to see the problem it set out to solve.", free: true },
    { title: "RocksDB Overview", url: "https://github.com/facebook/rocksdb/wiki/RocksDB-Overview", type: "docs", author: "RocksDB team", why: "A practical tour of memtables, SSTables and the knobs of a production LSM engine.", free: true },
    { title: "RocksDB Leveled Compaction", url: "https://github.com/facebook/rocksdb/wiki/Leveled-Compaction", type: "docs", author: "RocksDB team", why: "Exactly how level sizing, triggers and write stalls work, with the 10x multiplier.", free: true },
    { title: "PostgreSQL: Write-Ahead Logging", url: "https://www.postgresql.org/docs/current/wal-intro.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Concise statement of why in-place page updates need a log, from the B-tree side.", free: true }
  ],
  viz: ["lsm-vs-btree"]
});
