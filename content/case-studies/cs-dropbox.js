SDH.addTopic({
  id: 'cs-dropbox',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Dropbox / Google Drive',
  subtitle: 'File sync across devices: content-defined chunking, deduplicated block storage, a journaled metadata service, change notifications, conflicts and versions.',
  level: 3,
  minutes: 60,
  importance: 3,
  tags: ['file-sync', 'chunking', 'deduplication', 'metadata', 'conflict-resolution', 'versioning', 'sharing'],
  prereqs: ['object-storage', 'sharding-partitioning', 'realtime-comms'],
  related: ['cs-google-docs', 'cs-object-store', 'merkle-anti-entropy', 'distributed-file-systems', 'idempotency-exactly-once', 'consistency-models', 'transactions-acid', 'cs-chat-system', 'time-and-clocks'],
  summary: 'A file-sync service splits files into content-hashed blocks, uploads only blocks the server lacks, and records each file version as a list of block hashes in a transactional, journaled metadata service. Devices learn about changes through lightweight notifications, then pull deltas. This walkthrough covers fixed versus content-defined chunking, dedup, the sync protocol, conflicts, versioning, sharing and offline clients.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a service that keeps a folder in sync across a user's laptop, phone and the web, and lets them share folders with other people. Edit a file on one device and a few seconds later the other devices have the new version. Edit offline and everything reconciles when you reconnect. Old versions can be recovered, and two people editing the same file must not silently destroy each other's work." },
        { t: 'p', text: "The design splits into two very different halves. The **data plane** moves and stores file bytes: huge, immutable, content-addressed blocks, where the problem is bandwidth, deduplication and storage cost. The **control plane** is the metadata: the file tree, versions, sharing and a per-namespace journal of changes, where the problem is correctness, ordering and consistency, because the tree is a shared mutable structure that many devices edit concurrently. Most of the interview is about keeping those two halves cleanly separated and then handling concurrency in the second one." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "The client splits each changed file into blocks (about 4 MB, ideally content-defined), hashes them, asks the server which hashes are missing, uploads only those to a content-addressed block store, then commits a new file revision (list of hashes) to a sharded metadata service with optimistic concurrency on the parent revision. Every commit appends to a per-namespace journal with a monotonically increasing cursor. A notification service tells other devices something changed; they call list-changes since their cursor, download missing blocks and apply them. Conflicts are detected by parent-revision mismatch and resolved by keeping both versions." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Consequence'], rows: [
          ['Functional', 'Upload, download, delete, move and rename files and folders from several devices.', 'File tree in the metadata service.'],
          ['Functional', 'Automatic sync: a change on one device appears on the others within seconds.', 'Notifications and delta protocol.'],
          ['Functional', 'Large files (up to tens of GB), resumable, with efficient re-sync of small edits.', 'Chunking, block-level delta.'],
          ['Functional', 'Version history and restore (for example 30 days).', 'Immutable blocks, revision records, reference counting.'],
          ['Functional', 'Share folders or files with other users with read or write permissions.', 'Namespaces and ACLs.'],
          ['Functional', 'Offline editing with later reconciliation and conflict handling.', 'Client-side journal, three-way reconcile.'],
          ['Non-functional', 'Durability: never lose a committed file (11 nines on bytes).', 'Replicated or erasure-coded block store.'],
          ['Non-functional', 'Consistency: the file tree must be consistent (no half-moved folders); sync is eventually consistent across devices.', 'Transactions inside a namespace; ordered journal.'],
          ['Non-functional', 'Bandwidth and storage efficiency.', 'Delta sync and dedup.'],
          ['Non-functional', 'Security: encryption in transit and at rest, per-user isolation.', 'TLS, block encryption, ACL checks on every metadata op.']
        ], caption: 'Requirements.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Real-time collaborative editing of document contents ([[cs-google-docs]]).',
          'Full-text search over file contents, previews and thumbnails (we mention where they plug in).',
          'Billing, quotas beyond a mention, admin consoles and enterprise audit.',
          'Zero-knowledge end-to-end encrypted storage (discussed briefly as an alternative).'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'Maximum file size and typical file size distribution? (Assume up to 50 GB; median file a few hundred KB; mean about 8 MB.)',
          'Is a deleted file recoverable, and for how long? (30 days of versions.)',
          'Do we dedup across users? (Yes within reason; see the security caveat.)',
          'How strict is sync latency? (A few seconds typically; minutes acceptable under load.)',
          'Do shared folders need to appear in each member tree and keep one source of truth? (Yes.)'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: file sync', lines: [
          { label: 'Registered users', expr: 'assumption', result: '300M' },
          { label: 'Daily active users', expr: 'assumption', result: '100M' },
          { label: 'Average stored per user', expr: 'assumption', result: '3 GB' },
          { label: 'Logical storage', expr: '3e8 x 3 GB', result: '9e8 GB = 900 PB' },
          { label: 'Mean file size', expr: 'assumption', result: '8 MB' },
          { label: 'Files stored', expr: '900 PB / 8 MB', result: '~1.125e11' },
          { label: 'Blocks per file (mean, 4 MB blocks, many small files = 1 block)', expr: 'assumption', result: '2.25' },
          { label: 'Logical blocks', expr: '1.125e11 x 2.25', result: '~2.5e11' },
          { label: 'Unique blocks after dedup (30% saved)', expr: '2.5e11 x 0.7', result: '~1.75e11' },
          { label: 'Physical bytes, unique (30% dedup; compression left as headroom)', expr: '900 PB x 0.7', result: '630 PB' },
          { label: 'Physical with erasure coding 1.5x', expr: '630 PB x 1.5', result: '945 PB' },
          { label: 'Block index at 100 B per entry (hash, location, refcount)', expr: '1.75e11 x 100 B', result: '~17.5 TB' },
          { label: 'File metadata at 500 B per file (attributes, block list)', expr: '1.125e11 x 500 B', result: '~56 TB' },
          { label: 'With ~3 retained revisions per file', expr: '56 TB x 3', result: '~169 TB' },
          { label: 'File changes committed per DAU per day', expr: 'assumption', result: '20' },
          { label: 'Commits per day', expr: '1e8 x 20', result: '2e9 /day' },
          { label: 'Average / peak commit QPS (peak 3x)', expr: '2e9 / 86,400; x3', result: '~23,100 /s; ~69,400 /s' },
          { label: 'Block existence checks (4 blocks referenced per commit)', expr: '2e9 x 4 / 86,400', result: '~92,600 /s' },
          { label: 'New bytes uploaded per day (500 KB average per commit after delta + dedup)', expr: '2e9 x 500 KB', result: '1e15 B = 1 PB /day' },
          { label: 'Average upload bandwidth', expr: '1 PB / 86,400 s', result: '~11.6 GB/s = ~93 Gbps' },
          { label: 'Concurrent connected devices (1.5 per DAU, 30% online)', expr: '1e8 x 1.5 x 0.3', result: '4.5e7' },
          { label: 'Notification servers (70k connections each)', expr: '4.5e7 / 70,000', result: '~643' },
          { label: 'Metadata read QPS (list/changes, 10 reads per commit)', expr: '23.1k x 10', result: '~231,000 /s average' }
        ], note: "Consequences: (1) The block index (17.5 TB) and file metadata (169 TB with versions) are modest by big-data standards but must be strongly consistent and heavily sharded; the 945 PB block storage is where cost lives, so dedup, compression and erasure coding are first-class. (2) Metadata read QPS is 10x the commit rate: devices poll change lists far more than they write, so cache the journal tail. (3) 93 Gbps of average upload means the block upload path must be separate from metadata and must go straight to a horizontally scaled block service. (4) 45M concurrent notification connections need a dedicated, lightweight notification tier (about 640 servers) that carries no file data, only 'namespace N changed'." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Vary users, average storage per user and commit rate to see which of block storage, metadata or bandwidth dominates.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "The API has three families, matching the architecture: the **block API** (content-addressed, idempotent), the **metadata API** (transactional, cursor-based), and the **notification channel** (a tiny signalling protocol). Clients authenticate with OAuth2 tokens; every metadata call is authorised against namespace ACLs ([[authn-authz]]). Block requests carry short-lived scoped tokens issued by the metadata service." },
        { t: 'code', lang: 'text', code: "# 1. which of these blocks do you already have?\nPOST /v1/blocks/check\n{ \"namespace_id\": 1829, \"hashes\": [\"a9f3...\", \"77c1...\", \"0be2...\"] }\n-> 200 { \"missing\": [\"77c1...\"] }\n\n# 2. upload a missing block (idempotent: the key IS the content hash)\nPUT /v1/blocks/77c1...        Content-Length: 4194304     (body: compressed block, over TLS)\n-> 200 { \"stored\": true }       // server decompresses, recomputes the hash; mismatch -> 422\n\n# 3. commit the new revision of a file (the metadata transaction)\nPOST /v1/files/commit\nIdempotency-Key: 61b0...\n{ \"namespace_id\": 1829, \"path\": \"/Reports/q3.xlsx\", \"parent_rev\": \"rev_00041\",\n  \"blocks\": [\"a9f3...\", \"77c1...\", \"0be2...\"], \"size\": 10485760, \"mtime\": 1792056000, \"client_id\": \"dev_5\" }\n-> 200 { \"rev\": \"rev_00042\", \"journal_cursor\": 90210331 }\n-> 409 { \"error\": \"conflict\", \"server_rev\": \"rev_00043\" }    // parent_rev is stale", caption: 'Upload protocol. A missing block is uploaded, then the commit makes it visible.' },
        { t: 'code', lang: 'text', code: "# 4. what changed since my last cursor? (cursor-based delta)\nPOST /v1/namespaces/1829/changes\n{ \"cursor\": 90210100, \"limit\": 500 }\n-> 200 { \"entries\": [ { \"op\": \"put\", \"path\": \"/Reports/q3.xlsx\", \"rev\": \"rev_00042\", \"blocks\": [\"a9f3...\",\"77c1...\",\"0be2...\"] },\n                       { \"op\": \"delete\", \"path\": \"/old.txt\" },\n                       { \"op\": \"move\", \"from\": \"/a\", \"to\": \"/b\" } ],\n         \"cursor\": 90210331, \"has_more\": false }\n\n# 5. wait for news (long poll) or hold a WebSocket\nGET /v1/notify?namespaces=1829,2210&cursors=90210331,55102   (timeout 90 s)\n-> 200 { \"changed\": [1829] }          // no file data, just a ping\n\nGET /v1/blocks/a9f3...    (download; supports Range)\nPOST /v1/files/restore { \"path\": \"/Reports/q3.xlsx\", \"rev\": \"rev_00040\" }\nPOST /v1/shares { \"path\": \"/Reports\", \"user\": \"u_88\", \"access\": \"edit\" }", caption: 'Delta, notification and management APIs.' },
        { t: 'h', text: 'Why these shapes' },
        { t: 'list', ordered: false, items: [
          '**Blocks are idempotent by construction**: the id is the hash of the content, so uploading the same block twice (a retry, or another user with the same data) stores one copy. See [[idempotency-exactly-once]].',
          '**Commit is optimistic concurrency**: parent_rev says "I edited the version you called rev_00041". If someone else already advanced the file, the server returns 409 and the client reconciles. No locks held across a network.',
          '**Changes are cursor-based, not timestamp-based**: the journal cursor is a server-assigned monotonic number per namespace, immune to clock skew; a client that was offline for a month simply resumes from its cursor. Pagination is by cursor and limit. See [[api-design-best-practices]].',
          '**Notifications carry no data**, only "namespace N has news". That keeps the notification tier small and stateless about content, and makes the system correct even if a notification is lost: clients also poll on a timer and on reconnect.',
          'Errors: 401/403 for ACLs, 409 conflicts, 413 quota, 429 throttling, 507 when storage quota is exceeded, 422 for block hash mismatch.'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Store', 'Key and fields', 'Notes'], rows: [
          ['block store', 'key = sha256(content) -> encrypted compressed bytes; refcount tracked separately', 'Immutable, content-addressed objects in a custom or cloud object store with erasure coding.'],
          ['block index', 'hash -> {storage cell, size, refcount, created}', 'Sharded by hash; answers existence checks at about 93k per second.'],
          ['namespaces', 'namespace_id -> owner, type (user root | shared folder), quota, journal_head', 'A namespace is the unit of consistency, sharding and sharing.'],
          ['file entries', 'PRIMARY KEY (namespace_id, path_id): name, parent_id, type, current_rev, deleted', 'Tree rows: files and folders addressed by id so rename and move are cheap.'],
          ['revisions', '(namespace_id, file_id, rev) -> block list, size, mtime, author, client_id', 'Immutable history; garbage collected by retention.'],
          ['journal', '(namespace_id, cursor) -> op, file_id, rev, timestamp', 'Append-only change log; the sync cursor indexes into it.'],
          ['membership / ACL', '(namespace_id, user_id) -> role', 'Shared folders are namespaces mounted into several user trees.'],
          ['devices', '(user_id, device_id) -> last cursors per namespace', 'Optional server record to bound journal retention.'],
          ['upload sessions', 'session_id -> expected blocks, expires', 'TTL records for in-flight commits and resumable uploads.']
        ], caption: 'Storage layout.' },
        { t: 'h', text: 'Why a separate block store and metadata service' },
        { t: 'p', text: "The two halves have opposite needs. Blocks are huge in aggregate, immutable, written once and read rarely, and only need durability and throughput; a content-addressed object store with erasure coding (see [[object-storage]], [[distributed-file-systems]]) does that cheaply. Metadata is small in bytes but needs transactions, secondary structure (a tree) and low-latency reads at hundreds of thousands per second. That is a sharded relational database (Dropbox has publicly described MySQL-backed metadata) or a strongly consistent distributed store. Storing file bytes in a database, or file trees in an object store, forces one system to be bad at its second job. See [[sql-vs-nosql]] and [[db-selection-guide]]." },
        { t: 'h', text: 'Namespaces: the unit of sharding, consistency and sharing' },
        { t: 'p', text: "A **namespace** is a folder tree with a single owner of its journal. Every user has a root namespace; every shared folder is its own namespace that is mounted into the trees of members. Shard metadata by **namespace_id**: all rows of a tree (entries, revisions, journal) live on the same shard, so a rename, a move within the namespace, or a multi-file commit is a single-shard transaction ([[transactions-acid]]). Sharding by user would split a shared folder across users, and sharding by file would make every move a distributed transaction. The cost: a very large shared namespace (a company-wide folder with millions of files) is a hot shard, and a move across namespaces is a cross-shard operation that needs a saga ([[saga-pattern]]): copy the entries into the target namespace journal, then tombstone the source, with the idempotent steps recorded so that failures resume." },
        { t: 'compare', title: 'Chunking blocks: fixed size vs content-defined', items: [
          { name: 'Fixed-size blocks (for example 4 MB)', pros: ['Trivial to implement; block offset = index x size', 'Predictable index size'], cons: ['An insertion or deletion near the start shifts every later byte, changing every later block hash: a 1-byte insert into a 100 MB file re-uploads all 25 blocks'], useWhen: 'Mostly append or in-place edits (databases, VM images, media).' },
          { name: 'Content-defined chunking (CDC)', pros: ['Boundaries are chosen by content (a rolling hash hits a pattern), so an insertion changes only the chunk it lands in and the neighbours stay identical', 'Better dedup across versions and across similar files'], cons: ['More CPU on the client (rolling hash over every byte)', 'Variable sizes need min/max bounds and a variable-size index'], useWhen: 'Documents and archives edited by insertion. See FastCDC in the resources.' },
          { name: 'Rolling-hash binary delta (rsync-style)', pros: ['Can shrink an update to a few KB inside one block'], cons: ['Needs the server (or a stored signature) to compute a delta against the old version', 'Complex; interacts poorly with content-addressed immutable blocks'], useWhen: 'Optional second layer for large block-aligned files.' }
        ] },
        { t: 'callout', kind: 'tip', text: "Worked example: a 100 MB document, average chunk 4 MB (25 chunks). Insert 100 bytes at the very start. Fixed chunking: every chunk boundary moves by 100 bytes, all 25 hashes change, and the client uploads 100 MB. Content-defined chunking: the rolling hash cuts at the same content patterns as before, so only the first chunk (about 4 MB) changes and the other 24 hashes are identical. That is a 25x saving, and it is the reason CDC exists. Real products do not always choose it: Dropbox has described splitting files into 4 MB blocks identified by SHA-256." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: the naive design' },
        { t: 'p', text: "Naive sync: the client uploads the whole file whenever it changes and every device re-downloads the whole file when it is notified. A 1 GB virtual machine image with a 1 KB change costs 1 GB up and 1 GB down per device. Add a polling loop that lists every file and the server collapses: 45M online devices polling every 10 s is 4.5M requests per second, each a full-tree scan. The fix has three parts: **blocks** (transfer only what changed), **a journal with cursors** (ask only for changes since last time) and **notifications** (do not poll blindly)." },
        { t: 'h', text: 'Step 2: architecture' },
        { t: 'diagram', caption: 'Control plane (metadata, journal, notifications) and data plane (blocks) are separate services.', dir: 'LR',
          nodes: [
            { id: 'c1', label: 'Desktop client', kind: 'client', sub: 'watcher, chunker, local DB' },
            { id: 'c2', label: 'Other devices', kind: 'client' },
            { id: 'gw', label: 'API gateway', kind: 'gateway' },
            { id: 'meta', label: 'Metadata service', kind: 'service', sub: 'tree, revisions, ACL' },
            { id: 'mdb', label: 'Metadata shards', kind: 'db', sub: 'by namespace_id' },
            { id: 'blk', label: 'Block service', kind: 'service', sub: 'check, put, get' },
            { id: 'idx', label: 'Block index', kind: 'db', sub: 'hash -> location' },
            { id: 'bs', label: 'Block store', kind: 'storage', sub: 'erasure coded' },
            { id: 'ns', label: 'Notification service', kind: 'service', sub: 'long-poll / WS' },
            { id: 'bus', label: 'Change events', kind: 'stream' },
            { id: 'gc', label: 'GC + retention jobs', kind: 'cron' }
          ],
          edges: [
            { from: 'c1', to: 'gw', label: 'commit / changes' },
            { from: 'gw', to: 'meta' },
            { from: 'meta', to: 'mdb' },
            { from: 'c1', to: 'blk', label: 'check, upload blocks' },
            { from: 'blk', to: 'idx' },
            { from: 'blk', to: 'bs' },
            { from: 'meta', to: 'bus', label: 'journal append' },
            { from: 'bus', to: 'ns' },
            { from: 'ns', to: 'c2', label: 'ping', dashed: true },
            { from: 'c2', to: 'gw', label: 'changes since cursor' },
            { from: 'c2', to: 'blk', label: 'download blocks' },
            { from: 'gc', to: 'bs', label: 'sweep', dashed: true }
          ] },
        { t: 'h', text: 'Flow 1: edit on device A, sync to device B' },
        { t: 'sequence', caption: 'Upload with block dedup, commit, notify and download.', actors: [
          { id: 'a', label: 'Device A' }, { id: 'bl', label: 'Block service' }, { id: 'm', label: 'Metadata' }, { id: 'n', label: 'Notification' }, { id: 'b', label: 'Device B' }
        ], steps: [
          { from: 'a', to: 'a', text: 'file watcher fires; chunk file, hash each chunk (SHA-256)' },
          { from: 'a', to: 'bl', text: 'check(hashes) -> missing = [h3]' },
          { from: 'a', to: 'bl', text: 'PUT block h3 (compressed, over TLS)' },
          { from: 'a', to: 'm', text: 'commit(path, parent_rev, [h1,h2,h3])', note: 'server verifies each hash exists and this client may reference it' },
          { from: 'm', to: 'm', text: 'transaction: if parent_rev matches, insert revision, update entry, append journal(cursor=N)' },
          { from: 'm', to: 'a', text: 'ok rev, cursor N', dashed: true },
          { from: 'm', to: 'n', text: 'namespace changed (event)' },
          { from: 'n', to: 'b', text: 'ping: namespace 1829 has news', dashed: true },
          { from: 'b', to: 'm', text: 'changes(cursor=N-1) -> [put q3.xlsx, blocks h1,h2,h3]' },
          { from: 'b', to: 'bl', text: 'GET blocks it does not have locally (h3 only)' },
          { from: 'b', to: 'b', text: 'assemble file in a temp location, verify hashes, atomically rename into place' }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Local detection and chunking', text: 'The client uses OS file-change events (inotify, FSEvents, ReadDirectoryChangesW) plus periodic scans, debounces rapid changes, and re-chunks only the changed file. A local database remembers the block hashes of the last synced version so unchanged ranges need not be re-hashed.' },
          { title: 'Dedup before upload', text: 'The hash list is sent first. The block index answers which are missing. A block that already exists (the same data uploaded by anyone, or an earlier version of this file) is never sent. This is where most of the bandwidth saving comes from.' },
          { title: 'Commit is the visibility point', text: 'Nothing is visible until the commit transaction succeeds. The metadata service verifies that every referenced block exists and is one this namespace already holds or this client has just proven it has (existence alone would let anyone who knows a hash attach and download it), that the parent revision matches, and that the user has write access, then writes the revision and journal entry in one transaction. Uploading blocks first and committing last means a crash leaves only unreferenced blocks, which garbage collection reclaims, and never a visible file with missing bytes.' },
          { title: 'Notify, then pull', text: 'Devices hold a long-poll or WebSocket per namespace group. On the journal append, the notification service pings the connected devices. Each device calls changes(cursor) and receives the delta. Because the ping is only a hint, a lost ping delays sync until the next poll but never loses data.' },
          { title: 'Apply atomically', text: 'The receiving client downloads the missing blocks, assembles the file in a temporary path, verifies the hashes, and renames it into place so a half-written file is never visible to applications.' }
        ] }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: chunking, deduplication and block storage',
      blocks: [
        { t: 'h', text: 'Content-defined chunking in practice' },
        { t: 'p', text: "CDC slides a window across the file computing a rolling hash (Rabin fingerprint, Gear hash in FastCDC). When the hash satisfies a condition (for example its low 22 bits are zero, which happens on average once per 4 MB), that position becomes a chunk boundary. To avoid pathological sizes enforce a minimum (1 MB) and a maximum (16 MB). Because the boundary depends only on the bytes near it, inserting data in one place changes at most the chunk containing it and possibly one neighbour. The cost is CPU on the client, which is why FastCDC cheapens the cut test and skips bytes below the minimum chunk size; its authors report it is about 10 times faster than the best open-source Rabin-based chunking with a nearly equal dedup ratio." },
        { t: 'h', text: 'Deduplication scope and its security issue' },
        { t: 'compare', title: 'Where to dedup', items: [
          { name: 'Per file version (delta against the previous version)', pros: ['Safe: no information about other users'], cons: ['No saving for identical files uploaded by different users'], useWhen: 'Zero-knowledge or privacy-first products.' },
          { name: 'Per account', pros: ['Saves duplicates and copies inside one account', 'No cross-user leakage'], cons: ['Misses popular files stored by many users'], useWhen: 'A safe default.' },
          { name: 'Global across users', pros: ['Highest saving (installers, popular media, shared attachments)'], cons: ['Side channel: if the server says it already has block H, an attacker learns that someone stored that exact content (confirmation-of-file attack), and a client that knows only the hash could claim access without owning the file'], useWhen: 'With mitigations: the client must prove possession (a challenge over parts of the block, or an upload anyway), per-user keys on metadata, and never expose block existence across accounts through the API.' }
        ] },
        { t: 'p', text: "Our choice: dedup at the block store globally, but make the **check API per-namespace-scoped** and require proof of possession before granting a new reference to an existing block: the server returns 'missing' unless the client has already proven it holds the data (for example by hashing a server-chosen random sub-range of the block with a salt). Treat this as an interview-worthy nuance: global dedup is powerful and has a privacy cost, so say how you would bound it." },
        { t: 'h', text: 'Block store design' },
        { t: 'list', ordered: false, items: [
          '**Content addressing**: key = hash of the raw chunk bytes, computed by the client and verified by the server, then compressed and encrypted for storage (hashing ciphertext would break dedup unless encryption were deterministic). Immutable, so no update, no cache invalidation, and trivial replication.',
          '**Storage layout**: small blocks are packed into large append-only extents (for example 1 GB) with an index of offset per hash, because millions of tiny objects are inefficient in a file system. Extents are sealed and then erasure coded across failure domains (for example 1.5x overhead versus 3x for triple replication). Dropbox describes its Magic Pocket store packing blocks of up to 4 MB into 1 GB buckets that are erasure coded after filling.',
          '**Index**: hash to (extent, offset, length, refcount). Sharded by hash prefix; the hot part is kept in memory or SSD, since 93,000 existence checks per second must be answered in milliseconds. A Bloom filter in front ([[probabilistic-structures]]) answers most definitely-missing checks without touching the index.',
          '**Reference counting and garbage collection**: each revision that references a block holds a reference. References are added before a commit returns (over-counting after a failed commit is harmless and corrected by mark-and-sweep). When revisions expire (retention) or files are permanently deleted, references drop; a background job deletes blocks with zero references after a grace period. Mark-and-sweep reconciles refcount drift: periodically scan live revisions to rebuild the set of reachable hashes and delete unreachable blocks not touched within a safety window (so blocks awaiting a commit are not collected). Age since upload is not enough: a dedup check may tell a client to skip an old, unreferenced block just before GC deletes it. So every upload or check that reports a block present refreshes its last-touched time, GC deletes conditionally on that time, and an upload session expires well inside the window.',
          '**Durability and repair**: continuous scrubbing verifies checksums; failed disks trigger reconstruction from erasure coding; geo-replication of extents to a second region for disaster recovery. See [[disaster-recovery]] and [[merkle-anti-entropy]].',
          '**Compression and encryption**: compress then encrypt each block (convergent keys would enable dedup under encryption but leak equality; most services encrypt with service-managed keys at rest).'
        ] },
        { t: 'h', text: 'Upload path scaling' },
        { t: 'p', text: "Large files upload blocks in parallel (4 to 8 at a time) with per-block retries, so a 20 GB upload is resumable at block granularity: the client re-asks which blocks are missing and sends only those. Upload goes to a stateless block service close to the user (regional endpoints). Rate limiting protects against runaway clients ([[rate-limiting-algorithms]]), and bandwidth throttling settings on the client keep sync from saturating a home connection." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: metadata consistency, the journal, notifications and conflicts',
      blocks: [
        { t: 'h', text: 'The per-namespace journal' },
        { t: 'p', text: "The journal is an append-only log of operations in a namespace, each with a monotonically increasing cursor assigned inside the metadata transaction. It plays three roles: it is the **ordering** of changes (all devices apply the same sequence), the **sync cursor** (a device only needs its last cursor to resume), and the **source of events** for notifications, search indexing and audit ([[event-sourcing]], [[change-data-capture]]). The current file tree is the result of replaying the journal; we store both so that the tree can be read directly and the journal can be replayed to rebuild or verify it. Cursors are per-namespace sequences, not global time: no clock skew concerns, and no cross-shard coordination ([[time-and-clocks]])." },
        { t: 'p', text: "Because the journal is ordered and strongly consistent within a namespace, a device never sees a state that the server never had: a move arrives as one operation, not as a delete and a create that could be applied in the wrong order. This is why we run the tree in a transactional store and not in an eventually consistent key-value store. Tree invariants (no cycles when moving a folder into its own descendant, unique names within a folder, parent exists) are checked inside the transaction." },
        { t: 'h', text: 'Notification delivery' },
        { t: 'compare', title: 'How devices learn about changes', items: [
          { name: 'Polling every few seconds', pros: ['Trivial'], cons: ['100M devices polling every 10 s is 10M requests per second, nearly all empty', 'Latency averages half the interval'], useWhen: 'As a fallback and for recovery.' },
          { name: 'Long polling', pros: ['Works through restrictive proxies and firewalls', 'Near-instant notification, simple server'], cons: ['One held request per device; reconnect on every event'], useWhen: 'A good default for sparse events; the public Dropbox API offers a long-poll call for waiting on changes.' },
          { name: 'WebSocket / persistent connection', pros: ['Bidirectional and efficient for frequent events', 'Server can push many namespace updates over one connection'], cons: ['Stateful tier, reconnect storms'], useWhen: 'Mobile and web where events are frequent.' }
        ] },
        { t: 'p', text: "See [[realtime-comms]] for the protocol comparison. The notification service holds one connection per device, and a device may watch several namespaces, so connection servers subscribe to the namespaces of their devices through a pub/sub layer partitioned by namespace id with [[consistent-hashing]]. When the metadata service appends to a journal, it publishes (namespace_id, new_cursor) to the change log; the partition that owns the namespace routes it to the subscribed connection servers, which ping their devices. Notifications are **lossy by design**: losing one only delays sync until the next heartbeat poll. A device connects with its (namespace, cursor) pairs so the server can notify immediately if the device is already behind. Shared namespaces are the fan-out case: a change in a folder shared with 5,000 members pings 5,000 devices, which is acceptable because the payload is tiny." },
        { t: 'h', text: 'Conflict detection and resolution' },
        { t: 'p', text: "Conflicts arise when two devices edit the same file version without seeing each other. The commit carries parent_rev, the revision the client's edit was based on. The server accepts the commit only if parent_rev is the file's current revision (compare-and-set). If it is not, someone else committed in between." },
        { t: 'sequence', caption: 'Two devices edit the same file concurrently (offline or racing).', actors: [
          { id: 'a', label: 'Device A' }, { id: 's', label: 'Metadata' }, { id: 'b', label: 'Device B' }
        ], steps: [
          { from: 'a', to: 's', text: 'commit q3.xlsx parent=rev41 -> ok, rev42' },
          { from: 'b', to: 's', text: 'commit q3.xlsx parent=rev41 (B was offline, edited rev41)' },
          { from: 's', to: 'b', text: '409 conflict: current is rev42', dashed: true },
          { from: 'b', to: 'b', text: 'download rev42; keep local edit as "q3 (B conflicted copy 2026-12-13).xlsx"' },
          { from: 'b', to: 's', text: 'commit conflicted copy as a new file, parent=none -> ok' },
          { from: 's', to: 'a', text: 'both files appear on every device; user merges manually', dashed: true }
        ] },
        { t: 'compare', title: 'Conflict policies', items: [
          { name: 'Conflicted copy (keep both)', pros: ['Never loses data; simple; works for any file type', 'Matches what users already understand'], cons: ['User must merge manually', 'Copies can accumulate'], useWhen: 'Default for opaque files (Dropbox behaviour).' },
          { name: 'Last writer wins', pros: ['No user prompts'], cons: ['Silent data loss; unacceptable for documents', 'Relies on clocks that can be wrong'], useWhen: 'Never for user files; maybe for settings.' },
          { name: 'Automatic merge (text three-way, OT, CRDT)', pros: ['No manual step for compatible edits'], cons: ['Needs format knowledge; wrong merges are worse than a visible conflict'], useWhen: 'Inside an editor with its own model: see [[cs-google-docs]] and [[crdts]].' },
          { name: 'Locking (check out)', pros: ['Prevents conflicts'], cons: ['Does not work offline; stale locks block people'], useWhen: 'Large binary assets in design workflows.' }
        ] },
        { t: 'h', text: 'Offline clients: three trees' },
        { t: 'p', text: "A robust client keeps three views of the file tree: the **remote tree** (last known server state, from the journal), the **local tree** (what is on disk now) and the **synced tree** (the last state both agreed on). Diffing local against synced yields what the user changed; diffing remote against synced yields what others changed. Applying the first set upstream and the second set downstream, and flagging paths changed on both sides as conflicts, is a three-way merge of trees and is the standard way to make sync correct across offline periods, renames and partial failures. Dropbox describes this remote, local and synced tree design for its rewritten sync engine, Nucleus. Each local operation is recorded in a durable local journal first so that a crash at any point resumes cleanly. See [[distributed-fundamentals]] for why you cannot assume ordering without such a record." },
        { t: 'callout', kind: 'warn', title: 'Renames and moves are the hard operations', text: "A rename is not a delete plus a create: if folder /a (10,000 files) is renamed to /b, a naive diff re-uploads everything. Track entries by stable file id, record moves as a single journal entry, and let the client detect renames locally by matching inode or content hash with a vanished path." }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: versioning, sharing and permissions',
      blocks: [
        { t: 'h', text: 'Versions' },
        { t: 'p', text: "Every commit creates an immutable revision pointing to a list of block hashes. Because blocks are immutable and shared, a new revision costs only its metadata plus any new blocks: ten versions of a 100 MB file that changes by one chunk each time store about 100 MB plus nine chunks (about 136 MB), not 1 GB. Retention is a policy over revisions (keep 30 days, keep the last N, or keep forever for paid tiers); a retention job removes expired revisions and decrements block references, leaving garbage collection to free the bytes. Restore is a metadata operation: create a new revision identical to an old one, which costs no data transfer." },
        { t: 'p', text: "Deletes are soft: a tombstone entry in the tree and a deleted flag on the file, visible in the journal so other devices remove the file locally, but the revisions remain until retention expires (undelete). Permanent deletion for compliance removes revisions immediately and lets GC remove unreferenced blocks, with the global-dedup caveat that a block referenced by another account's file stays." },
        { t: 'h', text: 'Sharing and permissions' },
        { t: 'steps', items: [
          { title: 'Share as namespace', text: 'Sharing a folder promotes it into its own namespace (if not already one), with an ACL of (user, role). It is then mounted into each member tree at a path of their choice. All members read and write the same journal, so there is one source of truth and no copies to reconcile.' },
          { title: 'Enforce on every call', text: 'Every metadata call checks the caller role on the namespace (read, edit, owner). Block downloads use short-lived tokens issued by the metadata service for specific hashes in that namespace: possession of a hash is never enough, which also blunts the dedup side channel.' },
          { title: 'Link sharing', text: 'A public or restricted link maps an unguessable token to (namespace, path, access, expiry, password hash). The link service issues read tokens for the underlying blocks. Revocation deletes the token row and takes effect immediately for new requests.' },
          { title: 'Membership changes', text: 'Adding a member emits a journal event in their root namespace (mount) so their devices begin syncing the shared tree. Removing a member removes the mount and revokes tokens; their devices delete the local copy on the next sync.' },
          { title: 'Quota', text: 'Storage counted against the owner (or each member, depending on policy); enforced at commit time using counters per account updated asynchronously, with a hard check on commit to prevent large overshoot.' }
        ] },
        { t: 'h', text: 'Search, previews and other consumers' },
        { t: 'p', text: "These attach to the journal as asynchronous consumers: a thumbnail and preview generator (like the media pipeline in [[cs-instagram]]), a content indexer feeding a search cluster ([[search-engines]]) filtered by ACL, a virus scanner and an audit log. Failures in these never block sync because they consume events independently." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['10x users', 'Block index lookups (about 900k/s), metadata shard hot spots', 'Shard the index by hash prefix, add Bloom filters and in-memory hot sets; add namespace shards and rebalance by moving namespaces ([[resharding-hotspots]]).'],
          ['Huge shared namespace (a company drive)', 'One shard serialises all commits, journal tail is hot', 'Dedicated shard capacity, batch journal appends, cache journal tail, and for extreme cases split the tree into sub-namespaces with an administrative mount.'],
          ['Mass sync after an outage', 'Millions of devices reconnect and request changes and blocks', 'Backoff with jitter, cursor-based deltas are cheap, serve block downloads from CDN-like regional caches for hot popular blocks, throttle per account.'],
          ['Client initial sync (1M files)', 'Huge changes() response, thousands of block fetches', 'Page by cursor with limits, prioritise folders the user opens first, parallel downloads with bounded concurrency.'],
          ['Very large file (50 GB)', 'Hashing and upload time, memory', 'Streaming chunking, parallel block upload with resume, no whole-file buffering.'],
          ['Storage growth', 'Cost', 'Dedup, compression, erasure coding, cold tiering of old revisions, versions retention policy.']
        ], caption: 'Scaling table.' },
        { t: 'h', text: 'Failure handling' },
        { t: 'list', ordered: false, items: [
          '**Crash between block upload and commit**: unreferenced blocks remain; GC removes them after a safety window. The file never appears partially.',
          '**Commit retry after timeout**: the server looks up the idempotency key before comparing parent_rev, so a repeated commit returns the original result instead of a false conflict or a second revision.',
          '**Metadata shard failure**: promote a synchronous replica (the journal and tree must not lose acknowledged commits, so replicate synchronously within a region; see [[replication]] and [[consensus-raft-paxos]]). Clients retry with backoff.',
          '**Block store node failure**: erasure coding reconstructs; reads fall back to other fragments; no data unavailable until multiple failure domains fail together.',
          '**Notification service failure**: devices fall back to polling the changes API; correctness is unaffected, latency rises to the poll interval.',
          '**Corruption**: every block carries its hash; clients verify after download and servers scrub periodically; mismatches trigger repair from other copies.',
          '**Bad client bug that deletes files**: server-side versions and a bulk undo ("rewind account to time T") built on the journal are the safety net. This is a real product requirement.'
        ] },
        { t: 'h', text: 'Consistency summary' },
        { t: 'p', text: "Strong consistency within a namespace for metadata (transactions, ordered journal, compare-and-set on revisions), because a file tree is shared mutable state and anomalies are visible to users as lost or reordered files. Eventual consistency across devices for the sync itself, since each device converges by replaying the journal. Block bytes are immutable so consistency is trivial. Cross-namespace operations are the one place needing sagas. See [[consistency-models]] and [[cap-theorem]]: during a partition, clients keep working offline (availability) and reconcile later (eventual), while the server side refuses conflicting commits (consistency of the authoritative tree)." },
        { t: 'h', text: 'Multi-region' },
        { t: 'p', text: "Pin a namespace to a home region where its metadata shard has its primary; replicate asynchronously to another region for disaster recovery, with the block store replicated per extent. Nearby block endpoints accelerate transfer. Shared namespaces whose members span continents suffer higher commit latency from remote writers; accept it, since a commit is rare compared with reads, and serve reads (changes) from local replicas with the cursor protecting against staleness. See [[multi-region-architecture]]." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Transfer unit', 'Content-hashed blocks, content-defined', 'Whole files; fixed-size blocks', 'CDC costs client CPU but survives insertions; whole file is simplest but wasteful.'],
          ['Dedup scope', 'Global with ownership proof', 'Per-account only', 'Global saves more storage; per-account avoids side channels.'],
          ['Metadata store', 'Sharded transactional DB by namespace', 'Eventually consistent KV', 'Tree invariants and ordered journal need transactions; KV would push consistency into clients.'],
          ['Change discovery', 'Journal with cursor + lossy ping', 'Timestamps or full listings; push full changes', 'Cursors are clock-free and resumable; pushing payloads couples tiers and loses on missed events.'],
          ['Conflict policy', 'Conflicted copy', 'Last writer wins; automatic merge; locks', 'Never lose data, at the cost of manual merging.'],
          ['Concurrency control', 'Optimistic parent_rev check', 'Pessimistic locks or leases', 'Optimistic works offline and scales; conflicts are rare.'],
          ['Block storage', 'Own erasure-coded extents', 'Cloud object store for each block', 'Custom storage yields lower cost at exabyte scale; a cloud store is the right first version.'],
          ['Encryption', 'Server-side with service keys', 'Client-side zero-knowledge', 'Zero-knowledge prevents server features (search, previews, global dedup) and complicates sharing and recovery.']
        ], caption: 'Alternatives.' },
        { t: 'p', text: "Google Drive differs in emphasis rather than architecture: native documents (Docs, Sheets) are not files but collaborative objects with their own server-side model ([[cs-google-docs]]), while uploaded files follow the block-and-metadata pattern here. The same ideas (a namespace tree, chunked content-addressed transfer, an ordered change feed and device-side reconciliation) are a sound starting point for any file-sync product." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. How do you sync a 10 GB file where only 1 MB changed?' },
        { t: 'p', text: "The client re-chunks the file (or consults its saved chunk list for unchanged regions), asks the server which hashes are missing, and uploads only the changed chunks (a few MB with CDC). The commit lists all hashes. Other devices download only the chunks they lack. For in-place binary edits in large block-aligned files, an rsync-style delta can shrink it further." },
        { t: 'h', text: '2. How do two devices on the same LAN avoid downloading from the cloud?' },
        { t: 'p', text: "LAN sync: devices advertise the block hashes they hold on the local network (mDNS or UDP broadcast); the receiving device fetches blocks from its neighbour with authentication using a shared namespace key, and verifies hashes. The cloud remains the source of truth for metadata." },
        { t: 'h', text: '3. A user moves a folder containing 100,000 files. What is stored?' },
        { t: 'p', text: "One journal entry: move(folder_id, new_parent). Entries are addressed by id and parent pointer, so paths of descendants change implicitly; no per-file rewrite. Other devices apply one rename, which the OS performs as a single directory rename." },
        { t: 'h', text: '4. How do you garbage collect blocks safely?' },
        { t: 'p', text: "Reference counts for the common path, plus periodic mark-and-sweep from live revisions as a correctness backstop. A block is deleted only if unreferenced AND not uploaded or reported present by a check within a grace period longer than the maximum time between that moment and the commit, so neither a fresh upload nor a dedup hit on an old orphan block is collected from under a commit." },
        { t: 'h', text: '5. How would you make sync work over a flaky mobile network?' },
        { t: 'p', text: "Block-level resumability (re-ask what is missing), small concurrent transfers, exponential backoff, background tasks that survive app suspension, deferred big uploads to Wi-Fi if the user chooses, and cursors so reconnects are cheap." },
        { t: 'h', text: '6. What if the same user edits on two offline laptops, then reconnects both?' },
        { t: 'p', text: "The first to commit wins the normal path; the second receives a 409 on the same parent revision, downloads the winner, and saves its own version as a conflicted copy. Both appear everywhere. For rename-versus-edit or delete-versus-edit conflicts, the three-tree diff recognises that one side changed the content and the other changed the path or deleted, and prefers keeping the content (delete loses to edit)." },
        { t: 'h', text: '7. How do you implement undo of a ransomware attack on a whole account?' },
        { t: 'p', text: "Because the journal and revisions are append-only and blocks immutable, you can replay the account's journal to a point before the incident and restore each file to its revision at that time, as a bulk metadata operation (no data copy). Rate-anomaly detection on mass modification can alert earlier." },
        { t: 'h', text: '8. Why not use a distributed file system like HDFS as the backend?' },
        { t: 'p', text: "HDFS is built for large files and high batch throughput rather than low latency, and its NameNode keeps the namespace in memory, which suits billions of small objects, per-user tree transactions and rapid small updates badly. Content-addressed blocks packed into extents with a separate sharded metadata service fit better. See [[distributed-file-systems]]." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Architecture', 'Client, server, storage.', 'Clean split of block (data) and metadata (control) planes with different stores and consistency, plus a notification tier.'],
          ['Chunking', 'Split into 4 MB chunks.', 'Explains the insertion problem with fixed chunks, content-defined chunking with min/max bounds, and worked savings.'],
          ['Dedup', 'Hash and skip duplicates.', 'Check-before-upload protocol, global versus per-account dedup, ownership proof, refcount plus mark-and-sweep GC with a grace window.'],
          ['Sync', 'Poll for changes.', 'Journal with server cursors, lossy ping notifications, long poll vs WebSocket, apply atomically, resume after offline.'],
          ['Consistency', 'Eventual consistency.', 'Strong inside a namespace (transactions, compare-and-set parent_rev), eventual across devices, saga for cross-namespace moves.'],
          ['Conflicts', 'Last write wins.', 'Detects via parent revision, conflicted copy policy, three-tree reconcile, rename-vs-edit cases.'],
          ['Operations', 'Replicas.', 'Orphan block handling, outage reconnect storms, huge shared namespaces, ransomware rewind from the journal.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Uploading whole files on every change.',
          'Storing file bytes in the metadata database or the tree in an object store.',
          'Using client timestamps to decide which version wins.',
          'Polling the full tree, with no cursor or notification design.',
          'Treating move as delete plus create.',
          'Making a file visible before all its blocks are durable (commit before upload).',
          'Deleting blocks the moment a reference count hits zero with no grace period.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Strong candidates volunteer the ordering rule: blocks first, commit last, notify after commit. It makes every failure mode benign (orphans, not corruption) and shows you think in terms of visibility points." }
      ]
    }
  ],
  takeaways: [
    'Separate data and control planes: immutable content-addressed blocks in a cheap erasure-coded store, and a small, transactional, sharded metadata service for the tree, revisions and journal.',
    'Chunk files into hashed blocks and ask the server which are missing before uploading; content-defined chunking keeps boundaries stable under insertions, saving up to the whole file size versus fixed blocks.',
    'Upload blocks first, commit last: nothing is visible until the metadata transaction commits, so crashes leave orphan blocks (garbage collected), never visible partial files.',
    'The per-namespace journal with monotonic cursors orders changes, lets devices resume after any outage and feeds notifications; notifications are lossy hints, with polling as the correctness fallback.',
    'Shard metadata by namespace so tree operations are single-shard transactions; cross-namespace moves need a saga.',
    'Detect conflicts with compare-and-set on parent_rev and resolve by keeping both versions; never use last-writer-wins on user files or rely on client clocks.',
    'Versions are cheap because revisions are lists of shared immutable blocks; reference counts plus mark-and-sweep with a grace period free space safely.',
    'Global dedup saves storage but leaks existence of content; require proof of possession and scope the check API.'
  ],
  interviewQuestions: [
    { q: 'Design Dropbox: how do you sync a modified large file efficiently?', level: 'SDE-2', hint: 'Block hashes and a check-before-upload step.', answer: [
      'Client chunks the file (content-defined, around 4 MB), hashes chunks, and sends the hash list to the server.',
      'Server replies with the hashes it lacks; the client uploads only those blocks.',
      'Client commits a new revision (list of hashes) with parent_rev; metadata service appends to the journal.',
      'Other devices are pinged, fetch changes since their cursor and download only blocks they do not have.'
    ] },
    { q: 'How do you detect and handle conflicts when two devices edit the same file?', level: 'SDE-2', hint: 'Optimistic concurrency on revisions.', answer: [
      'Each commit includes parent_rev; the server does compare-and-set against the current revision.',
      'Mismatch returns 409; the losing client downloads the latest and saves its edit as a conflicted copy.',
      'Never last-writer-wins and never client clocks; automatic merge only inside editors that understand the format.',
      'Rename vs edit and delete vs edit: prefer preserving the content.'
    ] },
    { q: 'How do devices find out about changes without polling the whole tree?', level: 'SDE-2', hint: 'Journal cursors.', answer: [
      'Each namespace has an append-only journal with monotonic cursors assigned in the commit transaction.',
      'Device stores its last cursor per namespace and calls changes(cursor); a lightweight long-poll or WebSocket ping says when to call.',
      'Pings are lossy hints; periodic polling guarantees eventual sync.',
      'Offline devices resume from their cursor; no timestamps involved.'
    ] },
    { q: 'How would you shard the metadata service and why?', level: 'SDE-3', hint: 'Unit of consistency.', answer: [
      'Shard by namespace id so the tree, revisions and journal of a namespace share a shard and tree operations are single-shard transactions.',
      'Shared folders are their own namespaces mounted into member trees: one journal, one source of truth.',
      'Cross-namespace moves become sagas with idempotent steps.',
      'Hot, huge namespaces get dedicated capacity or are split into sub-namespaces.'
    ] },
    { q: 'How do you safely delete unreferenced blocks in a deduplicated block store?', level: 'SDE-3', hint: 'In-flight uploads.', answer: [
      'Maintain reference counts from revisions; decrement as revisions expire.',
      'Delete only blocks with zero references that no upload or dedup check has touched within a grace period longer than any check-to-commit gap.',
      'Run periodic mark-and-sweep from live revisions to correct counter drift.',
      'Verify with scrubbing and keep soft-delete for a window before physical removal.'
    ] }
  ],
  quiz: [
    { q: 'You insert 100 bytes at the start of a 100 MB file chunked with fixed 4 MB blocks. How much is uploaded, and why does content-defined chunking help?', options: ['About 4 MB; fixed blocks only change one block', 'About 100 bytes; blocks are variable', 'About 100 MB, because all later block boundaries shift; CDC keeps later chunk boundaries stable so only about one chunk changes', 'Nothing, since the server already has the file'], answer: 2, explain: 'With fixed blocks the insertion shifts every following byte, so every block hash changes. CDC cuts on content patterns, so boundaries after the edit stay aligned and only the edited chunk differs.' },
    { q: 'A client crashes after uploading all blocks of a new file version but before calling commit. What is the visible result?', options: ['No new version is visible; the uploaded blocks are orphans that GC later removes', 'A corrupt partial file appears on other devices', 'The old version is deleted', 'The server auto-commits the version'], answer: 0, explain: 'Visibility happens only at the metadata commit. Blocks without references are harmless and are reclaimed by garbage collection after a grace period.' },
    { q: 'Why does the notification service send only "namespace N changed" instead of the change details?', options: ['Because encryption forbids it', 'Because WebSockets cannot carry more than a few bytes', 'Pings are lossy hints, so correctness must not depend on them, and a small stateless signal keeps the tier cheap and decoupled from data', 'To save database space'], answer: 2, explain: 'The durable truth is the journal. If a ping is lost the device still converges on the next poll. Carrying payloads would couple the tier to content and demand reliable delivery.' },
    { q: 'Two devices commit different edits to the same file, both with parent_rev = rev41. What should the server do with the second commit?', options: ['Overwrite the first edit', 'Reject it with a conflict so the client keeps its edit as a conflicted copy', 'Merge the bytes automatically', 'Accept both as rev42'], answer: 1, explain: 'Compare-and-set on parent_rev detects that the second edit was based on a stale revision. Keeping both versions avoids silent data loss, unlike last-writer-wins.' },
    { q: 'Why shard the metadata store by namespace id rather than by user id or file id?', options: ['It spreads load perfectly evenly', 'Tree operations and the journal are confined to one shard so renames and multi-file commits are single-shard transactions, and a shared folder has one source of truth', 'Block hashes require it', 'It avoids all hot shards'], answer: 1, explain: 'Namespace is the unit of consistency. User sharding splits shared folders, and file sharding makes moves distributed transactions. The cost is hot huge namespaces, which need special handling.' },
    { q: 'What is the main privacy risk of global cross-user deduplication?', options: ['Storage costs increase', 'The existence check reveals whether someone already stored specific content, and a client knowing only a hash might claim access', 'Blocks become mutable', 'Encryption becomes impossible'], answer: 1, explain: 'If the server says it already has hash H, an attacker learns that content exists in the system, and could attempt to attach it to their account. Proof of possession and scoped checks mitigate it.' }
  ],
  flashcards: [
    { front: 'Content-defined chunking', back: 'Choosing chunk boundaries by a rolling hash of the content so insertions only change nearby chunks, unlike fixed-size blocks where every later block shifts.' },
    { front: 'Block check-before-upload', back: 'Client sends hashes; server returns which are missing; only those blocks are uploaded. Enables dedup and resumable uploads.' },
    { front: 'Blocks first, commit last', back: 'Make bytes durable, then commit metadata. Crashes leave orphan blocks, never visible partial files.' },
    { front: 'Namespace', back: 'A folder tree with one journal; the unit of sharding, consistency and sharing. Shared folders are namespaces mounted into members trees.' },
    { front: 'Journal cursor', back: 'A per-namespace monotonic number assigned at commit; devices sync by asking for changes since their cursor. Immune to clock skew.' },
    { front: 'Why lossy notifications are fine', back: 'They are hints only; the journal is the truth and devices also poll, so a lost ping delays but never loses sync.' },
    { front: 'Conflicted copy', back: 'When a commit has a stale parent revision, the loser saves its version as a new file instead of overwriting; data is never lost.' },
    { front: 'Three trees', back: 'Client keeps remote, local and synced trees; diffs against synced give upstream and downstream changes and expose true conflicts.' },
    { front: 'Block GC safety', back: 'Refcounts plus mark-and-sweep, deleting only unreferenced blocks not uploaded or dedup-matched within a grace period longer than check-to-commit time.' },
    { front: 'Cross-user dedup risk', back: 'Leaks that specific content exists; mitigate with proof of possession and scoping of existence checks.' }
  ],
  resources: [
    { title: 'Rewriting the heart of our sync engine', url: 'https://dropbox.tech/infrastructure/rewriting-the-heart-of-our-sync-engine', type: 'article', author: 'Dropbox engineering', why: 'Why Dropbox rebuilt its sync engine around strong invariants and how it tests concurrency.', free: true },
    { title: 'Inside the Magic Pocket', url: 'https://dropbox.tech/infrastructure/inside-the-magic-pocket', type: 'article', author: 'Dropbox engineering', why: 'How exabyte-scale block storage with extents, erasure coding and verification is built.', free: true },
    { title: 'Streaming File Synchronization', url: 'https://dropbox.tech/infrastructure/streaming-file-synchronization', type: 'article', author: 'Dropbox engineering', why: 'How uploads and downloads are overlapped across blocks to speed up sync.', free: true },
    { title: 'The rsync algorithm', url: 'https://rsync.samba.org/tech_report/', type: 'paper', author: 'Andrew Tridgell, Paul Mackerras', why: 'Rolling checksums for delta transfer, the foundation of block-level sync ideas.', free: true },
    { title: 'FastCDC: a fast and efficient content-defined chunking approach', url: 'https://www.usenix.org/conference/atc16/technical-sessions/presentation/xia', type: 'paper', author: 'Xia et al., USENIX ATC 2016', why: 'The modern content-defined chunking algorithm used for deduplication, with benchmarks.', free: true }
  ],
  viz: ['estimation-calculator'],
  checked: "2026-12-13",
  sources: [
    { title: "Dropbox: Streaming File Synchronization", url: "https://dropbox.tech/infrastructure/streaming-file-synchronization", supports: "4 MB blocks hashed with SHA-256, need-blocks commit protocol, server file journal" },
    { title: "Dropbox: Inside the Magic Pocket", url: "https://dropbox.tech/infrastructure/inside-the-magic-pocket", supports: "Immutable blocks up to 4 MB, 1 GB buckets, erasure coding, sharded MySQL block index" },
    { title: "Dropbox: Testing our new sync engine", url: "https://dropbox.tech/infrastructure/-testing-our-new-sync-engine", supports: "Remote, local and synced trees as the basis of three-way reconciliation" },
    { title: "Dropbox: Inside LAN Sync", url: "https://dropbox.tech/infrastructure/inside-lan-sync", supports: "UDP broadcast discovery and per-namespace TLS certificates for LAN transfer" },
    { title: "Dropbox Help: What's a conflicted copy?", url: "https://help.dropbox.com/organize/conflicted-copy", supports: "Concurrent or offline edits produce a conflicted copy" },
    { title: "Dropbox API: Detecting changes", url: "https://docs.dropboxapi.com/dropbox-api/docs/detecting-changes", supports: "Cursor-based change listing and long polling" },
    { title: "Dropbox: (Re)Introducing Edgestore", url: "https://dropbox.tech/infrastructure/reintroducing-edgestore", supports: "Metadata store built on sharded MySQL" },
    { title: "FastCDC (USENIX ATC 2016)", url: "https://www.usenix.org/conference/atc16/technical-sessions/presentation/xia", supports: "FastCDC speed relative to Rabin-based chunking and its techniques" }
  ]
});
