SDH.addTopic({
  id: 'distributed-locks',
  track: 'distributed',
  kind: 'concept',
  title: 'Distributed Locks & Fencing Tokens',
  subtitle: 'Mutual exclusion across machines is a lease, not a promise. Without fencing tokens, a paused client can still corrupt your data.',
  level: 3,
  minutes: 35,
  importance: 3,
  tags: ['locks', 'redlock', 'zookeeper', 'etcd', 'fencing', 'leases', 'mutual-exclusion'],
  prereqs: ['failure-detection', 'consensus-raft-paxos'],
  related: ['leader-election', 'idempotency-exactly-once', 'time-and-clocks', 'distributed-cache', 'concurrency-basics', 'service-discovery', 'distributed-transactions', 'quorums'],
  summary: 'A distributed lock gives at most one process at a time the right to act on a resource, but processes can pause, clocks can drift and networks delay messages, so every lock with an expiry can be held by two clients at once. Fencing tokens, monotonically increasing numbers checked by the resource itself, make this safe. When correctness matters, prefer designs that avoid locks: CAS, idempotency, or single-writer partitioning.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the key to the shared kitchen',
      blocks: [
        { t: 'p', text: "A shared office kitchen has one rule: only the person holding the key may use the oven. Inside one building this works because the key is a physical object and the holder is visibly present. Now imagine the kitchen is in another city and you are given a ticket that says 'valid for 30 minutes'. You walk in at minute 0. At minute 5 you faint. You lie there for an hour. Meanwhile your ticket expires, the manager issues a new ticket to someone else, and they start cooking. You wake up, still believing you hold the key, and switch on the oven that they are using. Nothing about your ticket told you it had expired." },
        { t: 'p', text: "This story is the whole difficulty of **distributed locks**. A mutual exclusion lock within one process is easy: the operating system arbitrates, a thread that holds a mutex is running, and if it crashes the process dies. Across machines there is no shared memory and no common clock. A lock must be granted by some third party (a lock service), and since a client that crashes must not hold the lock forever, the lock has to **expire** (a **lease**). But expiry means the lock service and the client can disagree about whether the client still holds it." },
        { t: 'h', text: 'Why local locks are not enough' },
        { t: 'p', text: "Suppose a nightly job must run on exactly one of three worker instances, or only one request at a time may modify user 42's wallet. A `synchronized` block or `ReentrantLock` lives in one JVM; the other instances never see it. The moment there is more than one process, you need an arbiter that all of them can reach, and you inherit all the failure modes of the network: the arbiter can be down, the message granting the lock can be delayed, the holder can be paused." },
        { t: 'h', text: 'Two different reasons to lock' },
        { t: 'list', ordered: false, items: [
          "**Efficiency:** the lock avoids doing the same work twice (two workers building the same report, two requests refilling the same cache key). If the lock occasionally fails and two clients run, you waste some money or compute but nothing is corrupted. A simple Redis lock is usually fine.",
          "**Correctness:** the lock prevents data corruption (two writers on the same file, double-spending a balance, two leaders). If the lock fails and two clients proceed, data is damaged. Here you need a mechanism that holds under pauses and delays, and that means fencing tokens."
        ] },
        { t: 'p', text: "Martin Kleppmann makes this distinction central to his analysis of the topic; it is the first question to ask in an interview too: *what happens if two clients hold the lock at once?*" }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How distributed locks are built',
      blocks: [
        { t: 'p', text: "Every implementation has the same skeleton: a **lock service** stores a small piece of state (who holds the lock), clients **acquire** with an atomic operation, hold the lock for a **lease** that must be renewed, and **release** explicitly. The implementations differ in how strongly the lock service itself is replicated and whether they hand out a fencing token." },
        { t: 'h', text: '1. A database row lock or conditional update' },
        { t: 'p', text: "If you already have a relational database, you can lock with it. `SELECT ... FOR UPDATE` locks a row for the duration of a transaction: simple, correct while the transaction lives, and the database releases the lock when the connection dies. For leases that outlive a transaction, keep a lock table and acquire with a conditional write:" },
        { t: 'code', lang: 'sql', code: "-- acquire (succeeds if free or expired); returns 1 row if we got it\nUPDATE locks\n   SET owner = 'worker-7', expires_at = now() + interval '30 seconds',\n       token = token + 1\n WHERE name = 'nightly-report'\n   AND (owner IS NULL OR expires_at < now())\nRETURNING token;\n\n-- release only if still ours\nUPDATE locks SET owner = NULL WHERE name = 'nightly-report' AND owner = 'worker-7';", caption: 'A lock as a row. The monotonically increasing token column doubles as a fencing token.' },
        { t: 'p', text: "PostgreSQL also offers **advisory locks** (`pg_advisory_lock`) bound to a session or transaction. Advantages: no new infrastructure, transactional with your data, and the token can be a sequence. Disadvantages: the database is a shared bottleneck and a single point of failure unless replicated (and with asynchronous replication the lock state can be lost on failover), and `now()` comparison across a replica set assumes sane clocks." },
        { t: 'h', text: '2. Redis: SET NX PX with a unique token' },
        { t: 'p', text: "Redis is the most common choice for efficiency locks because it is fast and ubiquitous. The correct single-instance recipe has two parts:" },
        { t: 'code', lang: 'bash', code: "# acquire: set only if it does not exist (NX), expire after 30 s (PX 30000), value is a unique random token\nSET lock:report 4f1c9a7e-3b2d-4c11-9a0e-aa13 NX PX 30000\n\n# release: delete only if the value still equals OUR token, atomically (Lua)\nEVAL \"if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end\" 1 lock:report 4f1c9a7e-3b2d-4c11-9a0e-aa13", caption: 'NX gives atomic test-and-set; PX gives automatic expiry so a crashed holder cannot block forever; the random token stops client A from deleting a lock that has since been granted to client B.' },
        { t: 'p', text: "Why the token matters: client A takes the lock with a 30 s TTL, its work takes 40 s, the key expires, client B takes the lock, and A finishes and calls a naive `DEL lock:report`, deleting B's lock and letting C in. The compare-and-delete script prevents that particular error (but not the underlying problem that A and B were both working at the same time)." },
        { t: 'p', text: "Weaknesses of a single Redis: if it dies, locks are unavailable. If it is replicated asynchronously and the primary fails after granting a lock but before the replica sees the key, the promoted replica has no record of the lock and a second client acquires it. Two holders. This is the problem the Redlock algorithm tried to solve." },
        { t: 'h', text: '3. ZooKeeper and etcd: locks from a consensus service' },
        { t: 'p', text: "ZooKeeper and etcd replicate their state with a consensus protocol ([[consensus-raft-paxos]]: Zab in ZooKeeper, Raft in etcd), so the lock state survives failure of a minority of nodes and updates are linearizable. They tie lock lifetime to a client's **session or lease**: if the client stops heart-beating, the server deletes what it owned." },
        { t: 'steps', title: 'ZooKeeper lock recipe (ephemeral sequential znodes)', items: [
          { title: 'Create', text: 'Each client creates an ephemeral sequential znode under /locks/report, getting names like lock-0000000017. Ephemeral means it disappears when the client session ends.' },
          { title: 'Check position', text: 'The client lists the children. If its znode has the lowest sequence number, it holds the lock.' },
          { title: 'Wait on the predecessor only', text: 'Otherwise it sets a watch on the znode just before its own (not the lowest). When the predecessor disappears, it re-checks. Watching only one predecessor avoids a herd of all waiters waking at once.' },
          { title: 'Release', text: 'Delete your znode (or let the session expire on crash). The next waiter is notified.' }
        ] },
        { t: 'p', text: "etcd offers the same through leases: a client creates a lease with a TTL, attaches a key to it, and keeps the lease alive. The lock is acquired by a transaction that creates the key only if it does not exist, and the key's **revision** (a cluster-wide monotonically increasing integer) orders waiters. Kubernetes uses a similar approach for controller leader election, with a Lease object updated by compare-and-swap on its resource version." },
        { t: 'diagram', dir: 'LR', caption: 'Lock service architectures. Replicated consensus stores keep lock state through failures; a single Redis does not.', nodes: [
          { id: 'c1', label: 'Client A', kind: 'client' },
          { id: 'c2', label: 'Client B', kind: 'client' },
          { id: 'ls', label: 'Lock service', kind: 'service', sub: 'ZooKeeper / etcd (3 or 5 nodes)' },
          { id: 'red', label: 'Single Redis', kind: 'cache', sub: 'fast, async replica' },
          { id: 'res', label: 'Protected resource', kind: 'storage', sub: 'checks fencing token' }
        ], edges: [
          { from: 'c1', to: 'ls', label: 'acquire / renew' },
          { from: 'c2', to: 'ls', label: 'wait' },
          { from: 'c1', to: 'red', label: 'SET NX PX', dashed: true },
          { from: 'c1', to: 'res', label: 'write + token' },
          { from: 'c2', to: 'res', label: 'write + token' }
        ] }
      ]
    },
    {
      id: 'fencing',
      title: 'The core problem: pauses, expiry and fencing tokens',
      blocks: [
        { t: 'p', text: "Return to the faint-in-the-kitchen story. Real systems have their own unconscious states: a **stop-the-world garbage collection** pause that can last seconds, a VM being live-migrated or paused by the hypervisor, the OS swapping the process out, a slow disk write, a long TCP retransmission, a laptop lid closing. During the pause the client does not execute any code, so it cannot notice that its lease expired. When it resumes, the very next line of code is 'write to the resource'." },
        { t: 'h', text: 'A precise failure timeline' },
        { t: 'table', head: ['Time', 'Event', 'Who believes they hold the lock'], rows: [
          ['t = 0 s', 'Client 1 acquires the lock, lease 30 s.', 'Client 1'],
          ['t = 1 s', 'Client 1 checks "lease valid?", reads the file, and begins to compute the new contents.', 'Client 1'],
          ['t = 2 s', 'Client 1 hits a stop-the-world GC pause lasting 35 s.', 'Client 1 (believes so, paused)'],
          ['t = 30 s', 'Lease expires on the lock service. Client 1 is not renewing.', 'nobody'],
          ['t = 31 s', 'Client 2 acquires the lock, reads the file, writes new contents, and continues.', 'Client 2'],
          ['t = 37 s', 'Client 1 resumes. It last checked at t = 1 s and its lease said valid until t = 30 s. It does not check again before the write. It overwrites the file.', 'Client 1 (wrongly) and Client 2'],
          ['t = 37 s', 'The file now holds Client 1\'s stale computation; Client 2\'s update is lost.', 'Data corrupted']
        ], caption: 'The lock service behaved correctly. The corruption comes from the gap between checking the lease and acting on it, which no client-side check can close.' },
        { t: 'p', text: "You cannot fix this by checking the lease validity more carefully on the client, because a pause can strike between the final check and the write; there is always a gap. Nor by lengthening the lease, because any finite lease can be exceeded by a long enough pause. The fix has to be on the **resource side**." },
        { t: 'h', text: 'Fencing tokens' },
        { t: 'p', text: "A **fencing token** is a number that increases every time the lock is granted. The lock service returns it along with the lock. The client includes the token in every request to the protected resource. The resource remembers the highest token it has seen and **rejects any request with a lower one**. The old holder is effectively fenced off, like a guard who recognises an outdated badge." },
        { t: 'sequence', caption: 'The same pause, with fencing tokens. The storage service rejects the stale write.', actors: [{ id: 'c1', label: 'Client 1' }, { id: 'ls', label: 'Lock service' }, { id: 'c2', label: 'Client 2' }, { id: 's', label: 'Storage' }], steps: [
          { from: 'c1', to: 'ls', text: 'acquire lock' },
          { from: 'ls', to: 'c1', text: 'granted, token 33, lease 30 s', dashed: true },
          { from: 'c1', to: 'c1', text: 'GC pause 35 s begins', dashed: true },
          { from: 'ls', to: 'ls', text: 't=30: lease on token 33 expires', dashed: true },
          { from: 'c2', to: 'ls', text: 'acquire lock' },
          { from: 'ls', to: 'c2', text: 'granted, token 34', dashed: true },
          { from: 'c2', to: 's', text: 'write(data, token 34)' },
          { from: 's', to: 'c2', text: 'OK; max token seen = 34', dashed: true },
          { from: 'c1', to: 's', text: 'write(data, token 33) after resuming' },
          { from: 's', to: 'c1', text: 'REJECTED: 33 < 34', dashed: true, note: 'Stale writer fenced off. No corruption.' }
        ] },
        { t: 'list', ordered: false, items: [
          "**Where does the token come from?** From a system that can issue strictly increasing numbers consistently. ZooKeeper's `zxid` or the sequence number in the znode name, and etcd's key revision are natural fencing tokens. A database lock table with an incrementing counter column works too. Google's Chubby calls these **sequencers** and has resources verify them. A random token, as in the basic Redis recipe, is unique but not ordered, so it cannot serve for fencing.",
          "**The resource must cooperate.** The storage layer, database or service has to compare and reject. For a SQL database that is `UPDATE ... SET fence = :token, ... WHERE fence <= :token` in the same statement (equal is allowed so the current holder can write more than once). Object stores, HDFS and many third-party APIs do not offer it, which limits where distributed locks can be made fully safe.",
          "**If the resource cannot check tokens**, you cannot make an expiring lock airtight. Then either accept the risk (efficiency use) or redesign so that the resource is guarded by an atomic compare-and-set of its own."
        ] },
        { t: 'callout', kind: 'warn', title: 'A lock without fencing is only a hint', text: "Without a fencing token (or an equivalent atomic check at the resource), a lease-based lock can be held by two clients at once under pauses, delays or clock jumps. That is acceptable for efficiency locks. It is not acceptable for protecting correctness." }
      ]
    },
    {
      id: 'redlock',
      title: 'The Redlock debate, stated fairly',
      blocks: [
        { t: 'p', text: "In 2016 two well-known engineers published opposing analyses of Redlock, an algorithm proposed by Salvatore Sanfilippo (antirez), the creator of Redis, for a distributed lock built from several independent Redis instances. It is worth knowing both positions, because the question 'is Redlock safe?' is a recurring interview topic, and the honest answer is: it depends on which guarantee you need." },
        { t: 'h', text: 'The algorithm' },
        { t: 'steps', items: [
          { title: 'Record the start time', text: 'The client reads its local clock in milliseconds.' },
          { title: 'Try all N instances', text: 'With N = 5 independent Redis masters (no replication among them), it sends SET key token NX PX ttl to each in turn, using a short per-instance timeout so a dead node does not stall it.' },
          { title: 'Check majority and validity', text: 'The lock is acquired if the client got at least 3 of 5 and the elapsed time is less than the TTL. Validity time = TTL - elapsed - a small clock drift allowance.' },
          { title: 'Use or give up', text: 'If acquired, the client works only within the validity time. Otherwise it releases on all instances (including ones it thinks it did not get) and retries after a random delay.' }
        ] },
        { t: 'h', text: "Kleppmann's critique ('How to do distributed locking', Feb 2016)" },
        { t: 'list', ordered: false, items: [
          "**No fencing token.** Redlock gives each holder a random value, not a monotonic number, so the resource cannot reject stale holders. The pause scenario above defeats it.",
          "**It relies on timing assumptions** that real systems violate: bounded network delay, bounded process pauses, and bounded clock error. A clock jump on a Redis node (for example NTP stepping the clock forward) can cause a key to expire early; a delayed response can make a client think it acquired the lock within the validity time when more has passed.",
          "**Wrong tool at both ends.** For efficiency, the five-instance machinery is overkill; a single Redis is enough. For correctness, it is not safe enough; use a consensus system with fencing (ZooKeeper) or a database with transactions.",
          "His summary: Redlock is neither fish nor fowl: unnecessarily heavy for efficiency, and not sufficiently safe for correctness."
        ] },
        { t: 'h', text: "Antirez's response ('Is Redlock safe?')" },
        { t: 'list', ordered: false, items: [
          "**Clock jumps can be controlled.** Redlock needs only that clocks advance at roughly the same rate over the lock TTL, not that they be synchronised. Operators can avoid step adjustments by slewing time and avoid manual changes.",
          "**Pauses between check and action affect every system with leases**, including ZooKeeper-based ones without a cooperating resource; the algorithm measures elapsed time after acquisition, which covers delays before and during acquisition, though not pauses afterwards, which is a limit of all lease locks.",
          "**The random token can serve a check-and-set role.** Clients can use the unique value to do compare-and-set on the resource, which does not need a monotonic number.",
          "**Assuming unbounded delays everywhere makes any practical algorithm unsafe.** Redlock is meant for the common situation where delays are bounded in practice."
        ] },
        { t: 'callout', kind: 'note', title: 'How to summarise the dispute in an interview', text: "Both agree that a lease lock cannot protect against an unbounded pause unless the resource also checks something. They disagree on how much to trust timing assumptions in practice and on whether a random token is an adequate substitute for a monotonic fencing token. Kleppmann's position: if correctness matters, use consensus plus fencing. Antirez's position: Redlock is adequate for the majority of uses and timing assumptions are acceptable. The consensus of most practitioners: use Redis locks for efficiency, and ZooKeeper, etcd or a database with fencing for correctness." }
      ]
    },
    {
      id: 'variants',
      title: 'Choosing an approach, and avoiding locks entirely',
      blocks: [
        { t: 'compare', title: 'Lock backends', items: [
          { name: 'Database row or advisory lock', pros: ['No new infrastructure; transactional with your data.', 'Easy fencing via a counter column and conditional updates.'], cons: ['Bottleneck and single point of failure unless replicated; failover semantics matter.', 'Holding long transactions hurts the database.'], useWhen: 'Moderate scale, you already depend on the database, and lock scope matches the data.' },
          { name: 'Redis (single instance or Sentinel)', pros: ['Very fast, simple, ubiquitous.', 'Great for efficiency locks and rate-limiting style guards.'], cons: ['Asynchronous replication can lose a lock on failover.', 'No monotonic fencing token.'], useWhen: 'Duplicate work is tolerable. Always use a random token and TTL.' },
          { name: 'Redlock (5 Redis)', pros: ['Survives failure of a minority of instances without relying on replication.'], cons: ['Timing assumptions, no fencing token, more operational weight; contested safety.'], useWhen: 'Rarely; debated even among experts. Prefer a consensus store when you need strength.' },
          { name: 'ZooKeeper / etcd / Consul', pros: ['Linearizable replicated state; sessions or leases; sequence numbers or revisions usable as fencing tokens.', 'Watches make waiting efficient.'], cons: ['Extra cluster to run; write latency of consensus; not designed for very high lock-acquisition rates.', 'Session expiry is still timing-based, so fencing is still needed.'], useWhen: 'Correctness matters: leader election, metadata ownership, singleton workers.' }
        ] },
        { t: 'h', text: 'Best lock: the one you do not need' },
        { t: 'p', text: "Locks are costly: they serialise work, risk deadlock and stalls, and are hard to make correct. Before reaching for one, see whether the problem has a cheaper solution." },
        { t: 'table', head: ['Alternative', 'How it replaces the lock', 'Example'], rows: [
          ['Compare-and-set (optimistic concurrency)', 'Read a version, write only if the version is unchanged; retry on conflict. The database or store does the atomic check.', '`UPDATE wallet SET balance = balance - 50, version = version + 1 WHERE id = 42 AND version = 7`. DynamoDB conditional writes. HTTP ETag/If-Match.'],
          ['Idempotency and dedup', 'Make duplicate execution harmless with a unique key, so two workers doing the same job do no harm. See [[idempotency-exactly-once]].', 'INSERT with a unique constraint on the job id; second insert fails silently.'],
          ['Single-writer partitioning', 'Route all operations for an entity to one owner, so no concurrent access exists. Ownership is assigned by consistent hashing or partition assignment ([[consistent-hashing]], [[sharding-partitioning]]).', 'Kafka partition consumed by exactly one consumer in a group; actors in Orleans/Akka; Redis Cluster slot owner.'],
          ['Queue serialisation', 'Put all updates through one queue consumed sequentially.', 'A per-account command queue for wallet operations ([[message-queues]]).'],
          ['Atomic database features', 'Unique constraints, `SELECT ... FOR UPDATE SKIP LOCKED` for work queues, serializable isolation.', 'Seat booking via unique (show_id, seat_no) constraint instead of a lock service.'],
          ['Commutative or mergeable data', 'Design updates that merge regardless of order. See [[crdts]].', 'Counters, sets, collaborative documents.'],
          ['Leader election instead of per-operation locks', 'Elect one leader to run a singleton job; leader holds a lease. See [[leader-election]].', 'Cron-like scheduler leader, controller managers.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'The senior answer', text: "When asked to 'use a distributed lock' for something like inventory or seat booking, the stronger answer often is: 'I would avoid a lock service. A unique constraint or a conditional update on the database row enforces the invariant atomically and survives every client pause, because the check happens where the data lives.' Locks are for when you must coordinate things that do not share a transactional store." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Lease length is a dial between availability and risk.** A short lease means a crashed holder's lock frees quickly but a slow holder loses it more often. A long lease blocks everyone after a crash. Typical values are 10 to 60 seconds with renewal at a third of the lease.",
          "**Renewal threads can lie.** A background thread that renews the lease while the main thread is stuck keeps the lock held but the work stopped. Tie renewal to progress or have the work check for lock loss. Libraries such as Redisson implement a 'watchdog' that auto-renews; know what it can mask.",
          "**Lock loss must be observable.** Give the holder a way to learn that it lost the lock (session expired callback, failed renewal) and abort its work immediately. It is not enough; fencing is still required for pauses.",
          "**Availability of the lock service becomes your availability.** If etcd or ZooKeeper loses quorum, nobody can acquire locks. Decide whether your system fails closed (stop work) or fails open (proceed without a lock).",
          "**Throughput.** Consensus-based lock services handle thousands of lock operations per second, not hundreds of thousands. Do not put a hot code path behind one. Use fine-grained keys and avoid global locks.",
          "**Deadlock and ordering.** Acquiring several locks requires a global order. Leases soften permanent deadlock because locks expire, but you can still stall for the lease duration.",
          "**Reentrancy and ownership.** Decide whether the same client may re-acquire. Track the owner in the token."
        ] },
        { t: 'callout', kind: 'tip', title: 'Rule of thumb', text: "Efficiency lock: single Redis, random token, TTL, accept duplicates. Correctness lock: replicated consensus store, fencing token verified by the resource, abort on lock loss. If the resource cannot verify tokens, push the invariant into the data store as a constraint or a conditional write." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google Chubby:** a replicated (Paxos) coarse-grained lock service, the inspiration for ZooKeeper. It introduced **sequencers** for fencing and advisory locks used for leader election in GFS and Bigtable.",
          "**ZooKeeper:** used by Kafka (historically for controller election and metadata), HBase, Hadoop HA and many others; Apache Curator provides robust lock recipes.",
          "**etcd:** backs Kubernetes; leader election of controller-manager and scheduler uses Lease objects with compare-and-swap. The `concurrency` package of the etcd client provides mutexes.",
          "**HashiCorp Consul and Vault:** sessions and key-value locks for leader election and distributed coordination.",
          "**Redis-based:** Redisson (Java), redis-py locks and many application-level libraries implement SET NX PX; widely used for efficiency locks like cache-fill coordination ([[cache-pitfalls]]) and deduplicating cron runs.",
          "**Cloud services:** DynamoDB lock client (a library using conditional writes and leases), Azure blob leases, Google Cloud Storage generation preconditions, which are conditional-write forms of fencing.",
          "**Databases:** PostgreSQL advisory locks and `SKIP LOCKED` job queues; MySQL `GET_LOCK`."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Distributed locks surface in designs of a ticket or seat booking, flash sale and inventory, ride matching, a job scheduler, a cron service, a rate limiter, a distributed cache stampede guard and anywhere you say 'only one worker at a time'. The strong move is to ask what the lock protects (efficiency or correctness) and propose the lightest sufficient mechanism." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A distributed lock is a lease granted by a shared service: acquire with an atomic operation, hold with a TTL, renew, release with a compare of my token. Because a holder can pause past its lease, two clients can both think they hold it, so for correctness I use fencing tokens: a monotonically increasing number from ZooKeeper or etcd that the resource checks and uses to reject stale writers. For plain efficiency a single Redis with SET NX PX and a random token is fine. Better still, avoid the lock: use a unique constraint, compare-and-set, idempotency or single-writer partitioning." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'Is Redlock safe?'** State both positions: Kleppmann (no fencing token, timing assumptions) and Antirez (assumptions acceptable, token as check-and-set). Conclude: for correctness use consensus plus fencing.",
          "**'What if the lock holder crashes?'** The lease expires; waiters acquire. With ZooKeeper, session expiry removes the ephemeral node.",
          "**'What if it is merely slow?'** It might still be working when the lease expires, hence fencing tokens and the resource-side check.",
          "**'How do you implement the fencing check?'** Resource stores the highest token and rejects lower ones, e.g. `UPDATE ... SET last_token = :t, ... WHERE last_token <= :t`.",
          "**'Lock on what granularity?'** The finest that preserves the invariant (per user, per seat), to limit contention.",
          "**'How would you avoid the lock?'** Conditional update, unique constraint, partition ownership, queue.",
          "**'What if the lock service is down?'** Fail closed for correctness work; document the behaviour and alert."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Separating efficiency from correctness, giving the pause timeline, naming fencing tokens and who verifies them, picking ZooKeeper or etcd revision as the token source, and proposing a lock-free design as the primary solution. Candidates who say 'use Redis SETNX' and stop will be probed on failover and expiry." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**SETNX then EXPIRE as two commands.** A crash between them leaves a lock with no TTL. Use the single atomic `SET key value NX PX ttl`.",
          "**Unconditional DEL on release.** You may delete another client's lock. Compare the token atomically (Lua script).",
          "**Using a fixed value like 'locked'.** Without a unique per-holder token, ownership cannot be verified.",
          "**Trusting a lease check right before the write.** The pause can occur after the check. Rely on fencing at the resource.",
          "**Wall-clock based expiry across machines.** Compare durations measured on one clock (monotonic) rather than timestamps from different machines ([[time-and-clocks]]).",
          "**Lock around an unsafe remote call without idempotency.** If the lock is lost mid-call and the call is retried by the new holder, make the call idempotent ([[idempotency-exactly-once]]).",
          "**Single Redis with asynchronous replicas for correctness.** Failover can drop the lock key; two holders result.",
          "**Holding locks over slow I/O.** The longer the critical section, the higher the chance of lease expiry mid-section. Keep it short.",
          "**No timeout on acquisition.** Callers should wait a bounded time and then fail or fall back, rather than queueing forever.",
          "**Hot global lock.** One lock for the whole system caps throughput; shard the lock key by the entity it protects."
        ] }
      ]
    }
  ],
  takeaways: [
    "A distributed lock is a lease from a shared service; any lease can expire while its holder is paused, so two clients can believe they hold the lock.",
    "Distinguish efficiency locks (duplicates tolerable, simple Redis is fine) from correctness locks (need fencing).",
    "Fencing tokens are monotonically increasing numbers issued with the lock; the protected resource rejects any request carrying a lower token than it has seen.",
    "SET key token NX PX ttl plus compare-and-delete release is the correct single-Redis recipe; it does not provide fencing and can lose locks on asynchronous failover.",
    "ZooKeeper (ephemeral sequential znodes, zxid) and etcd (leases, revisions) give replicated locks whose sequence numbers can serve as fencing tokens.",
    "The Redlock debate: Kleppmann argues it lacks fencing and depends on timing assumptions; Antirez argues the assumptions are reasonable and the random token can support check-and-set. For correctness, use consensus plus fencing.",
    "Often the best lock is none: conditional updates, unique constraints, idempotency, queues or single-writer partitioning enforce the invariant at the data."
  ],
  interviewQuestions: [
    { q: 'Implement a distributed lock with Redis and explain what can still go wrong.', level: 'SDE-2', hint: 'Atomic acquire, unique token, atomic release, then failure modes.', answer: [
      'Acquire with SET lock:key <random token> NX PX 30000; release with a Lua script that deletes only if the stored value equals my token.',
      'Renew before expiry; keep the critical section short; bound the acquisition wait.',
      'Failure modes: a long pause lets the lease expire while the holder still acts; async replication failover can lose the key, granting a second holder; no monotonic token for fencing.',
      'Fine for efficiency; for correctness use a consensus store with fencing tokens or avoid the lock.'
    ] },
    { q: 'What is a fencing token and how does it prevent corruption after a long GC pause?', level: 'SDE-2', hint: 'Who checks the token?', answer: [
      'A fencing token is a monotonically increasing number issued each time the lock is granted (ZooKeeper zxid or sequence, etcd revision, DB counter).',
      'The client sends it with every write; the resource tracks the highest token seen and rejects lower ones.',
      'Timeline: client 1 gets token 33, pauses, lease expires; client 2 gets 34 and writes; client 1 resumes and writes with 33, which is rejected.',
      'The protection lives at the resource, so it works even if the old holder never learns it lost the lock; the resource must support the check.'
    ] },
    { q: 'Summarise the Redlock controversy and say what you would use for a payments-critical singleton.', level: 'SDE-3', hint: 'Both sides, then a decision.', answer: [
      'Kleppmann: Redlock has no fencing token, relies on bounded delays, pauses and clock behaviour; unsafe for correctness and overkill for efficiency.',
      'Antirez: clock steps can be avoided, pauses hurt every lease lock, the random token can support check-and-set, and practical delays are bounded.',
      'For a payments singleton I would use a consensus-backed lease (etcd or ZooKeeper) with fencing tokens checked in the database write, or better, a database-level conditional update or unique constraint.',
      'Idempotent operations and reconciliation as a backstop.'
    ] },
    { q: 'Two users try to book the last seat at the same time. Would you use a distributed lock?', level: 'SDE-2', hint: 'Where does the invariant live?', answer: [
      'Prefer enforcing the invariant in the database: unique constraint on (show, seat) or a conditional update that sets status HELD only if AVAILABLE.',
      'This is atomic and immune to client pauses and lock-service outages.',
      'For temporary holds while the user pays, store a hold with expiry (a semantic lock) and a background job that releases expired holds.',
      'A lock service adds a dependency and failure modes without improving correctness here.'
    ] }
  ],
  quiz: [
    { q: 'Client A acquires a 30 s lease, then pauses for 40 s on a GC. Client B acquires the lock at t=31 and writes. A resumes and writes. Which design prevents A\'s stale write from being applied?', options: ['A checks the lease validity just before writing', 'The lease is extended to 60 s', 'The storage rejects writes whose fencing token is lower than the highest seen', 'A uses a random unique value as its lock token'], answer: 2, explain: 'The pause can occur after any client-side check, and any finite lease can be exceeded. Only the resource can reject a stale writer, using a monotonically increasing token. A random token is unique but unordered, so the resource cannot tell which holder is newer.' },
    { q: 'Why must releasing a Redis lock use a compare-and-delete script rather than a plain DEL?', options: ['DEL is slower than Lua', 'A plain DEL could remove a lock that expired and has since been granted to another client', 'Lua scripts replicate faster', 'Redis refuses DEL on keys with TTL'], answer: 1, explain: 'If A is slow and its key expires, B acquires it. A then deleting the key unconditionally would free B\'s lock and admit a third client. Comparing the stored token to A\'s own token ensures it deletes only its own lock.' },
    { q: 'A single Redis primary with an asynchronous replica grants a lock, then crashes before replicating. The replica is promoted. What happens?', options: ['Another client can acquire the same lock, so two clients hold it', 'The lock stays safe because Redis is durable', 'All clients are blocked until TTL', 'Redis automatically reconstructs the lock from the client'], answer: 0, explain: 'Asynchronous replication means the acknowledged SET may not exist on the replica. The new primary treats the lock as free. This failure is why single-Redis locks are only for efficiency, and one motivation for Redlock and for consensus-based stores.' },
    { q: 'In the ZooKeeper lock recipe, why does each waiter watch only its immediate predecessor znode?', options: ['ZooKeeper cannot watch the lowest node', 'To avoid a herd effect where every waiter wakes when the lock is released', 'To guarantee fencing tokens', 'Because ephemeral nodes expire in sequence'], answer: 1, explain: 'If all waiters watched the lowest node, a release would wake all of them, and all but one would have to go back to sleep. Watching the predecessor wakes exactly the next waiter in line.' },
    { q: 'A team wants a distributed lock so that two users cannot book the same seat. What is the best first suggestion?', options: ['Redlock across five Redis instances', 'A cron job that releases locks every minute', 'A longer lease so pauses never exceed it', 'A unique constraint or conditional update on the seat row in the database'], answer: 3, explain: 'The invariant (one booking per seat) can be enforced atomically where the data lives, which holds regardless of client pauses and requires no lock service. Redlock and longer leases still leave the pause problem.' },
    { q: 'Which statement best captures the Kleppmann and Antirez disagreement?', options: ['They disagree on whether Redis is fast enough', 'Kleppmann says a lock without fencing and with timing assumptions is unsafe for correctness; Antirez argues those assumptions are acceptable in practice and a random token can support check-and-set', 'Both agree Redlock is perfectly safe', 'They disagree on whether ZooKeeper exists'], answer: 1, explain: 'The debate is about how much to trust timing assumptions and whether a unique token is an adequate substitute for a monotonically increasing one. Both accept that an unbounded pause can break a lease lock unless the resource checks something.' }
  ],
  flashcards: [
    { front: 'Efficiency vs correctness lock', back: 'Efficiency: avoids duplicate work; occasional double-hold is tolerable (simple Redis lock is OK). Correctness: double-hold corrupts data; needs fencing or a data-level constraint.' },
    { front: 'Correct single-Redis lock recipe', back: 'SET key <random token> NX PX ttl to acquire; release with a Lua compare-and-delete of the token. Renew before expiry.' },
    { front: 'Fencing token', back: 'A monotonically increasing number issued with each lock grant. The resource rejects requests with a token lower than the highest it has seen, fencing off paused or expired holders.' },
    { front: 'Why lease checks on the client are insufficient', back: 'A pause (GC, VM stall, swap) can happen between the final check and the action, so the client cannot know the lease expired. Safety must be enforced at the resource.' },
    { front: 'ZooKeeper lock recipe', back: 'Create ephemeral sequential znode; lowest sequence holds the lock; others watch their predecessor. Crash deletes the node when the session expires. zxid or sequence number can be the fencing token.' },
    { front: 'etcd lock', back: 'Key attached to a TTL lease, created with a transaction if absent; key revision orders waiters and acts as a fencing token. Client keep-alive renews the lease.' },
    { front: 'Redlock', back: 'Lock acquired on a majority of 5 independent Redis masters within the TTL minus elapsed time. Criticised by Kleppmann for no fencing token and timing assumptions; defended by Antirez.' },
    { front: 'Lock-free alternatives', back: 'Compare-and-set with version, unique constraints, idempotent operations, single-writer partition ownership, queue serialisation, commutative data (CRDTs).' },
    { front: 'Why not SETNX then EXPIRE?', back: 'Two commands are not atomic; a crash between them leaves a lock that never expires. Use one SET with NX and PX.' }
  ],
  resources: [
    { title: 'How to do distributed locking', url: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html', type: 'article', author: 'Martin Kleppmann', why: 'The definitive explanation of the pause problem and fencing tokens, and the critique of Redlock.', free: true },
    { title: 'Is Redlock safe?', url: 'http://antirez.com/news/101', type: 'article', author: 'Salvatore Sanfilippo (antirez)', why: 'The Redlock author response; read it right after Kleppmann to judge the arguments yourself.', free: true },
    { title: 'Distributed Locks with Redis', url: 'https://redis.io/docs/latest/develop/use/patterns/distributed-locks/', type: 'docs', author: 'Redis', why: 'The official algorithm description including the single-instance recipe and Redlock.', free: true },
    { title: 'ZooKeeper recipes and solutions (locks, leader election)', url: 'https://zookeeper.apache.org/doc/r3.9.2/recipes.html', type: 'docs', author: 'Apache ZooKeeper', why: 'The canonical lock recipe with ephemeral sequential nodes and the herd-effect-avoiding watch.', free: true },
    { title: 'etcd concurrency API reference', url: 'https://etcd.io/docs/latest/dev-guide/api_concurrency_reference_v3/', type: 'docs', author: 'etcd', why: 'How the lock service is exposed on top of leases and revisions.', free: true }
  ]
});
