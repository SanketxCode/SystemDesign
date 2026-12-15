SDH.addTopic({
  id: 'lld-flight-booking',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Flight Booking & Search',
  subtitle: 'Graph search for the cheapest and shortest itinerary, composable filters, and seats that can be held, expire and be sold exactly once.',
  level: 2,
  minutes: 50,
  importance: 2,
  tags: ['lld', 'flight-booking', 'graph', 'dijkstra', 'bfs', 'specification-pattern', 'concurrency', 'java'],
  prereqs: ['oop-principles', 'concurrency-basics', 'lld-interview-framework'],
  related: ['lld-bookmyshow', 'lld-bnpl', 'patterns-behavioral', 'uml-and-modeling', 'solid', 'idempotency-exactly-once'],
  summary: 'Design an in-memory flight booking system: an admin adds flights, users search for direct and connecting itineraries by cheapest price or fewest hops with filters such as meals, and book seats. Flights are graph nodes so time and layovers are part of the search, filters are composable specification objects, and seat holds with expiry plus a per-flight lock keep the last seat from being sold twice.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "An airline marketplace has a set of **flights**. Each has a source airport, a destination, a departure and arrival time, a price per seat, a seat count and a set of meal options. An admin adds flights. A traveller searches from A to B and wants either the cheapest way or the way with the fewest flights, optionally filtered (vegetarian meal, a given airline, a price ceiling). Then the traveller books seats." },
        { t: 'p', text: "Two different skills are tested. The first is **modelling a search problem**: connecting flights form a graph, and choosing between breadth-first search and Dijkstra is a question about what an edge costs. The second is **protecting a scarce resource**: seats. A seat can be sold once, but a traveller needs a few minutes to pay, so the system must reserve seats temporarily and release them if the traveller walks away." },
        { t: 'callout', kind: 'interview', title: 'How to open', text: "Name both halves early: 'search is a shortest-path problem over flights, booking is a concurrency problem over seat counts.' Then ask which of the two the interviewer wants in depth, and still sketch the other." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Are seats numbered, or is only a count tracked? (A count, to keep the core small. Seat maps are an extension: replace the integer with a set of seat ids.)",
          "Do connections need a minimum gap between landing and the next take-off? (Yes, a configurable minimum layover.)",
          "Is 'cheapest' total price, or do we care about duration? (Total price. Duration is another cost function with the same algorithm.)",
          "Do filters apply to the whole trip or to each flight? (Each leg must satisfy the filter.)",
          "Does payment happen in the system? (No. Booking confirms after the hold; payment is a call we would make between hold and confirm.)",
          "What refund rules apply? (A time-based rule: full refund early, partial later, none close to departure. The rule must be swappable.)",
          "Multiple passengers per booking? (Yes, a seat count per booking.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Admin adds a flight with source, destination, times, price, seats and meals.",
          "A user lists direct flights from A to B, cheapest first, with optional filters.",
          "A user finds the cheapest itinerary and the fewest-hops itinerary from A to B, with connections respecting a minimum layover.",
          "Filters can be combined with and, or, not, and a new filter can be added later without editing existing code.",
          "A user can hold seats for a limited time, then confirm. An expired hold frees the seats automatically.",
          "A user can hold all legs of a multi-flight itinerary as one all-or-nothing step.",
          "A user can cancel a booking and receive a refund according to a policy."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Never oversell:** confirmed plus held seats on a flight never exceed its capacity, under any interleaving.",
          "**Search is read-heavy:** it must not block bookings on unrelated flights.",
          "**Extensible:** filters, cost functions and refund rules plug in.",
          "**Money in integer minor units**, as in [[lld-bnpl]].",
          "**Testable time:** an injected `Clock` makes expiry and refund tiers testable."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Real payments, fare classes and dynamic pricing, time zones and daylight-saving transitions (we use one local timeline), baggage, loyalty points, overbooking, and persistence." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Flight', '`record Flight`', 'Immutable facts: route, times, price, capacity, meals. Seat state is kept elsewhere because it changes.'],
          ['Meal option', '`enum Meal`', 'A closed set of values.'],
          ['Airport network', '`class FlightGraph`', 'Adjacency list from airport to its departing flights, sorted by departure time.'],
          ['Find routes', '`class RouteSearch`', 'Dijkstra for cheapest, BFS for fewest hops, over the flight graph.'],
          ['Filter', '`interface FlightSpec`', 'A single question: does this flight qualify? Composable. Specification pattern.'],
          ['Seats of one flight', '`class SeatInventory`', 'Capacity, confirmed count and active holds, behind one lock.'],
          ['Temporary reservation', '`record Hold`', 'Seats, user and an expiry time.'],
          ['Booking', '`class Booking`', 'A confirmed hold with the amount paid and a cancelled flag.'],
          ['Refund rule', '`interface RefundPolicy`', 'Varies by business rule: Strategy.'],
          ['Itinerary', '`record Itinerary`', 'Ordered legs plus total cost.']
        ], caption: 'Flight is immutable and SeatInventory is mutable, so searching never needs the seat locks except to ask how many are free.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`FlightService` **has a** `FlightGraph`, a `RouteSearch` over it, one `SeatInventory` per flight id, the bookings map, a `RefundPolicy` and a `Clock`.",
          "`SeatInventory` **has many** `Hold`. `Booking` **refers to** the `Hold` it came from.",
          "`RouteSearch` **uses** `FlightSpec` to prune flights and `FlightGraph` for neighbours."
        ] }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Structure: the service coordinates a read-only graph, per-flight seat state, and two strategies.',
          nodes: [
            { id: 'svc', label: 'FlightService', kind: 'service', sub: 'search, hold, confirm, cancel' },
            { id: 'graph', label: 'FlightGraph', kind: 'db', sub: 'airport -> flights' },
            { id: 'rs', label: 'RouteSearch', kind: 'service', sub: 'Dijkstra, BFS' },
            { id: 'spec', label: 'FlightSpec', kind: 'external', sub: 'interface: test(Flight)' },
            { id: 'inv', label: 'SeatInventory', kind: 'db', sub: 'per flight, own lock' },
            { id: 'hold', label: 'Hold', kind: 'db', sub: 'seats, expiresAt' },
            { id: 'bk', label: 'Booking', kind: 'db' },
            { id: 'rp', label: 'RefundPolicy', kind: 'external', sub: 'interface' },
            { id: 'tb', label: 'TimeBasedRefundPolicy', kind: 'service' },
            { id: 'fl', label: 'Flight', kind: 'db', sub: 'immutable record' }
          ],
          edges: [
            { from: 'svc', to: 'graph', label: 'has-a' },
            { from: 'svc', to: 'rs', label: 'has-a' },
            { from: 'rs', to: 'graph', label: 'reads' },
            { from: 'rs', to: 'spec', label: 'prunes with' },
            { from: 'graph', to: 'fl', label: 'stores' },
            { from: 'svc', to: 'inv', label: 'one per flight' },
            { from: 'inv', to: 'hold', label: 'has-many' },
            { from: 'svc', to: 'bk', label: 'has-many' },
            { from: 'bk', to: 'hold', label: 'made from' },
            { from: 'svc', to: 'rp', label: 'uses' },
            { from: 'tb', to: 'rp', label: 'implements', dashed: true }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Seat lifecycle on one flight. Expiry is a transition caused by time, not by a background thread.',
          nodes: [
            { id: 'free', label: 'Free', kind: 'service' },
            { id: 'held', label: 'Held', kind: 'service', sub: 'until expiresAt' },
            { id: 'booked', label: 'Booked', kind: 'service' }
          ],
          edges: [
            { from: 'free', to: 'held', label: 'hold()' },
            { from: 'held', to: 'free', label: 'expiry / release' },
            { from: 'held', to: 'booked', label: 'confirm() before expiry' },
            { from: 'booked', to: 'free', label: 'cancel()' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Specification: `FlightSpec` with and, or, not', "Filters are combined by the user: 'veg meal AND (airline A OR price under 5000)'. Each criterion is a tiny object; composites are built from them. A filter added later is one new class or lambda.", "A `search(src, dst, boolean veg, Long maxPrice, String airline, ...)` method: every new filter changes the signature and every caller."],
          ['Chain of Responsibility (alternative)', "A chain of filter objects, each passing the flight to the next, also works for AND-only filters and suits cases where each link has side effects.", "We chose Specification because it also gives OR and NOT, and a flight needs a yes or no, not a handler that decides who acts."],
          ['Strategy: `RefundPolicy`', "Refund rules differ by fare, airline and time to departure; the service only asks for a number.", "A nested `if` on hours inside `cancel`."],
          ['Immutable record: `Flight`', "Search threads read flights without locking; only seat counts need protection.", "A mutable flight with a seats-left field: every search would need a lock."],
          ['Aggregate with its own lock: `SeatInventory`', "Capacity, confirmed seats and holds change together and must be consistent. One lock per flight isolates unrelated flights.", "One global lock (slow) or atomic counters (cannot expire a set of holds consistently)."],
          ['Injected `Clock`', "Hold expiry and refund tiers depend on now.", "`LocalDateTime.now()` inside the logic: untestable."]
        ], caption: 'Patterns are explained in [[patterns-behavioral]]. Specification and Chain solve similar problems; the table says which is chosen and why.' }
      ]
    },
    {
      id: 'search-theory',
      title: 'Searching routes: BFS versus Dijkstra',
      blocks: [
        { t: 'p', text: "A **graph** is nodes joined by edges. The question 'what is the best way from A to B' is a shortest-path question, and the right algorithm depends on what an edge costs." },
        { t: 'compare', title: 'BFS vs Dijkstra', items: [
          { name: 'Breadth-first search (BFS)', pros: ['Explores in layers, so the first time it reaches the goal it has used the fewest edges.', 'Just a queue and a visited set. Runs in O(nodes + edges).'], cons: ['Only correct when every edge costs the same. It knows nothing about price or duration.'], useWhen: 'The cost is the number of hops: fewest flights, fewest connections.' },
          { name: 'Dijkstra', pros: ['Uses a priority queue to always expand the cheapest known node next, so the first time it pops the goal the path is cheapest.', 'Handles any non-negative edge costs: price, duration, a blend.'], cons: ['Needs a priority queue, so it is O((nodes + edges) log nodes) with a binary heap.', 'Wrong if any edge can be negative. Prices and durations are not.'], useWhen: 'Edges have different non-negative costs and you want the minimum total.' }
        ] },
        { t: 'p', text: "The [Dijkstra's algorithm](https://en.wikipedia.org/wiki/Dijkstra%27s_algorithm) article describes the selection of the cheapest known node with a min-priority queue and states that it is used on graphs with non-negative edge weights. BFS is Dijkstra when all weights are 1, which is why it can skip the priority queue." },
        { t: 'h', text: 'Why the nodes are flights, not airports' },
        { t: 'p', text: "The obvious model is airports as nodes and flights as edges. It breaks on time. Reaching Mumbai at 10:00 on one flight means you can only take a Mumbai departure after 10:00 plus the layover, so the set of usable next edges depends on **when** you arrived, which a plain airport node does not remember. If you keep one best-cost per airport you may discard an expensive-but-early arrival that is the only one able to catch the evening connection." },
        { t: 'p', text: "We avoid that by making each **flight** a node. An edge goes from flight A to flight B if B departs from A's destination at least `minLayover` after A arrives. Time is now encoded in the graph: an impossible connection is not an edge. Starting nodes are all flights leaving the source; goal nodes are flights arriving at the destination. Both algorithms then run unchanged." },
        { t: 'callout', kind: 'tip', title: 'Say the filter rule out loud', text: "A filter like 'vegetarian meal' prunes a flight everywhere: it cannot be a start node, a middle leg or an end leg. Applying the specification to every flight the search considers is how the whole itinerary honours the filter." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "The code below compiles and runs as one file. Money is a `long` in minor units, times are `LocalDateTime` on a single timeline, and the demo `main` at the end exercises search, filters, layover, holds, expiry, cancellation tiers and a 20-thread race for the last seats." },
        { t: 'code', lang: 'java', caption: '1. Model, specifications and route search',
          code: `import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

class FlightException extends RuntimeException {
    FlightException(String message) { super(message); }
}
class NotFoundException extends FlightException {
    NotFoundException(String what) { super("Not found: " + what); }
}
class NoSeatsException extends FlightException {
    NoSeatsException(String flightId, int wanted, int free) {
        super("Flight " + flightId + ": wanted " + wanted + " seat(s), " + free + " free");
    }
}
class HoldExpiredException extends FlightException {
    HoldExpiredException(String holdId) { super("Hold expired or released: " + holdId); }
}

enum Meal { VEG, NON_VEG, VEGAN }

/** Immutable. Price is per seat in minor units (long), never floating point. */
record Flight(String id, String airline, String source, String dest,
              LocalDateTime departs, LocalDateTime arrives, long price, int seats, Set<Meal> meals) {
    Flight {
        if (!arrives.isAfter(departs)) throw new IllegalArgumentException("arrival must be after departure");
        if (price < 0 || seats < 1) throw new IllegalArgumentException("bad price or seats");
        meals = Set.copyOf(meals);
    }
}

/**
 * Specification pattern: a filter is an object with one question, "does this flight qualify?".
 * and/or/not build composite filters; a new attribute is a new class and nothing existing changes.
 */
interface FlightSpec {
    boolean test(Flight f);

    default FlightSpec and(FlightSpec o) { return f -> test(f) && o.test(f); }
    default FlightSpec or(FlightSpec o) { return f -> test(f) || o.test(f); }
    default FlightSpec not() { return f -> !test(f); }

    static FlightSpec any() { return f -> true; }
    static FlightSpec hasMeal(Meal m) { return f -> f.meals().contains(m); }
    static FlightSpec maxPrice(long max) { return f -> f.price() <= max; }
    static FlightSpec airline(String name) { return f -> f.airline().equals(name); }
    static FlightSpec departsBetween(LocalDateTime from, LocalDateTime to) {
        return f -> !f.departs().isBefore(from) && !f.departs().isAfter(to);
    }
}

record Itinerary(List<Flight> legs, long cost) {
    int hops() { return legs.size() - 1; }
    @Override public String toString() {
        StringBuilder sb = new StringBuilder();
        for (Flight f : legs) sb.append(f.id()).append('(').append(f.source()).append("->").append(f.dest()).append(") ");
        return sb.append("cost=").append(cost).toString();
    }
}

/** Adjacency list: airport -> flights departing it, kept sorted by departure time. */
class FlightGraph {
    private final Map<String, CopyOnWriteArrayList<Flight>> outgoing = new ConcurrentHashMap<>();
    private final Map<String, Flight> byId = new ConcurrentHashMap<>();

    synchronized void add(Flight f) { // admin writes are rare, so a simple lock is fine
        if (byId.putIfAbsent(f.id(), f) != null) throw new FlightException("Duplicate flight " + f.id());
        CopyOnWriteArrayList<Flight> list = outgoing.computeIfAbsent(f.source(), k -> new CopyOnWriteArrayList<>());
        list.add(f);
        list.sort(Comparator.comparing(Flight::departs));
    }

    Flight get(String id) {
        Flight f = byId.get(id);
        if (f == null) throw new NotFoundException("flight " + id);
        return f;
    }

    List<Flight> from(String airport) { return outgoing.getOrDefault(airport, new CopyOnWriteArrayList<>()); }
}

/**
 * Route search over a graph whose NODES ARE FLIGHTS, not airports. A flight A connects to flight B when
 * B leaves where A lands, at least minLayover after A arrives. Time lives inside the graph this way,
 * so "arrive at 10:00, next flight 09:00" is simply not an edge.
 */
class RouteSearch {
    private final FlightGraph graph;

    RouteSearch(FlightGraph graph) { this.graph = graph; }

    /** Dijkstra: minimum total price. Valid because every price is >= 0. */
    Optional<Itinerary> cheapest(String src, String dst, FlightSpec spec, Duration minLayover) {
        Map<String, Long> dist = new HashMap<>();
        Map<String, Flight> prev = new HashMap<>();
        PriorityQueue<Object[]> pq = new PriorityQueue<>(Comparator.comparingLong(a -> (Long) a[0]));
        for (Flight f : graph.from(src)) {
            if (!spec.test(f)) continue;
            dist.put(f.id(), f.price());
            pq.add(new Object[] {f.price(), f});
        }
        while (!pq.isEmpty()) {
            Object[] top = pq.poll();
            long d = (Long) top[0];
            Flight cur = (Flight) top[1];
            if (d > dist.get(cur.id())) continue; // stale queue entry
            if (cur.dest().equals(dst)) return Optional.of(build(cur, prev, d)); // first pop is the cheapest
            for (Flight next : graph.from(cur.dest())) {
                if (!spec.test(next) || next.departs().isBefore(cur.arrives().plus(minLayover))) continue;
                long nd = d + next.price();
                if (nd < dist.getOrDefault(next.id(), Long.MAX_VALUE)) {
                    dist.put(next.id(), nd);
                    prev.put(next.id(), cur);
                    pq.add(new Object[] {nd, next});
                }
            }
        }
        return Optional.empty();
    }

    /** BFS: fewest flights. Every edge costs one hop, so a queue is enough and no priorities are needed. */
    Optional<Itinerary> fewestHops(String src, String dst, FlightSpec spec, Duration minLayover) {
        Map<String, Flight> prev = new HashMap<>();
        Set<String> seen = new HashSet<>();
        Deque<Flight> queue = new ArrayDeque<>();
        for (Flight f : graph.from(src)) {
            if (spec.test(f) && seen.add(f.id())) queue.add(f);
        }
        while (!queue.isEmpty()) {
            Flight cur = queue.poll();
            if (cur.dest().equals(dst)) return Optional.of(build(cur, prev, -1));
            for (Flight next : graph.from(cur.dest())) {
                if (!spec.test(next) || next.departs().isBefore(cur.arrives().plus(minLayover))) continue;
                if (seen.add(next.id())) {
                    prev.put(next.id(), cur);
                    queue.add(next);
                }
            }
        }
        return Optional.empty();
    }

    private Itinerary build(Flight last, Map<String, Flight> prev, long knownCost) {
        List<Flight> legs = new ArrayList<>();
        for (Flight f = last; f != null; f = prev.get(f.id())) legs.add(f);
        Collections.reverse(legs);
        long cost = knownCost >= 0 ? knownCost : legs.stream().mapToLong(Flight::price).sum();
        return new Itinerary(legs, cost);
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Seat inventory, refund policy and the service',
          code: `record Hold(String id, String flightId, String userId, int seats, LocalDateTime expiresAt) {}

class Booking {
    final String id;
    final Hold hold;
    final long paid;
    boolean cancelled;   // guarded by the flight's SeatInventory lock
    long refunded;

    Booking(String id, Hold hold, long paid) { this.id = id; this.hold = hold; this.paid = paid; }
}

/** Strategy: refund rule. Swap for a fare-class-aware policy without touching the service. */
interface RefundPolicy {
    long refund(long paid, LocalDateTime departs, LocalDateTime now);
}

class TimeBasedRefundPolicy implements RefundPolicy {
    public long refund(long paid, LocalDateTime departs, LocalDateTime now) {
        Duration left = Duration.between(now, departs);
        if (left.compareTo(Duration.ofHours(24)) >= 0) return paid;       // 24h or more: full refund
        if (left.compareTo(Duration.ofHours(2)) >= 0) return paid / 2;    // 2h to 24h: half
        return 0;                                                          // closer than 2h: nothing
    }
}

/** Seat accounting for ONE flight. All state is behind one lock, so check-and-take is atomic. */
class SeatInventory {
    final ReentrantLock lock = new ReentrantLock();
    private final int capacity;
    private int booked;                                   // confirmed seats
    private final Map<String, Hold> holds = new HashMap<>(); // active, unexpired holds

    SeatInventory(int capacity) { this.capacity = capacity; }

    /** Caller holds the lock. Drops expired holds lazily, so no timer thread is required. */
    private void purge(LocalDateTime now) { holds.values().removeIf(h -> !h.expiresAt().isAfter(now)); }

    int free(LocalDateTime now) {
        lock.lock();
        try {
            purge(now);
            return capacity - booked - holds.values().stream().mapToInt(Hold::seats).sum();
        } finally { lock.unlock(); }
    }

    void hold(Hold h, LocalDateTime now) {
        lock.lock();
        try {
            purge(now);
            int free = capacity - booked - holds.values().stream().mapToInt(Hold::seats).sum();
            if (free < h.seats()) throw new NoSeatsException(h.flightId(), h.seats(), free);
            holds.put(h.id(), h);
        } finally { lock.unlock(); }
    }

    void release(String holdId) {
        lock.lock();
        try { holds.remove(holdId); } finally { lock.unlock(); }
    }

    /** Turns a hold into confirmed seats. Fails if the hold already expired or was released. */
    void confirm(Hold h, LocalDateTime now) {
        lock.lock();
        try {
            purge(now);
            if (holds.remove(h.id()) == null) throw new HoldExpiredException(h.id());
            booked += h.seats();
        } finally { lock.unlock(); }
    }

    /** Returns false if already cancelled, making cancel idempotent. */
    boolean cancel(Booking b, long refund) {
        lock.lock();
        try {
            if (b.cancelled) return false;
            b.cancelled = true;
            b.refunded = refund;
            booked -= b.hold.seats();
            return true;
        } finally { lock.unlock(); }
    }
}

class FlightService {
    private final FlightGraph graph = new FlightGraph();
    private final RouteSearch routes = new RouteSearch(graph);
    private final Map<String, SeatInventory> inventories = new ConcurrentHashMap<>();
    private final Map<String, Booking> bookings = new ConcurrentHashMap<>();
    private final RefundPolicy refundPolicy;
    private final Clock clock;
    private final AtomicLong seq = new AtomicLong();

    FlightService(RefundPolicy refundPolicy, Clock clock) {
        this.refundPolicy = refundPolicy;
        this.clock = clock;
    }

    private LocalDateTime now() { return LocalDateTime.now(clock); }

    // ---- admin ----
    void addFlight(Flight f) {
        graph.add(f);
        inventories.put(f.id(), new SeatInventory(f.seats()));
    }

    // ---- search ----
    int freeSeats(String flightId) { return inventories.get(graph.get(flightId).id()).free(now()); }

    /** Direct flights, optionally filtered, cheapest first. */
    List<Flight> search(String src, String dst, FlightSpec spec, int seats) {
        return graph.from(src).stream()
                .filter(f -> f.dest().equals(dst) && withSeats(spec, seats).test(f))
                .sorted(Comparator.comparingLong(Flight::price)).toList();
    }

    Optional<Itinerary> cheapest(String src, String dst, FlightSpec spec, int seats, Duration layover) {
        return routes.cheapest(src, dst, withSeats(spec, seats), layover);
    }

    Optional<Itinerary> fewestHops(String src, String dst, FlightSpec spec, int seats, Duration layover) {
        return routes.fewestHops(src, dst, withSeats(spec, seats), layover);
    }

    /** Seat availability is just one more specification, composed with the caller's filters. */
    private FlightSpec withSeats(FlightSpec spec, int seats) {
        return spec.and(f -> inventories.get(f.id()).free(now()) >= seats);
    }

    // ---- hold, confirm, cancel ----
    Hold hold(String flightId, String userId, int seats, Duration ttl) {
        Flight f = graph.get(flightId);
        if (seats < 1) throw new IllegalArgumentException("seats must be >= 1");
        Hold h = new Hold("H" + seq.incrementAndGet(), f.id(), userId, seats, now().plus(ttl));
        inventories.get(f.id()).hold(h, now());
        return h;
    }

    /** All-or-nothing hold for a multi-leg trip: if leg 3 is full, legs 1 and 2 are released. */
    List<Hold> holdItinerary(Itinerary it, String userId, int seats, Duration ttl) {
        List<Hold> taken = new ArrayList<>();
        try {
            for (Flight f : it.legs()) taken.add(hold(f.id(), userId, seats, ttl));
            return taken;
        } catch (FlightException e) {
            for (Hold h : taken) inventories.get(h.flightId()).release(h.id());
            throw e;
        }
    }

    Booking confirm(Hold h) {
        Flight f = graph.get(h.flightId());
        inventories.get(f.id()).confirm(h, now());   // throws HoldExpiredException if too late
        Booking b = new Booking("B" + seq.incrementAndGet(), h, Math.multiplyExact(f.price(), (long) h.seats()));
        bookings.put(b.id, b);
        return b;
    }

    /** Returns the refund amount; calling twice returns the same amount and frees seats once. */
    long cancel(String bookingId) {
        Booking b = bookings.get(bookingId);
        if (b == null) throw new NotFoundException("booking " + bookingId);
        Flight f = graph.get(b.hold.flightId());
        long refund = refundPolicy.refund(b.paid, f.departs(), now());
        return inventories.get(f.id()).cancel(b, refund) ? refund : b.refunded;
    }
}` },
        { t: 'code', lang: 'java', caption: '3. Demo: every flow plus the concurrent last-seat race',
          code: `class MutableClock extends Clock {
    private volatile java.time.Instant now;
    MutableClock(java.time.Instant start) { now = start; }
    void advance(Duration d) { now = now.plus(d); }
    public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
    public Clock withZone(java.time.ZoneId zone) { return this; }
    public java.time.Instant instant() { return now; }
}

public class Main {
    static void check(boolean cond, String msg) {
        if (!cond) throw new AssertionError(msg);
        System.out.println("ok   " + msg);
    }

    static LocalDateTime t(int day, int hour) { return LocalDateTime.of(2027, 3, day, hour, 0); }

    static Flight flight(String id, String airline, String s, String d, LocalDateTime dep, int hours, long price, int seats, Meal... meals) {
        return new Flight(id, airline, s, d, dep, dep.plusHours(hours), price, seats, Set.of(meals));
    }

    public static void main(String[] args) throws Exception {
        MutableClock clock = new MutableClock(t(1, 0).toInstant(java.time.ZoneOffset.UTC));
        FlightService svc = new FlightService(new TimeBasedRefundPolicy(), clock);
        svc.addFlight(flight("F1", "Aero", "BLR", "DEL", t(10, 6), 3, 9000_00, 2, Meal.VEG));      // direct, dear
        svc.addFlight(flight("F2", "Bird", "BLR", "BOM", t(10, 6), 2, 2000_00, 5, Meal.VEG));
        svc.addFlight(flight("F3", "Bird", "BOM", "DEL", t(10, 9), 2, 2500_00, 5));                 // 1h layover after F2
        svc.addFlight(flight("F4", "Aero", "BOM", "DEL", t(10, 11), 2, 3000_00, 5, Meal.NON_VEG)); // 3h layover
        svc.addFlight(flight("F5", "Cloud", "BLR", "HYD", t(10, 6), 1, 1500_00, 5));
        svc.addFlight(flight("F6", "Cloud", "HYD", "BOM", t(10, 9), 2, 1000_00, 5));

        Duration none = Duration.ZERO, twoHours = Duration.ofHours(2);
        // search: cheapest versus fewest hops
        Itinerary cheap = svc.cheapest("BLR", "DEL", FlightSpec.any(), 1, none).orElseThrow();
        System.out.println(cheap);
        check(cheap.cost() == 4500_00 && cheap.hops() == 1, "cheapest is two cheap legs (F2,F3), not the direct flight");
        Itinerary fewest = svc.fewestHops("BLR", "DEL", FlightSpec.any(), 1, none).orElseThrow();
        check(fewest.hops() == 0 && fewest.legs().get(0).id().equals("F1"), "fewest hops is the direct flight");

        // minimum layover removes F3 (only 1h), forcing F4
        Itinerary withLayover = svc.cheapest("BLR", "DEL", FlightSpec.any(), 1, twoHours).orElseThrow();
        check(withLayover.cost() == 5000_00 && withLayover.legs().get(1).id().equals("F4"), "2h minimum layover rejects F3 and picks F4");

        // filters compose; a filter added later needs no change to existing classes
        FlightSpec veg = FlightSpec.hasMeal(Meal.VEG);
        check(svc.search("BLR", "DEL", veg, 1).size() == 1, "direct search with VEG meal filter");
        Optional<Itinerary> vegTrip = svc.cheapest("BLR", "DEL", veg, 1, none);
        check(vegTrip.isPresent() && vegTrip.get().legs().size() == 1, "VEG filter applies to every leg, so the F2+F3 trip disappears");
        FlightSpec bird = FlightSpec.airline("Bird");   // the "filter added later"
        check(svc.cheapest("BLR", "DEL", bird.and(FlightSpec.maxPrice(3000_00)), 1, none).get().cost() == 4500_00, "airline AND price composite");
        check(svc.cheapest("BLR", "DEL", bird.and(FlightSpec.maxPrice(2000_00)), 1, none).isEmpty(), "no route when filters exclude everything");

        // hold, expiry, confirm
        Hold h1 = svc.hold("F1", "u1", 1, Duration.ofMinutes(10));
        check(svc.freeSeats("F1") == 1, "hold reduces availability");
        clock.advance(Duration.ofMinutes(11));
        check(svc.freeSeats("F1") == 2, "expired hold frees the seat");
        try { svc.confirm(h1); check(false, "should fail"); } catch (HoldExpiredException e) { check(true, "confirming an expired hold fails"); }

        // all-or-nothing itinerary hold
        for (int i = 0; i < 5; i++) svc.hold("F3", "filler" + i, 1, Duration.ofHours(1)); // F3 full
        try { svc.holdItinerary(cheap, "u2", 1, Duration.ofMinutes(10)); check(false, "should fail"); }
        catch (NoSeatsException e) { check(svc.freeSeats("F2") == 5, "failed itinerary hold released the F2 seat"); }

        // booking, cancel, refund tiers
        Booking b = svc.confirm(svc.hold("F1", "u3", 2, Duration.ofMinutes(10)));
        check(svc.freeSeats("F1") == 0, "confirmed booking takes both seats");
        long refund = svc.cancel(b.id);
        check(refund == b.paid && svc.freeSeats("F1") == 2, "cancel 9 days out refunds in full and frees seats");
        check(svc.cancel(b.id) == refund && svc.freeSeats("F1") == 2, "cancel is idempotent");
        clock.advance(Duration.ofDays(8).plusHours(12)); // about 18h before F2 departs
        Booking b2 = svc.confirm(svc.hold("F2", "u4", 1, Duration.ofMinutes(10)));
        check(svc.cancel(b2.id) == b2.paid / 2, "cancel between 2h and 24h before departure refunds half");

        // concurrency: 20 threads race for the last 2 seats of F1
        int[] wins = new int[1];
        List<Thread> ts = new ArrayList<>();
        java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
        for (int i = 0; i < 20; i++) {
            String user = "r" + i;
            Thread th = new Thread(() -> {
                try { go.await(); svc.confirm(svc.hold("F1", user, 1, Duration.ofMinutes(5))); synchronized (wins) { wins[0]++; } }
                catch (NoSeatsException | HoldExpiredException e) { /* lost the race */ }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            });
            ts.add(th);
            th.start();
        }
        go.countDown();
        for (Thread th : ts) th.join();
        check(wins[0] == 2 && svc.freeSeats("F1") == 0, "20 threads, 2 seats: exactly 2 bookings, never oversold");
        System.out.println("ALL OK");
    }
}` },
        { t: 'callout', kind: 'note', title: 'What the run proves', text: "The demo prints one ok line per assertion and ends with ALL OK. Highlights: the cheapest BLR to DEL trip is two cheap legs while the fewest-hops trip is the direct flight; a two-hour minimum layover rejects a one-hour connection; a hold that expired cannot be confirmed; and 20 threads racing for 2 seats produce exactly 2 bookings." }
      ]
    },
    {
      id: 'data-structures',
      title: 'Data structures and complexity',
      blocks: [
        { t: 'table', head: ['Structure', 'Used for', 'Cost'], rows: [
          ['`Map<airport, List<Flight>>` sorted by departure', 'Neighbours of a flight: all flights leaving its destination', 'O(1) to find the list, O(d) to scan d departures. Insert is O(d) for the sorted add, acceptable because admin writes are rare.'],
          ['`Map<flightId, Flight>`', 'Lookup by id', 'O(1) average.'],
          ['`PriorityQueue` (binary heap)', 'Dijkstra frontier', 'O(log n) per add and poll, as the [PriorityQueue API](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/PriorityQueue.html) documents for enqueue and dequeue. The class is not synchronized, so each search uses its own.'],
          ['`ArrayDeque` + `Set` visited', 'BFS frontier', 'O(1) per operation.'],
          ['`HashMap<flightId, cost>` and `prev`', 'Best cost so far and path reconstruction', 'O(1) average per access.'],
          ['`Map<holdId, Hold>` per flight', 'Active holds', 'O(1) insert and release; purge and free-count are O(h) over h active holds. A heap ordered by expiry would make purge amortised O(log h).']
        ], caption: 'F is the number of flights, E is the number of valid connections between flights.' },
        { t: 'list', ordered: false, items: [
          "**Dijkstra over flight nodes:** O((F + E) log F). E can approach F squared in a dense hub (every arrival into the hub connects to every later departure); sorting departures and binary-searching the first one after arrival plus layover avoids scanning flights that already left.",
          "**BFS over flight nodes:** O(F + E).",
          "**Direct search:** filter then sort the matches: O(d log d) for d flights leaving the source.",
          "**Memory:** O(F) for the graph plus O(F) for each search's maps."
        ] },
        { t: 'callout', kind: 'tip', title: 'A scale remark worth making', text: "On a real network you would not run Dijkstra per request over all flights. You would restrict to the flights on the requested date or the next day, which shrinks F, and cache popular routes. In an interview, say the pruning idea; do not build the cache unless asked." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Cheapest-route search with a filter.',
          actors: [
            { id: 'u', label: 'User' },
            { id: 'svc', label: 'FlightService' },
            { id: 'rs', label: 'RouteSearch' },
            { id: 'g', label: 'FlightGraph' },
            { id: 'inv', label: 'SeatInventory' }
          ],
          steps: [
            { from: 'u', to: 'svc', text: 'cheapest(BLR, DEL, veg, 1 seat, layover 2h)' },
            { from: 'svc', to: 'svc', text: 'spec = veg AND hasSeats(1)', note: 'seat check is one more specification' },
            { from: 'svc', to: 'rs', text: 'cheapest(src, dst, spec, layover)' },
            { from: 'rs', to: 'g', text: 'from(BLR): flights leaving the source' },
            { from: 'rs', to: 'inv', text: 'spec.test(flight) -> free(now) >= 1', note: 'takes the flight lock briefly' },
            { from: 'rs', to: 'g', text: 'from(dest of popped flight)', note: 'repeat until a flight reaching DEL is popped' },
            { from: 'rs', to: 'svc', text: 'Itinerary(legs, cost)', dashed: true },
            { from: 'svc', to: 'u', text: 'Itinerary', dashed: true }
          ] },
        { t: 'sequence', caption: 'Hold, confirm and expiry on one flight.',
          actors: [
            { id: 'u', label: 'User' },
            { id: 'svc', label: 'FlightService' },
            { id: 'inv', label: 'SeatInventory' }
          ],
          steps: [
            { from: 'u', to: 'svc', text: 'hold(F1, u1, 2 seats, 10 min)' },
            { from: 'svc', to: 'inv', text: 'hold(h, now)', note: 'lock; purge expired; free >= 2?; add hold; unlock' },
            { from: 'svc', to: 'u', text: 'Hold(expiresAt = now + 10 min)', dashed: true },
            { from: 'u', to: 'svc', text: 'confirm(hold)  (within 10 min)' },
            { from: 'svc', to: 'inv', text: 'confirm(h, now)', note: 'lock; purge; remove hold; booked += 2' },
            { from: 'svc', to: 'u', text: 'Booking', dashed: true },
            { from: 'u', to: 'svc', text: 'confirm(hold)  (after 10 min, other user)' },
            { from: 'svc', to: 'inv', text: 'confirm(h, now)', note: 'purge removes the hold, so confirm throws' },
            { from: 'svc', to: 'u', text: 'HoldExpiredException', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: filters, cost functions, layovers, refunds',
      blocks: [
        { t: 'h', text: 'A filter added later' },
        { t: 'p', text: "The demo adds `FlightSpec.airline(...)` after meals and price already exist. Nothing in `RouteSearch`, `FlightService` or the other specifications changed, because every filter is one method, `test(Flight)`. To add 'departs after 18:00', write a lambda or a static factory: `f -> f.departs().getHour() >= 18`. Combine with `and`, `or` and `not`." },
        { t: 'p', text: "The Chain of Responsibility alternative also works for AND-only filtering: each link rejects or passes the flight on. It is a reasonable answer, but it is harder to express OR and NOT, and a chain's order is part of its behaviour. Mention it and explain why Specification fits better; interviewers listen for the trade-off more than the pattern name." },
        { t: 'h', text: 'Different cost: shortest duration' },
        { t: 'p', text: "Dijkstra needs only a non-negative cost per edge. Extract a `CostFunction` (flight and previous flight to a long): price, flight minutes, or minutes including layover waiting. The algorithm is unchanged. With a blend, such as price plus a value of time, keep each term non-negative." },
        { t: 'h', text: 'Minimum layover and maximum layover' },
        { t: 'p', text: "Minimum layover is one comparison in the edge test: the next departure must not be before the arrival plus the minimum. A maximum is a second comparison that stops the scan early when departures are sorted. A per-airport layover (international terminals need more time) becomes a `Function<String, Duration>` instead of a constant." },
        { t: 'h', text: 'Refund rules' },
        { t: 'p', text: "`RefundPolicy` takes the amount paid, departure and now. The demo's rule is full refund at 24 hours or more, half from 2 to 24 hours, none inside 2 hours. These thresholds are choices made for the example, not industry rules. A fare-class policy would take a `Booking` rather than a bare amount; change the interface parameter once, as a deliberate break, rather than adding flags." },
        { t: 'h', text: 'Seat maps' },
        { t: 'p', text: "Replace the count with a `Set<String>` of seat ids. A hold names seats, `free` becomes `all - booked - held`, and confirmation moves ids between sets, still under the flight lock. Everything outside `SeatInventory` is unchanged, which is the payoff of keeping seat state in one class." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the last seat, holds and expiry',
      blocks: [
        { t: 'p', text: "If any term here is new, read [[concurrency-basics]]. The shared mutable state is the seat count per flight. Everything else (flights, graph reads) is immutable or rarely written." },
        { t: 'table', head: ['Race', 'What goes wrong without a fix', 'Fix'], rows: [
          ['Two users hold the last seat', "Both compute free = 1, both add a hold, and the flight has two holders for one seat.", "`SeatInventory.hold` does purge, free computation and insertion under the flight's `ReentrantLock`. The second caller sees free = 0 and gets `NoSeatsException`."],
          ['Confirm races with expiry', "A hold expires at the same moment the user confirms. Another user could hold the freed seat and then both confirm.", "Confirm removes the hold from the map under the lock, and fails if it is not there. A hold that has been purged cannot be confirmed; a hold that was confirmed is no longer in the map for anyone to purge."],
          ['Cancel twice', "A retried cancel frees seats twice, so `booked` goes negative and later sales oversell.", "`cancel` checks the `cancelled` flag under the lock and returns the stored refund on the second call."],
          ['Search while booking', "A search reads free seats while a hold is being added and sees a stale number.", "Accepted: search is advisory. The authoritative check is inside `hold`. A user may see a flight that fills a moment later and get `NoSeatsException` on hold."]
        ], caption: 'The invariant is booked + held <= capacity, and every writer takes the same lock.' },
        { t: 'h', text: 'Why expiry is lazy' },
        { t: 'p', text: "The code never runs a timer. Every operation first calls `purge(now)`, which deletes holds whose expiry is not after now. This costs nothing when idle and cannot miss an expiry, because the next reader always cleans first. A `ScheduledExecutorService` ([API](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ScheduledExecutorService.html)) that releases holds on a timer is a reasonable addition for memory hygiene or to emit an event, but correctness must not depend on it: the timer can run late, and the confirm path still needs its own expiry check." },
        { t: 'h', text: 'Multi-leg all-or-nothing' },
        { t: 'p', text: "`holdItinerary` holds each leg in turn. Each hold takes and releases one flight lock, so no two flight locks are held together, and a cycle between locks cannot form. If leg three fails, the catch block releases legs one and two. In the gap between those steps another user may see the held seats as unavailable for a moment; that is acceptable. The demo proves the rollback by filling the last leg and checking the first leg's seats came back." },
        { t: 'h', text: 'Lock granularity' },
        { t: 'p', text: "A lock per flight means a booking on one flight never waits for a booking on another. The graph uses a `ConcurrentHashMap` and a `CopyOnWriteArrayList` per airport: reads, which dominate, never block, and the rare `addFlight` takes a simple lock and re-sorts. Search takes each flight's lock only for a short read of the free count." },
        { t: 'callout', kind: 'warn', title: 'Search is not a reservation', text: "Do not make search lock seats. A search that shows 'available' and a booking that then fails is normal. What is unacceptable is a booking that succeeds when no seat exists." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: '1. A filter is added later. How do you avoid touching existing code?' },
        { t: 'p', text: "Specification. Every filter implements `test(Flight)`. A new filter is a new class or lambda, and `and`, `or`, `not` compose it with the others. `RouteSearch` and `FlightService` only know the interface, so they are closed for modification and open for extension. If asked for Chain of Responsibility, show it as a list of filter objects applied in sequence and note that it handles AND but needs extra design for OR." },
        { t: 'h', text: '2. Why BFS for fewest hops and Dijkstra for cheapest?' },
        { t: 'p', text: "BFS is optimal when every edge costs one, so the first arrival is the shortest. Prices differ per flight, so the first path found can be expensive; Dijkstra's priority queue always extends the cheapest frontier node first, which makes the first goal pop optimal as long as no cost is negative. BFS here also returns a trip with the fewest flights but says nothing about price; if you need fewest hops and then cheapest, run Dijkstra with a cost pair (hops, price) compared lexicographically." },
        { t: 'h', text: '3. How do connecting flights with minimum layover work?' },
        { t: 'p', text: "Nodes are flights and a connection edge exists only if the next flight leaves at least the layover after the previous one lands. The check is one comparison inside the neighbour loop. Both searches use the same test, so layover applies to cheapest and fewest-hops alike." },
        { t: 'h', text: '4. How do seat holds expire?' },
        { t: 'p', text: "Each hold carries an `expiresAt`. Every inventory operation first purges expired holds, so expiry is evaluated by the data itself rather than a thread. Confirm rechecks under the same lock, so a late confirm fails with `HoldExpiredException`. An optional scheduled sweeper can free memory early." },
        { t: 'h', text: '5. Two users book the last seat at the same time.' },
        { t: 'p', text: "The flight lock serialises them. The first adds a hold and the second sees free = 0. If the first user then fails to confirm in time, the seat returns and the second can retry. The demo's 20-thread test shows exactly two successes for two seats." },
        { t: 'h', text: '6. Cancellation and refunds' },
        { t: 'p', text: "Cancel marks the booking cancelled and decrements `booked` under the flight lock, computing the refund with the `RefundPolicy`. It is idempotent: a second call returns the same refund and frees no further seats. The real payment reversal would be an outbox event consumed by the payment service; see [[idempotency-exactly-once]]." },
        { t: 'h', text: '7. What changes with a database?' },
        { t: 'p', text: "Seat availability becomes a conditional update on a counter row, `UPDATE flight_seats SET held = held + ? WHERE flight_id = ? AND booked + held + ? <= capacity`, with a hold row carrying `expires_at`. Expired holds are excluded in the sum with `expires_at > now()` or removed by a sweeper job. The transaction replaces the lock; multi-leg holds become one transaction over several rows, locked in flight-id order." },
        { t: 'h', text: '8. How would you test this?' },
        { t: 'p', text: "Move the clock to test expiry and refund tiers. Property-test search against a brute-force enumerator on small random graphs. Run the concurrent test repeatedly and assert both booked count and final free seats." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'compare', title: 'Adequate versus strong', items: [
          { name: 'Adequate', pros: ['Flight, user and booking classes; direct search works.', 'Seat count is decremented on booking.'], cons: ['Runs Dijkstra on airports and ignores arrival times, or uses BFS for price.', 'A decrement without a lock; no holds; a filter parameter per attribute.'], useWhen: 'This passes junior screening only.' },
          { name: 'Strong', pros: ['Explains why BFS handles hops and Dijkstra handles price, and models flights as nodes so time and layover are exact.', 'Specification for filters, applied to every leg.', 'Per-flight lock around purge, check and update; lazy expiry that cannot miss; confirm rechecks.', 'All-or-nothing multi-leg hold with compensation, idempotent cancel, a pluggable refund rule.', 'States complexity of each structure and how it would move to a database.'], cons: ['Takes longer; deliver direct search and booking first, then raise the graph and holds as depth.'], useWhen: 'This is the answer interviewers describe as a strong hire.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Traps to avoid', text: "Reading free seats and then writing outside one lock. Using a background thread as the only expiry mechanism. Applying a filter only to the final itinerary rather than every leg. Running Dijkstra with negative or unvalidated prices. Locking two flights at once in arbitrary order when a rollback would do." }
      ]
    }
  ],
  takeaways: [
    "Searching routes is shortest-path: BFS when each hop costs the same (fewest flights), Dijkstra when edges have different non-negative costs (price, duration).",
    "Model flights, not airports, as graph nodes. An edge exists only if the next flight leaves after the previous arrival plus the minimum layover, so time is built into the graph.",
    "Make filters Specification objects with test, and, or, not. A new filter is one new class and no existing code changes; apply it to every leg.",
    "Seats are a scarce resource guarded by one lock per flight; check and update happen in the same critical section so `booked + held <= capacity` always holds.",
    "A hold is a seat reservation with an expiry time. Evaluate expiry lazily on every operation and recheck on confirm; a timer is optional hygiene.",
    "A multi-leg booking holds legs one at a time and releases the earlier ones on failure; no two flight locks are held together.",
    "Cancel must be idempotent, and the refund rule is a Strategy so business rules change without editing the service.",
    "Know the complexities: Dijkstra O((F + E) log F), BFS O(F + E), direct search O(d log d), hold operations O(1) plus the purge scan."
  ],
  interviewQuestions: [
    { q: 'Find the cheapest and the fewest-hop route from A to B. Which algorithms and why?', level: 'SDE-2', hint: 'What does an edge cost?',
      answer: ['Fewest hops: BFS, since every edge counts one and the first arrival is shortest.', 'Cheapest: Dijkstra with a priority queue, valid because prices are non-negative.', 'Model flights as nodes so arrival and departure times and layovers become edge conditions.', 'Complexity: BFS O(F + E); Dijkstra O((F + E) log F).'] },
    { q: 'Design a filter system so a new filter can be added without changing existing code.', level: 'SDE-2', hint: 'One question per object.',
      answer: ['Interface `FlightSpec` with `test(Flight)` and default `and`, `or`, `not`.', 'Each criterion is a class or lambda; composition builds complex queries.', 'Search code depends only on the interface, so it is closed to modification.', 'Compare with Chain of Responsibility: fine for AND, awkward for OR and NOT.'] },
    { q: 'Implement seat holds that expire. How do you stop a seat from being sold twice?', level: 'SDE-2', hint: 'One lock, check and write together.',
      answer: ['A hold has seats, a user and `expiresAt`; one lock per flight guards capacity, booked and holds.', 'Hold: purge expired, compute free, reject or add, all under the lock.', 'Confirm: remove the hold under the lock; if absent it expired, throw.', 'Lazy purge needs no timer; a sweeper is optional.'] },
    { q: 'How do you book a two-leg itinerary all or nothing?', level: 'SDE-2', hint: 'Compensate and avoid holding two locks.',
      answer: ['Hold each leg in order, one lock at a time.', 'On failure, release holds already taken in a catch block.', 'In a database, one transaction over the seat rows, locked in flight-id order.', 'Accept a brief window where seats appear held.'] },
    { q: 'How do cancellations and refunds work, and what if cancel is called twice?', level: 'SDE-2', hint: 'Idempotent and policy-driven.',
      answer: ['Under the flight lock: if already cancelled return the stored refund; else mark cancelled and decrement booked.', 'Refund amount from a `RefundPolicy` strategy taking paid amount, departure and now.', 'Real money movement goes through an idempotent payment call or an outbox event.', 'Test tiers by moving the injected clock.'] }
  ],
  quiz: [
    { q: 'You need the itinerary with the fewest flights, and prices vary widely. Which algorithm returns it directly?',
      options: ['Dijkstra on price', 'Depth-first search, returning the first path found', 'Sorting flights by price and taking the first', 'BFS over the flight graph'], answer: 3,
      explain: 'Every edge counts as one hop, so BFS reaches the goal first along a path with the fewest edges. Dijkstra on price optimises the wrong thing, and DFS returns whichever path it finds first, which can be long.' },
    { q: 'Why model each flight as a node instead of each airport?',
      options: ['It uses less memory', 'Airport nodes cannot represent arrival time, so the search could pick a connection that departs before you land', 'Dijkstra only works on flight nodes', 'It lets BFS ignore prices'], answer: 1,
      explain: 'A path arriving at an airport early or late changes which departures are reachable. With one best-cost per airport you may keep the wrong arrival. Flight nodes carry their own times, so impossible connections are simply not edges.' },
    { q: 'A user requests a vegetarian-meal filter. Where should the filter apply?',
      options: ['Only the first flight', 'Only the last flight', 'Every flight the search considers', 'After the route is found, discarding itineraries that fail'], answer: 2,
      explain: 'Every leg must satisfy the filter, so prune flights during the search. Filtering after the search can discard the only route that does satisfy it, because the unfiltered search may have settled on a cheaper non-compliant route instead.' },
    { q: 'Two users try to hold the last seat. Where must the free-seat check and the hold insertion happen?',
      options: ['In separate steps, each synchronized', 'Under one lock for that flight, as one critical section', 'Anywhere, because holds are temporary', 'In the search method'], answer: 1,
      explain: 'Two separately synchronized steps still leave a gap: both read free = 1, then both insert. The check and the write must share one critical section. Temporary holds still consume capacity while they exist.' },
    { q: 'A hold expires at 10:00:00. A user calls confirm at 10:00:01 and the background sweeper has not run yet. What should happen?',
      options: ['Confirm fails because it purges expired holds under the lock before checking', 'Confirm succeeds because the sweeper is late', 'Confirm succeeds and the sweeper later removes the booking', 'Confirm blocks until the sweeper runs'], answer: 0,
      explain: 'Correctness must not depend on a timer. Confirm purges expired holds first and throws if its hold is gone. If it succeeded, the seat could already have been held and confirmed by someone else.' },
    { q: 'Dijkstra is run with a price of -50 on a promotional flight. What is the risk?',
      options: ['Nothing, it still works', 'The algorithm may finalise a node before a cheaper path through the negative edge is considered, giving a wrong answer', 'It becomes BFS', 'It runs slower but is correct'], answer: 1,
      explain: 'Dijkstra assumes that once a node is popped no later path can improve it, which holds only for non-negative edges. A negative edge breaks that assumption. Model a discount as a reduced non-negative price or use an algorithm designed for negative weights.' },
    { q: 'cancel(bookingId) is retried by a client after a timeout. What prevents seats being freed twice?',
      options: ['A unique booking id', 'The refund policy', 'A scheduled sweeper', 'A cancelled flag checked and set under the flight lock, returning the stored refund on repeat'], answer: 3,
      explain: 'A unique id identifies the booking but does not stop a second decrement. The flag, checked and set in the same critical section that adjusts the seat count, makes the operation idempotent.' }
  ],
  flashcards: [
    { front: 'BFS versus Dijkstra for routes?', back: 'BFS finds the path with the fewest edges when every edge costs one. Dijkstra finds the minimum total cost when edges have different non-negative costs, using a priority queue.' },
    { front: 'Why make flights the graph nodes?', back: 'A node that carries its own departure and arrival times lets the edge test enforce minimum layover exactly. Airport nodes forget when you arrived.' },
    { front: 'What is the Specification pattern?', back: 'A filter as an object with a single `test(x)` method that can be combined with and, or, not. New criteria are new classes without editing existing ones.' },
    { front: 'Specification versus Chain of Responsibility for filters?', back: 'Chain passes an item along handlers and is natural for AND. Specification also expresses OR and NOT and reads as a boolean expression, so it is the better default here.' },
    { front: 'Complexity of Dijkstra with a binary heap?', back: 'O((V + E) log V). Here V is the number of flights and E the number of valid connections. BFS is O(V + E).' },
    { front: 'How is "never oversell" enforced?', back: 'One lock per flight protects capacity, booked and holds. Hold and confirm do their check and update inside it so booked + held never exceeds capacity.' },
    { front: 'Why lazy expiry?', back: 'Every operation purges holds past their expiry first, so expiry is decided by the data, cannot be missed, and needs no timer. A scheduled sweeper is optional cleanup.' },
    { front: 'How do you hold a multi-flight itinerary all or nothing?', back: 'Hold legs one by one, taking one flight lock at a time, and release already-held legs in a catch block if a later leg fails.' },
    { front: 'What makes cancel idempotent?', back: 'A cancelled flag checked and set under the same lock that adjusts the seat count; a repeat call returns the stored refund and changes nothing.' }
  ],
  checked: '2026-12-15',
  sources: [
    { title: 'PriorityQueue (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/PriorityQueue.html', supports: 'Enqueuing and dequeuing take O(log n) time, and the class is not synchronized.' },
    { title: 'ReentrantLock (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html', supports: 'Documents the lock() then try/finally unlock() usage idiom.' },
    { title: 'ScheduledExecutorService (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ScheduledExecutorService.html', supports: 'An executor that can schedule tasks to run after a delay, the optional timer-based sweeper.' }
  ],
  resources: [
    { title: "Dijkstra's algorithm (Wikipedia)", url: 'https://en.wikipedia.org/wiki/Dijkstra%27s_algorithm', type: 'article', author: 'Wikipedia', why: 'The selection rule, the min-priority queue and the non-negative edge condition, with a worked example to trace by hand.', free: true },
    { title: 'Breadth-first search (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Breadth-first_search', type: 'article', author: 'Wikipedia', why: 'The layer-by-layer traversal that gives fewest-edge paths; compare its queue with Dijkstra\'s priority queue.', free: true },
    { title: 'Specification pattern (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Specification_pattern', type: 'article', author: 'Wikipedia', why: 'The composable-rule pattern used for flight filters, with and, or, not combinators.', free: true },
    { title: 'Chain of Responsibility (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/chain-of-responsibility', type: 'article', author: 'Refactoring Guru', why: 'The alternative filter design and where it fits better than Specification.', free: true },
    { title: 'PriorityQueue (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/PriorityQueue.html', type: 'docs', author: 'Oracle', why: 'The heap used for the Dijkstra frontier, with its complexity and thread-safety notes.', free: true }
  ],
  viz: []
});
