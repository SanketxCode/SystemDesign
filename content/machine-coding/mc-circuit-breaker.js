SDH.addMachine({
  "id": "mc-circuit-breaker",
  "title": "Circuit Breaker Library",
  "subtitle": "Wrap a flaky dependency: trip after repeated failures, wait out a cool-down on an injected clock, probe with a few trial calls, and stay correct under contention.",
  "level": 2,
  "minutes": 90,
  "topic": "lld-circuit-breaker",
  "language": "java",
  "brief": [
    {
      "t": "p",
      "text": "A checkout service calls a card processor over the network. When the processor is down or slow, every request thread piles up behind a timeout, and one sick dependency becomes an outage for the whole service. Your job is the small library that sits around such a call: a **circuit breaker**. After a run of failures it stops sending calls and answers instantly. After a cool-down it lets a few trial calls through to find out whether the dependency has recovered."
    },
    {
      "t": "p",
      "text": "One breaker object guards one dependency inside one process. Time comes only from the `java.time.Clock` you are given, never from `System.currentTimeMillis` or `Thread.sleep`, so the tests move time with `ManualClock.advance(...)`. The shipped `Api.java` holds the types below; do not change it. You implement `Solution.create(Config, Clock)` and return your own class behind `CircuitBreakerApi`. The tests see nothing but the interface and that factory, so structure your classes as you like."
    },
    {
      "t": "h",
      "text": "The API (from Api.java)"
    },
    {
      "t": "table",
      "head": [
        "Member",
        "Behaviour"
      ],
      "rows": [
        [
          "`Config.of(int failureThreshold, Duration openDuration, int trialCalls)`",
          "Immutable settings with the default classifier (every exception is a FAILURE). `withClassifier(fn)` returns a copy with your own classifier. Invalid values (threshold < 1, trialCalls < 1, non-positive duration) already throw `IllegalArgumentException` in the constructor."
        ],
        [
          "`<T> T call(Supplier<T> action)`",
          "Runs the action through the breaker and returns its value, or throws `CircuitOpenException` without running it when the call is rejected."
        ],
        [
          "`<T> T callWithFallback(Supplier<T> action, Function<Throwable, T> fallback)`",
          "Like `call`, but instead of throwing it returns `fallback.apply(cause)` when the call is rejected (cause is the `CircuitOpenException`) or when the action throws (cause is that exception)."
        ],
        [
          "`State state()`",
          "`CLOSED`, `OPEN` or `HALF_OPEN`, with the cool-down evaluated against the clock at the moment of the call."
        ],
        [
          "`void addListener(BreakerListener l)`",
          "Registers a listener whose `onTransition(from, to)` is called for every state change."
        ],
        [
          "`Outcome` classifier result",
          "`SUCCESS`, `FAILURE` or `IGNORE`. `IGNORE` means the exception says nothing about the health of the dependency (for example `BusinessException`: a rejected coupon code)."
        ]
      ],
      "caption": "Types shipped in Api.java. The classifier is applied to every exception thrown by the action."
    },
    {
      "t": "h",
      "text": "Rules the tests rely on"
    },
    {
      "t": "list",
      "ordered": true,
      "items": [
        "**CLOSED.** Calls run. The breaker counts **consecutive failures**: a FAILURE adds one, a SUCCESS resets the count to zero, an IGNORE changes nothing. When the count reaches `failureThreshold` the breaker moves to OPEN and remembers the time from the clock. The call that caused the trip still throws its own exception.",
        "**OPEN.** Every call throws `CircuitOpenException` and the action is never run. Once `clock.instant() >= openedAt + openDuration` (equality counts) the breaker is HALF_OPEN. This is evaluated lazily when `state()` or a call arrives, so no background thread is needed. The call that first notices the cool-down is itself admitted as the first trial call.",
        "**HALF_OPEN.** The period admits at most `trialCalls` calls in total (running or finished). Any further call is rejected with `CircuitOpenException` immediately. When all `trialCalls` trial calls have succeeded the breaker moves to CLOSED with a fresh failure count of zero. **One** failed trial call moves it back to OPEN at once, and the cool-down restarts from that moment.",
        "**IGNORE in HALF_OPEN** does not count as a success or a failure and does not use up a trial: the slot is given back so another call can be admitted.",
        "**Stale results are dropped.** A call reports its result to the period it was admitted in. If the breaker has changed state since, the late result changes nothing and publishes nothing. (Example: 64 calls are in flight, the threshold trips, the rest finish failing; there must still be only one CLOSED to OPEN event.)",
        "**Exceptions.** The exception thrown by the action reaches the caller as the same instance, never wrapped. Exceptions thrown by your breaker itself are only `CircuitOpenException`.",
        "**Listeners.** `onTransition` is called exactly once per real transition: CLOSED to OPEN, OPEN to HALF_OPEN, HALF_OPEN to CLOSED, HALF_OPEN to OPEN. There is no event when nothing changes. Asking `state()` twice never produces two events.",
        "**Fallback.** `callWithFallback` records the outcome exactly as `call` does (so failures still count towards the threshold) and only changes what the caller receives.",
        "**Trip rule used by the tests: consecutive failures.** The failure-rate variant over a sliding window is a bonus; the tests never use it.",
        "**Concurrency.** However many threads fail at once there is exactly one CLOSED to OPEN transition and one event. HALF_OPEN never admits more than `trialCalls` calls. Do not hold a lock while the protected action runs."
      ]
    },
    {
      "t": "h",
      "text": "Worked sample"
    },
    {
      "t": "p",
      "text": "Config: threshold 3, open duration 30 s, 2 trial calls. `fail()` is an action that throws `IllegalStateException`. The clock starts at 00:00:00."
    },
    {
      "t": "code",
      "lang": "text",
      "code": "00:00:00  call(fail) x2                     -> IllegalStateException each time, state CLOSED\n00:00:00  call(() -> \"ok\")                   -> \"ok\"       (success resets the count to 0)\n00:00:01  call(fail) x3                      -> IllegalStateException; third one trips, state OPEN\n                                               listener: CLOSED->OPEN\n00:00:02  call(() -> \"ok\")                   -> CircuitOpenException (action not run)\n00:00:02  callWithFallback(.., t -> \"cached\") -> \"cached\"  (t is the CircuitOpenException)\n00:00:30  state()                            -> OPEN       (29 s after the trip)\n00:00:31  state()                            -> HALF_OPEN  (30 s after the trip)\n                                               listener: OPEN->HALF_OPEN\n00:00:31  call(() -> \"t1\")                   -> \"t1\"       (trial 1 of 2, still HALF_OPEN)\n00:00:31  call(() -> \"t2\")                   -> \"t2\"       (trial 2 of 2) -> CLOSED\n                                               listener: HALF_OPEN->CLOSED\n00:00:40  call(fail) x3                      -> trips again, CLOSED->OPEN\n00:01:10  call(fail)                         -> IllegalStateException; failed trial\n                                               listener: OPEN->HALF_OPEN, then HALF_OPEN->OPEN\n00:01:39  state()                            -> OPEN       (29 s after the failed trial)\n00:01:40  state()                            -> HALF_OPEN"
    },
    {
      "t": "callout",
      "kind": "note",
      "title": "What counts as a failure",
      "text": "The breaker measures the health of the dependency, not whether the caller got what it wanted. A timeout is a FAILURE. A `BusinessException` (the dependency answered correctly, the request was invalid) should be IGNORE through a custom classifier, which is exactly how the tests configure it. IGNORE is not the same as SUCCESS: a stream of ignored errors must not reset a real failure streak."
    },
    {
      "t": "h",
      "text": "Errors"
    },
    {
      "t": "list",
      "ordered": false,
      "items": [
        "`CircuitOpenException` for every rejected call (OPEN, or HALF_OPEN with all trial slots taken).",
        "`IllegalArgumentException` for invalid `Config` values (already handled by `Api.java`).",
        "Everything the action throws goes back to the caller unchanged."
      ]
    }
  ],
  "requirements": [
    "Three states, CLOSED, OPEN and HALF_OPEN, with the exact transitions in the rules; `state()` reflects the cool-down without any sleeping.",
    "Trip on `failureThreshold` **consecutive** failures; a success resets the count; the tripping call still throws its own exception.",
    "While OPEN, throw `CircuitOpenException` and never invoke the action. The cool-down boundary is inclusive: exactly `openDuration` after the trip is HALF_OPEN.",
    "HALF_OPEN admits at most `trialCalls` calls; all must succeed to close; a single failure re-opens and restarts the cool-down from that moment.",
    "A failure classifier decides SUCCESS, FAILURE or IGNORE for each exception; an ignored exception counts as neither and does not consume a trial slot.",
    "`callWithFallback` supplies a fallback value for rejected and failed calls and passes the cause to the fallback.",
    "Listeners receive exactly one event per real transition, in order, including under concurrency.",
    "Thread safe: exactly one transition when many threads fail together; never more than `trialCalls` admissions in HALF_OPEN; late results from an earlier period are discarded.",
    "All timing goes through the injected `Clock`; your own tests must not sleep either."
  ],
  "bonus": [
    "A second trip rule: failure percentage over the last N calls (count-based window) with a minimum number of calls, behind a strategy interface so the breaker does not know which rule is in use.",
    "A time-based sliding window (for example failures in the last 10 s) using the injected clock.",
    "Slow-call classification: measure the duration of each call and treat one over a threshold as a FAILURE.",
    "A `Bulkhead` that caps concurrent calls with a semaphore and a registry that creates one breaker plus one bulkhead per dependency name, lazily and atomically. Bulkhead rejections must not count as dependency failures.",
    "Listener safety: a listener that throws must not break the call path or stop other listeners; add a metrics listener with counters.",
    "Exponential cool-down for a dependency that keeps re-opening, or a manual force-open for operators."
  ],
  "rules": [
    "In memory only. Java 17 and the standard library only: no frameworks, no libraries, no database.",
    "Do not edit `Api.java` or `Tests.java`. Implement `Solution.create`; add as many classes as you want.",
    "Compile and run with the command shown: `javac -d out *.java && java -cp out Tests`. Every test must print PASS before you score yourself.",
    "No `Thread.sleep` and no wall-clock reads in your code or your own tests; use the clock you are given.",
    "Keep the code readable: small classes, clear names, a comment only where the reason is not obvious.",
    "Write at least a few tests or a `main` demo of your own for the parts the shipped tests do not cover (bonus features, listener failures).",
    "Time box: 90 minutes. Get the single-threaded flow green first, then make it thread safe, then spend leftover time on a bonus item."
  ],
  "pitfalls": [
    "Keeping state as an enum plus loose counters that are reset on every transition: a late call from the previous period then corrupts the new one. Give each period its own data, or make the transition and the counter reset one atomic step.",
    "Letting every failing thread run 'if count reached threshold then set OPEN': with 64 racing threads this publishes many OPEN events and overwrites the open timestamp. Exactly one thread must win the transition.",
    "Checking the HALF_OPEN permit count with a plain read and then decrementing: two threads see the same value and the dependency gets more than K trial calls.",
    "Holding a lock (or `synchronized`) around `action.get()`: the breaker serialises every call to the dependency, which is the opposite of its purpose, and slow calls block everyone.",
    "Treating IGNORE like a success (it resets the failure streak) or like a failure (user mistakes open the circuit), or forgetting to give the trial slot back when a HALF_OPEN call is ignored, which leaves the breaker stuck.",
    "Off-by-one on the cool-down: using `>` instead of `>=`, or measuring from the first rejected call instead of from the moment of the trip or of the failed trial.",
    "Wrapping the action's exception in your own type, or swallowing it in `callWithFallback` without recording the failure.",
    "Reading the time with `System.currentTimeMillis()` or sleeping in your own tests, which makes the cool-down untestable and flaky.",
    "Calling listeners while holding an internal lock: a slow or re-entrant listener then deadlocks or stalls the call path."
  ],
  "files": [
    {
      "name": "Api.java",
      "role": "starter",
      "note": "Interfaces, enums, Config, exceptions and ManualClock. Compiles as given; do not edit.",
      "code": `import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.Clock;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Function;
import java.util.function.Supplier;

/** The three states of a breaker. */
enum State { CLOSED, OPEN, HALF_OPEN }

/** How one finished call is judged. IGNORE means "neither a success nor a failure". */
enum Outcome { SUCCESS, FAILURE, IGNORE }

/** Thrown by call(...) when the breaker rejects a call without running it. */
class CircuitOpenException extends RuntimeException {
    public CircuitOpenException(String message) { super(message); }
}

/** A business error used by the tests: the dependency answered correctly, the request was just not acceptable. */
class BusinessException extends RuntimeException {
    public BusinessException(String message) { super(message); }
}

/** Receives every state change of one breaker. */
interface BreakerListener {
    void onTransition(State from, State to);
}

/** Immutable breaker settings. The constructor rejects invalid values with IllegalArgumentException. */
record Config(int failureThreshold, Duration openDuration, int trialCalls, Function<Throwable, Outcome> classifier) {
    Config {
        if (failureThreshold < 1) throw new IllegalArgumentException("failureThreshold must be >= 1");
        if (openDuration == null || openDuration.isZero() || openDuration.isNegative())
            throw new IllegalArgumentException("openDuration must be positive");
        if (trialCalls < 1) throw new IllegalArgumentException("trialCalls must be >= 1");
        Objects.requireNonNull(classifier, "classifier");
    }

    /** Default classifier: every exception thrown by the action is a FAILURE. */
    static Config of(int failureThreshold, Duration openDuration, int trialCalls) {
        return new Config(failureThreshold, openDuration, trialCalls, t -> Outcome.FAILURE);
    }

    Config withClassifier(Function<Throwable, Outcome> classifier) {
        return new Config(failureThreshold, openDuration, trialCalls, classifier);
    }
}

/** The one type the tests talk to. Your implementation class can be named and structured however you like. */
interface CircuitBreakerApi {
    /** Runs the action through the breaker. See the brief for the exact rules. */
    <T> T call(Supplier<T> action);

    /** Like call, but returns fallback.apply(cause) instead of throwing when the call is rejected or the action throws. */
    <T> T callWithFallback(Supplier<T> action, Function<Throwable, T> fallback);

    /** The current state, with the cool-down evaluated against the clock at the moment of the call. */
    State state();

    /** Registers a listener for state changes. Listeners may be added at any time. */
    void addListener(BreakerListener listener);
}

/** A clock that only moves when a test says so. Safe to share between threads. */
final class ManualClock extends Clock {
    private final AtomicLong nanos;
    private final Instant start;

    ManualClock() { this(Instant.parse("2026-01-01T00:00:00Z")); }
    ManualClock(Instant start) { this.start = start; this.nanos = new AtomicLong(); }

    void advance(Duration d) { nanos.addAndGet(d.toNanos()); }

    @Override public Instant instant() { return start.plusNanos(nanos.get()); }
    @Override public ZoneId getZone() { return ZoneOffset.UTC; }
    @Override public Clock withZone(ZoneId zone) { return this; }
}
`
    },
    {
      "name": "Solution.java",
      "role": "starter",
      "note": "Your work starts here: implement the factory (and any classes you need).",
      "code": `import java.time.Clock;

/**
 * The tests create your breaker only through this factory.
 * Put your implementation in this file or in new files next to it; the tests never see your class names.
 */
class Solution {
    static CircuitBreakerApi create(Config config, Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
`
    },
    {
      "name": "Tests.java",
      "role": "tests",
      "note": "Self-checking tests, including four concurrency cases. Never edit it.",
      "code": `import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.function.Supplier;

/** Self-checking tests. Do not edit. Run: javac -d out *.java && java -cp out Tests */
public class Tests {
    static int total, passed;
    static boolean finished;

    // ---------- tiny harness ----------
    static void test(String name, Runnable body) {
        synchronized (Tests.class) { total++; }
        try {
            body.run();
            synchronized (Tests.class) { passed++; }
            System.out.println("PASS " + name);
        } catch (Throwable t) {
            System.out.println("FAIL " + name + ": " + t);
        }
    }

    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    static <E extends Throwable> E expectThrows(Class<E> type, Runnable body) {
        try {
            body.run();
        } catch (Throwable t) {
            if (type.isInstance(t)) return type.cast(t);
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t, t);
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    static synchronized void finish() {
        if (finished) return;
        finished = true;
        System.out.println("RESULT passed=" + passed + " total=" + total);
        System.out.flush();
        System.exit(passed == total ? 0 : 1);
    }

    // ---------- helpers ----------
    static final Duration COOL = Duration.ofSeconds(30);
    static final Duration MS = Duration.ofMillis(1);

    static Config cfg(int threshold, int trials) { return Config.of(threshold, COOL, trials); }

    static CircuitBreakerApi breaker(Config c, ManualClock clock) { return Solution.create(c, clock); }

    static List<String> record(CircuitBreakerApi cb) {
        List<String> events = new CopyOnWriteArrayList<>();
        cb.addListener((from, to) -> events.add(from + "->" + to));
        return events;
    }

    static String ok(CircuitBreakerApi cb) { return cb.call(() -> "ok"); }

    static void fail(CircuitBreakerApi cb) {
        expectThrows(IllegalStateException.class, () -> cb.call(() -> { throw new IllegalStateException("down"); }));
    }

    static void failTimes(CircuitBreakerApi cb, int n) { for (int i = 0; i < n; i++) fail(cb); }

    static void trip(CircuitBreakerApi cb, int threshold) {
        failTimes(cb, threshold);
        check(cb.state() == State.OPEN, "setup: breaker should be OPEN after " + threshold + " failures");
    }

    static <T> T get(Future<T> f) {
        try { return f.get(10, TimeUnit.SECONDS); }
        catch (TimeoutException e) { throw new AssertionError("a worker did not finish within 10 s (deadlock or lost wake-up?)"); }
        catch (Exception e) { throw new AssertionError("worker failed: " + e); }
    }

    static void await(CountDownLatch latch, String what) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) throw new AssertionError("timed out waiting for: " + what);
        } catch (InterruptedException e) { throw new AssertionError("interrupted"); }
    }

    static void awaitQuietly(CountDownLatch latch) {
        try { latch.await(10, TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
    }

    static ExecutorService pool(int n) {
        return Executors.newFixedThreadPool(n, r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
    }

    // ---------- main ----------
    public static void main(String[] args) {
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: the tests did not finish within 90 s (deadlock or endless loop)");
            synchronized (Tests.class) { if (total == passed) total++; }
            finish();
        });
        watchdog.setDaemon(true);
        watchdog.start();

        // ----- basic flow -----
        test("new breaker starts CLOSED", () -> {
            check(breaker(cfg(3, 1), new ManualClock()).state() == State.CLOSED, "initial state");
        });

        test("CLOSED passes the action's value through", () -> {
            CircuitBreakerApi cb = breaker(cfg(3, 1), new ManualClock());
            check("hello".equals(cb.call(() -> "hello")), "value returned");
            check(Integer.valueOf(42).equals(cb.call(() -> 42)), "generic value returned");
            check(cb.state() == State.CLOSED, "still CLOSED");
        });

        test("an exception from the action reaches the caller unchanged", () -> {
            CircuitBreakerApi cb = breaker(cfg(3, 1), new ManualClock());
            IllegalStateException boom = new IllegalStateException("boom");
            IllegalStateException got = expectThrows(IllegalStateException.class, () -> cb.call(() -> { throw boom; }));
            check(got == boom, "the same exception instance must be rethrown, not wrapped");
        });

        test("failures below the threshold keep the breaker CLOSED", () -> {
            CircuitBreakerApi cb = breaker(cfg(3, 1), new ManualClock());
            failTimes(cb, 2);
            check(cb.state() == State.CLOSED, "2 of 3 failures");
            check("ok".equals(ok(cb)), "calls still run");
        });

        test("a success resets the consecutive-failure count", () -> {
            CircuitBreakerApi cb = breaker(cfg(3, 1), new ManualClock());
            failTimes(cb, 2);
            ok(cb);
            failTimes(cb, 2);
            check(cb.state() == State.CLOSED, "fail, fail, success, fail, fail must not open with threshold 3");
            fail(cb);
            check(cb.state() == State.OPEN, "third failure in a row opens");
        });

        test("N consecutive failures open the breaker and calls are rejected without running", () -> {
            CircuitBreakerApi cb = breaker(cfg(3, 1), new ManualClock());
            trip(cb, 3);
            AtomicInteger runs = new AtomicInteger();
            expectThrows(CircuitOpenException.class, () -> cb.call(() -> { runs.incrementAndGet(); return "x"; }));
            expectThrows(CircuitOpenException.class, () -> cb.call(() -> { runs.incrementAndGet(); return "x"; }));
            check(runs.get() == 0, "the action must not run while OPEN, ran " + runs.get() + " times");
        });

        test("cool-down boundary: still OPEN 1 ms early, HALF_OPEN exactly at the cool-down", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(2, 1), clock);
            trip(cb, 2);
            clock.advance(COOL.minus(MS));
            check(cb.state() == State.OPEN, "1 ms before the cool-down ends");
            expectThrows(CircuitOpenException.class, () -> ok(cb));
            clock.advance(MS);
            check(cb.state() == State.HALF_OPEN, "exactly at the cool-down");
        });

        test("HALF_OPEN closes only after all K trial calls succeed", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(2, 3), clock);
            trip(cb, 2);
            clock.advance(COOL);
            ok(cb);
            check(cb.state() == State.HALF_OPEN, "1 of 3 trial successes");
            ok(cb);
            check(cb.state() == State.HALF_OPEN, "2 of 3 trial successes");
            ok(cb);
            check(cb.state() == State.CLOSED, "3 of 3 trial successes close the breaker");
            check("ok".equals(ok(cb)), "calls flow again");
        });

        test("one failed trial call re-opens at once", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(2, 3), clock);
            trip(cb, 2);
            clock.advance(COOL);
            ok(cb);
            fail(cb);
            check(cb.state() == State.OPEN, "a failure in HALF_OPEN re-opens even after earlier trial successes");
            expectThrows(CircuitOpenException.class, () -> ok(cb));
        });

        test("the cool-down restarts from the moment of re-opening", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(2, 1), clock);
            trip(cb, 2);
            clock.advance(COOL);
            clock.advance(Duration.ofSeconds(5));          // the trial call happens 5 s after the cool-down ended
            fail(cb);
            check(cb.state() == State.OPEN, "re-opened");
            clock.advance(COOL.minus(MS));
            check(cb.state() == State.OPEN, "a full new cool-down is required, counted from the failed trial");
            clock.advance(MS);
            check(cb.state() == State.HALF_OPEN, "HALF_OPEN after the new cool-down");
        });

        test("after closing again, the failure count starts from zero", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(3, 1), clock);
            trip(cb, 3);
            clock.advance(COOL);
            ok(cb);
            check(cb.state() == State.CLOSED, "closed");
            failTimes(cb, 2);
            check(cb.state() == State.CLOSED, "2 new failures must not open (threshold 3)");
        });

        test("ignored exceptions are neither failures nor successes", () -> {
            Config c = cfg(2, 1).withClassifier(t -> t instanceof BusinessException ? Outcome.IGNORE : Outcome.FAILURE);
            CircuitBreakerApi cb = breaker(c, new ManualClock());
            for (int i = 0; i < 5; i++) {
                BusinessException e = expectThrows(BusinessException.class, () -> cb.call(() -> { throw new BusinessException("bad coupon"); }));
                check("bad coupon".equals(e.getMessage()), "exception still reaches the caller");
            }
            check(cb.state() == State.CLOSED, "five business errors must not open the breaker");
            fail(cb);
            expectThrows(BusinessException.class, () -> cb.call(() -> { throw new BusinessException("again"); }));
            check(cb.state() == State.CLOSED, "an ignored call between failures neither opens nor resets the streak");
            fail(cb);
            check(cb.state() == State.OPEN, "fail, ignored, fail = 2 consecutive failures, so OPEN");
        });

        test("an ignored trial call does not use up a trial slot", () -> {
            Config c = cfg(1, 1).withClassifier(t -> t instanceof BusinessException ? Outcome.IGNORE : Outcome.FAILURE);
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(c, clock);
            trip(cb, 1);
            clock.advance(COOL);
            expectThrows(BusinessException.class, () -> cb.call(() -> { throw new BusinessException("nope"); }));
            check(cb.state() == State.HALF_OPEN, "an ignored trial settles nothing");
            check("ok".equals(ok(cb)), "the trial slot was given back, so another call is admitted");
            check(cb.state() == State.CLOSED, "that successful trial closes the breaker");
        });

        test("fallback: used for rejected calls and failed calls, not for successes", () -> {
            CircuitBreakerApi cb = breaker(cfg(2, 1), new ManualClock());
            check("live".equals(cb.callWithFallback(() -> "live", t -> "cached")), "success keeps the real value");
            AtomicInteger seen = new AtomicInteger();
            Function<Throwable, String> fb = t -> { seen.incrementAndGet(); return "cached"; };
            Supplier<String> bad = () -> { throw new IllegalStateException("down"); };
            check("cached".equals(cb.callWithFallback(bad, fb)), "failed call returns the fallback");
            check("cached".equals(cb.callWithFallback(bad, fb)), "second failure returns the fallback");
            check(cb.state() == State.OPEN, "failures through callWithFallback still count");
            Throwable[] cause = new Throwable[1];
            check("cached".equals(cb.callWithFallback(() -> "live", t -> { cause[0] = t; return "cached"; })), "rejected call returns the fallback");
            check(cause[0] instanceof CircuitOpenException, "the fallback receives the CircuitOpenException, got " + cause[0]);
            check(seen.get() == 2, "fallback ran once per failed call");
        });

        test("listener sees every transition exactly once, in order", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi cb = breaker(cfg(2, 1), clock);
            List<String> events = record(cb);
            trip(cb, 2);
            expectThrows(CircuitOpenException.class, () -> ok(cb));
            check(events.equals(List.of("CLOSED->OPEN")), "after trip: " + events);
            clock.advance(COOL);
            check(cb.state() == State.HALF_OPEN, "half open");
            check(cb.state() == State.HALF_OPEN, "asking twice changes nothing");
            fail(cb);
            clock.advance(COOL);
            check(cb.state() == State.HALF_OPEN, "half open again");
            ok(cb);
            check(events.equals(List.of("CLOSED->OPEN", "OPEN->HALF_OPEN", "HALF_OPEN->OPEN", "OPEN->HALF_OPEN", "HALF_OPEN->CLOSED")),
                    "full history: " + events);
        });

        test("Config rejects invalid values with IllegalArgumentException", () -> {
            expectThrows(IllegalArgumentException.class, () -> Config.of(0, COOL, 1));
            expectThrows(IllegalArgumentException.class, () -> Config.of(3, COOL, 0));
            expectThrows(IllegalArgumentException.class, () -> Config.of(3, Duration.ZERO, 1));
        });

        test("two breakers do not share any state", () -> {
            ManualClock clock = new ManualClock();
            CircuitBreakerApi a = breaker(cfg(1, 1), clock), b = breaker(cfg(1, 1), clock);
            trip(a, 1);
            check(b.state() == State.CLOSED, "breaker b must be unaffected by breaker a");
            check("ok".equals(ok(b)), "b still works");
        });

        // ----- concurrency -----
        test("CONCURRENT: many threads failing at once cause exactly one OPEN transition", () -> {
            for (int rep = 0; rep < 20; rep++) {
                CircuitBreakerApi cb = breaker(cfg(5, 1), new ManualClock());
                List<String> events = record(cb);
                int n = 64;
                ExecutorService ex = pool(n);
                try {
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
                    List<Future<String>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) fs.add(ex.submit(() -> {
                        ready.countDown();
                        go.await();
                        try {
                            cb.call(() -> { throw new IllegalStateException("down"); });
                            return "returned";
                        } catch (CircuitOpenException e) { return "rejected";
                        } catch (IllegalStateException e) { return "failed"; }
                    }));
                    await(ready, "workers ready");
                    go.countDown();
                    int failed = 0;
                    for (Future<String> f : fs) {
                        String r = get(f);
                        check(!r.equals("returned"), "a call that always throws must never return normally");
                        if (r.equals("failed")) failed++;
                    }
                    check(failed >= 5, "at least 5 calls must run before the breaker opens, saw " + failed);
                    check(cb.state() == State.OPEN, "state after the burst: " + cb.state());
                    check(events.equals(List.of("CLOSED->OPEN")), "round " + rep + ": expected exactly one CLOSED->OPEN event, got " + events);
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: HALF_OPEN admits exactly K trial calls under contention", () -> {
            for (int rep = 0; rep < 10; rep++) {
                ManualClock clock = new ManualClock();
                CircuitBreakerApi cb = breaker(cfg(1, 3), clock);
                List<String> events = record(cb);
                trip(cb, 1);
                clock.advance(COOL);
                int n = 20;
                ExecutorService ex = pool(n);
                try {
                    AtomicInteger entered = new AtomicInteger();
                    CountDownLatch enteredLatch = new CountDownLatch(3), rejected = new CountDownLatch(n - 3);
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1), release = new CountDownLatch(1);
                    List<Future<String>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) fs.add(ex.submit(() -> {
                        ready.countDown();
                        go.await();
                        try {
                            return cb.call(() -> {
                                entered.incrementAndGet();
                                enteredLatch.countDown();
                                awaitQuietly(release);
                                return "trial";
                            });
                        } catch (CircuitOpenException e) { rejected.countDown(); return "rejected"; }
                    }));
                    await(ready, "workers ready");
                    go.countDown();
                    await(rejected, "the other " + (n - 3) + " callers to be rejected (the breaker admits too many trial calls or rejects too many)");
                    await(enteredLatch, "3 trial calls to be running");
                    check(entered.get() == 3, "exactly 3 trial calls must be admitted, got " + entered.get());
                    release.countDown();
                    int trials = 0;
                    for (Future<String> f : fs) if ("trial".equals(get(f))) trials++;
                    check(trials == 3, "3 callers get a result, got " + trials);
                    check(cb.state() == State.CLOSED, "3 successful trials close the breaker, state " + cb.state());
                    check(events.equals(List.of("CLOSED->OPEN", "OPEN->HALF_OPEN", "HALF_OPEN->CLOSED")), "events: " + events);
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: trial calls failing together re-open exactly once", () -> {
            for (int rep = 0; rep < 10; rep++) {
                ManualClock clock = new ManualClock();
                CircuitBreakerApi cb = breaker(cfg(1, 4), clock);
                List<String> events = record(cb);
                trip(cb, 1);
                clock.advance(COOL);
                ExecutorService ex = pool(4);
                try {
                    CountDownLatch allInside = new CountDownLatch(4);
                    List<Future<String>> fs = new ArrayList<>();
                    for (int i = 0; i < 4; i++) fs.add(ex.submit(() -> {
                        try {
                            cb.call(() -> {
                                allInside.countDown();
                                awaitQuietly(allInside);
                                throw new IllegalStateException("still down");
                            });
                            return "returned";
                        } catch (IllegalStateException e) { return "failed"; }
                    }));
                    for (Future<String> f : fs) check("failed".equals(get(f)), "every trial call fails with the action's exception");
                    check(cb.state() == State.OPEN, "state " + cb.state());
                    check(events.equals(List.of("CLOSED->OPEN", "OPEN->HALF_OPEN", "HALF_OPEN->OPEN")),
                            "four late failures from the same period must produce one HALF_OPEN->OPEN event, got " + events);
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: the cool-down expiring under many readers gives one OPEN->HALF_OPEN event", () -> {
            for (int rep = 0; rep < 20; rep++) {
                ManualClock clock = new ManualClock();
                CircuitBreakerApi cb = breaker(cfg(1, 1), clock);
                List<String> events = record(cb);
                trip(cb, 1);
                clock.advance(COOL);
                int n = 32;
                ExecutorService ex = pool(n);
                try {
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
                    List<Future<State>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) fs.add(ex.submit(() -> { ready.countDown(); go.await(); return cb.state(); }));
                    await(ready, "workers ready");
                    go.countDown();
                    for (Future<State> f : fs) check(get(f) == State.HALF_OPEN, "every reader must see HALF_OPEN");
                    check(events.equals(List.of("CLOSED->OPEN", "OPEN->HALF_OPEN")), "events: " + events);
                } finally { ex.shutdownNow(); }
            }
        });

        finish();
    }
}
`
    }
  ],
  "run": "javac -d out *.java && java -cp out Tests",
  "rubric": [
    {
      "id": "core",
      "label": "Core state machine works",
      "points": 25,
      "full": "All CLOSED, OPEN and HALF_OPEN rules pass: consecutive-failure trip, success reset, inclusive cool-down boundary, K trial calls to close, one failed trial re-opens with a restarted cool-down, the fallback receives the cause."
    },
    {
      "id": "invariants",
      "label": "Invariants and edge cases",
      "points": 15,
      "full": "Stale results from an earlier period are dropped, ignored exceptions never move a counter or hold a trial slot, the same exception instance is rethrown, listener events are exactly one per real transition and in order."
    },
    {
      "id": "concurrency",
      "label": "Concurrency safety",
      "points": 20,
      "full": "All four concurrency tests pass on repeated runs. You can explain the single atomic switch (CAS or equivalent), why only one thread publishes, how HALF_OPEN admission is bounded, and that no lock is held while the action runs."
    },
    {
      "id": "extensibility",
      "label": "Extensibility of the trip rule",
      "points": 10,
      "full": "The trip rule (and the failure classifier) can be swapped without editing the breaker core; adding a failure-rate or time-window rule touches one new class plus the wiring."
    },
    {
      "id": "errors",
      "label": "Error handling and config",
      "points": 8,
      "full": "CircuitOpenException for every rejection, user exceptions unwrapped, a failing listener or fallback cannot corrupt breaker state, invalid input is rejected early."
    },
    {
      "id": "quality",
      "label": "Code quality and naming",
      "points": 10,
      "full": "Small classes with one reason to change, states modelled explicitly instead of flag soup, no dead code, names that read like the domain, no public mutable state."
    },
    {
      "id": "tests",
      "label": "Own tests or demo",
      "points": 7,
      "full": "You wrote extra tests or a demo that cover something the shipped tests do not (a bonus feature, a failing listener, a second dependency), using the injected clock and latches, not sleeps."
    },
    {
      "id": "bonus",
      "label": "Bonus work",
      "points": 5,
      "full": "At least one bonus item (failure-rate window, time window, slow-call classification, bulkhead plus registry) is implemented cleanly and tested without changing existing classes beyond wiring."
    }
  ],
  "checked": "2026-12-15"
});
