import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.util.function.Supplier;

/** Reference: State pattern, one AtomicReference, one compare-and-set per transition. */
final class Solution {
    static CircuitBreakerApi create(Config config, Clock clock) { return new Breaker(config, clock); }
}

final class Breaker implements CircuitBreakerApi {
    private abstract static class Phase {
        abstract State kind();
        boolean tryAcquire() { return true; }
        void release() {}
        abstract Phase onResult(boolean success);     // next phase, or null to stay
    }

    private final Config config;
    private final Clock clock;
    private final List<BreakerListener> listeners = new CopyOnWriteArrayList<>();
    private final AtomicReference<Phase> phase = new AtomicReference<>(new Closed());

    private final class Closed extends Phase {
        private final AtomicInteger streak = new AtomicInteger();
        State kind() { return State.CLOSED; }
        Phase onResult(boolean success) {
            if (success) { streak.set(0); return null; }
            return streak.incrementAndGet() >= config.failureThreshold() ? new Open(clock.instant()) : null;
        }
    }

    private final class Open extends Phase {
        final Instant openedAt;
        Open(Instant openedAt) { this.openedAt = openedAt; }
        State kind() { return State.OPEN; }
        boolean tryAcquire() { return false; }
        Phase onResult(boolean success) { return null; }          // late result from an earlier period
        boolean cooledDown() { return !clock.instant().isBefore(openedAt.plus(config.openDuration())); }
    }

    private final class HalfOpen extends Phase {
        private final AtomicInteger permits = new AtomicInteger(config.trialCalls());
        private final AtomicInteger successes = new AtomicInteger();
        State kind() { return State.HALF_OPEN; }
        boolean tryAcquire() {
            for (;;) {
                int p = permits.get();
                if (p == 0) return false;
                if (permits.compareAndSet(p, p - 1)) return true;
            }
        }
        void release() { permits.incrementAndGet(); }
        Phase onResult(boolean success) {
            if (!success) return new Open(clock.instant());
            return successes.incrementAndGet() == config.trialCalls() ? new Closed() : null;
        }
    }

    Breaker(Config config, Clock clock) { this.config = config; this.clock = clock; }

    public void addListener(BreakerListener l) { listeners.add(l); }
    public State state() { return current().kind(); }

    public <T> T call(Supplier<T> action) {
        Phase p = current();
        if (!p.tryAcquire()) throw new CircuitOpenException("circuit is " + p.kind());
        T result;
        try {
            result = action.get();
        } catch (RuntimeException e) {
            settle(p, config.classifier().apply(e));
            throw e;
        } catch (Error e) {
            p.release();
            throw e;
        }
        settle(p, Outcome.SUCCESS);
        return result;
    }

    public <T> T callWithFallback(Supplier<T> action, Function<Throwable, T> fallback) {
        try { return call(action); } catch (RuntimeException e) { return fallback.apply(e); }
    }

    private Phase current() {
        Phase p = phase.get();
        if (p instanceof Open o && o.cooledDown()) {
            transition(o, new HalfOpen());
            p = phase.get();
        }
        return p;
    }

    private void settle(Phase p, Outcome outcome) {
        if (outcome == Outcome.IGNORE) { p.release(); return; }
        Phase next = p.onResult(outcome == Outcome.SUCCESS);
        if (next != null) transition(p, next);
    }

    private void transition(Phase from, Phase to) {
        if (!phase.compareAndSet(from, to)) return;
        for (BreakerListener l : listeners) l.onTransition(from.kind(), to.kind());
    }
}
