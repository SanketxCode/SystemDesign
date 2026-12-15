SDH.addTopic({
  id: 'concurrency-basics',
  track: 'lld',
  kind: 'concept',
  title: 'Concurrency Basics for LLD: Threads, Locks, Thread-Safety',
  subtitle: 'Why two threads can corrupt a perfectly correct class, and the small toolbox that fixes it in interview designs.',
  level: 2,
  minutes: 60,
  importance: 3,
  tags: ['concurrency', 'threads', 'synchronized', 'reentrantlock', 'volatile', 'atomic', 'deadlock', 'blockingqueue', 'executor', 'java'],
  prereqs: ['oop-principles'],
  related: ['patterns-creational', 'patterns-behavioral', 'lld-interview-framework', 'lld-parking-lot', 'lld-bookmyshow', 'lld-lru-cache', 'lld-rate-limiter'],
  summary: 'Every LLD design that has shared mutable state must answer: what happens when two threads call this at once? This topic builds the toolbox from first principles: race conditions, synchronized and ReentrantLock, volatile and the memory model, atomics, concurrent collections, executors, producer-consumer with BlockingQueue, the four deadlock conditions with a lock-ordering fix, read-write locks, immutability, and practical thread-safety patterns for parking lots, booking systems and caches.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: two clerks, one ledger',
      blocks: [
        { t: 'p', text: "A single ticket window with one clerk is easy to reason about: customers are served one at a time, and the seat map is always consistent. Now put two clerks at two windows, both reading the same paper seat map. Clerk A sees seat 12C free. Clerk B sees seat 12C free. Both tell customers 'it is yours' and both write their customer's name next to 12C. The airline now has two people for one seat. Neither clerk made a mistake by their own procedure; the **interleaving** of their steps is the bug." },
        { t: 'p', text: "Programs with threads behave the same way. A class that is perfectly correct when used by one thread can be broken when two threads call it at once, because individual lines of Java are not indivisible. `count++` is *read, add one, write back*, and another thread can slip in between. The failures are the worst kind: they appear rarely, only under load, and vanish when you add a debugger or a print statement." },
        { t: 'p', text: "In an LLD interview this matters because the interviewer will almost certainly ask, usually near the end of the round, 'what if two users try to book the same seat at the same time?' or 'is your parking lot thread-safe?'. A candidate who has never thought about it freezes. A candidate who has a short, correct, well-practised toolbox says 'the check and the update must be one atomic step; I will lock per entity' and moves on, which is a clear signal of SDE-2 readiness." },
        { t: 'callout', kind: 'note', title: 'Concurrency versus parallelism', text: "**Concurrency** is structuring a program as independent tasks whose execution may overlap in time, even on one CPU core (the OS switches between them). **Parallelism** is literally running at the same instant on multiple cores. Thread-safety problems exist in both, because the hazard is overlapping *access to shared mutable state*, not simultaneity per se." },
        { t: 'h', text: 'The three problems concurrency creates' },
        { t: 'table', head: ['Problem', 'Symptom', 'Cause', 'Typical fix'], rows: [
          ['Atomicity (race condition)', 'Lost updates, double booking, count off by some', 'A multi-step operation interleaves with another thread', 'Lock, atomic variable, or concurrent collection method'],
          ['Visibility', 'A thread never sees another thread\'s write; loops never end', 'CPU caches and compiler reordering; no happens-before edge', 'volatile, synchronized, atomics, safe publication'],
          ['Liveness (deadlock, starvation)', 'Program hangs; throughput collapses', 'Threads wait on each other, or one thread never gets a turn', 'Lock ordering, timeouts, fewer locks, fair locks']
        ], caption: 'Every concurrency bug you meet is one of these three.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Threads and the race condition',
      blocks: [
        { t: 'p', text: "A **thread** is an independent path of execution inside a process. All threads in the JVM share the same heap (all objects) but each has its own stack (local variables). Local variables and parameters are therefore private to each thread; **fields of shared objects are not**. You create a thread by giving it a `Runnable`, or more commonly submit tasks to an `ExecutorService` (below) and let it manage threads." },
        { t: 'code', lang: 'java', caption: 'Starting and joining threads. join() waits for a thread to finish; it also creates a happens-before edge so the main thread sees what the worker wrote.', code: `Thread t = new Thread(() -> System.out.println("hello from " + Thread.currentThread().getName()));
t.start();          // runs concurrently
t.join();           // wait until t finishes (throws InterruptedException)` },
        { t: 'h', text: 'A race condition you can reproduce' },
        { t: 'code', lang: 'java', caption: 'Two threads each increment 100,000 times. The expected result is 200,000. The actual result is usually less, and different every run.', code: `public class UnsafeCounter {
    private int count = 0;
    public void increment() { count++; }          // read, add 1, write: three steps
    public int get() { return count; }

    public static void main(String[] args) throws InterruptedException {
        UnsafeCounter c = new UnsafeCounter();
        Runnable job = () -> { for (int i = 0; i < 100_000; i++) c.increment(); };
        Thread a = new Thread(job), b = new Thread(job);
        a.start(); b.start();
        a.join();  b.join();
        System.out.println(c.get());              // e.g. 148213, not 200000
    }
}` },
        { t: 'sequence', caption: 'A lost update: both threads read 5, both write 6. One increment vanished.', actors: [{ id: 't1', label: 'Thread 1' }, { id: 'm', label: 'count (shared)' }, { id: 't2', label: 'Thread 2' }],
          steps: [
            { from: 't1', to: 'm', text: 'read count -> 5' },
            { from: 't2', to: 'm', text: 'read count -> 5', note: 'before T1 has written back' },
            { from: 't1', to: 'm', text: 'write count = 6' },
            { from: 't2', to: 'm', text: 'write count = 6', note: 'should have been 7' }
          ] },
        { t: 'p', text: "This is a **read-modify-write** race, and its sibling is **check-then-act**: `if (seat.isFree()) seat.book(user)`. Both are compound operations that must execute as one indivisible unit, which is called being **atomic**. The word **thread-safe** means: the class behaves correctly under any interleaving of calls from multiple threads, with no extra synchronisation required by callers." },
        { t: 'h', text: 'The critical section' },
        { t: 'p', text: "The part of the code that touches shared mutable state and must not interleave is the **critical section**. The goals of every tool below are the same: make the critical section **mutually exclusive** (one thread at a time) or **atomic** (a single indivisible hardware operation), while keeping it as small as possible so threads rarely wait." }
      ]
    },
    {
      id: 'locks',
      title: 'synchronized and ReentrantLock',
      blocks: [
        { t: 'h', text: 'synchronized: the built-in monitor lock' },
        { t: 'p', text: "Every Java object has a **monitor**. A `synchronized` method or block acquires the monitor of an object before running and releases it on exit (including on exception). Only one thread can hold a given monitor at a time; others block. Synchronized also guarantees **visibility**: everything written by the previous holder before release is visible to the next holder after acquire." },
        { t: 'code', lang: 'java', code: `public class SafeCounter {
    private int count = 0;

    public synchronized void increment() { count++; }     // lock = this
    public synchronized int get() { return count; }       // reads must lock too, for visibility
}

// Equivalent block form, with a private lock object (preferred: outsiders cannot lock on it)
public class SafeCounter2 {
    private final Object lock = new Object();
    private int count = 0;

    public void increment() { synchronized (lock) { count++; } }
    public int get() { synchronized (lock) { return count; } }
}` },
        { t: 'callout', kind: 'tip', title: 'Lock on a private final object', text: "Locking on `this` or on a public object lets any outside code take the same lock and accidentally (or maliciously) stall or deadlock you. Prefer a `private final Object lock`. Never lock on a `String` literal, a boxed `Integer` or any object that can be shared or replaced." },
        { t: 'h', text: 'ReentrantLock: explicit, more capable' },
        { t: 'p', text: "`java.util.concurrent.locks.ReentrantLock` does the same job with explicit `lock()` and `unlock()`. It costs more ceremony but offers things `synchronized` cannot: `tryLock()` (do not wait), `tryLock(timeout)`, interruptible acquisition (`lockInterruptibly()`), optional fairness, and multiple `Condition` objects. *Reentrant* means the thread that holds the lock may acquire it again without deadlocking itself, which is also true of `synchronized`." },
        { t: 'code', lang: 'java', caption: 'Always unlock in finally. tryLock with a timeout turns an indefinite hang into a handled failure.', code: `import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

public class Seat {
    private final ReentrantLock lock = new ReentrantLock();
    private String heldBy;                                   // null means free

    public boolean book(String user) throws InterruptedException {
        if (!lock.tryLock(200, TimeUnit.MILLISECONDS)) {
            return false;                                    // could not get the lock in time
        }
        try {
            if (heldBy != null) return false;               // check ...
            heldBy = user;                                   // ... then act, atomically under the lock
            return true;
        } finally {
            lock.unlock();                                   // ALWAYS in finally
        }
    }
}` },
        { t: 'table', head: ['', 'synchronized', 'ReentrantLock'], rows: [
          ['Release', 'Automatic at block exit', 'Manual unlock() in finally (forgetting leaks the lock forever)'],
          ['Try / timeout / interrupt', 'No', 'tryLock(), tryLock(timeout), lockInterruptibly()'],
          ['Fairness option', 'No', 'new ReentrantLock(true), longest-waiting first, slower throughput'],
          ['Conditions', 'One wait set per object (wait, notify)', 'Many Condition objects per lock (await, signal)'],
          ['Readability', 'Simple, hard to misuse', 'More flexible, more ways to get wrong'],
          ['Default choice', 'Yes, when you need nothing special', 'When you need tryLock, timeouts, or several conditions']
        ], caption: 'Default to synchronized; reach for ReentrantLock for its extras.' },
        { t: 'h', text: 'Keep the critical section tiny' },
        { t: 'p', text: "Hold a lock for as little time as possible and **never call unknown code while holding it**: no network calls, no database calls, no callbacks into listeners. If an observer ([[patterns-behavioral]]) is notified inside a lock and tries to take another lock, you have built a deadlock. Collect the data under the lock, release it, then do the slow thing." }
      ]
    },
    {
      id: 'volatile-atomics',
      title: 'volatile, atomics and the memory model',
      blocks: [
        { t: 'h', text: 'Visibility and volatile' },
        { t: 'p', text: "Each CPU core has caches, and the compiler and CPU may reorder instructions that look independent. Without synchronisation, a write by one thread may be invisible to another for an arbitrarily long time. The Java Memory Model defines a **happens-before** relation: if action A happens-before action B, then B sees A's effects. Unlocking a monitor happens-before the next lock of the same monitor; a write to a `volatile` field happens-before every later read of it; `Thread.start()` happens-before the started thread's actions; a thread's actions happen-before another thread's successful `join()` on it." },
        { t: 'code', lang: 'java', caption: 'A stop flag. Without volatile the worker may spin forever, because the JIT is allowed to hoist the read out of the loop.', code: `public class Worker implements Runnable {
    private volatile boolean running = true;     // visibility guaranteed

    public void stop() { running = false; }

    @Override public void run() {
        while (running) {
            // do work
        }
    }
}` },
        { t: 'p', text: "`volatile` gives **visibility and ordering**, not **atomicity** of compound actions. `volatile int count; count++` is still a race. Use volatile for simple flags and for safe publication of an immutable object reference (the Singleton in [[patterns-creational]] relies on it), but use a lock or an atomic for read-modify-write." },
        { t: 'h', text: 'Atomic variables and compare-and-set' },
        { t: 'p', text: "`AtomicInteger`, `AtomicLong`, `AtomicBoolean` and `AtomicReference<T>` use a hardware **compare-and-swap** (CAS) instruction: 'set the value to NEW only if it is currently EXPECTED, and tell me whether it worked'. No lock is held, so no thread blocks, but under contention a thread may retry in a loop. They are ideal for counters, IDs and single-variable state flips." },
        { t: 'code', lang: 'java', code: `import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

AtomicInteger visitors = new AtomicInteger();
int n = visitors.incrementAndGet();                       // atomic read-modify-write

// Claim a parking spot exactly once, no lock needed
public class Spot {
    private final AtomicBoolean occupied = new AtomicBoolean(false);
    public boolean tryOccupy() { return occupied.compareAndSet(false, true); }   // only one caller wins
    public void release()      { occupied.set(false); }
}

// CAS loop: cap a counter at a limit without a lock
public boolean tryAcquirePermit(AtomicInteger permits) {
    while (true) {
        int current = permits.get();
        if (current == 0) return false;
        if (permits.compareAndSet(current, current - 1)) return true;   // else retry
    }
}

// A whole immutable state object swapped atomically
AtomicReference<Config> ref = new AtomicReference<>(new Config(10));
ref.updateAndGet(c -> new Config(c.limit() + 1));         // function must be side-effect free (may retry)` },
        { t: 'callout', kind: 'warn', title: 'Atomic variables do not compose', text: "Two atomics are each individually safe, but updating both together (debit one account, credit another) is not atomic. If an invariant spans more than one variable, protect them with one lock, or put them into a single immutable object swapped through one `AtomicReference`. `LongAdder` outperforms `AtomicLong` for write-heavy counters (statistics) by spreading updates across cells, at the price of a slightly costlier read." }
      ]
    },
    {
      id: 'collections-executors',
      title: 'Concurrent collections and executors',
      blocks: [
        { t: 'h', text: 'ConcurrentHashMap and friends' },
        { t: 'p', text: "`HashMap` is not thread-safe: concurrent modification can lose entries or corrupt internals. `Collections.synchronizedMap` wraps every method in one lock (safe but a bottleneck, and iteration still needs manual locking). `ConcurrentHashMap` allows many readers and many concurrent writers by locking fine-grained parts of the table, and its iterators never throw `ConcurrentModificationException` (they are *weakly consistent*). The catch: each *individual* method is atomic, but a sequence of two calls is not." },
        { t: 'code', lang: 'java', caption: 'BEFORE: check-then-act on a thread-safe map is still a race. AFTER: one atomic method call.', code: `import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.LongAdder;

ConcurrentMap<String, Integer> stock = new ConcurrentHashMap<>();

// BEFORE: racy; two threads both see absent and both put
if (!stock.containsKey("SKU-9")) {
    stock.put("SKU-9", 100);
}

// AFTER: atomic
stock.putIfAbsent("SKU-9", 100);

// Atomic read-modify-write
stock.merge("SKU-9", -1, Integer::sum);                    // decrement
stock.computeIfPresent("SKU-9", (k, v) -> v > 0 ? v - 1 : v);

// Per-key counter that is cheap under write contention
ConcurrentMap<String, LongAdder> hits = new ConcurrentHashMap<>();
hits.computeIfAbsent("/home", k -> new LongAdder()).increment();` },
        { t: 'p', text: "Other tools: `CopyOnWriteArrayList` (every write copies the array; excellent for rarely changed listener lists), `ConcurrentLinkedQueue` (lock-free queue), `ConcurrentSkipListMap` (sorted concurrent map), and `BlockingQueue` implementations (next sections). `null` keys and values are rejected by `ConcurrentHashMap`, to avoid the ambiguity of `get` returning null." },
        { t: 'h', text: 'ExecutorService: stop creating threads by hand' },
        { t: 'p', text: "Creating a thread per task is expensive (megabytes of stack, scheduler overhead) and unbounded under load. A **thread pool** reuses a fixed set of worker threads and queues extra tasks. `ExecutorService` is the interface; `Executors.newFixedThreadPool(n)` is the simplest factory ([[patterns-creational]] again). Tasks are `Runnable` (no result) or `Callable<T>` (returns a result or throws); submitting returns a `Future<T>`." },
        { t: 'code', lang: 'java', code: `import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public class ReportRunner {
    public static void main(String[] args) throws InterruptedException, ExecutionException {
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (int i = 1; i <= 8; i++) {
                final int regionId = i;
                Callable<Integer> task = () -> regionId * 100;       // pretend: compute sales for the region
                futures.add(pool.submit(task));
            }
            int total = 0;
            for (Future<Integer> f : futures) total += f.get();      // blocks until that task completes
            System.out.println("total = " + total);                  // 3600
        } finally {
            pool.shutdown();                                         // stop accepting; finish queued work
            if (!pool.awaitTermination(10, TimeUnit.SECONDS)) pool.shutdownNow();
        }
    }
}` },
        { t: 'callout', kind: 'warn', title: 'Pool pitfalls', text: "Always shut a pool down, or the non-daemon workers keep the JVM alive. `Executors.newFixedThreadPool` uses an **unbounded** queue, so a fast producer can exhaust memory; for production use a `ThreadPoolExecutor` with a bounded queue and a rejection policy. Size CPU-bound pools near the core count, and I/O-bound pools larger. Since Java 21, **virtual threads** (`Executors.newVirtualThreadPerTaskExecutor()`) make blocking I/O tasks cheap, but they do not remove the need for locks around shared state." }
      ]
    },
    {
      id: 'producer-consumer',
      title: 'Producer-consumer with BlockingQueue',
      blocks: [
        { t: 'p', text: "Many LLD problems contain a hidden **producer-consumer**: requests arrive in bursts and workers process at their own pace (an elevator's request queue, a logger's async appender, a notification dispatcher, an order-processing pipeline). Hand-rolling this with `wait` and `notify` is error-prone. A `BlockingQueue` does it for you: `put` blocks when full, `take` blocks when empty, and the queue handles all locking and visibility between producer and consumer." },
        { t: 'diagram', dir: 'LR', caption: 'A bounded queue decouples bursty producers from steady consumers and provides back-pressure: a full queue slows producers.',
          nodes: [
            { id: 'p1', label: 'Producer 1', kind: 'worker' },
            { id: 'p2', label: 'Producer 2', kind: 'worker' },
            { id: 'q', label: 'ArrayBlockingQueue(100)', kind: 'queue' },
            { id: 'c1', label: 'Consumer 1', kind: 'worker' },
            { id: 'c2', label: 'Consumer 2', kind: 'worker' }
          ],
          edges: [
            { from: 'p1', to: 'q', label: 'put() blocks if full' },
            { from: 'p2', to: 'q', label: 'put()' },
            { from: 'q', to: 'c1', label: 'take() blocks if empty' },
            { from: 'q', to: 'c2', label: 'take()' }
          ] },
        { t: 'code', lang: 'java', caption: 'One producer, one consumer, a bounded queue, and a poison pill to signal end of work.', code: `import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

public class LogPipeline {
    private static final String POISON = "__STOP__";

    public static void main(String[] args) throws InterruptedException {
        BlockingQueue<String> queue = new ArrayBlockingQueue<>(10);

        Thread producer = new Thread(() -> {
            try {
                for (int i = 1; i <= 5; i++) queue.put("log line " + i);   // blocks if 10 queued
                queue.put(POISON);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }, "producer");

        Thread consumer = new Thread(() -> {
            try {
                while (true) {
                    String line = queue.take();                            // blocks if empty
                    if (POISON.equals(line)) break;
                    System.out.println("wrote: " + line);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }, "consumer");

        producer.start();
        consumer.start();
        producer.join();
        consumer.join();
    }
}` },
        { t: 'p', text: "Design points to mention: **bounded vs unbounded** (bounded gives back-pressure; unbounded risks memory exhaustion); **what to do when full** (`put` blocks, `offer` returns false so you can drop or reject, `offer(timeout)`); **shutdown** (a poison pill per consumer, or interrupt and drain); **ordering** (`ArrayBlockingQueue` and `LinkedBlockingQueue` are FIFO, `PriorityBlockingQueue` orders by priority, which fits an elevator or job scheduler). The same decoupling at system scale is a message broker ([[message-queues]]). An async logger ([[lld-logger]]) and request dispatch in [[lld-elevator]] are direct applications." },
        { t: 'callout', kind: 'tip', title: 'Interrupts: the polite stop signal', text: "`InterruptedException` is how a blocked thread is told to stop. Never swallow it silently. Either propagate it, or restore the flag with `Thread.currentThread().interrupt()` as above. Swallowing it makes your worker unstoppable and hangs graceful shutdown." }
      ]
    },
    {
      id: 'deadlock',
      title: 'Deadlock and how to prevent it',
      blocks: [
        { t: 'p', text: "A **deadlock** is a standstill: thread A holds lock 1 and waits for lock 2; thread B holds lock 2 and waits for lock 1. Neither can proceed and nothing ever times out. The classic LLD trigger is a **transfer between two accounts** (or moving a booking between two rooms) where each operation locks 'from' then 'to'." },
        { t: 'code', lang: 'java', caption: 'BEFORE: transfer(a, b) and transfer(b, a) running at the same time can deadlock.', code: `class Account {
    final long id;
    private long balancePaise;
    Account(long id, long balancePaise) { this.id = id; this.balancePaise = balancePaise; }
    void debit(long amt)  { balancePaise -= amt; }
    void credit(long amt) { balancePaise += amt; }
    long balance() { return balancePaise; }
}

class BrokenBank {
    void transfer(Account from, Account to, long amt) {
        synchronized (from) {                      // Thread 1 holds A, wants B
            synchronized (to) {                    // Thread 2 holds B, wants A: deadlock
                if (from.balance() < amt) throw new IllegalStateException("insufficient funds");
                from.debit(amt);
                to.credit(amt);
            }
        }
    }
}` },
        { t: 'diagram', dir: 'LR', caption: 'The wait-for cycle that defines this deadlock.',
          nodes: [
            { id: 't1', label: 'Thread 1', kind: 'worker', sub: 'transfer(A, B)' },
            { id: 't2', label: 'Thread 2', kind: 'worker', sub: 'transfer(B, A)' },
            { id: 'la', label: 'Lock on Account A', kind: 'service' },
            { id: 'lb', label: 'Lock on Account B', kind: 'service' }
          ],
          edges: [
            { from: 'la', to: 't1', label: 'held by' },
            { from: 'lb', to: 't2', label: 'held by' },
            { from: 't1', to: 'lb', label: 'waits for', dashed: true },
            { from: 't2', to: 'la', label: 'waits for', dashed: true }
          ] },
        { t: 'h', text: 'The four necessary conditions (Coffman)' },
        { t: 'p', text: "A deadlock requires **all four** at once. Break any one and it cannot happen." },
        { t: 'table', head: ['Condition', 'Meaning', 'How to break it'], rows: [
          ['Mutual exclusion', 'A resource can be held by only one thread', 'Use lock-free structures or immutable data where possible'],
          ['Hold and wait', 'A thread holds one lock while waiting for another', 'Acquire all locks at once, or use tryLock and release everything on failure'],
          ['No preemption', 'A lock cannot be forcibly taken from its holder', 'tryLock with timeout, back off and retry'],
          ['Circular wait', 'A cycle of threads each waiting for the next', 'Impose a global lock order (the standard fix)']
        ], caption: 'Breaking circular wait with a consistent lock order is the cheapest and most common cure.' },
        { t: 'code', lang: 'java', caption: 'AFTER: always lock the account with the smaller id first. Every thread then follows the same order, so no cycle can form.', code: `class SafeBank {
    void transfer(Account from, Account to, long amt) {
        if (from == to) return;                                   // avoid self-lock confusion
        Account first  = from.id < to.id ? from : to;
        Account second = from.id < to.id ? to : from;
        synchronized (first) {
            synchronized (second) {
                if (from.balance() < amt) throw new IllegalStateException("insufficient funds");
                from.debit(amt);
                to.credit(amt);
            }
        }
    }
}` },
        { t: 'p', text: "If you cannot define a natural order (locks acquired dynamically from different modules), use `tryLock` with a timeout: acquire the first lock, try the second for a few milliseconds, and if that fails release the first, sleep a random short time and retry. This breaks hold-and-wait and no-preemption, at the cost of possible livelock (everyone retrying in step), which random back-off mitigates. Detect deadlocks in production with a thread dump (`jstack <pid>` reports 'Found one Java-level deadlock')." },
        { t: 'callout', kind: 'note', title: 'Other liveness failures', text: "**Livelock:** threads keep reacting to each other and make no progress (two people stepping aside in a corridor). **Starvation:** a thread never gets the lock because others keep winning; fair locks or avoiding long critical sections help. **Priority inversion** and thread-pool starvation (all workers blocked waiting for tasks queued behind them) are other classic variants." }
      ]
    },
    {
      id: 'rwlock-immutability',
      title: 'ReadWriteLock and immutability',
      blocks: [
        { t: 'h', text: 'ReadWriteLock: many readers, one writer' },
        { t: 'p', text: "When reads vastly outnumber writes (a configuration cache, a product catalogue, a routing table), a plain lock makes readers wait for each other for no reason. `ReentrantReadWriteLock` offers a **read lock** (shared: many threads at once) and a **write lock** (exclusive: no readers, no other writers)." },
        { t: 'code', lang: 'java', code: `import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.locks.Lock;
import java.util.concurrent.locks.ReentrantReadWriteLock;

public class PriceCache {
    private final Map<String, Long> prices = new HashMap<>();
    private final ReentrantReadWriteLock rw = new ReentrantReadWriteLock();
    private final Lock readLock = rw.readLock();
    private final Lock writeLock = rw.writeLock();

    public Long get(String sku) {
        readLock.lock();
        try { return prices.get(sku); }
        finally { readLock.unlock(); }
    }

    public void put(String sku, long paise) {
        writeLock.lock();
        try { prices.put(sku, paise); }
        finally { writeLock.unlock(); }
    }
}` },
        { t: 'callout', kind: 'warn', title: 'Limits of read-write locks', text: "You cannot **upgrade** a read lock to a write lock (a thread holding the read lock that requests the write lock deadlocks); release the read lock first and re-check. The extra bookkeeping makes them slower than a plain lock when writes are frequent or critical sections are tiny. For plain key-value reads, `ConcurrentHashMap` is usually simpler and faster. `StampedLock` offers optimistic reads for advanced cases." },
        { t: 'h', text: 'Immutability: the cheapest thread-safety' },
        { t: 'p', text: "An object whose state cannot change after construction needs **no synchronisation at all**: any number of threads can read it, because there is nothing to race on. This is the strongest tool in the box and the reason modern Java favours records, `List.of`, `String`, `LocalDate` and `BigDecimal`." },
        { t: 'code', lang: 'java', caption: 'An immutable value object: final fields, no setters, defensive copy of mutable inputs, safe to share freely.', code: `import java.util.List;

public final class Itinerary {
    private final String id;
    private final List<String> stops;

    public Itinerary(String id, List<String> stops) {
        this.id = id;
        this.stops = List.copyOf(stops);          // defensive copy; List.copyOf is immutable
    }

    public String id() { return id; }
    public List<String> stops() { return stops; }                  // already immutable, safe to return

    public Itinerary withStop(String stop) {                       // "modify" by creating a new one
        java.util.ArrayList<String> more = new java.util.ArrayList<>(stops);
        more.add(stop);
        return new Itinerary(id, more);
    }
}

// Publishing a new version safely to many readers: swap one reference
// private volatile Itinerary current;   or AtomicReference<Itinerary>` },
        { t: 'p', text: "The recipe for an immutable class: `final` class (or private constructors), all fields `final` and private, no setters, defensive copies of mutable inputs and outputs, and do not let `this` escape from the constructor. Combine it with a `volatile` or `AtomicReference` field for the 'current version' and you get snapshot semantics: readers see a consistent old or new state, never half-updated. This copy-on-write idea is used by `CopyOnWriteArrayList` and by many caches ([[lld-lru-cache]], [[lld-kv-store]])." }
      ]
    },
    {
      id: 'lld-patterns',
      title: 'Thread-safety patterns for LLD problems',
      blocks: [
        { t: 'p', text: "You rarely need exotic constructs in an interview. A handful of repeatable moves cover nearly every follow-up of the form 'what if two threads do this?'. State the *shared mutable state*, state the *invariant*, then choose the lightest tool that protects the invariant." },
        { t: 'table', head: ['Pattern', 'When', 'Example'], rows: [
          ['Make it immutable', 'Value objects and anything read widely', 'TimeSlot, Money, Ticket price snapshot'],
          ['Confine to one thread', 'State only ever touched by one worker', 'Elevator controller thread owns its state; others send it requests via a queue'],
          ['One lock per entity', 'Independent entities, invariant inside one entity', 'Lock per Room, per Seat, per Account'],
          ['Atomic claim (CAS)', 'A single flag or counter decides who wins', 'Spot.tryOccupy(), inventory decrement'],
          ['Concurrent collection method', 'Check-then-act on a map', 'putIfAbsent, computeIfAbsent, merge'],
          ['Single lock for a cross-entity invariant', 'Rule spans several objects', 'Bank-wide total, global capacity of a lot'],
          ['Lock ordering', 'Locking two or more entities', 'Transfer between accounts: smaller id first'],
          ['Queue and worker', 'Bursty work, slow consumer', 'Async logger, notification dispatch'],
          ['Optimistic versioning', 'Persisted state, low contention', 'UPDATE ... WHERE version = ?; retry on failure']
        ], caption: 'Pick by the shape of the invariant, not by habit.' },
        { t: 'h', text: 'Worked fix: the double-booked room' },
        { t: 'p', text: "Recall `Room.reserve` from [[uml-and-modeling]]: `isFree(slot)` then `bookings.add(...)`. Two threads both pass the check and both add: a double booking. The invariant ('no two active bookings of a room overlap') lives inside one `Room`, so the lightest correct tool is **one lock per room**; different rooms never contend." },
        { t: 'code', lang: 'java', code: `import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.locks.ReentrantLock;

public class Room {
    record Slot(Instant start, Instant end) {
        boolean overlaps(Slot o) { return start.isBefore(o.end) && o.start.isBefore(end); }
    }

    private final String id;
    private final List<Slot> booked = new ArrayList<>();
    private final ReentrantLock lock = new ReentrantLock();     // per-room lock

    public Room(String id) { this.id = id; }

    public boolean tryReserve(Instant start, Instant end) {
        Slot wanted = new Slot(start, end);
        lock.lock();
        try {
            for (Slot s : booked) if (s.overlaps(wanted)) return false;   // check ...
            booked.add(wanted);                                           // ... and act, atomically
            return true;
        } finally {
            lock.unlock();
        }
    }
}` },
        { t: 'h', text: 'Worked fix: the parking spot allocator' },
        { t: 'code', lang: 'java', caption: 'Lock-free allocation: iterate candidate spots and let compareAndSet decide the single winner per spot.', code: `import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;

public class ParkingFloor {
    static final class Spot {
        final String id;
        private final AtomicBoolean taken = new AtomicBoolean(false);
        Spot(String id) { this.id = id; }
        boolean tryTake() { return taken.compareAndSet(false, true); }
        void release()    { taken.set(false); }
    }

    private final List<Spot> spots;     // fixed after construction; the list itself is never modified
    public ParkingFloor(List<Spot> spots) { this.spots = List.copyOf(spots); }

    public Optional<Spot> allocate() {
        for (Spot s : spots) {
            if (s.tryTake()) return Optional.of(s);      // exactly one thread wins each spot
        }
        return Optional.empty();
    }
}` },
        { t: 'p', text: "This scales because threads contend only when they pick the *same* spot. A global 'lot is full' counter, if one exists, becomes an `AtomicInteger`. Contrast with `synchronized allocate()` on the whole floor, which is correct but serialises all entries and exits. In [[lld-bookmyshow]] the same idea applies per seat, with the extra twist that a seat must be **held for a few minutes while payment completes** and then released by a timeout, a state-machine plus scheduler problem rather than a pure locking one. For [[lld-rate-limiter]] the shared state is a token counter per key: an `AtomicLong` or a per-key lock inside a `ConcurrentHashMap` entry." },
        { t: 'callout', kind: 'sde2', title: 'Beyond a single JVM', text: "All of this protects one process. If the booking service runs on ten instances, `synchronized` on a `Room` object does nothing across them. The same invariant needs a database-level guarantee: a unique constraint, `SELECT ... FOR UPDATE`, optimistic versioning, or a distributed lock ([[distributed-locks]]). Saying this unprompted shows you separate LLD thread-safety from HLD data consistency." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: choosing the lightest tool',
      blocks: [
        { t: 'compare', title: 'Lock vs atomic vs concurrent collection vs immutability', items: [
          { name: 'synchronized / ReentrantLock', pros: ['Protects invariants spanning several fields', 'Easy to reason about', 'Works for any compound operation'], cons: ['Blocking: threads wait, risk of deadlock', 'Contention limits throughput', 'Lock held too long hurts everyone'], useWhen: 'The invariant involves more than one variable or a check-then-act sequence.' },
          { name: 'Atomic variables (CAS)', pros: ['Non-blocking, no deadlock', 'Very fast with low contention'], cons: ['Single variable only', 'Retry loops under high contention', 'Easy to misuse for multi-field invariants'], useWhen: 'One counter, flag or reference decides the outcome.' },
          { name: 'Concurrent collections', pros: ['Battle-tested', 'Atomic compound methods like merge and computeIfAbsent'], cons: ['Only each method is atomic; sequences are not', 'No null keys or values in ConcurrentHashMap'], useWhen: 'Shared maps, queues and lists with simple operations.' },
          { name: 'Immutability / copy-on-write', pros: ['No locking for readers', 'No races by construction', 'Easy to test'], cons: ['Allocation on every change', 'Writers still need coordination to swap the reference'], useWhen: 'Read-heavy data, configuration, value objects.' }
        ] },
        { t: 'h', text: 'The cost of correctness' },
        { t: 'list', ordered: false, items: [
          "**Granularity.** One global lock is simple and correct but serialises everything; per-entity locks scale but risk deadlock when an operation touches two entities. Choose the coarsest lock that meets the throughput need, then refine.",
          "**Contention.** The speed of a lock depends on how often threads fight over it, not on the lock itself. Shorten critical sections before reaching for lock-free tricks.",
          "**Complexity.** Every additional lock multiplies the interleavings to reason about. Fewer, simpler, well-documented locking rules beat clever designs.",
          "**Testing.** Races pass tests until they do not. Stress tests with many threads and `CountDownLatch` start gates, plus code review of invariants, are the realistic safety net. Document 'guarded by lock X' on fields."
        ] },
        { t: 'callout', kind: 'tip', title: 'Do not over-synchronise in an interview either', text: "Not every class needs locks. A stateless service, an immutable value object, or an entity that is only touched by one thread is already safe. Say that explicitly ('this class has no shared mutable state, so no locking') rather than sprinkling synchronized on everything, which signals guessing." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'table', head: ['Idea', 'Where it lives in the JDK or frameworks', 'Notes'], rows: [
          ['Monitor locks', '`Vector`, `Hashtable`, `StringBuffer` (legacy), `Collections.synchronizedList`', 'Coarse locking; prefer concurrent collections'],
          ['ReentrantLock and Condition', '`ArrayBlockingQueue` is built on it; `LinkedBlockingQueue` uses two locks', 'Shows lock-per-end for throughput'],
          ['CAS and atomics', '`AtomicInteger`, `ConcurrentLinkedQueue`, `ConcurrentHashMap` internals', 'Non-blocking progress under contention'],
          ['Executors', '`ThreadPoolExecutor` behind `Executors` factories; Tomcat request threads; Spring `@Async`', 'Thread pools bound resource usage'],
          ['BlockingQueue', 'Thread pools use one for pending tasks; logging frameworks use queues for async appenders', 'Producer-consumer with back-pressure'],
          ['Immutability', '`String`, `java.time`, `List.of`, records', 'Safe sharing without locks'],
          ['Copy-on-write', '`CopyOnWriteArrayList`; listener lists in UI toolkits', 'Cheap reads, expensive writes'],
          ['Read-write locks', 'Caches in application servers; `ConcurrentHashMap` replaced many uses', 'Check workload before choosing']
        ], caption: 'Concurrency primitives are the foundation of the libraries you use every day.' },
        { t: 'p', text: "The `ConcurrentHashMap` implementation changed in Java 8 from segment locks to per-bin synchronisation plus CAS for empty bins, and `HashMap` itself can lose entries or corrupt its structure when modified concurrently (before Java 8 a concurrent resize could even loop forever), which is a well-known cause of production incidents. Spring singleton beans are shared across request threads by default, so a mutable field on a `@Service` is a shared-state bug waiting for load." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: how to talk about concurrency',
      blocks: [
        { t: 'p', text: "Concurrency enters an LLD round in two ways: as an explicit follow-up ('make it thread-safe', 'two users book the same seat') or as a quiet evaluation of your design ('did you protect shared state?'). Weak candidates sprinkle `synchronized` on every method. Strong candidates identify **what is shared and mutable**, state the **invariant**, and pick a tool that protects exactly that, with a sentence on its cost." },
        { t: 'callout', kind: 'interview', title: '30-second answer: how do you make this thread-safe?', text: "'First I identify the shared mutable state and the invariant, for example no two active bookings overlap in a room. The check and the update must be atomic, so I put them in one critical section guarded by a lock per room, which keeps different rooms independent. For a single flag or counter I would use compare-and-set instead of a lock. Where I can, I make objects immutable so they need no locking, and for work queues I use a BlockingQueue. If I lock multiple entities I acquire locks in a fixed order to avoid deadlock. This protects a single JVM; across instances I would rely on a database constraint or distributed lock.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: what causes deadlock and how do you prevent it?', text: "'Deadlock needs four conditions together: mutual exclusion, hold and wait, no preemption and circular wait. I break circular wait by always acquiring locks in a global order, such as lowest account id first. Alternatively I use tryLock with a timeout and back off, which breaks hold-and-wait. I keep critical sections short and never call external code while holding a lock. In production I diagnose with a thread dump.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'synchronized versus ReentrantLock?' (tryLock, timeout, fairness, multiple conditions versus simplicity.)",
          "'Why is volatile not enough for count++?' (Visibility without atomicity; read-modify-write is three steps.)",
          "'Is ConcurrentHashMap fully safe? Show a bug.' (Check-then-act with containsKey then put; use putIfAbsent, compute, merge.)",
          "'How would you implement a thread-safe LRU cache?' (Lock around map plus linked list, or a LinkedHashMap in access order wrapped with a lock; see [[lld-lru-cache]].)",
          "'What happens to your design across several servers?' (Local locks do not span processes; DB constraints, optimistic locking, distributed locks.)",
          "'How do you test concurrent code?' (Stress tests with many threads, latches to align starts, invariants checked at the end, review of lock discipline.)",
          "'Why double-checked locking needs volatile?' (See [[patterns-creational]].)"
        ] },
        { t: 'p', text: "Practise the pivot: finish the functional design first, then say 'now let me address concurrency' and walk through shared state, invariant, tool. See where it lands in the time budget in [[lld-interview-framework]], and apply it end to end in [[lld-parking-lot]], [[lld-bookmyshow]], [[lld-lru-cache]] and [[lld-rate-limiter]]." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**synchronized on writes only.** Readers must also synchronise (or use volatile or atomics) or they may see stale or half-updated data.",
          "**Check-then-act across two thread-safe calls.** `if (!map.containsKey(k)) map.put(k, v)` is a race even on ConcurrentHashMap. Use `putIfAbsent` or `computeIfAbsent`.",
          "**Locking on the wrong object.** Different lock objects for the same data protect nothing; locking a boxed `Integer` or `String` literal is shared by unrelated code.",
          "**Forgetting `unlock()` in finally.** One exception and the lock is held forever, hanging the system.",
          "**Calling foreign code under a lock.** Listeners, callbacks and network calls inside a critical section cause deadlocks and long stalls.",
          "**Inconsistent lock ordering.** Two code paths lock A then B and B then A. Document and enforce one order.",
          "**Swallowing InterruptedException.** Breaks shutdown; restore the interrupt flag or propagate.",
          "**Unbounded queues and pools.** Memory grows silently under load; bound the queue and choose a rejection policy.",
          "**Mutable singletons and Spring beans.** Shared by all request threads; keep them stateless or thread-safe.",
          "**Publishing `this` from a constructor.** Registering a listener or starting a thread in a constructor lets another thread see a half-built object.",
          "**Assuming thread-safe means correct.** Each method safe does not make a sequence of methods atomic; reason about the invariant."
        ] }
      ]
    }
  ],
  takeaways: [
    "Races come from compound operations (read-modify-write, check-then-act) interleaving; the three failure classes are atomicity, visibility and liveness.",
    "synchronized is the default lock and also gives visibility; ReentrantLock adds tryLock, timeouts, fairness and multiple conditions, and must be unlocked in finally.",
    "volatile gives visibility and ordering but not atomic compound updates; atomics use compare-and-set for single-variable atomicity without blocking.",
    "ConcurrentHashMap methods are atomic individually; use putIfAbsent, computeIfAbsent and merge instead of check-then-act sequences.",
    "Use ExecutorService for thread reuse and BlockingQueue for producer-consumer with back-pressure; bound queues and shut pools down.",
    "Deadlock needs mutual exclusion, hold-and-wait, no preemption and circular wait; the standard fix is a global lock order, or tryLock with timeout.",
    "Immutability is the cheapest thread safety; combine immutable snapshots with a volatile or AtomicReference to publish updates.",
    "In LLD, find the shared state and its invariant, then pick the lightest tool (per-entity lock, CAS, concurrent method), and note that single-JVM locks do not protect a multi-server deployment."
  ],
  interviewQuestions: [
    { q: 'Two users try to book the same seat at the same moment. How do you ensure only one wins?', level: 'SDE-2', hint: 'Make check-and-update atomic per seat; mention the multi-server case.',
      answer: [
        'The check (is the seat free) and the update (mark booked) must be a single atomic step; otherwise both see free and both book.',
        'Per-seat granularity: a lock per seat or an atomic compareAndSet on the seat state, so different seats never contend.',
        'For a hold-while-paying flow, model held as a state with an expiry and release by timeout.',
        'Across multiple servers use a database guarantee: unique constraint, SELECT FOR UPDATE or optimistic version check, or a distributed lock.'
      ] },
    { q: 'What are the four conditions for deadlock, and how do you prevent it in a money-transfer method?', level: 'SDE-2', hint: 'Break circular wait with lock ordering.',
      answer: [
        'Mutual exclusion, hold and wait, no preemption, circular wait; all four are needed.',
        'transfer(a, b) and transfer(b, a) lock in opposite orders, forming a cycle.',
        'Fix: lock the account with the smaller id first, always; guard from == to.',
        'Alternatives: tryLock with timeout and retry with random back-off; keep critical sections short; diagnose with thread dumps.'
      ] },
    { q: 'Explain volatile versus synchronized versus AtomicInteger. When is each right?', level: 'SDE-2', hint: 'Visibility versus atomicity versus compound invariants.',
      answer: [
        'volatile: visibility and ordering for a single variable, no atomic read-modify-write; use for flags and safe publication of immutable references.',
        'AtomicInteger: lock-free atomic updates of one variable via compare-and-set; counters and IDs.',
        'synchronized or ReentrantLock: mutual exclusion for invariants spanning several variables or check-then-act sequences, and gives visibility.',
        'Atomics do not compose; two atomics updated together need a lock or a single immutable state object.'
      ] },
    { q: 'Design a thread-safe in-memory task queue processed by N workers. What primitives do you use and what can go wrong?', level: 'SDE-2', hint: 'BlockingQueue plus executor; bounding and shutdown.',
      answer: [
        'A bounded BlockingQueue holds tasks; N worker threads (or an ExecutorService) loop on take(); producers put or offer.',
        'Bounded capacity provides back-pressure; choose block, reject or drop when full.',
        'Shutdown: poison pills per worker or interrupt and drain; do not swallow InterruptedException.',
        'Failure modes: unbounded queue memory growth, a task that throws killing a worker, ordering assumptions, tasks that need priority (PriorityBlockingQueue).'
      ] },
    { q: 'Why does `if (!map.containsKey(k)) map.put(k, v)` on a ConcurrentHashMap still have a bug, and how do you fix it?', level: 'SDE-1', hint: 'Individual methods are atomic, sequences are not.',
      answer: [
        'Each call is atomic but another thread can insert between containsKey and put, so one value overwrites the other or work is duplicated.',
        'Use putIfAbsent, computeIfAbsent or merge, which are atomic compound operations.',
        'computeIfAbsent function must be short and must not modify the map.',
        'The general lesson: thread-safe components do not make sequences of calls atomic.'
      ] }
  ],
  quiz: [
    { q: 'A class has `private volatile int hits;` and a method `void record() { hits++; }` called from 8 request threads. Totals are consistently lower than expected. What is the correct explanation and fix?', options: [
      'volatile makes the write visible but hits++ is read-modify-write and not atomic; use AtomicInteger/LongAdder or synchronize',
      'volatile slows threads so some requests are dropped; remove volatile',
      'The JVM caches the value; add more volatile fields',
      'int is too small; use long'
    ], answer: 0, explain: 'Volatile guarantees visibility and ordering of single reads and writes, not atomic compound operations. Two threads can read the same value and both write value+1, losing an increment. AtomicInteger (or LongAdder for heavy write contention) performs the update atomically. Changing the type or adding more volatile does not address the interleaving.' },
    { q: 'Thread 1 runs `transfer(A, B, 10)` and Thread 2 runs `transfer(B, A, 20)`, each locking `from` then `to`. The application occasionally hangs with both threads blocked. Which change removes the hang with the least cost?', options: [
      'Make transfer a static synchronized method so every transfer in the bank takes one global lock',
      'Always acquire the two account locks in a fixed order, for example by ascending account id',
      'Add Thread.sleep(100) before the second lock',
      'Replace synchronized with volatile fields'
    ], answer: 1, explain: 'The hang is a circular wait: each thread holds one lock and wants the other. A global lock order eliminates the cycle while keeping transfers between unrelated accounts concurrent. A single global lock also works but serialises everything; sleep only makes the hang less frequent; volatile does not provide mutual exclusion.' },
    { q: 'A ticket service uses `ConcurrentHashMap<String, Seat>`. Code does `Seat s = map.get(id); if (s == null) { s = new Seat(id); map.put(id, s); }`. Two threads occasionally end up using different Seat objects for the same id. What is the fix?', options: [
      'Declare the map volatile',
      'Wrap the map with Collections.synchronizedMap',
      'Use `map.computeIfAbsent(id, Seat::new)`',
      'Use HashMap instead; it is faster'
    ], answer: 2, explain: 'The get-then-put sequence is a check-then-act race even though each call is thread-safe. computeIfAbsent performs the lookup and insert atomically per key. A volatile map reference does not affect operations on its contents, and a synchronized wrapper would still leave the two calls separate.' },
    { q: 'Your logging component handles request threads that can produce 5,000 log lines per second while the file writer manages 1,000. You use an unbounded `LinkedBlockingQueue`. What happens, and what is the better design?', options: [
      'The writer speeds up automatically',
      'Producers block immediately, slowing requests',
      'Lines are dropped silently by the queue',
      'The queue grows without limit until memory is exhausted; use a bounded queue and a policy (block, drop oldest or count drops)'
    ], answer: 3, explain: 'An unbounded queue hides a throughput mismatch until the heap fills. A bounded queue gives back-pressure and forces an explicit decision about what to do under overload. LinkedBlockingQueue does not drop or block by default when unbounded.' },
    { q: 'A cache is read about 1,000 times for every write and each read is a quick `HashMap.get`. Which is the most appropriate approach?', options: [
      'A ReentrantReadWriteLock around a HashMap, or simply a ConcurrentHashMap, chosen after considering simplicity and contention',
      'synchronized on every method, since it is simplest and always fastest',
      'No synchronization, because reads dominate',
      'Make the HashMap volatile'
    ], answer: 0, explain: 'Read-heavy workloads suit shared read locks or a concurrent map; ConcurrentHashMap is often simpler and faster than a read-write lock for plain key-value access. No synchronization is unsafe when any writer exists, and volatile on the reference does not make HashMap operations safe.' },
    { q: 'Which of the following correctly describes a requirement for deadlock to occur?', options: [
      'Only mutual exclusion and a timeout',
      'At least three threads and fair locks',
      'Mutual exclusion, hold-and-wait, no preemption and circular wait must all hold simultaneously',
      'Using volatile fields in more than one class'
    ], answer: 2, explain: 'These are the Coffman conditions. Removing any one prevents deadlock: lock ordering removes circular wait, tryLock with timeout removes hold-and-wait or no preemption. Two threads are enough for a deadlock and fairness is unrelated.' }
  ],
  flashcards: [
    { front: 'Race condition', back: 'Incorrect behaviour that depends on the interleaving of threads, typically from read-modify-write or check-then-act on shared mutable state.' },
    { front: 'What does thread-safe mean?', back: 'The class behaves correctly under any interleaving of concurrent calls without callers adding synchronisation.' },
    { front: 'synchronized guarantees', back: 'Mutual exclusion on the monitor plus visibility: writes before release are visible to the next acquirer of the same monitor.' },
    { front: 'ReentrantLock extras over synchronized', back: 'tryLock, timed tryLock, interruptible lock, fairness option, multiple Conditions; must unlock in finally.' },
    { front: 'volatile guarantees and limits', back: 'Visibility and ordering of reads and writes to that variable. Does not make count++ atomic.' },
    { front: 'Compare-and-set', back: 'Atomically set a value only if it equals the expected one, returning success. Basis of atomic classes and lock-free retry loops.' },
    { front: 'ConcurrentHashMap compound methods', back: 'putIfAbsent, computeIfAbsent, computeIfPresent, merge are atomic per key; separate get-then-put sequences are not.' },
    { front: 'Four deadlock conditions', back: 'Mutual exclusion, hold and wait, no preemption, circular wait. Break one to prevent deadlock.' },
    { front: 'Standard deadlock fix for locking two entities', back: 'Acquire locks in a global order (for example ascending id), or tryLock with timeout and back off.' },
    { front: 'BlockingQueue semantics', back: 'put blocks when full, take blocks when empty; bounded queues give back-pressure; offer and poll are non-blocking variants.' },
    { front: 'Why immutability helps', back: 'No state can change after construction, so any number of threads can share the object with no locking or visibility concern.' },
    { front: 'Single-JVM locks versus multiple servers', back: 'synchronized and ReentrantLock only protect within one process; across instances use database constraints, optimistic versioning or distributed locks.' }
  ],
  resources: [
    { title: 'Refactoring.Guru: Singleton (thread-safe implementation)', url: 'https://refactoring.guru/design-patterns/singleton', type: 'article', author: 'Refactoring.Guru', why: 'A concrete applied case of locking and double-checked initialisation in Java.', free: true },
    { title: 'Oracle Java Tutorials: Concurrency', url: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/', type: 'docs', author: 'Oracle', why: 'Official walk-through of threads, synchronization, liveness, immutable objects and high-level concurrency utilities.', free: true },
    { title: 'java.util.concurrent package summary', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/package-summary.html', type: 'docs', author: 'Oracle', why: 'Reference for executors, queues, concurrent collections and atomics with the memory consistency guarantees.', free: true },
    { title: 'Java Concurrency in Practice', url: 'https://jcip.net/', type: 'book', author: 'Brian Goetz, Tim Peierls et al.', why: 'The standard text on thread safety, the Java memory model, safe publication and designing concurrent classes.', free: false },
  ]
});
