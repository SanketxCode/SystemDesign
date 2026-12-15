SDH.addTopic({
  id: 'lld-kv-store',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: In-Memory Key-Value Store with TTL',
  subtitle: 'get, put, delete with per-key expiry, LRU capacity, a background sweeper on a DelayQueue, optional transactions, and a path to persistence with a write-ahead log.',
  level: 2,
  minutes: 50,
  importance: 3,
  tags: ['lld', 'key-value-store', 'ttl', 'delay-queue', 'transactions', 'wal', 'thread-safety', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'concurrency-basics'],
  related: ['lld-lru-cache', 'lld-rate-limiter', 'patterns-behavioral', 'solid', 'distributed-cache', 'cache-eviction', 'consistent-hashing', 'sql-vs-nosql'],
  summary: 'Design a Redis-like in-memory key-value store: get, put and delete, optional per-key TTL with lazy expiry plus a background sweeper built on a DelayQueue, a capacity limit with LRU eviction, and transactions with begin, commit and rollback. The depth is in version-checked expiry, one correct lock, and how a write-ahead log and snapshots make it durable.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design an in-memory key-value store with TTL**. Callers store values under string keys, read them back, delete them, and optionally say 'forget this after 30 seconds'. Think of the core of Redis, Memcached, or the session store behind a login system." },
        { t: 'p', text: "It looks like a `HashMap` with a timestamp, and the first version really is. The interview lives in the follow-ups: how do expired keys leave memory when nobody reads them, what happens when the store is full, what if two threads race on one key, can I update three keys atomically, and what if the process restarts? Each of those questions has a standard answer, and listing them in order is how you demonstrate seniority." },
        { t: 'callout', kind: 'interview', title: 'Relation to the LRU cache problem', text: "[[lld-lru-cache]] is about the eviction structure. This problem is broader: expiry, a public store API, transactions and durability. Reuse the idea (recency order, one lock) and do not rebuild the doubly linked list from scratch unless asked. Here we lean on `LinkedHashMap` in access order for brevity and say so." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Value types: only strings, or arbitrary? (Generic `<K, V>`.)",
          "TTL per key or global? (Per key, optional; a put without TTL never expires.)",
          "When must expired keys disappear? (Never visible to readers; memory reclaimed 'soon' by a background sweeper.)",
          "Capacity limit? Eviction policy? (Optional max entries, LRU.)",
          "Concurrency: many threads, single process? (Yes.)",
          "Transactions: multi-key atomic updates? (As an extension: begin, commit, rollback with read-your-writes.)",
          "Persistence across restarts? (Not required; discuss WAL and snapshots.)",
          "Consistency of reads? (Linearizable within the process: a read after a completed write sees it.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "`put(key, value)`, `put(key, value, ttlMillis)` and `putIfAbsent`.",
          "`get(key)` returns empty for missing or expired keys.",
          "`delete(key)` returns whether a live key was removed.",
          "Expired keys are removed lazily on access and proactively by a background sweeper.",
          "When over capacity, evict the least recently used key.",
          "`begin()` returns a transaction with buffered puts and deletes; `commit()` applies them atomically; `rollback()` discards them."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "O(1) average get, delete and put without TTL; a put with TTL also costs O(log n) amortised to schedule the expiry.",
          "Thread-safe; an overwrite must never be undone by the old value's expiry timer.",
          "Injected clock for deterministic tests; clean shutdown of the sweeper thread.",
          "Bounded memory: capacity eviction plus timely expiry, and the expiry queue must not grow without limit either."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Networking and protocol, replication, clustering, rich data types, pub/sub, and full ACID isolation levels. Replication and sharding appear in the follow-ups."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['store', '`KeyValueStore<K, V>` interface + `InMemoryKvStore`', 'Callers depend on the interface so a persistent or sharded store can replace it.'],
          ['entry, expiry', '`Entry<V>` record: value, expiresAt, version', 'Immutable. The version makes each write distinguishable from the previous one.'],
          ['expire after TTL', '`ExpiryTask<K>` implements `Delayed`', 'An item in a `DelayQueue`: becomes available exactly when its time arrives.'],
          ['sweeper', 'daemon thread inside the store', 'Takes expired tasks and removes the matching entry; one thread is enough.'],
          ['capacity, evict', '`LinkedHashMap` in access order', 'Recency order for free; `removeEldestEntry` evicts when over capacity.'],
          ['transaction', '`Transaction<K, V>` interface + `Tx` class', 'Buffered writes with read-your-writes, applied under the store lock.'],
          ['clock', '`LongSupplier`', 'Injected for tests.'],
          ['begin, commit, rollback', 'methods on `Transaction`', 'Commit is the only moment shared state changes.']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Why a version number', text: "Key `k` is put with a 10 s TTL at t=0, then overwritten with no TTL at t=5. At t=10 the old expiry task fires. If it simply says `remove(k)`, it deletes the *new*, immortal value. Tagging each entry with a version and having the task remove only the entry it was created for fixes this. It is the single most commonly missed bug in this problem." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Store, its data, and the two ways an entry can disappear (lazy and swept).', nodes: [
          { id: 'cl', label: 'Client threads', kind: 'client' },
          { id: 'kv', label: 'KeyValueStore', kind: 'service', sub: 'interface' },
          { id: 'im', label: 'InMemoryKvStore', kind: 'service', sub: 'one lock' },
          { id: 'map', label: 'LinkedHashMap', kind: 'cache', sub: 'access order, capacity' },
          { id: 'dq', label: 'DelayQueue<ExpiryTask>', kind: 'queue' },
          { id: 'sw', label: 'Sweeper thread', kind: 'worker' },
          { id: 'tx', label: 'Transaction', kind: 'service', sub: 'buffered writes' },
          { id: 'clk', label: 'Clock', kind: 'external' }
        ], edges: [
          { from: 'cl', to: 'kv', label: 'get / put / delete' },
          { from: 'im', to: 'kv', label: 'implements', dashed: true },
          { from: 'im', to: 'map', label: 'entries' },
          { from: 'im', to: 'dq', label: 'schedule expiry' },
          { from: 'dq', to: 'sw', label: 'take() when due' },
          { from: 'sw', to: 'im', label: 'remove if version matches', dashed: true },
          { from: 'cl', to: 'tx', label: 'begin()' },
          { from: 'tx', to: 'im', label: 'commit: applyAll' },
          { from: 'im', to: 'clk', label: 'now()', dashed: true }
        ] },
        { t: 'p', text: "Two cleanup paths exist on purpose. **Lazy** deletion guarantees correctness: a reader never sees an expired value. The **sweeper** guarantees memory eventually returns even for keys nobody reads again. Correctness comes from the first, resource hygiene from the second; the sweeper can lag or even die without making answers wrong." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy / interface ([[patterns-behavioral]])', '`KeyValueStore` interface; clock as `LongSupplier`', 'Swap in-memory for persistent or sharded stores; deterministic time in tests.', 'Concrete class used everywhere; `System.currentTimeMillis()` inline.'],
          ['Unit of work (buffered writes)', '`Tx` pending map of puts and delete tombstones', 'Writes are recorded, then applied together or dropped.', 'Writing straight to the store and trying to undo: undo logic for every operation.'],
          ['Producer / consumer', '`DelayQueue` feeding one sweeper', 'Expiry becomes a time-ordered queue; the thread sleeps until the head is due.', 'Scanning the whole map every second: O(n) per sweep, wakes for nothing.'],
          ['Immutable value object', '`Entry` record', 'Safe publication, identity by version for conditional removal.', 'Mutable entry with a setTtl method: races with expiry.'],
          ['Decorator (extension)', 'A `WalStore` wrapping any `KeyValueStore`', 'Adds durability without changing the core.', 'Writing log code inside the core map operations.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'h', text: 'Expiry strategies compared' },
        { t: 'compare', title: 'How do expired keys leave memory?', items: [
          { name: 'Lazy only (check on access)', pros: ['No threads, zero overhead for unread keys', 'Always correct for readers'], cons: ['Unread expired keys occupy memory forever until evicted'], useWhen: 'Small stores, or as the correctness base underneath anything else.' },
          { name: 'Periodic full scan', pros: ['Simple to write'], cons: ['O(n) per scan under the lock; latency spikes; wasted work when nothing expires'], useWhen: 'Rarely; tiny stores.' },
          { name: 'DelayQueue + sweeper (ours)', pros: ['Wakes exactly when the earliest entry is due', 'O(log n) per scheduled expiry; no scanning'], cons: ['Extra memory per TTL entry; stale tasks remain after overwrite until they fire or the queue is rebuilt', 'One more thread to manage and stop'], useWhen: 'Default for per-key TTL with precise reclamation.' },
          { name: 'Sampling (Redis-style)', pros: ['Bounded work per cycle, no per-key task', 'Self-adjusts: repeats if many sampled keys were expired'], cons: ['Probabilistic; some dead keys linger'], useWhen: 'Millions of keys where a per-key queue would cost too much memory.' }
        ] }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Single file `Main.java`, compiled and run. The store uses one `ReentrantLock` over a `LinkedHashMap` because `get` changes recency order, so it is a write; section on concurrency discusses alternatives." },
        { t: 'code', lang: 'java', caption: '1. API, entry and expiry task.', code: `import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.DelayQueue;
import java.util.concurrent.Delayed;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;

interface Transaction<K, V> {
    void put(K key, V value);
    void delete(K key);
    Optional<V> get(K key);       // sees this transaction's own pending writes
    void commit();
    void rollback();
}

interface KeyValueStore<K, V> extends AutoCloseable {
    void put(K key, V value);
    void put(K key, V value, long ttlMillis);       // ttlMillis <= 0 means never expires
    boolean putIfAbsent(K key, V value, long ttlMillis);
    Optional<V> get(K key);
    boolean delete(K key);
    int size();                    // raw count, may include expired entries not yet swept
    Transaction<K, V> begin();
    @Override void close();
}

/** Immutable. 'version' distinguishes two writes to the same key. */
record Entry<V>(V value, long expiresAtMillis, long version) {
    boolean expired(long now) { return expiresAtMillis != Long.MAX_VALUE && now >= expiresAtMillis; }
}

/** Element of the DelayQueue: becomes available when its entry is due. Carries the version it was created for. */
class ExpiryTask<K> implements Delayed {
    final K key;
    final long version;
    final long expiresAtMillis;
    private final LongSupplier clock;

    ExpiryTask(K key, long version, long expiresAtMillis, LongSupplier clock) {
        this.key = key; this.version = version; this.expiresAtMillis = expiresAtMillis; this.clock = clock;
    }

    @Override public long getDelay(TimeUnit unit) {
        return unit.convert(expiresAtMillis - clock.getAsLong(), TimeUnit.MILLISECONDS);
    }

    @Override public int compareTo(Delayed other) {
        return Long.compare(expiresAtMillis, ((ExpiryTask<?>) other).expiresAtMillis);
    }
}` },
        { t: 'code', lang: 'java', caption: '2. The store: lock, LRU capacity, lazy expiry, sweeper.', code: `class InMemoryKvStore<K, V> implements KeyValueStore<K, V> {
    private final LongSupplier clock;
    private final ReentrantLock lock = new ReentrantLock();
    private final Map<K, Entry<V>> map;
    private final DelayQueue<ExpiryTask<K>> expiries = new DelayQueue<>();
    private final AtomicLong versions = new AtomicLong();
    private final Thread sweeper;

    InMemoryKvStore(int capacity, LongSupplier clock) {
        this.clock = clock;
        this.map = new LinkedHashMap<>(16, 0.75f, true) {            // access order = LRU
            @Override protected boolean removeEldestEntry(Map.Entry<K, Entry<V>> eldest) { return size() > capacity; }
        };
        this.sweeper = new Thread(this::sweepLoop, "kv-sweeper");
        this.sweeper.setDaemon(true);
        this.sweeper.start();
    }

    @Override public void put(K key, V value) { put(key, value, 0); }

    @Override public void put(K key, V value, long ttlMillis) {
        lock.lock();
        try { write(key, value, ttlMillis); } finally { lock.unlock(); }
    }

    /** Check and write under one lock: callers cannot do this safely with get() then put(). */
    @Override public boolean putIfAbsent(K key, V value, long ttlMillis) {
        lock.lock();
        try {
            Entry<V> e = map.get(key);
            if (e != null && !e.expired(clock.getAsLong())) return false;
            write(key, value, ttlMillis);
            return true;
        } finally { lock.unlock(); }
    }

    private void write(K key, V value, long ttlMillis) {   // caller holds the lock
        long now = clock.getAsLong();
        long expiresAt = Long.MAX_VALUE;
        if (ttlMillis > 0 && ttlMillis < Long.MAX_VALUE - now) expiresAt = now + ttlMillis;   // no overflow
        Entry<V> entry = new Entry<>(value, expiresAt, versions.incrementAndGet());
        map.put(key, entry);
        if (expiresAt != Long.MAX_VALUE) {
            expiries.add(new ExpiryTask<>(key, entry.version(), expiresAt, clock));
            if (expiries.size() > 2L * map.size() + 16) rebuildExpiries();
        }
    }

    /** Overwrites, deletes and evictions leave dead tasks behind. Rebuilding keeps the queue O(entries). */
    private void rebuildExpiries() {
        expiries.clear();
        for (Map.Entry<K, Entry<V>> e : map.entrySet()) {   // iterating does not change access order
            Entry<V> v = e.getValue();
            if (v.expiresAtMillis() != Long.MAX_VALUE) {
                expiries.add(new ExpiryTask<>(e.getKey(), v.version(), v.expiresAtMillis(), clock));
            }
        }
    }

    int pendingExpiryTasks() { return expiries.size(); }

    @Override public Optional<V> get(K key) {
        lock.lock();
        try {
            Entry<V> e = map.get(key);                               // also refreshes recency
            if (e == null) return Optional.empty();
            if (e.expired(clock.getAsLong())) { map.remove(key); return Optional.empty(); }   // lazy expiry
            return Optional.of(e.value());
        } finally { lock.unlock(); }
    }

    @Override public boolean delete(K key) {
        lock.lock();
        try {
            Entry<V> e = map.remove(key);
            return e != null && !e.expired(clock.getAsLong());
        } finally { lock.unlock(); }
    }

    @Override public int size() {
        lock.lock();
        try { return map.size(); } finally { lock.unlock(); }
    }

    /** Sleeps inside take() until the earliest expiry is due, then removes only the entry that task was made for. */
    private void sweepLoop() {
        try {
            while (true) {
                ExpiryTask<K> task = expiries.take();
                lock.lock();
                try {
                    Entry<V> current = map.get(task.key);
                    if (current != null && current.version() == task.version) map.remove(task.key);
                } finally { lock.unlock(); }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Applies a transaction's buffered writes as one atomic step. Committed values carry no TTL. */
    void applyAll(Map<K, Optional<V>> writes) {
        lock.lock();
        try {
            writes.forEach((k, v) -> { if (v.isEmpty()) map.remove(k); });   // free room before adding
            writes.forEach((k, v) -> v.ifPresent(value -> write(k, value, 0)));
        } finally { lock.unlock(); }
    }

    @Override public Transaction<K, V> begin() { return new Tx(); }

    @Override public void close() { sweeper.interrupt(); }

    /** One transaction belongs to one thread. Isolation is read-committed with last-writer-wins on commit. */
    private final class Tx implements Transaction<K, V> {
        private final Map<K, Optional<V>> pending = new LinkedHashMap<>();   // empty Optional = tombstone
        private boolean finished;

        @Override public void put(K key, V value) { check(); pending.put(key, Optional.of(value)); }
        @Override public void delete(K key) { check(); pending.put(key, Optional.empty()); }

        @Override public Optional<V> get(K key) {
            check();
            Optional<V> own = pending.get(key);
            return own != null ? own : InMemoryKvStore.this.get(key);
        }

        @Override public void commit() { check(); applyAll(pending); finished = true; }
        @Override public void rollback() { check(); pending.clear(); finished = true; }

        private void check() { if (finished) throw new IllegalStateException("transaction already finished"); }
    }
}` },
        { t: 'code', lang: 'java', caption: '3. Driver: lazy expiry, LRU capacity, transactions, sweeper.', code: `public class Main {
    public static void main(String[] args) throws Exception {
        long[] t = {0};
        try (InMemoryKvStore<String, Integer> kv = new InMemoryKvStore<>(2, () -> t[0])) {
            kv.put("a", 1);
            kv.put("b", 2, 1000);
            System.out.println("get a: " + kv.get("a"));
            t[0] = 1500;
            System.out.println("size before read: " + kv.size());      // b is dead but not yet removed
            System.out.println("get b: " + kv.get("b") + ", size after read: " + kv.size());

            kv.put("c", 3);
            kv.get("a");                                                // a is most recent
            kv.put("d", 4);                                             // capacity 2: evicts c
            System.out.println("c=" + kv.get("c") + " a=" + kv.get("a") + " d=" + kv.get("d"));
        }

        try (InMemoryKvStore<String, Integer> kv = new InMemoryKvStore<>(10, () -> t[0])) {
            kv.put("a", 1);
            Transaction<String, Integer> tx = kv.begin();
            tx.put("x", 9);
            tx.delete("a");
            System.out.println("in tx: x=" + tx.get("x") + " a=" + tx.get("a") + " | outside: x=" + kv.get("x") + " a=" + kv.get("a"));
            tx.rollback();
            System.out.println("after rollback: x=" + kv.get("x") + " a=" + kv.get("a"));
            Transaction<String, Integer> tx2 = kv.begin();
            tx2.put("x", 9);
            tx2.delete("a");
            tx2.commit();
            System.out.println("after commit: x=" + kv.get("x") + " a=" + kv.get("a"));
        }

        try (InMemoryKvStore<String, String> real = new InMemoryKvStore<>(10, System::currentTimeMillis)) {
            real.put("session", "abc", 100);
            real.put("session", "refreshed", 60_000);                   // overwrite: old 100 ms task must not delete this
            real.put("temp", "x", 100);
            System.out.println("size now: " + real.size());
            Thread.sleep(400);
            System.out.println("size after sweep: " + real.size() + ", session=" + real.get("session"));
        }
    }
}
/* Expected output:
get a: Optional[1]
size before read: 2
get b: Optional.empty, size after read: 1
c=Optional.empty a=Optional[1] d=Optional[4]
in tx: x=Optional[9] a=Optional.empty | outside: x=Optional.empty a=Optional[1]
after rollback: x=Optional.empty a=Optional[1]
after commit: x=Optional[9] a=Optional.empty
size now: 2
size after sweep: 1, session=Optional[refreshed]
*/` },
        { t: 'h', text: 'Decisions worth saying out loud' },
        { t: 'list', ordered: false, items: [
          "**Expiry is checked with the injected clock on read**, not by trusting that the sweeper already ran. The sweeper is an optimisation.",
          "**The sweeper removes only if the version matches**, so an overwrite is never undone by an older timer. Stale tasks stay in the queue until their time or the next rebuild; the alternative (removing the old task on each overwrite) needs O(n) removal from a heap.",
          "**The expiry queue is rebuilt when it outgrows the map.** Otherwise a key refreshed thousands of times with a long TTL would keep one dead task per write, and capacity would not bound memory. The rebuild is O(n log n) but happens only after at least n writes, so it is O(log n) amortised.",
          "**Eviction ignores expiry.** At capacity a live key can be evicted while a dead, unswept one stays for a moment.",
          "**Transactions buffer.** Nothing touches shared state before `commit`, so rollback is just clearing a map, and a crash before commit loses nothing.",
          "**`LinkedHashMap` for recency** is a deliberate shortcut; [[lld-lru-cache]] shows the hand-built list and the pluggable policy."
        ] }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'put with TTL, overwrite, and the old timer firing harmlessly.', actors: [
          { id: 'c', label: 'Client' }, { id: 's', label: 'Store' }, { id: 'm', label: 'Map' }, { id: 'q', label: 'DelayQueue' }, { id: 'w', label: 'Sweeper' }
        ], steps: [
          { from: 'c', to: 's', text: 'put(k, v1, ttl 100ms)' },
          { from: 's', to: 'm', text: 'put(k, Entry v1, version 1)' },
          { from: 's', to: 'q', text: 'add(task k, version 1)' },
          { from: 'c', to: 's', text: 'put(k, v2, ttl 60s)' },
          { from: 's', to: 'm', text: 'put(k, Entry v2, version 2)' },
          { from: 's', to: 'q', text: 'add(task k, version 2)' },
          { from: 'q', to: 'w', text: 'take(): task version 1 due', note: 'after 100 ms' },
          { from: 'w', to: 'm', text: 'current.version = 2, not 1: do nothing', note: 'v2 survives' }
        ] },
        { t: 'sequence', caption: 'Transaction: buffered writes, read-your-writes, atomic commit.', actors: [
          { id: 'c', label: 'Client' }, { id: 'tx', label: 'Transaction' }, { id: 's', label: 'Store' }
        ], steps: [
          { from: 'c', to: 's', text: 'begin()' },
          { from: 's', to: 'c', text: 'Tx', dashed: true },
          { from: 'c', to: 'tx', text: 'put(x, 9); delete(a)', note: 'only in the pending map' },
          { from: 'c', to: 'tx', text: 'get(x)', note: 'answered from pending: 9' },
          { from: 'c', to: 'tx', text: 'commit()' },
          { from: 'tx', to: 's', text: 'applyAll(pending)', note: 'one lock acquisition: all writes or none visible' }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['Different eviction (LFU, FIFO)', 'Replace the `LinkedHashMap` with an `EvictionPolicy` strategy as in [[lld-lru-cache]].', 'API, expiry, transactions.'],
          ['Persistence', 'A `WalStore` decorator implementing `KeyValueStore`: append every mutation to a log, then delegate; replay on start.', 'Core store.'],
          ['Typed values (lists, hashes, counters)', 'Make `V` a sealed interface or add typed methods like `incr`, executed under the lock.', 'Expiry and capacity.'],
          ['Change notifications', 'A listener on put/delete/expire (Observer).', 'Core logic.'],
          ['Snapshots and backups', 'A `snapshot()` that copies the map under the lock (or a copy-on-write structure) and serialises it off-thread.', 'Everything else.'],
          ['Pluggable expiry (sampling instead of DelayQueue)', 'Extract an `ExpiryScheduler` interface; implement `DelayQueueScheduler` and `SamplingScheduler`.', 'Store map and API.'],
          ['Sharding for more throughput', 'A `ShardedStore` implementing the interface and routing by `hash(key) % n` to N independent stores.', 'Each shard.']
        ], caption: 'Open/Closed: decorators and extracted strategies.' },
        { t: 'h', text: 'Persistence: write-ahead log and snapshots' },
        { t: 'p', text: "A **write-ahead log (WAL)** appends every mutation (`PUT k v expiresAt`, `DEL k`) to a file *before* applying it in memory. The log order must match the apply order, so both happen under the same lock, and a decorator needs its own lock around the pair. On restart, replay the log to rebuild the map, skipping entries whose absolute expiry has passed (this is why we store `expiresAt`, not a relative TTL). The log grows forever, so periodically write a **snapshot** of the whole map and truncate the log up to that point; recovery is then 'load snapshot, replay the tail'. The key design choice is when to `fsync`: every write (durable, slow), every second (lose up to a second on a crash), or never (rely on the OS and replication). Redis offers the same pairing (an append-only file, with `always`, `everysec` and `no` fsync policies, plus RDB snapshots), though it logs commands as it executes them and so is not a strict write-ahead log. See [[b-tree-vs-lsm]] for how databases use the same log-first idea." },
        { t: 'callout', kind: 'sde2', text: "Transactions on top of a WAL: write one `BEGIN ... COMMIT` group record, so recovery applies a transaction entirely or not at all (an unterminated group at the end of the log is discarded)." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and fixes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Stale timer deletes a fresh value.** Covered by the version check. Without it, overwrite and expiry race even in a single thread.",
          "**Check-then-act in the caller.** `if (store.get(k).isEmpty()) store.put(k, v)` is two operations; two threads both pass. Use `putIfAbsent`, which checks and writes under one lock. General read-modify-write needs a `compute` method or a transaction with conflict detection.",
          "**Lazy delete on read.** If `get` used a read lock and then removed the expired entry, it would mutate under a read lock. In this design `get` is already exclusive because it reorders the LRU list.",
          "**Sweeper versus writers.** Both take the same lock, so a removal and an overwrite cannot interleave; the version decides who wins.",
          "**Wall clock jumps.** TTLs measured with `System.currentTimeMillis` shift if the clock is corrected. A purely in-memory store can use a monotonic `System.nanoTime` source; persisted expiry times need wall-clock values.",
          "**Shutdown.** Interrupting the sweeper in `close()` ends `take()`. Make it a daemon so a forgotten `close` does not block JVM exit.",
          "**Transaction commit atomicity.** `applyAll` holds the lock for the whole batch, so other threads see all of a transaction or none of it. Two transactions that both read `x` and write `x` still lose an update (last writer wins). Real isolation needs versions: record the version of each key read and fail commit if any changed (optimistic concurrency control)."
        ] },
        { t: 'compare', title: 'Locking strategies for the map', items: [
          { name: 'One ReentrantLock (ours)', pros: ['Obviously correct, including LRU order and transactions', 'Critical sections are tiny'], cons: ['All operations serialise; one core of throughput'], useWhen: 'Default, until profiling shows lock contention.' },
          { name: 'ConcurrentHashMap + per-key atomics (compute, merge)', pros: ['Reads scale; writes to different keys proceed in parallel', 'Per-key atomic read-modify-write for free'], cons: ['No built-in LRU order; capacity eviction needs a second structure and approximation', 'Multi-key transactions need extra locking'], useWhen: 'Read-heavy workloads without strict capacity ordering.' },
          { name: 'Striped: N shards each with its own lock and map', pros: ['Near-linear scaling with shards', 'Same code per shard'], cons: ['LRU and capacity become per shard; cross-shard transactions need ordered multi-lock acquisition or two-phase locking'], useWhen: 'High contention. Acquire shard locks in index order to avoid deadlock.' },
          { name: 'Single-threaded event loop (Redis model)', pros: ['No locks at all; every command is atomic', 'Multi-key transactions are trivial'], cons: ['One slow command blocks everyone; scale out by sharding processes'], useWhen: 'When throughput per core is enough and atomicity matters more than parallelism.' }
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed.** Partition keys across nodes with [[consistent-hashing]] so adding a node moves only a fraction of the keys; each node runs this single-node store. For availability, replicate each partition (leader plus followers, asynchronous or quorum, see [[replication]]), and decide the consistency level: follower reads can be stale, and with asynchronous replication a failover can lose acknowledged writes, so reading from the leader alone does not guarantee linearizability. A client library or proxy routes by key. Transactions across shards need two-phase commit or are restricted to keys on one shard (Redis Cluster uses hash tags to co-locate keys). TTL must be an absolute expiry timestamp replicated with the write, so every replica expires the same key, and replicas rely on the leader's explicit delete (what Redis does) or on loosely synchronised clocks. This is essentially [[distributed-cache]].",
          "**Why a DelayQueue instead of a `ScheduledThreadPoolExecutor` task per key?** The cost per insert is similar. The executor adds a future you can cancel, but by default a cancelled task stays queued until its delay ends unless you call `setRemoveOnCancelPolicy(true)`. A timing wheel makes scheduling O(1) and suits millions of timers.",
          "**What if millions of keys expire at the same instant?** The sweeper takes the lock separately for each removal, so readers interleave. Add jitter to TTLs at the caller to avoid synchronised expiry (the same idea as cache avalanche prevention).",
          "**How do you add `incr` atomically?** A method that does read-modify-write under the lock, or `ConcurrentHashMap.compute`. Exposing get then put to callers cannot be atomic.",
          "**How would you implement snapshot isolation for readers?** Copy-on-write or MVCC: each write creates a new version; a transaction reads the newest version at its start timestamp. See [[isolation-levels-mvcc]].",
          "**What should happen at the capacity limit: evict or reject?** A cache evicts; a store of record must reject writes (return an error) rather than silently dropping data. Make it a policy.",
          "**How do you test the sweeper?** Inject a clock for lazy expiry (instant, deterministic). For the sweeper itself use short real TTLs with a bounded wait, or make the scheduler an interface and call it manually in tests."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Expiry', 'Lazy only, or a scan loop under a lock', 'Lazy for correctness plus DelayQueue sweeper for reclamation; knows Redis samples instead'],
          ['Overwrite safety', 'Not considered', 'Version-tagged entries so a stale timer never deletes a newer value'],
          ['Capacity', 'Mentions eviction', 'LRU via access-ordered map, notes get mutates order, and states cache-versus-store semantics'],
          ['Concurrency', 'Everything `synchronized`', 'Explains why get needs the write lock, compares ConcurrentHashMap, striping and a single-threaded loop, names check-then-act and gives `putIfAbsent`/`compute`'],
          ['Transactions', 'Not attempted', 'Buffered writes, read-your-writes, atomic commit, and honest about last-writer-wins versus OCC'],
          ['Durability', '"Write to disk"', 'WAL before apply, snapshots with log truncation, fsync trade-off, absolute expiry in the log'],
          ['Scale', 'More RAM', 'Consistent hashing, replication, per-shard transactions, TTL replication semantics']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Lazy expiry on read guarantees correctness; a background sweeper only reclaims memory, so it may lag without making answers wrong.',
    'Tag every entry with a version and have expiry tasks remove only their own version, or a stale timer will delete a fresher overwrite.',
    'A DelayQueue lets one daemon thread sleep until the earliest expiry instead of scanning the map; Redis instead samples keys to avoid per-key timers.',
    'With LRU capacity, get mutates recency, so it needs exclusive access; compare one lock, ConcurrentHashMap, striping and a single-threaded loop.',
    'Transactions buffer writes (with tombstones for deletes) and apply them under one lock acquisition; true isolation needs versioned reads and conflict checks.',
    'Persistence is a write-ahead log plus periodic snapshots; store absolute expiry timestamps so replay is correct, and choose an fsync policy deliberately.',
    'Distribute with consistent hashing and replicated partitions; cross-shard transactions need 2PC or key co-location.'
  ],
  interviewQuestions: [
    { q: 'Design an in-memory key-value store with TTL, get, put and delete.', level: 'SDE-2', hint: 'How do expired keys leave, and who can race?', answer: ['Entry with absolute expiry; get checks the injected clock and deletes lazily so readers never see dead keys.', 'Background sweeper on a DelayQueue reclaims unread keys; version check prevents a stale timer deleting a new value.', 'One lock over an access-ordered LinkedHashMap gives LRU capacity and correctness; discuss striping for scale.'] },
    { q: 'A key is set with a 10 second TTL and overwritten without TTL after 5 seconds. At second 10 it disappears. Why, and how do you fix it?', level: 'SDE-2', hint: 'What does the old timer know?', answer: ['The old expiry task still fires and removes by key, deleting the newer value.', 'Give each write a version; the task removes only if the current entry has the same version (conditional remove).', 'Alternative: cancel the old task on overwrite, which costs O(n) in a heap-based queue.'] },
    { q: 'Add begin, commit and rollback to the store.', level: 'SDE-2', hint: 'When is shared state first touched?', answer: ['Buffer puts and delete tombstones in a transaction-local map; reads check it first (read-your-writes).', 'Commit applies the buffer under the store lock in one step; rollback clears it.', 'State the isolation honestly (read committed, last writer wins) and sketch OCC with version checks for stronger guarantees.'] },
    { q: 'How do you make the store durable?', level: 'SDE-2', hint: 'Log first.', answer: ['Write-ahead log: append each mutation, with absolute expiry, before applying it in memory; replay on startup.', 'Snapshot periodically and truncate the log; recovery is snapshot plus log tail.', 'Choose the fsync policy (every write, every second, never) based on acceptable data-loss window and cost.'] }
  ],
  quiz: [
    { q: 'Your store schedules a DelayQueue task per put, and the task runs map.remove(key). A user puts k with a 1 s TTL and, 0.5 s later, overwrites k with no TTL. What happens at 1 s?', options: ['Nothing; the overwrite cancelled the timer', 'An exception is thrown by the sweeper', 'The store doubles the TTL', 'The new, permanent value is deleted by the old timer'], answer: 3, explain: 'DelayQueue tasks are not cancelled by an overwrite. An unconditional remove deletes whatever is stored under the key at that time. A version check makes the task a no-op.' },
    { q: 'You only implement lazy expiry (no sweeper). A workload writes 10 million session keys with 5 minute TTL and never reads them again. What is the consequence?', options: ['Readers see expired data', 'Memory is never reclaimed, so the store grows until eviction or OOM', 'Reads become O(n)', 'Nothing, lazy expiry also runs on write'], answer: 1, explain: 'Lazy expiry is correct for readers but needs an access to delete. Never-read keys stay forever. A sweeper, a sampling pass or capacity eviction reclaims them.' },
    { q: 'Two threads each run: if (store.get("lock").isEmpty()) store.put("lock", "me"). Both believe they hold the lock. Why?', options: ['get is not thread-safe', 'The check and the put are two separate operations, so both can pass the check', 'put is slow', 'TTL expired between the calls'], answer: 1, explain: 'Each call is atomic but the pair is not. Provide an atomic putIfAbsent or compute inside the store, as Redis SET NX does.' },
    { q: 'You use a ReentrantReadWriteLock, taking the read lock in get() on an access-ordered LinkedHashMap with LRU capacity. What breaks?', options: ['get mutates the internal order, so concurrent readers corrupt the map', 'Nothing; reads are reads', 'put can no longer evict', 'The sweeper deadlocks'], answer: 0, explain: 'In access-order mode map.get relinks the entry, a structural modification. Multiple readers doing that at once is a data race. Use an exclusive lock or a different recency mechanism.' },
    { q: 'Transaction A and B both read x=10, each add 1 locally and commit with last-writer-wins applyAll. Final x?', options: ['12', '10', '11, one increment is lost', 'Commit throws'], answer: 2, explain: 'Buffered writes with no read validation allow lost updates. To prevent it, record the versions read and abort a commit whose reads are stale (optimistic concurrency control), or lock the keys.' },
    { q: 'During WAL replay you see PUT k v ttl=30000 recorded as a relative TTL, and the process was down for 10 minutes. What is wrong?', options: ['Nothing, the TTL restarts', 'The key revives with a fresh 30 s though it should already be expired', 'The log is corrupt', 'The key is deleted twice'], answer: 1, explain: 'Relative TTLs lose meaning across restarts. Log the absolute expiry time so replay can discard entries that are already dead.' }
  ],
  flashcards: [
    { front: 'Lazy vs active expiry', back: 'Lazy checks on access (always correct, never reclaims unread keys). Active (sweeper, DelayQueue, sampling) reclaims memory in the background.' },
    { front: 'Why version-tag entries?', back: 'So an expiry task removes only the entry it was created for; an overwrite is never deleted by an older timer.' },
    { front: 'DelayQueue in one line', back: 'A blocking priority queue whose take() returns an element only after its delay has elapsed; the sweeper thread sleeps until the earliest expiry.' },
    { front: 'Why does get need exclusive access with LRU?', back: 'It reorders recency (a write); a shared read lock would let readers corrupt the order.' },
    { front: 'Transaction buffer design', back: 'Local map of puts and tombstones for deletes; reads check it first; commit applies all under one lock; rollback clears it.' },
    { front: 'What does a WAL record about TTL?', back: 'The absolute expiry timestamp, so replay after downtime drops already-expired keys.' },
    { front: 'Redis-style expiry', back: 'Passive on access, plus periodically testing a random sample of keys that have a TTL and deleting the expired ones.' },
    { front: 'Cache versus store at capacity', back: 'A cache evicts (LRU); a store of record rejects writes rather than dropping data.' }
  ],
  resources: [
    { title: 'DelayQueue (Java 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/DelayQueue.html', type: 'docs', author: 'Oracle', why: 'Exact semantics of Delayed, compareTo consistency and take() blocking used by the sweeper.', free: true },
    { title: 'Redis EXPIRE: how Redis expires keys', url: 'https://redis.io/docs/latest/commands/expire/', type: 'docs', author: 'Redis', why: 'Authoritative description of passive plus active expiry and replication of TTLs.', free: true },
    { title: 'LinkedHashMap (Java 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', type: 'docs', author: 'Oracle', why: 'accessOrder and removeEldestEntry, the basis of the capacity eviction here, and its thread-safety warning.', free: true },
    { title: 'Caffeine: Design of the cache', url: 'https://github.com/ben-manes/caffeine/wiki/Design', type: 'repo', author: 'Ben Manes', why: 'Production solution for concurrent bounded caches with timer wheels for expiry.', free: true }
  ],
  sources: [
    { title: 'Java SE 17 API: DelayQueue', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/DelayQueue.html', supports: 'take() waits until the head delay has expired; size counts unexpired elements too, and remove works on them.' },
    { title: 'Java SE 17 API: LinkedHashMap', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', supports: 'In access order, get is a structural modification and the map needs external synchronization; removeEldestEntry drives eviction.' },
    { title: 'Java SE 17 API: ScheduledThreadPoolExecutor', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ScheduledThreadPoolExecutor.html', supports: 'Cancelled tasks stay queued until their delay elapses unless the remove-on-cancel policy is enabled.' },
    { title: 'Redis documentation: EXPIRE', url: 'https://redis.io/docs/latest/commands/expire/', supports: 'Redis expires keys passively and by random sampling, stores absolute expiry times, and sends DEL to replicas.' },
    { title: 'Redis documentation: Persistence', url: 'https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/', supports: 'AOF and RDB, and the three appendfsync policies with their data-loss trade-offs.' }
  ],
  checked: '2026-12-13'
});
