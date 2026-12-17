SDH.addMachine({
  id: 'mc-flight-booking',
  title: 'Flight Booking',
  subtitle: 'Flights, filtered search with layovers, expiring seat holds, refunds on cancellation, and no overselling.',
  level: 2,
  minutes: 90,
  topic: 'lld-flight-booking',
  language: 'java',
  brief: [
    { t: 'p', text: "You are building the in-memory core of a flight booking service. An admin adds flights. A traveller searches for direct flights and for connecting itineraries, filters by meal, airline and price, holds seats for a few minutes, confirms the hold to get a booking, and can cancel for a refund that depends on how close the departure is. Many travellers hit the same flight at the same time, so seats must never be oversold. There is no payment step, no database and no HTTP layer. Interviewers look for a sound model of connections over time, an atomic seat check, and rules (filters, refund) that can change without rewriting the search or the booking code." },
    { t: 'h', text: 'Entities' },
    { t: 'table', head: ['Entity', 'What it is'], rows: [
      ['Flight', "Id, airline, source, destination, departure and arrival (`LocalDateTime` on one shared timeline), price per seat in minor units (`long`), seat capacity, and the set of meal options offered."],
      ['Itinerary', "An ordered list of flights where each starts at the airport the previous one ended. `hops()` is the number of flights, so a direct flight has 1."],
      ['SearchFilter', "Optional meal, airline and max price. A `null` field means no filtering on it."],
      ['Hold', "Seats reserved for a user until `expiresAt`. It lowers availability but is not yet a booking."],
      ['Booking', "A confirmed hold. `paid` = flight price x seats."]
    ], caption: 'Exact types are in Api.java. You write the implementation behind Solution.create.' },
    { t: 'h', text: 'Operations (see Api.java for exact types)' },
    { t: 'table', head: ['Signature', 'Behaviour'], rows: [
      ['`addFlight(flight)`', "`IllegalArgumentException` if arrival is not strictly after departure, source equals destination, price is negative, seats is below 1, or the id already exists."],
      ['`searchDirect(source, destination, filter)`', "Matching direct flights, cheapest first (ties in any order). An unknown airport or no match gives an empty list."],
      ['`cheapest(source, destination, filter, minLayover)`', "The itinerary with the lowest total price, or `Optional.empty()`."],
      ['`fewestHops(source, destination, filter, minLayover)`', "The itinerary with the fewest flights. Among itineraries with the same number of flights, the one with the lowest total price. `Optional.empty()` if none."],
      ['`availableSeats(flightId)`', "Capacity minus confirmed seats minus seats in active holds. Unknown flight: `NotFoundException`."],
      ['`hold(flightId, userId, seats, ttl)`', "Reserves seats until now + ttl. See rules."],
      ['`confirm(holdId)`', "Converts an active hold into a `Booking`."],
      ['`cancel(bookingId)`', "Cancels, frees the seats, returns the refund."]
    ] },
    { t: 'h', text: 'Rules the tests rely on' },
    { t: 'list', ordered: false, items: [
      "**Search ignores seats and the clock.** Search looks at all added flights, whether or not seats are free and whether or not the departure is in the past.",
      "**Filters are ANDed and apply to every flight.** A flight matches when it offers the meal (if set), is operated by the airline (if set) and has `price <= maxPrice` (if set). For an itinerary, **every leg** must match. `maxPrice` is per flight, not for the whole itinerary.",
      "**Layover.** A flight can follow another if it departs from the airport where the previous one arrived and `next.departure >= previous.arrival + minLayover`. A gap of exactly `minLayover` is allowed; a minute less is not. `Duration.ZERO` is allowed.",
      "**Itinerary choice.** Cheapest means the lowest sum of leg prices, with any number of legs. The tests never build two itineraries that tie on everything you are asked to minimise.",
      "**Hold.** `seats < 1` or a non-positive `ttl` is `IllegalArgumentException`. Unknown flight is `NotFoundException`. Fewer free seats than requested is `SoldOutException` and changes nothing. Asking for exactly the free seats works. `expiresAt = now + ttl`, using `LocalDateTime.now(clock)`.",
      "**Expiry.** A hold is active strictly before `expiresAt`. At `expiresAt` and later its seats are free again, with no timer or background thread needed.",
      "**Confirm.** An active hold becomes a booking with `paid = price x seats`. A hold that expired, or an id that does not exist, is `HoldExpiredException`. A confirmed booking never expires and its seats are counted once.",
      "**Refund.** Let `left = departure - now` at the moment of `cancel`. If `left >= 24 hours`, refund all of `paid`. If `2 hours <= left < 24 hours`, refund half of `paid`, rounded down. Otherwise, including after departure, refund 0. Cancel always frees the seats.",
      "**Cancel is idempotent.** Cancelling the same booking again returns the same refund as the first time, without recomputing it and without freeing seats again. Unknown booking id is `NotFoundException`.",
      "**Thread safety.** All methods may be called from many threads. Seats are never oversold, hold and booking ids are unique."
    ] },
    { t: 'h', text: 'Worked sample' },
    { t: 'code', lang: 'text', code: "flights on 2027-03-10:\n  F1 AI  DEL->BOM 06:00-08:00 price 5000 meals {veg}\n  F2 XY  DEL->BOM 09:00-11:00 price 3000 meals {}\n  F5 XY  BOM->GOA 12:00-13:00 price 1500 meals {veg}\n  F6 AI  BOM->GOA 09:30-10:30 price 1000 meals {}\n\nsearchDirect(DEL, BOM, none)                      -> [F2, F1]\nsearchDirect(DEL, BOM, meal=veg)                  -> [F1]\nsearchDirect(DEL, BOM, airline=XY, meal=veg)      -> []\ncheapest(DEL, GOA, none, 60 min)                  -> F2 + F5, total 4500  (lands 11:00, leaves 12:00, gap 60)\ncheapest(DEL, GOA, none, 61 min)                  -> F1 + F6, total 6000  (lands 08:00, leaves 09:30, gap 90)\n\nclock = 2027-03-01 00:00, flight H1 departs 2027-03-10 12:00, price 10000, 5 seats\nhold(H1, u1, 2, 10 min)    -> expiresAt 00:10, availableSeats = 3\nclock 00:09:59             -> availableSeats = 3 (hold still active)\nclock 00:10:00             -> availableSeats = 5, confirm(hold) throws HoldExpiredException\nconfirm a fresh hold of 2  -> Booking paid 20000\ncancel at 2027-03-09 12:00 (24 h before)      -> 20000\ncancel at 2027-03-09 12:01 (23 h 59 m before) -> 10000" },
    { t: 'callout', kind: 'note', title: 'Time and tests', text: "Tests move a custom `Clock` (UTC) and call your code again. Read the time only through the Clock you receive, never `LocalDateTime.now()`." }
  ],
  requirements: [
    "`addFlight` validates input and stores flights; `searchDirect` returns matches cheapest first.",
    "Combine the meal, airline and max price filters with AND, apply them to every leg of an itinerary, and treat a `null` field as not filtering.",
    "`cheapest` and `fewestHops` find connecting itineraries of any length, honouring the minimum layover exactly, and return `Optional.empty()` when there is no route.",
    "`hold` reserves seats with an expiry taken from the injected Clock; expired holds free their seats without any background thread.",
    "`confirm` turns an active hold into a booking with the right `paid`, and rejects expired or unknown holds with `HoldExpiredException`.",
    "`cancel` applies the refund tiers from the brief, frees seats, and is safe to call twice.",
    "Never oversell a flight and never lose a seat: capacity, active holds and confirmed seats stay consistent under many concurrent holds, confirms and cancels.",
    "Use the exception types named in the brief and validate inputs before changing any state."
  ],
  bonus: [
    "Add a new filter (for example a departure time window) without editing the search code: model a filter as a predicate on a flight and compose them.",
    "Make the refund rule a pluggable policy so a fare-class-aware rule can replace it without touching the booking code.",
    "A seat map: individual seat labels (12A) chosen by the user, with holds and bookings on specific seats.",
    "A multi-leg hold that is all-or-nothing: if one leg is sold out, the seats already held on earlier legs are released.",
    "Allow `cheapest` to cap the number of legs, or to rank by total travel time as a second cost function."
  ],
  rules: [
    "In memory only. No database, no frameworks, no libraries beyond the Java 17 standard library.",
    "Run it with `javac -d out *.java && java -cp out Tests` from the folder with all files. Do not edit Tests.java or the signatures in Api.java.",
    "Start from `Solution.create`. You may add as many classes as you like in new files or in Solution.java.",
    "Write a small `main` or extra tests of your own for anything the provided tests do not cover, such as your bonus work.",
    "Keep the code readable: small classes, clear names, no god class. Comment the reason for any lock, not the obvious.",
    "Time box: 90 minutes. Get search and the hold-confirm-cancel flow working first, then concurrency, then polish."
  ],
  pitfalls: [
    "Modelling the search as airports and edges only, so a connection ignores arrival and departure times and a flight that left before you landed is used as a connection.",
    "Off-by-one on the layover or the hold expiry: a gap exactly equal to the minimum rejected, or a hold still counted at its expiry instant.",
    "Counting seats without a lock, or taking one lock for the check and another for the update, so two travellers both get the last seat.",
    "Holding expired seats forever because nothing ever purges them, or relying on a timer thread that makes tests non-deterministic.",
    "Counting a confirmed hold twice (as hold and as booking), or forgetting to remove the hold on confirm.",
    "Applying the max price to the itinerary total in one place and per leg in another, or applying filters only to the first leg.",
    "Hard-coding the refund tiers inside `cancel`, or recomputing the refund on a repeated cancel so it changes with the clock.",
    "A global lock around the whole system so searches and unrelated flights wait on each other.",
    "Searching by trying all permutations of flights, which does not scale, instead of one pass over flights ordered by departure time."
  ],
  files: [
    { name: 'Api.java', role: 'starter', note: 'Interfaces, records and exceptions the tests use. It compiles as given. Do not change the signatures.', code: `import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Base type of every domain failure. Unchecked so callers are not forced to declare it. */
class BookingException extends RuntimeException {
    public BookingException(String message) { super(message); }
}

/** Unknown flight or booking id. */
class NotFoundException extends BookingException {
    public NotFoundException(String message) { super(message); }
}

/** Fewer free seats than requested. */
class SoldOutException extends BookingException {
    public SoldOutException(String message) { super(message); }
}

/** The hold is expired, was never created, or is otherwise no longer valid for confirmation. */
class HoldExpiredException extends BookingException {
    public HoldExpiredException(String message) { super(message); }
}

/**
 * A scheduled flight. price is per seat in minor units. meals are the meal options offered
 * on board, for example "veg" and "nonveg". All times are on one shared timeline (no time zones).
 */
record Flight(String id, String airline, String source, String destination,
              LocalDateTime departure, LocalDateTime arrival, long price, int seats, Set<String> meals) {}

/**
 * Search filters, combined with AND. A null field means "do not filter on this".
 * meal: the flight must offer that meal. airline: the flight must be operated by that airline.
 * maxPrice: the flight's price must be less than or equal to this value.
 */
record SearchFilter(String meal, String airline, Long maxPrice) {
    static SearchFilter none() { return new SearchFilter(null, null, null); }
}

/** An ordered list of flights, each starting where the previous one ended. */
record Itinerary(List<Flight> legs) {
    public long totalPrice() { return legs.stream().mapToLong(Flight::price).sum(); }
    public int hops() { return legs.size(); }
}

/** Seats held for a user until expiresAt. */
record Hold(String id, String flightId, String userId, int seats, LocalDateTime expiresAt) {}

/** A confirmed purchase. paid = flight price x seats at the time of confirmation. */
record Booking(String id, String flightId, String userId, int seats, long paid) {}

/** The whole public surface the tests use. All amounts are long minor units. */
interface FlightSystem {
    /** Admin. See the brief for the validation rules (IllegalArgumentException). */
    void addFlight(Flight flight);

    /** Direct flights from source to destination matching the filter, cheapest first. */
    List<Flight> searchDirect(String source, String destination, SearchFilter filter);

    /** Itinerary with the lowest total price, or empty if none exists. */
    Optional<Itinerary> cheapest(String source, String destination, SearchFilter filter, Duration minLayover);

    /** Itinerary with the fewest flights; among those, the lowest total price. Empty if none exists. */
    Optional<Itinerary> fewestHops(String source, String destination, SearchFilter filter, Duration minLayover);

    /** Free seats right now: capacity minus confirmed seats minus seats in active holds. */
    int availableSeats(String flightId);

    /** Reserves seats for ttl. Throws SoldOutException if not enough are free. */
    Hold hold(String flightId, String userId, int seats, Duration ttl);

    /** Turns an active hold into a booking. Throws HoldExpiredException if it is no longer active. */
    Booking confirm(String holdId);

    /** Cancels a booking, frees its seats and returns the refund in minor units. */
    long cancel(String bookingId);
}
` },
    { name: 'Solution.java', role: 'starter', note: 'Your entry point. Implement FlightSystem and return it from create.', code: `import java.time.Clock;

/**
 * Edit this file. Tests.java calls only FlightSystem and this factory, so you are free to
 * structure your own classes (in this file or new files in this folder) however you like.
 * Read the current time only through the clock you receive: LocalDateTime.now(clock).
 */
public class Solution {
    static FlightSystem create(Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
` },
    { name: 'Tests.java', role: 'tests', note: 'Self-checking tests (21 cases, 4 concurrent). Never edited. Prints PASS or FAIL per case and a RESULT line.', code: `import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntFunction;

/**
 * Self-checking tests. Do not edit. Run: javac -d out *.java && java -cp out Tests
 * Every test builds its own fresh system through Solution.create(clock).
 */
public class Tests {
    static final AtomicInteger passed = new AtomicInteger(), total = new AtomicInteger();

    // ---------- tiny harness ----------
    static void test(String name, Runnable body) {
        total.incrementAndGet();
        try {
            body.run();
            passed.incrementAndGet();
            System.out.println("PASS " + name);
        } catch (Throwable t) {
            String msg = String.valueOf(t.getMessage());
            if (!(t instanceof AssertionError)) msg = t.getClass().getSimpleName() + ": " + msg;
            System.out.println("FAIL " + name + ": " + msg);
        }
    }

    static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    static void eq(long expected, long actual, String what) {
        if (expected != actual) throw new AssertionError(what + ": expected " + expected + " but was " + actual);
    }

    /** Insists on the given exception class or a subclass; any other outcome (including no exception) fails. */
    static void expectThrows(Class<? extends Throwable> type, Runnable body) {
        try {
            body.run();
        } catch (Throwable t) {
            if (type.isInstance(t)) return;
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t.getClass().getSimpleName() + ": " + t.getMessage());
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    /** Runs n tasks that all start at the same moment. Each result is the return value or the Throwable thrown. */
    static List<Object> parallel(int n, IntFunction<Object> task) {
        ExecutorService pool = Executors.newFixedThreadPool(n, r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
        try {
            CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
            List<Future<Object>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                final int id = i;
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    try { return task.apply(id); } catch (Throwable t) { return t; }
                }));
            }
            if (!ready.await(10, TimeUnit.SECONDS)) throw new AssertionError("worker threads did not start");
            go.countDown();
            List<Object> out = new ArrayList<>();
            for (Future<Object> f : futures) {
                try { out.add(f.get(10, TimeUnit.SECONDS)); }
                catch (TimeoutException e) { throw new AssertionError("a thread did not finish within 10 s (deadlock?)"); }
                catch (ExecutionException e) { throw new AssertionError("worker failed: " + e.getCause()); }
            }
            return out;
        } catch (InterruptedException e) {
            throw new AssertionError("interrupted");
        } finally {
            pool.shutdownNow();
        }
    }

    static long countOk(List<Object> results) { return results.stream().filter(r -> !(r instanceof Throwable)).count(); }

    static long countFailed(List<Object> results, Class<? extends Throwable> type) {
        long n = 0;
        for (Object r : results) {
            if (r instanceof Throwable t) {
                if (!type.isInstance(t)) throw new AssertionError("unexpected failure: " + t);
                n++;
            }
        }
        return n;
    }

    // ---------- fixtures ----------
    static final LocalDateTime START = LocalDateTime.of(2027, 3, 1, 0, 0);

    static class TestClock extends Clock {
        private volatile LocalDateTime now = START;
        void set(LocalDateTime t) { now = t; }
        void advance(Duration d) { now = now.plus(d); }
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return this; }
        public Instant instant() { return now.toInstant(ZoneOffset.UTC); }
    }

    /** Time on the day of the sample flights, 2027-03-10. */
    static LocalDateTime at(int hour, int minute) { return LocalDateTime.of(2027, 3, 10, hour, minute); }

    static Flight flight(String id, String airline, String from, String to, LocalDateTime dep, LocalDateTime arr,
                         long price, int seats, String... meals) {
        return new Flight(id, airline, from, to, dep, arr, price, seats, Set.of(meals));
    }

    static List<String> ids(Itinerary it) {
        List<String> out = new ArrayList<>();
        for (Flight f : it.legs()) out.add(f.id());
        return out;
    }

    static List<String> ids(List<Flight> flights) {
        List<String> out = new ArrayList<>();
        for (Flight f : flights) out.add(f.id());
        return out;
    }

    static void checkIds(Optional<Itinerary> found, String what, String... expected) {
        check(found.isPresent(), what + ": expected an itinerary " + List.of(expected) + " but found none");
        check(ids(found.get()).equals(List.of(expected)), what + ": expected " + List.of(expected) + " but got " + ids(found.get()));
        List<Flight> legs = found.get().legs();
        for (int i = 1; i < legs.size(); i++) {
            check(legs.get(i - 1).destination().equals(legs.get(i).source()), what + ": legs must connect");
        }
    }

    /** Network used by the search tests. All on 2027-03-10. Price in minor units.
     *  DEL-BOM:  F1 AI 06:00-08:00 5000 veg | F2 XY 09:00-11:00 3000 (no meals)
     *  DEL-BLR:  F3 AI 06:00-08:30 4000 veg,nonveg   BLR-BOM: F4 AI 10:00-11:30 2000 veg
     *  BOM-GOA:  F5 XY 12:00-13:00 1500 veg | F6 AI 09:30-10:30 1000 (no meals)
     *  DEL-GOA:  F7 AI 07:00-10:00 9000 veg
     *  JAI-LKO J1 06:00-07:00 800 | LKO-PNQ J2 08:30-10:00 700 | PNQ-AMD J3 11:30-12:30 600
     *  JAI-AMD J4 13:00-14:30 5000 | LKO-AMD J5 09:30-11:30 3000   (all airline JT) */
    static FlightSystem network() {
        FlightSystem s = Solution.create(new TestClock());
        s.addFlight(flight("F1", "AI", "DEL", "BOM", at(6, 0), at(8, 0), 5000, 10, "veg"));
        s.addFlight(flight("F2", "XY", "DEL", "BOM", at(9, 0), at(11, 0), 3000, 10));
        s.addFlight(flight("F3", "AI", "DEL", "BLR", at(6, 0), at(8, 30), 4000, 10, "veg", "nonveg"));
        s.addFlight(flight("F4", "AI", "BLR", "BOM", at(10, 0), at(11, 30), 2000, 10, "veg"));
        s.addFlight(flight("F5", "XY", "BOM", "GOA", at(12, 0), at(13, 0), 1500, 10, "veg"));
        s.addFlight(flight("F6", "AI", "BOM", "GOA", at(9, 30), at(10, 30), 1000, 10));
        s.addFlight(flight("F7", "AI", "DEL", "GOA", at(7, 0), at(10, 0), 9000, 10, "veg"));
        s.addFlight(flight("J1", "JT", "JAI", "LKO", at(6, 0), at(7, 0), 800, 10));
        s.addFlight(flight("J2", "JT", "LKO", "PNQ", at(8, 30), at(10, 0), 700, 10));
        s.addFlight(flight("J3", "JT", "PNQ", "AMD", at(11, 30), at(12, 30), 600, 10));
        s.addFlight(flight("J4", "JT", "JAI", "AMD", at(13, 0), at(14, 30), 5000, 10));
        s.addFlight(flight("J5", "JT", "LKO", "AMD", at(9, 30), at(11, 30), 3000, 10));
        return s;
    }

    static final Duration MIN60 = Duration.ofMinutes(60);
    static final SearchFilter NONE = SearchFilter.none();

    /** One flight DEL-BOM departing 2027-03-10 12:00 at price 10000. */
    static FlightSystem withFlight(TestClock clock, int seats) {
        FlightSystem s = Solution.create(clock);
        s.addFlight(flight("H1", "AI", "DEL", "BOM", at(12, 0), at(14, 0), 10000, seats, "veg"));
        return s;
    }

    // ---------- main ----------
    public static void main(String[] args) {
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: tests did not finish within 90 s (deadlock or endless loop)");
            System.out.println("RESULT passed=" + passed.get() + " total=" + (total.get() + 1));
            System.out.flush();
            Runtime.getRuntime().halt(1);
        });
        watchdog.setDaemon(true);
        watchdog.start();

        test("addFlight rejects invalid flights", () -> {
            FlightSystem s = Solution.create(new TestClock());
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "AI", "DEL", "BOM", at(10, 0), at(9, 0), 100, 5)));
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "AI", "DEL", "BOM", at(10, 0), at(10, 0), 100, 5)));
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "AI", "DEL", "BOM", at(10, 0), at(12, 0), 100, 0)));
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "AI", "DEL", "BOM", at(10, 0), at(12, 0), -1, 5)));
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "AI", "DEL", "DEL", at(10, 0), at(12, 0), 100, 5)));
            s.addFlight(flight("A", "AI", "DEL", "BOM", at(10, 0), at(12, 0), 100, 5));
            expectThrows(IllegalArgumentException.class, () -> s.addFlight(flight("A", "XY", "BOM", "GOA", at(10, 0), at(12, 0), 100, 5)));
            eq(1, s.searchDirect("DEL", "BOM", NONE).size(), "only the valid flight exists");
            eq(0, s.searchDirect("BOM", "GOA", NONE).size(), "the duplicate id was not added");
        });

        test("direct search returns matching flights cheapest first", () -> {
            FlightSystem s = network();
            check(ids(s.searchDirect("DEL", "BOM", NONE)).equals(List.of("F2", "F1")), "DEL-BOM cheapest first, got " + ids(s.searchDirect("DEL", "BOM", NONE)));
            check(ids(s.searchDirect("BOM", "GOA", NONE)).equals(List.of("F6", "F5")), "BOM-GOA cheapest first");
            check(ids(s.searchDirect("DEL", "GOA", NONE)).equals(List.of("F7")), "DEL-GOA has one direct flight");
            check(s.searchDirect("GOA", "DEL", NONE).isEmpty(), "no flights in the other direction");
            check(s.searchDirect("DEL", "XXX", NONE).isEmpty(), "unknown airport gives an empty list, not an exception");
        });

        test("filters combine with AND", () -> {
            FlightSystem s = network();
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter("veg", null, null))).equals(List.of("F1")), "meal only");
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter(null, "XY", null))).equals(List.of("F2")), "airline only");
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter(null, null, 4000L))).equals(List.of("F2")), "max price only");
            check(s.searchDirect("DEL", "BOM", new SearchFilter("veg", "XY", null)).isEmpty(), "XY AND veg matches nothing");
            check(s.searchDirect("DEL", "BOM", new SearchFilter(null, "AI", 4000L)).isEmpty(), "AI AND max 4000 matches nothing");
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter("veg", "AI", 5000L))).equals(List.of("F1")), "all three together");
            check(s.searchDirect("DEL", "BOM", new SearchFilter("nonveg", null, null)).isEmpty(), "no flight offers nonveg on this route");
        });

        test("max price is inclusive", () -> {
            FlightSystem s = network();
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter(null, null, 5000L))).equals(List.of("F2", "F1")), "5000 includes the 5000 flight");
            check(ids(s.searchDirect("DEL", "BOM", new SearchFilter(null, null, 4999L))).equals(List.of("F2")), "4999 excludes it");
            check(s.searchDirect("DEL", "BOM", new SearchFilter(null, null, 2999L)).isEmpty(), "2999 excludes everything");
        });

        test("cheapest itinerary: a connection can beat the direct flight, and a direct flight can beat a connection", () -> {
            FlightSystem s = network();
            checkIds(s.cheapest("DEL", "GOA", NONE, MIN60), "DEL-GOA", "F2", "F5");
            eq(4500, s.cheapest("DEL", "GOA", NONE, MIN60).get().totalPrice(), "total price");
            checkIds(s.cheapest("DEL", "BOM", NONE, MIN60), "DEL-BOM", "F2");
            check(s.cheapest("GOA", "DEL", NONE, MIN60).isEmpty(), "no route back");
        });

        test("fewest hops prefers fewer flights over price, ties go to the cheaper itinerary", () -> {
            FlightSystem s = network();
            checkIds(s.fewestHops("DEL", "GOA", NONE, MIN60), "unfiltered", "F7");
            SearchFilter cheapLegs = new SearchFilter(null, null, 5000L); // removes F7
            checkIds(s.fewestHops("DEL", "GOA", cheapLegs, MIN60), "two hops, cheapest pair at 60 min", "F2", "F5");
            checkIds(s.fewestHops("DEL", "GOA", cheapLegs, Duration.ofMinutes(90)), "two hops, cheapest pair at 90 min", "F1", "F6");
            eq(1, s.fewestHops("DEL", "BOM", NONE, MIN60).get().hops(), "direct is one hop");
        });

        test("minimum layover: exactly the minimum is allowed, one minute less is not", () -> {
            FlightSystem s = network();
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ZERO), "layover 0", "F2", "F5");
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ofMinutes(60)), "layover 60 (F2 lands 11:00, F5 leaves 12:00)", "F2", "F5");
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ofMinutes(61)), "layover 61", "F1", "F6");
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ofMinutes(90)), "layover 90 (F1 lands 08:00, F6 leaves 09:30)", "F1", "F6");
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ofMinutes(91)), "layover 91", "F1", "F5");
            checkIds(s.cheapest("DEL", "GOA", NONE, Duration.ofMinutes(241)), "layover 241 leaves only the direct flight", "F7");
        });

        test("three-leg itineraries are found; cheapest and fewest hops differ", () -> {
            FlightSystem s = network();
            checkIds(s.cheapest("JAI", "AMD", NONE, MIN60), "cheapest JAI-AMD", "J1", "J2", "J3");
            eq(2100, s.cheapest("JAI", "AMD", NONE, MIN60).get().totalPrice(), "three legs total");
            checkIds(s.fewestHops("JAI", "AMD", NONE, MIN60), "fewest hops JAI-AMD", "J4");
            checkIds(s.cheapest("JAI", "AMD", NONE, Duration.ofMinutes(90)), "layover 90 still allows 07:00 -> 08:30", "J1", "J2", "J3");
            checkIds(s.cheapest("JAI", "AMD", NONE, Duration.ofMinutes(91)), "layover 91 breaks the chain", "J1", "J5");
            checkIds(s.fewestHops("JAI", "AMD", NONE, Duration.ofMinutes(91)), "fewest hops with layover 91", "J4");
        });

        test("filters apply to every leg of an itinerary", () -> {
            FlightSystem s = network();
            checkIds(s.cheapest("DEL", "GOA", new SearchFilter("veg", null, null), MIN60), "veg on every leg", "F1", "F5");
            checkIds(s.fewestHops("DEL", "GOA", new SearchFilter("veg", null, null), MIN60), "veg fewest hops", "F7");
            checkIds(s.cheapest("DEL", "GOA", new SearchFilter(null, "AI", null), MIN60), "airline AI on every leg", "F1", "F6");
            checkIds(s.cheapest("DEL", "GOA", new SearchFilter(null, "AI", 5000L), MIN60), "AI and each leg <= 5000", "F1", "F6");
            checkIds(s.fewestHops("DEL", "GOA", new SearchFilter(null, "AI", 5000L), MIN60), "AI and each leg <= 5000, fewest hops", "F1", "F6");
            check(s.cheapest("DEL", "GOA", new SearchFilter(null, "ZZ", null), MIN60).isEmpty(), "no flights of that airline");
            check(s.fewestHops("DEL", "GOA", new SearchFilter("nonveg", null, null), MIN60).isEmpty(), "nonveg exists only on F3, so no route");
            check(s.cheapest("DEL", "GOA", new SearchFilter(null, null, 900L), MIN60).isEmpty(), "every leg must be within the max price");
        });

        test("hold takes seats, sold out is reported, exactly the free seats can be held", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = withFlight(clock, 5);
            eq(5, s.availableSeats("H1"), "initial seats");
            Hold h = s.hold("H1", "u1", 2, Duration.ofMinutes(10));
            check(h.id() != null && h.flightId().equals("H1") && h.userId().equals("u1") && h.seats() == 2, "hold fields");
            check(h.expiresAt().equals(START.plusMinutes(10)), "expiresAt is now plus ttl");
            eq(3, s.availableSeats("H1"), "seats after hold");
            expectThrows(SoldOutException.class, () -> s.hold("H1", "u2", 4, Duration.ofMinutes(10)));
            eq(3, s.availableSeats("H1"), "failed hold changes nothing");
            s.hold("H1", "u2", 3, Duration.ofMinutes(10));
            eq(0, s.availableSeats("H1"), "all seats held");
            expectThrows(SoldOutException.class, () -> s.hold("H1", "u3", 1, Duration.ofMinutes(10)));
        });

        test("hold validates its arguments", () -> {
            FlightSystem s = withFlight(new TestClock(), 5);
            expectThrows(NotFoundException.class, () -> s.hold("NOPE", "u1", 1, Duration.ofMinutes(10)));
            expectThrows(NotFoundException.class, () -> s.availableSeats("NOPE"));
            expectThrows(IllegalArgumentException.class, () -> s.hold("H1", "u1", 0, Duration.ofMinutes(10)));
            expectThrows(IllegalArgumentException.class, () -> s.hold("H1", "u1", 1, Duration.ZERO));
            expectThrows(IllegalArgumentException.class, () -> s.hold("H1", "u1", 1, Duration.ofMinutes(-5)));
            eq(5, s.availableSeats("H1"), "invalid requests hold nothing");
        });

        test("a hold is active strictly before expiresAt and frees its seats at expiresAt", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = withFlight(clock, 5);
            Hold early = s.hold("H1", "u1", 2, Duration.ofMinutes(10));
            clock.advance(Duration.ofMinutes(10).minusSeconds(1));
            eq(3, s.availableSeats("H1"), "still held one second before expiry");
            Booking b = s.confirm(early.id());
            check(b != null, "confirm one second before expiry works");
            Hold late = s.hold("H1", "u2", 2, Duration.ofMinutes(10));
            clock.advance(Duration.ofMinutes(10));
            eq(3, s.availableSeats("H1"), "expired hold released its seats, the confirmed booking did not");
            expectThrows(HoldExpiredException.class, () -> s.confirm(late.id()));
            eq(3, s.availableSeats("H1"), "failed confirm changes nothing");
            expectThrows(HoldExpiredException.class, () -> s.confirm("H-unknown"));
        });

        test("expired seats can be taken by someone else", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = withFlight(clock, 1);
            Hold a = s.hold("H1", "u1", 1, Duration.ofMinutes(5));
            expectThrows(SoldOutException.class, () -> s.hold("H1", "u2", 1, Duration.ofMinutes(5)));
            clock.advance(Duration.ofMinutes(5));
            Hold b = s.hold("H1", "u2", 1, Duration.ofMinutes(5));
            check(s.confirm(b.id()) != null, "second user confirms");
            expectThrows(HoldExpiredException.class, () -> s.confirm(a.id()));
            eq(0, s.availableSeats("H1"), "the seat belongs to u2");
        });

        test("confirm creates a booking that never expires", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = withFlight(clock, 5);
            Hold h = s.hold("H1", "u1", 2, Duration.ofMinutes(10));
            clock.advance(Duration.ofMinutes(5));
            Booking b = s.confirm(h.id());
            check(b.id() != null && b.flightId().equals("H1") && b.userId().equals("u1") && b.seats() == 2, "booking fields");
            eq(20000, b.paid(), "paid = price x seats");
            eq(3, s.availableSeats("H1"), "confirming does not count the seats twice");
            clock.advance(Duration.ofDays(5));
            eq(3, s.availableSeats("H1"), "a confirmed booking never expires");
        });

        test("refund tiers: full at 24h or more, half from 2h up to 24h, nothing under 2h", () -> {
            LocalDateTime dep = at(12, 0);
            Object[][] cases = {
                {dep.minusHours(48), 20000L}, {dep.minusHours(24), 20000L},
                {dep.minusHours(24).plusMinutes(1), 10000L}, {dep.minusHours(2), 10000L},
                {dep.minusHours(2).plusMinutes(1), 0L}, {dep.plusHours(1), 0L}
            };
            for (Object[] c : cases) {
                TestClock clock = new TestClock();
                FlightSystem s = withFlight(clock, 5);
                Booking b = s.confirm(s.hold("H1", "u1", 2, Duration.ofMinutes(10)).id());
                clock.set((LocalDateTime) c[0]);
                eq((Long) c[1], s.cancel(b.id()), "refund when cancelling at " + c[0]);
                eq(5, s.availableSeats("H1"), "seats are freed by cancel at " + c[0]);
            }
        });

        test("half refund rounds down", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = Solution.create(clock);
            s.addFlight(flight("ODD", "AI", "DEL", "BOM", at(12, 0), at(14, 0), 1001, 5));
            Booking b = s.confirm(s.hold("ODD", "u1", 1, Duration.ofMinutes(10)).id());
            clock.set(at(7, 0));
            eq(500, s.cancel(b.id()), "half of 1001 rounded down");
        });

        test("cancel twice returns the same refund and frees seats once; unknown booking", () -> {
            TestClock clock = new TestClock();
            FlightSystem s = withFlight(clock, 10);
            Booking keep = s.confirm(s.hold("H1", "u1", 2, Duration.ofMinutes(10)).id());
            Booking b = s.confirm(s.hold("H1", "u2", 3, Duration.ofMinutes(10)).id());
            eq(5, s.availableSeats("H1"), "after two bookings");
            eq(30000, s.cancel(b.id()), "full refund well before departure");
            eq(8, s.availableSeats("H1"), "three seats freed");
            clock.set(at(7, 0));
            eq(30000, s.cancel(b.id()), "second cancel returns the original refund, not a recomputed one");
            eq(8, s.availableSeats("H1"), "seats are not freed twice");
            expectThrows(NotFoundException.class, () -> s.cancel("B-unknown"));
            check(keep != null, "other booking untouched");
        });

        test("concurrent: two buyers race for the last seat, exactly one gets it", () -> {
            for (int round = 0; round < 30; round++) {
                FlightSystem s = withFlight(new TestClock(), 1);
                List<Object> results = parallel(2, i -> s.hold("H1", "u" + i, 1, Duration.ofMinutes(10)));
                eq(1, countOk(results), "holds granted in round " + round);
                eq(1, countFailed(results, SoldOutException.class), "the loser gets SoldOutException");
                eq(0, s.availableSeats("H1"), "no seat left, none negative");
            }
        });

        test("concurrent: many holds against a limited number of seats never oversell", () -> {
            for (int round = 0; round < 10; round++) {
                FlightSystem s = withFlight(new TestClock(), 10);
                List<Object> results = parallel(40, i -> s.hold("H1", "u" + i, 1, Duration.ofMinutes(10)));
                eq(10, countOk(results), "holds granted in round " + round);
                eq(30, countFailed(results, SoldOutException.class), "the rest are sold out");
                eq(0, s.availableSeats("H1"), "no seat left");
                Set<String> idsSeen = new HashSet<>();
                for (Object r : results) if (r instanceof Hold h) idsSeen.add(h.id());
                eq(10, idsSeen.size(), "hold ids are unique");
            }
        });

        test("concurrent: hold then confirm from many threads books exactly the capacity", () -> {
            for (int round = 0; round < 10; round++) {
                FlightSystem s = withFlight(new TestClock(), 5);
                List<Object> results = parallel(20, i -> s.confirm(s.hold("H1", "u" + i, 1, Duration.ofHours(1)).id()));
                eq(5, countOk(results), "bookings in round " + round);
                eq(15, countFailed(results, SoldOutException.class), "the rest could not even hold");
                eq(0, s.availableSeats("H1"), "flight is full, never oversold");
                Set<String> bookingIds = new HashSet<>();
                for (Object r : results) if (r instanceof Booking b) bookingIds.add(b.id());
                eq(5, bookingIds.size(), "booking ids are unique");
            }
        });

        test("concurrent: cancelling one booking from many threads frees its seats once", () -> {
            for (int round = 0; round < 10; round++) {
                FlightSystem s = withFlight(new TestClock(), 10);
                s.confirm(s.hold("H1", "keep", 2, Duration.ofMinutes(10)).id());
                Booking b = s.confirm(s.hold("H1", "u1", 3, Duration.ofMinutes(10)).id());
                List<Object> results = parallel(8, i -> s.cancel(b.id()));
                eq(8, countOk(results), "every cancel returns normally in round " + round);
                for (Object r : results) eq(30000, (Long) r, "every cancel reports the same refund");
                eq(8, s.availableSeats("H1"), "seats freed once: 10 - 2 kept");
            }
        });

        System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
        System.exit(passed.get() == total.get() ? 0 : 1);
    }
}
` }
  ],
  run: 'javac -d out *.java && java -cp out Tests',
  rubric: [
    { id: 'search', label: 'Search and itineraries', points: 20, full: "Direct search, cheapest and fewest-hops work for any number of legs, honour the layover boundary exactly, apply filters to every leg, and return empty results cleanly." },
    { id: 'holds', label: 'Holds, confirm and cancel flow', points: 20, full: "Hold, expiry at the exact instant, confirm, cancel and refund tiers all match the brief, with no double counting of seats and idempotent cancel." },
    { id: 'invariants', label: 'Invariants and edge cases', points: 12, full: "Boundaries (exactly the free seats, 24 h and 2 h refund edges, max price inclusive), input validation and failed operations that change nothing are all handled." },
    { id: 'concurrency', label: 'Concurrency safety', points: 20, full: "Free-seat check and reservation are one atomic step per flight, confirm and cancel use the same guard, locks are per flight rather than global, and the concurrent tests pass on every run." },
    { id: 'extensibility', label: 'Extensibility of filters and refund', points: 10, full: "Filters compose as predicates and the refund rule is a swappable policy, so a new filter or rule is a new class, not an edit of search or booking code." },
    { id: 'quality', label: 'Code quality and naming', points: 8, full: "Small cohesive classes, immutable value types, money in long minor units, a clear separation between search, seat inventory and booking, and locks documented by the invariant they guard." },
    { id: 'own-tests', label: 'Own tests or demo', points: 5, full: "A runnable main or extra tests covering at least one thing the provided tests do not, such as your bonus feature." },
    { id: 'bonus', label: 'Bonus work', points: 5, full: "At least one bonus item is implemented cleanly without weakening the core guarantees." }
  ],
  checked: '2026-12-15'
});
