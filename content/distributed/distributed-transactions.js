SDH.addTopic({
  id: 'distributed-transactions',
  track: 'distributed',
  kind: 'concept',
  title: 'Distributed Transactions: 2PC & 3PC',
  subtitle: 'All-or-nothing across machines is possible, but the price is blocking, latency and coupled availability.',
  level: 3,
  minutes: 35,
  importance: 3,
  tags: ['2pc', '3pc', 'xa', 'atomic-commit', 'spanner', 'transactions', 'coordinator'],
  prereqs: ['transactions-acid', 'consensus-raft-paxos'],
  related: ['saga-pattern', 'outbox-pattern', 'idempotency-exactly-once', 'data-management-microservices', 'isolation-levels-mvcc', 'distributed-locks', 'failure-detection', 'cap-theorem'],
  summary: 'A distributed transaction makes updates on several nodes or services commit atomically or not at all. Two-phase commit does this with a prepare vote and a commit decision, but a crashed coordinator can leave participants blocked holding locks. Spanner hides the problem by running 2PC over Paxos groups; most microservice architectures avoid it and use sagas.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the wedding ceremony',
      blocks: [
        { t: 'p', text: "You move 100 rupees from your account at Bank A to a friend at Bank B. The two banks run separate databases. A single-machine transaction would make this trivial: BEGIN, subtract, add, COMMIT, and the database guarantees either both happen or neither ([[transactions-acid]]). Here there is no single database. If Bank A subtracts and then Bank B crashes before adding, 100 rupees have vanished. If you add first and Bank A then refuses (insufficient funds), 100 rupees have been created from nothing." },
        { t: 'p', text: "What you want is **atomic commit** across nodes: every participant commits, or every participant aborts, even if machines crash and messages are lost. The simplest protocol for this is **two-phase commit (2PC)**, and its structure is the one you already know from a wedding. The officiant (the **coordinator**) first asks each party 'do you take this person?' (phase one, the vote). Only after both say yes does the officiant say 'I now pronounce you married' (phase two, the decision). After saying yes, neither party may change their mind; they must wait for the officiant's word. And that last sentence is the whole story of why 2PC is both correct and painful." },
        { t: 'h', text: 'What is at stake' },
        { t: 'list', ordered: false, items: [
          "**Atomicity:** all updates apply or none do. This is the property 2PC gives.",
          "**Isolation:** others should not see half the transaction. Usually obtained by holding locks until the transaction ends, so locks live across the network.",
          "**Durability:** once committed, it must survive crashes of any participant. Each participant logs its decisions to disk before acting on them."
        ] },
        { t: 'callout', kind: 'note', title: 'Two meanings of distributed transaction', text: "**Database-internal:** a single database product (Spanner, CockroachDB, a sharded MySQL cluster with a transaction layer, Kafka) coordinates several of its own nodes. The software is homogeneous and can be built for this. **Heterogeneous:** different technologies (a Postgres database and a message broker, or two services) joined by a standard such as XA. This is much harder, since you are limited by the least capable participant." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Two-phase commit in full',
      blocks: [
        { t: 'p', text: "Cast: one **coordinator** (also called transaction manager) and N **participants** (resource managers), each owning part of the data. The client asks the coordinator to commit a transaction whose work has already been done on the participants, with changes tentatively applied and locks held." },
        { t: 'steps', title: 'The protocol', items: [
          { title: 'Phase 1: prepare (voting)', text: "The coordinator sends PREPARE to every participant. Each participant checks it can commit (constraints satisfied, no conflicts, enough disk). If yes, it **durably writes a PREPARED record** (redo information plus its locks) to its log, then replies YES. From this instant it has surrendered the right to abort on its own: it promised to commit if told to. If it cannot commit, it aborts locally and replies NO." },
          { title: 'Decision point', text: "If every vote is YES, the coordinator **writes COMMIT to its own durable log**. This write is the **commit point**: the transaction is now committed in principle, even if no participant has heard yet. If any vote is NO, or a participant timed out, the coordinator logs ABORT." },
          { title: 'Phase 2: commit or abort', text: "The coordinator sends the decision to all participants. Each writes the outcome to its log, applies it, releases its locks and sends an ACK." },
          { title: 'Forget', text: "After all ACKs, the coordinator may delete its transaction record." }
        ] },
        { t: 'sequence', caption: 'Happy path of 2PC with two participants. Note the two forced log writes at each participant and the one at the coordinator.', actors: [{ id: 'c', label: 'Coordinator' }, { id: 'a', label: 'Participant A (Bank A)' }, { id: 'b', label: 'Participant B (Bank B)' }], steps: [
          { from: 'c', to: 'a', text: 'PREPARE tx42' },
          { from: 'c', to: 'b', text: 'PREPARE tx42' },
          { from: 'a', to: 'a', text: 'log PREPARED, keep locks', dashed: true },
          { from: 'b', to: 'b', text: 'log PREPARED, keep locks', dashed: true },
          { from: 'a', to: 'c', text: 'YES' },
          { from: 'b', to: 'c', text: 'YES' },
          { from: 'c', to: 'c', text: 'log COMMIT tx42 (commit point)', dashed: true },
          { from: 'c', to: 'a', text: 'COMMIT' },
          { from: 'c', to: 'b', text: 'COMMIT' },
          { from: 'a', to: 'c', text: 'ACK: released locks', dashed: true },
          { from: 'b', to: 'c', text: 'ACK: released locks', dashed: true }
        ] },
        { t: 'viz', id: 'two-phase-commit', caption: 'Crash the coordinator or a participant at different moments and see which states are safe and which leave participants blocked.' },
        { t: 'h', text: 'Cost' },
        { t: 'list', ordered: false, items: [
          "**Messages:** about 4N per transaction (prepare, vote, decision, ack).",
          "**Latency:** two network round trips plus at least two durable disk writes on the critical path (a participant PREPARED write, then the coordinator COMMIT write; participants also write the outcome). With 5 ms between nodes and 2 ms fsync that is on the order of 15 to 25 ms per commit, against well under 1 ms for a single-node commit with a local log write.",
          "**Lock hold time:** locks are held from the start of the transaction through the end of phase two, and across at least one extra round trip compared with a local commit. Hot rows become bottlenecks: if a row is locked for 20 ms per transaction, throughput on that row is capped near 50 transactions per second.",
          "**Throughput:** DDIA notes reports of order-of-magnitude slowdowns for MySQL XA transactions compared with single-node ones. Treat numbers as indicative; the cause is the extra round trips and fsyncs plus longer lock holding."
        ] }
      ]
    },
    {
      id: 'failures',
      title: 'Failure analysis: where 2PC blocks',
      blocks: [
        { t: 'p', text: "2PC's correctness (atomicity) is easy to see: the coordinator decides once, and everybody obeys. Its weakness is **liveness**: some crash timings leave participants unable to finish. Walk through each failure point." },
        { t: 'table', head: ['Failure point', 'What happens', 'Safe?', 'Blocked?'], rows: [
          ['Participant crashes before voting', 'Coordinator times out waiting for vote and decides ABORT. Others roll back.', 'Yes', 'No: brief delay'],
          ['Participant votes NO or cannot prepare', 'Coordinator aborts everywhere.', 'Yes', 'No'],
          ['Participant crashes after voting YES, before decision arrives', 'On restart it finds PREPARED in its log, asks the coordinator for the outcome, and applies it. Its locks remain meanwhile.', 'Yes', 'Only that participant data is locked until it returns'],
          ['Coordinator crashes before the commit point (during phase 1)', 'Participants that voted YES are **in doubt**: cannot commit (no decision) and cannot abort (the coordinator might have decided commit with another participant). They wait.', 'Yes', 'YES: blocked, holding locks'],
          ['Coordinator crashes after logging COMMIT, before sending', 'On recovery the coordinator reads its log and resends. Until then participants are in doubt.', 'Yes', 'YES, until coordinator returns'],
          ['COMMIT message lost to one participant', 'Participant stays in doubt; on timeout it asks the coordinator (or peers) for the outcome.', 'Yes', 'Until it hears'],
          ['Network partition separates coordinator from some participants', 'Same as coordinator crash for those participants.', 'Yes', 'YES, until healed']
        ], caption: 'Safety (atomicity) holds in every case; liveness does not.' },
        { t: 'h', text: 'Why in-doubt participants cannot just decide' },
        { t: 'p', text: "Suppose participant A voted YES and the coordinator then vanished. A cannot abort: the coordinator may have already told B to commit. A cannot commit: the coordinator may have decided abort after hearing NO from C. A could ask B and C. If B knows the outcome, A can learn it (the **cooperative termination protocol**). But if every reachable participant is also merely in doubt, and the one machine that knows the answer is down, everyone waits. And while they wait, each holds row locks, so other transactions touching those rows queue behind them and the blocking spreads." },
        { t: 'sequence', caption: 'The classic blocking scenario: coordinator dies between phases.', actors: [{ id: 'c', label: 'Coordinator' }, { id: 'a', label: 'Participant A' }, { id: 'b', label: 'Participant B' }], steps: [
          { from: 'c', to: 'a', text: 'PREPARE' },
          { from: 'c', to: 'b', text: 'PREPARE' },
          { from: 'a', to: 'c', text: 'YES (A is now in doubt)' },
          { from: 'b', to: 'c', text: 'YES (B is now in doubt)' },
          { from: 'c', to: 'c', text: 'CRASH before sending any decision', dashed: true },
          { from: 'a', to: 'b', text: 'what did you hear?', dashed: true, note: 'B also knows nothing. Both hold locks until the coordinator restarts and reads its log.' }
        ] },
        { t: 'callout', kind: 'warn', title: 'In-doubt transactions in the wild', text: "PostgreSQL has `PREPARE TRANSACTION` for this purpose, and its documentation warns that a prepared transaction that is never resolved keeps holding locks and blocks vacuum, so orphaned ones must be hunted down. XA-based Java systems have the equivalent: transactions in the 'prepared' state after a transaction-manager crash, resolved by hand or heuristic commit/rollback, which can break atomicity if the heuristic guess is wrong." },
        { t: 'h', text: 'Making the coordinator not a single point of failure' },
        { t: 'p', text: "The cure for blocking is to make the decision durable in a place that does not disappear: **replicate the coordinator state with consensus** ([[consensus-raft-paxos]]). If the coordinator is itself a Paxos or Raft group, a crash of its leader leads to a new leader that has the logged decision and finishes the job. This is exactly the idea behind Spanner, below. It does not remove the extra latency; it removes indefinite blocking by one machine." }
      ]
    },
    {
      id: 'variants',
      title: '3PC, Spanner-style, XA and friends',
      blocks: [
        { t: 'h', text: 'Three-phase commit' },
        { t: 'p', text: "**3PC** (Skeen, 1981) inserts a **pre-commit** phase between the vote and the final commit: after unanimous YES, the coordinator sends PRE-COMMIT; participants ack; only then does it send COMMIT. The key invariant: no participant commits unless every participant knows that all voted YES. If the coordinator dies, the survivors can run a recovery protocol and decide safely: if anyone reached pre-commit, commit; if nobody did, abort. So participants are no longer stuck waiting for a dead coordinator." },
        { t: 'p', text: "The catch is that this only works under strong assumptions: a **synchronous network with bounded message delays, and failures that are crashes (not partitions or arbitrarily slow nodes)**. In a real network, a partition can make one side time out and abort while the other, having reached pre-commit, commits, which breaks atomicity. Since real networks are asynchronous and partition, 3PC trades one problem (blocking) for a worse one (possible inconsistency), costs an extra round trip, and is almost never deployed. If an interviewer asks, the sound answer is: 'non-blocking under idealised assumptions, unsafe under partitions, so systems use 2PC with a replicated coordinator (consensus) instead'." },
        { t: 'compare', title: '2PC vs 3PC vs 2PC over consensus', items: [
          { name: '2PC', pros: ['Simple, well understood, widely implemented.', 'Always safe (atomic).'], cons: ['Blocks if the coordinator is lost at the wrong moment.', 'Locks held across round trips.'], useWhen: 'Short transactions between a few reliable nodes where blocking risk is acceptable and a coordinator is recoverable.' },
          { name: '3PC', pros: ['No blocking from a coordinator crash under its assumptions.'], cons: ['One more round trip.', 'Unsafe under partitions and unbounded delays, so rarely used.'], useWhen: 'Mostly a teaching device; historical interest.' },
          { name: '2PC over Paxos/Raft (Spanner style)', pros: ['No single machine failure blocks the transaction.', 'Atomicity preserved; the decision is replicated durably.'], cons: ['Highest latency: consensus round trips inside each step.', 'Complex to build; needs good infrastructure.'], useWhen: 'A database that must offer cross-shard ACID at scale and can own both the coordinator and the participants.' }
        ] },
        { t: 'h', text: 'Spanner: 2PC across Paxos groups' },
        { t: 'p', text: "Google Spanner splits data into shards, and each shard is a **Paxos group**: a leader with replicas in several zones. A transaction that touches one shard commits through that shard's Paxos group alone. A transaction that touches several shards uses 2PC **between the groups**: one group leader acts as coordinator, the others are participants. Crucially, every message the coordinator or participant would persist is written through its own Paxos group, so the PREPARED record and the COMMIT decision survive the loss of any single machine, and a new leader can pick up where the old one stopped. Isolation uses two-phase locking on the leaders, and commit timestamps come from **TrueTime** with a deliberate **commit wait** so that external consistency holds (see [[time-and-clocks]]). The result is that a failed machine causes a leader change and a delay, not a stuck transaction. The cost is latency: each phase includes a Paxos round trip, which is why Spanner commits take tens of milliseconds, and cross-region ones more." },
        { t: 'callout', kind: 'tip', title: 'Other designs in the same family', text: "**Percolator** (Google, used for incremental indexing) implements snapshot-isolation transactions over Bigtable using a primary lock and secondary locks, where the decision is a single atomic write to the primary row, so there is no separate coordinator process. **CockroachDB** and **YugabyteDB** use transaction records in a replicated store with optimisations such as parallel commits to cut round trips. **Calvin**-style systems (FaunaDB) order transactions deterministically up front to avoid 2PC entirely. **Kafka transactions** use a transaction coordinator with a replicated transaction log to atomically write to multiple partitions and commit consumer offsets, a 2PC-like protocol inside one system." },
        { t: 'h', text: 'XA, the standard for heterogeneous 2PC' },
        { t: 'p', text: "**XA** (X/Open, 1991) is the interface between a **transaction manager** and **resource managers**: databases and message brokers expose `xa_start`, `xa_end`, `xa_prepare`, `xa_commit`, `xa_rollback` and `xa_recover`. In Java it appears as JTA/JDBC XA datasources. It lets a single transaction span, say, an Oracle database and a JMS queue. Problems: the transaction manager is usually a library inside your application process, so a crash of that app server is exactly the coordinator-crash scenario; recovery needs the TM log to survive on disk; it works only with participants that implement prepare, which excludes most HTTP APIs, SaaS services and NoSQL stores; and its performance and operational pain (stuck prepared transactions) are why it fell out of fashion." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and why microservices avoid it',
      blocks: [
        { t: 'h', text: 'Availability multiplies' },
        { t: 'p', text: "A distributed transaction can commit only when **every** participant is reachable, since each must vote. If each of five services is available 99.9 percent of the time, a transaction involving all of them is available about 0.999^5, or 99.5 percent: roughly 44 hours of unavailability a year instead of 8.8 for a single service. Add per-service latency tails and the transaction latency becomes the slowest participant, in the worst case." },
        { t: 'calc', title: 'Back-of-envelope: availability and contention of a 5-service 2PC', lines: [
          { label: 'Availability per service', expr: '99.9 percent', result: '0.999' },
          { label: 'Services in one transaction', expr: '5', result: '5' },
          { label: 'Combined availability', expr: '0.999^5', result: '~0.995' },
          { label: 'Downtime per year at 99.9 percent', expr: '8,760 h x 0.001', result: '~8.8 h' },
          { label: 'Downtime per year at 99.5 percent', expr: '8,760 h x 0.005', result: '~44 h' },
          { label: 'Lock hold time per transaction (4 round trips of 10 ms: 2 for the work, 2 for 2PC, plus fsyncs)', expr: '~50 ms', result: '50 ms' },
          { label: 'Max throughput on one hot row', expr: '1 / 0.05 s', result: '~20 tx/s' }
        ], note: "Assumes independent failures and serial access to one row. The point: coupling availability and holding locks across the network are the real costs, not the message count." },
        { t: 'list', ordered: false, items: [
          "**Heterogeneous participants:** an email provider, a payment gateway REST API and a Kafka topic cannot be enlisted in a classic 2PC. You would need every service to expose prepare/commit endpoints and hold reservations.",
          "**Autonomy and coupling:** microservices exist so that teams can deploy and fail independently. Cross-service locks create a distributed monolith: one slow service stalls everyone's transactions.",
          "**Long-running business processes:** a shipment takes days. You cannot hold locks that long. Business processes use compensation instead.",
          "**Coordinator as an operational burden:** crashed transaction managers, orphaned prepared transactions and heuristic outcomes are painful to run at 3 a.m.",
          "**CAP:** during a partition, 2PC chooses consistency; participants block rather than risk disagreement. See [[cap-theorem]]."
        ] },
        { t: 'h', text: 'What to do instead' },
        { t: 'table', head: ['Approach', 'Idea', 'Cost'], rows: [
          ['Design the need away', 'Keep data that must change together inside one service and one database (a well-chosen aggregate boundary, see [[domain-driven-design]]).', 'Requires good boundaries; some cross-cutting data still exists.'],
          ['Saga', 'Series of local transactions with compensating actions on failure. See [[saga-pattern]].', 'No isolation; compensations need design; eventually consistent.'],
          ['Transactional outbox plus idempotent consumers', 'Commit the business change and an outgoing event in one local transaction; relay and process with at-least-once plus dedup. See [[outbox-pattern]] and [[idempotency-exactly-once]].', 'Eventual consistency between services.'],
          ['TCC (Try-Confirm-Cancel)', 'Each service reserves resources in Try, then Confirm or Cancel, like 2PC at application level with business-level locks and timeouts.', 'Each participant must implement three operations; reservations can expire.'],
          ['Event sourcing and CQRS', 'Single append-only log is the source of truth; other views derive from it. See [[event-sourcing]].', 'Different programming model.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'When 2PC is the right answer', text: "Inside one database product that has built it carefully (Spanner, CockroachDB, a sharded SQL cluster with cross-shard transactions), when the transactions are short and the business rule demands true atomicity, for example moving money between two accounts on different shards of the same ledger. The decision criterion is not 'microservices vs monolith' but 'do I own both the coordinator and all participants, and can a stalled transaction wait?'" }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'table', head: ['System', 'Mechanism', 'Notes'], rows: [
          ['Google Spanner', '2PC across Paxos groups; TrueTime commit timestamps; 2PL on leaders.', 'Externally consistent distributed transactions at global scale. Latency measured in tens of ms.'],
          ['CockroachDB / YugabyteDB', 'Transaction records in replicated ranges; optimised commit protocols.', 'Distributed SQL with serializable (Cockroach) or snapshot/serializable isolation options.'],
          ['Kafka', 'Transaction coordinator plus a transaction log; transactional producers atomically write to many partitions and commit offsets.', 'Basis for exactly-once stream processing. Atomic within Kafka; external systems are not included. See [[delivery-semantics]].'],
          ['PostgreSQL / MySQL', 'PREPARE TRANSACTION / XA support.', 'Building blocks for external transaction managers; operationally risky when left dangling.'],
          ['Java EE / Spring with JTA (Atomikos, Narayana, Bitronix)', 'XA transaction manager embedded in the app.', 'Common in older enterprise stacks mixing a database and JMS.'],
          ['Amazon DynamoDB TransactWriteItems', 'Multi-item ACID transactions via a transaction coordinator within the service.', 'Limited item count per transaction; internal to DynamoDB.'],
          ['Vitess and sharded MySQL', 'Optional 2PC for cross-shard transactions.', 'Many deployments avoid cross-shard transactions for cost reasons.']
        ], caption: 'The theme: distributed transactions work where one team owns the whole stack, and are avoided between independently owned services.' }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Expect this in payments, booking (hotel plus flight), e-commerce checkout, wallet transfer and inventory questions: 'how do you keep the order, payment and inventory consistent?'. The expected arc: acknowledge you would like a transaction, explain why 2PC across services is a poor choice, and propose either a single-database boundary, a saga or outbox, with the 2PC trade-offs stated." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Two-phase commit has a coordinator ask every participant to prepare, which means durably promising to commit, and only if all vote yes it logs the decision and tells everyone to commit. It guarantees atomicity but blocks: if the coordinator crashes after participants have voted, they hold locks in doubt until it returns. It adds round trips and makes availability the product of every participant, so across microservices I would avoid it and use a saga with compensations or an outbox, and keep truly atomic work within one database. Spanner uses 2PC but makes the coordinator durable by replicating it with Paxos." },
        { t: 'h', text: 'Follow-ups to prepare' },
        { t: 'list', ordered: false, items: [
          "**'What happens if a participant crashes after voting yes?'** It recovers PREPARED from its log, asks the coordinator for the outcome, and keeps its locks meanwhile.",
          "**'Why not 3PC?'** It assumes bounded delays and no partitions; in real networks it can violate atomicity. Real systems use consensus-replicated coordinators.",
          "**'How does Spanner avoid blocking?'** Each participant and the coordinator are Paxos groups, so the log records survive machine loss.",
          "**'Where do you put the commit point?'** The coordinator durable COMMIT write: before it, abort is possible; after it, commit is inevitable.",
          "**'Does 2PC give you isolation?'** Only if locks are held until phase two ends; otherwise other transactions can see partial states. 2PC is atomic commit, isolation is a separate concern ([[isolation-levels-mvcc]]).",
          "**'Compare with saga.'** 2PC: atomic and isolated but blocking and coupled. Saga: available and decoupled but no isolation, compensations required, eventually consistent."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Walking the failure matrix unprompted, naming the in-doubt state and the commit point, explaining that 3PC is not a real fix, and arriving at Spanner as 'consensus makes the coordinator durable'. For microservices, choosing between saga and outbox for concrete reasons, and being honest that you lose isolation." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Calling it 'exactly-once'.** 2PC gives atomic commit among its participants. It does not make an HTTP call to an external API happen exactly once. See [[idempotency-exactly-once]].",
          "**Holding database transactions open across remote calls.** Even without 2PC, wrapping a local transaction around a call to another service holds locks and a connection for the duration of that call; one slow dependency exhausts your pool.",
          "**Leaving prepared transactions dangling.** Monitor for in-doubt transactions; alert on prepared age. They silently block vacuum and queries.",
          "**Heuristic completion.** Operators force-committing or rolling back in-doubt transactions can create inconsistency between participants. Record every such action and reconcile.",
          "**Single-node coordinator with a volatile log.** If the coordinator log is lost, the outcome of prepared transactions is lost. Make the log durable, preferably replicated.",
          "**Participants that are not truly able to promise.** A participant that votes YES and then cannot commit (disk full, lock timeout in phase two) violates the protocol contract. Prepare must reserve everything needed.",
          "**Using 2PC for long business workflows.** Reservations that last hours hold locks hours. Use sagas or TCC with timeouts.",
          "**Assuming the happy path.** The protocol is trivial when nothing fails. Always demonstrate understanding by describing coordinator crash and in-doubt participants."
        ] }
      ]
    }
  ],
  takeaways: [
    "Atomic commit across nodes needs every participant to commit or abort together; 2PC achieves this with a prepare vote and a durable commit decision.",
    "After voting YES a participant is in doubt: it cannot abort or commit on its own and holds locks until it learns the outcome.",
    "2PC is safe but not live: a coordinator crash between phases blocks participants. Replicating the coordinator with consensus (Spanner) removes single-machine blocking.",
    "3PC removes blocking only in synchronous networks without partitions, so real systems do not use it.",
    "Costs: about 4N messages, two round trips plus forced log writes, locks held across the network, and availability that multiplies across participants.",
    "XA gives heterogeneous 2PC but is limited by participants that support prepare and by operational pain; microservices rarely use it.",
    "Prefer a single-database boundary, sagas, or the transactional outbox with idempotent consumers; use 2PC only where one team owns coordinator and participants."
  ],
  interviewQuestions: [
    { q: 'Walk through two-phase commit and explain exactly when it can block.', level: 'SDE-2', hint: 'The in-doubt window.', answer: [
      'Phase 1: coordinator sends PREPARE; each participant durably logs PREPARED (holding locks) and votes YES, or votes NO and aborts.',
      'Commit point: after unanimous YES the coordinator durably logs COMMIT; any NO or timeout leads to ABORT.',
      'Phase 2: coordinator sends the decision; participants apply, release locks, ack.',
      'Blocking: between voting YES and receiving the decision, a participant is in doubt. If the coordinator crashes then, participants can neither commit nor abort unilaterally and hold locks until recovery.'
    ] },
    { q: 'How does Spanner make cross-shard transactions work without being stuck on a coordinator failure?', level: 'SDE-2', hint: 'Who stores the decision?', answer: [
      'Each shard is a Paxos group; the transaction uses 2PC between group leaders with one acting as coordinator.',
      'Prepare records and the commit decision are written through the group Paxos logs, so they survive machine failure and a new leader continues the protocol.',
      'Isolation by two-phase locking at leaders; commit timestamps from TrueTime with commit wait for external consistency.',
      'Cost: extra consensus round trips so commits take tens of ms; cross-region more.'
    ] },
    { q: 'Your checkout spans Order, Payment and Inventory microservices, each with its own database. Would you use 2PC?', level: 'SDE-2', hint: 'Availability, participants, locks.', answer: [
      'Generally no: all three must be up (availability multiplies), locks are held across network calls, payment gateways do not support prepare, and services lose autonomy.',
      'Prefer a saga with compensations (cancel order, refund, release stock) or an outbox plus idempotent consumers; accept eventual consistency and design for lack of isolation (semantic locks, pending states).',
      'If strict atomicity is essential for a subset, redraw service boundaries so that data lives in one database.',
      'Mention 2PC is fine inside a single distributed database such as Spanner or CockroachDB.'
    ] },
    { q: 'Why is three-phase commit not widely used if it is non-blocking?', level: 'SDE-3', hint: 'What does it assume about the network?', answer: [
      'It adds a pre-commit phase so survivors can decide after a coordinator crash, but relies on bounded message delay and crash-only failures.',
      'With a partition or arbitrary slowness, different groups can time out and take different decisions, violating atomicity.',
      'It also costs another round trip, so it is slower than 2PC while being less safe in realistic networks.',
      'Consensus-backed 2PC achieves non-blocking behaviour without these assumptions.'
    ] }
  ],
  quiz: [
    { q: 'In 2PC, the coordinator crashes after receiving YES votes from all participants but before sending any decision. What is the state of participants?', options: ['They abort after their local timeout', 'They commit because everyone voted yes', 'They are in doubt: blocked holding locks until the coordinator recovers or another source reveals the outcome', 'They elect a new coordinator and start over'], answer: 2, explain: 'Having voted YES they promised not to abort unilaterally, and without the decision they cannot commit safely, because the coordinator may have decided otherwise. They wait while holding locks. Classic 2PC has no leader election.' },
    { q: 'Which statement best describes why Spanner can run 2PC without the usual blocking problem?', options: ['It uses three phases', 'It assumes synchronous networks', 'Coordinator and participants are Paxos-replicated groups, so their log records survive machine failure', 'It never aborts transactions'], answer: 2, explain: 'Spanner does not change the protocol shape; it makes each actor a replicated state machine. A leader failure triggers re-election and the new leader sees the logged PREPARED or COMMIT records and continues.' },
    { q: 'Five services each have 99.9 percent availability and one transaction needs all of them through 2PC. What is a reasonable estimate of that transaction availability?', options: ['99.9 percent: it is the same as one service', 'About 99.5 percent, since availabilities multiply', 'About 99.99 percent because of redundancy', 'About 95 percent'], answer: 1, explain: '0.999^5 is about 0.995. Every participant must vote, so failures compound. Redundancy would help only if each participant were itself replicated, which is already included in the 99.9 percent.' },
    { q: 'A participant votes YES and then runs out of disk before it receives COMMIT. What does the protocol require of it?', options: ['It must be able to commit; prepare should have reserved everything needed, otherwise atomicity breaks', 'It may abort locally since it has no space', 'It tells the coordinator to restart phase 1', 'It commits partially and fixes later'], answer: 0, explain: 'A YES vote is a binding promise. A participant must secure its resources (log space, locks) during prepare. Failing afterwards forces heuristic decisions and can leave other participants committed while it is not.' },
    { q: 'Why does 3PC fail in real networks even though it is described as non-blocking?', options: ['It has more messages than 2PC', 'It cannot handle more than two participants', 'It requires synchronised wall clocks', 'It assumes bounded delays and no partitions; under partition different sides may decide differently'], answer: 3, explain: 'The recovery rule (commit if anyone reached pre-commit, otherwise abort) assumes survivors can reliably tell who crashed versus who is slow. Under partitions that assumption fails and a split decision can occur, so atomicity is lost.' },
    { q: 'You hold a local SQL transaction open while calling a payment REST API (taking 2 s at p99) and then commit. Under load, what is the main danger?', options: ['The payment API runs twice', 'Locks and DB connections are held during remote calls, exhausting the pool and creating contention', 'The database refuses long transactions', 'Nothing, the database handles it'], answer: 1, explain: 'This is a distributed transaction in disguise without any atomic protocol: you hold scarce resources for a remote call whose duration you do not control. Pools exhaust and hot rows serialise. Use outbox or saga instead.' }
  ],
  flashcards: [
    { front: 'Two-phase commit', back: 'Coordinator asks all participants to PREPARE (durably promise to commit); if all vote YES it logs COMMIT and tells everyone to commit, otherwise abort. Atomic but blocking.' },
    { front: 'In-doubt state', back: 'A participant that voted YES but has not heard the decision. It cannot commit or abort alone and holds locks until it learns the outcome.' },
    { front: 'Commit point of 2PC', back: 'The moment the coordinator durably logs COMMIT. Before it abort is possible; after it commit is inevitable.' },
    { front: 'Message and latency cost of 2PC', back: 'About 4N messages, two round trips, forced log writes at participants and coordinator, locks held across the network.' },
    { front: '3PC', back: 'Adds a pre-commit phase so survivors can decide without the coordinator. Non-blocking only with bounded delays and no partitions, so rarely used.' },
    { front: 'How Spanner avoids blocking', back: '2PC between Paxos-replicated groups: prepare and commit records are replicated, so a failed leader is replaced and the protocol continues.' },
    { front: 'XA', back: 'X/Open standard interface between a transaction manager and resource managers (xa_prepare, xa_commit, xa_recover). Enables heterogeneous 2PC, e.g. DB plus JMS.' },
    { front: 'Why microservices avoid 2PC', back: 'Availability multiplies, locks held across network, many participants cannot prepare, coordinator is an operational burden, services lose autonomy.' },
    { front: 'Alternatives to distributed transactions', back: 'Single-database boundary, saga with compensations, transactional outbox plus idempotent consumers, TCC reservations, event sourcing.' }
  ],
  resources: [
    { title: 'Spanner: Google\'s Globally-Distributed Database', url: 'https://research.google/pubs/spanner-googles-globally-distributed-database-2/', type: 'paper', author: 'Corbett et al.', why: 'Sections on read-write transactions show 2PC layered over Paxos groups with TrueTime.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 9 explains atomic commit, in-doubt transactions and the cost of XA.', free: false },
    { title: 'Pattern: Saga (microservices.io)', url: 'https://microservices.io/patterns/data/saga.html', type: 'article', author: 'Chris Richardson', why: 'The standard introduction to replacing distributed transactions in microservices.', free: true },
    { title: 'Distributed Transaction Processing: The XA Specification', url: 'https://pubs.opengroup.org/onlinepubs/009680699/toc.pdf', type: 'docs', author: 'The Open Group', why: 'The actual XA spec: read the state tables to see prepared and heuristic states.', free: true },
    { title: 'Exactly-once semantics in Apache Kafka', url: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/', type: 'article', author: 'Neha Narkhede, Confluent', why: 'A transaction coordinator in practice: atomic multi-partition writes in Kafka.', free: true }
  ],
  viz: ['two-phase-commit']
});
