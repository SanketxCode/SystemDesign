SDH.addTopic({
  id: "isolation-levels-mvcc",
  track: "storage",
  kind: "concept",
  title: "Isolation Levels, Anomalies & MVCC",
  subtitle: "What concurrent transactions can see of each other, which bugs each level allows, and how row versions make it cheap.",
  level: 3,
  minutes: 38,
  importance: 3,
  tags: ["isolation", "mvcc", "snapshot-isolation", "serializable", "concurrency"],
  prereqs: ["transactions-acid"],
  related: ["indexing", "replication", "distributed-transactions", "consistency-models", "distributed-locks", "b-tree-vs-lsm"],
  summary: "Perfect isolation is expensive, so databases offer weaker levels that permit specific anomalies: dirty reads, non-repeatable reads, phantoms, lost updates and write skew. This topic gives a timeline for every anomaly, the standard levels and snapshot isolation, how MVCC works in PostgreSQL and InnoDB, and the practical tools (FOR UPDATE, conditional writes, optimistic versions) that fix the gaps.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: editing a shared document without a rulebook",
      blocks: [
        { t: "p", text: "Two colleagues open the same spreadsheet. One is mid-way through reorganising a budget, with totals temporarily not adding up. The other, at that moment, prints a report and sees nonsense. Or both read cell B2 (100), both add 10 in their heads, and both type 110, so one of the two additions vanishes. Or each checks that at least two people are on call, each concludes it is safe to remove themselves, and the pager is left unmanned. In each case, every individual action was legal. The **interleaving** of actions was the bug." },
        { t: "p", text: "The ideal fix is **serializability**: the outcome of running transactions concurrently is the same as running them one at a time in some order. It is simple to reason about and costly to provide, because the database must detect or prevent every dangerous interleaving, typically with locks that block work or with aborts that waste it. So databases let you choose a weaker **isolation level**, which allows some anomalies in return for throughput. Your job is to know which anomalies your level allows and to close those gaps yourself where they matter." },
        { t: "callout", kind: "warn", title: "The default is almost never serializable", text: "PostgreSQL, Oracle and SQL Server default to READ COMMITTED. MySQL InnoDB defaults to REPEATABLE READ. CockroachDB and Spanner default to serializable. If your code has a read-then-write step and you never chose a level, you are probably exposed to lost updates or write skew right now." }
      ]
    },
    {
      id: "anomalies",
      title: "The anomalies, each with a timeline",
      blocks: [
        { t: "p", text: "All examples use a tiny table. `accounts(id, balance)` with A=100 and B=100, and `doctors(name, on_call)` with Alice and Bob both on call. T1 and T2 are concurrent transactions; time flows downward." },
        { t: "h", text: "1. Dirty read: reading another transaction's uncommitted data" },
        { t: "sequence", caption: "T1 deducts 50 from A but then rolls back. T2 read the temporary value and acts on money that never existed.", actors: [{ id: "t1", label: "T1" }, { id: "db", label: "Database" }, { id: "t2", label: "T2" }], steps: [
          { from: "t1", to: "db", text: "UPDATE A: 100 -> 50 (not committed)" },
          { from: "t2", to: "db", text: "SELECT A", note: "dirty read returns 50" },
          { from: "t1", to: "db", text: "ROLLBACK", note: "A is 100 again" },
          { from: "t2", to: "t2", text: "decides based on A = 50, which never committed" }
        ] },
        { t: "h", text: "2. Non-repeatable read (fuzzy read): the same row changes between two reads" },
        { t: "sequence", caption: "T1 reads A twice within one transaction and gets two different committed values.", actors: [{ id: "t1", label: "T1" }, { id: "db", label: "Database" }, { id: "t2", label: "T2" }], steps: [
          { from: "t1", to: "db", text: "SELECT balance FROM A", note: "returns 100" },
          { from: "t2", to: "db", text: "UPDATE A = 50; COMMIT" },
          { from: "t1", to: "db", text: "SELECT balance FROM A", note: "returns 50: different from the first read" }
        ] },
        { t: "h", text: "3. Phantom read: the set of rows matching a predicate changes" },
        { t: "p", text: "T1 runs `SELECT count(*) FROM bookings WHERE room = 5 AND day = 'Mon'` and sees 0. T2 inserts a booking for room 5 on Monday and commits. T1 runs the same query again and now sees 1. Individual rows did not change, a new row joined the result set. Locking only the rows you read cannot prevent it, because the row you would need to lock does not exist yet. That is why phantoms need **predicate locks** or **gap/next-key locks** or snapshots." },
        { t: "h", text: "4. Lost update: a read-modify-write overwrites a concurrent change" },
        { t: "sequence", caption: "Both transactions read A=100, add 10 and write 110. One increment is lost. Final balance should be 120.", actors: [{ id: "t1", label: "T1 (app)" }, { id: "db", label: "Database" }, { id: "t2", label: "T2 (app)" }], steps: [
          { from: "t1", to: "db", text: "SELECT balance FROM A", note: "100" },
          { from: "t2", to: "db", text: "SELECT balance FROM A", note: "100" },
          { from: "t1", to: "db", text: "UPDATE A SET balance = 110; COMMIT" },
          { from: "t2", to: "db", text: "UPDATE A SET balance = 110; COMMIT", note: "overwrites T1: T1's +10 is lost" }
        ] },
        { t: "h", text: "5. Write skew: two transactions read the same data and write different rows, breaking an invariant" },
        { t: "sequence", caption: "Invariant: at least one doctor on call. Each checks the count, sees 2, and removes themselves. Result: zero on call.", actors: [{ id: "t1", label: "T1 (Alice)" }, { id: "db", label: "Database" }, { id: "t2", label: "T2 (Bob)" }], steps: [
          { from: "t1", to: "db", text: "SELECT count(*) WHERE on_call", note: "2" },
          { from: "t2", to: "db", text: "SELECT count(*) WHERE on_call", note: "2" },
          { from: "t1", to: "db", text: "UPDATE doctors SET on_call=false WHERE name='Alice'; COMMIT" },
          { from: "t2", to: "db", text: "UPDATE doctors SET on_call=false WHERE name='Bob'; COMMIT", note: "invariant broken, no row conflicted" }
        ] },
        { t: "p", text: "Write skew is the subtle one: the two transactions write **different rows**, so row-level conflict detection (the thing snapshot isolation relies on) sees nothing. Phantoms often cause it (booking the same meeting room for the same slot: each transaction checks that no conflicting booking exists, then inserts its own). Other classics: double-spending from two accounts with a combined-balance rule, claiming the same username, selling the last seat when seats are separate rows." },
        { t: "viz", id: "isolation-anomalies", caption: "Pick an isolation level and replay interleavings of two transactions to see which anomalies it permits and which it prevents." }
      ]
    },
    {
      id: "levels",
      title: "The levels: standard definitions and the real ones",
      blocks: [
        { t: "p", text: "The SQL standard defines four levels by which of three phenomena (dirty read, non-repeatable read, phantom) they forbid. It is imprecise, and real engines deviate, notably by offering **snapshot isolation**, which the standard did not anticipate." },
        { t: "table", head: ["Level", "Dirty read", "Non-repeatable read", "Phantom", "Lost update", "Write skew"], rows: [
          ["READ UNCOMMITTED", "Possible", "Possible", "Possible", "Possible", "Possible"],
          ["READ COMMITTED", "Prevented", "Possible", "Possible", "Possible", "Possible"],
          ["REPEATABLE READ (standard)", "Prevented", "Prevented", "Possible (by the standard)", "Possible", "Possible"],
          ["SNAPSHOT ISOLATION", "Prevented", "Prevented", "Prevented for reads", "Prevented (first-committer-wins)", "Possible"],
          ["SERIALIZABLE", "Prevented", "Prevented", "Prevented", "Prevented", "Prevented"]
        ], caption: "Simplified. The standard says nothing about lost update or write skew; 'Possible' at REPEATABLE READ means you cannot rely on the name (a purely lock-based implementation would block both). Engines differ in the details: for example PostgreSQL's REPEATABLE READ is actually snapshot isolation, and InnoDB's REPEATABLE READ blocks some phantoms with gap locks but can still lose updates in read-then-write code." },
        { t: "list", items: [
          "**READ UNCOMMITTED:** you may see uncommitted data. PostgreSQL does not implement it (it behaves as READ COMMITTED). Almost never what you want.",
          "**READ COMMITTED:** each **statement** sees only data committed before that statement began. Two statements in one transaction can see different data. The default in PostgreSQL, Oracle, SQL Server. Good enough for many CRUD flows, dangerous for read-modify-write.",
          "**REPEATABLE READ / SNAPSHOT:** the whole **transaction** sees one snapshot taken at its start (or first statement). Reads are stable, which is excellent for reports and multi-query consistency. PostgreSQL aborts a transaction that tries to update a row changed since its snapshot (`could not serialize access due to concurrent update`), which prevents lost updates. InnoDB takes the snapshot on first read and does **not** abort in that case: a plain `UPDATE ... SET x = x + 1` works on the latest version, but an application-level read, compute, write sequence can still lose updates.",
          "**SERIALIZABLE:** equivalent to some serial order. Implemented by actual serial execution (VoltDB, Redis scripts, single-threaded), by two-phase locking with predicate or range locks (SQL Server, InnoDB's serializable turning reads into locking reads), or by **serializable snapshot isolation (SSI)**, which runs on snapshots but tracks read-write dependencies and aborts transactions that would form a dangerous cycle (PostgreSQL since 9.1, CockroachDB, FoundationDB-style optimistic validation)."
        ] },
        { t: "callout", kind: "sde2", title: "Snapshot isolation is not serializable", text: "Many engines label snapshot isolation as REPEATABLE READ or even SERIALIZABLE (Oracle's SERIALIZABLE is snapshot isolation). It stops dirty reads, non-repeatable reads, most phantoms and lost updates, yet allows write skew. This precise gap is a favourite interview probe. Jepsen's consistency map lists these relationships." }
      ]
    },
    {
      id: "how-it-works",
      title: "How MVCC works",
      blocks: [
        { t: "p", text: "**Multi-version concurrency control** gives each transaction a consistent view by keeping old versions of rows alive while any transaction might still need them. Reads do not take locks, so **readers never block writers and writers never block readers**. The two big implementations differ in where old versions live." },
        { t: "h", text: "PostgreSQL: versions live in the table (xmin and xmax)" },
        { t: "p", text: "Every row version (a tuple) carries two hidden transaction ids: `xmin`, the transaction that created it, and `xmax`, the transaction that deleted or superseded it (0 if still live). An `UPDATE` does not change a tuple in place: it marks the old tuple with `xmax` = current transaction and inserts a new tuple with `xmin` = current transaction." },
        { t: "table", head: ["Tuple", "id", "balance", "xmin", "xmax", "Notes"], rows: [
          ["v1", "A", "100", "100", "205", "Created by tx 100, superseded by tx 205"],
          ["v2", "A", "50", "205", "0", "Created by tx 205, still current"]
        ], caption: "After transaction 205 updates A from 100 to 50 and commits." },
        { t: "p", text: "A **snapshot** records which transactions were in progress or had committed when it was taken. A tuple is visible to a snapshot if its `xmin` committed before the snapshot (or is the current transaction), and its `xmax` is either 0, or belongs to a transaction that had not committed as of the snapshot. A transaction whose snapshot predates 205 continues to see v1 (balance 100). One that starts after 205 commits sees v2 (50). Nobody blocked." },
        { t: "p", text: "The cost: dead tuples accumulate. **VACUUM** reclaims tuples that no running snapshot can see, and autovacuum runs it in the background. A long-running transaction, or an idle-in-transaction session that still holds a snapshot or has written something, holds back the cleanup horizon, so VACUUM cannot clean anything newer, and tables and indexes **bloat**. Every update also writes a new index entry for each index unless the update is a HOT update (no indexed column changed and space on the same page). Both facts should make you wary of updating hot rows constantly in PostgreSQL ([[indexing]])." },
        { t: "h", text: "MySQL InnoDB: versions live in the undo log" },
        { t: "p", text: "InnoDB updates the row **in place** in the clustered index and records the previous values in an **undo log**. Each row has a hidden transaction id and a roll pointer to its latest undo record, forming a chain of older versions. A consistent read builds a **read view** (the set of transactions committed at its start) and walks the undo chain from the current row backward until it finds a version visible to that view. A background **purge** thread deletes undo records once no read view needs them. The same undo log also powers rollback ([[transactions-acid]]). Long transactions again cause trouble: the history list grows, long chains slow reads, and the undo tablespace expands." },
        { t: "diagram", dir: "LR", caption: "Two ways to keep old versions. PostgreSQL keeps them as separate tuples in the table; InnoDB keeps the newest in the table and links back through undo.", nodes: [
          { id: "r1", label: "Reader (old snapshot)", kind: "client" },
          { id: "r2", label: "Reader (new snapshot)", kind: "client" },
          { id: "pg", label: "PostgreSQL heap", kind: "db", sub: "v1(xmax=205), v2(xmin=205)" },
          { id: "inn", label: "InnoDB clustered row", kind: "db", sub: "newest version + roll ptr" },
          { id: "undo", label: "Undo log chain", kind: "storage", sub: "older versions" }
        ], edges: [
          { from: "r1", to: "pg", label: "sees v1" }, { from: "r2", to: "pg", label: "sees v2" },
          { from: "r1", to: "inn", label: "snapshot read" }, { from: "inn", to: "undo", label: "follow roll ptr" }
        ] },
        { t: "h", text: "Write-write conflicts still need locks" },
        { t: "p", text: "MVCC removes read-write blocking, not write-write. If T1 has updated row A and not committed, T2's attempt to update A waits for T1's row lock. If T1 commits, then under READ COMMITTED T2 re-reads the new row and proceeds (re-evaluating its WHERE clause), while under snapshot isolation in PostgreSQL T2 aborts with a serialization failure because the row changed after its snapshot." },
        { t: "calc", title: "Worked example: avoiding the lost update with atomic SQL", lines: [
          { label: "Balance A starts at", expr: "100", result: "100" },
          { label: "T1: UPDATE accounts SET balance = balance + 10 WHERE id = 'A'", expr: "takes row lock, writes 110", result: "110 (uncommitted)" },
          { label: "T2: same statement, arrives concurrently", expr: "waits on T1's lock", result: "blocked" },
          { label: "T1 commits", expr: "lock released", result: "110 committed" },
          { label: "T2 resumes, re-reads latest version, adds 10", expr: "110 + 10", result: "120" }
        ], note: "The increment is computed inside the database against the latest committed value, so no update is lost at READ COMMITTED. The lost update in the earlier timeline happened because the application computed the new value from a stale read." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs: closing the gaps with locks, conditional writes and versions",
      blocks: [
        { t: "p", text: "You do not have to run everything at SERIALIZABLE. Most systems run at READ COMMITTED or snapshot and fix the few dangerous spots with targeted tools. In order of preference:" },
        { t: "steps", title: "Tools for read-modify-write races", items: [
          { title: "1. Push the logic into one atomic statement", text: "`UPDATE ... SET balance = balance - 200 WHERE id = ? AND balance >= 200` and check the affected row count. Also `INSERT ... ON CONFLICT DO NOTHING`. No explicit lock, no race." },
          { title: "2. Lock the rows you read: SELECT ... FOR UPDATE", text: "Take a **pessimistic** exclusive lock on the rows you read so others wait until you commit. `FOR SHARE` blocks writers only. `SKIP LOCKED` lets workers claim different rows without waiting (a simple job queue); `NOWAIT` fails fast." },
          { title: "3. Optimistic concurrency with a version column", text: "Read the row and its `version`. Write `UPDATE ... SET ..., version = version + 1 WHERE id = ? AND version = ?`. If 0 rows are affected, someone else changed it: re-read and retry. No locks held while the user thinks; good under low contention." },
          { title: "4. Materialise the conflict (for write skew)", text: "Create a row that both transactions must write, such as a lock row per room-and-day or per doctor group, so the conflict becomes a detectable write-write. Awkward, but works at any level." },
          { title: "5. Constraints and unique indexes", text: "A `UNIQUE (room, day, slot)` constraint stops double booking regardless of isolation. Use exclusion constraints in PostgreSQL for overlapping ranges. When you can express the invariant as a constraint, do." },
          { title: "6. SERIALIZABLE with retry", text: "Run the transaction at serializable (PostgreSQL SSI, CockroachDB default) and retry on serialization failure (SQLSTATE 40001). Simplest to reason about: no special-casing, at the cost of aborts under contention." }
        ] },
        { t: "code", lang: "sql", code: "-- Pessimistic: fix write skew in the on-call example by locking the rows that define the invariant\nBEGIN;\n  SELECT * FROM doctors WHERE on_call = true FOR UPDATE;   -- locks both rows\n  -- now count in the app: 2 on call, so safe to proceed\n  UPDATE doctors SET on_call = false WHERE name = 'Alice';\nCOMMIT;   -- Bob's transaction blocked on the SELECT, then re-reads and sees only 1 on call\n\n-- Optimistic: version column\nUPDATE products SET stock = 9, version = version + 1 WHERE id = 42 AND version = 7;\n-- 0 rows affected => conflict: re-read and retry\n\n-- Job queue without contention\nSELECT id FROM jobs WHERE status = 'new' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED;", caption: "FOR UPDATE on a SELECT that defines the invariant also closes many write-skew cases, since the rows are locked. It does not protect against a phantom newly inserted row, which needs a constraint or serializable." },
        { t: "compare", title: "Pessimistic vs optimistic concurrency", items: [
          { name: "Pessimistic (locks)", pros: ["No wasted work: conflicting transactions wait", "Correct under high contention", "Simple mental model"], cons: ["Holds locks, reducing concurrency", "Deadlock risk", "Bad if the transaction spans user think time"], useWhen: "Hot rows, short transactions, inventory decrement, job claiming." },
          { name: "Optimistic (versions / SSI)", pros: ["No blocking while working", "Scales with mostly disjoint access", "Works across HTTP requests (ETag, version in the form)"], cons: ["Aborts and retries under contention waste work", "Retry logic is mandatory", "Starvation possible for long transactions"], useWhen: "Low conflict rates, long-lived edits like documents and profiles, distributed or cross-request flows." }
        ] },
        { t: "callout", kind: "tip", title: "A reasoning recipe", text: "For any transaction ask: what did I read, what do I assume stays true until I write, and what stops a concurrent transaction from invalidating that assumption? If the answer is \"nothing\", you have an anomaly. Then pick the cheapest fix from the list above." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems and their actual behaviour",
      blocks: [
        { t: "table", head: ["System", "Default level", "Notes"], rows: [
          ["PostgreSQL", "READ COMMITTED", "REPEATABLE READ is snapshot isolation (no phantoms); SERIALIZABLE uses SSI and may abort with 40001. Row versions in the heap, VACUUM."],
          ["MySQL InnoDB", "REPEATABLE READ", "Consistent reads from undo-based read view; locking reads and writes use next-key locks (gap locks), which block many phantoms. Serializable makes plain SELECTs locking reads."],
          ["Oracle", "READ COMMITTED", "Its SERIALIZABLE is snapshot isolation, not truly serializable. Undo segments, `ORA-08177` on conflict."],
          ["SQL Server", "READ COMMITTED (locking)", "Optional READ_COMMITTED_SNAPSHOT and SNAPSHOT isolation use row versions in tempdb."],
          ["CockroachDB", "SERIALIZABLE", "Distributed, serializable by default, with client-side retries on 40001; newer versions also offer weaker levels."],
          ["Spanner", "Serializable / external consistency", "Strict serializable read-write transactions, using TrueTime and 2PC ([[distributed-transactions]])."],
          ["MongoDB", "Snapshot reads in multi-document transactions", "Read concern and write concern control visibility and durability; single-document operations are atomic."],
          ["DynamoDB", "Serializable for TransactWrite", "Transactions are serializable; non-transactional reads can be eventually or strongly consistent."]
        ], caption: "Verify against your version's documentation; defaults and options change." },
        { t: "p", text: "Across replicas, a second family of anomalies appears: stale reads, going back in time, seeing effects before causes. Those are the **consistency models** problem rather than isolation within one node ([[consistency-models]], [[replication-lag-patterns]]). Do not conflate the two: isolation is about concurrent transactions; consistency models are about replicas and ordering. Strict serializability combines both." }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"Isolation levels trade anomalies for concurrency. Read committed blocks dirty reads, but a row can change between statements. Snapshot or repeatable read gives one consistent snapshot per transaction, so reads are stable and lost updates are caught, but write skew is still possible when two transactions read overlapping data and write different rows. Serializable removes all of it, using locks or SSI with retries. Most databases implement this with MVCC: each row has versions, readers see a snapshot, and writers don't block readers. In practice I stay at the default and fix hot spots with atomic updates, SELECT FOR UPDATE, version columns, or unique constraints, and retry on serialization failures.\"" },
        { t: "p", text: "It comes up in any design with scarce inventory or balances: ticket booking, flash sales, wallets, rate-limited resources, leader election ([[cs-ticket-booking]], [[cs-flash-sale]], [[cs-digital-wallet]], [[cs-payment-system]]). Always say which invariant you protect and how." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"Give me an example of write skew.\"** Doctors on call, or two bookings of the same room; explain why row-level conflict detection does not see it.",
          "**\"Is MVCC the same as snapshot isolation?\"** No. MVCC is the mechanism; snapshot isolation is a guarantee. MVCC can also implement READ COMMITTED (new snapshot per statement) and, with extra tracking, serializable (SSI).",
          "**\"Why does a long transaction hurt PostgreSQL?\"** It pins old tuple versions, so VACUUM cannot reclaim them and tables bloat.",
          "**\"How do you implement a job queue on a database?\"** `FOR UPDATE SKIP LOCKED`.",
          "**\"Optimistic or pessimistic?\"** Low contention or long edits: optimistic with versions. High contention on hot rows: pessimistic or an atomic statement.",
          "**\"Does serializable mean slow?\"** Not necessarily. SSI has modest overhead when conflicts are rare; the real costs are aborts under contention and the need for retry logic."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Check-then-act in application code** (SELECT count, then INSERT) at READ COMMITTED. Use a constraint or a lock.",
          "**Believing REPEATABLE READ means the same thing everywhere.** PostgreSQL's aborts on concurrent update; InnoDB's silently proceeds on the latest version for writes.",
          "**Not retrying 40001 and deadlock errors.** Serializable and snapshot modes expect retries as part of normal operation.",
          "**FOR UPDATE on the wrong rows.** It locks only rows that exist and match. It does not lock \"absence\", so it will not stop a phantom insert.",
          "**Forgetting an index on the locking query.** In InnoDB, a locking read or update without a usable index can lock far more rows or the whole table's range.",
          "**Idle in transaction sessions.** A connection that did BEGIN and then sat idle pins snapshots and locks. Set `idle_in_transaction_session_timeout`.",
          "**Using READ UNCOMMITTED or NOLOCK hints for speed.** You will eventually read data that never existed.",
          "**Assuming isolation covers replicas.** Reads from a lagging replica are a separate problem ([[replication]])."
        ] }
      ]
    }
  ],
  takeaways: [
    "Isolation levels trade anomalies for concurrency; know exactly which anomalies your database's default level allows.",
    "Dirty reads, non-repeatable reads, phantoms, lost updates and write skew each have a distinct interleaving; write skew is not prevented by snapshot isolation.",
    "READ COMMITTED gives each statement a fresh view; snapshot / repeatable read gives each transaction one view; serializable matches some serial order.",
    "MVCC keeps multiple row versions so readers never block writers: PostgreSQL stores versions in the heap using xmin and xmax and relies on VACUUM; InnoDB updates in place with an undo-log version chain and purge.",
    "MVCC does not remove write-write conflicts; those still use row locks, and long transactions pin old versions in every MVCC engine.",
    "Fix read-modify-write races with atomic UPDATEs, SELECT FOR UPDATE, version-column optimistic checks, unique or exclusion constraints, or serializable isolation plus retries.",
    "Pessimistic locking suits hot rows and short transactions; optimistic concurrency suits low contention and long-lived edits.",
    "Isolation concerns concurrent transactions; consistency models concern replicas. Do not conflate them."
  ],
  interviewQuestions: [
    { q: "Two users try to book the last seat at the same time. Walk through how each isolation level behaves and how you would guarantee a single winner.", level: "SDE-2", hint: "Start with the check-then-act race, then name three fixes.", answer: ["At read committed, both read seat free, both update: second overwrites unless the update is conditional.", "Fix 1: atomic conditional update UPDATE seats SET holder=? WHERE id=? AND holder IS NULL and check rows affected.", "Fix 2: SELECT ... FOR UPDATE on the seat row, then update.", "Fix 3: unique constraint on (event, seat), or serializable with retry.", "Say you never hold a transaction open during payment; use a hold with expiry."] },
    { q: "Explain write skew with an example and say which isolation levels prevent it.", level: "SDE-2", hint: "Different rows written, invariant spans both.", answer: ["Two on-call doctors each check the count is 2, then each sets themselves off call; both commit; zero on call.", "No two transactions wrote the same row, so snapshot isolation's first-committer-wins does not detect it.", "Prevented by serializable (SSI aborts one, 2PL locks predicates), or by locking the read set with FOR UPDATE, or by materialising the conflict in a row.", "Also appears as double booking and username claims; unique constraints solve some."] },
    { q: "How does MVCC let readers avoid blocking writers, and what is the cost?", level: "SDE-2", hint: "Versions, snapshots, cleanup.", answer: ["Each write creates a new version; readers use a snapshot and pick the visible version.", "PostgreSQL: xmin/xmax in tuples, visibility from the snapshot; InnoDB: in-place row plus undo chain and read view.", "Costs: version storage, VACUUM or purge, bloat, long transactions pinning history.", "Write-write conflicts still need locks.", "Mention HOT updates or purge lag as operational signals."] },
    { q: "When would you choose optimistic over pessimistic concurrency control?", level: "SDE-2", hint: "Contention level and transaction duration.", answer: ["Optimistic when conflicts are rare and edits are long or span requests (version column or ETag).", "Pessimistic when contention is high on hot rows and a retry storm would waste work.", "Optimistic requires retry logic and idempotent handling.", "Pessimistic requires short transactions and consistent lock ordering to avoid deadlocks.", "Mention SKIP LOCKED for queues as a pessimistic variant."] }
  ],
  quiz: [
    { q: "At READ COMMITTED, two requests each run: SELECT stock (gets 1), compute stock-1 in the app, UPDATE stock = 0, COMMIT. Both succeed and two items ship. Which anomaly is this and what is the best fix?", options: ["Dirty read; use READ UNCOMMITTED", "Lost update; use UPDATE stock = stock - 1 WHERE id = ? AND stock > 0 and check the row count", "Phantom read; add an index", "Non-repeatable read; add a longer timeout"], answer: 1, explain: "Both transactions based their write on a stale read, so one decrement overwrote the other: a lost update (here causing overselling). A conditional atomic update evaluates against the latest committed value under the row lock. Dirty reads need uncommitted data; indexes and timeouts do not change the interleaving." },
    { q: "In PostgreSQL at REPEATABLE READ, T1 and T2 both read row X, T1 updates X and commits, then T2 tries to update X. What happens?", options: ["T2 silently overwrites T1's change", "T2 blocks forever", "T1's commit is rolled back", "T2 fails with a serialization error and must retry"], answer: 3, explain: "PostgreSQL's snapshot isolation uses first-committer-wins: T2's snapshot predates T1's committed change, so updating that row raises 'could not serialize access due to concurrent update'. The application should retry the transaction. This prevents lost updates, unlike InnoDB's behaviour for application-level read-modify-write." },
    { q: "Which scenario can snapshot isolation NOT prevent?", options: ["A report that sees the same totals on two reads in one transaction", "Two concurrent transactions overwriting the same row", "Two transactions each reading that two doctors are on call and each removing a different doctor", "Reading another transaction's uncommitted rows"], answer: 2, explain: "That is write skew: reads overlap, writes touch different rows, so row-level conflict detection sees no conflict. Snapshot isolation does prevent stable-read violations, same-row overwrites (first-committer-wins) and dirty reads." },
    { q: "Why does a forgotten idle-in-transaction session cause table bloat in PostgreSQL?", options: ["It holds an exclusive lock on every table", "Its old snapshot forces VACUUM to keep all row versions newer than that snapshot, so dead tuples cannot be reclaimed", "It disables autovacuum entirely", "It duplicates the table on disk"], answer: 1, explain: "VACUUM can only remove tuple versions that no active transaction could still need. An idle session that holds an old snapshot (for example at REPEATABLE READ, or with an open cursor) or that has already written and so owns a transaction id holds that horizon back, and everything that died since is retained. It does not need to hold table locks to cause this." },
    { q: "How does InnoDB give a REPEATABLE READ transaction its consistent view of a row that others updated after the transaction started?", options: ["It follows the row's roll pointer through the undo log until it finds a version visible to the read view", "It copies the table into a temporary snapshot at BEGIN", "It blocks the writers until the reader commits", "It keeps all versions as separate rows in the heap"], answer: 0, explain: "InnoDB stores the newest version in the clustered index and old versions as undo records linked by roll pointers. A consistent read walks that chain. PostgreSQL, not InnoDB, stores versions as separate heap tuples." },
    { q: "You need a worker pool to claim jobs from a SQL table without two workers taking the same job and without waiting on each other. What is the idiom?", options: ["SELECT ... LIMIT 1 then UPDATE in application code at READ COMMITTED", "LOCK TABLE jobs IN ACCESS EXCLUSIVE MODE", "SELECT ... FOR SHARE so all workers see the job", "SELECT ... FOR UPDATE SKIP LOCKED inside a transaction"], answer: 3, explain: "SKIP LOCKED makes each worker lock a different set of unlocked rows and skip ones already claimed. A plain select-then-update races; table locks serialise all workers; FOR SHARE lets multiple workers read the same job and then collide." }
  ],
  flashcards: [
    { front: "Dirty read", back: "Reading data written by a transaction that has not committed (and may roll back). Prevented from READ COMMITTED upward." },
    { front: "Non-repeatable read", back: "Reading the same row twice in a transaction and getting different committed values. Prevented by snapshot or repeatable read." },
    { front: "Phantom read", back: "A repeated query with the same predicate returns a different set of rows because another transaction inserted or deleted matching rows." },
    { front: "Lost update", back: "Two transactions read a value, both compute from it, and the later write overwrites the earlier one. Fix with atomic updates, locks or version checks." },
    { front: "Write skew", back: "Two transactions read overlapping data and write different rows, together violating an invariant. Allowed by snapshot isolation; prevented by serializable." },
    { front: "Snapshot isolation", back: "Each transaction reads from a consistent snapshot taken at its start; concurrent writers to the same row conflict (first committer wins). Allows write skew." },
    { front: "SSI", back: "Serializable snapshot isolation: snapshots plus tracking of read-write dependencies, aborting transactions that would create a dangerous cycle. Used by PostgreSQL SERIALIZABLE." },
    { front: "xmin and xmax", back: "PostgreSQL hidden columns: the transaction that created a tuple version and the transaction that deleted or superseded it." },
    { front: "SELECT FOR UPDATE", back: "Locks the selected rows exclusively until the transaction ends. SKIP LOCKED skips locked rows (job queues); NOWAIT errors immediately." },
    { front: "Optimistic concurrency control", back: "Do not lock; read a version, write with WHERE version = ?, and retry if zero rows changed." },
    { front: "Why can long transactions hurt MVCC databases?", back: "They pin old row versions, preventing VACUUM (PostgreSQL) or purge (InnoDB) from reclaiming them, causing bloat and slower reads." }
  ],
  resources: [
    { title: "PostgreSQL: Transaction Isolation", url: "https://www.postgresql.org/docs/current/transaction-iso.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Precise per-level behaviour, including the table of phenomena and the SSI notes; read it with a psql prompt open.", free: true },
    { title: "PostgreSQL: Introduction to MVCC", url: "https://www.postgresql.org/docs/current/mvcc-intro.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Short explanation of why readers and writers do not block each other.", free: true },
    { title: "Jepsen: Consistency Models", url: "https://jepsen.io/consistency", type: "article", author: "Kyle Kingsbury", why: "An interactive map of isolation and consistency models showing exactly how snapshot isolation, serializability and the rest relate.", free: true },
    { title: "Serializable Snapshot Isolation in PostgreSQL", url: "https://arxiv.org/abs/1208.4179", type: "paper", author: "Ports and Grittner", why: "How a production database added true serializability on top of snapshots; read the introduction and examples.", free: true },
    { title: "Designing Data-Intensive Applications, chapter 7: Transactions", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "The best prose treatment of write skew, phantoms and the three ways to implement serializability.", free: false }
  ],
  viz: ["isolation-anomalies"]
});
