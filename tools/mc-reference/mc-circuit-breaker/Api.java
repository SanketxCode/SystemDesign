import java.time.Duration;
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
