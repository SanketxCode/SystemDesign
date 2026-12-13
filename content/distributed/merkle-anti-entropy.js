SDH.addTopic({
  id: 'merkle-anti-entropy',
  track: 'distributed',
  kind: 'concept',
  title: 'Merkle Trees & Anti-Entropy',
  subtitle: 'Find the one differing record among a billion by comparing a handful of hashes.',
  level: 3,
  minutes: 25,
  importance: 1,
  tags: ['merkle-tree', 'anti-entropy', 'repair', 'dynamo', 'cassandra', 'hashing'],
  prereqs: ['replication', 'gossip-protocol'],
  related: ['quorums', 'consistent-hashing', 'consistency-models', 'crdts', 'replication-lag-patterns', 'probabilistic-structures'],
  summary: 'Replicas that accept writes independently drift apart: nodes crash, hints expire, messages are lost. Anti-entropy is the background process that detects and fixes this drift. A Merkle (hash) tree lets two replicas find exactly which key ranges differ by exchanging a few hashes top-down, instead of comparing or shipping all data.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: two copies of a very long book',
      blocks: [
        { t: 'p', text: "Two libraries each hold a copy of a 1,000-page encyclopedia, and a rumor says one of them has a typo somewhere. You could photocopy every page and read them side by side, which is slow and expensive. Or you could do something smarter: both librarians write a single checksum for the whole book. If the checksums match, you are done. If not, each writes one checksum per volume, and you compare those. Say volume 7 differs. Now compare chapter checksums within volume 7, then page checksums within the bad chapter. In about four rounds of comparing a handful of numbers you have found the one differing page, and you only photocopy that page." },
        { t: 'p', text: "That is a **Merkle tree** (a hash tree, invented by Ralph Merkle in 1979): a tree where every leaf is the hash of a chunk of data, and every internal node is the hash of its children. The root is a fingerprint of everything below it. Two datasets with the same root are identical (with overwhelming probability); two with different roots differ somewhere, and the tree tells you where in logarithmic steps." },
        { t: 'h', text: 'The problem: replicas drift' },
        { t: 'p', text: "In a leaderless, highly available store in the style of Amazon Dynamo (Cassandra, Riak, Voldemort), a write goes to several replicas and succeeds once a quorum acknowledges ([[quorums]]). The remaining replicas may miss it: one was down for a reboot, a message was dropped, a hinted handoff expired before the node came back. Over weeks, the replicas of a key range accumulate small differences. Reads that happen to touch the stale replica repair it (**read repair**), but data that is never read stays stale, and a replica that has been stale long enough is a durability risk: lose the other two copies and the update is gone." },
        { t: 'p', text: "The process that continuously reduces such differences is called **anti-entropy** (entropy here means disorder between replicas). The question is how to implement it. Comparing every key with its replicas would read and ship terabytes. The goal is a protocol whose cost is proportional to the **number of differences**, not the size of the data." },
        { t: 'callout', kind: 'note', title: 'Three layers of replica repair in Dynamo-style systems', text: "1) **Hinted handoff**: when a replica is down, a neighbour stores the write as a hint and replays it when the node returns. Fast, but lossy if the outage is long. 2) **Read repair**: a read compares replica responses and fixes stale ones. Opportunistic, only for hot data. 3) **Anti-entropy with Merkle trees**: scheduled background comparison that guarantees convergence even for data nobody reads. Each layer exists because the previous one has holes." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: hash tree, then descend',
      blocks: [
        { t: 'h', text: 'Building the tree' },
        { t: 'steps', items: [
          { title: 'Partition the key space', text: 'Divide the key range the replicas share into a fixed number of contiguous buckets (for example 2^15). The partitioning must be identical on both replicas so leaf i means the same keys everywhere.' },
          { title: 'Hash each bucket', text: 'The leaf hash covers every key and value (and tombstone or timestamp) in the bucket, fed to the hash in a deterministic order, such as sorted by key.' },
          { title: 'Hash upwards', text: 'Each parent is the hash of the concatenation of its children hashes. Continue until a single root remains.' }
        ] },
        { t: 'h', text: 'A tiny worked example' },
        { t: 'p', text: "Four records on each of two replicas, one leaf per record to keep it small. Replica A holds k3=cat, replica B missed that update and holds k3=cow. (Hashes below are the first 6 hex digits of real SHA-256 values.)" },
        { t: 'table', head: ['Node', 'Replica A', 'Replica B', 'Same?'], rows: [
          ['Leaf L1: h("k1=apple")', '31a5e7', '31a5e7', 'yes'],
          ['Leaf L2: h("k2=bat")', 'aa748b', 'aa748b', 'yes'],
          ['Leaf L3: h("k3=...")', 'a9a706 (cat)', 'd30151 (cow)', 'NO'],
          ['Leaf L4: h("k4=dog")', 'fd19ab', 'fd19ab', 'yes'],
          ['Left parent h(L1+L2)', 'e2ea7f', 'e2ea7f', 'yes'],
          ['Right parent h(L3+L4)', 'ef8e43', 'd4873e', 'NO'],
          ['Root h(left+right)', '9e2404', 'c3e557', 'NO']
        ], caption: 'One differing record changes exactly the hashes on its path to the root, and nothing else.' },
        { t: 'diagram', dir: 'TB', caption: 'Replica A and B trees. Only the path through L3 differs, so the comparison goes root, right parent, L3 and never touches the left subtree.', nodes: [
          { id: 'root', label: 'Root 9e2404 vs c3e557', kind: 'service', sub: 'differs' },
          { id: 'l', label: 'Left e2ea7f = e2ea7f', kind: 'db', sub: 'equal: skip' },
          { id: 'r', label: 'Right ef8e43 vs d4873e', kind: 'worker', sub: 'differs' },
          { id: 'l3', label: 'L3 a9a706 vs d30151', kind: 'worker', sub: 'differs: sync k3' },
          { id: 'l4', label: 'L4 fd19ab = fd19ab', kind: 'db', sub: 'equal' }
        ], edges: [
          { from: 'root', to: 'l', label: 'child' },
          { from: 'root', to: 'r', label: 'child' },
          { from: 'r', to: 'l3', label: 'child' },
          { from: 'r', to: 'l4', label: 'child' }
        ] },
        { t: 'h', text: 'Comparing by descent' },
        { t: 'sequence', caption: 'Top-down reconciliation of the two replicas above. Total hashes exchanged: 1 + 2 + 2 = 5 instead of shipping all four records.', actors: [{ id: 'a', label: 'Replica A' }, { id: 'b', label: 'Replica B' }], steps: [
          { from: 'a', to: 'b', text: 'root = 9e2404' },
          { from: 'b', to: 'a', text: 'root = c3e557: differs. Send children', note: 'if equal, stop: replicas already agree' },
          { from: 'a', to: 'b', text: 'left = e2ea7f, right = ef8e43' },
          { from: 'b', to: 'a', text: 'left matches. right differs (d4873e). Send leaves under right' },
          { from: 'a', to: 'b', text: 'L3 = a9a706, L4 = fd19ab' },
          { from: 'b', to: 'a', text: 'L3 differs: exchange records for that bucket; reconcile by timestamp or version' }
        ] },
        { t: 'p', text: "The cost scales with tree height times the number of differing paths. With 2^20 (about a million) leaves, one differing leaf costs about 20 levels x 2 child hashes = 40 hash comparisons, roughly 1.3 KB of hashes at 32 bytes each. If a thousand leaves differ, the work is about a thousand paths, still logarithmic per path and far below the size of the data." },
        { t: 'h', text: 'Resolving a differing bucket' },
        { t: 'p', text: "Reaching a differing leaf means 'some key in this key range differs'. The replicas then exchange the actual records of that bucket and reconcile each key. How they reconcile is a policy choice: highest timestamp wins (last-write-wins), vector clocks with siblings returned to the application ([[time-and-clocks]]), or a CRDT merge ([[crdts]]). The tree finds **where**; the conflict-resolution rule decides **what**." },
        { t: 'h', text: 'Merkle proofs: why the same structure is used for auditing' },
        { t: 'p', text: "Because each node commits to everything below it, you can prove that one item belongs to a dataset by giving the item plus the **sibling hashes along its path to the root**: about log2 N hashes. The verifier recomputes the path and checks that it ends at the trusted root. This is exactly how Bitcoin light clients verify that a transaction is in a block, and how Certificate Transparency logs prove a certificate is in the log, without downloading everything." }
      ]
    },
    {
      id: 'variants',
      title: 'Variants and where the idea shows up',
      blocks: [
        { t: 'table', head: ['System', 'How it uses hash trees', 'Purpose'], rows: [
          ['Amazon Dynamo (paper)', 'Each node keeps a Merkle tree per key range (virtual node) it hosts. Two nodes sharing a range exchange roots, then descend.', 'Background anti-entropy between replicas. Weakness noted in the paper: ranges change on join and leave, forcing tree recomputation.'],
          ['Apache Cassandra', '`nodetool repair`: replicas build trees during a validation compaction, then compare and stream differing ranges.', 'Fix divergence; required regularly so that tombstones are not purged before every replica has seen them.'],
          ['Riak', 'Active Anti-Entropy keeps persistent hash trees updated as writes arrive, rather than rebuilt per repair.', 'Cheaper, continuous comparison, at the cost of maintaining the trees.'],
          ['Git', 'Every blob, tree and commit is addressed by the hash of its content; a commit hash covers the entire history before it.', 'Cheap diffing: identical subtree hash means skip the whole directory. Not exactly a Merkle tree for replicas, but the same principle (a Merkle DAG).'],
          ['Bitcoin and other blockchains', 'Each block header contains the Merkle root of its transactions.', 'Tamper evidence and compact inclusion proofs for light clients.'],
          ['Certificate Transparency', 'Append-only Merkle log of certificates with consistency and inclusion proofs.', 'Public auditability of certificate issuance.'],
          ['ZFS, Btrfs, IPFS, Docker image layers', 'Checksums in a tree or DAG of content-addressed objects.', 'End-to-end integrity and deduplication.']
        ], caption: 'Facts hedged to public descriptions. Many other systems (for example object stores) use checksum trees internally.' },
        { t: 'compare', title: 'Ways to find replica differences', items: [
          { name: 'Full comparison', pros: ['Simplest to implement.', 'No auxiliary structures.'], cons: ['Reads and ships all data: cost proportional to dataset size even if nothing differs.'], useWhen: 'Small datasets only.' },
          { name: 'Merkle tree comparison', pros: ['Cost proportional to number of differing ranges times log N.', 'Small network footprint; finds nothing quickly when replicas agree.'], cons: ['Computing leaf hashes needs a pass over all data (I/O heavy) unless the tree is maintained incrementally.', 'Tree resolution limits precision: one differing key can cause a whole bucket to be streamed.', 'Key range changes invalidate trees.'], useWhen: 'Large replicated stores with sparse differences (Dynamo family).' },
          { name: 'Log shipping or version vectors per key', pros: ['Exact and incremental; no scan.'], cons: ['Needs per-key metadata and retention of change logs; falls back to full sync if the log is trimmed.'], useWhen: 'Systems with a single ordered log (leader-based replication, see [[replication]]).' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Alternative: set reconciliation', text: "When replicas differ by only a handful of items, probabilistic set-reconciliation sketches (for example invertible Bloom lookup tables, related to [[probabilistic-structures]]) can find the differences in one round with cost proportional to the number of differences, with no tree walk. They are used in some peer-to-peer and blockchain relay protocols. They are less common in databases, where trees are well understood and handle large differences gracefully." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: what repair costs',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Building trees is expensive.** Computing leaf hashes requires reading every record on both replicas: a full pass of disk I/O plus CPU for hashing. In Cassandra this is the *validation compaction* of a repair, and running it on a busy cluster competes with production traffic. The Dynamo authors note the tree maintenance cost; Riak's active anti-entropy amortises it by updating trees incrementally on writes.",
          "**Resolution is bounded.** Trees have a fixed depth for memory reasons. With about 32,000 leaves (a typical order of magnitude for Cassandra repair trees, depth 15) and a node holding a billion partitions, each leaf covers around 30,000 partitions. One missing row therefore causes about 30,000 partitions to be streamed. This **over-streaming** is a well known repair cost. Repairing smaller token subranges, which gives each subrange its own tree, reduces it.",
          "**Both replicas must hash the same thing.** Differences in compaction state, tombstone handling or serialisation can make equal data hash differently, producing endless false diffs. The leaf hash must be computed over a canonical form.",
          "**Data is a moving target.** If writes arrive while trees are built, the trees reflect different instants and may report differences that are really just in-flight writes. Repair is a best-effort snapshot; the next run catches the rest.",
          "**Topology changes invalidate trees.** Adding or removing a node moves ranges (see [[consistent-hashing]]); trees for affected ranges must be rebuilt."
        ] },
        { t: 'calc', title: 'Back-of-envelope: repairing one Cassandra-style range', lines: [
          { label: 'Records in range on each replica', expr: '1 billion', result: '1e9' },
          { label: 'Average record size', expr: '1 KB', result: '1 KB' },
          { label: 'Data per replica', expr: '1e9 x 1 KB', result: '~1 TB' },
          { label: 'Tree leaves', expr: '2^15', result: '32,768' },
          { label: 'Records per leaf', expr: '1e9 / 32,768', result: '~30,500' },
          { label: 'Data per leaf', expr: '30,500 x 1 KB', result: '~30 MB' },
          { label: 'Hashes exchanged to find one differing leaf', expr: '15 levels x 2 child hashes x 32 B', result: '~1 KB' },
          { label: 'Data streamed for one lost write', expr: 'one leaf of 30 MB (not 1 TB)', result: '~30 MB' },
          { label: 'Disk read to build the tree', expr: 'full scan of 1 TB at, say, 200 MB/s', result: '~1.4 hours' }
        ], note: "Numbers are illustrative. The shape matters: network cost of finding differences is negligible, the streaming cost is bounded by bucket size, and the dominant cost is the scan that builds the tree. This is why repair is scheduled off-peak and why systems seek incremental or per-write tree maintenance." },
        { t: 'callout', kind: 'warn', title: 'Repair is a correctness requirement, not a nicety', text: "Deletes are stored as tombstones that are purged after a grace period (`gc_grace_seconds`, default 10 days in Cassandra). If a replica missed the delete and no repair reaches it before the tombstone is purged elsewhere, the stale value re-propagates as if it were new: the **zombie** or resurrected-delete problem. The standard rule is to complete a full repair of every range within the grace period." }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'h', text: 'Cassandra repair, step by step' },
        { t: 'steps', items: [
          { title: 'Coordinator picks ranges', text: 'An operator (or a scheduler such as Reaper, or Cassandra incremental repair features) starts a repair for a token range with its replicas.' },
          { title: 'Validation: build trees', text: 'Each replica scans the range and builds a Merkle tree of row hashes, a heavy read pass.' },
          { title: 'Compare', text: 'Trees are sent to the repair coordinator or to peers, which find out-of-sync sub-ranges by descending from the roots.' },
          { title: 'Stream', text: 'Replicas stream the differing sub-ranges to each other, and normal reconciliation (latest write timestamp wins per cell) applies.' }
        ] },
        { t: 'p', text: "Incremental repair (tracking which SSTables have already been repaired) cuts the scan down to new data. Because repairs are heavy, many operators lean on the cheaper layers: hinted handoff for short outages, read repair for hot data, and a scheduled repair for the rest." },
        { t: 'h', text: 'Dynamo and the gossip connection' },
        { t: 'p', text: "In the Dynamo paper, gossip ([[gossip-protocol]]) spreads membership, while Merkle trees reconcile data. They are the same family of idea (epidemic anti-entropy) applied at two levels: gossip reconciles the **small metadata table** by exchanging digests, while Merkle trees reconcile the **huge data set** by exchanging hash trees. Whenever the thing to reconcile is too big for a digest per item, a tree makes the digest hierarchical." },
        { t: 'h', text: 'Outside databases' },
        { t: 'list', ordered: false, items: [
          "**Git:** `git fetch` compares commit hashes; if the tip is the same, nothing moves. Because trees and blobs are content-addressed, unchanged directories share an object and are never re-sent.",
          "**Blockchains:** a block's header commits to a Merkle root of its transactions, so light clients can verify inclusion with a log-sized proof.",
          "**File sync and backup tools** (rsync-style block checksums, content-defined chunking in backup systems) use similar hierarchical hashing to transfer only changed chunks.",
          "**Object stores and file systems** such as ZFS verify integrity with checksum trees so silent corruption is detected on read."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Merkle trees are an advanced topic with low frequency, but they are a strong differentiator in questions about a highly available key-value store ('design Dynamo', 'design a distributed cache with replication'), a blockchain or file-sync system, or any question that asks how replicas converge **without a leader**." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A Merkle tree hashes data buckets at the leaves and hashes children into parents up to a single root. Two replicas compare roots; if equal they are in sync, if not they compare children and descend only into subtrees whose hashes differ, finding the differing key ranges in O(log N) hash exchanges and then streaming only those ranges. Dynamo-style stores use it for background anti-entropy repair, complementing hinted handoff and read repair. Its cost is building the tree, which needs a scan, and bucket granularity which can over-stream." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'Why not just compare timestamps or version numbers?'** You would need to scan and exchange per-key metadata, cost proportional to the data. The tree prunes whole equal subtrees.",
          "**'What if only one key differs among a billion?'** About 2 x log2(leaves) hashes to find the leaf bucket, then stream that bucket. Bucket size sets the over-streaming.",
          "**'How do you keep trees up to date?'** Rebuild periodically (Cassandra validation), or update incrementally on each write and persist (Riak AAE) at the price of extra write cost.",
          "**'What happens when nodes join or leave?'** Ranges change, so the affected trees are rebuilt; this is a known drawback in the Dynamo paper.",
          "**'How does this relate to read repair?'** Read repair is opportunistic and per key; Merkle repair is exhaustive and scheduled. You want both. See [[consistency-models]] for what eventual consistency promises."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Placing Merkle trees within the three repair layers, explaining why cost is driven by the number of differences rather than the data size, and being honest about the real expense: building the tree needs a full scan, and bucket resolution causes over-streaming. Mentioning the tombstone grace period shows operational depth." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Never running repair.** Everything looks fine until a node is replaced or a tombstone is purged and deleted data comes back. Schedule repairs inside the tombstone grace period.",
          "**Running repair on a hot cluster at peak.** The validation scan competes with user traffic. Throttle, repair subranges, or run off-peak.",
          "**Hash instability.** Hashing data in non-canonical order or including node-local metadata creates permanent false differences. Hash sorted keys with their versions only.",
          "**Assuming equal root means equal forever.** The root describes one instant. Writes arriving mid-build cause temporary diffs; accept some noise.",
          "**Using a non-cryptographic hash where an adversary exists.** For replica repair among your own nodes, a fast hash is fine. For audit logs, blockchains or anything where a party could forge data, use a collision-resistant hash such as SHA-256.",
          "**Believing repair resolves semantic conflicts.** The tree finds that two replicas differ. If both accepted conflicting writes, you still need a resolution policy: last-write-wins loses updates silently, siblings push the choice to the application, CRDTs ([[crdts]]) merge automatically.",
          "**Too coarse a tree for a huge range.** Large ranges with few leaves lead to massive over-streaming. Split the range into subranges so each gets a dedicated tree."
        ] }
      ]
    }
  ],
  takeaways: [
    "Anti-entropy is the background process that makes diverged replicas converge; Merkle trees make it cost proportional to the differences rather than the data size.",
    "A Merkle tree hashes buckets at leaves and children into parents; equal roots mean equal data, and unequal hashes tell you which subtree to descend.",
    "Finding one differing bucket among N costs O(log N) hash comparisons; the real cost is the scan needed to build the tree and the streaming of whole buckets.",
    "Dynamo-style stores layer hinted handoff (short outages), read repair (hot data) and Merkle-based repair (everything else).",
    "Repair must complete within the tombstone grace period or deleted data can resurrect.",
    "The tree locates differences; a separate rule (last-write-wins, vector clocks, CRDT) decides which value wins.",
    "The same structure powers Git, blockchain inclusion proofs and Certificate Transparency: sibling hashes along a path prove membership in log N."
  ],
  interviewQuestions: [
    { q: 'How do two replicas of a large key range find out which keys differ without sending all keys?', level: 'SDE-2', hint: 'Hash hierarchy and top-down comparison.', answer: [
      'Each replica builds a Merkle tree over the key range: leaves hash buckets of keys, parents hash their children.',
      'They exchange roots; if equal, done. Otherwise exchange child hashes and descend only into subtrees that differ.',
      'Cost is O(differences x log N) hashes; then stream only the differing buckets and reconcile per key with timestamps or version vectors.',
      'Caveats: tree construction needs a data scan; bucket size controls over-streaming.'
    ] },
    { q: 'Why does Cassandra require regular repair even though it has hinted handoff and read repair?', level: 'SDE-2', hint: 'Which writes escape both mechanisms?', answer: [
      'Hints are stored for a limited window and are lost if the node is down for longer or the hinting node fails.',
      'Read repair only touches keys that are read, so cold data may stay stale.',
      'Merkle repair guarantees convergence for all data and must finish inside gc_grace_seconds so tombstones are not purged before every replica has seen the delete.',
      'Otherwise deleted data can be resurrected when a stale replica streams it back.'
    ] },
    { q: 'You maintain a persistent Merkle tree incrementally on every write. What are the costs and benefits versus rebuilding at repair time?', level: 'SDE-2', hint: 'Write path vs repair path.', answer: [
      'Benefit: repair needs no full scan; root comparison is almost free and diffs appear quickly (Riak active anti-entropy).',
      'Cost: each write also updates a leaf and its path to the root, adding write amplification and storage for the tree, with extra care for crash consistency.',
      'Concurrency: the tree needs batching or locking so hot buckets do not become a write bottleneck.',
      'Trade-off depends on write rate versus repair frequency and data size.'
    ] },
    { q: 'How can a blockchain light client verify that a transaction is in a block while downloading only a few hundred bytes?', level: 'SDE-2', hint: 'Sibling hashes along a path.', answer: [
      'The block header contains the Merkle root of all transactions.',
      'The client receives the transaction plus the sibling hash at every level on its path to the root, about log2 N hashes.',
      'It recomputes hashes upward and compares the result to the root in the trusted header.',
      'A match proves inclusion (assuming a collision-resistant hash); it does not prove the block itself is valid or on the main chain.'
    ] }
  ],
  quiz: [
    { q: 'Two replicas of a key range have different Merkle roots, but the left children of the roots have identical hashes. What should repair do next?', options: ['Descend only into the right subtree and ignore the left', 'Compare all leaves under both children', 'Stream the whole key range', 'Rebuild both trees from scratch'], answer: 0, explain: 'Equal hashes mean identical data under that subtree (with overwhelming probability), so it can be skipped entirely. This pruning is where the logarithmic cost comes from.' },
    { q: 'A repair finds that exactly one row is missing on a replica, but the repair streams 30 MB. Why?', options: ['The hash function is broken', 'Tree leaves cover many rows, so the whole differing bucket is streamed', 'Cassandra always streams 30 MB', 'The replica is also missing other rows'], answer: 1, explain: 'The tree has finite resolution. A leaf represents a bucket of thousands of rows; once a leaf differs, the system cannot tell which rows differ without comparing them, so it streams the bucket. Smaller subranges reduce this over-streaming.' },
    { q: 'A cluster never runs repair. A key is deleted with a quorum write, one replica is offline during the delete, and later all tombstones are purged after the grace period. What can happen?', options: ['Nothing, replicas ignore old data', 'The delete is replayed automatically from a log', 'The key becomes unreadable', 'The offline replica returns, still holds the old value and spreads it back as live data'], answer: 3, explain: 'With the tombstones gone, the stale replica has the only record of the key, and nothing says it was deleted. Reads and repair treat its old value as the newest data: the deleted record resurrects. Repair inside gc_grace_seconds prevents this.' },
    { q: 'What does a Merkle tree comparison NOT tell you?', options: ['Which key ranges differ', 'Whether two replicas are identical', 'Which replica holds the correct value for a differing key', 'How much data needs streaming at most'], answer: 2, explain: 'The tree locates differences only. Choosing the winning value requires a separate rule: timestamps, vector clocks and siblings, or a CRDT merge.' },
    { q: 'Why is a Merkle proof for membership logarithmic in the number of items?', options: ['The verifier downloads half the leaves', 'Only the sibling hash at each level of the path to the root is needed', 'The proof is a compressed copy of the data', 'Each leaf stores the full tree'], answer: 1, explain: 'To recompute the root from one leaf you need the hashes of the siblings along the path, one per level, about log2 N of them. Everything else is already summarised by those sibling hashes.' },
    { q: 'You add a node to a Dynamo-style ring. What happens to existing Merkle trees for the ranges it takes over?', options: ['They stay valid because hashes do not depend on range boundaries', 'They must be rebuilt for the changed ranges because the leaf-to-key mapping changed', 'They are automatically merged into the new node', 'They are deleted permanently'], answer: 1, explain: 'A tree is defined over a specific key range. When ownership changes, the range for a replica set changes, so old trees no longer correspond; the Dynamo paper lists this recomputation as a drawback.' }
  ],
  flashcards: [
    { front: 'Merkle tree', back: 'A tree where each leaf is the hash of a data bucket and each internal node is the hash of its children. The root fingerprints all data; differing hashes show which subtree differs.' },
    { front: 'Anti-entropy', back: 'Background process that reconciles replicas so they converge even if hints, read repair and quorum writes missed some updates.' },
    { front: 'Cost of finding one differing key', back: 'About 2 x log2(leaves) hash comparisons, then stream the differing bucket. Cost scales with differences, not data size.' },
    { front: 'Three repair layers in Dynamo-style stores', back: 'Hinted handoff (short outages), read repair (hot keys on read), Merkle-tree anti-entropy (scheduled, exhaustive).' },
    { front: 'Over-streaming', back: 'Leaves cover many keys, so one differing key causes the whole bucket to be streamed. Mitigate with subrange repair.' },
    { front: 'Why must repair finish within gc_grace_seconds?', back: 'Tombstones are purged after the grace period; a replica that never saw the delete can resurrect the old value afterwards.' },
    { front: 'Main drawback of Merkle repair', back: 'Building the tree needs a full scan of the data, and range changes on join or leave force recomputation. Riak AAE amortises this with incremental trees.' },
    { front: 'Merkle proof', back: 'The item plus the sibling hashes on its path to the root (about log2 N hashes) proves membership against a trusted root. Used by Bitcoin SPV and Certificate Transparency.' },
    { front: 'Does a tree decide which value is right?', back: 'No. It only finds where replicas differ. Resolution is by timestamps (LWW), vector clocks with siblings, or CRDT merge.' }
  ],
  resources: [
    { title: 'Dynamo: Amazon\'s Highly Available Key-value Store', url: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf', type: 'paper', author: 'DeCandia et al.', why: 'Section 4.7 introduces Merkle-tree anti-entropy and discusses its drawbacks.', free: true },
    { title: 'Cassandra: Repair', url: 'https://cassandra.apache.org/doc/latest/cassandra/managing/operating/repair.html', type: 'docs', author: 'Apache Cassandra', why: 'How validation compaction, Merkle trees and streaming fit together in practice.', free: true },
    { title: 'Merkle tree (overview)', url: 'https://en.wikipedia.org/wiki/Merkle_tree', type: 'article', author: 'Wikipedia', why: 'Beginner-friendly picture of hash trees, proofs and where they are used.', free: true },
    { title: 'Git internals: Git objects', url: 'https://git-scm.com/book/en/v2/Git-Internals-Git-Objects', type: 'docs', author: 'Pro Git', why: 'See content-addressed trees and commits, a concrete everyday Merkle DAG.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 5 covers read repair and anti-entropy in leaderless replication.', free: false }
  ]
});
