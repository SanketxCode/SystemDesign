SDH.addTopic({
  id: 'lld-lru-cache',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: LRU Cache (thread-safe)',
  subtitle: 'A HashMap and a doubly linked list give O(1) get and put; the interview is about everything you wrap around them.',
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ['lld', 'lru-cache', 'lfu', 'eviction-policy', 'strategy-pattern', 'thread-safety', 'ttl', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'concurrency-basics'],
  related: ['patterns-behavioral', 'solid', 'caching-fundamentals', 'cache-eviction', 'lld-kv-store', 'lld-rate-limiter'],
  summary: 'Design a bounded in-memory cache that evicts the least recently used entry when full, with O(1) get and put. A strong answer builds the HashMap plus doubly linked list by hand, hides eviction behind a strategy so LFU is a drop-in, adds TTL and a loader hook, and explains how to make it thread-safe and where a single lock stops scaling.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design an LRU cache**. A cache keeps a limited number of entries in memory so repeated reads avoid a slow source such as a database or a remote service. When it is full and a new entry arrives, something must go. **LRU (least recently used)** says: throw away the entry that has gone unused the longest, on the bet that recent use predicts future use." },
        { t: 'p', text: "The textbook version is a LeetCode problem: `get(key)` and `put(key, value)`, both O(1). In an LLD round the same prompt is a trap in the other direction. If you recite the HashMap plus doubly linked list and stop, you have shown you memorised a puzzle. The interviewer wants to see you turn it into a small library: generic types, a pluggable eviction policy, TTL, a loader hook, and a defensible answer to 'what happens when 50 threads call it'." },
        { t: 'callout', kind: 'interview', title: 'The LinkedHashMap shortcut', text: "In Java, `LinkedHashMap` with `accessOrder=true` and an overridden `removeEldestEntry` is a three-line LRU. Mention it in the first minute, then say why you will not use it: the interviewer asked you to design the structure, it cannot swap in LFU, it has no TTL, and it is not thread-safe. Naming the shortcut and then building the real thing scores higher than either alone." },
        { t: 'p', text: "This design is reused everywhere. LRU, or an approximation of it, shows up in operating system page caches, in Redis with `maxmemory-policy allkeys-lru` (which samples keys instead of keeping an exact order) and in the in-process caches in front of services. See [[caching-fundamentals]] for where a cache sits in a system and [[cache-eviction]] for the policy menu." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Fixed capacity by entry count, or by bytes? (Assume entry count; size-weighted is a follow-up.)",
          "Generic key and value types? (Yes, `Cache<K, V>`.)",
          "Must `get` and `put` both be O(1)? (Yes, average case.)",
          "Is it used by many threads? (Yes. Correctness first, then discuss scaling.)",
          "Any other eviction policy later, such as LFU or FIFO? (Assume yes, so eviction is a strategy.)",
          "Do entries expire? (Assume an optional global TTL, checked lazily.)",
          "On a miss, should the cache fetch from the source itself? (Optional loader hook.)",
          "Does `get` of a missing key return null or throw? (Return `Optional`, never null.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "`put(key, value)` inserts or overwrites; overwriting counts as a use.",
          "`get(key)` returns the value if present and not expired, and marks the key as most recently used.",
          "Before a new key goes into a full cache, evict exactly one entry chosen by the eviction policy, so size never exceeds capacity and the newcomer is never its own victim.",
          "`remove(key)` and `size()`.",
          "Optional TTL: an expired entry behaves as absent.",
          "Optional loader: a miss calls a function to fetch the value and stores it."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "O(1) average time for get, put and eviction.",
          "Thread-safe: no lost updates, no corrupted list, never exceeds capacity.",
          "Testable: time comes from an injected clock, not `System.currentTimeMillis()`.",
          "Extensible: new eviction policies without editing the cache class."
        ] },
        { t: 'h', text: 'Out of scope (say it explicitly)' },
        { t: 'list', ordered: false, items: [
          "Distribution across machines (see the follow-up), persistence, byte-size accounting and hit/miss statistics."
        ] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'p', text: "Read the problem aloud and underline nouns (candidate classes) and verbs (candidate methods). The noun list is short here, which is a hint that the value of the design is in the *relationships*, not in the number of classes." },
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['cache', '`Cache<K, V>` interface + `BoundedCache` class', 'Callers depend on the interface (get/put/remove/size); the class owns data and locking.'],
          ['entry', '`Entry<V>` record', 'Value plus expiry time. Immutable so it can be read without copying.'],
          ['eviction policy', '`EvictionPolicy<K>` interface', 'The one thing most likely to change (LRU, LFU, FIFO). Interface so it can be injected.'],
          ['least recently used', '`LruPolicy<K>`', 'Owns the doubly linked list and its index. Knows nothing about values.'],
          ['least frequently used', '`LfuPolicy<K>`', 'Proves the abstraction: a second implementation with a different data structure.'],
          ['node', 'private `Node<K>` inside `LruPolicy`', 'An implementation detail. Never leaks out of the policy.'],
          ['clock', '`LongSupplier`', 'Injected time source so TTL tests do not sleep.'],
          ['loader', '`Function<K, V>`', 'A read-through hook, optional. A functional interface needs no new type.'],
          ['evict, get, put', 'methods', 'Eviction is a policy decision; removal is a cache action. They are separate methods on purpose.']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'The key split: who owns what', text: "The cache owns **the data and the lock**. The policy owns **only ordering metadata about keys**. That split is why LFU is a drop-in: the cache only asks the policy three questions (a key was inserted, a key was used, which key should go?) and never looks at how it answers." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Dependency direction: the cache depends on abstractions; policies are plug-ins.', nodes: [
          { id: 'client', label: 'Client', kind: 'client' },
          { id: 'cacheI', label: 'Cache<K,V>', kind: 'service', sub: 'interface' },
          { id: 'bounded', label: 'BoundedCache', kind: 'service', sub: 'HashMap + lock' },
          { id: 'entry', label: 'Entry<V>', kind: 'storage', sub: 'value + expiresAt' },
          { id: 'polI', label: 'EvictionPolicy<K>', kind: 'service', sub: 'interface' },
          { id: 'lru', label: 'LruPolicy', kind: 'worker', sub: 'DLL + map' },
          { id: 'lfu', label: 'LfuPolicy', kind: 'worker', sub: 'freq buckets' },
          { id: 'loader', label: 'Function<K,V>', kind: 'external', sub: 'loader (optional)' }
        ], edges: [
          { from: 'client', to: 'cacheI', label: 'uses' },
          { from: 'bounded', to: 'cacheI', label: 'implements', dashed: true },
          { from: 'bounded', to: 'entry', label: 'stores' },
          { from: 'bounded', to: 'polI', label: 'delegates ordering' },
          { from: 'lru', to: 'polI', label: 'implements', dashed: true },
          { from: 'lfu', to: 'polI', label: 'implements', dashed: true },
          { from: 'bounded', to: 'loader', label: 'on miss', dashed: true }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Inside LruPolicy: the map gives O(1) lookup of a node, the list gives O(1) reordering.', nodes: [
          { id: 'map', label: 'HashMap<K, Node>', kind: 'cache', sub: 'key to node' },
          { id: 'head', label: 'head sentinel', kind: 'storage' },
          { id: 'n1', label: 'Node C (newest)', kind: 'storage' },
          { id: 'n2', label: 'Node A', kind: 'storage' },
          { id: 'n3', label: 'Node B (oldest)', kind: 'storage' },
          { id: 'tail', label: 'tail sentinel', kind: 'storage' }
        ], edges: [
          { from: 'head', to: 'n1', bidir: true },
          { from: 'n1', to: 'n2', bidir: true },
          { from: 'n2', to: 'n3', bidir: true },
          { from: 'n3', to: 'tail', bidir: true },
          { from: 'map', to: 'n2', label: 'O(1) find', dashed: true }
        ] },
        { t: 'p', text: "Why a *doubly* linked list: to move a node from the middle to the front you must unlink it, which needs its predecessor. With a singly linked list you would scan to find it, which is O(n). Why sentinels: two dummy nodes (head and tail) mean insert and unlink never branch on 'is this the first or last node', which removes a whole class of null-pointer bugs." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`EvictionPolicy` with `LruPolicy` and `LfuPolicy`', 'Eviction rule is the requirement most likely to change. The cache stays closed to modification.', 'An `enum PolicyType` and a `switch` inside the cache. Every new policy edits the cache and its tests.'],
          ['Dependency injection', 'Policy, clock and loader passed to the constructor', 'Tests inject a fake clock and a stub loader; production wires real ones.', '`new LruPolicy()` inside the cache: hard-wired, untestable.'],
          ['Read-through hook (a plain function)', 'Loader called by `get` on a miss', 'Read-through behaviour without subclassing the cache.', 'A `LoadingCache` subclass per source; combinatorial explosion with TTL variants.'],
          ['Immutable value object', '`Entry` record', 'Value and expiry are replaced together, never edited in place (the record is shallowly immutable: `V` itself may not be).', 'Mutable entry with setters: needs locking on every field.'],
          ['Builder / factory (optional)', 'Static factory or builder for constructing caches', 'Five constructor arguments is a lot; a builder names them.', 'Telescoping constructors.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'callout', kind: 'note', title: 'No Singleton', text: "A cache is not a singleton. Applications have many caches (users, sessions, config). A global instance makes tests share state and hides the dependency. If you must share one, inject the same instance." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "The code below compiles as a single file (`Main.java`) and was run with the expected output shown at the end. Read it in four pieces: the policy abstraction and its two implementations, the value types, the thread-safe core, and a driver." },
        { t: 'code', lang: 'java', caption: '1. Eviction strategy: interface, LRU (hand-built list) and LFU (frequency buckets).', code: `import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Function;
import java.util.function.LongSupplier;

/** Strategy: decides WHICH key to evict. The cache owns the data, the policy owns the ordering. */
interface EvictionPolicy<K> {
    void onInsert(K key);
    void onAccess(K key);
    void onRemove(K key);
    K selectVictim();            // does not remove; the cache calls onRemove afterwards
}

/** Hand-written doubly linked list + HashMap. Every operation is O(1). */
class LruPolicy<K> implements EvictionPolicy<K> {
    private static final class Node<K> {
        final K key;
        Node<K> prev, next;
        Node(K key) { this.key = key; }
    }

    private final Map<K, Node<K>> index = new HashMap<>();
    private final Node<K> head = new Node<>(null);   // sentinel: most recent after head
    private final Node<K> tail = new Node<>(null);   // sentinel: least recent before tail

    LruPolicy() { head.next = tail; tail.prev = head; }

    @Override public void onInsert(K key) {
        Node<K> n = new Node<>(key);
        index.put(key, n);
        linkAfterHead(n);
    }

    @Override public void onAccess(K key) {
        Node<K> n = index.get(key);
        if (n == null) return;
        unlink(n);
        linkAfterHead(n);
    }

    @Override public void onRemove(K key) {
        Node<K> n = index.remove(key);
        if (n != null) unlink(n);
    }

    @Override public K selectVictim() {
        if (tail.prev == head) throw new NoSuchElementException("empty");
        return tail.prev.key;
    }

    private void linkAfterHead(Node<K> n) {
        n.next = head.next; n.prev = head;
        head.next.prev = n; head.next = n;
    }

    private void unlink(Node<K> n) {
        n.prev.next = n.next; n.next.prev = n.prev;
        n.prev = null; n.next = null;
    }
}

/** O(1) LFU: frequency -> insertion-ordered bucket, plus a running minFreq. Ties broken by LRU. */
class LfuPolicy<K> implements EvictionPolicy<K> {
    private final Map<K, Integer> freqOf = new HashMap<>();
    private final Map<Integer, LinkedHashSet<K>> buckets = new HashMap<>();
    private int minFreq = 0;

    @Override public void onInsert(K key) {
        freqOf.put(key, 1);
        buckets.computeIfAbsent(1, f -> new LinkedHashSet<>()).add(key);
        minFreq = 1;
    }

    @Override public void onAccess(K key) {
        Integer f = freqOf.get(key);
        if (f == null) return;
        removeFromBucket(key, f);
        freqOf.put(key, f + 1);
        buckets.computeIfAbsent(f + 1, x -> new LinkedHashSet<>()).add(key);
    }

    @Override public void onRemove(K key) {
        Integer f = freqOf.remove(key);
        if (f != null) removeFromBucket(key, f);
    }

    @Override public K selectVictim() {
        if (buckets.isEmpty()) throw new NoSuchElementException("empty");
        // remove() of an arbitrary key can empty the minFreq bucket, leaving the pointer stale
        if (!buckets.containsKey(minFreq)) minFreq = Collections.min(buckets.keySet());
        return buckets.get(minFreq).iterator().next();
    }

    private void removeFromBucket(K key, int f) {
        LinkedHashSet<K> b = buckets.get(f);
        b.remove(key);
        if (b.isEmpty()) {
            buckets.remove(f);
            if (minFreq == f) minFreq = f + 1;   // right after onAccess; selectVictim repairs other cases
        }
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Public API and the value type.', code: `interface Cache<K, V> {
    Optional<V> get(K key);
    void put(K key, V value);
    boolean remove(K key);
    int size();
}

/** Value plus absolute expiry (millis). Immutable, so it is safe to publish. */
record Entry<V>(V value, long expiresAtMillis) {
    boolean expired(long now) { return expiresAtMillis != Long.MAX_VALUE && now >= expiresAtMillis; }
}` },
        { t: 'code', lang: 'java', caption: '3. The core: one coarse lock, lazy TTL expiry, loader outside the lock.', code: `/** One coarse lock. Correct first; see the concurrency section for striping. */
class BoundedCache<K, V> implements Cache<K, V> {
    private final int capacity;
    private final long ttlMillis;                 // <= 0 means no expiry
    private final LongSupplier clock;             // injected so tests control time
    private final EvictionPolicy<K> policy;
    private final Map<K, Entry<V>> store = new HashMap<>();
    private final ReentrantLock lock = new ReentrantLock();
    private final Function<K, V> loader;          // read-through hook, may be null

    BoundedCache(int capacity, long ttlMillis, LongSupplier clock,
                 EvictionPolicy<K> policy, Function<K, V> loader) {
        if (capacity <= 0) throw new IllegalArgumentException("capacity must be > 0");
        this.capacity = capacity; this.ttlMillis = ttlMillis; this.clock = clock;
        this.policy = policy; this.loader = loader;
    }

    @Override public Optional<V> get(K key) {
        Optional<V> hit = lookup(key);
        if (hit.isPresent() || loader == null) return hit;
        V loaded = loader.apply(key);             // slow call OUTSIDE the lock
        if (loaded == null) return Optional.empty();
        return Optional.of(publishLoaded(key, loaded));
    }

    /** Someone may have written the key while we were loading; their value wins. */
    private V publishLoaded(K key, V loaded) {
        lock.lock();
        try {
            Entry<V> current = liveEntry(key);
            if (current != null) return current.value();
            put(key, loaded);                     // the lock is reentrant
            return loaded;
        } finally { lock.unlock(); }
    }

    private Optional<V> lookup(K key) {
        lock.lock();
        try {
            Entry<V> e = liveEntry(key);
            if (e == null) return Optional.empty();
            policy.onAccess(key);
            return Optional.of(e.value());
        } finally { lock.unlock(); }
    }

    @Override public void put(K key, V value) {
        Objects.requireNonNull(key, "key");
        Objects.requireNonNull(value, "value");
        lock.lock();
        try {
            long expiresAt = ttlMillis > 0 ? clock.getAsLong() + ttlMillis : Long.MAX_VALUE;
            boolean existed = store.containsKey(key);
            // Evict BEFORE inserting, so the new key (frequency 1 under LFU) cannot be the victim
            if (!existed && store.size() >= capacity) evictKey(policy.selectVictim());
            store.put(key, new Entry<>(value, expiresAt));
            if (existed) policy.onAccess(key);
            else policy.onInsert(key);
        } finally { lock.unlock(); }
    }

    @Override public boolean remove(K key) {
        lock.lock();
        try { return liveEntry(key) != null && evictKey(key); } finally { lock.unlock(); }
    }

    @Override public int size() {                  // may count expired entries not yet read
        lock.lock();
        try { return store.size(); } finally { lock.unlock(); }
    }

    private Entry<V> liveEntry(K key) {            // caller holds the lock; lazy expiry
        Entry<V> e = store.get(key);
        if (e != null && e.expired(clock.getAsLong())) {
            evictKey(key);
            return null;
        }
        return e;
    }

    private boolean evictKey(K key) {              // caller holds the lock
        boolean had = store.remove(key) != null;
        policy.onRemove(key);
        return had;
    }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver with a fake clock.', code: `public class Main {
    static long fakeNow = 0;

    public static void main(String[] args) {
        Cache<String, Integer> lru = new BoundedCache<>(2, 0, () -> fakeNow, new LruPolicy<>(), null);
        lru.put("a", 1);
        lru.put("b", 2);
        lru.get("a");                               // a is now most recent
        lru.put("c", 3);                            // evicts b
        System.out.println("LRU b=" + lru.get("b") + " a=" + lru.get("a") + " c=" + lru.get("c"));

        Cache<String, Integer> lfu = new BoundedCache<>(2, 0, () -> fakeNow, new LfuPolicy<>(), null);
        lfu.put("x", 1);
        lfu.put("y", 2);
        lfu.get("x"); lfu.get("x");                 // x used 3 times, y once
        lfu.put("z", 3);                            // evicts y
        System.out.println("LFU y=" + lfu.get("y") + " x=" + lfu.get("x") + " z=" + lfu.get("z"));

        Cache<String, String> ttl = new BoundedCache<>(10, 1000, () -> fakeNow, new LruPolicy<>(),
                k -> "loaded-" + k);
        ttl.put("k", "v1");
        System.out.println("before ttl: " + ttl.get("k"));
        fakeNow = 1500;                             // past the 1000 ms TTL
        System.out.println("after ttl (reloaded): " + ttl.get("k") + " size=" + ttl.size());
    }
}
/* Expected output:
LRU b=Optional.empty a=Optional[1] c=Optional[3]
LFU y=Optional.empty x=Optional[1] z=Optional[3]
before ttl: Optional[v1]
after ttl (reloaded): Optional[loaded-k] size=1
*/` },
        { t: 'h', text: 'Decisions worth saying out loud' },
        { t: 'list', ordered: false, items: [
          "**Policy methods are not thread-safe on their own.** They run only while the cache lock is held. This keeps policies simple; the price is that the policy cannot be shared between caches.",
          "**`selectVictim` does not remove.** The cache removes from both its map and the policy through one method (`evictKey`), so the two structures cannot drift apart.",
          "**The loader runs outside the lock.** Holding a lock across a database call would stall every other thread for the duration. The costs: two threads that miss on the same key can both load it (a small stampede), and a key may be written while its load is in flight. `publishLoaded` keeps the newer write instead of overwriting it with the loaded value.",
          "**Overwriting is an access.** `put` on an existing key refreshes recency and resets TTL.",
          "**`Optional` return** forces the caller to handle a miss; `put` rejects null keys and values so a stored entry can never be mistaken for a miss."
        ] }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'put on a full cache evicts the least recently used key.', actors: [
          { id: 'c', label: 'Client' }, { id: 'bc', label: 'BoundedCache' }, { id: 'p', label: 'LruPolicy' }, { id: 's', label: 'HashMap store' }
        ], steps: [
          { from: 'c', to: 'bc', text: 'put(c, 3)', note: 'capacity 2, store has a and b' },
          { from: 'bc', to: 'bc', text: 'lock.lock()' },
          { from: 'bc', to: 'bc', text: 'new key, size 2 = capacity' },
          { from: 'bc', to: 'p', text: 'selectVictim()' },
          { from: 'p', to: 'bc', text: 'returns b (tail.prev)', dashed: true },
          { from: 'bc', to: 's', text: 'store.remove(b)' },
          { from: 'bc', to: 'p', text: 'onRemove(b)', note: 'unlink in O(1)' },
          { from: 'bc', to: 's', text: 'store.put(c, Entry)' },
          { from: 'bc', to: 'p', text: 'onInsert(c)', note: 'c becomes head.next' },
          { from: 'bc', to: 'c', text: 'unlock, return', dashed: true }
        ] },
        { t: 'sequence', caption: 'get with TTL and a loader: expired entry is treated as a miss and reloaded.', actors: [
          { id: 'c', label: 'Client' }, { id: 'bc', label: 'BoundedCache' }, { id: 'p', label: 'Policy' }, { id: 'l', label: 'Loader' }
        ], steps: [
          { from: 'c', to: 'bc', text: 'get(k)' },
          { from: 'bc', to: 'bc', text: 'lock; entry found, now >= expiresAt' },
          { from: 'bc', to: 'p', text: 'onRemove(k)', note: 'lazy expiry: entry dropped on read' },
          { from: 'bc', to: 'bc', text: 'unlock; miss' },
          { from: 'bc', to: 'l', text: 'apply(k)', note: 'slow call, no lock held' },
          { from: 'l', to: 'bc', text: 'fresh value', dashed: true },
          { from: 'bc', to: 'bc', text: 'lock; insert unless newer value exists' },
          { from: 'bc', to: 'c', text: 'Optional.of(value)', dashed: true }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: what each change touches',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['FIFO or random eviction', 'A new `EvictionPolicy` class (FIFO ignores `onAccess`).', '`BoundedCache`, `Cache`, all callers.'],
          ['LFU', 'Already shown: `LfuPolicy`. Pass it to the constructor.', 'Everything else.'],
          ['Per-entry TTL', 'Add an overload `put(key, value, ttl)` that computes `expiresAtMillis` itself. `Entry` already carries expiry per entry.', 'Eviction policies.'],
          ['Eviction listener (write-back, metrics)', 'A `Consumer<K>` or `RemovalListener` passed in; `evictKey` records the key and the public method notifies after releasing the lock.', 'Policies.'],
          ['Size-weighted capacity', 'A `Weigher<V>` and a running total in the cache; evict in a loop while the total is over budget.', 'Policy interface.'],
          ['Statistics (hit rate)', 'A decorating `Cache` that counts and delegates.', 'The core class (Open/Closed via Decorator).']
        ], caption: 'Open/Closed in practice.' },
        { t: 'p', text: "The Open/Closed principle ([[solid]]) is satisfied because the cache is closed to the *eviction rule* but open to new `EvictionPolicy` implementations. The honest limit: **weighted** capacity changes the cache itself (one insert may evict several entries in a loop), so be ready to say that not every change is free, and explain which seam you would modify." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and how to fix them',
      blocks: [
        { t: 'p', text: "Every `get` in an LRU **writes**: it reorders the list. That is the central surprise. A read-write lock does not help, because the 'read' path mutates shared state. This is why people who reach for `ReentrantReadWriteLock` or plain `ConcurrentHashMap` get stuck." },
        { t: 'h', text: 'Real races in this design (if you remove the lock)' },
        { t: 'list', ordered: false, items: [
          "**Corrupted list.** Two threads call `onAccess` on neighbouring nodes at once. Both rewrite `prev` and `next` pointers; one update is lost, and a node vanishes from the chain or the chain forms a cycle.",
          "**Map and list drift.** Thread A evicts key `b` from the store while thread B has just fetched `b` and calls `onAccess(b)`. The policy touches a node that no longer exists in the store.",
          "**Capacity overshoot.** Two concurrent puts both see `size == capacity - 1`, both insert, size becomes capacity + 1 and neither evicts.",
          "**Check-then-act.** `containsKey` followed by `put` is two steps. Another thread can insert between them.",
          "**Duplicate loads.** Two threads miss on the same key and both call the slow loader."
        ] },
        { t: 'compare', title: 'Locking strategies', items: [
          { name: 'One coarse lock (our code)', pros: ['Trivially correct: the map and the list change atomically', 'Policy classes stay single-threaded and simple'], cons: ['Every operation serialises; throughput caps at one core of cache work', 'Contention under heavy read load'], useWhen: 'Default for an interview and for modest load. Critical sections are a few map and pointer operations, so the lock is held very briefly.' },
          { name: 'Striped / segmented locks', pros: ['Shard keys by hash into N independent caches, each with its own lock and policy', 'Threads on different stripes no longer block each other'], cons: ['LRU is now per stripe, not global: the evicted key is the oldest in its stripe, not the oldest overall', 'Capacity is split, so skewed keys waste space'], useWhen: 'High contention and approximate LRU is acceptable. Same idea as the older `ConcurrentHashMap` segments.' },
          { name: 'ConcurrentHashMap + approximation', pros: ['Reads do not take a lock', 'Record accesses in a lock-free buffer and apply them to the policy in batches'], cons: ['Eviction order is approximate and delayed', 'Much harder to write and test'], useWhen: 'Production libraries. Caffeine does this: it records reads in buffers, drains them in maintenance work handed to an executor, and uses a Window TinyLFU policy.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The sentence interviewers want', text: "\"Reads mutate recency, so a read-write lock gives nothing. I start with one lock because the critical section is tiny. If profiling shows contention I stripe by key hash and accept per-stripe LRU. The step beyond that is what Caffeine does: record accesses in a buffer and apply them asynchronously, so the hot read path takes no lock.\"" },
        { t: 'h', text: 'Fixing the duplicate-load stampede' },
        { t: 'p', text: "Keep a `ConcurrentHashMap<K, CompletableFuture<V>>` of in-flight loads. The first thread that misses installs a future and loads; others find the future and wait on it. Publish the value into the cache first and only then remove the future, or a late arrival finds neither and loads again. This is *single flight* or request coalescing, and it is the same fix as for the cache stampede in [[caching-fundamentals]]. Never hold the cache lock while waiting on that future." },
        { t: 'p', text: "One race remains in the reference code: if `remove(k)` runs while a load of `k` is in flight, the load can put the old value back. When invalidation matters, keep a per-key version (or drop the in-flight future on remove) and discard a load whose version changed." },
        { t: 'h', text: 'TTL: lazy versus active expiry' },
        { t: 'table', head: ['Approach', 'How', 'Pro', 'Con'], rows: [
          ['Lazy (our code)', 'Check expiry on `get`; drop if stale', 'No extra thread, zero cost for unread keys', 'Expired but never-read entries occupy capacity until evicted by LRU pressure'],
          ['Active sweeper', 'Background thread scans or uses a `DelayQueue` of expiry times and removes dead entries', 'Memory is reclaimed promptly', 'Another thread to manage, shutdown to handle, and it contends for the same lock'],
          ['Hybrid', 'Lazy on read plus periodic random sampling of keys with a TTL (what Redis does)', 'Bounded cost, good reclamation', 'Slightly more code']
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Why a doubly linked list and not an array or queue?** Moving an arbitrary element to the front must be O(1). An array shifts elements; a queue cannot remove from the middle. The map points straight at the node so the list never has to be searched.",
          "**When is LFU better than LRU, and what is its weakness?** LFU wins when popularity is stable (a few hot keys, such as a product catalogue). A scan of one-off keys flushes LRU but not LFU. LFU's weakness is that old popular entries never leave (frequency pollution); fixes are ageing counters or a window plus admission filter like TinyLFU.",
          "**How do you test TTL without sleeping?** Inject the clock, as we did with `LongSupplier`. Tests advance a variable.",
          "**Write-through vs write-behind vs read-through?** Read-through: the cache loads on a miss (our loader). Write-through: writes go to the cache and the source synchronously, so they stay consistent at the cost of write latency. Write-behind: writes are queued and flushed later; fast, but data in the queue is lost on a crash. See [[caching-fundamentals]].",
          "**Make it distributed.** One process cannot hold a large working set, and each app server would otherwise keep its own copy. Partition keys over cache nodes with [[consistent-hashing]] so adding a node moves only about 1/N of the keys; clients (or a proxy) hash the key to find the node. Each node runs a single-node cache like this one, with LRU or approximate LRU and TTL. Replicate hot keys or accept misses on node failure, and protect the database behind it with single-flight loading. Real systems differ in the details: Redis Cluster, for example, maps keys to 16384 hash slots and assigns slots to nodes instead of using a consistent-hash ring.",
          "**How would you add a cache-size limit in bytes?** Introduce a weigher; track total weight; after each insert, evict repeatedly until the total fits. Policy interface does not change.",
          "**Why not use `synchronized` on methods?** It works and is a valid answer. `ReentrantLock` adds `tryLock`, timed waits and fairness, and makes the critical section visible and explicit. For this code either is fine; say that."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Data structure', 'Draws map plus list, gets O(1) get/put', 'Explains why doubly linked, why sentinels, and codes unlink/link without null-pointer bugs'],
          ['Abstraction', 'One `LRUCache` class with `int` keys', 'Generic `Cache<K,V>`, `EvictionPolicy` strategy, shows LFU as a second implementation'],
          ['Concurrency', 'Adds `synchronized` everywhere', 'Notes that reads mutate state so RW locks do not help; compares coarse, striped and buffered designs and says what each costs'],
          ['Time', 'Ignores TTL or calls `System.currentTimeMillis()`', 'Injects a clock; contrasts lazy vs active expiry; mentions Redis-style sampling'],
          ['Failure modes', 'Silent on loader behaviour', 'Loads outside the lock, names the stampede, proposes single-flight'],
          ['Scope', 'Stops at one machine', 'Gives a two-sentence distributed version with consistent hashing and states what is lost (global LRU order)']
        ], caption: 'Strong versus adequate.' },
        { t: 'callout', kind: 'sde2', text: "The tell for a strong answer: you volunteer the limits of your own design (per-stripe LRU is approximate, the loader can double-load, lazy TTL holds dead entries) before being asked." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Common mistakes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "Forgetting to update the map when evicting from the list, leaving a dangling entry. Route every removal through a single method.",
          "Using a singly linked list or `ArrayList` and silently making `get` O(n).",
          "Putting `get` under a read lock. It mutates recency.",
          "Evicting without first checking for an overwrite, so a `put` of an existing key throws away another entry.",
          "Inserting before choosing the victim. Under LFU the new key has the lowest frequency and can be evicted the moment it arrives.",
          "Calling the loader while holding the lock.",
          "Returning `null` for a miss, which is ambiguous when null is a legal value."
        ] }
      ]
    }
  ],
  takeaways: [
    'LRU needs O(1) lookup and O(1) reorder: a HashMap to find the node and a doubly linked list to move it, with sentinel nodes to remove edge cases.',
    'Hide eviction behind an `EvictionPolicy` strategy with insert/access/remove/selectVictim; the cache owns data and the lock, the policy owns only ordering.',
    'Every LRU `get` writes, so read-write locks do not help. Start with one lock, stripe by key hash if contended, and know that Caffeine buffers reads instead.',
    'Striping gives approximate, per-stripe LRU; that is the explicit price of scalability.',
    'Inject the clock and the loader. Lazy TTL on read is the default; add a sweeper only if dead entries cost real memory.',
    'Run the loader outside the lock and coalesce concurrent misses for the same key (single flight) to avoid a stampede.',
    'LinkedHashMap with accessOrder is a fine one-line mention, never the whole answer.'
  ],
  interviewQuestions: [
    { q: 'Design an LRU cache with O(1) get and put and make it thread-safe.', level: 'SDE-2', hint: 'Map + doubly linked list, then talk about the lock.', answer: ['HashMap from key to node plus a doubly linked list with head and tail sentinels; get moves node to front, put inserts at front and evicts tail.prev first when a new key arrives at capacity.', 'Generic types and an EvictionPolicy strategy so LFU is a drop-in.', 'Thread safety: reads mutate recency, so use one ReentrantLock around map and list together; discuss striping as the scaling step.'] },
    { q: 'Why does a read-write lock not help an LRU cache?', level: 'SDE-2', hint: 'What does get do to the list?', answer: ['get moves the node to the front, which writes pointers, so every get is a writer.', 'A read lock would allow two threads to reorder the list concurrently and corrupt it.', 'Options: exclusive lock, striping, or buffering accesses and applying them asynchronously like Caffeine.'] },
    { q: 'Extend it to support LFU and TTL without rewriting the cache.', level: 'SDE-2', hint: 'What varies?', answer: ['Eviction rule varies: Strategy interface with onInsert, onAccess, onRemove, selectVictim.', 'LFU uses frequency buckets of LinkedHashSets and a minFreq pointer for O(1).', 'TTL lives in the entry (absolute expiry from an injected clock) and is checked lazily on read, optionally with a sweeper.'] },
    { q: 'Two threads miss on the same key at the same time. What goes wrong and how do you fix it?', level: 'SDE-2', hint: 'Think slow loader.', answer: ['Both call the loader, doubling load on the source; at scale this is a stampede.', 'Keep a map of in-flight CompletableFutures per key so the second caller waits for the first.', 'Do not hold the cache lock while waiting.'] }
  ],
  quiz: [
    { q: 'You implement the order list as a singly linked list with a HashMap from key to node. What breaks?', options: ['Nothing, the map finds the node so the list is fine', 'Moving a node to the front needs its predecessor, which forces an O(n) scan', 'Eviction becomes O(n) because the tail is unreachable', 'The map can no longer hold more than capacity entries'], answer: 1, explain: 'To unlink a node you must repoint its predecessor. A singly linked list stores only next, so you scan from the head to find it, making every get O(n). The tail is reachable if you keep a pointer, so reachability of the tail is not the real issue.' },
    { q: 'Ten threads read hot keys from your LRU. A teammate replaces the lock with a ReentrantReadWriteLock, using the read lock in get. What is the result?', options: ['Reads run in parallel but both can reorder the list at once, corrupting it', 'Higher throughput with no correctness change', 'Deadlock between readers', 'Puts become faster because they no longer wait'], answer: 0, explain: 'get is a write to the recency list. Under a read lock multiple threads would rewrite prev/next pointers concurrently, losing nodes or forming cycles. The throughput gain is real but the structure is broken.' },
    { q: 'Capacity is 2. The cache holds a and b. put(a, 9) is called. What should happen?', options: ['Evict b to make room for the new a', 'Evict a, then insert the new a', 'Overwrite a, mark it most recent, evict nothing', 'Throw because the key already exists'], answer: 2, explain: 'Overwriting an existing key does not grow the cache, so no eviction is needed. Evicting first (the classic bug) would throw away a perfectly good entry.' },
    { q: 'Your cache calls a 200 ms database loader inside the lock. What is the symptom under load?', options: ['All threads, even those hitting cached keys, stall behind each load', 'Cache hits become slower only for the same key', 'The loader runs twice per miss', 'Nothing, because the lock is reentrant'], answer: 0, explain: 'A lock is not per key. While one thread holds it for 200 ms, every get and put queues behind it. Reentrancy only helps the holding thread. Load outside the lock and coalesce per key.' },
    { q: 'You shard the cache into 16 stripes, each with its own LRU. What do you give up?', options: ['O(1) lookup', 'Thread safety', 'Global recency order: the victim is the oldest in its stripe, not overall', 'The ability to use generics'], answer: 2, explain: 'Each stripe evicts independently, so an entry that is globally recent can be evicted from a crowded stripe while an older entry survives in another. It is approximate LRU in exchange for parallelism.' },
    { q: 'Entries have a 60 s TTL and are rarely re-read. With lazy expiry only, what is the main cost?', options: ['Stale values are returned to callers', 'Expired entries keep occupying capacity until evicted or read', 'The clock must be monotonic nanoseconds', 'put becomes O(n)'], answer: 1, explain: 'Lazy expiry never returns stale data because it checks on read, but unread dead entries hold memory and capacity slots. A sampled sweeper (Redis style) or DelayQueue reclaims them.' }
  ],
  flashcards: [
    { front: 'Data structures behind an O(1) LRU', back: 'HashMap from key to node for lookup, plus a doubly linked list ordered by recency so a node can be unlinked and moved to the front in O(1).' },
    { front: 'Why sentinel head and tail nodes?', back: 'They guarantee every real node has a prev and next, so link and unlink never branch on empty, first or last cases.' },
    { front: 'Why can a read-write lock not protect an LRU?', back: 'Every get reorders the list, so every get is a write. Readers would corrupt the list concurrently.' },
    { front: 'Strategy interface for eviction', back: 'onInsert, onAccess, onRemove, selectVictim. The cache owns data; the policy owns key ordering only.' },
    { front: 'O(1) LFU structure', back: 'Map key to frequency, map frequency to an insertion-ordered set, and a minFreq pointer. Victim is the first key of the minFreq bucket.' },
    { front: 'Lazy vs active TTL expiry', back: 'Lazy checks on read and costs nothing for unread keys but keeps dead entries; active uses a sweeper or DelayQueue to reclaim memory at the cost of a thread and lock contention.' },
    { front: 'Cost of striping an LRU', back: 'LRU becomes per stripe (approximate) and capacity is partitioned, in exchange for lock parallelism.' },
    { front: 'Single-flight loading', back: 'Concurrent misses for one key share one in-flight CompletableFuture, so the loader runs once.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'LinkedHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', supports: 'Access order and removeEldestEntry build an LRU; the class is not synchronized; in access-ordered maps get is a structural modification.' },
    { title: 'Redis docs: EXPIRE', url: 'https://redis.io/docs/latest/commands/expire/', supports: 'Redis expires keys passively on access and actively by testing random keys that have a TTL.' },
    { title: 'Redis docs: Key eviction', url: 'https://redis.io/docs/latest/develop/reference/eviction/', supports: 'allkeys-lru policy; Redis approximates LRU by sampling; LFU mode decays its counters over time.' },
    { title: 'Caffeine wiki: Design', url: 'https://github.com/ben-manes/caffeine/wiki/Design', supports: 'Reads are recorded in striped ring buffers, maintenance is delegated to an executor, and eviction uses Window TinyLFU.' }
  ],
  resources: [
    { title: 'Caffeine: Design of the cache (wiki)', url: 'https://github.com/ben-manes/caffeine/wiki/Design', type: 'repo', author: 'Ben Manes', why: 'How a production Java cache avoids a global lock: buffered reads, TinyLFU admission, and a maintenance thread.', free: true },
    { title: 'Guava CachesExplained', url: 'https://github.com/google/guava/wiki/CachesExplained', type: 'docs', author: 'Google', why: 'Practical feature set (expiry, loading, removal listeners, size eviction) that your design should resemble.', free: true },
    { title: 'LinkedHashMap (Java 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', type: 'docs', author: 'Oracle', why: 'The accessOrder and removeEldestEntry shortcut, and what it does not give you.', free: true },
    { title: 'Redis EXPIRE command', url: 'https://redis.io/docs/latest/commands/expire/', type: 'docs', author: 'Redis', why: 'Documents the passive plus active (sampled) expiry hybrid used in production.', free: true }
  ]
});
