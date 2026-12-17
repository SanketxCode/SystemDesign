SDH.addTopic({
  id: 'cs-google-docs',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Google Docs (Collaborative Editing)',
  subtitle: 'Many people typing in one document at once, all converging to the same text: operational transformation versus CRDTs, sticky document sessions, snapshots and offline edits.',
  level: 3,
  minutes: 60,
  importance: 2,
  tags: ['collaborative-editing', 'operational-transformation', 'crdt', 'websocket', 'op-log', 'presence', 'versioning'],
  prereqs: ['realtime-comms', 'consistency-models', 'sharding-partitioning'],
  related: ['crdts', 'time-and-clocks', 'distributed-locks', 'leader-election', 'event-sourcing', 'consistent-hashing', 'cs-dropbox', 'cs-chat-system', 'idempotency-exactly-once'],
  summary: 'A collaborative editor lets users edit instantly on their own screen while a server orders their operations so every replica converges. This walkthrough works through a concrete two-user conflict with operational transformation and with a sequence CRDT, then designs sticky per-document session servers, an append-only operation log with snapshots and compaction, cursor presence, offline editing, permissions and failover.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a web-based document editor where several people edit the same document at the same time. Each keystroke appears instantly on the typist's own screen, shows up for others within a few hundred milliseconds, and everyone ends up with exactly the same document. Users see each other's cursors, can browse and restore earlier versions, can keep typing while offline, and control who may view, comment or edit." },
        { t: 'p', text: "This is a distributed-systems problem disguised as a UI. Every browser holds its own **replica** of the document, and replicas change concurrently. We cannot lock the document or even the paragraph, because a lock would add a network round trip to every keystroke and freeze the editor offline. So edits are applied locally first and reconciled afterwards, and the reconciliation must be **convergent** (same final state everywhere) and **intention preserving** (your insert lands where you meant it, even though others changed the text around it). Those two words are the heart of the interview." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Each open document is owned by one session server that keeps it in memory and totally orders operations. Clients apply edits optimistically and send them over a WebSocket with the revision they were based on. The server transforms each op against anything newer (operational transformation), appends it to a durable per-document log, acks the author and broadcasts to the others, who transform it against their own unacknowledged ops. Periodic snapshots plus a compacted log give fast loading and version history. Cursors are ephemeral messages. CRDTs are the alternative when there is no central server or offline edits dominate." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Consequence'], rows: [
          ['Functional', 'Create, open and edit rich-text documents.', 'Document model and load path.'],
          ['Functional', 'Concurrent editing by up to about 100 people per document.', 'OT or CRDT; fan-out per document.'],
          ['Functional', 'Live cursors and selections with names.', 'Ephemeral presence channel.'],
          ['Functional', 'Version history: view and restore earlier versions.', 'Operation log plus snapshots.'],
          ['Functional', 'Offline editing that merges on reconnect.', 'Client-side durable pending ops.'],
          ['Functional', 'Share with view, comment and edit permissions.', 'Authorisation on join and on every write.'],
          ['Non-functional', 'Local echo immediately; remote edits visible in under 500 ms p99.', 'Optimistic apply, persistent connections.'],
          ['Non-functional', 'All replicas converge; no acknowledged edit is ever lost.', 'Total order per document, durable log before ack.'],
          ['Non-functional', 'Highly available; a server failure causes a brief reconnect, not data loss.', 'Recoverable sessions.'],
          ['Non-functional', 'Scale by number of documents, not by size of one.', 'Shard by document id.']
        ], caption: 'Requirements.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Full rich-text layout and rendering engines, spreadsheets and slides.',
          'Comments and suggestions beyond a note on how they anchor to text.',
          'Full-text search, export, AI features.',
          'Drive-style file storage ([[cs-dropbox]]).'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'How many simultaneous editors per document? (Design for 100, typical 1-5.)',
          'Must offline editing work for long periods, or only across brief disconnects? (Hours to days: this influences OT versus CRDT.)',
          'Is there always a server, or must peers sync directly? (A server is always the hub.)',
          'Plain text or rich text with structure? (Rich text; we explain with plain text.)',
          'How long must history be kept, and at what granularity?'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: collaborative editor', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '100M' },
          { label: 'Documents stored', expr: 'assumption', result: '1B = 1e9' },
          { label: 'Peak concurrently open document sessions', expr: '10% of DAU', result: '10M = 1e7' },
          { label: 'Actively typing at peak', expr: '1e7 x 15%', result: '1.5M users' },
          { label: 'Peak op batches per second (client batches to 1 per second)', expr: '1.5e6 x 1', result: '1.5M /s' },
          { label: 'Average op rate (about one third of peak)', expr: '1.5M / 3', result: '~500,000 /s' },
          { label: 'Operations stored per day', expr: '5e5 x 86,400', result: '4.32e10 /day' },
          { label: 'Op log bytes per day (80 B per batched op)', expr: '4.32e10 x 80 B', result: '~3.5 TB /day' },
          { label: 'Raw log kept 30 days', expr: '3.5 TB x 30', result: '~105 TB (~315 TB with 3x replication)' },
          { label: 'Raw log per year if never compacted', expr: '3.5 TB x 365', result: '~1.3 PB' },
          { label: 'Current snapshots (50 KB per document)', expr: '1e9 x 50 KB', result: '50 TB' },
          { label: 'WebSocket gateways (70k connections each)', expr: '1e7 / 70,000', result: '~143' },
          { label: 'Active documents (about 1.5 sessions per document)', expr: '1e7 / 1.5', result: '~6.7M' },
          { label: 'Session servers (20,000 active docs each)', expr: '6.7M / 20,000', result: '~333' },
          { label: 'Ops per session server at peak', expr: '1.5M / 333', result: '~4,500 /s' },
          { label: 'In-memory document state per server (100 KB per doc)', expr: '20,000 x 100 KB', result: '~2 GB' },
          { label: 'One 100-editor document: messages out at 1 op/s each', expr: '100 x 99', result: '9,900 msgs/s' }
        ], note: "Consequences: (1) The average document has 1.5 sessions, so most documents have one editor: the single-user path must be cheap, and collaboration machinery is for the minority. (2) Around 4,500 ops per second per session server is comfortable for in-memory transformation, so the limit is memory and connections, not CPU. (3) The raw op log grows by about 3.5 TB a day, so compaction into snapshots and tiering are mandatory, and history granularity should thin out with age. (4) Fan-out inside one document grows as the square of the number of editors (9,900 messages per second at 100 editors), so batch broadcasts and throttle presence. (5) Snapshots are small (50 TB) relative to the log." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change concurrency and batching interval: batching ops more coarsely is the cheapest way to cut both write rate and fan-out.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "Document management is ordinary REST; editing is a stateful WebSocket protocol ([[realtime-comms]]). Authentication uses the user's session token on connect and on each HTTP call ([[authn-authz]])." },
        { t: 'code', lang: 'text', code: "POST /v1/docs                      { \"title\": \"Design notes\" }   -> 201 { \"doc_id\": \"d_81\" }\nGET  /v1/docs/d_81                 -> 200 { \"snapshot\": {...}, \"rev\": 4120, \"role\": \"editor\",\n                                           \"ws_url\": \"wss://rt.example/docs/d_81\" }\nGET  /v1/docs/d_81/revisions?before=4120&limit=20     (history list, cursor paginated)\nPOST /v1/docs/d_81/restore         { \"rev\": 3900 }  -> 200 { \"rev\": 4121 }\nPUT  /v1/docs/d_81/permissions/u_7 { \"role\": \"commenter\" }   -> 204", caption: 'Management API. Restore writes a new revision; history is never rewritten.' },
        { t: 'code', lang: 'json', code: "// client -> server\n{ \"type\": \"join\", \"doc_id\": \"d_81\", \"last_rev\": 4120, \"client_id\": \"c_93af\" }\n// server -> client: ops after last_rev, or a fresh snapshot if too far behind\n{ \"type\": \"joined\", \"rev\": 4123, \"ops\": [ ... ], \"peers\": [ { \"client_id\": \"c_11\", \"name\": \"Mira\", \"cursor\": 58 } ] }\n\n// client -> server: an edit, based on a known revision\n{ \"type\": \"op\", \"client_id\": \"c_93af\", \"seq\": 17, \"base_rev\": 4123,\n  \"ops\": [ { \"insert\": \"s\", \"pos\": 3 } ] }\n// server -> author\n{ \"type\": \"ack\", \"seq\": 17, \"rev\": 4125 }\n// server -> other clients\n{ \"type\": \"remote_op\", \"rev\": 4125, \"client_id\": \"c_93af\", \"ops\": [ { \"insert\": \"s\", \"pos\": 3 } ] }\n\n// ephemeral, never logged\n{ \"type\": \"presence\", \"cursor\": 12, \"selection_end\": 20 }", caption: 'Editing protocol. (client_id, seq) identifies an op for deduplication; rev orders it.' },
        { t: 'list', ordered: false, items: [
          '**Idempotency**: after a reconnect the client resends unacknowledged ops with the same (client_id, seq); the server answers with the original ack instead of applying twice ([[idempotency-exactly-once]]).',
          '**One op in flight**: the client sends one batch, waits for its ack, and buffers further edits. This keeps the client-side transformation simple.',
          '**Errors**: join refused with 403 if the role is insufficient; an op from a viewer is rejected; a base_rev older than retained history gets a resync message with a new snapshot.',
          '**Pagination**: revision history is cursor paginated by rev.',
          '**Backpressure**: if a client cannot keep up, the server drops presence messages first and may force a resync instead of queueing unboundedly ([[dead-letter-backpressure]]).'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Table', 'Key and columns', 'Notes'], rows: [
          ['documents', 'doc_id: owner_id, title, head_rev, latest_snapshot_rev, created_at, deleted', 'Small row; the head_rev is a cached hint, the log is the truth.'],
          ['operations', 'PRIMARY KEY (doc_id, rev): client_id, client_seq, user_id, ops, ts', 'Append only. Dedupe on (doc_id, client_id, client_seq): a unique index in a relational store; elsewhere the owner keeps each client last seq, rebuilt from snapshot plus tail.'],
          ['snapshots', '(doc_id, rev) -> pointer to blob in object storage', 'A full document at a revision; loading = snapshot + later ops.'],
          ['permissions', 'PRIMARY KEY (doc_id, principal): role; reverse index (principal, doc_id)', 'Reverse index serves "my documents".'],
          ['named versions', '(doc_id, rev): name, author', 'Pins that compaction must keep.'],
          ['session ownership', 'doc_id -> server_id, epoch (lease)', 'Kept in a coordination service.'],
          ['presence', 'In session server memory only', 'Lost on restart, which is fine.']
        ], caption: 'Storage layout.' },
        { t: 'h', text: 'Why an operation log plus snapshots' },
        { t: 'p', text: "Storing only the latest document and overwriting it would be simpler but loses history, cannot replay to a client that is a few ops behind, and rewrites the whole blob per keystroke. An append-only **log of operations** is the natural event-sourced model ([[event-sourcing]]): each entry is tiny, order is explicit, version history is free, and recovery is replay. Replaying a million ops to open a document would be slow, so we periodically write a **snapshot** and only replay the tail after it. The log is stored in a database partitioned by doc_id with rev as the clustering key, such as Cassandra, DynamoDB, Bigtable or a sharded relational store. The one hard requirement is a **conditional insert** on (doc_id, rev), so that two writers can never both claim the same revision. Snapshots are blobs and belong in object storage ([[object-storage]])." },
        { t: 'compare', title: 'Storing the document', items: [
          { name: 'Overwrite the whole document on each change', pros: ['Simple reads'], cons: ['Huge write amplification; no history; concurrent writers clobber each other'], useWhen: 'Single-user autosave only.' },
          { name: 'Op log only', pros: ['Small appends; full history'], cons: ['Load time grows forever'], useWhen: 'Short-lived documents.' },
          { name: 'Op log plus periodic snapshots', pros: ['Fast load (snapshot plus a bounded tail), history, cheap writes'], cons: ['Snapshot and compaction jobs to run'], useWhen: 'Our choice.' }
        ] },
        { t: 'p', text: "Shard everything by **doc_id**: every query on the editing path concerns one document, so no cross-shard work is needed ([[sharding-partitioning]], [[consistent-hashing]]). The one cross-document query, 'documents shared with me', uses the reverse permissions index sharded by principal." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: naive save the whole document' },
        { t: 'p', text: "The browser saves the entire document every few seconds over HTTP. With two editors, the second save overwrites the first person's paragraphs: **lost updates**. Adding version checks ('save only if unchanged') turns that into constant conflicts and reload prompts. Locking the document means one person types at a time. We need to send **operations** (insert this here, delete that) rather than states, and merge them." },
        { t: 'h', text: 'Step 2: one owner per document' },
        { t: 'diagram', caption: 'Each document is served by exactly one session server; the op log is the durable truth.', dir: 'LR',
          nodes: [
            { id: 'c', label: 'Editors', kind: 'client', sub: 'local replica' },
            { id: 'lb', label: 'Load balancer', kind: 'lb' },
            { id: 'gw', label: 'WebSocket gateways', kind: 'gateway' },
            { id: 'ss', label: 'Doc session server', kind: 'service', sub: 'order, transform' },
            { id: 'co', label: 'Coordination service', kind: 'service', sub: 'leases, epochs' },
            { id: 'log', label: 'Operation log', kind: 'db', sub: 'by doc_id' },
            { id: 'snap', label: 'Snapshot store', kind: 'storage' },
            { id: 'sn', label: 'Snapshot workers', kind: 'worker' },
            { id: 'api', label: 'Doc API', kind: 'service', sub: 'CRUD, sharing' },
            { id: 'meta', label: 'Metadata + ACL DB', kind: 'db' }
          ],
          edges: [
            { from: 'c', to: 'lb' },
            { from: 'lb', to: 'gw', label: 'WSS' },
            { from: 'gw', to: 'co', label: 'who owns doc?' },
            { from: 'gw', to: 'ss', label: 'ops, presence' },
            { from: 'ss', to: 'co', label: 'lease' },
            { from: 'ss', to: 'log', label: 'append' },
            { from: 'ss', to: 'snap', label: 'load' },
            { from: 'log', to: 'sn', label: 'tail' },
            { from: 'sn', to: 'snap', label: 'write' },
            { from: 'c', to: 'api', label: 'REST' },
            { from: 'api', to: 'meta' },
            { from: 'ss', to: 'meta', label: 'check role', dashed: true }
          ] },
        { t: 'h', text: 'Flow 1: opening a document' },
        { t: 'sequence', caption: 'Join: authorise, find the owner, load snapshot and tail.', actors: [
          { id: 'c', label: 'Editor' }, { id: 'g', label: 'Gateway' }, { id: 'k', label: 'Coordinator' }, { id: 's', label: 'Session server' }, { id: 'n', label: 'Snapshot store' }, { id: 'l', label: 'Op log' }
        ], steps: [
          { from: 'c', to: 'g', text: 'connect WSS, join(doc_id, last_rev)' },
          { from: 'g', to: 'k', text: 'owner of doc_id? (assign one if none)' },
          { from: 'g', to: 's', text: 'forward join' },
          { from: 's', to: 'n', text: 'if not in memory: load latest snapshot (rev 4000)' },
          { from: 's', to: 'l', text: 'read ops with rev > 4000' },
          { from: 's', to: 'c', text: 'joined: document or missing ops, rev, peers', dashed: true }
        ] },
        { t: 'h', text: 'Flow 2: a concurrent edit' },
        { t: 'sequence', caption: 'Optimistic local apply, server ordering and transformation, broadcast.', actors: [
          { id: 'a', label: 'Editor A' }, { id: 's', label: 'Session server' }, { id: 'l', label: 'Op log' }, { id: 'b', label: 'Editor B' }
        ], steps: [
          { from: 'a', to: 'a', text: 'apply insert locally (instant echo)' },
          { from: 'b', to: 'b', text: 'apply own insert locally' },
          { from: 'a', to: 's', text: 'op(seq 17, base_rev 5)' },
          { from: 'b', to: 's', text: 'op(seq 4, base_rev 5)' },
          { from: 's', to: 'l', text: 'append A op as rev 6 (conditional)' },
          { from: 's', to: 'a', text: 'ack rev 6', dashed: true },
          { from: 's', to: 'b', text: 'remote_op rev 6', dashed: true },
          { from: 's', to: 's', text: 'transform B op against rev 6' },
          { from: 's', to: 'l', text: 'append transformed B op as rev 7' },
          { from: 's', to: 'b', text: 'ack rev 7', dashed: true },
          { from: 's', to: 'a', text: 'remote_op rev 7', dashed: true }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Local first', text: 'The editor applies the change to its own replica immediately and queues the op, so typing never waits on the network.' },
          { title: 'Single sequencer', text: 'All ops for a document go to its one session server, which processes them one at a time. That gives a total order per document without any distributed agreement per keystroke.' },
          { title: 'Transform, log, then acknowledge', text: 'The server transforms the incoming op over every op committed after its base_rev, appends the result to the durable log, and only then acks and broadcasts. An acknowledged edit survives a crash.' },
          { title: 'Receivers adjust', text: 'A client that receives a remote op while it has unacknowledged edits of its own transforms the remote op against them before applying, and also updates its pending ops to account for the remote change.' }
        ] },
        { t: 'h', text: 'Cursor presence' },
        { t: 'p', text: "Cursors and selections are **ephemeral**: they are sent over the same socket, held in the session server's memory, throttled (for example at most 10 per second per user and coalesced) and never logged. A cursor is just a position, so it must be shifted by incoming operations exactly like an insert position, or other people's cursors will drift. If presence is lost in a restart, clients resend it on rejoin. Under load, presence is the first thing to drop." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: operational transformation and CRDTs, worked through',
      blocks: [
        { t: 'h', text: 'The problem, concretely' },
        { t: 'p', text: "The document is `cat` at revision 5. Positions are counted from 0. At the same time:" },
        { t: 'list', ordered: false, items: [
          'Ana inserts `s` at position 3, intending `cats`.',
          'Ben inserts `h` at position 1, intending `chat`.'
        ] },
        { t: 'p', text: "The intended result is `chats`. If Ben's replica applies Ana's op as sent, `insert(3, s)` on `chat`, he gets `chast`, while Ana applying `insert(1, h)` to `cats` gets `chats`. The replicas have **diverged**, and one of them is wrong. Ana's position was correct for the document she saw, not for the document Ben has now." },
        { t: 'h', text: 'Operational transformation (OT)' },
        { t: 'p', text: "OT rewrites an operation so that it still means the same thing after another concurrent operation has been applied. Here Ben's replica already has an extra character at position 1, so Ana's position 3 must become 4. The server does the same: it receives Ana first (rev 6, `cats`), then Ben's `insert(1, h)` with base_rev 5, transforms it against Ana's op (1 is before 3, so unchanged), and commits it as rev 7 giving `chats`. Ana applies Ben's op as is. Ben, holding `chat`, transforms Ana's op against his own pending insert, gets `insert(4, s)` and ends with `chats`. Both converge and both intentions survive." },
        { t: 'table', head: ['Replica', 'Starts at', 'Applies first', 'Then receives', 'Transformed to', 'Result'], rows: [
          ['Ana', 'cat', 'own insert(3, s) -> cats', 'insert(1, h)', 'insert(1, h)', 'chats'],
          ['Ben', 'cat', 'own insert(1, h) -> chat', 'insert(3, s)', 'insert(4, s)', 'chats'],
          ['Server', 'cat (rev 5)', 'Ana op -> cats (rev 6)', 'insert(1, h), base 5', 'insert(1, h)', 'chats (rev 7)']
        ], caption: 'The same pair of edits converging on all three replicas.' },
        { t: 'code', lang: 'js', code: "// Return `a` rewritten so it can be applied after `b`. Both were made on the same document.\n// Single-character ops: { type: 'ins' | 'del', pos, ch }. A deleted-twice char becomes null.\n// aFirst breaks the tie when both insert at the same position.\nfunction transform(a, b, aFirst) {\n  if (a === null || b === null) return a;\n  let pos = a.pos;\n  if (b.type === 'ins') {\n    const shift = a.type === 'ins'\n      ? (b.pos < a.pos || (b.pos === a.pos && !aFirst))\n      : b.pos <= a.pos;\n    if (shift) pos += 1;\n  } else {                                  // b deletes\n    if (b.pos < a.pos) pos -= 1;\n    else if (b.pos === a.pos && a.type === 'del') return null;\n  }\n  return { ...a, pos };\n}", caption: 'The four cases of text OT. In a server-ordered system the already committed op goes first: the server passes aFirst=false for an incoming op; a client passes aFirst=true for an incoming server op and aFirst=false for its own pending op.' },
        { t: 'p', text: "Two cases deserve words. **Tie**: if both insert at the same position, pick a deterministic winner (the server's commit order) so every replica agrees. **Delete and delete** of the same character: the second becomes a no-op, or two characters would vanish. Real editors also handle ranges and formatting attributes, which multiplies the case table and is where OT implementations get buggy; this is why the pieces are property-tested for convergence." },
        { t: 'h', text: 'Why a central server makes OT tractable' },
        { t: 'p', text: "Convergence of two ops after one another (often called TP1) is achievable with simple rules. Fully peer-to-peer OT also needs a much stronger property (TP2) so that any order of transforming three or more concurrent ops gives the same result, which is notoriously hard to get right. With a server that puts all ops in one linear history, each client only ever transforms against that history and its own pending ops, so TP1 is enough. This is the structure of the Jupiter system and of Google's Wave and Docs protocol, in which a client keeps at most one batch in flight and buffers the rest." },
        { t: 'h', text: 'CRDT alternative' },
        { t: 'p', text: "A **conflict-free replicated data type** avoids position arithmetic altogether by giving every character a permanent unique id, such as (client, counter). An insert says 'put this new element after element X', and a delete marks an element as deleted (a **tombstone**) without removing it. Because ids never change, operations commute: apply them in any order and every replica ends up identical. See [[crdts]]." },
        { t: 'p', text: "Same example: the document is `c(1) a(2) t(3)`. Ana inserts `s(A1)` after `t(3)`. Ben inserts `h(B1)` after `c(1)`. Any delivery order yields `c h a t s`: `chats`, with no transformation at all. If two users insert after the same element, a deterministic rule on the ids (for example the higher logical clock goes first) orders them. Some algorithms can interleave two users' concurrently typed words character by character; modern sequence CRDTs (RGA, YATA as used by Yjs, and newer proposals) are designed to reduce that." },
        { t: 'compare', title: 'OT versus sequence CRDT', items: [
          { name: 'OT with a central server', pros: ['Operations are tiny (a position and a character)', 'Document stays a plain string or tree with no per-character metadata', 'Proven in Google Docs'], cons: ['Transformation functions are subtle, especially for rich text', 'Needs the server to order; long offline sessions mean transforming many ops against many ops', 'Clients must keep base revisions'], useWhen: 'A server is always present and history is linear. Our choice.' },
          { name: 'Sequence CRDT (Yjs, Automerge)', pros: ['Merges in any order, peer to peer or offline for weeks', 'Simple sync: exchange missing ops', 'No central sequencer needed for correctness'], cons: ['Per-character ids and tombstones cost memory (good libraries compress runs heavily)', 'Garbage collecting tombstones needs care', 'Server-side rules such as permission checks or validation must be layered on'], useWhen: 'Offline-first, local-first or peer-to-peer products.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The decision to say out loud', text: "Choose OT with a per-document server because we already need a server for persistence and permissions, documents are online most of the time, and storage stays lean. Switch to CRDTs if offline and peer-to-peer are core. Name the trade-off; do not claim CRDTs are free or that OT is obsolete. Figma, for instance, has described a server-authoritative design that borrows CRDT ideas without using a full CRDT." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: session servers, failover, snapshots and offline edits',
      blocks: [
        { t: 'h', text: 'Sticky per-document sessions' },
        { t: 'p', text: "Because ordering requires a single sequencer, each open document is **owned** by one session server: a deliberately stateful service ([[stateless-vs-stateful]]). Ownership is assigned by consistent hashing of doc_id, or explicitly through a coordination service that records (doc_id, server, epoch) with a lease ([[service-discovery]], [[leader-election]]). Gateways look up the owner and forward. An idle document is evicted from memory after a few minutes and reloaded on demand." },
        { t: 'h', text: 'Split brain and fencing' },
        { t: 'p', text: "Suppose a session server stalls in a long garbage-collection pause, loses its lease, and a new server takes over. When the old one wakes up it still believes it owns the document. A lease alone cannot stop it from writing. The defence is in the storage layer: each revision is written with a conditional insert on (doc_id, rev), so two writers can never both claim rev 4126. That alone does not stop the old server if it writes rev 4126 before the new owner does, so the new owner first records its higher epoch on the document partition and only then reads the log tail, and every append is conditional on that epoch still matching. The stale server then drops the document and disconnects its clients. This is the fencing-token idea from [[distributed-locks]]." },
        { t: 'h', text: 'Failover' },
        { t: 'steps', items: [
          { title: 'Detect', text: 'The coordination service notices the lease expire ([[failure-detection]]) and clients see their sockets drop.' },
          { title: 'Reassign and recover', text: 'A new owner loads the latest snapshot and replays the log tail, rebuilding exactly the acknowledged state.' },
          { title: 'Resume', text: 'Clients reconnect with jittered backoff ([[retries-backoff-jitter]]), send join(last_rev) and receive the ops they missed. A missed op carrying the client own (client_id, seq) was committed but not acked: the client treats it as the ack, not as a remote edit to apply or transform against. It then transforms the remaining pending ops and resends them with the same (client_id, seq), and the server ignores any it already has.' }
        ] },
        { t: 'p', text: "To the user this is a few seconds of 'reconnecting' while typing continues locally. Nothing acknowledged is lost, because ack happens only after the log write." },
        { t: 'h', text: 'Snapshots, compaction and version history' },
        { t: 'list', ordered: false, items: [
          '**Snapshot cadence**: every 500 ops or every few minutes of activity, a worker (or the owner, asynchronously) materialises the document at revision R and writes it to object storage. Loading is then one blob read plus at most a few hundred ops.',
          '**Compaction**: for a single user typing, hundreds of one-character inserts can be composed into one operation per time window. Keep fine-grained ops for recent history (for example 30 days), then merge into coarser checkpoints (hourly, daily) and delete the raw ops. Never compact past a named version, and never past the oldest revision an offline client is allowed to be based on.',
          '**Version history** is snapshots plus the log: to view revision R, take the nearest snapshot at or before R and replay up to R. Group revisions by author and time for the UI.',
          '**Restore** does not rewind the log. It creates new operations that make the current document equal to revision R, so history stays linear and other editors simply see a large edit.',
          '**Undo** is per user: it applies the inverse of your own last op, transformed over everything committed since, so it never undoes a colleague\'s work.'
        ] },
        { t: 'h', text: 'Offline editing' },
        { t: 'p', text: "The browser persists its replica, base revision and unsent ops in local storage (IndexedDB) so a closed tab loses nothing. On reconnect it asks for everything after base_rev, transforms its pending ops over those (and the received ops over the pending ones), then sends them. Compose pending ops first: a thousand single-character inserts become a handful of string inserts, which keeps the cost near the product of the two compacted lists rather than of the raw keystrokes. If base_rev is older than the retained log, fall back to a three-way comparison of the old snapshot, the server text and the local text, and surface conflicts or create a copy. This limit is a genuine weakness of OT for long offline periods and a point where a CRDT would be more natural." },
        { t: 'callout', kind: 'warn', title: 'Merged is not the same as meaningful', text: "Convergence only guarantees that everyone sees the same text. If two people rewrite the same sentence, the merged result can be grammatical nonsense. Editors show cursors and recent changes so humans avoid and repair this; no algorithm understands intent beyond positions." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Response'], rows: [
          ['10x documents and users', 'Session server memory, gateway connections', 'Add session servers on the hash ring, evict idle documents faster, scale gateways separately.'],
          ['One hot document (thousands of viewers)', 'Broadcast fan-out from one server', 'Cap concurrent editors (about 100) and make extra users read-only; fan out to viewers through a relay tier that subscribes once to the owner; batch every 200-500 ms.'],
          ['Huge document', 'Load time and per-op cost', 'Represent text as a rope or piece table, load sections lazily, cap size.'],
          ['Op log growth', 'Storage cost', 'Snapshots, composition, tiering old history to cheap storage.'],
          ['Session server crash', 'Its documents pause for seconds', 'Lease reassignment, replay, client resume; spread each server\'s documents so load redistributes evenly.'],
          ['Log store unavailable', 'Cannot acknowledge edits', 'Clients keep editing locally and show unsaved; server rejects rather than acking something not durable.']
        ], caption: 'Scaling and failure table.' },
        { t: 'h', text: 'Hot spots and placement' },
        { t: 'p', text: "Because 6.7M active documents spread across a few hundred servers, hashing balances well on average; the problem is a single viral document. A document cannot be split across sequencers without losing the total order, so protect it by capping editors, separating viewers onto a relay tier, and moving it to a dedicated server if needed ([[resharding-hotspots]])." },
        { t: 'h', text: 'Caching' },
        { t: 'p', text: "The session server's memory is itself the cache of the current document. Cache permission checks briefly (seconds) and push invalidations when sharing changes. Snapshot blobs are immutable and cacheable, but private: serve them through the API with authorisation, not from a public CDN." },
        { t: 'h', text: 'Consistency' },
        { t: 'p', text: "Within a document we provide a single total order at the server and **strong eventual consistency** across replicas: any two replicas that have seen the same set of operations are identical ([[consistency-models]]). Replicas are briefly different while ops are in flight, which is intentional. Permissions must be strongly enforced at the server: check on join and on every op, and on revocation close the user's sessions. During a partition between client and server, the client stays available and reconciles later ([[cap-theorem]])." },
        { t: 'h', text: 'Multi-region' },
        { t: 'p', text: "Each document has a home region that runs its sequencer; far-away editors connect to a local gateway that relays to it, paying one cross-region round trip for acks while local echo stays instant. Replicate the log synchronously across zones within the home region and asynchronously to another region for disaster recovery, accepting a small window of loss on a full regional failure or choosing synchronous cross-region commits for more latency ([[disaster-recovery]], [[multi-region-architecture]]). Moving a document's home toward its current editors is a possible optimisation. Active-active sequencing for one document would require CRDTs." },
        { t: 'h', text: 'Permissions and security' },
        { t: 'p', text: "Roles are owner, editor, commenter and viewer, granted to users or groups, plus link sharing with an unguessable token. The server never trusts client-side UI: it rejects ops from non-editors and validates op bounds and schema so a malicious client cannot corrupt the document. Sanitise pasted rich content to avoid stored script injection ([[security-fundamentals]]). Audit who changed what from the op log." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Merge algorithm', 'OT with server order', 'Sequence CRDT', 'Lean documents and simple server rules versus weaker long-offline and no peer-to-peer.'],
          ['Concurrency control', 'Optimistic ops', 'Locking paragraphs', 'Locks need a round trip before typing and fail offline.'],
          ['Ownership', 'One session server per document', 'Any server writes, conflicts resolved in the database', 'Stateless is easier to run, but every keystroke would contend on conditional writes and re-read recent ops.'],
          ['Persistence', 'Op log plus snapshots', 'Latest-state only', 'History and recovery versus compaction work.'],
          ['Transport', 'WebSocket', 'HTTP long polling or SSE plus POST', 'Lower latency and overhead versus a stateful gateway tier; long polling is a fallback behind hostile proxies.'],
          ['Ordering mechanism', 'Single sequencer', 'Vector clocks across servers', 'Vector clocks detect concurrency but do not resolve it ([[time-and-clocks]]).'],
          ['Durability before ack', 'Write log then ack', 'Ack from memory, flush later', 'A few milliseconds of latency versus losing acknowledged edits on a crash.']
        ], caption: 'Alternatives.' },
        { t: 'p', text: "One alternative is to use a consensus group ([[consensus-raft-paxos]]) per document to order ops with no single point of failure. It works but is heavy: millions of tiny Raft groups and a quorum round trip per batch. A single leased owner with fencing at the storage layer gets the same safety from the database's own replication." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. What happens if two users delete the same word at once?' },
        { t: 'p', text: "Transformation turns the second delete of an already deleted character into a no-op, so the word disappears once and no neighbouring text is removed. In a CRDT both simply mark the same elements as tombstones, which is naturally idempotent." },
        { t: 'h', text: '2. How do comments stay attached to the right text?' },
        { t: 'p', text: "A comment is anchored to a range. In OT its start and end positions are transformed by every operation, like cursors. In a CRDT the anchors are element ids, which never move. If the anchored text is deleted, the comment is marked orphaned rather than deleted." },
        { t: 'h', text: '3. Why not let the database transform and order ops instead of a session server?' },
        { t: 'p', text: "You can: each server reads recent ops, transforms, and does a conditional insert at the next revision, retrying on conflict. It is stateless and simpler to operate at low concurrency, but under contention every retry re-reads and re-transforms, and presence still needs a place to meet. The sticky owner does it once, in memory." },
        { t: 'h', text: '4. How do you test that your transform functions converge?' },
        { t: 'p', text: "Property-based and fuzz testing: generate random documents and concurrent op pairs, apply them in both orders with transformation and assert identical results; then simulate many clients with random delays and reconnects, and assert all replicas match the server at the end." },
        { t: 'h', text: '5. A client sends an op based on a revision from a week ago. What do you do?' },
        { t: 'p', text: "If the log since that revision is retained, transform and apply it, composing first to limit cost. If not, reply with a resync: send the current snapshot and have the client merge through a three-way diff, or save its changes as a suggestion or copy for the user to reconcile." },
        { t: 'h', text: '6. How is restore different from deleting history?' },
        { t: 'p', text: "Restore appends new operations that transform the current content into the old content. History keeps everything, including the restore, and concurrent editors converge because it is just another edit." },
        { t: 'h', text: '7. How would you support 50,000 people watching a live document?' },
        { t: 'p', text: "Viewers never send ops, so they can be served by a relay tree: the owner sends each batch once per relay, relays push to their viewers, and presence for viewers is aggregated into a count. Batches every half second are enough for watching." },
        { t: 'h', text: '8. How do you keep the latency of local typing low when the document is very large?' },
        { t: 'p', text: "Local edits touch only the replica: use a rope or piece table so inserts are logarithmic, render only the visible part, batch network sends, and transform positions incrementally. The server cost per op depends on how many concurrent ops it must transform against, not on document size." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Conflict problem', 'Says use OT or CRDT.', 'Shows with a concrete two-user example why raw positions diverge and how a transform (or stable ids) fixes it.'],
          ['Ordering', 'Uses timestamps.', 'Single sequencer per document with revisions, explains why that removes the need for harder peer-to-peer properties.'],
          ['Persistence', 'Saves the document periodically.', 'Op log, ack after durable write, snapshots, compaction, history and restore as new ops.'],
          ['Stateful scaling', 'Load balance to any server.', 'Sticky ownership, lease plus fencing, failover replay, client resend with dedupe.'],
          ['Offline', 'Queue the changes.', 'Persisted pending ops, compose then transform, limit set by retained history, CRDT comparison.'],
          ['Extras', 'Mentions cursors.', 'Ephemeral throttled presence, permission checks per op, hot document and viewer fan-out.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Sending the whole document on each change.',
          'Last-writer-wins on document text.',
          'Locking the document or paragraph to prevent conflicts.',
          'Claiming vector clocks or timestamps alone resolve concurrent edits.',
          'Acknowledging edits held only in memory.',
          'No answer to what happens when the server that owns a document dies or a stale owner wakes up.',
          'Hand-waving CRDTs as magic with no cost.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Put the worked example on the whiteboard early. Thirty seconds spent turning 'cat' into 'chats' demonstrates more understanding than naming algorithms, and it leads naturally to the server, the log and the failover discussion." }
      ]
    }
  ],
  takeaways: [
    'Apply edits locally first and reconcile later: locks and whole-document saves cannot give instant, convergent collaboration.',
    'Raw positions diverge under concurrency; OT rewrites positions against concurrent ops, while CRDTs give every element a permanent id so operations commute.',
    'A central sequencer per document means clients transform only against one linear history plus their own pending ops, which keeps OT tractable.',
    'Give each open document one owner server, and protect against stale owners with conditional writes on (doc_id, rev) and an ownership epoch.',
    'Append to a durable operation log before acknowledging; load from a snapshot plus a short tail, and compact old history.',
    'Cursors and presence are ephemeral, throttled and never logged, and must be transformed like any other position.',
    'Offline edits are pending ops persisted on the client; OT is bounded by retained history, which is where CRDTs are stronger.',
    'Fan-out inside one document grows with the square of editors, so cap editors, batch broadcasts and serve viewers through relays.'
  ],
  interviewQuestions: [
    { q: 'Two users concurrently insert text into the word cat. Show how you make both replicas converge.', level: 'SDE-2', hint: 'Transform positions against the concurrent op.', answer: [
      'Ana inserts s at 3, Ben inserts h at 1; naive application gives chast on one side and chats on the other.',
      'Transform: since Ben insert precedes position 3, Ana op becomes insert at 4 on Ben replica; Ben op is unchanged on Ana replica.',
      'Both reach chats. For equal positions use a deterministic tie-break from the server order.',
      'A CRDT alternative: insert after element ids, so no transformation is needed.'
    ] },
    { q: 'OT or CRDT for a web document editor? Defend your choice.', level: 'SDE-3', hint: 'Do you have a server, and how long are users offline?', answer: [
      'With a server always present, OT with a single order needs only pairwise convergence and keeps documents lean.',
      'CRDTs merge in any order, suit offline-first and peer-to-peer, at the cost of per-element metadata and tombstones.',
      'Server concerns such as permissions and validation are natural in the OT design.',
      'State the condition that would flip the decision.'
    ] },
    { q: 'The server that owns a document crashes while three people are editing. What happens?', level: 'SDE-2', hint: 'What was acknowledged?', answer: [
      'Sockets drop; clients keep editing locally.',
      'A new owner is assigned via lease, loads snapshot and replays the log: all acknowledged ops are there.',
      'Clients rejoin with last_rev, receive missed ops (their own committed ones count as acks), rebase pending ops and resend with the same client sequence numbers for dedupe.',
      'A stale old owner is fenced by the conditional write on rev and epoch.'
    ] },
    { q: 'How does version history work and how do you keep storage in check?', level: 'SDE-2', hint: 'Log plus checkpoints.', answer: [
      'Ops are appended with revision numbers; snapshots are taken periodically.',
      'Any revision is the nearest snapshot plus replay.',
      'Compose keystrokes and thin old history to coarse checkpoints, keeping named versions.',
      'Restore appends new ops rather than rewriting history.'
    ] },
    { q: 'How do you handle a user who edits for two days offline?', level: 'SDE-3', hint: 'Pending ops and retained history.', answer: [
      'Persist replica, base_rev and pending ops locally.',
      'On reconnect fetch ops since base_rev, compose both sides, transform and send.',
      'If history was compacted past base_rev, fall back to a three-way merge or keep a copy for the user.',
      'Note that a CRDT would handle this more gracefully.'
    ] }
  ],
  quiz: [
    { q: 'The text is abc. User X inserts Z at position 1 and user Y deletes the character at position 2 (c), concurrently. After transformation, what does Y op become on a replica that already applied X insert, and what is the result?', options: ['delete position 2, giving aZc', 'delete position 1, giving abc', 'delete position 3, giving aZb', 'no-op, giving aZbc'], answer: 2, explain: 'X inserted before position 2, so the character c moved from index 2 to 3. The transformed delete targets 3 and the result is aZb. Applying the original delete at 2 would remove b instead.' },
    { q: 'Why can a server-based OT system avoid the harder peer-to-peer convergence property (TP2)?', options: ['Because the server imposes one linear history, so clients only transform against that history and their own pending ops', 'Because WebSockets deliver in order', 'Because it uses CRDT ids', 'Because documents are small'], answer: 0, explain: 'TP2 is needed when the same ops can be transformed along different paths in different orders. A single authoritative order removes those alternative paths, so pairwise convergence suffices.' },
    { q: 'A session server pauses for 30 seconds, loses its lease, then resumes and tries to commit an edit. What prevents corruption?', options: ['The lease automatically stops its code from running', 'Clients refuse messages from old servers', 'Gateways always know the right server immediately', 'The log rejects the write through a conditional insert on (doc_id, rev) and a stale ownership epoch'], answer: 3, explain: 'A lease cannot stop a paused process from acting later. The storage layer must be the fence: the revision is already taken and the epoch is old, so the write fails.' },
    { q: 'A client reconnects and resends an op whose first copy was committed but whose ack was lost. What happens in a well designed server?', options: ['The op is applied again and the character appears twice', 'The server recognises (client_id, seq) and returns the original ack without reapplying', 'The server rejects the whole session', 'The client must reload the page'], answer: 1, explain: 'The client sequence number is an idempotency key. Without it, at-least-once resending would duplicate text.' },
    { q: 'Which is the main cost of a sequence CRDT compared with server-ordered OT?', options: ['Per-element ids and tombstones increase memory and require cleanup strategy', 'It cannot work offline', 'It needs a central sequencer to converge', 'Operations do not commute'], answer: 0, explain: 'CRDTs buy order independence with metadata. They work offline and without a central sequencer, which is their strength.' },
    { q: 'A document with 100 active editors causes high load on its owner server. What is the most sensible mitigation?', options: ['Split the document across several sequencers', 'Store the whole document on each keystroke', 'Batch and coalesce broadcasts, throttle presence, cap editors and serve extra viewers through relays', 'Lock paragraphs so only one person types'], answer: 2, explain: 'Fan-out grows with the square of editors, so batching and throttling attack the cost directly. Splitting the sequencer would lose the single order that convergence relies on here.' }
  ],
  flashcards: [
    { front: 'Why not send raw positions?', back: 'Concurrent inserts and deletes shift positions, so applying another user op unchanged diverges replicas or edits the wrong character.' },
    { front: 'Operational transformation', back: 'Rewrite an incoming op against concurrent ops so it keeps its intent; replicas converge. Simple when a server orders all ops.' },
    { front: 'Sequence CRDT', back: 'Each element has a permanent unique id; inserts reference a neighbour id and deletes leave tombstones, so ops commute in any order.' },
    { front: 'Client OT state', back: 'At most one batch in flight plus a buffer; incoming server ops are transformed against both, and both are transformed against the server op.' },
    { front: 'Sticky document session', back: 'One server owns each open document and sequences its ops; ownership via consistent hashing or leases.' },
    { front: 'Fencing a stale owner', back: 'Conditional insert on (doc_id, rev) with an ownership epoch makes a paused old server writes fail.' },
    { front: 'Snapshot plus log', back: 'Open a document by loading the latest snapshot and replaying later ops; compact old ops to coarse checkpoints.' },
    { front: 'Restore a version', back: 'Append new ops that turn the current text into the old one; never rewrite history.' },
    { front: 'Presence', back: 'Cursor and selection messages kept in memory, throttled, not logged, transformed by edits, dropped first under load.' },
    { front: 'Strong eventual consistency', back: 'Replicas that received the same operations are identical, even though they may differ while ops are in flight.' }
  ],
  resources: [
    { title: 'Operational transformation', url: 'https://en.wikipedia.org/wiki/Operational_transformation', type: 'article', author: 'Wikipedia', why: 'Vocabulary, convergence properties (TP1, TP2) and history of the approach, including Jupiter and Google Wave.', free: true },
    { title: 'CRDTs: the hard parts', url: 'https://martin.kleppmann.com/2020/07/06/crdt-hard-parts-hydra.html', type: 'video', author: 'Martin Kleppmann', why: 'Why naive CRDT text merging interleaves or misorders, and what a serious design has to handle.', free: true },
    { title: 'How Figma multiplayer technology works', url: 'https://www.figma.com/blog/how-figmas-multiplayer-technology-works/', type: 'article', author: 'Figma', why: 'A server-authoritative design that borrows CRDT ideas, and why they did not use OT.', free: true },
    { title: 'Yjs documentation', url: 'https://docs.yjs.dev', type: 'docs', author: 'Yjs', why: 'A widely used sequence CRDT library with shared types, awareness (presence) and offline support.', free: true },
    { title: 'Automerge', url: 'https://automerge.org', type: 'docs', author: 'Automerge', why: 'Local-first CRDT library; good for understanding offline-first trade-offs.', free: true }
  ],
  sources: [
    { title: 'Google Drive blog: What\'s different about the new Google Docs, conflict resolution', url: 'https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs.html', supports: 'Google Docs merges edits with operational transformation; clients apply edits locally, never send more than one pending change at a time until it is acknowledged, and the server keeps an ordered revision log and transforms late changes against newer revisions.' },
    { title: 'Apache Wave whitepaper: Operational Transformation', url: 'https://svn.apache.org/repos/asf/incubator/wave/whitepapers/operational-transform/operational-transform.html', supports: 'Wave follows the Jupiter client/server OT design: the client waits for the server ack before sending more ops (buffering and composing meanwhile), so the server needs only one OT path per client.' },
    { title: 'Figma blog: How Figma\'s multiplayer technology works', url: 'https://www.figma.com/blog/how-figmas-multiplayer-technology-works/', supports: 'Figma is inspired by CRDTs but is not a true CRDT; the central server defines event order, which removes CRDT overhead.' },
    { title: 'Yjs docs: Internals', url: 'https://docs.yjs.dev/api/internals', supports: 'Yjs is a CRDT implementation that adapts the YATA algorithm.' },
    { title: 'Yjs docs', url: 'https://docs.yjs.dev', supports: 'Yjs documents cover awareness and presence, offline support and shared types.' },
    { title: 'Automerge repository README', url: 'https://github.com/automerge/automerge', supports: 'Automerge is a library of CRDTs with a compact binary format and a sync protocol.' },
    { title: 'Randolph et al., On Consistency of Operational Transformation Approach (arXiv 1302.3292)', url: 'https://arxiv.org/abs/1302.3292', supports: 'TP1 and TP2 are the two transformation properties that together ensure OT convergence for any number of concurrent operations.' }
  ],
  checked: '2026-12-15',
  viz: ['estimation-calculator']
});
