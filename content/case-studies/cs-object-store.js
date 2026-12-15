SDH.addTopic({
  id: "cs-object-store",
  track: "case-studies",
  kind: "case-study",
  title: "Design S3 (Object Store)",
  subtitle: "Keep a hundred petabytes of files so durably that you expect to lose almost none of them, cheaply enough to matter, behind a simple PUT and GET.",
  level: 3,
  minutes: 55,
  importance: 1,
  tags: ["object-storage", "s3", "erasure-coding", "replication", "metadata", "durability", "multipart", "versioning"],
  prereqs: ["object-storage", "replication", "sharding-partitioning", "distributed-file-systems"],
  related: ["cs-dropbox", "cs-youtube-netflix", "cs-pastebin", "cdn", "quorums", "consistency-models", "consistent-hashing", "resharding-hotspots", "merkle-anti-entropy", "consensus-raft-paxos", "failure-detection", "availability-nines", "disaster-recovery", "b-tree-vs-lsm", "rate-limiting-algorithms", "probabilistic-structures", "security-fundamentals"],
  summary: "An object store separates a strongly consistent metadata service from a fleet of data nodes. Objects are written to data nodes first and become visible when metadata commits. Durability comes from replication or erasure coding across failure domains plus checksums, scrubbing and fast repair, while multipart upload, versioning, garbage collection, lifecycle tiers and prefix-aware partitioning handle the rest.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Applications need to store photos, videos, backups, logs and model files: large, immutable blobs, billions of them, read over HTTP by key. A file system cannot do it (single machine, directory trees that slow down at millions of entries) and a database is the wrong tool (huge values bloat it). An **object store** offers a deliberately small interface: create a bucket, `PUT` an object under a key, `GET` it, `DELETE` it, list keys with a prefix. In exchange it promises enormous scale and extreme durability." },
        { t: "p", text: "We are designing an S3-like service. The concept page [[object-storage]] explains when to use one; here we build it. The interesting parts are all below the API: where bytes live, how we avoid losing them when disks die every day, how the key index scales, and what 'consistent' means after a write." },
        { t: "callout", kind: "analogy", title: "A coat check", text: "You hand over a coat and get a ticket (the key). The attendant records which rack holds it (metadata) separately from the coats themselves (data). Racks can be rearranged and coats duplicated without you noticing, as long as the ticket book stays correct. Lose the ticket book and every coat is unreachable, so it gets the most care." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Buckets; `PUT`, `GET`, `HEAD`, `DELETE` objects by key; range reads", "Core API"],
          ["Functional", "List objects by prefix with pagination", "Requires an ordered index"],
          ["Functional", "Multipart upload for large objects (we target up to 5 TB; S3 itself raised its limit to 50 TB in December 2025)", "Resumability and parallelism"],
          ["Functional", "Versioning with delete markers; lifecycle rules (tiering, expiry)", "Protection from mistakes and cost control"],
          ["Functional", "Access control: authentication, bucket policies, presigned URLs", "Security"],
          ["Non-functional", "Durability designed for eleven nines per object per year; 99.99% availability", "The core promise"],
          ["Non-functional", "100 PB of logical data, about 100 billion objects, growing", "Sizing"],
          ["Non-functional", "Peak 100k GET/s and 10k PUT/s, average object 1 MB", "Throughput"],
          ["Non-functional", "Strong read-after-write consistency for objects and listings", "Developers expect it"],
          ["Non-functional", "Cost per GB as low as possible", "Storage is the bill"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "In-place modification or append (objects are immutable; an update replaces the object).",
          "POSIX file system semantics, renames of directory trees.",
          "Server-side query of object contents.",
          "Cross-region replication beyond a brief discussion; billing."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "What is the size distribution? Billions of 4 KB files and a few 100 GB videos stress different parts.",
          "What durability and availability targets, and must we survive an availability zone loss? A region loss?",
          "Is strong consistency needed for listing, or only for single keys?",
          "Read pattern: hot set and cold archive? (Tiering.)",
          "Is versioning required, and is there a legal retention requirement?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **100 PB** of logical data, **100 billion objects** (average 1 MB), peak **100,000 GET/s** and **10,000 PUT/s**; drives of **20 TB** filled to **80%** (16 TB usable); annual drive failure rate about **2%**; about **1 KB** of metadata per object version; metadata replicated 3x. Durability math below assumes independent failures, which real systems violate, so it is an upper bound." },
        { t: "calc", title: "Object store: capacity, drives, metadata, failures", lines: [
          { label: "Raw capacity with 3x replication", expr: "100 PB x 3", result: "300 PB" },
          { label: "Raw capacity with RS(6,3) erasure coding", expr: "100 PB x 9/6", result: "150 PB" },
          { label: "Raw capacity with RS(10,4)", expr: "100 PB x 14/10", result: "140 PB" },
          { label: "Saved by RS(6,3) over 3x", expr: "300 PB - 150 PB", result: "150 PB" },
          { label: "Drives, 3x replication", expr: "300 PB / 16 TB", result: "~18,750 drives" },
          { label: "Drives, RS(6,3)", expr: "150 PB / 16 TB", result: "~9,400 drives" },
          { label: "Drive failures per year (RS fleet)", expr: "9,400 x 2%", result: "~190, about one every two days" },
          { label: "Peak read throughput", expr: "1e5 x 1 MB", result: "100 GB/s" },
          { label: "Peak write throughput (logical)", expr: "1e4 x 1 MB", result: "10 GB/s (15 GB/s on disk with RS(6,3))" },
          { label: "Metadata size", expr: "1e11 x 1 KB", result: "100 TB (300 TB replicated)" },
          { label: "Metadata partitions of 100 GB", expr: "100 TB / 100 GB", result: "~1,000 partitions" },
          { label: "Rebuilding a failed 16 TB drive alone", expr: "16 TB / 200 MB/s", result: "80,000 s, about 22 hours" },
          { label: "Rebuild spread over the fleet (RS(6,3) reads 6x)", expr: "6 x 16 TB = 96 TB at 50 GB/s aggregate", result: "~1,900 s, about 32 minutes" },
          { label: "Annual loss probability per stripe, 3x, 1 h repair", expr: "3 x 0.02 x (2.3e-6)^2", result: "~3e-13 (about 12.5 nines)" },
          { label: "Annual loss probability per stripe, RS(6,3), 1 h repair", expr: "9 x 0.02 x C(8,3) x (2.3e-6)^3", result: "~1.2e-16 (about 16 nines, idealised)" }
        ], note: "Per-hour failure probability of one drive is 0.02 / 8,766 h = 2.3e-6. Two lessons: erasure coding halves the drive count and is more durable in the model, and repair speed matters as much as redundancy because the loss probability grows with the repair window to the power of the number of extra failures. Real durability is dominated by correlated failures and software bugs, which this model ignores." },
        { t: "viz", id: "availability-calculator", caption: "Experiment with redundancy and repair times to see how both change the number of nines." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Erasure code the bulk of data**; replicate small or hot data and fresh writes.",
          "**Repair must be parallel**: spread each drive's data across many partners so rebuild uses the whole fleet.",
          "**Metadata is a large distributed database of its own** (100 TB, 1,000 partitions), the hardest part to scale.",
          "**Data paths should not pass through the metadata service**; it must stay small and fast.",
          "**Failures are routine** (every two days for drives, more for nodes), so repair is a background service, not an incident."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "code", lang: "text", code: `PUT    /{bucket}/{key}                  body = bytes
       headers: Content-Length, Content-MD5 (or x-checksum-sha256), x-meta-*, If-None-Match: *
       -> 200  ETag, x-version-id

GET    /{bucket}/{key}[?versionId=v]    headers: Range: bytes=0-1048575
       -> 200 | 206 Partial Content, ETag, Last-Modified
HEAD   /{bucket}/{key}                  -> metadata only
DELETE /{bucket}/{key}[?versionId=v]    -> 204 (adds a delete marker if versioned)
GET    /{bucket}?prefix=photos/2026/&delimiter=/&max-keys=1000&continuation-token=...
       -> keys, common prefixes, next token

Multipart
POST   /{bucket}/{key}?uploads                        -> uploadId
PUT    /{bucket}/{key}?partNumber=N&uploadId=U        -> ETag of part N
POST   /{bucket}/{key}?uploadId=U   body: [(partNumber, ETag)]     -> complete (atomic)
DELETE /{bucket}/{key}?uploadId=U                      -> abort` },
        { t: "list", ordered: false, items: [
          "**Authentication**: each request is signed with an HMAC of method, path, headers and timestamp using the secret key (never send the secret). **Presigned URLs** embed a signature and expiry so a browser can upload or download directly without your servers proxying bytes.",
          "**Integrity**: the client sends a checksum; the server verifies before acknowledging, and returns it on reads.",
          "**Idempotency**: `PUT` of the same key replaces the object, so retries are safe. `If-None-Match: *` makes a create-only write (compare-and-set) that fails if the key exists, so a retry of one that had already succeeded also fails; the client should then `HEAD` the object and compare checksums.",
          "**Pagination**: opaque continuation token encoding the last key, so listing cost is proportional to the page, not the offset.",
          "**Throttling**: `503 SlowDown` with retry guidance per bucket or prefix; clients use backoff with jitter ([[retries-backoff-jitter]])."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "h", text: "Metadata" },
        { t: "code", lang: "text", code: `ObjectTable   key: (bucket, object_key, version_id)          sorted by key, version newest first
  value: size, etag, content_type, user metadata, ACL, storage_class,
         delete_marker?, created_at,
         manifest: [ (chunk_id, offset, length, checksum) ... ]     # where the bytes are

ChunkTable    key: chunk_id
  value: coding scheme (3x | RS(6,3)), placement [(node, disk, volume, offset) ...], refcount, checksum

UploadTable   key: (bucket, key, upload_id) -> parts [(part_no, etag, manifest)], initiated_at`, caption: "The object's manifest points to chunks; placement of chunks can change (repair, rebalancing) without touching the object record." },
        { t: "compare", title: "Where to keep the metadata", items: [
          { name: "Range-partitioned, strongly consistent KV (chosen)", pros: ["Keys are sorted, so prefix listing is a range scan", "Partitions split automatically when hot or large", "Each partition replicated by consensus, giving linearizable reads and atomic updates"], cons: ["Sequential key patterns create a hot tail partition", "Range splits need care"], useWhen: "Object store metadata; the design in this case study ([[consensus-raft-paxos]])." },
          { name: "Hash-partitioned KV (Dynamo style)", pros: ["Even load without hot ranges"], cons: ["Listing by prefix must query all partitions and merge", "Eventual consistency unless quorum tuned"], useWhen: "Listing is rare or done by a separate index." },
          { name: "Sharded relational database", pros: ["Familiar, transactions"], cons: ["Manual sharding and resharding at 100 TB"], useWhen: "Small deployments." }
        ] },
        { t: "h", text: "Data nodes and volumes" },
        { t: "p", text: "Do not store each object as its own file: a 4 KB object wastes space and costs a seek and inode lookup per read, and billions of small files overwhelm a file system. Data nodes append chunks into large **volume files** (for example 64 GB) and keep an in-memory index `chunk_id -> (volume, offset, length)`, so a read is one seek. Deletes mark space dead; a compactor rewrites volumes with too much garbage. This is the idea behind Facebook's Haystack. A local key-value store (an LSM tree, [[b-tree-vs-lsm]]) keeps the node's index durable." },
        { t: "p", text: "Large objects are split into **chunks** (say 64 MB) so no single disk or node holds a whole 5 TB object and repair units stay small. Volumes are sealed when full; sealed volumes are erasure coded in the background." },
        { t: "h", text: "Partitioning" },
        { t: "list", ordered: false, items: [
          "**Metadata** by key range on `(bucket, object_key)`, split when a partition grows large or hot.",
          "**Data** by chunk id; a placement service picks nodes and disks across distinct failure domains (disk, host, rack, zone).",
          "**Volumes are the unit of placement**: chunks join an open volume whose replica set is already chosen, so placement decisions are per volume (millions) instead of per object (billions)."
        ] }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: one server with a disk", text: "Files plus a database of names. Simple, and lost with the disk." },
          { title: "Version 1: separate metadata and data", text: "A metadata service knows where each object is; many data nodes hold bytes. Capacity grows by adding nodes." },
          { title: "Version 2: replicate across failure domains", text: "Three copies on different racks and zones; a repair service restores lost copies." },
          { title: "Version 3: erasure code cold data", text: "Halve raw capacity for sealed volumes while keeping or improving durability." },
          { title: "Version 4: partition the metadata", text: "Range-partition with consensus replication so the index scales and remains consistent." },
          { title: "Version 5: background services", text: "Scrubber, garbage collector, lifecycle engine, rebalancer." }
        ] },
        { t: "diagram", dir: "LR", caption: "Data flows through stateless front-ends to data nodes; only metadata operations touch the metadata service.", nodes: [
          { id: "c", label: "Clients / SDKs", kind: "client" },
          { id: "lb", label: "Load balancer", kind: "lb" },
          { id: "fe", label: "Front-end API", kind: "gateway", sub: "auth, erasure, streaming" },
          { id: "iam", label: "Auth / policy", kind: "service" },
          { id: "md", label: "Metadata service", kind: "db", sub: "range partitioned, Raft" },
          { id: "pl", label: "Placement service", kind: "service", sub: "cluster map" },
          { id: "dn", label: "Data nodes", kind: "storage", sub: "volumes on HDD/SSD" },
          { id: "rp", label: "Repair + scrub", kind: "worker" },
          { id: "gc", label: "GC + lifecycle", kind: "cron" },
          { id: "cold", label: "Cold tier", kind: "storage", sub: "archive media" }
        ], edges: [
          { from: "c", to: "lb", label: "HTTPS" },
          { from: "lb", to: "fe" },
          { from: "fe", to: "iam", label: "authorise" },
          { from: "fe", to: "md", label: "read / commit" },
          { from: "fe", to: "pl", label: "allocate" },
          { from: "fe", to: "dn", label: "chunk IO" },
          { from: "rp", to: "dn", label: "verify, rebuild" },
          { from: "rp", to: "md", label: "update placement", dashed: true },
          { from: "gc", to: "md", label: "expired, orphans", dashed: true },
          { from: "gc", to: "cold", label: "transition" },
          { from: "pl", to: "dn", label: "heartbeats", dashed: true, bidir: true }
        ] },
        { t: "h", text: "Core flow 1: PUT an object" },
        { t: "sequence", caption: "Data is durable before metadata makes it visible.", actors: [{ id: "c", label: "Client" }, { id: "f", label: "Front end" }, { id: "p", label: "Placement" }, { id: "d", label: "Data nodes" }, { id: "m", label: "Metadata" }], steps: [
          { from: "c", to: "f", text: "PUT /bucket/key (signed, with checksum)" },
          { from: "f", to: "f", text: "Authenticate, check policy and quota" },
          { from: "f", to: "p", text: "Give me an open volume set", note: "Replicas on 3 zones" },
          { from: "f", to: "d", text: "Stream bytes to all replicas, verify checksum", note: "Ack needs a quorum, e.g. 2 of 3, with the third repaired if lagging" },
          { from: "d", to: "f", text: "Durable ack plus (volume, offset)", dashed: true },
          { from: "f", to: "m", text: "Commit: (bucket,key,version) -> manifest", note: "Atomic in the key's partition leader; this is the linearization point" },
          { from: "m", to: "f", text: "Committed", dashed: true },
          { from: "f", to: "c", text: "200 OK, ETag, version id", dashed: true }
        ] },
        { t: "h", text: "Core flow 2: GET with a missing fragment" },
        { t: "sequence", caption: "Erasure coded reads tolerate a dead node by reconstructing.", actors: [{ id: "c", label: "Client" }, { id: "f", label: "Front end" }, { id: "m", label: "Metadata" }, { id: "d", label: "Data nodes" }, { id: "r", label: "Repair" }], steps: [
          { from: "c", to: "f", text: "GET /bucket/key" },
          { from: "f", to: "m", text: "Look up newest version", note: "Delete marker means 404" },
          { from: "m", to: "f", text: "Manifest of chunks and placements", dashed: true },
          { from: "f", to: "d", text: "Read the 6 data fragments" },
          { from: "d", to: "f", text: "5 arrive; one node is down", dashed: true },
          { from: "f", to: "d", text: "Read one parity fragment, reconstruct", note: "Degraded read: extra CPU and IO, still succeeds" },
          { from: "f", to: "r", text: "Report missing fragment", dashed: true },
          { from: "f", to: "c", text: "Stream bytes, verifying checksums", dashed: true }
        ] },
        { t: "p", text: "**Narrative.** Ordering is the key to consistency: bytes are written and checksummed first, then a single metadata commit flips visibility. If the front end dies between the two, nothing is visible and the orphaned bytes are collected later. If it dies after commit but before replying, an unconditional retry simply creates a newer identical version. A GET looks up the metadata first, so it never sees a half-written object." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: metadata, consistency and hot prefixes",
      blocks: [
        { t: "h", text: "Consistency model" },
        { t: "p", text: "Older object stores were **eventually consistent** for overwrites and listings: a GET right after a PUT could return the old object, which forced applications into workarounds. Amazon S3 has provided **strong read-after-write consistency** for all objects and listings since December 2020, and our design does the same by making the metadata partition the single linearizable authority: every write commits through that partition's leader (replicated by Raft), and reads either go to the leader or use a lease so they cannot be stale ([[consistency-models]], [[quorums]])." },
        { t: "list", ordered: false, items: [
          "**Per-key, not cross-key.** There are no transactions across objects; concurrent PUTs to one key are ordered by the partition leader and the last commit wins.",
          "**Conditional writes** (`If-None-Match`, `If-Match` on ETag) give compare-and-set for clients that need to coordinate.",
          "**Caches must respect it**: a metadata cache in front-ends needs invalidation or a version check, or strong consistency is lost.",
          "**Listing** reads the same ordered index, so a newly committed key appears immediately."
        ] },
        { t: "h", text: "The hot prefix problem" },
        { t: "p", text: "Range partitioning is great for listing and terrible for sequential keys. If clients write `logs/2026-12-13T10:00:00-0001`, every write goes to the partition holding the end of the range. That one leader saturates while the other 999 idle." },
        { t: "compare", title: "Handling sequential key patterns", items: [
          { name: "Automatic range splitting with load-based split points", pros: ["Adapts to the workload; no user change", "Moves splits to where traffic is"], cons: ["Splitting a tail that keeps moving forward gives limited help; takes time to react"], useWhen: "Default." },
          { name: "Hash prefix in the key (client side)", pros: ["`a3f1/logs/...` spreads writes across partitions immediately"], cons: ["Listing by time becomes a fan-out over prefixes"], useWhen: "Very high write rates where listing is secondary." },
          { name: "Server-side hashing of keys, with a separate ordered listing index updated asynchronously", pros: ["Writes spread evenly"], cons: ["Listing is no longer strongly consistent unless updated synchronously, which recreates the problem"], useWhen: "Rarely worth the complexity." },
          { name: "Throttle and ask for backoff", pros: ["Protects the cluster while splitting catches up"], cons: ["Client-visible errors"], useWhen: "Always as the safety net ([[rate-limiting-algorithms]])." }
        ] },
        { t: "p", text: "S3's documentation describes per-prefix request rates (at least 3,500 writes and 11,000 reads per second per partitioned prefix) and advises spreading keys across prefixes for higher throughput; the underlying mechanism is this kind of automatic partitioning. State the guidance to users, and implement the splitting ([[resharding-hotspots]])." },
        { t: "h", text: "Keeping metadata available" },
        { t: "p", text: "Each partition is a consensus group of 3 (or 5) replicas across zones. A dead leader is replaced in seconds; a minority partition cannot commit, so during a network split we refuse writes for those keys rather than accept conflicting ones: a CP choice for metadata, while data reads can be served from any replica of an immutable chunk. A front-end cache of partition locations plus metadata caching for hot, immutable versions absorbs read load ([[caching-fundamentals]])." },
        { t: "viz", id: "consistent-hashing", caption: "Contrast ring placement (even spread, no range scans) with the range partitioning used for the key index." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: durability, replication and erasure coding",
      blocks: [
        { t: "h", text: "Replication versus erasure coding" },
        { t: "p", text: "Reed-Solomon RS(k, m) splits data into **k data fragments** and computes **m parity fragments**; **any k of the k+m** rebuild the original. RS(6,3) tolerates any three losses using 1.5x raw space." },
        { t: "table", head: ["Scheme", "Raw overhead", "Losses tolerated", "Read cost", "Repair cost"], rows: [
          ["3x replication", "3.0x", "2", "1 read from any copy", "Copy 1x the lost data"],
          ["RS(6,3)", "1.5x", "3", "6 reads (or 1 fragment for a small range)", "Read 6x the lost fragment's data"],
          ["RS(10,4)", "1.4x", "4", "10 reads", "Read 10x"],
          ["LRC(12,2,2) (Azure)", "1.33x", "Any 3; most 4-failure patterns", "12 reads", "Single loss read only 6 (local group)"]
        ], caption: "Erasure coding saves space and costs repair bandwidth and read latency." },
        { t: "compare", title: "When to use which", items: [
          { name: "Replicate", pros: ["Fast reads and writes, cheap repair, simple"], cons: ["3x storage"], useWhen: "Small objects, hot data, freshly written data awaiting sealing." },
          { name: "Erasure code", pros: ["Half the raw storage; higher fault tolerance"], cons: ["CPU to encode/decode, more network per read and repair, poor for tiny objects (a fragment would be bytes)"], useWhen: "Sealed volumes of warm and cold data." }
        ] },
        { t: "p", text: "**Decision: write replicated, convert to erasure coding after the volume seals.** New writes get the fast path and small objects are packed, then a background job encodes sealed 64 GB volumes into RS(6,3) across 9 nodes and deletes the extra copies. Facebook's f4 warm storage and Azure's LRC follow this shape." },
        { t: "h", text: "Placement across failure domains" },
        { t: "p", text: "Copies or fragments must not share a failure: different disks, hosts, racks, and availability zones. With 3 zones and RS(6,3), put 3 fragments per zone: losing a whole zone leaves 6, exactly enough to read, with no margin for a further failure. If zone loss plus a disk failure must be survived, you need more parity relative to data: for example RS(6,6) with 4 per zone (2x raw) leaves 8 fragments after a zone loss, so two more can fail. (RS(8,4) would not help: a zone loss leaves exactly 8 = k.) A simple rule to say: **losing any one failure domain must leave at least k fragments**, preferably with spare." },
        { t: "p", text: "Spread each disk's volumes across many different partner disks (declustering), so rebuild reads come from hundreds of drives in parallel. From the estimate that turns a 22 hour rebuild into about half an hour, which shrinks the window in which further failures can overlap." },
        { t: "h", text: "Detecting and repairing corruption" },
        { t: "steps", items: [
          { title: "Checksum on write", text: "Client-provided checksum verified at the front end; per-chunk checksums stored with metadata and on disk." },
          { title: "Verify on read", text: "Every read checks the chunk; a mismatch is treated as a lost fragment: read another, serve the client, and queue repair." },
          { title: "Scrub", text: "A background scanner reads every byte on a cycle (for example every few weeks) to find latent sector errors and bit rot before they stack up with a failure ([[merkle-anti-entropy]] compares replicas efficiently)." },
          { title: "Detect dead disks and nodes", text: "Heartbeats; after a grace period (avoid repairing a host that is merely rebooting), prioritise stripes with the fewest remaining fragments." },
          { title: "Prioritise repair", text: "Stripes one failure from loss are repaired first, at full speed; others at throttled rate." }
        ] },
        { t: "h", text: "The threats the math ignores" },
        { t: "list", ordered: false, items: [
          "**Correlated failures**: a bad drive batch, a firmware bug, power loss of a rack, a cooling failure. Spread across batches and domains.",
          "**Software bugs and operator error**: the usual real cause of data loss. Defences: versioning, delayed physical deletion (GC grace period), staged rollouts, and checks that refuse to delete too much.",
          "**Metadata loss**: losing the index loses the data even if every byte survives. Back up metadata independently and be able to rebuild it from self-describing volume headers.",
          "**Malicious deletion**: object lock and retention policies, and separate permissions for deleting versions ([[security-fundamentals]])."
        ] },
        { t: "callout", kind: "sde2", title: "How to talk about eleven nines", text: "S3 is designed for 99.999999999% durability. Do not claim your design 'has' that from a formula; say the design targets it, explain what the independent-failure model assumes, and name correlated failures and operational error as the risks you actually spend effort on." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: multipart, versioning, garbage collection, lifecycle",
      blocks: [
        { t: "h", text: "Multipart upload and large object streaming" },
        { t: "p", text: "A 5 TB object cannot be one request: a network blip would restart it. **Multipart** uploads parts independently (in parallel, retried individually), then `Complete` atomically assembles the manifest from part manifests without copying bytes. The object appears only at completion." },
        { t: "list", ordered: false, items: [
          "Parts between 5 MiB and 5 GiB (the last may be smaller), up to 10,000 parts, are S3-style limits worth adopting: `part size x 10,000` must cover the object.",
          "The ETag of a multipart object is not the MD5 of the whole content; document it, and use full-object checksums for integrity.",
          "Abandoned uploads leak space: expire them with a lifecycle rule (for example after 7 days).",
          "**Streaming reads**: the front end fetches chunks sequentially with a bounded read-ahead window and pushes to the client with backpressure, never buffering the object in memory. Range requests map to specific chunks, so video seeking costs only the needed chunks. A [[cdn]] in front absorbs popular objects."
        ] },
        { t: "h", text: "Versioning and delete markers" },
        { t: "code", lang: "text", code: `Bucket with versioning, key "report.pdf":
  PUT  -> version v1
  PUT  -> version v2                 (v1 retained)
  DELETE (no version) -> adds delete marker d3 as newest
  GET  -> 404 (newest is a delete marker)
  GET ?versionId=v2 -> returns v2
  DELETE ?versionId=d3 -> removes the marker; v2 is current again
  DELETE ?versionId=v1 -> permanently deletes v1`, caption: "Delete is reversible unless a specific version is removed, a strong protection against application bugs." },
        { t: "h", text: "Garbage collection" },
        { t: "p", text: "Bytes become garbage through overwritten or deleted versions, aborted uploads, and failed writes where data was stored but metadata never committed. Never delete synchronously on the request path." },
        { t: "compare", title: "Finding garbage", items: [
          { name: "Reference counting", pros: ["Immediate knowledge when a chunk is unused"], cons: ["Counters must be updated atomically with metadata changes; a bug causes data loss or leaks"], useWhen: "With care; combined with verification." },
          { name: "Mark and sweep", pros: ["Robust: compare all chunks referenced by metadata against what nodes store; orphans are deleted"], cons: ["Expensive scan; must ignore in-flight writes", "Must mark from a consistent view of metadata, including unfinished multipart uploads, or a Complete that moves references mid-scan can get live chunks deleted"], useWhen: "Periodic safety net with a grace period (for example only delete chunks older than 24 hours)." }
        ] },
        { t: "p", text: "Use reference counts for speed and periodic mark-and-sweep for safety. Delete lazily after a grace period, so a bug can be caught before bytes vanish. Then **compact volumes** whose dead fraction exceeds a threshold, rewriting live chunks to new volumes." },
        { t: "h", text: "Lifecycle tiers" },
        { t: "table", head: ["Tier", "Media and coding", "Cost", "Access"], rows: [
          ["Standard", "Replicated or RS across zones, SSD/HDD", "Highest", "Milliseconds"],
          ["Infrequent access", "RS on HDD, fewer spares", "Lower storage, per-GB retrieval fee", "Milliseconds"],
          ["Cold archive", "Wide codes on tape or offline disks", "Very low", "Minutes to hours to restore"]
        ], caption: "Lifecycle rules such as 'move to infrequent access after 30 days, archive after 90, delete after 365' are evaluated by a background scanner over metadata." },
        { t: "p", text: "Transition by writing the new copy, committing the new placement in metadata, then collecting the old bytes: the same 'write then flip then delete' pattern as everywhere else in the system. The scanner walks metadata partitions incrementally; a full pass over 100 billion objects takes a long time, so rules are applied approximately, within a day." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Bottleneck", "Cause", "Mitigation"], rows: [
          ["Hot prefix or partition", "Sequential keys, viral object", "Load-based splitting, cache/CDN for hot objects, extra read replicas, key advice"],
          ["Metadata volume", "Billions of small objects", "Pack small objects, compact metadata, more partitions"],
          ["Small-object overhead", "4 KB objects with 1 KB metadata and erasure overhead", "Volumes, replicate small ones, inline tiny objects in metadata"],
          ["Repair traffic", "Node loss at 200 TB per node", "Declustered placement, throttling by priority, LRC to reduce read cost"],
          ["Network for large reads", "Many concurrent big downloads", "Stream chunks in parallel, place front ends near data, CDN"],
          ["Front-end CPU", "Signatures, TLS, encoding", "Horizontal stateless scaling, hardware acceleration"],
          ["Whole zone loss", "Disaster", "Fragments across three zones; metadata quorum across zones"],
          ["Region loss", "Disaster", "Asynchronous cross-region replication with version ids; a documented RPO ([[disaster-recovery]])"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (1 EB, 1 trillion objects):** metadata partitions 10,000, hierarchical placement (cells), wider codes for cold data and hardware refresh; a cell-based architecture splits the system into many independent units so a bug or overload affects one cell. **100x:** exabytes across regions; the problems become operational (automated repair, capacity planning, disk fleet refresh) more than algorithmic ([[capacity-planning]])." },
        { t: "h", text: "Availability versus durability" },
        { t: "p", text: "They are different. A zone outage may make some objects temporarily unavailable without losing any. Front ends and placement should degrade: writes may go to other zones when one is unhealthy (then be re-balanced), reads can reconstruct from parity, and metadata partitions without a quorum refuse writes rather than risk divergence ([[availability-nines]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why"], rows: [
          ["Architecture", "Metadata service separate from data nodes", "Single distributed file system", "Each scales and fails differently"],
          ["Redundancy", "Replicate on write, erasure code sealed volumes", "Only replication or only EC", "Speed and cost both matter"],
          ["Metadata partitioning", "Range with auto-split", "Hash", "Listing needs order"],
          ["Consistency", "Strong per key via consensus", "Eventual", "Developer expectation; costs a little latency"],
          ["Object mutability", "Immutable, versioned", "In-place updates", "Simplifies replication, caching and repair"],
          ["Small objects", "Packed into volumes", "One file per object", "Seeks and inode limits"],
          ["Deletion", "Lazy GC with grace period", "Immediate", "Safety against bugs"],
          ["Placement", "Explicit map by volume", "Pure hashing (CRUSH/consistent hashing)", "Explicit maps allow controlled moves; CRUSH (Ceph) avoids a lookup table and is a fine alternative"]
        ] },
        { t: "p", text: "**GFS/HDFS comparison.** Those file systems use a single metadata master and large chunks with appends, optimised for batch analytics; an object store trades appends and directory operations for massive key counts, HTTP access and multi-tenancy ([[distributed-file-systems]]). **Ceph** computes placement with CRUSH from a small cluster map instead of looking up each object's location, removing that lookup as a bottleneck at the cost of less direct control over where data goes." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. Why commit metadata after writing data?" },
        { t: "p", text: "So visibility implies durability. If metadata were written first and the data write failed, readers would see an object with missing bytes. The reverse failure (data without metadata) only leaks space, which GC reclaims." },
        { t: "h", text: "2. Two clients PUT the same key at once. What is the result?" },
        { t: "p", text: "Each writes its own chunks; the metadata leader serialises the two commits and the later one becomes current (both versions exist if versioning is on). Neither sees a mix. For coordination use conditional writes (`If-Match`) and retry on conflict." },
        { t: "h", text: "3. How does a presigned URL work?" },
        { t: "p", text: "The application server signs the method, bucket, key and expiry with its secret; the client uses the URL directly. The front end recomputes the signature and checks expiry, so bytes never pass through the application, and access is limited in scope and time." },
        { t: "h", text: "4. Why not store the file in the database?" },
        { t: "p", text: "Large values bloat the database, slow backups and replication, and waste buffer cache; databases charge far more per byte. Store the bytes in the object store and the key plus metadata in the database ([[cs-pastebin]] uses this pattern)." },
        { t: "h", text: "5. How would you delete 1 billion objects quickly?" },
        { t: "p", text: "A lifecycle expiry rule or batch delete job run by the background scanner, partition by partition, throttled, rather than a billion client calls. Physical space frees later via GC and volume compaction." },
        { t: "h", text: "6. How do you implement cross-region replication?" },
        { t: "p", text: "A change feed from each metadata partition drives asynchronous copy of new versions to the other region, preserving version ids; delete markers replicate by policy. It is eventually consistent across regions with a lag you should monitor and state as the RPO ([[change-data-capture]] is the same idea)." },
        { t: "h", text: "7. What happens when a disk is slow rather than dead?" },
        { t: "p", text: "Gray failures are worse than clean ones. Hedge reads to another replica or reconstruct from parity if a read is slow, track per-disk latency, and drain suspicious disks proactively." },
        { t: "h", text: "8. How do you handle bucket listing for a bucket with a billion keys?" },
        { t: "p", text: "Listing is a paginated range scan from a continuation token, at most 1,000 keys per page, over possibly many partitions. It is not for full inventory at scale: provide a periodic inventory report generated by the background scanner." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Metadata database plus storage servers", "Replicate three times", "Multipart for large files"], cons: ["Metadata database assumed to scale by magic", "No erasure coding or overhead math", "Consistency unspecified", "No corruption detection or repair"], useWhen: "Pass." },
          { name: "Strong answer", pros: ["Numbers: 100 PB becomes 300 PB at 3x or 150 PB at RS(6,3), about 9,400 drives failing every two days", "Write path ordering and the linearization point", "Range partitioned consensus metadata and the hot prefix problem", "Placement across failure domains, checksums, scrubbing, parallel repair, honest durability claims", "Versioning, delete markers, multipart, lazy GC and tiering", "Small object packing and degraded reads"], cons: [], useWhen: "Strong hire." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Proxying all bytes through the metadata service.",
          "One file per object on a file system at billions of objects.",
          "Claiming eleven nines from replication alone with no correlated failure discussion.",
          "Hash partitioning the key index while also promising efficient prefix listing.",
          "Deleting data synchronously with no grace period."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Stateless front ends authenticate and stream; data nodes pack chunks into large volumes; a range-partitioned, consensus-replicated metadata service maps bucket and key to a chunk manifest. A PUT writes data to three zones first, then commits metadata, which makes it visible and strongly consistent. Sealed volumes convert to RS(6,3), halving raw capacity from 300 to 150 PB. Durability comes from placement across failure domains, checksums, scrubbing and declustered repair that rebuilds a drive in about half an hour. Multipart assembles large objects atomically, versioning with delete markers protects against mistakes, GC is lazy, and lifecycle moves cold data to cheaper tiers. Hot prefixes are handled by load-based splits and caching.'" }
      ]
    }
  ],
  takeaways: [
    "Separate metadata (small, strongly consistent, hardest to scale) from data (huge, immutable, cheap).",
    "Write data first and commit metadata last, so visible means durable and failures only leave collectable garbage.",
    "Erasure coding halves raw storage versus 3x replication (150 PB versus 300 PB for 100 PB) at the cost of repair and read amplification.",
    "Durability depends on placement across failure domains, checksums, scrubbing and fast parallel repair, not on the redundancy factor alone.",
    "Range partitioning enables prefix listing but creates hot prefixes; split by load and advise spreading keys.",
    "Pack small objects into volumes, chunk large ones, use multipart for uploads and range reads for streaming.",
    "Versioning, delete markers, lazy GC with grace periods and object lock protect against the most common cause of loss: mistakes.",
    "Quote durability figures with their assumptions; correlated failures and software bugs dominate."
  ],
  interviewQuestions: [
    { q: "How does your design achieve very high durability?", level: "SDE-2", hint: "Redundancy, domains, detection, repair speed.", answer: ["Replicate or erasure code across disks, racks and zones so no single domain loses more than the code tolerates.", "Checksums on write and read, periodic scrubbing, and prioritised parallel repair to shrink the vulnerability window.", "Guard against software and human error with versioning, delayed deletion and metadata backups."] },
    { q: "Compare 3x replication with Reed-Solomon (6,3).", level: "SDE-2", hint: "Overhead, tolerance, repair.", answer: ["3x costs 3.0x raw and tolerates 2 losses; RS(6,3) costs 1.5x and tolerates 3.", "RS needs six reads to reconstruct a lost fragment and more CPU, so repair and degraded reads cost more.", "Use replication for new and small or hot data, then encode sealed volumes."] },
    { q: "Why can a write of sequential keys become a bottleneck and how do you fix it?", level: "SDE-2", hint: "Range partitioning.", answer: ["Keys are range partitioned so sequential writes hit the last partition leader.", "Split partitions by load, throttle with SlowDown, and suggest hash prefixes for very high write rates.", "Note the trade-off: hashed prefixes hurt ordered listing."] },
    { q: "How do you reclaim space from deleted and abandoned uploads safely?", level: "SDE-2", hint: "Never delete on the request path.", answer: ["Mark in metadata and let a background GC delete after a grace period, using reference counts plus periodic mark-and-sweep.", "Expire incomplete multipart uploads with a lifecycle rule; compact volumes with high dead fraction.", "Ignore recent chunks so in-flight writes are not collected."] }
  ],
  quiz: [
    { q: "A front end stores all chunks successfully but crashes before committing metadata. What does a reader see?", options: ["A partial object", "No new object; the stored bytes are orphans that garbage collection will remove", "The object, because the data is durable", "A permanent error for that key"], answer: 1, explain: "Visibility is defined by the metadata commit, so the unreferenced chunks are invisible. They waste space until GC (after a grace period) collects them. This ordering is why data is written first." },
    { q: "RS(6,3) across three zones with three fragments per zone. A zone goes down and then one disk fails elsewhere for the same stripe. What happens?", options: ["The data is still readable", "The parity regenerates the missing data automatically", "Metadata replaces the missing bytes", "The stripe has only 5 fragments, fewer than 6, so it cannot be reconstructed until a fragment returns"], answer: 3, explain: "Losing a zone leaves exactly 6, the minimum. Another loss leaves 5, below k, so that stripe is unavailable (and lost if the failures are permanent). More parity or an LRC layout gives margin." },
    { q: "Why is one file per object a bad layout for billions of 4 KB objects?", options: ["Inode and seek overhead dominate; appending into large volumes with an index allows one seek per read", "File systems cannot store files that small", "Small files cannot be checksummed", "It prevents versioning"], answer: 0, explain: "Per-file metadata and directory lookups cost space and IO, and many tiny files defeat caching. Packing chunks into volumes is the Haystack approach." },
    { q: "Versioning is on. A client issues DELETE without a version id. What happens?", options: ["All versions are erased", "The request fails", "A delete marker becomes the newest version; older versions remain retrievable by id", "The previous version becomes current"], answer: 2, explain: "A delete marker hides the key from normal GETs while preserving history. Removing the marker restores the object; deleting a specific version id is what erases data." },
    { q: "Why does fast repair improve durability even with the same redundancy?", options: ["It reduces the chance that additional failures happen while redundancy is reduced", "It reduces disk capacity needed", "It eliminates correlated failures", "It makes checksums unnecessary"], answer: 0, explain: "Loss requires more failures to land before repair completes; a shorter window makes that far less likely (quadratically or more in the model). It does nothing against correlated events." },
    { q: "Why is the metadata index range partitioned rather than hash partitioned?", options: ["Ranges are cheaper to store", "Hashing cannot be replicated", "Ranges avoid hot spots", "Prefix listing becomes a contiguous range scan instead of querying every partition"], answer: 3, explain: "Keys remain sorted so LIST with a prefix touches adjacent partitions. Ranges do not avoid hot spots: sequential keys create them, and splitting mitigates that." }
  ],
  flashcards: [
    { front: "Object store vs file system", back: "Flat key namespace with whole-object PUT/GET over HTTP, immutable objects, massive scale; no in-place edits or directory semantics." },
    { front: "Erasure coding RS(k,m)", back: "k data plus m parity fragments; any k reconstruct; overhead (k+m)/k, for example RS(6,3) is 1.5x and tolerates 3 losses." },
    { front: "LRC", back: "Local reconstruction codes add local parities so a single loss is repaired by reading only its local group; Azure uses about 1.33x overhead." },
    { front: "Write ordering", back: "Data replicas first, then atomic metadata commit; the commit makes the object visible." },
    { front: "Delete marker", back: "A new data-less version (with its own version id) that hides the key while keeping older versions." },
    { front: "Multipart upload", back: "Upload parts independently and in parallel, then complete atomically by writing a manifest; no byte copying." },
    { front: "Scrubbing", back: "Periodically reading all data to verify checksums and repair silent corruption early." },
    { front: "Declustered repair", back: "Each disk's data is spread across many partners so rebuild reads run in parallel and finish quickly." },
    { front: "Haystack idea", back: "Pack many small objects into large append-only volume files with an in-memory index to get one seek per read." },
    { front: "S3 consistency", back: "Strong read-after-write for objects and listings since December 2020." }
  ],
  resources: [
    { title: "Building and operating a pretty big storage system called S3", url: "https://www.allthingsdistributed.com/2023/07/building-and-operating-a-pretty-big-storage-system.html", type: "article", author: "Andy Warfield / All Things Distributed", why: "How S3 handles heat, repair and engineering culture from the inside; the best single read.", free: true },
    { title: "Erasure Coding in Windows Azure Storage", url: "https://www.usenix.org/system/files/conference/atc12/atc12-final181_0.pdf", type: "paper", author: "Huang et al., USENIX ATC 2012", why: "Local reconstruction codes, with the overhead and repair trade-off quantified.", free: true },
    { title: "Finding a needle in Haystack: Facebook's photo storage", url: "https://www.usenix.org/legacy/event/osdi10/tech/full_papers/Beaver.pdf", type: "paper", author: "Beaver et al., OSDI 2010", why: "Why small objects are packed into volumes and how lookups stay one seek.", free: true },
    { title: "f4: Facebook's Warm BLOB Storage System", url: "https://www.usenix.org/conference/osdi14/technical-sessions/presentation/muralidhar", type: "paper", author: "Muralidhar et al., OSDI 2014", why: "Moving warm data from replication to erasure coding with concrete effective-replication numbers.", free: true },
    { title: "Amazon S3 multipart upload overview", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html", type: "docs", author: "AWS", why: "The real multipart semantics and limits to compare with your design.", free: true }
  ],
  viz: ["availability-calculator", "consistent-hashing"],
  checked: '2026-12-13',
  sources: [
    { title: "Amazon S3 strong consistency", url: "https://aws.amazon.com/s3/consistency/", supports: "Strong read-after-write and list consistency" },
    { title: "Amazon S3: Optimizing performance", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html", supports: "3,500 write and 11,000 read requests per second per partitioned prefix" },
    { title: "Amazon S3: Multipart upload limits", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html", supports: "10,000 parts, 5 MiB to 5 GiB part size, 48.8 TiB maximum object" },
    { title: "Amazon S3: Data durability", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html", supports: "Designed for 99.999999999% durability and 99.99% availability" },
    { title: "Amazon S3: Conditional writes", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html", supports: "If-None-Match and If-Match preconditions on writes" },
    { title: "Erasure Coding in Windows Azure Storage", url: "https://www.usenix.org/system/files/conference/atc12/atc12-final181_0.pdf", supports: "Local reconstruction codes at 1.33x overhead" },
    { title: "Finding a needle in Haystack", url: "https://www.usenix.org/legacy/event/osdi10/tech/full_papers/Beaver.pdf", supports: "Packing photos into volumes with in-memory metadata for one disk operation per read" },
    { title: "f4: Facebook's Warm BLOB Storage System", url: "https://www.usenix.org/system/files/conference/osdi14/osdi14-paper-muralidhar.pdf", supports: "Warm data moved to erasure coding, lowering effective replication from 3.6" }
  ]
});
