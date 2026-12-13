SDH.addTopic({
  id: 'crdts',
  track: 'distributed',
  kind: 'concept',
  title: 'CRDTs & Conflict Resolution',
  subtitle: 'Data types whose merge always works, so replicas can accept writes anywhere and still converge without coordination.',
  level: 3,
  minutes: 35,
  importance: 1,
  tags: ['crdt', 'conflict-resolution', 'eventual-consistency', 'collaborative-editing', 'ot', 'local-first'],
  prereqs: ['consistency-models', 'time-and-clocks'],
  related: ['quorums', 'replication', 'merkle-anti-entropy', 'cap-theorem', 'multi-region-architecture', 'realtime-comms', 'distributed-locks', 'gossip-protocol'],
  summary: 'A CRDT (conflict-free replicated data type) is a data structure designed so that concurrent updates on different replicas can always be merged automatically, in any order and any number of times, with all replicas converging to the same state. CRDTs power offline-first apps, multi-region counters and collaborative editors, at the price of metadata overhead and an inability to enforce global invariants.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: two people, one shopping list, no signal',
      blocks: [
        { t: 'p', text: "Asha and Ravi share a shopping list on their phones. Both are in a supermarket basement with no signal. Asha adds 'milk' and deletes 'bread'. Ravi adds 'eggs' and also adds 'milk' (he forgot Asha was handling it). When they walk upstairs and the phones sync, what should the list be? If the app simply keeps whichever phone synced last, one person's changes vanish. If it asks them to resolve a conflict, that is a poor experience for a list. A good answer is obvious to a human: the list should contain milk (once), eggs, and not bread. The question is how to make a *computer* produce that answer reliably, on any number of devices, with no server in the middle deciding." },
        { t: 'p', text: "That is the problem **CRDTs** (Conflict-free Replicated Data Types) solve. Their central idea is to design the data type itself so that the merge of any two states is always well defined, and the merge operation has three algebraic properties:" },
        { t: 'list', ordered: false, items: [
          "**Commutative:** merge(A, B) = merge(B, A). The order in which replicas meet does not matter.",
          "**Associative:** merge(merge(A, B), C) = merge(A, merge(B, C)). Grouping does not matter, so any gossip topology works.",
          "**Idempotent:** merge(A, A) = A. Receiving the same update twice does no harm, so at-least-once delivery is enough ([[idempotency-exactly-once]])."
        ] },
        { t: 'p', text: "If merges have these properties, then **any two replicas that have seen the same set of updates are in the same state**, regardless of the order or duplication in which they received them. This guarantee is called **strong eventual consistency** (Shapiro, Preguica, Baquero and Zawirski, 2011): ordinary eventual consistency says replicas *eventually* agree if they eventually communicate, but may need conflict resolution to do so; strong eventual consistency says they agree *immediately* upon having the same updates, with no extra resolution step." },
        { t: 'h', text: 'Why we need it at all' },
        { t: 'p', text: "Whenever more than one replica can accept writes independently (multi-leader or leaderless replication, offline mobile clients, multi-region active-active), concurrent writes to the same data are inevitable. The weaker options are unattractive. **Last-write-wins** using timestamps silently discards one of two concurrent writes and depends on clocks ([[time-and-clocks]]). **Siblings** (Dynamo, Riak) return all conflicting versions and make the application merge them. **Coordination** (locks, consensus) restores a single order but makes writes slow and unavailable during partitions ([[cap-theorem]]). CRDTs choose a fourth route: make the data model itself mergeable, so conflicts resolve themselves in a way the designer decided in advance." },
        { t: 'callout', kind: 'analogy', title: 'Analogy', text: "Think of a set of tally marks kept by several people. Each person only ever adds marks to their own page. The total is the sum of all pages. No matter in which order you collect the pages, or if you accidentally photocopy one twice and discard the duplicate, you get the same total. That is a counter CRDT." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: state-based and operation-based',
      blocks: [
        { t: 'p', text: "There are two main ways to build a CRDT. They are equivalent in power but differ in what travels over the network." },
        { t: 'compare', title: 'State-based (CvRDT) vs operation-based (CmRDT)', items: [
          { name: 'State-based (convergent)', pros: ['Replicas periodically ship their **full state** (or a delta of it); the receiver merges it into its own with a merge function that is the least upper bound in a join semilattice.', 'Needs only unreliable, duplicating, reordering channels: gossip and anti-entropy work as is ([[gossip-protocol]], [[merkle-anti-entropy]]).', 'State only grows in a partial order (monotonic), which is what guarantees convergence.'], cons: ['Shipping large states is expensive; delta-state CRDTs mitigate this by sending only recent changes.', 'State carries metadata (per-replica entries, tombstones).'], useWhen: 'Weak networks, gossip-based systems, anything where you cannot guarantee message delivery order.' },
          { name: 'Operation-based (commutative)', pros: ['Replicas broadcast small **operations** (increment, add x) that are designed to commute.', 'Less bandwidth per update.'], cons: ['Requires a reliable broadcast with **causal delivery** and typically exactly-once or idempotent application of operations.', 'Needs the delivery layer to track causality (vector clocks, see [[time-and-clocks]]).'], useWhen: 'You control the messaging layer (a reliable broadcast or log) and updates are large relative to deltas.' }
        ] },
        { t: 'viz', id: 'vector-clocks', caption: 'Operation-based CRDTs rely on causal delivery and state-based ones on happened-before ordering of states. Vector clocks are how replicas tell concurrent updates from ordered ones.' },
        { t: 'h', text: 'Example 1: the G-Counter (grow-only counter)' },
        { t: 'p', text: "Counting likes across three data centres A, B and C. A single shared integer would need coordination: two replicas increment concurrently and one increment is lost on merge. The G-Counter gives each replica its **own slot** in a vector, and a replica only increments its own slot. The value is the sum of all slots. Merge takes the **element-wise maximum**." },
        { t: 'table', head: ['Step', 'Replica A state [A,B,C]', 'Replica B state', 'Replica C state', 'Value seen at A'], rows: [
          ['Start', '[0,0,0]', '[0,0,0]', '[0,0,0]', '0'],
          ['A gets 2 likes, B gets 3, C gets 1 (all offline from each other)', '[2,0,0]', '[0,3,0]', '[0,0,1]', '2'],
          ['A and B sync: both take max per slot', '[2,3,0]', '[2,3,0]', '[0,0,1]', '5'],
          ['C syncs with A (and A forwards to B)', '[2,3,1]', '[2,3,1]', '[2,3,1]', '6'],
          ['A resends its state to B by accident (duplicate merge)', '[2,3,1]', '[2,3,1]', '[2,3,1]', '6 (idempotent)']
        ], caption: 'Every replica ends at 6, whatever the order of syncs. Max is commutative, associative and idempotent, and each slot only grows.' },
        { t: 'p', text: "**PN-Counter** supports decrements by pairing two G-Counters, P (increments) and N (decrements); value = sum(P) - sum(N), and merge merges each part. This gives you a counter that can go up and down, perfect for 'likes minus unlikes' or stock adjustments, but see the limits below." },
        { t: 'diagram', dir: 'LR', caption: 'Three regions each accept writes locally and exchange state in the background. Any topology and any order of merges reaches the same result.', nodes: [
          { id: 'a', label: 'Region A [2,3,1]', kind: 'db', sub: 'increments slot A' },
          { id: 'b', label: 'Region B [2,3,1]', kind: 'db', sub: 'increments slot B' },
          { id: 'c', label: 'Region C [2,3,1]', kind: 'db', sub: 'increments slot C' },
          { id: 'u', label: 'Local writers', kind: 'client', sub: 'no cross-region wait' }
        ], edges: [
          { from: 'u', to: 'a', label: 'like' },
          { from: 'a', to: 'b', label: 'merge(max)', bidir: true },
          { from: 'b', to: 'c', label: 'merge(max)', bidir: true },
          { from: 'a', to: 'c', label: 'merge(max)', bidir: true, dashed: true }
        ] },
        { t: 'h', text: 'Example 2: the OR-Set (observed-remove set)' },
        { t: 'p', text: "Sets are trickier, because add and remove conflict. A naive set CRDT with a remove that always wins (2P-Set) can never re-add an element; one where the later timestamp wins loses data and depends on clocks. The **OR-Set** gives every add a unique tag. A remove deletes only the tags it has actually **observed**. So an add concurrent with a remove survives: the remove never saw the new tag." },
        { t: 'table', head: ['Step', 'Replica 1', 'Replica 2', 'Comment'], rows: [
          ['1. Replica 1 adds milk', '{milk: t1}', '{}', 'tag t1 is unique (replica id + counter)'],
          ['2. Sync 1 to 2', '{milk: t1}', '{milk: t1}', 'Both see t1'],
          ['3. Replica 2 removes milk (concurrently with step 4)', '{milk: t1}', '{}', 'Remove records "t1 removed"'],
          ['4. Replica 1 adds milk again', '{milk: t1, t2}', '{}', 'New tag t2, unseen by replica 2'],
          ['5. Sync and merge', '{milk: t2}', '{milk: t2}', 't1 removed, t2 survives: milk is present (add wins)']
        ], caption: 'Add-wins semantics: an element is present if it has at least one added tag that has not been removed. No clock needed.' },
        { t: 'p', text: "This is exactly what the shopping-list story needs: Asha's delete of bread removes the tag she saw, Ravi's concurrent add of milk survives, and the two milk adds either merge into one element or display once. The design choice 'add wins over concurrent remove' is deliberate and part of the type's specification; a **remove-wins** variant also exists. CRDT design is about picking the merge semantics that suit the application." },
        { t: 'h', text: 'Registers: LWW and multi-value' },
        { t: 'list', ordered: false, items: [
          "**LWW-Register** keeps the value with the highest (timestamp, replica id). It is trivially a CRDT (max over a total order), but concurrent writes are resolved by arbitrary clock order and one is silently lost. Skewed clocks can make an old write win. Acceptable for 'last seen online', profile fields, per-property edits in a design tool.",
          "**MV-Register** (multi-value) keeps *all* concurrent values (siblings), determined by version vectors, and lets the application or user choose. This is the model of Dynamo's shopping cart and Riak's siblings, formalised as a CRDT.",
          "**Maps and flags.** Compose CRDTs: a map from keys to CRDT values (Riak Maps, Automerge documents, JSON CRDTs) is itself a CRDT. Enable and disable flags have the same add-wins or remove-wins choice as sets."
        ] }
      ]
    },
    {
      id: 'sequences',
      title: 'Sequence CRDTs: collaborative text',
      blocks: [
        { t: 'p', text: "Text editing is the hard and most visible case. A document is a sequence of characters, and the natural way to refer to a position, 'insert X at index 3', breaks under concurrency. Suppose the text is `AB`. User 1 inserts `X` at index 1 (`AXB`). User 2 concurrently inserts `Y` at index 1 (`AYB`). If each user applies the other's operation literally, user 1 ends with `AYXB` and user 2 with `AXYB`: the replicas **diverge**, because 'index 1' meant different things after the other edit." },
        { t: 'h', text: 'Idea: give every character a stable, ordered identity' },
        { t: 'p', text: "Sequence CRDTs stop using indexes and instead give each character a unique **identifier** that defines its place relative to others and never changes. Two families dominate:" },
        { t: 'list', ordered: false, items: [
          "**Dense position identifiers** (Logoot, LSEQ, Treedoc): each character has a position drawn from a dense, totally ordered space such as fractions or lists of integers. To insert between two neighbours, generate a position strictly between theirs, tagged with the replica id to break ties.",
          "**Linked or tree structures** (RGA, used in Automerge; YATA, used in Yjs): each insertion records the identity of the character it was inserted after (its left neighbour) plus a unique id, forming a tree; a deterministic traversal rule orders concurrent siblings."
        ] },
        { t: 'table', head: ['Character', 'Position id', 'Origin'], rows: [
          ['A', '(1.0, r0)', 'initial text'],
          ['X', '(1.5, r1)', 'user 1 inserts between A and B'],
          ['Y', '(1.5, r2)', 'user 2 concurrently inserts between A and B'],
          ['B', '(2.0, r0)', 'initial text']
        ], caption: 'Sort by (number, replica id): A, X, Y, B. Both users compute the same order without talking to each other. Real systems use arbitrary-precision or list-based positions rather than floats.' },
        { t: 'p', text: "**Deletion** cannot simply remove the character, because a concurrent insert may refer to it as its neighbour. Instead the character is marked deleted (a **tombstone**) and hidden from the visible text. Over time tombstones and identifiers accumulate, which is the principal cost of sequence CRDTs. Implementations compress runs of consecutive characters typed by one user into a single block, and can **garbage collect** tombstones once every replica is known to have seen the delete (causal stability), which is difficult in open networks. Yjs and Automerge report very good practical memory and speed after these optimisations; the original naive designs were far heavier." },
        { t: 'callout', kind: 'warn', title: 'Interleaving anomalies', text: "Merge-correct is not the same as intention-preserving. If two users type words at the same spot concurrently, some CRDT algorithms can interleave the letters ('HWeolrllod'). Modern designs reduce this: RGA and Yjs avoid it for the common left-to-right typing case but can still interleave in some other insertion orders, and Fugue was designed to minimise it in general. This is an active research area, and a good example of why 'converges' is the minimum, not the whole requirement." }
      ]
    },
    {
      id: 'variants',
      title: 'CRDTs vs operational transformation, and when to use which',
      blocks: [
        { t: 'p', text: "Before CRDTs, collaborative editing was built on **operational transformation (OT)**, introduced in 1989 and used in Google Wave and Google Docs. In OT, operations are expressed by index ('insert X at 1'). When a concurrent operation arrives, it is **transformed** against the operations that happened meanwhile, so that its index still means what its author meant. In the AXB example, user 2's insert is shifted past user 1's insertion, giving the same final text on both sides, provided a transformation function exists for every pair of operation types and satisfies convergence properties that are notoriously hard to prove correct." },
        { t: 'compare', title: 'OT vs CRDT', items: [
          { name: 'Operational transformation', pros: ['Small metadata: operations are index-based, no per-character identifiers.', 'Mature in production for text (Google Docs).', 'Natural fit for a central server that orders operations.'], cons: ['Transformation functions are intricate; many published algorithms were later shown incorrect.', 'Practical implementations need a central server (or complicated protocols) to establish order, so offline and peer-to-peer are hard.', 'Generalising to rich data types is laborious.'], useWhen: 'You already have a central authoritative server, an online-first editor and mostly text.' },
          { name: 'CRDT', pros: ['Convergence follows from the data type, not from ordering protocols; correctness is easier to reason about.', 'Works offline, peer-to-peer, across regions; any topology of syncing.', 'General: counters, sets, maps, text, trees, JSON documents.'], cons: ['Metadata overhead (identifiers, tombstones, version vectors), mitigated by compaction.', 'Cannot enforce global invariants by itself.', 'Merge semantics are baked in; you must accept add-wins or last-writer-wins decisions.'], useWhen: 'Offline-first, peer-to-peer or multi-region active-active; you want automatic convergence without a coordinator.' }
        ] },
        { t: 'callout', kind: 'note', title: 'Figma is not a pure CRDT', text: "Figma has described its multiplayer system as inspired by CRDTs but using a central server as the authority: documents are maps of objects with properties, and conflicts are resolved at the property level with last-writer-wins, with the server deciding the order. This simplification works because design objects are mostly independent. Not every production collaborative system is a textbook CRDT, and the central-server shortcut removes some CRDT complexity at the cost of offline and peer-to-peer freedom." },
        { t: 'h', text: 'Delta-state and the bandwidth question' },
        { t: 'p', text: "Shipping a whole counter vector or set on every sync is wasteful when only one element changed. **Delta-state CRDTs** ship small 'deltas' that are themselves states and can be merged with the same function, getting the robustness of state-based (duplicates and reordering are fine) with bandwidth close to operation-based. Most modern libraries and databases use deltas. Combined with anti-entropy digests, a replica can ask 'send me everything newer than this version vector' and receive only what it is missing." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and limits',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**No global invariants.** CRDTs guarantee convergence, not business rules. A PN-Counter cannot guarantee that a balance stays non-negative: two replicas can each approve a withdrawal of 80 from a balance of 100 and merge to minus 60. Uniqueness (one winner of a username), bounded resources (the last seat) and referential integrity need coordination. Techniques include **escrow or reservations** (split a budget of 100 into 50 per region so each region can decide locally), bounded counters, or routing those operations through a consensus path ([[consensus-raft-paxos]]). This relates to the CALM theorem: programs that are monotonic need no coordination; non-monotonic steps (checking a bound, deleting with finality) do.",
          "**Metadata growth.** Version vectors scale with the number of replicas; tombstones accumulate; OR-Set tags multiply. Garbage collection needs agreement on what everyone has seen. In systems with many short-lived clients (mobile), this requires care, for example collapsing client ids.",
          "**Merge semantics are a product decision.** Add-wins or remove-wins? Last-writer-wins or keep siblings? Users will see the consequences: a deleted item that reappears, an edit that is overwritten. Choose consciously and document it.",
          "**Intent versus convergence.** Replicas converge, but the merged result may be semantically odd (two people both fix the same typo, giving doubled text; concurrent edits to a sentence produce grammatical nonsense). Humans still need to read the result.",
          "**Debuggability and security.** Because any replica can write, malicious or buggy clients can corrupt shared state in ways that propagate everywhere. Validate operations and keep history to roll back.",
          "**Eventual, not instantaneous.** Strong eventual consistency means replicas agree once they exchange updates. During partitions they differ ([[consistency-models]]). Read-your-writes is easy locally; seeing others' changes takes sync time."
        ] },
        { t: 'table', head: ['Need', 'CRDT a good fit?', 'Reason'], rows: [
          ['Offline-capable notes, lists, documents', 'Yes', 'Automatic merge after reconnect'],
          ['Likes, view counts, metrics across regions', 'Yes', 'Counters converge; small errors tolerated'],
          ['Presence, cursors, online status', 'Yes', 'Last-writer-wins registers with TTL'],
          ['Shopping cart', 'Yes (OR-Set)', 'Add-wins avoids losing items'],
          ['Bank balance with overdraft limit', 'No (alone)', 'Needs invariant checking; use consensus or escrow'],
          ['Unique username claim', 'No', 'Requires global uniqueness; use a consensus-backed store'],
          ['Ticket inventory with the last seat', 'Partly', 'Escrow per region plus consensus for the final unit']
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Where CRDTs are used',
      blocks: [
        { t: 'table', head: ['System or product', 'Use of CRDTs', 'Notes'], rows: [
          ['Riak (KV 2.0+)', 'Built-in data types: counters, sets, maps, flags, registers.', 'Added to give developers conflict-free types instead of manual sibling resolution. Used in chat and gaming back ends (Riak documentation cites such cases).'],
          ['Redis Enterprise Active-Active', 'Conflict-free replicated databases across regions with CRDT-based types (counters, sets, strings and others).', 'Lets geo-distributed clusters accept local writes and converge.'],
          ['Automerge and Yjs', 'Open-source libraries for JSON-like documents and text.', 'Used for local-first apps and collaborative editors; Yjs powers editors integrated with many UI frameworks.'],
          ['Local-first software (Ink & Switch)', 'Research and tools around apps that keep data on the device and sync via CRDTs.', 'Describes the user-experience argument: offline, fast, owned by the user.'],
          ['SoundCloud Roshi', 'LWW-element-set stored on Redis for timeline-like data.', 'An early public production use of a set CRDT.'],
          ['Phoenix Presence (Elixir)', 'Tracks who is online using a delta-based CRDT, no central coordinator.', 'Presence data tolerates eventual consistency.'],
          ['Collaborative editors and design tools', 'Varied: some CRDT-based, some OT, some hybrids (Figma uses a server-ordered design).', 'Pure CRDT is not the only way to get real-time collaboration.'],
          ['Dynamo-style stores', 'Dynamo shopping cart merge by union; Cassandra counters and LWW cells.', 'Cassandra uses per-cell last-write-wins; its counters are a different mechanism from the pure CRDT counter.']
        ], caption: 'Hedged to widely documented facts; check the vendor documentation for current feature sets.' }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "CRDTs are an advanced, lower-frequency topic. They come up in 'design Google Docs or a collaborative whiteboard', 'design a notes app that works offline', 'design a globally distributed like counter or presence service', and when an interviewer asks how multi-leader or leaderless replication resolves conflicts ([[replication]], [[quorums]]). Knowing them marks a candidate who has gone beyond last-write-wins." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A CRDT is a data type whose merge function is commutative, associative and idempotent, so replicas can accept writes independently, exchange state or operations in any order with duplicates, and still converge: strong eventual consistency without coordination. A grow-only counter keeps one slot per replica and merges by element-wise max; an OR-Set tags each add so a concurrent add survives a remove. For collaborative text, sequence CRDTs give every character a unique ordered id. The cost is metadata and tombstones, and they cannot enforce invariants like non-negative balances; that needs coordination." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'How is this different from last-write-wins?'** LWW discards one of two concurrent writes and relies on clocks. A CRDT merges both according to a type-specific rule.",
          "**'State-based or op-based?'** State-based is robust to duplication and reordering (gossip friendly) but ships more bytes; op-based is compact but needs causal, reliable delivery. Deltas are the practical middle.",
          "**'Can you build a bank account with CRDTs?'** Counters yes; the non-negative invariant no. Use escrow or coordinate withdrawals.",
          "**'CRDT versus OT?'** OT transforms index-based operations and in practice depends on a central server; CRDTs bake identity into the data and work peer-to-peer and offline, at the cost of metadata.",
          "**'How do you delete?'** Tombstones plus garbage collection once all replicas have seen the delete.",
          "**'What is the downside of add-wins?'** A deleted item can reappear if someone concurrently re-adds it; sometimes that is exactly what users want, sometimes not."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Giving a concrete example (G-Counter merge with numbers), stating the algebraic properties, naming the invariant limitation and its mitigation (escrow, reservations, coordination), and contrasting with OT and with LWW. Also noting that you can often use a CRDT for the 'soft' parts of a system (counters, presence) and strong consistency for the 'hard' parts (money, uniqueness)." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Using a CRDT counter for a bounded resource.** Inventory or balances need invariants; a PN-Counter will oversell. Use reservations or consensus for the last units.",
          "**Assuming LWW is a CRDT without cost.** It converges, but it silently loses concurrent writes and trusts clocks. Pair it with hybrid logical clocks and accept the loss only where harmless.",
          "**Unbounded metadata.** Never compacting tombstones, or giving each short-lived client its own version-vector entry, balloons state. Plan garbage collection and replica-id management.",
          "**Op-based CRDT on an unreliable channel.** Lost or reordered operations break convergence. Use a reliable causal broadcast or choose a state-based or delta design.",
          "**Not specifying the merge semantics.** 'It auto-merges' is not a design. Say whether add or remove wins, and what happens to concurrent edits to the same field.",
          "**Assuming users agree with the merge.** Converged does not mean sensible. Provide history, undo, and visibility of conflicts where it matters.",
          "**Believing CRDTs remove the need for anti-entropy.** Replicas still need to exchange state; gossip or Merkle-tree-assisted sync does the actual transfer ([[merkle-anti-entropy]]).",
          "**Using CRDTs where one writer exists.** If a single leader orders all updates, ordinary replication is simpler and cheaper."
        ] }
      ]
    }
  ],
  takeaways: [
    "A CRDT is a replicated data type whose merge is commutative, associative and idempotent, giving strong eventual consistency without coordination.",
    "State-based CRDTs ship state and merge by least upper bound; operation-based ones ship commuting operations and need reliable causal delivery; deltas combine the strengths.",
    "G-Counter: one slot per replica, increment own slot, merge by element-wise max, value is the sum; PN-Counter pairs two of them.",
    "OR-Set tags every add and removes only observed tags, so a concurrent add survives a remove (add-wins) without clocks.",
    "Sequence CRDTs (RGA, Logoot, Yjs) give each character a stable ordered id with tombstones for deletes, trading metadata for convergence in text editing.",
    "CRDTs cannot enforce global invariants such as non-negative balances or uniqueness; use escrow, reservations or consensus for those parts.",
    "Versus OT: CRDTs work offline and peer to peer with correctness by construction but cost metadata; OT is lighter but in practice leans on a central server."
  ],
  interviewQuestions: [
    { q: 'What makes a data type a CRDT, and how does it differ from last-write-wins?', level: 'SDE-2', hint: 'Merge properties and strong eventual consistency.', answer: [
      'Merge of two states is commutative, associative and idempotent, so replicas that have seen the same updates have the same state regardless of order or duplicates (strong eventual consistency).',
      'LWW keeps one concurrent write by timestamp and discards the other; it depends on clocks and loses data.',
      'A CRDT specifies a type-aware merge that retains information (sum of increments, union of tagged adds).',
      'Examples: G-Counter, PN-Counter, OR-Set, MV-Register, sequence CRDTs.'
    ] },
    { q: 'Design a like counter for a global app with active-active regions using a CRDT. What happens during a partition and what are the limits?', level: 'SDE-2', hint: 'G-Counter per region.', answer: [
      'PN-Counter or G-Counter with one slot per region; each region increments locally with no cross-region latency.',
      'Regions replicate state or deltas by anti-entropy; merge by element-wise max; the total is the sum.',
      'During a partition each side keeps counting; after healing, totals converge exactly, nothing is lost or double counted.',
      'Limits: the total is stale during partitions; cannot enforce a cap such as "at most 1,000 likes"; slot count grows with regions, not users.'
    ] },
    { q: 'Two users concurrently edit a shared document. Explain how a sequence CRDT merges their inserts and handles deletes.', level: 'SDE-3', hint: 'Stable identifiers and tombstones.', answer: [
      'Each character has a unique ordered identifier (dense position or reference to its left neighbour plus an id), so position never depends on shifting indexes.',
      'Concurrent inserts between the same neighbours are ordered deterministically by the identifier tiebreak (replica id), giving the same order on all replicas.',
      'Deletes mark characters as tombstones so later concurrent inserts can still anchor to them; tombstones are compacted once all replicas have seen them.',
      'Overheads: identifiers and tombstones per character, mitigated by run-length merging; watch for interleaving anomalies.'
    ] },
    { q: 'When would you choose OT over CRDTs, or neither?', level: 'SDE-3', hint: 'Central server and offline needs.', answer: [
      'OT suits an online-first editor with an authoritative server that orders operations and wants low metadata (Google Docs history).',
      'CRDTs suit offline-first, peer-to-peer or multi-region apps, or rich data types where writing transformation functions is error-prone.',
      'Neither is needed when a single leader serialises all writes and conflicts are rare; use plain replication or per-field last-writer-wins with a server (as Figma does for object properties).',
      'For invariants like inventory or balances use consensus or escrow instead.'
    ] }
  ],
  quiz: [
    { q: 'Three replicas of a G-Counter hold [4,0,0], [0,2,0] and [0,0,5]. They merge in some order, then merge again with a duplicate of [0,2,0]. What do they converge to?', options: ['[4,2,5] with value 11, because max is idempotent', '[4,2,5] with value 22, because the duplicate is added again', '[4,0,0], the first state wins', 'It depends on merge order'], answer: 0, explain: 'Element-wise max is commutative, associative and idempotent, so order and duplicates do not matter: each slot ends at its largest value, 4, 2 and 5, giving a total of 11. Summing instead of taking max would double count duplicates.' },
    { q: 'In an OR-Set, replica 1 adds "milk" (tag t1) and syncs to replica 2. Replica 2 removes milk, while concurrently replica 1 adds milk again (tag t2). After merging, what is the set?', options: ['Empty, because remove always wins', 'Contains milk, because the new add tag t2 was not observed by the remove', 'Contains milk twice', 'The merge is undefined and needs a human'], answer: 1, explain: 'A remove deletes only the tags it observed (t1). The concurrent add created t2, which survives, so milk is present. This add-wins behaviour is designed in, and needs no clocks.' },
    { q: 'A PN-Counter tracks stock of 1 unit across two regions. Each region sells the last unit concurrently. What is the outcome after merge?', options: ['One sale is rejected automatically', 'The counter blocks until regions agree', 'Stock becomes -1: convergence holds but the invariant is violated', 'The earlier sale wins by timestamp'], answer: 2, explain: 'CRDTs guarantee convergence, not business invariants. Each region decrements locally and merge adds both decrements. Preventing overselling requires escrow or reserved quotas, or consensus for the last units.' },
    { q: 'Why do sequence CRDTs mark deleted characters with tombstones instead of removing them?', options: ['To save memory', 'Because deletes are not commutative', 'To support undo only', 'Because concurrent inserts may reference the deleted character as an anchor, and every replica must still be able to place them'], answer: 3, explain: 'A concurrent insert might say "after character c". If c vanished on some replicas, they could not position it. Tombstones keep anchors until every replica has seen the delete, then they can be garbage collected.' },
    { q: 'You choose an operation-based CRDT, but your messaging layer can drop and reorder messages. What is the likely consequence?', options: ['Nothing, CRDTs always converge', 'Replicas may diverge, since op-based CRDTs need reliable causal delivery', 'The merge becomes idempotent automatically', 'You get strong consistency instead'], answer: 1, explain: 'Operation-based types assume commuting ops delivered reliably and in causal order. Without that guarantee, lost operations leave replicas permanently different. State-based or delta CRDTs tolerate loss, duplication and reordering.' },
    { q: 'Which statement about LWW-Register is correct?', options: ['It never loses concurrent writes', 'It is a valid CRDT but silently discards one of two concurrent writes and depends on timestamp quality', 'It requires consensus', 'It cannot be merged commutatively'], answer: 1, explain: 'LWW picks the maximum (timestamp, replica id), which is commutative, associative and idempotent, so it converges. But one concurrent write is lost, and clock skew can let an older write win.' }
  ],
  flashcards: [
    { front: 'CRDT', back: 'Conflict-free replicated data type: replicas update independently and merge automatically; merge is commutative, associative, idempotent, giving strong eventual consistency.' },
    { front: 'Strong eventual consistency', back: 'Any two replicas that have received the same set of updates are in the same state, regardless of order or duplication. No extra conflict resolution step.' },
    { front: 'State-based vs op-based CRDT', back: 'State-based ships state and merges via least upper bound (tolerates duplicate and reordered messages). Op-based ships commuting operations, needing reliable causal delivery. Delta-state ships small state fragments.' },
    { front: 'G-Counter', back: 'Vector with one slot per replica; each increments only its own slot; merge is element-wise max; value is the sum. PN-Counter uses two G-Counters for increments and decrements.' },
    { front: 'OR-Set', back: 'Each add gets a unique tag; remove deletes only observed tags; a concurrent add survives (add-wins). Avoids the 2P-Set limitation of never re-adding.' },
    { front: 'LWW-Register', back: 'Keeps the value with the highest (timestamp, replica id). Converges but loses concurrent writes and trusts clocks.' },
    { front: 'MV-Register', back: 'Keeps all concurrent values as siblings, determined with version vectors; the application or user resolves them (Dynamo cart, Riak).' },
    { front: 'Sequence CRDT (RGA, Logoot, YATA)', back: 'Gives each character a unique, stable, ordered identifier instead of an index; deletes use tombstones. Basis of Automerge and Yjs text.' },
    { front: 'CRDT limits', back: 'Cannot enforce global invariants (non-negative balance, uniqueness, last seat) without coordination or escrow; metadata and tombstones grow; merge semantics are a product decision.' },
    { front: 'CRDT vs OT', back: 'OT transforms index-based ops and in practice relies on a central server. CRDTs embed identity in data, work offline and peer to peer, cost more metadata.' }
  ],
  resources: [
    { title: 'CRDTs: Conflict-free Replicated Data Types (resource hub)', url: 'https://crdt.tech', type: 'article', author: 'CRDT community', why: 'Curated entry point: papers, implementations and talks, including beginner overviews.', free: true },
    { title: 'Conflict-free Replicated Data Types (Shapiro et al., 2011)', url: 'https://inria.hal.science/inria-00555588/document', type: 'paper', author: 'Shapiro, Preguica, Baquero, Zawirski', why: 'The foundational paper defining state-based and operation-based CRDTs and strong eventual consistency.', free: true },
    { title: 'Local-first software: you own your data, in spite of the cloud', url: 'https://www.inkandswitch.com/local-first/', type: 'article', author: 'Kleppmann, Wiggins, van Hardenberg, McGranaghan', why: 'The motivation: why offline-first apps with CRDTs improve ownership and speed.', free: true },
    { title: 'How Figma\'s multiplayer technology works', url: 'https://www.figma.com/blog/how-figmas-multiplayer-technology-works/', type: 'article', author: 'Evan Wallace, Figma', why: 'A practical comparison with OT and CRDTs and the pragmatic server-ordered design they chose.', free: true },
    { title: 'Riak data types (CRDTs)', url: 'https://docs.riak.com/riak/kv/latest/learn/concepts/crdts/index.html', type: 'docs', author: 'Riak', why: 'Concrete counters, sets, maps and flags offered by a production database.', free: true },
    { title: 'Yjs: shared data types for building collaborative software', url: 'https://github.com/yjs/yjs', type: 'repo', author: 'Kevin Jahns', why: 'A widely used CRDT implementation; read the docs on shared types and updates.', free: true }
  ],
  viz: ['vector-clocks']
});
