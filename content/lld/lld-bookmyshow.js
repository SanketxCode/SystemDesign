SDH.addTopic({
  id: 'lld-bookmyshow',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Movie Ticket Booking',
  subtitle: 'Shows, seats, a temporary seat lock that expires, a booking state machine and the guarantee that nobody sells the same seat twice.',
  level: 2,
  minutes: 55,
  importance: 3,
  tags: ['lld', 'bookmyshow', 'seat-lock', 'state-machine', 'concurrency', 'double-booking', 'java'],
  prereqs: ['concurrency-basics', 'patterns-behavioral', 'lld-interview-framework'],
  related: ['cs-ticket-booking', 'distributed-locks', 'transactions-acid', 'idempotency-exactly-once', 'lld-parking-lot', 'lld-food-ordering'],
  summary: 'Design the in-memory core of a movie ticket booking system. The model separates physical seats from per-show seat state, holds seats with an expiring lock while the user pays, drives a booking through a guarded state machine and prevents double booking with per-seat atomic operations and all-or-nothing multi-seat locking.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design the **booking core of a movie ticket platform** (BookMyShow, Fandango). Cities have theaters; theaters have screens; screens show movies at scheduled times. A user picks a show, picks seats on a seat map, pays, and gets a confirmed booking. Two users looking at the same seat map must never both end up with the same seat." },
        { t: 'p', text: "Two ideas make this problem what it is. First, **a seat is not a seat-in-a-show**: seat A1 on Screen 2 is a fixed physical object, while 'A1 for the 7 pm show' is a thing that can be free, held or sold. Second, **selecting is not buying**: between clicking a seat and finishing payment, the system must keep the seat off the market for a short time, then give it back if the user walks away. That is the **temporary seat lock with expiry**, and it is the heart of the question." },
        { t: 'callout', kind: 'note', title: 'LLD here, HLD elsewhere', text: "This page is the object model and concurrency inside one service. The distributed system view (sharded inventory, Redis locks, payment webhooks, queue for flash sales) is in [[cs-ticket-booking]]. Interviewers often start at LLD and ask you to scale it, so read both." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Is the scope one theater or many cities? (Model cities/theaters but design the booking core for one service instance.)",
          "Seat types and pricing: regular, premium, recliner; price per type per show? (Yes, price table on the show.)",
          "How long may a user hold seats before paying? (Assume 5 minutes.)",
          "Can one booking contain several seats? Must it be all-or-nothing? (Yes and yes.)",
          "Cancellation and refunds? (Cancel allowed before the show; refund via the gateway.)",
          "Do we need to model food, offers, wallet, or seat-level pricing? (Out of scope, extension points noted.)",
          "What if payment succeeds but the lock expired in the meantime? (Must not double sell: we refund. Interviewers love this.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Browse shows and see per-seat availability for a show.",
          "Select one or more seats: the system locks them for a user for a fixed time or fails without locking any.",
          "Pay for the held seats; on success the booking is confirmed and the seats become permanently booked for that show.",
          "If the user does not pay in time, the hold expires and the seats return to the pool.",
          "Cancel a confirmed booking: seats are freed, payment refunded.",
          "Exactly one of several concurrent buyers wins a given seat."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**No double booking**, ever (the invariant that defines success).",
          "**Responsive under contention:** a popular show opening sales means thousands of users on the same seats; a failed lock must return quickly, not wait.",
          "**Self-healing:** abandoned holds disappear without operator action.",
          "**Extensible:** pricing, payment providers, seat types.",
          "**Testable:** injected clock and payment gateway."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Search and recommendations, user accounts, notifications, discounts, GST/fees, theater onboarding admin, and actual payment integration. We model payment as an interface." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Movie', '`record Movie`', 'Immutable catalog data.'],
          ['Theater, Screen', '`class Theater`, `class Screen`', 'Physical hierarchy. A Screen owns its list of physical `Seat`s. Theater is mostly a grouping with a city.'],
          ['Seat (row, number, type)', '`record Seat` + `enum SeatType`', 'Static layout. Identity A1, B3. No state: the same Seat is reused by every show.'],
          ['Show (movie at time on a screen)', '`class Show`', 'The unit of inventory. Owns the price table and one `ShowSeat` per physical seat.'],
          ['Seat in a show: free / held / sold', '`class ShowSeat` + `enum SeatState`', 'The contended resource. Carries state, holder and lock expiry. All concurrency control sits here.'],
          ['Select seats, hold', '`BookingService.hold`', 'Atomic all-or-nothing acquisition of ShowSeats.'],
          ['Booking', '`class Booking` + `enum BookingStatus`', 'Aggregates seats, amount, owner and a lifecycle: PENDING, CONFIRMED, CANCELLED, EXPIRED.'],
          ['Pay', '`interface PaymentGateway`', 'Cards, UPI, wallets: strategy. Also needs `refund`.'],
          ['Cancel / expire', '`BookingService.cancel`, `expireStale`', 'State transitions that must release the seats.']
        ], caption: 'The Seat / ShowSeat split is the key modelling step.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`Theater` **has many** `Screen`; `Screen` **has many** `Seat`.",
          "`Show` **is of** one `Movie`, **runs on** one `Screen`, **has many** `ShowSeat` (one per `Seat` of that screen).",
          "`Booking` **references** one `Show` and a set of seat ids; it **owns** a status and a payment attempt."
        ] },
        { t: 'callout', kind: 'tip', title: 'Where does the lock go?', text: "On `ShowSeat`, never on `Seat` (that would lock the seat for all shows) and never on `Show` (that would serialise every buyer of a popular show). The smallest object that is both shared and contended carries the lock: per-seat granularity lets 500 users book 500 different seats in parallel." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Static layout and inventory: physical seats are shared, ShowSeat is per show.',
          nodes: [
            { id: 'th', label: 'Theater', kind: 'service', sub: 'name, city' },
            { id: 'sc', label: 'Screen', kind: 'service', sub: 'seats' },
            { id: 'seat', label: 'Seat', kind: 'db', sub: 'row, number, SeatType' },
            { id: 'show', label: 'Show', kind: 'service', sub: 'movie, start, prices' },
            { id: 'mv', label: 'Movie', kind: 'db' },
            { id: 'ss', label: 'ShowSeat', kind: 'cache', sub: 'state, holder, lockedUntil' }
          ],
          edges: [
            { from: 'th', to: 'sc', label: 'has-many' },
            { from: 'sc', to: 'seat', label: 'has-many' },
            { from: 'show', to: 'sc', label: 'runs-on' },
            { from: 'show', to: 'mv', label: 'plays' },
            { from: 'show', to: 'ss', label: 'has-many' },
            { from: 'ss', to: 'seat', label: 'wraps' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Behaviour: the service orchestrates seats, bookings and the payment strategy.',
          nodes: [
            { id: 'svc', label: 'BookingService', kind: 'service', sub: 'hold, pay, cancel' },
            { id: 'bk', label: 'Booking', kind: 'db', sub: 'BookingStatus' },
            { id: 'ss', label: 'ShowSeat', kind: 'cache', sub: 'tryLock, confirm, release' },
            { id: 'pg', label: 'PaymentGateway', kind: 'external', sub: 'interface' },
            { id: 'card', label: 'CardGateway', kind: 'service' }
          ],
          edges: [
            { from: 'svc', to: 'bk', label: 'creates' },
            { from: 'svc', to: 'ss', label: 'locks' },
            { from: 'svc', to: 'pg', label: 'uses' },
            { from: 'card', to: 'pg', label: 'implements', dashed: true },
            { from: 'bk', to: 'ss', label: 'holds ids of' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Booking state machine. Illegal transitions throw.',
          nodes: [
            { id: 'pend', label: 'PENDING', kind: 'service' },
            { id: 'conf', label: 'CONFIRMED', kind: 'service' },
            { id: 'exp', label: 'EXPIRED', kind: 'service' },
            { id: 'canc', label: 'CANCELLED', kind: 'service' }
          ],
          edges: [
            { from: 'pend', to: 'conf', label: 'payment ok + seats confirmed' },
            { from: 'pend', to: 'exp', label: 'lock TTL passed' },
            { from: 'pend', to: 'canc', label: 'user abandons' },
            { from: 'conf', to: 'canc', label: 'cancel + refund' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern / technique', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['State machine (enum with allowed transitions)', "A booking must never jump from EXPIRED to CONFIRMED or from CONFIRMED to PENDING. Centralising the legal transitions makes every illegal path throw.", "Free `setStatus(...)` calls from service code: any bug silently corrupts state. A full State-pattern class per status was rejected as heavy: states have no behaviour of their own, only legal-next sets (see [[patterns-behavioral]])."],
          ['Strategy: `PaymentGateway`', "Card, UPI and wallet differ. Tests need a fake that fails on demand.", "`if (method == CARD)` in the service: closed to extension and untestable."],
          ['Per-resource atomic operations on `ShowSeat`', "The contended state is one seat in one show. A tiny synchronized method per seat gives fine-grained safety.", "A `synchronized` booking method on the service: serialises all customers of all shows. A lock per show: serialises the whole show."],
          ['Lazy expiry (check timestamp on access) plus an optional sweeper', "Expired holds must vanish without a perfectly timed background thread.", "A `ScheduledFuture` per hold: thousands of timers, lost on restart, and still racy. We compare `now` with `lockedUntil` whenever a seat is read or locked, so correctness never depends on a timer."],
          ['Immutable records for layout', "Seats, movies are shared by many shows and threads.", "Mutable Seat with a state field: would couple layout to a single show."],
          ['Dependency injection of clock and gateway', 'Time-travel tests for expiry; failing payments on demand.', "`Instant.now()` and a concrete gateway in the service."]
        ] }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "The invariant 'a ShowSeat is sold at most once' is enforced by three small synchronized methods on `ShowSeat` (`tryLock`, `confirm`, `release`). Multi-seat holds are made **all-or-nothing** by acquiring seats in a fixed sorted order and releasing everything acquired so far on the first failure. No code ever holds two seat monitors at once, so seat locking cannot deadlock." },
        { t: 'code', lang: 'java', caption: '1. Model: layout, show inventory, the contended ShowSeat',
          code: `import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

enum SeatType { REGULAR, PREMIUM, RECLINER }

enum SeatState { AVAILABLE, LOCKED, BOOKED }

record Movie(String id, String title, int minutes) {}

record Seat(String id, int row, int number, SeatType type) {}

class Screen {
    private final String name;
    private final List<Seat> seats;

    Screen(String name, List<Seat> seats) {
        this.name = name;
        this.seats = List.copyOf(seats);
    }

    String name() { return name; }
    List<Seat> seats() { return seats; }
}

class Theater {
    private final String name;
    private final String city;
    private final List<Screen> screens = new ArrayList<>();

    Theater(String name, String city) {
        this.name = name;
        this.city = city;
    }

    void addScreen(Screen s) { screens.add(s); }
    String name() { return name; }
    String city() { return city; }
}

/** One seat for one show: the single contended resource. Every transition is atomic. */
class ShowSeat {
    private final Seat seat;
    private SeatState state = SeatState.AVAILABLE;
    private String holder;
    private Instant lockedUntil;

    ShowSeat(Seat seat) { this.seat = seat; }

    synchronized boolean tryLock(String user, Instant now, Duration ttl) {
        if (state == SeatState.BOOKED) return false;
        boolean heldByOther = state == SeatState.LOCKED && now.isBefore(lockedUntil) && !user.equals(holder);
        if (heldByOther) return false; // an expired lock counts as free
        state = SeatState.LOCKED;
        holder = user;
        lockedUntil = now.plus(ttl);
        return true;
    }

    synchronized boolean confirm(String user, Instant now) {
        if (state == SeatState.LOCKED && user.equals(holder) && now.isBefore(lockedUntil)) {
            state = SeatState.BOOKED;
            return true;
        }
        return false;
    }

    /** Frees a lock held by user, or a booking owned by user (used for cancel and rollback). */
    synchronized void release(String user) {
        if ((state == SeatState.LOCKED || state == SeatState.BOOKED) && user.equals(holder)) {
            state = SeatState.AVAILABLE;
            holder = null;
            lockedUntil = null;
        }
    }

    synchronized SeatState stateAt(Instant now) {
        if (state == SeatState.LOCKED && !now.isBefore(lockedUntil)) return SeatState.AVAILABLE;
        return state;
    }

    Seat seat() { return seat; }
}

class Show {
    private final String id;
    private final Movie movie;
    private final Instant startTime;
    private final Map<SeatType, BigDecimal> prices;
    private final Map<String, ShowSeat> seats = new LinkedHashMap<>(); // fixed after construction

    Show(String id, Movie movie, Screen screen, Instant startTime, Map<SeatType, BigDecimal> prices) {
        this.id = id;
        this.movie = movie;
        this.startTime = startTime;
        this.prices = Map.copyOf(prices);
        for (Seat s : screen.seats()) seats.put(s.id(), new ShowSeat(s));
    }

    ShowSeat seat(String seatId) {
        ShowSeat ss = seats.get(seatId);
        if (ss == null) throw new IllegalArgumentException("No such seat in show " + id + ": " + seatId);
        return ss;
    }

    BigDecimal priceOf(SeatType type) { return prices.get(type); }
    String id() { return id; }
    Movie movie() { return movie; }
    Instant startTime() { return startTime; }

    List<String> availableSeatIds(Instant now) {
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, ShowSeat> e : seats.entrySet()) {
            if (e.getValue().stateAt(now) == SeatState.AVAILABLE) out.add(e.getKey());
        }
        return out;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. Booking state machine and payment strategy',
          code: `enum BookingStatus {
    PENDING, CONFIRMED, EXPIRED, CANCELLED;

    boolean canMoveTo(BookingStatus next) {
        return switch (this) {
            case PENDING -> next == CONFIRMED || next == EXPIRED || next == CANCELLED;
            case CONFIRMED -> next == CANCELLED;
            case EXPIRED, CANCELLED -> false;
        };
    }
}

class Booking {
    private final String id;
    private final String userId;
    private final Show show;
    private final List<String> seatIds;
    private final BigDecimal amount;
    private final Instant expiresAt;
    private BookingStatus status = BookingStatus.PENDING;

    Booking(String id, String userId, Show show, List<String> seatIds, BigDecimal amount, Instant expiresAt) {
        this.id = id;
        this.userId = userId;
        this.show = show;
        this.seatIds = List.copyOf(seatIds);
        this.amount = amount;
        this.expiresAt = expiresAt;
    }

    synchronized void transition(BookingStatus next) {
        if (!status.canMoveTo(next)) {
            throw new IllegalStateException("Illegal transition " + status + " -> " + next);
        }
        status = next;
    }

    synchronized BookingStatus status() { return status; }
    String id() { return id; }
    String userId() { return userId; }
    Show show() { return show; }
    List<String> seatIds() { return seatIds; }
    BigDecimal amount() { return amount; }
    Instant expiresAt() { return expiresAt; }

    @Override
    public String toString() { return id + " " + status() + " seats=" + seatIds + " amount=" + amount; }
}

interface PaymentGateway {
    boolean charge(String bookingId, BigDecimal amount);
    void refund(String bookingId, BigDecimal amount);
}

class FakeGateway implements PaymentGateway {
    @Override
    public boolean charge(String bookingId, BigDecimal amount) {
        System.out.println("  charged " + amount + " for " + bookingId);
        return true;
    }

    @Override
    public void refund(String bookingId, BigDecimal amount) {
        System.out.println("  refunded " + amount + " for " + bookingId);
    }
}

class SeatUnavailableException extends IllegalStateException {
    SeatUnavailableException(String seatId) { super("Seat not available: " + seatId); }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Booking service: hold, pay, cancel, expire',
          code: `class BookingService {
    private static final Duration HOLD_TTL = Duration.ofMinutes(5);

    private final PaymentGateway gateway;
    private final Supplier<Instant> clock;
    private final Map<String, Booking> bookings = new ConcurrentHashMap<>();
    private final AtomicLong seq = new AtomicLong(500);

    BookingService(PaymentGateway gateway, Supplier<Instant> clock) {
        this.gateway = gateway;
        this.clock = clock;
    }

    /** All-or-nothing: either every requested seat is locked for the user, or none is. */
    Booking hold(String userId, Show show, List<String> requestedSeatIds) {
        Instant now = clock.get();
        List<ShowSeat> acquired = new ArrayList<>();
        // Sorted, de-duplicated order. Not needed for deadlock-freedom here (each tryLock is
        // non-blocking) but it makes behaviour deterministic and ready for lock-based stores.
        for (String seatId : new TreeSet<>(requestedSeatIds)) {
            ShowSeat ss = show.seat(seatId);
            if (!ss.tryLock(userId, now, HOLD_TTL)) {
                for (ShowSeat done : acquired) done.release(userId); // roll back partial holds
                throw new SeatUnavailableException(seatId);
            }
            acquired.add(ss);
        }
        BigDecimal total = BigDecimal.ZERO;
        List<String> ids = new ArrayList<>();
        for (ShowSeat ss : acquired) {
            total = total.add(show.priceOf(ss.seat().type()));
            ids.add(ss.seat().id());
        }
        Booking booking = new Booking("BK" + seq.incrementAndGet(), userId, show, ids, total, now.plus(HOLD_TTL));
        bookings.put(booking.id(), booking);
        return booking;
    }

    Booking pay(String bookingId) {
        Booking b = find(bookingId);
        synchronized (b) { // serialises pay/cancel/expire for THIS booking only
            if (b.status() != BookingStatus.PENDING) {
                throw new IllegalStateException("Booking is " + b.status());
            }
            Instant now = clock.get();
            if (!now.isBefore(b.expiresAt())) {
                releaseSeats(b);
                b.transition(BookingStatus.EXPIRED);
                throw new IllegalStateException("Hold expired for " + b.id());
            }
            if (!gateway.charge(b.id(), b.amount())) {
                throw new IllegalStateException("Payment declined; seats remain held until expiry");
            }
            List<ShowSeat> confirmed = new ArrayList<>();
            for (String seatId : b.seatIds()) {
                ShowSeat ss = b.show().seat(seatId);
                if (!ss.confirm(b.userId(), clock.get())) {
                    // lost the hold while paying (slow gateway): undo and refund, never double sell
                    for (ShowSeat c : confirmed) c.release(b.userId());
                    gateway.refund(b.id(), b.amount());
                    releaseSeats(b);
                    b.transition(BookingStatus.EXPIRED);
                    throw new IllegalStateException("Seats lost during payment; refunded " + b.id());
                }
                confirmed.add(ss);
            }
            b.transition(BookingStatus.CONFIRMED);
            return b;
        }
    }

    void cancel(String bookingId) {
        Booking b = find(bookingId);
        synchronized (b) {
            BookingStatus before = b.status();
            b.transition(BookingStatus.CANCELLED); // throws if EXPIRED or CANCELLED
            releaseSeats(b);
            if (before == BookingStatus.CONFIRMED) gateway.refund(b.id(), b.amount());
        }
    }

    /** Sweeper entry point. Correctness never depends on it; it only tidies abandoned bookings. */
    int expireStale() {
        int count = 0;
        Instant now = clock.get();
        for (Booking b : bookings.values()) {
            synchronized (b) {
                if (b.status() == BookingStatus.PENDING && !now.isBefore(b.expiresAt())) {
                    releaseSeats(b);
                    b.transition(BookingStatus.EXPIRED);
                    count++;
                }
            }
        }
        return count;
    }

    private void releaseSeats(Booking b) {
        for (String seatId : b.seatIds()) b.show().seat(seatId).release(b.userId());
    }

    private Booking find(String id) {
        Booking b = bookings.get(id);
        if (b == null) throw new IllegalArgumentException("Unknown booking " + id);
        return b;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '4. Driver: contention, rollback, expiry (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        Screen screen = new Screen("Screen 1", List.of(
                new Seat("A1", 1, 1, SeatType.REGULAR),
                new Seat("A2", 1, 2, SeatType.REGULAR),
                new Seat("B1", 2, 1, SeatType.PREMIUM)));
        Theater theater = new Theater("PVR Orion", "Bengaluru");
        theater.addScreen(screen);

        Instant[] now = { Instant.parse("2025-05-01T10:00:00Z") };
        Show show = new Show("S1", new Movie("M1", "Interstellar", 169), screen,
                Instant.parse("2025-05-01T19:00:00Z"),
                Map.of(SeatType.REGULAR, new BigDecimal("200"), SeatType.PREMIUM, new BigDecimal("350")));
        BookingService svc = new BookingService(new FakeGateway(), () -> now[0]);

        Booking alice = svc.hold("alice", show, List.of("A1", "A2"));
        System.out.println("alice holds: " + alice);
        try {
            svc.hold("bob", show, List.of("B1", "A2")); // A2 is taken: nothing may stay locked
        } catch (SeatUnavailableException e) {
            System.out.println("bob failed: " + e.getMessage());
        }
        System.out.println("available now: " + show.availableSeatIds(now[0]));

        now[0] = now[0].plusSeconds(6 * 60); // alice dawdles past the 5 minute hold
        System.out.println("available after 6 min: " + show.availableSeatIds(now[0]));
        Booking bob = svc.hold("bob", show, List.of("A1", "B1"));
        System.out.println("bob holds: " + bob);
        try {
            svc.pay(alice.id());
        } catch (IllegalStateException e) {
            System.out.println("alice pay: " + e.getMessage());
        }
        System.out.println("bob pays: " + svc.pay(bob.id()));
        svc.cancel(bob.id());
        System.out.println("after cancel: " + show.availableSeatIds(now[0]));
    }
}

/* Expected output:
alice holds: BK501 PENDING seats=[A1, A2] amount=400
bob failed: Seat not available: A2
available now: [B1]
available after 6 min: [A1, A2, B1]
bob holds: BK502 PENDING seats=[A1, B1] amount=550
alice pay: Hold expired for BK501
  charged 550 for BK502
bob pays: BK502 CONFIRMED seats=[A1, B1] amount=550
  refunded 550 for BK502
after cancel: [A1, A2, B1]
*/`
        }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Hold then pay: the happy path with the lock window.',
          actors: [
            { id: 'u', label: 'User' },
            { id: 'svc', label: 'BookingService' },
            { id: 'ss', label: 'ShowSeat(s)' },
            { id: 'pg', label: 'PaymentGateway' }
          ],
          steps: [
            { from: 'u', to: 'svc', text: 'hold(user, show, [A1, A2])' },
            { from: 'svc', to: 'ss', text: 'tryLock(A1) then tryLock(A2)', note: 'each atomic; any failure releases the ones already taken' },
            { from: 'ss', to: 'svc', text: 'locked until now+5min', dashed: true },
            { from: 'svc', to: 'u', text: 'Booking PENDING, expiresAt', dashed: true },
            { from: 'u', to: 'svc', text: 'pay(bookingId)' },
            { from: 'svc', to: 'pg', text: 'charge(bookingId, amount)' },
            { from: 'pg', to: 'svc', text: 'ok', dashed: true },
            { from: 'svc', to: 'ss', text: 'confirm(user) for each seat', note: 'LOCKED by user and not expired -> BOOKED' },
            { from: 'svc', to: 'u', text: 'Booking CONFIRMED', dashed: true }
          ] },
        { t: 'sequence', caption: 'Contention: two users select the same seat; and an expiry that frees it.',
          actors: [
            { id: 'a', label: 'Alice' },
            { id: 'b', label: 'Bob' },
            { id: 'ss', label: 'ShowSeat A2' }
          ],
          steps: [
            { from: 'a', to: 'ss', text: 'tryLock(alice, t0)' },
            { from: 'ss', to: 'a', text: 'true (LOCKED until t0+5m)', dashed: true },
            { from: 'b', to: 'ss', text: 'tryLock(bob, t0+1m)' },
            { from: 'ss', to: 'b', text: 'false: held by other, not expired', dashed: true },
            { from: 'b', to: 'ss', text: 'tryLock(bob, t0+6m)' },
            { from: 'ss', to: 'b', text: 'true: previous lock expired, treated as free', dashed: true },
            { from: 'a', to: 'ss', text: 'confirm(alice, t0+7m)' },
            { from: 'ss', to: 'a', text: 'false: holder is bob', dashed: true, note: 'alice must be refunded, never double sold' }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['Dynamic pricing (weekend, surge, last-seat)', "Introduce `PricingStrategy.price(Show, Seat, Instant)` and inject it into `BookingService.hold` instead of `show.priceOf`.", '`ShowSeat`, state machine, gateway'],
          ['New payment methods', "New `PaymentGateway` implementation; or a router gateway that picks by method.", 'Service, seats'],
          ['Seat categories or accessible seating', "Add enum constants; seat-level rules (companion seats) become a `SeatSelectionPolicy` validating the requested set before locking.", 'Locking mechanics'],
          ['Coupons and wallets', "A `Discount` applied to the total in `hold` (strategy) and an extra payment leg in `pay` (saga-like, compensate on failure).", 'ShowSeat'],
          ['Notifications (SMS on confirm, reminder)', "Observer published on booking transitions, see [[lld-notification]].", 'State machine'],
          ['Waitlist for a sold-out show', "Queue per show; on cancel or expiry hand the seat to the first waiter (like the hold queue in [[lld-library-management]]).", 'Payment'],
          ['Choose-any-N-seats (best available)', "A `SeatAllocator` strategy that picks seats and hands them to `hold`.", 'Hold/pay logic']
        ] }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'p', text: "This problem is chosen precisely because concurrency is the core. A strong answer **names the race before being asked** and gives an invariant to protect: *a ShowSeat is BOOKED by at most one booking, and a LOCKED seat has exactly one live holder.*" },
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Double booking of one seat', "Alice and Bob read AVAILABLE for A2 and both write LOCKED/BOOKED (check-then-act).", "`tryLock` is a single synchronized read-modify-write on that `ShowSeat`. Exactly one of two simultaneous callers sees AVAILABLE."],
          ['Partial multi-seat hold (A1 ok, A2 taken)', "Bob wants A1+A2, gets A1, fails on A2, leaves A1 locked for 5 minutes for nothing.", "All-or-nothing: on the first failure release every seat acquired so far. Two buyers wanting overlapping sets may both fail (livelock-ish) but the failure is fast, no one blocks, and a retry resolves it."],
          ['Deadlock on overlapping seat sets', "Alice locks A1 then waits for A2; Bob locks A2 then waits for A1.", "Never wait while holding. `tryLock` is non-blocking, so there is no hold-and-wait. If seats were locked in a blocking store, acquire in a global sorted order."],
          ['Payment completes after lock expiry', "Gateway is slow; lock expires; another user locks the seat; the first payment returns success.", "`confirm` re-checks holder and expiry atomically. If it fails after charging, refund and expire the booking. Payment and seat confirmation are not atomic, so compensation is mandatory (the saga idea in [[saga-pattern]])."],
          ['Pay racing with cancel/expire sweeper', "The sweeper expires a booking at the exact moment the user pays.", "Pay, cancel and sweep all synchronize on the booking and re-check status inside; the state machine rejects an illegal second transition."],
          ['Stale reads on the seat map', "UI shows A2 free; by the time the user clicks, it is gone.", "Treat the map as advisory; `hold` is the authority and fails fast with a clear error."],
          ['Clock skew across nodes', "Two servers disagree about `now`, so a lock looks expired on one and live on another.", "Single authority for expiry: store `lockedUntil` using the database/Redis server clock, or one node per show. See distributed section."]
        ] },
        { t: 'compare', title: 'Locking granularity and mechanism', items: [
          { name: 'Per-seat atomic state (this design)', pros: ['Maximum parallelism: independent seats never contend', 'No deadlock (non-blocking tryLock)'], cons: ['Multi-seat holds need rollback', 'Hot seats (front row) still contend'], useWhen: 'default' },
          { name: 'Per-show lock', pros: ['Multi-seat holds are trivially atomic'], cons: ['Everyone buying the same show queues; a flash sale becomes a single-threaded bottleneck'], useWhen: 'small venues, low traffic' },
          { name: 'Global lock', pros: ['Simplest'], cons: ['Cannot scale beyond one core of throughput', 'Payment I/O inside would freeze the platform'], useWhen: 'never in production' },
          { name: 'Optimistic version check', pros: ['No lock held; works in any database'], cons: ['Retries under heavy contention', 'Needs a version column and conditional update'], useWhen: 'database-backed inventory' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The database translation', text: "`tryLock` becomes: `UPDATE show_seat SET state='LOCKED', holder=:u, locked_until=:t WHERE show_id=:s AND seat_id=:x AND (state='AVAILABLE' OR (state='LOCKED' AND locked_until < now()))`. If rows affected is 1 you own the seat. This is an atomic compare-and-set in SQL; no explicit lock needed. For multiple seats, run all updates in one transaction and roll back if any updates fewer rows than expected ([[transactions-acid]])." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. How do you release expired locks: timer, sweeper or lazy check?' },
        { t: 'p', text: "Lazy check is the source of truth: every read and every lock attempt compares `now` with `lockedUntil`, so an expired lock is simply treated as free. A periodic sweeper is optional housekeeping (it flips abandoned bookings to EXPIRED and keeps counters tidy). Per-hold timers are the worst option: many objects, lost on restart, and they still need the lazy check to be correct." },
        { t: 'h', text: '2. Now make it distributed: 20 service instances, 1 million users, one hot show.' },
        { t: 'p', text: "The seat state moves to a shared store. Options: a relational row per ShowSeat with the conditional UPDATE above (simple, correct, limited by one primary), or Redis `SET key value NX PX 300000` per seat with a Lua script for multi-seat all-or-nothing, with the database as the final authority on BOOKED. For a flash sale, put a virtual waiting room/queue in front to meter users into the booking flow and partition inventory by show id so each show maps to one shard. Full treatment in [[cs-ticket-booking]] and [[distributed-locks]]; fencing tokens matter if a slow client acts after its lock expired." },
        { t: 'h', text: '3. Payment succeeded but the confirmation call crashed. What now?' },
        { t: 'p', text: "Make `pay` idempotent: the booking id is the idempotency key sent to the gateway, and the confirm step is retryable because `confirm` on a seat already BOOKED by the same user can be treated as success. A recovery job scans bookings that are PENDING with a successful charge and completes or refunds them. See [[idempotency-exactly-once]]." },
        { t: 'h', text: '4. How would you show live seat availability to thousands of viewers?' },
        { t: 'p', text: "Read path is separate from the write path: publish seat state changes as events, maintain a cached seat map per show, and push diffs to clients (polling or WebSocket). The map can be slightly stale; `hold` is authoritative." },
        { t: 'h', text: '5. What if two users each want 4 adjacent seats in the same row?' },
        { t: 'p', text: "Add a `SeatAllocator` that picks the best adjacent block from a snapshot, then tries `hold`. If it fails because a seat was taken, recompute from a fresh snapshot and retry a bounded number of times. This keeps the locking layer ignorant of adjacency rules." },
        { t: 'h', text: '6. How do you test the no-double-booking property?' },
        { t: 'p', text: "Spawn N threads using a `CountDownLatch` start gate, each calling `hold` for the same seat; assert exactly one success and N-1 `SeatUnavailableException`. Repeat for overlapping sets (A1+A2 vs A2+A3) and assert that confirmed bookings never share a seat. Use a controllable clock for expiry cases." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Modelling', 'Seat has a status field shared by all shows.', 'Seat vs ShowSeat, Show as the inventory unit, Booking with explicit lifecycle.'],
          ['Seat lock', "'Mark as locked and use a timer'.", 'Lock with holder and expiry, lazy expiry as correctness, sweeper as housekeeping, all-or-nothing multi-seat.'],
          ['State machine', 'String statuses, free assignment.', 'Enum with allowed transitions; illegal transitions throw; every transition site re-checks status.'],
          ['Concurrency', "'Use synchronized' on the booking method.", 'Per-seat atomic ops, no hold-and-wait, payment/expiry race handled with refund compensation, DB conditional update equivalent.'],
          ['Failure handling', 'Assumes payment is instant and atomic.', 'Declined payment, slow payment past expiry, crash after charge, idempotency key.'],
          ['Scale discussion', 'Add more servers.', 'Where authority lives (DB row or Redis with TTL), waiting room, partition by show, read path separated.'],
          ['Testability', 'Thread.sleep to test expiry.', 'Injected clock and fake gateway; race test with latch.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'Physical seats are static; ShowSeat is the per-show contended resource with state, holder and expiry. Holding is all-or-nothing using atomic per-seat tryLock with rollback; expiry is lazy so correctness never depends on a timer. A booking is a guarded state machine; payment and seat confirmation are not atomic, so a late payment is refunded rather than double selling. In a distributed deployment the same compare-and-set becomes a conditional SQL update or a Redis TTL lock.'" }
      ]
    }
  ],
  takeaways: [
    "Separate the static Seat from the per-show ShowSeat; the ShowSeat is the contended resource and carries state, holder and expiry.",
    "Selecting is not buying: a temporary lock with a TTL holds seats while the user pays, and expired locks are simply treated as free.",
    "Make every ShowSeat transition (tryLock, confirm, release) one atomic operation; that alone prevents double booking.",
    "Multi-seat holds are all-or-nothing: on the first failure release the seats already acquired. Non-blocking tryLock cannot deadlock.",
    "Payment and seat confirmation are not atomic. Re-check the hold at confirm time and refund if it was lost; never double sell.",
    "Model BookingStatus as a state machine with allowed transitions so illegal jumps throw.",
    "Lazy expiry is the correctness mechanism; a sweeper is only housekeeping.",
    "In a database the same idea is a conditional UPDATE whose affected row count tells you whether you won."
  ],
  interviewQuestions: [
    { q: 'Design the seat-selection and booking flow of a movie ticket system so no seat is sold twice.', level: 'SDE-2', hint: 'ShowSeat, atomic tryLock with expiry, confirm re-check.',
      answer: ['Separate Seat (layout) from ShowSeat (per-show state AVAILABLE/LOCKED/BOOKED, holder, lockedUntil).', 'hold: atomic tryLock per seat, all-or-nothing with rollback; booking PENDING with expiry.', 'pay: charge, then confirm each seat requiring still-valid holder lock; else refund and expire.', 'Expiry is lazy (compare timestamps), sweeper optional.'] },
    { q: 'How do you implement the 5-minute seat hold without a timer per seat?', level: 'SDE-2', hint: 'Store lockedUntil and compare on access.',
      answer: ['Store holder and lockedUntil with the lock.', 'tryLock treats an expired lock as free; confirm requires now before lockedUntil.', 'A periodic sweeper only updates booking statuses and metrics.', 'In SQL or Redis, the same: conditional update with locked_until < now() or a key TTL.'] },
    { q: 'A user pays successfully, but their seat lock expired during payment and another user took the seat. What do you do?', level: 'SDE-2', hint: 'Payment and seat confirmation are not atomic.',
      answer: ['confirm re-checks holder and expiry atomically and returns false.', 'Refund the payment, release any confirmed seats, mark the booking EXPIRED and tell the user.', 'Reduce the window: extend or re-validate the hold just before charging.', 'Make charge and refund idempotent using the booking id.'] },
    { q: 'Two users select overlapping sets of seats at the same time. How do you avoid deadlock and partial holds?', level: 'SDE-2', hint: 'No hold-and-wait; rollback on failure.',
      answer: ['tryLock is non-blocking; on failure release already acquired seats and fail fast.', 'With blocking locks (DB rows) acquire in a global sorted order.', 'Optionally retry a bounded number of times with jitter.', 'Mention fairness is not guaranteed; a waiting room provides it at scale.'] },
    { q: 'Scale this to a distributed system with a flash sale.', level: 'SDE-2', hint: 'Authoritative store, conditional update, queue in front.',
      answer: ['Seat state in a shared store: SQL row with conditional UPDATE, or Redis NX with TTL, with DB as truth for BOOKED.', 'Partition by show id; waiting room to meter admissions.', 'Idempotent payment with webhook reconciliation and a recovery job.', 'Read path through cached seat maps and event pushes.'] }
  ],
  quiz: [
    { q: 'Where should the per-show state of a seat (available, locked, booked) live?',
      options: ['On the Seat that belongs to the Screen', 'On a ShowSeat that belongs to one Show', 'On the User object as a list of seats', 'On the Theater'], answer: 1,
      explain: 'A physical seat is reused by every show on that screen. Putting state on Seat would make A1 booked for the 4 pm show appear booked at 7 pm. The ShowSeat is the per-show resource. User and Theater do not own seat state.' },
    { q: 'A seat lock has lockedUntil = 10:05. At 10:06 another user calls tryLock. What should happen?',
      options: ['Fail until a sweeper clears the lock', 'Succeed only if the original holder released it', 'Throw an exception because the seat is inconsistent', 'Succeed, because an expired lock counts as free'], answer: 3,
      explain: 'Correctness must not depend on a background timer firing exactly on time, so the lock check compares the clock with lockedUntil and treats an expired lock as available. Waiting for a sweeper would make seats unavailable for an arbitrary extra period.' },
    { q: 'A synchronized method on BookingService.hold protects the seats. Which is the strongest criticism?',
      options: ['It serialises all bookings of all shows, making throughput the speed of one thread', 'It does not prevent double booking', 'It cannot be combined with payment', 'It breaks the state machine'], answer: 0,
      explain: 'It is correct but needlessly coarse: independent seats and shows queue behind each other, and any slow call inside makes everyone wait. Per-seat atomic operations give the same safety with parallelism.' },
    { q: 'Payment succeeds, then confirm() returns false for one seat because the hold expired and another user locked it. The right response is:',
      options: ['Book the seat anyway; the user paid', 'Ignore the failure and mark the booking CONFIRMED', 'Release the confirmed seats, refund, mark the booking EXPIRED and notify the user', 'Retry confirm in a loop until it works'], answer: 2,
      explain: 'Selling a seat that another user now holds is a double booking, the one invariant that must hold. The payment must be compensated. Retrying cannot succeed because another holder owns the lock.' },
    { q: 'Bob locks A1 successfully, then fails on A2. What must the service do?',
      options: ['Keep A1 locked so he can try again quickly', 'Lock A3 instead automatically', 'Release A1 and report failure so no seats are held for a booking that cannot happen', 'Convert A1 to BOOKED'], answer: 2,
      explain: 'Multi-seat bookings are all-or-nothing. Leaving A1 held strands it for the TTL and blocks other buyers for a booking that will never complete. Substituting seats silently changes the order and booking is not yet paid.' },
    { q: 'How does a database implement tryLock without explicit locks?',
      options: ['SELECT then UPDATE in two statements', 'Sleeping until the row is free', 'Caching the seat state in the app', 'A conditional UPDATE (AVAILABLE or expired) and checking that exactly one row was affected'], answer: 3,
      explain: 'Select-then-update is check-then-act and races. A single conditional UPDATE is atomic in the database; the affected-row count tells you whether you won. It needs no sleeping or app cache.' }
  ],
  flashcards: [
    { front: 'Seat vs ShowSeat?', back: 'Seat is static physical layout, shared by all shows. ShowSeat is the same seat for one show with state, holder and lock expiry: the contended resource.' },
    { front: 'How is an expiring seat lock implemented?', back: 'Store holder and lockedUntil; treat a lock whose lockedUntil has passed as free on every access. A sweeper is optional housekeeping.' },
    { front: 'How do multi-seat holds stay all-or-nothing?', back: 'Try-lock each seat in order; on the first failure release the ones already acquired and fail fast.' },
    { front: 'What if payment succeeds after the lock expired and someone else locked the seat?', back: 'confirm() fails atomically; refund, release seats, mark the booking EXPIRED. Never double sell.' },
    { front: 'Why not lock the whole show?', back: 'It serialises all buyers of a popular show; per-seat atomic state lets independent seats be booked in parallel.' },
    { front: 'Allowed booking transitions?', back: 'PENDING to CONFIRMED, EXPIRED or CANCELLED; CONFIRMED to CANCELLED; EXPIRED and CANCELLED are terminal.' },
    { front: 'SQL form of tryLock?', back: 'UPDATE ... SET state=LOCKED, holder, locked_until WHERE seat is AVAILABLE or lock expired; success iff 1 row affected.' }
  ],
  resources: [
    { title: 'State pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring Guru', why: 'Background for the booking lifecycle, and when an enum with transitions is enough versus full state classes.', free: true },
    { title: 'Redis SET command (NX, PX options)', url: 'https://redis.io/docs/latest/commands/set/', type: 'docs', author: 'Redis', why: 'The primitive behind TTL seat locks in a distributed deployment.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapters on transactions and distributed locks explain why check-then-act and lock expiry need fencing.', free: false }
  ],
  viz: []
});
