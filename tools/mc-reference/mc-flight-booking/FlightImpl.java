import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

/** Reference solution: one lock per flight guards capacity, active holds and confirmed seats together. */
class FlightImpl implements FlightSystem {
    private static final class BookingState {
        final Booking booking;
        boolean cancelled;
        long refund;
        BookingState(Booking b) { booking = b; }
    }

    private static final class Inventory {
        final ReentrantLock lock = new ReentrantLock();
        final Flight flight;
        int booked;
        final Map<String, Hold> holds = new HashMap<>();
        final Map<String, BookingState> bookings = new HashMap<>();
        Inventory(Flight f) { flight = f; }

        void purge(LocalDateTime now) { holds.values().removeIf(h -> !now.isBefore(h.expiresAt())); }

        int free(LocalDateTime now) {
            purge(now);
            return flight.seats() - booked - holds.values().stream().mapToInt(Hold::seats).sum();
        }
    }

    private final Clock clock;
    private final Map<String, Inventory> inventories = new ConcurrentHashMap<>();
    private final Map<String, String> holdToFlight = new ConcurrentHashMap<>();
    private final Map<String, String> bookingToFlight = new ConcurrentHashMap<>();
    private final AtomicLong seq = new AtomicLong();

    FlightImpl(Clock clock) { this.clock = clock; }

    private LocalDateTime now() { return LocalDateTime.now(clock); }

    public void addFlight(Flight f) {
        if (f.id() == null || f.source() == null || f.destination() == null || f.departure() == null || f.arrival() == null)
            throw new IllegalArgumentException("missing field");
        if (f.source().equals(f.destination())) throw new IllegalArgumentException("source equals destination");
        if (!f.arrival().isAfter(f.departure())) throw new IllegalArgumentException("arrival must be after departure");
        if (f.price() < 0 || f.seats() < 1) throw new IllegalArgumentException("price >= 0 and seats >= 1 required");
        if (inventories.putIfAbsent(f.id(), new Inventory(f)) != null) throw new IllegalArgumentException("duplicate flight " + f.id());
    }

    private static boolean matches(Flight f, SearchFilter s) {
        return (s.meal() == null || f.meals().contains(s.meal()))
                && (s.airline() == null || s.airline().equals(f.airline()))
                && (s.maxPrice() == null || f.price() <= s.maxPrice());
    }

    private List<Flight> candidates(SearchFilter filter) {
        List<Flight> list = new ArrayList<>();
        for (Inventory inv : inventories.values()) if (matches(inv.flight, filter)) list.add(inv.flight);
        list.sort(Comparator.comparing(Flight::departure).thenComparing(Flight::id));
        return list;
    }

    public List<Flight> searchDirect(String source, String destination, SearchFilter filter) {
        List<Flight> out = new ArrayList<>();
        for (Flight f : candidates(filter)) if (f.source().equals(source) && f.destination().equals(destination)) out.add(f);
        out.sort(Comparator.comparingLong(Flight::price).thenComparing(Flight::departure).thenComparing(Flight::id));
        return out;
    }

    public Optional<Itinerary> cheapest(String source, String destination, SearchFilter filter, Duration minLayover) {
        return best(source, destination, filter, minLayover,
                Comparator.comparingLong(Itinerary::totalPrice).thenComparingInt(Itinerary::hops));
    }

    public Optional<Itinerary> fewestHops(String source, String destination, SearchFilter filter, Duration minLayover) {
        return best(source, destination, filter, minLayover,
                Comparator.comparingInt(Itinerary::hops).thenComparingLong(Itinerary::totalPrice));
    }

    /** Flights in departure order: any usable predecessor departs strictly earlier, so one pass suffices. */
    private Optional<Itinerary> best(String source, String destination, SearchFilter filter, Duration layover,
                                     Comparator<Itinerary> order) {
        List<Flight> flights = candidates(filter);
        Map<String, Itinerary> bestEnding = new HashMap<>();
        Itinerary answer = null;
        for (Flight f : flights) {
            Itinerary choice = f.source().equals(source) ? new Itinerary(List.of(f)) : null;
            for (Flight g : flights) {
                Itinerary prev = bestEnding.get(g.id());
                if (prev == null || !g.destination().equals(f.source())) continue;
                if (g.arrival().plus(layover).isAfter(f.departure())) continue;
                List<Flight> legs = new ArrayList<>(prev.legs());
                legs.add(f);
                Itinerary cand = new Itinerary(List.copyOf(legs));
                if (choice == null || order.compare(cand, choice) < 0) choice = cand;
            }
            if (choice == null) continue;
            bestEnding.put(f.id(), choice);
            if (f.destination().equals(destination) && (answer == null || order.compare(choice, answer) < 0)) answer = choice;
        }
        return Optional.ofNullable(answer);
    }

    private Inventory inventory(String flightId) {
        Inventory inv = inventories.get(flightId);
        if (inv == null) throw new NotFoundException("flight " + flightId);
        return inv;
    }

    public int availableSeats(String flightId) {
        Inventory inv = inventory(flightId);
        inv.lock.lock();
        try { return inv.free(now()); } finally { inv.lock.unlock(); }
    }

    public Hold hold(String flightId, String userId, int seats, Duration ttl) {
        if (seats < 1) throw new IllegalArgumentException("seats must be >= 1");
        if (ttl == null || ttl.isZero() || ttl.isNegative()) throw new IllegalArgumentException("ttl must be positive");
        Inventory inv = inventory(flightId);
        inv.lock.lock();
        try {
            LocalDateTime now = now();
            int free = inv.free(now);
            if (free < seats) throw new SoldOutException("only " + free + " seats left on " + flightId);
            Hold h = new Hold("H" + seq.incrementAndGet(), flightId, userId, seats, now.plus(ttl));
            inv.holds.put(h.id(), h);
            holdToFlight.put(h.id(), flightId);
            return h;
        } finally { inv.lock.unlock(); }
    }

    public Booking confirm(String holdId) {
        String flightId = holdToFlight.get(holdId);
        if (flightId == null) throw new HoldExpiredException("unknown hold " + holdId);
        Inventory inv = inventory(flightId);
        inv.lock.lock();
        try {
            inv.purge(now());
            Hold h = inv.holds.remove(holdId);
            if (h == null) throw new HoldExpiredException("hold expired or already used: " + holdId);
            inv.booked += h.seats();
            Booking b = new Booking("B" + seq.incrementAndGet(), flightId, h.userId(), h.seats(), inv.flight.price() * h.seats());
            inv.bookings.put(b.id(), new BookingState(b));
            bookingToFlight.put(b.id(), flightId);
            return b;
        } finally { inv.lock.unlock(); }
    }

    public long cancel(String bookingId) {
        String flightId = bookingToFlight.get(bookingId);
        if (flightId == null) throw new NotFoundException("booking " + bookingId);
        Inventory inv = inventory(flightId);
        inv.lock.lock();
        try {
            BookingState s = inv.bookings.get(bookingId);
            if (s.cancelled) return s.refund;
            Duration left = Duration.between(now(), inv.flight.departure());
            long paid = s.booking.paid();
            long refund = left.compareTo(Duration.ofHours(24)) >= 0 ? paid
                    : left.compareTo(Duration.ofHours(2)) >= 0 ? paid / 2 : 0;
            s.cancelled = true;
            s.refund = refund;
            inv.booked -= s.booking.seats();
            return refund;
        } finally { inv.lock.unlock(); }
    }
}
