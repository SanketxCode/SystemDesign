SDH.addTopic({
  id: "transactions-acid",
  track: "storage",
  kind: "concept",
  title: "Transactions & ACID",
  subtitle: "Group many changes into one all-or-nothing unit, and know precisely what each letter of ACID promises.",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["transactions", "acid", "wal", "locking", "durability"],
  prereqs: ["sql-vs-nosql"],
  related: ["isolation-levels-mvcc", "distributed-transactions", "saga-pattern", "replication", "idempotency-exactly-once", "b-tree-vs-lsm"],
  summary: "A transaction bundles several reads and writes into a unit that either fully happens or not at all, survives crashes, and does not see half-finished work from others. This topic explains Atomicity, Consistency, Isolation and Durability precisely, how write-ahead logging delivers them, locks versus MVCC, savepoints, and the failure modes interviewers probe.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: moving money between two drawers",
      blocks: [
        { t: "p", text: "You keep 1,000 rupees in a drawer labelled Checking and 500 in a drawer labelled Savings. To transfer 200, you take 200 from Checking and put it into Savings. Now imagine the phone rings after you take the money but before you place it. You come back, forget what you were doing, and the 200 is nowhere. Or imagine two people doing transfers at once and each reading the same starting balance before either writes. Or the power fails and, afterwards, nobody can tell whether the transfer happened." },
        { t: "p", text: "A database without transactions has exactly these problems. A **transaction** is a unit of work that the database promises to treat as one indivisible step: the transfer happens completely or not at all, concurrent work does not corrupt it, and once confirmed it survives power loss. The set of guarantees is summarised as **ACID**, a term coined by Haerder and Reuter in 1983." },
        { t: "code", lang: "sql", code: "BEGIN;\n  UPDATE accounts SET balance = balance - 200 WHERE id = 'checking' AND balance >= 200;\n  -- application checks: exactly 1 row updated, else ROLLBACK\n  UPDATE accounts SET balance = balance + 200 WHERE id = 'savings';\n  INSERT INTO ledger (from_acct, to_acct, amount, at) VALUES ('checking', 'savings', 200, now());\nCOMMIT;   -- all three changes become durable and visible together", caption: "The classic transfer. If anything fails before COMMIT, ROLLBACK undoes every statement." },
        { t: "callout", kind: "note", title: "Who has transactions?", text: "Every mainstream relational database (PostgreSQL, MySQL/InnoDB, SQL Server, Oracle, SQLite). Many NoSQL systems now offer limited forms: single-document atomicity in MongoDB, with multi-document transactions since 4.0; DynamoDB `TransactWriteItems` (up to 100 items); Cassandra lightweight transactions for single-partition compare-and-set; Spanner and CockroachDB give full distributed ACID. See [[sql-vs-nosql]]." }
      ]
    },
    {
      id: "acid",
      title: "ACID, one letter at a time",
      blocks: [
        { t: "h", text: "A: Atomicity (all or nothing)" },
        { t: "p", text: "If a transaction touches ten rows, either all ten changes take effect or none do, even if the process crashes after the fifth. Atomicity is about **abortability**: a failed or cancelled transaction leaves no partial trace. It is **not** about concurrency, despite the word \"atomic\" meaning that in multithreaded code. Mechanism: the engine records enough information (undo records or a write-ahead log) to reverse uncommitted changes." },
        { t: "h", text: "C: Consistency (invariants hold)" },
        { t: "p", text: "The odd one out. In ACID, consistency means the database moves from one **valid state to another**: constraints (`NOT NULL`, `UNIQUE`, foreign keys, `CHECK`) are never violated at commit. But the database only enforces the rules you declared. An application-level rule such as \"total money in the system is unchanged\" holds because **your transaction code is correct and the other three properties hold**. So C is partly a property of the application, which is why some authors call it the letter that was added to make the acronym work. Do not confuse it with the C in CAP, which is linearizability ([[cap-theorem]], [[consistency-models]])." },
        { t: "h", text: "I: Isolation (concurrent transactions do not trip over each other)" },
        { t: "p", text: "Each transaction should behave as if it ran alone. Perfect isolation (serializability) is expensive, so databases offer weaker **isolation levels** that permit certain anomalies for more concurrency: dirty reads, non-repeatable reads, phantoms, lost updates, write skew. Which anomalies you get depends on the level and the engine. This is subtle enough to need its own topic: [[isolation-levels-mvcc]]." },
        { t: "h", text: "D: Durability (committed means committed)" },
        { t: "p", text: "Once the database tells you COMMIT succeeded, the data survives a crash or power failure. On a single node this means the commit record has been **flushed to non-volatile storage** (`fsync`) in the write-ahead log. In replicated systems, durability means the data is on enough replicas that losing one machine, or a whole zone, does not lose it ([[replication]]). No system gives absolute durability: a destroyed datacenter without off-site copies loses everything. Durability is always \"against a defined set of failures\"." },
        { t: "table", head: ["Letter", "Promise", "Mechanism (typical)", "Failure it protects against"], rows: [
          ["Atomicity", "All changes or none", "Undo log / WAL with rollback", "Crash or error midway through a multi-step change"],
          ["Consistency", "Declared invariants hold at commit", "Constraints, triggers, correct application logic", "Writing invalid data"],
          ["Isolation", "Concurrent transactions do not see each other's partial state", "Locks, MVCC, serializable validation", "Races: lost updates, dirty or inconsistent reads"],
          ["Durability", "Committed data survives crashes", "WAL fsync, replication", "Power loss, process crash, single disk failure"]
        ], caption: "Four independent ideas that happen to share an acronym." }
      ]
    },
    {
      id: "how-it-works",
      title: "How a database delivers it: logs, locks and versions",
      blocks: [
        { t: "h", text: "The write-ahead log, at intuition level" },
        { t: "p", text: "The database keeps data in pages on disk and caches them in memory. Writing every changed page to disk at commit would be slow (random I/O) and unsafe (partial page writes). Instead the engine follows the **write-ahead logging** rule: **a change to a data page must be described in the log, and that log record flushed, before the page is written.** The log is a sequential append-only file, cheap to flush." },
        { t: "list", items: [
          "**Redo information** says how to re-apply a change. After a crash, committed changes whose pages never reached disk are re-applied from the log. This gives durability.",
          "**Undo information** says how to reverse a change. Changes from transactions that never committed may have reached disk anyway (the cache evicted a dirty page), so recovery uses undo records to reverse them. This gives atomicity. (PostgreSQL is the exception: it has no undo log, because MVCC simply treats row versions written by uncommitted transactions as invisible.)",
          "**Checkpoints** periodically record that all changes before a certain log position are on disk, so recovery replays only the log after the last checkpoint, not the whole history.",
          "The classic recovery algorithm built on these ideas is **ARIES** (analysis, redo, undo phases). You do not need the details in an interview, but know the roles of redo and undo."
        ] },
        { t: "diagram", dir: "LR", caption: "Commit is durable once the WAL record is flushed. Data pages reach disk later; recovery replays the log if needed.", nodes: [
          { id: "app", label: "Application", kind: "client" },
          { id: "tx", label: "Transaction", kind: "service", sub: "BEGIN ... COMMIT" },
          { id: "buf", label: "Buffer pool", kind: "cache", sub: "dirty pages in RAM" },
          { id: "wal", label: "WAL on disk", kind: "storage", sub: "fsync at commit" },
          { id: "data", label: "Data files", kind: "db", sub: "written lazily" }
        ], edges: [
          { from: "app", to: "tx", label: "SQL" }, { from: "tx", to: "buf", label: "1. modify page" },
          { from: "tx", to: "wal", label: "2. log + flush at COMMIT" }, { from: "buf", to: "data", label: "3. checkpoint later", dashed: true }, { from: "wal", to: "data", label: "replay on crash", dashed: true }
        ] },
        { t: "sequence", caption: "Crash recovery for the transfer: a commit that reached the WAL survives; one that did not is rolled back.", actors: [
          { id: "tx", label: "Transaction" }, { id: "wal", label: "WAL" }, { id: "page", label: "Data pages" }, { id: "rec", label: "Recovery" }
        ], steps: [
          { from: "tx", to: "wal", text: "log: checking -200 (undo: +200)" },
          { from: "tx", to: "wal", text: "log: savings +200 (undo: -200)" },
          { from: "tx", to: "wal", text: "COMMIT record, fsync", note: "durability point" },
          { from: "tx", to: "page", text: "dirty pages stay in memory" },
          { from: "page", to: "wal", text: "CRASH before pages flushed", dashed: true },
          { from: "rec", to: "wal", text: "restart: read log from last checkpoint" },
          { from: "rec", to: "page", text: "redo committed changes; undo any uncommitted ones" }
        ] },
        { t: "p", text: "This is the same log idea that appears in B-tree engines and LSM engines alike ([[b-tree-vs-lsm]]), and in replication: shipping the WAL to another server is how PostgreSQL streaming replication works ([[replication]]). The **commit latency** you observe is dominated by the fsync of the log, typically a fraction of a millisecond to a few milliseconds depending on the storage. **Group commit** batches several transactions' log records into one fsync to raise throughput." },
        { t: "h", text: "Isolation by locks" },
        { t: "p", text: "The traditional implementation is **two-phase locking (2PL)**. A transaction takes a **shared (read) lock** before reading and an **exclusive (write) lock** before writing a row, and holds all locks until it commits or aborts (the \"two phases\" are growing, then shrinking). Readers block writers and writers block readers. 2PL gives serializability, but throughput suffers under contention and **deadlocks** become possible, for example when T1 holds a lock on row A and wants B while T2 holds B and wants A. Databases detect the cycle and abort one transaction (`ERROR: deadlock detected`), so applications must be ready to retry." },
        { t: "h", text: "Isolation by versions (MVCC)" },
        { t: "p", text: "**Multi-version concurrency control** keeps several versions of each row. A reader sees a consistent **snapshot** of the data as of when its transaction (or statement) began, and never blocks writers; writers create new versions and do not block readers. PostgreSQL, MySQL/InnoDB, Oracle and CockroachDB use MVCC. Writers still lock rows against **other writers**. The mechanics, and why MVCC alone does not give full serializability, are in [[isolation-levels-mvcc]]." },
        { t: "compare", title: "Lock-based vs MVCC isolation", items: [
          { name: "Two-phase locking", pros: ["Straightforward path to serializability", "No version storage or garbage collection", "Predictable semantics"], cons: ["Readers and writers block each other", "Deadlocks need detection and retry", "Lock contention caps throughput"], useWhen: "Short transactions with high conflict where correctness matters more than read concurrency; SQL Server's default is lock-based unless snapshot options are enabled." },
          { name: "MVCC (snapshots)", pros: ["Readers never block writers and vice versa", "Long read-only queries run alongside OLTP", "Snapshot reads are cheap"], cons: ["Old versions consume space and need cleanup (VACUUM, purge)", "Snapshot isolation allows write skew", "Long transactions pin old versions"], useWhen: "Read-heavy mixed workloads; the default in PostgreSQL, Oracle, InnoDB and CockroachDB." }
        ] }
      ]
    },
    {
      id: "using",
      title: "Using transactions well",
      blocks: [
        { t: "h", text: "Autocommit and explicit boundaries" },
        { t: "p", text: "Most databases run each statement in its own implicit transaction (**autocommit**) unless you issue `BEGIN`. That is fine for single statements, but a read-then-write sequence in application code is only safe if it sits in one explicit transaction, and the logic that depends on what you read must handle concurrency, not just assume the value is unchanged. ORMs often start transactions implicitly; know where yours begins and ends." },
        { t: "h", text: "Savepoints: partial rollback" },
        { t: "p", text: "A **savepoint** marks a point inside a transaction so you can roll back to it without aborting everything. It gives you nested error handling: try an optional step, and if it fails, continue with the rest." },
        { t: "code", lang: "sql", code: "BEGIN;\n  INSERT INTO orders (id, customer_id) VALUES (9001, 7);\n  SAVEPOINT before_coupon;\n    UPDATE coupons SET used = true WHERE code = 'SAVE10' AND used = false;\n    -- app sees 0 rows updated: coupon already used\n  ROLLBACK TO SAVEPOINT before_coupon;   -- undo only the coupon attempt\n  INSERT INTO order_items (order_id, sku, qty) VALUES (9001, 'PEN-BLK', 2);\nCOMMIT;                                   -- the order and its items are saved", caption: "In PostgreSQL an error inside a transaction aborts the whole transaction unless you used a savepoint to catch it. ORMs use savepoints to implement nested transaction blocks." },
        { t: "h", text: "Keep transactions short" },
        { t: "list", items: [
          "**Never hold a transaction open across a network call** (payment gateway, email, user think time). Locks and old MVCC versions stay pinned, connections are held, and a slow dependency can freeze the table.",
          "**Do the slow work outside, or use the outbox pattern** ([[outbox-pattern]]) to record intent in the transaction and perform the side effect afterwards.",
          "**Access rows in a consistent order** (always lower account id first) so two transactions cannot form a lock cycle.",
          "**Retry on serialization failure and deadlock**, with backoff. These errors (`40001`, `40P01` in PostgreSQL) are normal in a busy system ([[retries-backoff-jitter]]).",
          "**Make retries safe** with idempotency keys or conditional writes so a retried commit that actually succeeded does not apply twice ([[idempotency-exactly-once]])."
        ] },
        { t: "h", text: "Durability knobs and their price" },
        { t: "p", text: "Durability is configurable and the defaults differ. PostgreSQL's `synchronous_commit = off` returns before the log is flushed: you can lose the last fraction of a second of commits on a crash, but never corrupt the database. MySQL's `innodb_flush_log_at_trx_commit` offers similar modes (1 flushes on every commit; 2 flushes about once a second). Replicated setups add the choice of waiting for a replica's acknowledgement before confirming (synchronous replication). Every step toward more durability costs commit latency." }
      ]
    },
    {
      id: "beyond-one-node",
      title: "Beyond one database",
      blocks: [
        { t: "p", text: "ACID is clean inside one database. The moment a business action spans **two databases or two services**, no single log and lock manager covers it. Options, from strongest to weakest:" },
        { t: "list", items: [
          "**Avoid it by design.** Keep data that must change together in the same database or the same shard ([[sharding-partitioning]]), for example by sharding on tenant or user id.",
          "**Distributed ACID.** Two-phase commit ([[distributed-transactions]]) or a database such as Spanner or CockroachDB that coordinates commits across partitions with consensus. Correct, but you pay latency and coordinator failure modes.",
          "**Sagas.** A sequence of local transactions with compensating actions to undo earlier steps if a later one fails ([[saga-pattern]]). Gives eventual atomicity, not isolation: others can see intermediate states.",
          "**Outbox plus idempotent consumers.** Commit the state change and an event in one local transaction, then publish the event reliably ([[outbox-pattern]])."
        ] },
        { t: "callout", kind: "sde2", title: "ACID vs BASE", text: "BASE (Basically Available, Soft state, Eventually consistent) is the marketing counterpart often attached to NoSQL. It is not a precise technical spec, just a shorthand for \"we traded isolation and atomicity across entities for availability and scale\". Prefer concrete statements: \"single-key atomicity, quorum reads and writes, last-write-wins conflict resolution\"." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs and failure modes",
      blocks: [
        { t: "list", items: [
          "**Throughput vs isolation.** Stronger isolation means more locking, more aborts and more retries. Most OLTP systems run at read committed or repeatable read/snapshot and use targeted locks (`SELECT ... FOR UPDATE`) where it matters.",
          "**Latency vs durability.** An fsync per commit sets a floor on commit latency. Group commit and faster storage (NVMe, battery-backed write caches) reduce it; async commit removes it at the cost of a loss window.",
          "**Long transactions are poison.** They hold locks, pin MVCC versions (PostgreSQL bloat, InnoDB undo growth), block schema changes and replication apply, and cause cascading timeouts.",
          "**Deadlocks are a fact of life.** Reduce them with consistent lock ordering, short transactions and proper indexes (a missing index can make an update lock a whole range of rows). Always retry.",
          "**Hot rows.** A single counter row updated by every request serialises all transactions on one lock. Shard the counter into N rows, batch increments, or keep it in Redis and reconcile.",
          "**Big transactions hurt replication.** One giant transaction becomes one giant replication event and a visible lag spike on replicas ([[replication]]).",
          "**Cross-service atomicity is not free.** If you find yourself wanting a transaction across microservices, revisit the service boundary ([[data-management-microservices]])."
        ] },
        { t: "callout", kind: "warn", title: "Commit acknowledged does not always mean durable", text: "Disks and controllers have write caches. If a drive acknowledges a flush it has not performed, a power cut loses \"durable\" data. Production databases need storage that honours fsync (or battery- or capacitor-backed caches). Also, on a replica failover with asynchronous replication, the last acknowledged commits on the old primary may be missing on the promoted replica." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**PostgreSQL:** MVCC with row versions stored in the table (xmin/xmax), WAL with full-page writes, default isolation read committed, serializable via SSI. `SAVEPOINT`, `SELECT FOR UPDATE`, advisory locks.",
          "**MySQL InnoDB:** redo log (durability) and undo log (rollback and MVCC), row-level locks with gap locks, default isolation repeatable read. `innodb_flush_log_at_trx_commit` controls durability strictness.",
          "**Oracle and SQL Server:** MVCC via undo segments (Oracle) or optional snapshot isolation (SQL Server, lock-based by default).",
          "**MongoDB:** single-document operations are atomic; multi-document ACID transactions since 4.0 for replica sets, 4.2 for sharded clusters, with time and size limits, and journaling for durability.",
          "**DynamoDB:** `TransactWriteItems` and `TransactGetItems` provide all-or-nothing across up to 100 items, at roughly twice the capacity cost of normal operations.",
          "**Spanner and CockroachDB:** externally consistent or serializable distributed transactions using consensus replication plus two-phase commit across ranges ([[consensus-raft-paxos]]).",
          "**Redis:** `MULTI`/`EXEC` queues commands and runs them without interleaving, but it does not roll back on a command error, and durability depends on AOF settings. It is not ACID in the relational sense."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"A transaction groups operations so they are atomic: all or nothing, via undo or a write-ahead log. Consistency means declared invariants hold at commit. Isolation means concurrent transactions do not see each other's partial work, with levels trading anomalies for concurrency, implemented with locks or MVCC. Durability means once committed it survives a crash, because the commit record is fsynced to the WAL before we acknowledge, and replicated if we need to survive node loss. Within one database I rely on these; across services I use sagas or an outbox with idempotent consumers, because distributed transactions cost latency and availability.\"" },
        { t: "p", text: "Bring up transactions whenever the design has a multi-step state change that must not be half-done: placing an order and reserving stock, transferring money, booking a seat ([[cs-ticket-booking]], [[cs-payment-system]], [[cs-digital-wallet]]). Interviewers listen for whether you know where the transaction boundary is, what happens on retry, and what changes when you shard." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"Is the C in ACID the same as the C in CAP?\"** No. ACID consistency is invariant preservation; CAP consistency is linearizability across replicas.",
          "**\"What if the app crashes after COMMIT but before responding?\"** The client retries; idempotency keys make the retry safe.",
          "**\"How would you do a transfer across two shards?\"** Prefer co-locating, else 2PC or a saga with compensations, and discuss isolation gaps.",
          "**\"What does a WAL give you?\"** Durability and atomicity via redo and undo; also the stream used for replication and change data capture ([[change-data-capture]]).",
          "**\"How do you prevent double-spending a balance?\"** Conditional update (`WHERE balance >= amount`), row lock with `FOR UPDATE`, or serializable isolation with retry."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Assuming transactions mean serializable.** The default level in most databases lets anomalies through. Know your engine's default ([[isolation-levels-mvcc]]).",
          "**Read-modify-write in application code.** Reading a balance, computing in code, and writing it back races with other writers. Use an atomic `UPDATE ... SET balance = balance - 200` or lock the row.",
          "**Network calls inside a transaction.** Holds locks across unbounded latency.",
          "**Swallowing errors inside a PostgreSQL transaction.** After an error, the transaction is aborted and further statements fail until rollback, unless a savepoint is used.",
          "**Not retrying serialization failures and deadlocks.** They surface as user-visible errors under load.",
          "**Treating DDL as transactional everywhere.** PostgreSQL supports transactional DDL; MySQL auto-commits most DDL statements.",
          "**Forgetting the replica.** Reads from an async replica may not see a just-committed write. Use the primary or session guarantees for read-your-writes ([[replication-lag-patterns]]).",
          "**One giant batch transaction.** Break big backfills into chunks of a few thousand rows."
        ] }
      ]
    }
  ],
  takeaways: [
    "A transaction is an all-or-nothing, isolated, durable unit of work; ACID names four separate guarantees.",
    "Atomicity is abortability (undo), not concurrency; durability means the commit record was flushed to stable storage and, in replicated systems, to enough replicas.",
    "ACID consistency means declared invariants hold at commit and depends partly on application correctness; it is not the C in CAP.",
    "Write-ahead logging makes commits cheap and safe: redo restores committed changes, undo (or, in PostgreSQL, MVCC visibility) discards uncommitted ones, and checkpoints bound recovery time.",
    "Isolation is implemented by locks (two-phase locking, deadlocks possible) or by MVCC snapshots (readers do not block writers, old versions need cleanup).",
    "Keep transactions short, never call remote services inside them, order lock acquisition consistently, and retry on deadlock and serialization errors with idempotent operations.",
    "Savepoints allow partial rollback inside a transaction.",
    "Across services use co-location, 2PC or consensus-based databases, sagas, or the outbox pattern; each trades isolation, latency or availability."
  ],
  interviewQuestions: [
    { q: "Explain ACID to a junior engineer, and say which property is most often misunderstood.", level: "SDE-2", hint: "Give one sentence and one failure per letter.", answer: ["Atomicity: crash mid-transfer leaves nothing half-done (undo/WAL).", "Consistency: constraints and invariants hold at commit; partly application-defined, not the C in CAP.", "Isolation: concurrent transactions do not see partial work; levels trade anomalies for speed.", "Durability: committed data survives crashes (WAL fsync, replication).", "Most misunderstood: isolation (default is rarely serializable) and consistency (two meanings)."] },
    { q: "How does a database guarantee durability and atomicity without writing every changed page on commit?", level: "SDE-2", hint: "Log first, pages later.", answer: ["Write-ahead logging: describe the change in a sequential log and flush it at commit.", "Redo records re-apply committed changes lost from memory; undo records reverse uncommitted changes that reached disk.", "Checkpoints limit how much log to replay.", "Group commit amortises fsync cost across many transactions.", "The same log is shipped to replicas ([[replication]])."] },
    { q: "Two users buy the last concert ticket at the same moment. Show how a transaction prevents overselling.", level: "SDE-2", hint: "Conditional write or row lock, then retry semantics.", answer: ["Atomic conditional update: UPDATE seats SET owner = ? WHERE id = ? AND owner IS NULL; check rows affected.", "Or SELECT ... FOR UPDATE on the seat row inside a transaction, then update.", "Or optimistic version column with retry.", "Hold the seat with a short TTL, never keep a DB transaction open during payment.", "Under sharding, the seat row lives on one shard so the transaction stays local."] },
    { q: "Your order service must update its database and publish an event to Kafka. How do you avoid losing or duplicating the event?", level: "SDE-2", hint: "A transaction cannot span the DB and the broker.", answer: ["Dual write is unsafe: a crash between the two leaves them inconsistent.", "Outbox: insert the event into an outbox table in the same local transaction as the state change.", "A relay or CDC process publishes outbox rows and marks them sent.", "Delivery is at-least-once, so consumers must be idempotent.", "Links: [[outbox-pattern]], [[idempotency-exactly-once]]."] }
  ],
  quiz: [
    { q: "A service debits account A, calls a payment gateway over HTTP (taking up to 5 seconds), then credits account B, all inside one database transaction. What is the biggest problem?", options: ["The transaction is not atomic because of the HTTP call", "Row locks on A (and any pinned versions) are held across an unbounded network call, causing contention and timeouts", "Durability is lost because the gateway is external", "PostgreSQL does not allow HTTP calls in transactions"], answer: 1, explain: "The database can still roll back, so atomicity is intact. The problem is that locks and snapshot state stay held while waiting on a slow external system, which blocks other transactions and can cascade. Move the remote call outside the transaction or use an outbox/saga pattern." },
    { q: "A PostgreSQL server loses power. Transaction T1 committed (client got OK) and its WAL record was fsynced, but its data pages were never flushed. Transaction T2 had not committed but its dirty page was flushed. After restart:", options: ["T1 is lost and T2 is visible", "Both are lost", "The database needs manual repair", "T1 is replayed from the WAL (redo) and T2's changes are not visible, because uncommitted changes are never treated as committed"], answer: 3, explain: "Recovery replays the log: redo re-applies T1 (durability) and the absence of a commit record for T2 means its changes are treated as aborted and invisible (atomicity). PostgreSQL needs no undo pass for this: MVCC ignores row versions from uncommitted transactions, whereas engines such as InnoDB roll them back using undo logs." },
    { q: "Which statement about the C in ACID is most accurate?", options: ["It means every replica returns the latest write", "It means the database is available during network partitions", "It means a transaction moves the database between states that satisfy declared constraints and application invariants", "It means data is spread evenly across shards"], answer: 2, explain: "ACID consistency is about invariants: constraints are checked at commit, and application rules hold when transactions are correct. The replica-freshness meaning belongs to CAP's linearizability, a separate concept." },
    { q: "Two concurrent transactions each lock a different row, then each try to lock the other's row. What happens in a typical database?", options: ["The database detects the deadlock cycle and aborts one transaction, which the application should retry", "Both wait forever", "Both succeed because of MVCC", "The later transaction silently skips the row"], answer: 0, explain: "Row-level writers lock against each other even under MVCC. Databases run deadlock detection (or lock timeouts), pick a victim and raise an error. Applications must retry, and can avoid most deadlocks by acquiring locks in a consistent order." },
    { q: "You set synchronous_commit = off in PostgreSQL to speed up a logging table. What have you given up?", options: ["Atomicity of multi-row transactions", "Crash safety of the database files", "Durability of the last moments of committed transactions after a crash, but not integrity", "Foreign key enforcement"], answer: 2, explain: "Asynchronous commit acknowledges before the WAL flush. After a crash you may lose the most recent commits, yet the database stays consistent because WAL ordering is still followed. Atomicity and constraints are unaffected." },
    { q: "In which case does a database transaction alone NOT give you atomicity?", options: ["Updating two tables in the same database", "An order service writing to its database and then publishing to a message broker as two separate steps", "Inserting 10,000 rows in one transaction", "Using SAVEPOINT inside a transaction"], answer: 1, explain: "A local transaction covers only that database. The broker publish is outside it, so a crash between the two leaves the systems inconsistent. The outbox pattern turns it into a single local transaction plus reliable relay." }
  ],
  flashcards: [
    { front: "ACID", back: "Atomicity (all or nothing), Consistency (invariants hold), Isolation (concurrent transactions do not interfere), Durability (committed data survives crashes)." },
    { front: "Write-ahead logging rule", back: "Log records describing a change must be flushed to stable storage before the changed data page is written. Commit is durable when the commit record is flushed." },
    { front: "Redo vs undo", back: "Redo re-applies committed changes lost from memory in a crash; undo reverses changes of uncommitted transactions that reached disk." },
    { front: "Two-phase locking", back: "Acquire locks while running, release only at commit or abort. Gives serializability but readers block writers and deadlocks are possible." },
    { front: "MVCC", back: "Keep multiple row versions so readers see a consistent snapshot without blocking writers; old versions need garbage collection." },
    { front: "Savepoint", back: "A named point within a transaction to which you can roll back without aborting the whole transaction." },
    { front: "Group commit", back: "Batching the WAL records of several concurrent transactions into one fsync to improve throughput." },
    { front: "ACID C vs CAP C", back: "ACID C: invariants preserved by a transaction. CAP C: linearizable reads across replicas. Unrelated." },
    { front: "Deadlock", back: "A cycle of transactions each waiting for a lock another holds. The database aborts one victim; applications retry." },
    { front: "Why not hold a transaction open over a network call?", back: "Locks and snapshots stay pinned for an unbounded time, blocking other work and bloating version storage." }
  ],
  resources: [
    { title: "PostgreSQL: Write-Ahead Logging (WAL)", url: "https://www.postgresql.org/docs/current/wal-intro.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Short, precise explanation of why the log is written first and how recovery uses it.", free: true },
    { title: "PostgreSQL: Concurrency Control", url: "https://www.postgresql.org/docs/current/mvcc.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Authoritative description of MVCC, isolation levels and explicit locking.", free: true },
    { title: "PostgreSQL: Explicit Locking", url: "https://www.postgresql.org/docs/current/explicit-locking.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Row locks, FOR UPDATE, advisory locks and deadlock behaviour in detail.", free: true },
    { title: "Designing Data-Intensive Applications, chapter 7: Transactions", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "The definitive readable treatment of what ACID does and does not promise.", free: false },
    { title: "Jepsen: Consistency Models", url: "https://jepsen.io/consistency", type: "article", author: "Kyle Kingsbury", why: "Map of isolation and consistency models showing which anomalies each permits.", free: true }
  ],
  viz: []
});
