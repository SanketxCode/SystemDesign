SDH.addTopic({
  id: 'lld-circuit-breaker',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Circuit Breaker',
  subtitle: 'Three states, one atomic reference, an injectable clock: a library that stops calling a sick dependency, probes it gently, and publishes every decision.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'circuit-breaker', 'resilience', 'state-pattern', 'observer', 'strategy-pattern', 'bulkhead', 'thread-safety', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'circuit-breaker-bulkhead'],
  related: ['patterns-behavioral', 'concurrency-basics', 'retries-backoff-jitter', 'timeouts-load-shedding', 'lld-rate-limiter', 'observability', 'failure-modes-spof', 'api-gateway'],
  summary: 'Design an in-process circuit breaker library that wraps a remote call, opens after a run of failures or a high failure rate, stays open for a cool-down, then lets a few trial calls decide whether to close. Transitions use the State pattern with a single compare-and-set, listeners (Observer) publish events and metrics, a Clock abstraction lets tests run without sleeping, and a per-dependency registry adds a bulkhead.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a circuit breaker** as a reusable library. A service wraps each remote call, for example `breaker.call(() -> paymentClient.charge(order))`. When the payment service is down or crawling, the breaker notices, stops sending traffic for a while, and answers callers immediately (an error or a fallback value) instead of letting every thread sit in a timeout. After a cool-down it lets a few real calls through to find out whether the dependency recovered." },
        { t: 'p', text: "The reason the pattern exists is described in [[circuit-breaker-bulkhead]]: a slow dependency holds threads, connections and memory in every caller, and the damage spreads upstream until a failure in one corner becomes an outage everywhere. [Martin Fowler's write-up](https://martinfowler.com/bliki/CircuitBreaker.html) gives the essential mechanism: the breaker wraps the protected call, counts failures, and once they reach a threshold it trips so that further calls fail without the protected call being made. This topic is the **class design**: how the three states are modelled, how a failure threshold is turned into a decision, how the library stays correct when hundreds of threads hit it at once, and how tests avoid sleeping." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Can you model the three states cleanly (State pattern, not a pile of ifs), keep the transition atomic under contention, and separate what varies: the trip rule, the failure definition, the time source and the observers? The concurrency follow-up (many threads trip it at the same moment) is where most candidates lose the round." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "What opens the circuit: a number of failures in a row, or a failure percentage over recent calls? (Support both behind one interface.)",
          "What is a failure: any exception, only timeouts and connection errors, or also HTTP 5xx? Do business errors such as 'insufficient funds' count? (Make it a pluggable classifier; default to counting only infrastructure-type errors.)",
          "What happens to a rejected call: throw, or return a fallback? (Both: a `call` that throws and an `execute` that takes a fallback.)",
          "How long does it stay open, and how many trial calls in HALF_OPEN? (Both configurable; every trial must succeed to close.)",
          "One breaker or many? (One per dependency, held in a registry, so a sick payments service does not block search.)",
          "Is state shared across service instances? (No: each process keeps its own view. Discuss sharing at the end.)",
          "How do operators see it? (Listeners for transitions, rejections and call outcomes, plus counters.)",
          "How are tests written? (An injected clock; no `Thread.sleep` anywhere in tests.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "States `CLOSED` (calls flow, outcomes are recorded), `OPEN` (calls rejected immediately) and `HALF_OPEN` (a limited number of trial calls).",
          "CLOSED to OPEN when the trip policy says so: N consecutive failures, or failure percentage over a count-based sliding window with a minimum number of calls.",
          "OPEN to HALF_OPEN after a configurable cool-down. HALF_OPEN to CLOSED when all trial calls succeed; HALF_OPEN to OPEN as soon as one fails.",
          "Optional fallback invoked when the call is rejected or fails.",
          "Listeners are told about transitions, call outcomes and rejections; a metrics listener keeps counters.",
          "Per-dependency breakers and a concurrency cap (bulkhead) per dependency."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "The check sits on the hot path of every outbound call: no global lock, no allocation beyond what is needed, and the lock is never held while the protected call runs.",
          "Exactly one thread performs and announces each transition, however many race.",
          "Deterministic tests through an injected `Clock`.",
          "A broken listener or a slow listener must not break the call path (note in follow-ups)."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Cross-process shared state, slow-call-rate tripping, time-based windows, manual force-open and a background timer thread. All are extensions discussed below."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['circuit breaker', '`CircuitBreaker`', 'The facade callers use: `call`, `execute`, `state`. Owns the current phase.'],
          ['closed / open / half-open', '`State` enum plus `Phase` objects', 'The enum is the public vocabulary; each phase object holds the counters and rules of one state (State pattern).'],
          ['"open after 5 in a row" or "50 percent of the last 20"', '`TripPolicy` and `Window`', 'Strategy: how CLOSED turns outcomes into a trip decision. A fresh `Window` per CLOSED period so old data cannot leak in.'],
          ['what counts as failure', '`Function<Throwable, Outcome>`', 'Classifier returning SUCCESS, FAILURE or IGNORE.'],
          ['configuration', '`Config` record', 'Policy, cool-down, trial-call count, classifier. Immutable, so safe to share.'],
          ['notify operators', '`BreakerListener`, `Metrics`', 'Observer. Metrics is one listener among others.'],
          ['time', '`Clock`, `ManualClock`', 'Injected, so a test advances five seconds in one line.'],
          ['rejected call', '`CircuitOpenException`', 'Unchecked, distinct type so callers and retry logic can recognise it.'],
          ['one breaker per dependency', '`DependencyGuard`', 'Registry with `computeIfAbsent`, plus a bulkhead per dependency.'],
          ['cap concurrent calls', '`Bulkhead`', 'A semaphore; rejection throws `BulkheadFullException`.']
        ], caption: 'Entities and the reason each exists.' },
        { t: 'p', text: "A relationship worth saying aloud: the breaker **has-a** current phase, and a phase **creates** the next phase on a transition. The breaker never inspects the enum to decide behaviour; it asks the phase." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Callers see the breaker. The breaker holds one phase in an AtomicReference; the trip rule, classifier, clock and listeners are all injected.', nodes: [
          { id: 'app', label: 'Caller', kind: 'client' },
          { id: 'guard', label: 'DependencyGuard', kind: 'service', sub: 'registry + bulkhead' },
          { id: 'cb', label: 'CircuitBreaker', kind: 'service', sub: 'AtomicReference<Phase>' },
          { id: 'ph', label: 'Phase', kind: 'service', sub: 'Closed / Open / HalfOpen' },
          { id: 'tp', label: 'TripPolicy', kind: 'service', sub: 'creates Window' },
          { id: 'cfg', label: 'Config', kind: 'storage', sub: 'policy, cool-down, trials' },
          { id: 'clk', label: 'Clock', kind: 'external' },
          { id: 'lis', label: 'BreakerListener', kind: 'queue', sub: 'Metrics, logs, alerts' },
          { id: 'bh', label: 'Bulkhead', kind: 'worker', sub: 'Semaphore' }
        ], edges: [
          { from: 'app', to: 'guard', label: 'call(dep, action)' },
          { from: 'guard', to: 'cb', label: 'one per dependency' },
          { from: 'guard', to: 'bh', label: 'one per dependency' },
          { from: 'cb', to: 'ph', label: 'delegates, CAS to switch' },
          { from: 'ph', to: 'tp', label: 'Closed asks for a Window', dashed: true },
          { from: 'cb', to: 'cfg', label: 'reads' },
          { from: 'cb', to: 'clk', label: 'now()', dashed: true },
          { from: 'cb', to: 'lis', label: 'publishes events' }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'The transitions. Every arrow is a single compare-and-set on the breaker reference.', nodes: [
          { id: 'c', label: 'CLOSED', kind: 'service', sub: 'record outcomes' },
          { id: 'o', label: 'OPEN', kind: 'cache', sub: 'reject, wait for cool-down' },
          { id: 'h', label: 'HALF_OPEN', kind: 'worker', sub: 'n trial calls' }
        ], edges: [
          { from: 'c', to: 'o', label: 'policy says trip' },
          { from: 'o', to: 'h', label: 'cool-down elapsed' },
          { from: 'h', to: 'c', label: 'all trials succeed' },
          { from: 'h', to: 'o', label: 'any trial fails' }
        ] },
        { t: 'viz', id: 'circuit-breaker', caption: 'Drive failures into the dependency and watch the breaker open, wait, probe and close.' },
        { t: 'p', text: "Dependencies point inward. `CircuitBreaker` knows the `Window` interface, not `ConsecutiveFailures`; it knows `Clock`, not `System.nanoTime`. The three phase classes are private inner classes: callers cannot construct a phase or move the breaker into a state the rules forbid." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['State ([[patterns-behavioral]])', '`Closed`, `Open`, `HalfOpen` phases', 'Each state has different rules for admitting a call and reacting to a result, and owns different data (a window, a cool-down start, a permit counter). Transitions are creating the next phase object.', 'One class with an enum field and `switch` in every method, with every counter always present and half of them meaningless.'],
          ['Strategy', '`TripPolicy` / `Window`', 'Consecutive failures and failure rate differ only in how outcomes become a trip decision.', 'A boolean flag `useRate` and two code paths inside CLOSED.'],
          ['Observer', '`BreakerListener`, `Metrics`', 'Logging, metrics and alerting should not be wired into the breaker. New consumers need no breaker change.', 'The breaker calling a logger and a metrics client directly.'],
          ['Dependency injection', '`Clock`, `Config`, listeners', 'Tests advance time instantly and swap policies per dependency.', 'Static `System.currentTimeMillis()` and constants.'],
          ['Registry', '`DependencyGuard`', 'One breaker and one bulkhead per dependency, created lazily and atomically.', 'One global breaker: a sick dependency would block healthy ones.'],
          ['Decorator-like wrapping', '`breaker.call(() -> bulkhead.call(action))`', 'Cross-cutting protections compose around the real call.', 'Baking the bulkhead into the breaker.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'callout', kind: 'tip', title: 'The detail that makes State work under threads', text: "Each phase instance carries its **own** counters. A transition does not reset shared fields; it installs a brand-new phase object. A thread that still holds the old phase can finish and report its late result, and that report lands on an object no longer installed, so it changes nothing. This removes a whole class of reset-versus-update races." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Single file `Main.java`, compiled with `javac` and run; the blocks below are concatenated in order. There is no global lock: CLOSED uses one atomic counter or a tiny private ring buffer, HALF_OPEN uses a CAS loop on a permit counter, and the state itself is one `AtomicReference`." },
        { t: 'code', lang: 'java', caption: '1. Vocabulary: states, outcomes, clock, exceptions, listeners and metrics.', code: `import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Function;

enum State { CLOSED, OPEN, HALF_OPEN }

enum Outcome { SUCCESS, FAILURE, IGNORE }

/** Time source. Tests inject ManualClock so nothing ever sleeps. */
interface Clock { long millis(); }

final class ManualClock implements Clock {
    private final AtomicLong now = new AtomicLong();
    public long millis() { return now.get(); }
    void advance(long ms) { now.addAndGet(ms); }
}

final class CircuitOpenException extends RuntimeException {
    CircuitOpenException(String name, State state) { super("circuit '" + name + "' is " + state); }
}

final class BulkheadFullException extends RuntimeException {
    BulkheadFullException(String name) { super("bulkhead '" + name + "' is full"); }
}

/** A caller mistake or business rule, not evidence that the dependency is sick. */
final class BusinessException extends Exception {
    BusinessException(String m) { super(m); }
}

/** Observer: the breaker publishes events, listeners decide what to do with them. */
interface BreakerListener {
    default void onTransition(String name, State from, State to) {}
    default void onCall(String name, Outcome outcome) {}
    default void onRejected(String name) {}
}

/** Metrics are just one more listener. LongAdder keeps hot counters cheap under contention. */
final class Metrics implements BreakerListener {
    final LongAdder success = new LongAdder(), failure = new LongAdder(),
                    ignored = new LongAdder(), rejected = new LongAdder(), transitions = new LongAdder();
    public void onCall(String n, Outcome o) {
        (o == Outcome.SUCCESS ? success : o == Outcome.FAILURE ? failure : ignored).increment();
    }
    public void onRejected(String n) { rejected.increment(); }
    public void onTransition(String n, State f, State t) { transitions.increment(); }
    public String toString() {
        return "ok=" + success + " fail=" + failure + " ignored=" + ignored
             + " rejected=" + rejected + " transitions=" + transitions;
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Trip policies (Strategy) and configuration.', code: `/** One CLOSED period's bookkeeping. record() returns true when the circuit should open. */
interface Window { boolean record(boolean success); }

/** Strategy: how a CLOSED breaker decides to trip. A fresh Window is made for each CLOSED period. */
interface TripPolicy { Window newWindow(); }

/** Variant 1: open after N failures in a row. Lock-free, one atomic counter. */
final class ConsecutiveFailures implements TripPolicy {
    private final int threshold;
    ConsecutiveFailures(int threshold) { this.threshold = threshold; }
    public Window newWindow() {
        AtomicInteger streak = new AtomicInteger();
        return success -> {
            if (success) { streak.set(0); return false; }
            return streak.incrementAndGet() >= threshold;
        };
    }
}

/** Variant 2: open when failures reach a percentage of the last size calls (count-based sliding window). */
final class FailureRate implements TripPolicy {
    private final int size, minCalls, percent;
    FailureRate(int size, int minCalls, int percent) {
        this.size = size; this.minCalls = minCalls; this.percent = percent;
    }
    public Window newWindow() {
        return new Window() {
            private final boolean[] failed = new boolean[size];   // ring buffer of the last size outcomes
            private int next, filled, failures;
            public synchronized boolean record(boolean success) {  // short lock, private to one CLOSED period
                if (filled == size && failed[next]) failures--;    // the oldest outcome falls out of the window
                failed[next] = !success;
                if (!success) failures++;
                next = (next + 1) % size;
                if (filled < size) filled++;
                return filled >= minCalls && failures * 100 >= percent * filled;
            }
        };
    }
}

record Config(TripPolicy policy, long openMillis, int halfOpenCalls, Function<Throwable, Outcome> classifier) {
    /** Business errors and bulkhead rejections say nothing about the dependency's health. */
    static Outcome byType(Throwable t) {
        return (t instanceof BusinessException || t instanceof BulkheadFullException)
                ? Outcome.IGNORE : Outcome.FAILURE;
    }
    static Config of(TripPolicy policy, long openMillis, int halfOpenCalls) {
        return new Config(policy, openMillis, halfOpenCalls, Config::byType);
    }
}` },
        { t: 'code', lang: 'java', caption: '3. The breaker and its three phases (State pattern).', code: `final class CircuitBreaker {
    /** State pattern: each phase object is one state, with its own counters. */
    private abstract class Phase {
        abstract State kind();
        boolean tryAcquire() { return true; }
        void release() {}                                   // give back an admission that produced no verdict
        abstract Phase onResult(boolean success);           // the next phase, or null to stay put
    }

    private final class Closed extends Phase {
        private final Window window = config.policy().newWindow();
        State kind() { return State.CLOSED; }
        Phase onResult(boolean success) { return window.record(success) ? new Open(clock.millis()) : null; }
    }

    private final class Open extends Phase {
        private final long openedAt;
        Open(long openedAt) { this.openedAt = openedAt; }
        State kind() { return State.OPEN; }
        boolean tryAcquire() { return false; }
        Phase onResult(boolean success) { return null; }    // late results of calls admitted earlier are stale
        boolean cooledDown() { return clock.millis() - openedAt >= config.openMillis(); }
    }

    private final class HalfOpen extends Phase {
        private final AtomicInteger permits = new AtomicInteger(config.halfOpenCalls());
        private final AtomicInteger successes = new AtomicInteger();
        State kind() { return State.HALF_OPEN; }
        boolean tryAcquire() {                               // take a permit without ever going below zero
            for (;;) {
                int p = permits.get();
                if (p == 0) return false;
                if (permits.compareAndSet(p, p - 1)) return true;
            }
        }
        void release() { permits.incrementAndGet(); }
        Phase onResult(boolean success) {
            if (!success) return new Open(clock.millis());   // one bad trial call re-opens at once
            return successes.incrementAndGet() == config.halfOpenCalls() ? new Closed() : null;
        }
    }

    private final String name;
    private final Config config;
    private final Clock clock;
    private final List<BreakerListener> listeners = new CopyOnWriteArrayList<>();
    private final AtomicReference<Phase> phase;

    CircuitBreaker(String name, Config config, Clock clock, List<BreakerListener> shared) {
        this.name = name; this.config = config; this.clock = clock;
        this.listeners.addAll(shared);
        this.phase = new AtomicReference<>(new Closed());
    }

    void addListener(BreakerListener l) { listeners.add(l); }
    State state() { return current().kind(); }

    <T> T call(Callable<T> action) throws Exception {
        Phase p = current();
        if (!p.tryAcquire()) {
            for (BreakerListener l : listeners) l.onRejected(name);
            throw new CircuitOpenException(name, p.kind());
        }
        T result;
        try {
            result = action.call();
        } catch (Exception e) {
            settle(p, config.classifier().apply(e));
            throw e;
        } catch (Error e) {
            p.release();                                     // do not leak a trial permit on OutOfMemoryError etc.
            throw e;
        }
        settle(p, Outcome.SUCCESS);
        return result;
    }

    /** Fallback receives the cause: CircuitOpenException when short-circuited, else what the call threw. */
    <T> T execute(Callable<T> action, Function<Throwable, T> fallback) {
        try { return call(action); } catch (Exception e) { return fallback.apply(e); }
    }

    private Phase current() {
        Phase p = phase.get();
        if (p instanceof CircuitBreaker.Open o && o.cooledDown()) {   // lazy OPEN -> HALF_OPEN, no timer thread
            transition(o, new HalfOpen());
            p = phase.get();
        }
        return p;
    }

    private void settle(Phase p, Outcome outcome) {
        for (BreakerListener l : listeners) l.onCall(name, outcome);
        if (outcome == Outcome.IGNORE) { p.release(); return; }
        Phase next = p.onResult(outcome == Outcome.SUCCESS);
        if (next != null) transition(p, next);
    }

    /** The only place state changes. Exactly one racing thread wins the CAS and publishes the event. */
    private boolean transition(Phase from, Phase to) {
        if (!phase.compareAndSet(from, to)) return false;
        for (BreakerListener l : listeners) l.onTransition(name, from.kind(), to.kind());
        return true;
    }
}` },
        { t: 'code', lang: 'java', caption: '4. Bulkhead and the per-dependency registry.', code: `/** Bulkhead: a fixed number of concurrent slots per dependency. */
final class Bulkhead {
    private final String name;
    private final Semaphore slots;
    Bulkhead(String name, int maxConcurrent) { this.name = name; this.slots = new Semaphore(maxConcurrent); }
    <T> T call(Callable<T> action) throws Exception {
        if (!slots.tryAcquire()) throw new BulkheadFullException(name);
        try { return action.call(); } finally { slots.release(); }
    }
}

/** One breaker and one bulkhead per dependency, created lazily and atomically. */
final class DependencyGuard {
    private final ConcurrentHashMap<String, CircuitBreaker> breakers = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Bulkhead> bulkheads = new ConcurrentHashMap<>();
    private final Function<String, Config> configFor;
    private final Clock clock;
    private final List<BreakerListener> shared;
    private final int bulkheadSize;

    DependencyGuard(Function<String, Config> configFor, Clock clock, int bulkheadSize, List<BreakerListener> shared) {
        this.configFor = configFor; this.clock = clock; this.bulkheadSize = bulkheadSize; this.shared = shared;
    }
    CircuitBreaker breaker(String dep) {
        return breakers.computeIfAbsent(dep, d -> new CircuitBreaker(d, configFor.apply(d), clock, shared));
    }
    <T> T call(String dep, Callable<T> action) throws Exception {
        Bulkhead b = bulkheads.computeIfAbsent(dep, d -> new Bulkhead(d, bulkheadSize));
        return breaker(dep).call(() -> b.call(action));      // breaker outside, bulkhead inside
    }
}` },
        { t: 'code', lang: 'java', caption: '5. Driver: every flow, with a ManualClock, and the multithreaded cases.', code: `public class Main {
    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        System.out.println("ok   " + what);
    }
    static String boom() throws Exception { throw new TimeoutException("slow"); }

    public static void main(String[] args) throws Exception {
        // 1. Consecutive failures trip, fallback serves, cool-down, trial calls close it.
        ManualClock clock = new ManualClock();
        Metrics metrics = new Metrics();
        List<String> events = new CopyOnWriteArrayList<>();
        BreakerListener log = new BreakerListener() {
            public void onTransition(String n, State f, State t) { events.add(f + "->" + t); }
        };
        CircuitBreaker cb = new CircuitBreaker("pay", Config.of(new ConsecutiveFailures(3), 5_000, 2),
                clock, List.of(metrics, log));
        for (int i = 0; i < 3; i++) cb.execute(Main::boom, t -> "cached");
        check(cb.state() == State.OPEN, "3 consecutive failures open the circuit");
        check("cached".equals(cb.execute(() -> "live", t -> "cached")), "open circuit serves the fallback");
        check(metrics.rejected.sum() == 1, "rejected call counted, remote never invoked");
        clock.advance(4_999);
        check(cb.state() == State.OPEN, "still open 1 ms before the cool-down ends");
        clock.advance(1);
        check(cb.state() == State.HALF_OPEN, "cool-down over: HALF_OPEN without any sleep");
        cb.call(() -> "t1");
        check(cb.state() == State.HALF_OPEN, "one of two trial successes is not enough");
        cb.call(() -> "t2");
        check(cb.state() == State.CLOSED, "two trial successes close the circuit");

        // 2. A failed trial call re-opens immediately and restarts the cool-down.
        for (int i = 0; i < 3; i++) cb.execute(Main::boom, t -> "x");
        clock.advance(5_000);
        cb.execute(Main::boom, t -> "x");
        check(cb.state() == State.OPEN, "failed trial re-opens");
        check(events.toString().equals("[CLOSED->OPEN, OPEN->HALF_OPEN, HALF_OPEN->CLOSED, CLOSED->OPEN, OPEN->HALF_OPEN, HALF_OPEN->OPEN]"),
                "listener saw every transition: " + events);

        // 3. Failure-rate window: 50 percent of the last 4 calls, at least 4 calls.
        CircuitBreaker rate = new CircuitBreaker("search", Config.of(new FailureRate(4, 4, 50), 1_000, 1),
                clock, List.of());
        rate.execute(() -> "a", t -> "x");
        rate.execute(Main::boom, t -> "x");
        rate.execute(() -> "b", t -> "x");
        check(rate.state() == State.CLOSED, "below minimum calls the rate is not evaluated");
        rate.execute(Main::boom, t -> "x");
        check(rate.state() == State.OPEN, "2 of 4 failed = 50 percent, opens");

        // 4. Business errors neither trip the breaker nor count as health.
        CircuitBreaker biz = new CircuitBreaker("users", Config.of(new ConsecutiveFailures(2), 1_000, 1),
                clock, List.of(metrics));
        for (int i = 0; i < 5; i++) {
            try { biz.call(() -> { throw new BusinessException("insufficient funds"); }); } catch (BusinessException ignored) { }
        }
        check(biz.state() == State.CLOSED, "five business errors leave the circuit closed");

        // 5. Race: 64 threads all fail at once; exactly one wins the CLOSED -> OPEN transition.
        Metrics raceMetrics = new Metrics();
        CircuitBreaker race = new CircuitBreaker("race", Config.of(new ConsecutiveFailures(5), 60_000, 1),
                clock, List.of(raceMetrics));
        ExecutorService pool = Executors.newFixedThreadPool(64);
        CountDownLatch go = new CountDownLatch(1), done = new CountDownLatch(64);
        for (int i = 0; i < 64; i++) pool.submit(() -> {
            try { go.await(); race.call(() -> { throw new IOException("down"); }); }
            catch (Exception expected) { } finally { done.countDown(); }
        });
        go.countDown(); done.await();
        check(race.state() == State.OPEN && raceMetrics.transitions.sum() == 1, "64 racing failures, one transition: " + raceMetrics);
        check(raceMetrics.failure.sum() + raceMetrics.rejected.sum() == 64, "every call is either a failure or a rejection");

        // 6. HALF_OPEN admits exactly halfOpenCalls concurrent trials; the rest are rejected.
        CountDownLatch rejected = new CountDownLatch(17), release = new CountDownLatch(1);
        AtomicInteger admitted = new AtomicInteger();
        BreakerListener countRejects = new BreakerListener() { public void onRejected(String n) { rejected.countDown(); } };
        CircuitBreaker half = new CircuitBreaker("half", Config.of(new ConsecutiveFailures(1), 1_000, 3),
                clock, List.of(countRejects));
        half.execute(Main::boom, t -> "x");
        clock.advance(1_000);
        CountDownLatch finished = new CountDownLatch(20);
        for (int i = 0; i < 20; i++) pool.submit(() -> {
            try { half.call(() -> { admitted.incrementAndGet(); release.await(); return "ok"; }); }
            catch (Exception expected) { } finally { finished.countDown(); }
        });
        rejected.await();
        check(admitted.get() == 3, "3 of 20 concurrent callers got a trial slot");
        release.countDown(); finished.await();
        check(half.state() == State.CLOSED, "the 3 trial successes closed it");

        // 7. Per-dependency isolation and the bulkhead.
        DependencyGuard guard = new DependencyGuard(d -> Config.of(new ConsecutiveFailures(2), 1_000, 1), clock, 2, List.of());
        for (int i = 0; i < 2; i++) guard.breaker("payments").execute(Main::boom, t -> "x");
        check(guard.breaker("payments").state() == State.OPEN && guard.breaker("search").state() == State.CLOSED,
                "payments open, search unaffected");
        CountDownLatch full = new CountDownLatch(4), hold = new CountDownLatch(1), fin = new CountDownLatch(6);
        AtomicInteger inside = new AtomicInteger(), turnedAway = new AtomicInteger();
        for (int i = 0; i < 6; i++) pool.submit(() -> {
            try { guard.call("search", () -> { inside.incrementAndGet(); hold.await(); return 1; }); }
            catch (BulkheadFullException e) { turnedAway.incrementAndGet(); full.countDown(); }
            catch (Exception e) { } finally { fin.countDown(); }
        });
        full.await();
        check(inside.get() == 2 && turnedAway.get() == 4, "bulkhead of 2: 2 inside, 4 turned away");
        hold.countDown(); fin.await();
        check(guard.breaker("search").state() == State.CLOSED, "bulkhead rejections did not trip the breaker");
        pool.shutdown();
        check(pool.awaitTermination(5, TimeUnit.SECONDS), "pool drained");
        System.out.println("metrics: " + metrics);
    }
}` },
        { t: 'p', text: "Output of the run (abridged): the race case prints `64 racing failures, one transition: ok=0 fail=6 ignored=0 rejected=58 transitions=1`. Six calls failed rather than five because a few threads had already been admitted before the fifth failure tripped the circuit; their late results hit the old phase and were harmlessly counted. The count of failures plus rejections is always 64, and the transition count is always exactly one." },
        { t: 'callout', kind: 'note', title: 'Why OPEN to HALF_OPEN happens lazily', text: "`current()` checks the cool-down whenever a call arrives, so no timer thread exists and tests need no scheduler. The cost: a breaker nobody calls stays OPEN in a status page until the next call. [Resilience4j](https://resilience4j.readme.io/docs/circuitbreaker) exposes the same choice as a setting: automatic transition uses a background thread, otherwise the transition happens only when a call is made." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'Tripping, rejecting, and recovering through HALF_OPEN (threshold 3, cool-down 5 s, 2 trial calls).', actors: [
          { id: 'a', label: 'Caller' }, { id: 'cb', label: 'CircuitBreaker' }, { id: 'p', label: 'Phase' }, { id: 'd', label: 'Dependency' }, { id: 'l', label: 'Listeners' }
        ], steps: [
          { from: 'a', to: 'cb', text: 'call() x3, each fails' },
          { from: 'cb', to: 'd', text: 'invoke action', note: 'CLOSED admits everything' },
          { from: 'd', to: 'cb', text: 'TimeoutException', dashed: true },
          { from: 'cb', to: 'p', text: 'onResult(false)', note: 'third failure: policy says trip' },
          { from: 'cb', to: 'cb', text: 'CAS Closed to Open', note: 'one winner' },
          { from: 'cb', to: 'l', text: 'onTransition(CLOSED, OPEN)' },
          { from: 'a', to: 'cb', text: 'call()' },
          { from: 'cb', to: 'a', text: 'CircuitOpenException or fallback', dashed: true, note: 'dependency never touched' },
          { from: 'a', to: 'cb', text: 'call() after 5 s', note: 'clock.advance(5000) in tests' },
          { from: 'cb', to: 'cb', text: 'CAS Open to HalfOpen', note: 'lazy, inside current()' },
          { from: 'cb', to: 'd', text: 'trial call 1 and 2' },
          { from: 'd', to: 'cb', text: 'success', dashed: true },
          { from: 'cb', to: 'cb', text: 'CAS HalfOpen to Closed', note: 'second success completes the trial' },
          { from: 'cb', to: 'l', text: 'onTransition(HALF_OPEN, CLOSED)' }
        ] },
        { t: 'sequence', caption: 'A trial call fails: the breaker re-opens at once and the cool-down restarts from now.', actors: [
          { id: 'a', label: 'Caller' }, { id: 'cb', label: 'CircuitBreaker' }, { id: 'h', label: 'HalfOpen' }, { id: 'd', label: 'Dependency' }
        ], steps: [
          { from: 'a', to: 'cb', text: 'call()' },
          { from: 'cb', to: 'h', text: 'tryAcquire()', note: 'permit taken by CAS loop' },
          { from: 'cb', to: 'd', text: 'trial call' },
          { from: 'd', to: 'cb', text: 'IOException', dashed: true },
          { from: 'cb', to: 'h', text: 'onResult(false)' },
          { from: 'h', to: 'cb', text: 'new Open(now)', dashed: true },
          { from: 'cb', to: 'cb', text: 'CAS HalfOpen to Open' },
          { from: 'cb', to: 'a', text: 'rethrow or fallback', dashed: true }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change', 'What you touch', 'What stays closed to modification'], rows: [
          ['Time-based sliding window (last 10 seconds)', 'A new `TripPolicy` whose `Window` buckets outcomes by `clock` time', '`CircuitBreaker`, the phases, listeners'],
          ['Trip on slow calls, not only errors', 'Measure duration in `call`, classify a call over a threshold as FAILURE or a new SLOW outcome', 'Phases and policies that only see success or failure'],
          ['Forced open or disabled mode for operators', 'Two new phase classes (`ForcedOpen`, `Disabled`) and two public methods that CAS into them', 'Existing phases'],
          ['Exponential cool-down for flapping dependencies', 'A cool-down computed from a count held in the previous `Open` phase', 'Callers'],
          ['Alerting', 'A new `BreakerListener`', 'The breaker; the listener list is already open for extension'],
          ['Different failure rules per dependency', 'A different `Config` from the `configFor` function', 'The registry']
        ], caption: 'Open/closed in practice.' },
        { t: 'p', text: "The extension that most often shows up in interviews is the time-based window. It is a pure addition: implement `Window.record` with time buckets, return a different `TripPolicy` from the config function, and nothing else changes. That is the payoff of making the trip rule a strategy created fresh for each CLOSED period." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races and the fixes',
      blocks: [
        { t: 'p', text: "The breaker is called from many request threads and must stay cheap. The rule that guides every decision below: **never hold a lock while the protected call runs**, and keep each shared structure as small as possible. For general background see [[concurrency-basics]]." },
        { t: 'table', head: ['Race', 'What goes wrong', 'Fix in this design'], rows: [
          ['Many threads trip at once', "64 threads see the fifth failure. Each 'switches to OPEN', so the open timestamp is overwritten repeatedly, OPEN events are published 64 times, and a naive counter reset can wipe the next period's data.", "Transitions are `AtomicReference.compareAndSet(oldPhase, newPhase)`. Only the thread whose expected value still matches wins, and only the winner publishes the event. The rest see `false` and move on."],
          ['Check-then-act on OPEN to HALF_OPEN', "Two threads both notice the cool-down has passed and both start a half-open period; the trial budget is doubled or counters are reset twice.", "Same CAS: `transition(o, new HalfOpen())`. The loser re-reads `phase.get()` and uses the winner's phase."],
          ['HALF_OPEN admits too many trial calls', "Read permits (1), two threads both see 1, both proceed. The recovering dependency receives a burst, which is exactly what the trial phase exists to prevent.", "CAS loop on `permits`: decrement only if the value read is still current and above zero."],
          ['Stale results', "A call admitted while CLOSED finishes after the circuit is already OPEN. Its failure is counted into the new period or its success closes a circuit that should stay open.", "Results are reported to the phase object the call was admitted under. After a transition that object is no longer installed; its `onResult` returns a transition that fails the CAS. State per phase, not shared mutable fields."],
          ['Lost updates in the failure-rate window', "Two threads write the same ring slot, or the failure count and the filled count disagree.", "The ring buffer methods are `synchronized` on the window object. The critical section is a few array operations, held only by calls of one dependency's current CLOSED period; it is not a global lock and never spans the call."],
          ['Listener cost on the hot path', "A slow listener (network, logging) runs on the caller's thread.", "Listeners are called inline in this code to keep it simple. Production rule: listeners must be non-blocking, or hand events to a queue. `CopyOnWriteArrayList` gives lock-free iteration over a snapshot, which suits a list read constantly and changed rarely."]
        ], caption: 'Race conditions and their fixes.' },
        { t: 'h', text: 'Why a CAS on a phase object and not a lock' },
        { t: 'p', text: "A `synchronized` method around `onResult` would be correct and shorter. It would also serialise every outcome report of a dependency and make the 'who announces the transition' question depend on lock order. The CAS version has no waiting, gives a clear winner, and falls out of the State pattern for free because the next state is already a value. The trade-off is that you must reason about stale phase objects, which the table above covers. Say this out loud in the interview: it shows you considered the simpler option." },
        { t: 'p', text: "The [AtomicReference](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/atomic/AtomicReference.html) class provides the atomic conditional update used here. [ConcurrentHashMap.computeIfAbsent](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html) is how the registry guarantees one breaker per dependency name, so keep the mapping function cheap and free of calls back into the map." },
        { t: 'callout', kind: 'warn', title: 'Make the close decision unique', text: "The close decision relies on `successes.incrementAndGet() == halfOpenCalls`. With several threads, exactly one sees the final value, so exactly one builds the `Closed` phase. Using `>=` instead of `==` would let several threads each attempt a transition; the CAS would still protect state, but it is cleaner to make the decision unique at its source." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: 'What counts as a failure?' },
        { t: 'p', text: "The breaker measures **the health of the dependency**, not whether the caller got what it wanted. Counting rules, in the order I would defend them:" },
        { t: 'list', ordered: false, items: [
          "**Timeouts, connection refused, connection reset, 5xx, 503/429 from the dependency**: failures. They say the dependency or the path to it is unhealthy.",
          "**Business errors** (validation failed, insufficient funds, item not found, 4xx caused by the caller): not failures. The dependency answered correctly. Counting them would let a burst of bad user input open the circuit for everyone. In the code they are classified IGNORE, which neither adds to the failure count nor to the success count, so a stream of them cannot also reset a consecutive-failure streak by looking like success. [Resilience4j documents the same three-way split](https://resilience4j.readme.io/docs/circuitbreaker): recorded exceptions count as failures, ignored exceptions count as neither.",
          "**Timeouts are the subtle one.** A call that exceeds your deadline is a failure for the breaker even though the dependency may eventually answer; the deadline belongs to the caller and is the thing that frees your threads (see [[timeouts-load-shedding]]). Without a timeout, a hung call never reports an outcome and the breaker is blind. Set the call timeout first, then the breaker.",
          "**Slow-but-successful calls** do not trip a plain error-based breaker even though they exhaust threads. Add a slow-call classification (duration above a threshold counts as a failure) when latency, not errors, is the dependency's usual way of dying.",
          "**Bulkhead rejections** are local and must not count against the dependency: IGNORE, as in `Config.byType`."
        ] },
        { t: 'h', text: 'One breaker per dependency, and the bulkhead' },
        { t: 'p', text: "A single shared breaker means a failing recommendations call can open the circuit for checkout. Key the breaker by the thing that fails together: a service, or a service plus an operation if one endpoint is far slower than the rest. Too fine a grain (per URL, per user) leaves each breaker with too few calls to judge, which is why the failure-rate policy has a minimum number of calls." },
        { t: 'p', text: "The **bulkhead** answers a different question. The breaker reacts after failures have been observed; the bulkhead limits damage while they are still unobserved. A semaphore of N permits caps how many threads can be inside one dependency, so a slow payments call can take at most N threads and the rest of the pool keeps serving search. The [Azure architecture guide on the Bulkhead pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead) describes the same isolation idea: partition resources so one failing part does not take the rest down. The semaphore flavour is cheap and runs on the caller's thread; a dedicated thread pool per dependency adds a queue and true timeout control at the price of context switches. In the code the breaker wraps the bulkhead, so the breaker sees a bulkhead rejection as an IGNORE outcome and a full bulkhead does not open the circuit." },
        { t: 'h', text: 'How does this combine with retries?' },
        { t: 'p', text: "Retries sit outside the breaker so that every attempt asks the breaker for permission, and a `CircuitOpenException` must be classified as non-retryable. Otherwise the retry loop hammers an open circuit and burns the backoff budget for nothing. Backoff and jitter details are in [[retries-backoff-jitter]]; the retry count also multiplies load on a struggling dependency, which is exactly the load the breaker is meant to withdraw." },
        { t: 'h', text: 'What should the fallback do?' },
        { t: 'list', ordered: false, items: [
          "Serve a cached or default value (recommendations: a generic list), queue the work for later (email), or fail fast with a clear message (payment).",
          "A fallback must not call another unreliable dependency without its own breaker, or the failure just moves.",
          "A fallback that returns stale data is a product decision; say so, and expose it in metrics so it is visible."
        ] },
        { t: 'h', text: 'Should breaker state be shared across instances?' },
        { t: 'p', text: "Usually no. Each instance learns from its own traffic within seconds, local state costs nothing on the call path, and a shared store adds a network hop to a mechanism whose purpose is to avoid slow network hops. The downside is that N instances each spend their own trial calls. If you need a fleet-wide view, publish transitions through the listener to the monitoring system (see [[observability]]) rather than reading shared state on every call." },
        { t: 'h', text: 'How do I test it without sleeping?' },
        { t: 'p', text: "Inject a clock. The driver advances `ManualClock` by 4,999 ms and asserts OPEN, then by 1 ms and asserts HALF_OPEN. For concurrency, use latches rather than sleeps: the driver waits on a `CountDownLatch` that the listener counts down once per rejection, so the assertion runs as soon as the 17 rejected callers are known to be done." },
        { t: 'h', text: 'Circuit breaker vs rate limiter' },
        { t: 'p', text: "A rate limiter ([[lld-rate-limiter]]) protects **your** service from too many callers and decides from request volume. A circuit breaker protects **your callers' threads** from a failing dependency and decides from outcomes. They compose: limit inbound traffic, break on outbound failures." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'compare', title: 'Adequate vs strong answer', items: [
          { name: 'Adequate', pros: ['Three states with correct transitions', 'Failure counter and a timestamp', 'Works in a single-threaded demo'], cons: ['State as an enum with shared mutable fields', 'Counter resets race with in-flight calls', 'Uses `Thread.sleep` in tests', 'Every exception counts as a failure'], useWhen: 'A first pass at the whiteboard.' },
          { name: 'Strong', pros: ['State pattern with per-phase data and one CAS per transition', 'Names the trip race and explains why exactly one thread publishes the event', 'Bounded trial calls in HALF_OPEN via a CAS loop', 'Clock injection and latch-based concurrent tests', 'Failure classification, per-dependency breakers, bulkhead and retry interplay'], cons: ['Spends time on extensions before the core is solid (avoid)'], useWhen: 'The target for an SDE-2 round.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Sixty-second spoken version', text: "A breaker has three states. CLOSED lets calls through and records outcomes; when the trip policy fires, it moves to OPEN, where calls are rejected instantly. After a cool-down it moves to HALF_OPEN and admits a few trial calls: all succeed and it closes, one fails and it reopens. I model each state as an object with its own counters and keep the current one in an AtomicReference, so a transition is one compare-and-set and only one thread announces it. The trip rule is a strategy, time is an injected clock, observers get events, and each dependency gets its own breaker plus a bulkhead." },
        { t: 'list', ordered: false, items: [
          "Say what you count as a failure before anyone asks.",
          "Say which part is lock-free and which part has a tiny lock, and why.",
          "Mention that the breaker is half of a pair: timeouts bound a call, the breaker stops starting new ones, retries must respect it.",
          "Offer the extension (time-based window, slow calls) only after the core compiles in your head."
        ] }
      ]
    }
  ],
  takeaways: [
    "A circuit breaker has three states: CLOSED (record outcomes), OPEN (reject instantly, wait out a cool-down), HALF_OPEN (admit a few trial calls; all succeed to close, one failure re-opens).",
    "Model each state as its own object with its own counters. A transition installs a new object, so late results from earlier calls land on an object that is no longer current and cannot corrupt the new period.",
    "Keep the current state in an AtomicReference and move it with compareAndSet. Many threads can trip it at once, but only one wins and only the winner publishes the transition.",
    "Make the trip rule a Strategy (consecutive failures, or failure rate over a count-based window with a minimum number of calls) and create a fresh window for every CLOSED period.",
    "Count dependency health, not user mistakes: timeouts and server errors are failures; validation and business errors are ignored. A call without a timeout never reports, so set the timeout first.",
    "Inject a Clock so tests advance time instantly, and use latches instead of sleeps for concurrent tests.",
    "One breaker per dependency, plus a bulkhead (semaphore) to cap concurrent calls. Bulkhead rejections must not trip the breaker.",
    "Retries go outside the breaker and must treat the open-circuit exception as non-retryable."
  ],
  interviewQuestions: [
    { q: 'Hundreds of threads fail at the same instant. What race exists in your circuit breaker and how do you prevent it?', level: 'SDE-2', hint: 'Think about who changes the state and who announces it.', answer: [
      'Without protection every thread that sees the threshold crossed performs the CLOSED to OPEN switch: repeated writes of the open timestamp, duplicate events, counter resets that corrupt a new period.',
      'Fix: the state is one AtomicReference to a phase object; a transition is compareAndSet(old, new). Exactly one thread wins and publishes the event.',
      'Calls already admitted still finish and report. They report to the old phase object, which is no longer installed, so they cannot affect the new period.',
      'Test it: 64 threads, all failing, assert transition count is exactly one.'
    ] },
    { q: 'How do you limit HALF_OPEN to N trial calls under concurrency?', level: 'SDE-2', hint: 'Check-then-decrement is not atomic.', answer: [
      'Keep a permit counter in the HalfOpen phase. A plain read followed by a decrement lets several threads read the same value.',
      'Use a CAS loop: read p, return false if zero, otherwise compareAndSet(p, p-1) and retry on failure; or use a Semaphore.tryAcquire.',
      'If a trial call produces no verdict (ignored exception), give the permit back so the phase cannot stall.',
      'Close only when the Nth success arrives; use an atomic counter so exactly one thread builds the Closed phase.'
    ] },
    { q: 'What should count as a failure? Should a timeout? A 404? An IllegalArgumentException?', level: 'SDE-2', hint: 'The breaker measures the dependency, not the user.', answer: [
      'Count what indicates the dependency or network is unhealthy: timeouts, connection errors, 5xx, explicit overload responses.',
      'Do not count caller mistakes or business outcomes: 404 for a missing item, validation failures, insufficient funds. Otherwise bad input opens the circuit for everyone.',
      'Make the classification a pluggable function returning success, failure or ignore; ignore means neither counter moves.',
      'A timeout counts as a failure, and the timeout itself is what lets the breaker see anything at all.'
    ] },
    { q: 'Failure-count threshold or failure-rate threshold: which would you ship, and what are the traps?', level: 'SDE-2', hint: 'Low traffic and high traffic behave differently.', answer: [
      'Consecutive-failure counting is simple and fast to react, but a single success resets it, so a dependency failing 80 percent of the time may never trip it.',
      'A rate over a sliding window catches partial failure, but needs a minimum number of calls; otherwise 1 failure out of 1 call is a 100 percent rate and opens the circuit on noise.',
      'Count-based windows are easy to make deterministic in tests; time-based windows handle uneven traffic better and cost more to implement.',
      'Default to the rate policy for high-traffic dependencies and consecutive failures for low-traffic ones.'
    ] },
    { q: 'How do circuit breaker, bulkhead, timeout and retry fit together?', level: 'SDE-2', hint: 'Each one bounds a different resource.', answer: [
      'Timeout bounds how long one call may hold a thread. Without it the breaker receives no outcomes.',
      'Bulkhead bounds how many threads one dependency may hold at once, before any failure has been observed.',
      'Breaker stops new calls after enough failures, and re-tests with a few trial calls.',
      'Retry wraps the breaker so each attempt is checked; the open-circuit exception is not retried; backoff with jitter spreads the load.'
    ] }
  ],
  quiz: [
    {
      q: 'The payments dependency starts timing out. 200 request threads each fail within a few milliseconds, with a consecutive-failure threshold of 5. Which design guarantees the circuit opens once, with one OPEN event?',
      options: [
        'Mark the state field volatile and have each failing thread set it to OPEN',
        'Hold the current phase in an AtomicReference and switch it with compareAndSet(oldPhase, newPhase), publishing the event only if the CAS succeeds',
        'Use a synchronized block around the whole protected call so failures arrive one at a time',
        'Reset the failure counter to zero after each thread sets OPEN'
      ],
      answer: 1,
      explain: "A volatile write is visible but not exclusive: all 200 threads would write OPEN and announce it. Synchronizing the call itself serialises the dependency and destroys concurrency, the opposite of what you want while it is failing. Resetting the counter is part of the race, not the cure. Only a CAS tells exactly one thread it won."
    },
    {
      q: 'The cool-down has elapsed and 20 threads call at once. The config says 3 trial calls. In a version that reads the permit count into a local, checks it is above zero, then decrements, how many calls can reach the recovering dependency?',
      options: [
        'Exactly 3, because the check enforces the limit',
        'Exactly 1, because HALF_OPEN is single-flight by definition',
        'Zero, because a transition to HALF_OPEN rejects the calls that triggered it',
        'Possibly more than 3, because several threads can read the same value before any decrement lands'
      ],
      answer: 3,
      explain: "Check-then-act is not atomic. Two threads can both read 1, both pass the check and both proceed. The fix is a CAS loop (or Semaphore.tryAcquire) so the decrement and the check are one step. The trial limit exists to protect a fragile dependency, so over-admitting defeats its purpose."
    },
    {
      q: 'Users submit a burst of orders with invalid coupon codes; the downstream service answers each quickly with a validation error. What should the breaker do?',
      options: [
        'Count them as failures: an error is an error',
        'Count them as successes so they reset any failure streak',
        'Classify them as ignored: the dependency is healthy, so neither failure nor success is recorded',
        'Open the circuit for a short time to protect the service from bad input'
      ],
      answer: 2,
      explain: "The dependency did its job. Counting the errors as failures lets user input open the circuit for everyone. Counting them as successes is subtler but still wrong: a stream of fast validation errors could keep resetting a real failure streak and hide an outage. Ignore means neither counter moves. Protection from abusive input is a rate limiter's job."
    },
    {
      q: 'Your test suite sleeps 5 seconds to wait for the cool-down. Builds are slow and sometimes flaky on loaded CI machines. What is the right fix?',
      options: [
        'Reduce the cool-down to 50 ms in tests and keep sleeping',
        'Run the tests in parallel so the sleeps overlap',
        'Inject a Clock interface; tests use a ManualClock and call advance(5000)',
        'Mock the breaker so the state is set directly by the test'
      ],
      answer: 2,
      explain: "A shorter sleep is still timing-dependent and still flaky. Parallel tests overlap the waiting but do not remove it. Mocking the breaker stops testing the breaker. An injected clock makes time an input, so the test is exact and instant."
    },
    {
      q: 'The breaker for the product-search dependency is configured with failure-rate 50 percent over the last 10 calls and no minimum call count. The service has just restarted and the first call fails. What happens?',
      options: [
        'The circuit opens, because 1 of 1 calls is a 100 percent failure rate',
        'Nothing: a rate cannot be computed from one call',
        'The circuit moves to HALF_OPEN to confirm the failure',
        'The call is retried automatically by the breaker'
      ],
      answer: 0,
      explain: "With no minimum, one early failure is a 100 percent rate and trips the circuit on noise. That is why the failure-rate policy takes a minimum number of calls before evaluating, and why the demo shows a rate of 50 percent with only 3 calls staying CLOSED."
    },
    {
      q: 'Your retry loop sits inside the breaker call and retries on any exception, 3 times, with backoff. The circuit is OPEN. What does a caller experience?',
      options: [
        'One fast failure, because OPEN is checked once',
        'The retry loop closes the circuit by trying',
        'The breaker queues the three attempts for later',
        'Three rejected attempts plus the backoff delays: the retry loop keeps knocking on a door the breaker already shut'
      ],
      answer: 3,
      explain: "Retries should wrap the breaker so each attempt consults it, and the open-circuit exception must be non-retryable. Otherwise callers pay backoff delay to learn nothing new. Retry attempts also add load that the breaker is trying to remove from the dependency."
    }
  ],
  flashcards: [
    { front: 'Three states of a circuit breaker', back: 'CLOSED: calls pass and outcomes are recorded. OPEN: calls are rejected immediately for a cool-down. HALF_OPEN: a limited number of trial calls decide whether to close or re-open.' },
    { front: 'Why make each state a separate object?', back: 'Each state has different rules and different data. A transition installs a new object, so late results from earlier calls hit a stale object and cannot corrupt the new period.' },
    { front: 'How is a transition made atomic?', back: 'The breaker holds one AtomicReference to the current phase. A transition is compareAndSet(old, new); only the winner publishes the event.' },
    { front: 'What happens when a HALF_OPEN trial call fails?', back: 'The breaker goes straight back to OPEN and restarts the cool-down. One bad probe is enough evidence.' },
    { front: 'Why does a failure-rate policy need a minimum number of calls?', back: 'Otherwise one failure out of one call is 100 percent and trips the circuit on noise.' },
    { front: 'Business error vs failure', back: 'A business error (validation, not found) means the dependency answered correctly. Classify it as ignored: neither a failure nor a success.' },
    { front: 'Why inject a Clock?', back: 'Time becomes an input: tests advance it by calling advance(ms), with no sleeping and no flakiness.' },
    { front: 'Bulkhead vs circuit breaker', back: 'The bulkhead caps concurrent calls to a dependency before failures are seen. The breaker stops new calls after failures have been seen. Use both.' },
    { front: 'Where do retries go relative to the breaker?', back: 'Outside it, so each attempt asks permission. The open-circuit exception must be non-retryable.' },
    { front: 'Why not one global breaker?', back: 'A failure in one dependency would block calls to healthy ones. Key breakers by dependency (or dependency plus operation).' }
  ],
  resources: [
    { title: 'CircuitBreaker (bliki)', url: 'https://martinfowler.com/bliki/CircuitBreaker.html', type: 'article', author: 'Martin Fowler', why: 'The shortest clear explanation of the pattern, with a small worked implementation that grows from a counter to a self-resetting breaker.', free: true },
    { title: 'Circuit Breaker pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker', type: 'docs', author: 'Microsoft Azure Architecture Center', why: 'States, the time-out that moves OPEN to HALF_OPEN, and the limited trial requests.', free: true },
    { title: 'Bulkhead pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead', type: 'docs', author: 'Microsoft Azure Architecture Center', why: 'Resource isolation per consumer or dependency, the companion to the breaker.', free: true },
    { title: 'Resilience4j CircuitBreaker', url: 'https://resilience4j.readme.io/docs/circuitbreaker', type: 'docs', author: 'Resilience4j', why: 'A production library to compare your design with: count-based and time-based windows, minimum calls, trial calls, ignored exceptions.', free: true }
  ],
  viz: ['circuit-breaker'],
  checked: '2026-12-15',
  sources: [
    { title: 'CircuitBreaker (Martin Fowler)', url: 'https://martinfowler.com/bliki/CircuitBreaker.html', supports: 'The breaker wraps the protected call, trips when failures reach a threshold so further calls fail without the call being made, and can self-reset by trying a call after an interval.' },
    { title: 'Circuit Breaker pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker', supports: 'Open state moves to half-open when a time-out expires, and half-open lets a limited number of requests through.' },
    { title: 'Bulkhead pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead', supports: 'Isolating elements into pools so one failing part does not cascade.' },
    { title: 'Resilience4j CircuitBreaker', url: 'https://resilience4j.readme.io/docs/circuitbreaker', supports: 'Count-based and time-based sliding windows, minimum number of calls, permitted calls in half-open, ignored exceptions counting as neither failure nor success, and automatic versus on-call transition to half-open.' },
    { title: 'AtomicReference (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/atomic/AtomicReference.html', supports: 'Atomic conditional update (compareAndSet) of a reference.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'computeIfAbsent for one value per key; LongAdder suited to concurrent counters.' },
    { title: 'CopyOnWriteArrayList (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/CopyOnWriteArrayList.html', supports: 'Snapshot-style iterators never throw ConcurrentModificationException, suited to traversal-heavy, mutation-light lists.' },
    { title: 'Semaphore (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/Semaphore.html', supports: 'tryAcquire() takes a permit if available and returns false immediately otherwise.' }
  ]
});
