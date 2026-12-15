SDH.addTopic({
  id: 'lld-parking-lot',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Parking Lot',
  subtitle: 'The classic first LLD question: model floors, spots, vehicles, tickets and pricing so that new rules never force a rewrite.',
  level: 1,
  minutes: 45,
  importance: 3,
  tags: ['lld', 'parking-lot', 'strategy-pattern', 'enums', 'java', 'concurrency'],
  prereqs: ['oop-principles', 'lld-interview-framework'],
  related: ['solid', 'patterns-behavioral', 'patterns-creational', 'concurrency-basics', 'uml-and-modeling', 'lld-elevator', 'lld-vending-machine'],
  summary: 'Design a multi-floor parking lot that issues tickets on entry, assigns the best free spot for each vehicle type, computes a fee on exit and takes payment. The interesting parts are the vehicle/spot compatibility rule, a pluggable allocation strategy and pricing strategy, and making sure two cars never get the same spot when two gates run at once.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a parking lot**. A mall owns a building with several floors. Cars, motorcycles and trucks arrive at entry gates, get a ticket, park, and later pay at an exit gate. The system decides which spot a vehicle gets, tracks which spots are free, computes the fee from how long the vehicle stayed, and records the payment." },
        { t: 'p', text: "This is the most common first LLD question because it is small enough to finish in 45 minutes yet touches every skill the interviewer wants: extracting entities from vague English, modelling a compatibility rule (a truck does not fit a motorcycle bay), isolating changing business rules behind interfaces, and noticing that two gates are two threads. You are not building a UI or a database. You are building the **in-memory object model and the service that orchestrates it**." },
        { t: 'callout', kind: 'interview', title: 'How the interviewer scores it', text: "They are not checking whether you know the 'right' class list. They check that (1) you asked questions before drawing, (2) your classes have one reason to change, (3) the two things that obviously vary, spot choice and pricing, are behind interfaces, (4) the code compiles in your head, and (5) you see the race between two entry gates without being told." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'p', text: "Never start drawing. Spend the first five minutes narrowing the problem. Say each assumption out loud so the interviewer can correct it. The goal is to turn 'design a parking lot' into a list you can tick off." },
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "How many floors and entrances? (Assume N floors, several gates; each gate can be used concurrently.)",
          "Which vehicle types, and which spot types? Can a motorcycle use a car spot? Can a car use a large spot when regular spots are full? (Assume: motorcycle, car, truck; compact, regular, large spots, where compact means a motorcycle-sized bay; a vehicle may use a bigger spot but we prefer the tightest fit.)",
          "How is the spot chosen? Nearest to the entrance, lowest floor, or first free? (Assume nearest, behind a strategy so it can change.)",
          "How is the fee computed? Hourly, flat, per vehicle type, free grace period? (Assume hourly rate per vehicle type, rounded up, minimum one hour, replaceable.)",
          "Payment methods: cash, card, UPI? Is payment at the exit gate or at a kiosk? (Assume exit gate, pluggable processor.)",
          "Do we need monthly passes, reservations, EV charging? (Out of scope, but design should not block them.)",
          "Do we need a display board of free spots per type? (Yes, a simple availability query.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "A vehicle entering is assigned a free spot compatible with its type and receives a **ticket** (id, vehicle, spot, entry time).",
          "If no compatible spot is free, entry is refused with a clear error.",
          "On exit the system computes the fee from parked duration and vehicle type, charges the chosen payment method, frees the spot and returns a receipt.",
          "A ticket can be used for exit exactly once. A vehicle cannot be inside twice.",
          "Operators can query free spots per spot type."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Thread-safe:** several entry and exit gates operate simultaneously; two vehicles must never receive the same spot.",
          "**Extensible:** new vehicle types, pricing rules and allocation rules without editing the core service (Open/Closed, see [[solid]]).",
          "**Testable:** time and payment are injected, so a unit test can simulate a 3-hour stay without sleeping.",
          "**Fast enough:** allocation should be cheap for a lot with a few thousand spots; we note where an index would help."
        ] },
        { t: 'h', text: 'Explicitly out of scope' },
        { t: 'p', text: "Persistence, a real payment gateway, license-plate recognition, reservations and passes, spot-level hardware sensors, and a UI. We keep the state in memory and mention what changes if it must survive a restart." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'p', text: "The reliable technique ([[uml-and-modeling]]) is to underline **nouns** (candidate classes or fields) and **verbs** (candidate methods) in the requirements, then decide what each noun really is: an entity with identity and behaviour, a value, an enum for a closed set, or an interface for a rule that varies." },
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Vehicle (motorcycle, car, truck)', '`record Vehicle(plate, type)` + `enum VehicleType`', 'The type set is closed and carries no behaviour of its own, so an enum plus a value record beats a class hierarchy. Subclasses `Car extends Vehicle` would only add a constant.'],
          ['Spot size (compact, regular, large)', '`enum SpotType` with `fits(VehicleType)`', 'The compatibility rule lives next to the data it describes, so it is changed in one place.'],
          ['Parking spot', '`class ParkingSpot`', 'Has identity (id, floor), mutable state (taken) and one operation that must be atomic: `tryOccupy()`.'],
          ['Floor', '`class ParkingFloor`', 'Groups spots in order of distance from the entrance. Owns no business rules.'],
          ['Ticket', '`record Ticket`', 'Immutable proof of entry: id, vehicle, spot, entry time. Immutability makes it safe to share across threads.'],
          ['Pick a spot', '`interface SpotAllocationStrategy`', 'Varies by business (nearest, lowest floor, EV first). Classic Strategy.'],
          ['Compute fee', '`interface PricingStrategy`', 'Varies by business (hourly, flat, weekend rate). Classic Strategy.'],
          ['Pay', '`interface PaymentProcessor`', 'Cash, card, UPI differ; the lot only needs charge(ticketId, amount).'],
          ['Enter / exit', '`class ParkingLot` (the service)', 'Orchestrates the above. Holds the active-ticket map and the rules for entry and exit.'],
          ['Receipt', '`record Receipt`', 'Value returned from exit: ticket id, duration, amount.']
        ], caption: 'Noun-verb extraction for the parking lot. Prefer an enum or record until behaviour proves you need a class.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`ParkingLot` **has many** `ParkingFloor`; a floor **has many** `ParkingSpot` (composition: spots do not exist without the lot).",
          "`ParkingLot` **uses** a `SpotAllocationStrategy`, a `PricingStrategy`, and per-call a `PaymentProcessor` (aggregation through constructor injection).",
          "`Ticket` **references** one `Vehicle` and one `ParkingSpot`; the lot keeps active tickets in a map keyed by ticket id."
        ] },
        { t: 'callout', kind: 'tip', title: 'Do not model what does not vary', text: "A beginner draws `Vehicle`, `Car`, `Motorcycle`, `Truck`, `CompactSpot`, `RegularSpot`, `LargeSpot` as seven classes. Ask of each: does it have different behaviour or only a different label? If only a label, it is an enum value. The interviewer will respect the smaller model, and you will write a third of the code." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'p', text: "Two small diagrams are easier to talk through than one hairball. The first is the **domain model** (what exists), the second is the **behaviour** (who decides what)." },
        { t: 'diagram', dir: 'TB', caption: 'Core model. A lot owns floors, floors own spots, tickets tie a vehicle to a spot.',
          nodes: [
            { id: 'lot', label: 'ParkingLot', kind: 'service', sub: 'enter(), exit(), availability()' },
            { id: 'floor', label: 'ParkingFloor', kind: 'service', sub: 'number, spots' },
            { id: 'spot', label: 'ParkingSpot', kind: 'service', sub: 'tryOccupy(), release()' },
            { id: 'stype', label: 'SpotType', kind: 'cache', sub: 'enum, fits(VehicleType)' },
            { id: 'ticket', label: 'Ticket', kind: 'db', sub: 'id, vehicle, spot, entryTime' },
            { id: 'vehicle', label: 'Vehicle', kind: 'db', sub: 'plate, VehicleType' },
            { id: 'receipt', label: 'Receipt', kind: 'db', sub: 'ticketId, duration, amount' }
          ],
          edges: [
            { from: 'lot', to: 'floor', label: 'has-many' },
            { from: 'floor', to: 'spot', label: 'has-many' },
            { from: 'spot', to: 'stype', label: 'is-of' },
            { from: 'lot', to: 'ticket', label: 'issues' },
            { from: 'ticket', to: 'vehicle', label: 'for' },
            { from: 'ticket', to: 'spot', label: 'occupies' },
            { from: 'lot', to: 'receipt', label: 'returns' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Behaviour. The service depends on interfaces only; concrete strategies are injected.',
          nodes: [
            { id: 'lot', label: 'ParkingLot', kind: 'service' },
            { id: 'alloc', label: 'SpotAllocationStrategy', kind: 'external', sub: 'interface' },
            { id: 'near', label: 'NearestEntryStrategy', kind: 'service' },
            { id: 'price', label: 'PricingStrategy', kind: 'external', sub: 'interface' },
            { id: 'hourly', label: 'HourlyPricing', kind: 'service' },
            { id: 'grace', label: 'GracePeriodPricing', kind: 'service', sub: 'decorator' },
            { id: 'pay', label: 'PaymentProcessor', kind: 'external', sub: 'interface' },
            { id: 'card', label: 'CardPayment', kind: 'service' }
          ],
          edges: [
            { from: 'lot', to: 'alloc', label: 'uses' },
            { from: 'near', to: 'alloc', label: 'implements', dashed: true },
            { from: 'lot', to: 'price', label: 'uses' },
            { from: 'hourly', to: 'price', label: 'implements', dashed: true },
            { from: 'grace', to: 'price', label: 'implements', dashed: true },
            { from: 'grace', to: 'hourly', label: 'wraps' },
            { from: 'lot', to: 'pay', label: 'uses' },
            { from: 'card', to: 'pay', label: 'implements', dashed: true }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'p', text: "Use a pattern only when you can name the exact pain it removes. In this design three small ideas earn their place. Everything else is plain composition. See [[patterns-behavioral]] for the full catalogue." },
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Strategy: `SpotAllocationStrategy`', "Product wants 'nearest to entrance' today and 'fill the lowest floor first' or 'EV spots first' tomorrow. The lot must not change when the rule does.", "A `switch (policy)` inside `ParkingLot`: every new policy edits the core service and risks entry/exit bugs. Subclassing `ParkingLot` per policy: ties the rule to the whole class and cannot be swapped at runtime."],
          ['Strategy: `PricingStrategy`', "Fees differ by vehicle type, time of day, weekend, passes. Pricing is the most frequently changing business rule.", "`if (vehicle is truck) ... else if` in `exit()`: this is exactly the scattered-rule smell from [[oop-principles]]. Each rule lives in one class instead."],
          ['Decorator: `GracePeriodPricing`', "'First 15 minutes free' wraps any pricing without touching it. Rules compose: grace over weekend over hourly.", "A boolean flag `hasGracePeriod` in `HourlyPricing`: the class grows a flag per rule and the combinations explode."],
          ['Value objects (records) + enums', 'Tickets, vehicles and receipts are immutable facts. Types are a closed set.', "Class hierarchy `Car extends Vehicle`: adds boilerplate and no behaviour. Mutable tickets: need locking for no gain."],
          ['Dependency injection', "Time (`Supplier<Instant>`), strategies and payment are passed in so tests can control them.", "`Instant.now()` inside the service: untestable without sleeping, and a hidden dependency."]
        ], caption: 'Each pattern is justified by a concrete change request, not by the pattern name.' },
        { t: 'callout', kind: 'warn', title: 'Singleton trap', text: "Many tutorials make `ParkingLot` a Singleton. Resist it: a global makes tests share state and forbids two lots in one process (two branches, or two test cases). Create one instance in `main` and pass it around. If asked, say 'the application needs one lot object, which is different from the class enforcing it'." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "The code is split into four blocks: model, strategies, the core service, and a driver. It compiles as a single file (`Main.java`) with the imports from the first block. Allocation is lock-free: candidate spots are ranked by a strategy and then **claimed with a compare-and-set**, so the loser of a race simply tries the next candidate." },
        { t: 'code', lang: 'java', caption: '1. Model: enums, records and the atomic spot',
          code: `import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

enum VehicleType { MOTORCYCLE, CAR, TRUCK }

enum SpotType {
    COMPACT, REGULAR, LARGE;

    /** Compatibility rule lives next to the data. Adding a type edits only this method. */
    boolean fits(VehicleType v) {
        return switch (v) {
            case MOTORCYCLE -> true;
            case CAR -> this == REGULAR || this == LARGE;   // a new spot type takes no cars until listed
            case TRUCK -> this == LARGE;
        };
    }
}

record Vehicle(String plate, VehicleType type) {}

// Instant, not LocalDateTime: wall-clock arithmetic is wrong across a daylight-saving change
record Ticket(String id, Vehicle vehicle, ParkingSpot spot, Instant entryTime) {}

record Receipt(String ticketId, Duration parked, BigDecimal amount) {}

class ParkingFullException extends RuntimeException {
    ParkingFullException(String message) { super(message); }
}

class ParkingSpot {
    private final String id;
    private final int floor;
    private final SpotType type;
    private final AtomicBoolean taken = new AtomicBoolean(false);

    ParkingSpot(String id, int floor, SpotType type) {
        this.id = id;
        this.floor = floor;
        this.type = type;
    }

    /** Atomic claim: exactly one caller wins when two gates race for the same spot. */
    boolean tryOccupy() { return taken.compareAndSet(false, true); }
    void release() { taken.set(false); }
    boolean isFree() { return !taken.get(); }
    String id() { return id; }
    int floor() { return floor; }
    SpotType type() { return type; }
}

class ParkingFloor {
    private final int number;
    private final List<ParkingSpot> spots; // ordered by distance from the entrance

    ParkingFloor(int number, List<ParkingSpot> spots) {
        this.number = number;
        this.spots = List.copyOf(spots);
    }

    int number() { return number; }
    List<ParkingSpot> spots() { return spots; }
}`
        },
        { t: 'code', lang: 'java', caption: '2. Strategies: allocation, pricing (with a decorator) and payment',
          code: `interface SpotAllocationStrategy {
    /** Returns compatible free spots, best first. The caller claims one atomically. */
    List<ParkingSpot> candidates(List<ParkingFloor> floors, Vehicle vehicle);
}

class NearestEntryStrategy implements SpotAllocationStrategy {
    @Override
    public List<ParkingSpot> candidates(List<ParkingFloor> floors, Vehicle vehicle) {
        List<ParkingSpot> result = new ArrayList<>();
        for (ParkingFloor floor : floors) {
            for (ParkingSpot spot : floor.spots()) {
                if (spot.isFree() && spot.type().fits(vehicle.type())) {
                    result.add(spot);
                }
            }
        }
        // List.sort is stable: tightest fit first, then floor order, then distance order.
        result.sort(Comparator.comparingInt((ParkingSpot s) -> s.type().ordinal()));
        return result;
    }
}

interface PricingStrategy {
    BigDecimal fee(Vehicle vehicle, Instant entry, Instant exit); // timestamps allow time-of-day rules
}

class HourlyPricing implements PricingStrategy {
    private final Map<VehicleType, BigDecimal> ratePerHour;

    HourlyPricing(Map<VehicleType, BigDecimal> ratePerHour) {
        this.ratePerHour = new EnumMap<>(VehicleType.class);
        this.ratePerHour.putAll(ratePerHour);
        if (this.ratePerHour.size() != VehicleType.values().length) {   // fail at startup, not at an exit gate
            throw new IllegalArgumentException("every vehicle type needs a rate");
        }
    }

    @Override
    public BigDecimal fee(Vehicle vehicle, Instant entry, Instant exit) {
        long millis = Duration.between(entry, exit).toMillis();
        long hours = Math.max(1, (millis + 3_599_999) / 3_600_000); // round up, minimum one hour
        return ratePerHour.get(vehicle.type()).multiply(BigDecimal.valueOf(hours));
    }
}

/** Decorator: any pricing becomes "first N minutes free" without being modified. */
class GracePeriodPricing implements PricingStrategy {
    private final PricingStrategy delegate;
    private final Duration grace;

    GracePeriodPricing(PricingStrategy delegate, Duration grace) {
        this.delegate = delegate;
        this.grace = grace;
    }

    @Override
    public BigDecimal fee(Vehicle vehicle, Instant entry, Instant exit) {
        return Duration.between(entry, exit).compareTo(grace) <= 0
                ? BigDecimal.ZERO : delegate.fee(vehicle, entry, exit);
    }
}

@FunctionalInterface
interface PaymentProcessor {
    boolean charge(String ticketId, BigDecimal amount);
}

class CardPayment implements PaymentProcessor {
    @Override
    public boolean charge(String ticketId, BigDecimal amount) {
        System.out.println("  card charged " + amount + " for " + ticketId);
        return true;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Core service: entry, exit, availability',
          code: `class ParkingLot {
    private final List<ParkingFloor> floors;
    private final SpotAllocationStrategy allocator;
    private final PricingStrategy pricing;
    private final Supplier<Instant> clock;
    private final Map<String, Ticket> activeTickets = new ConcurrentHashMap<>();
    private final Set<String> platesInside = ConcurrentHashMap.newKeySet();
    private final AtomicLong ticketSeq = new AtomicLong(1000);

    ParkingLot(List<ParkingFloor> floors, SpotAllocationStrategy allocator,
               PricingStrategy pricing, Supplier<Instant> clock) {
        this.floors = List.copyOf(floors);
        this.allocator = allocator;
        this.pricing = pricing;
        this.clock = clock;
    }

    Ticket enter(Vehicle vehicle) {
        if (!platesInside.add(vehicle.plate())) { // atomic check-and-insert
            throw new IllegalStateException("Vehicle already inside: " + vehicle.plate());
        }
        try {
            for (ParkingSpot spot : allocator.candidates(floors, vehicle)) {
                if (spot.tryOccupy()) { // lost the race? just try the next candidate
                    Ticket ticket = new Ticket("T" + ticketSeq.incrementAndGet(), vehicle, spot, clock.get());
                    activeTickets.put(ticket.id(), ticket);
                    return ticket;
                }
            }
            throw new ParkingFullException("No free spot for " + vehicle.type());
        } catch (RuntimeException e) {
            platesInside.remove(vehicle.plate()); // roll back the plate reservation
            throw e;
        }
    }

    Receipt exit(String ticketId, PaymentProcessor payer) {
        Ticket ticket = activeTickets.remove(ticketId); // atomic: a ticket can be redeemed once
        if (ticket == null) {
            throw new IllegalArgumentException("Unknown or already used ticket: " + ticketId);
        }
        boolean paid = false;
        try {
            Instant now = clock.get();
            BigDecimal fee = pricing.fee(ticket.vehicle(), ticket.entryTime(), now);
            if (!payer.charge(ticket.id(), fee)) {   // ticket id doubles as the idempotency key
                throw new IllegalStateException("Payment failed for " + ticketId);
            }
            paid = true;
            ticket.spot().release();
            platesInside.remove(ticket.vehicle().plate());
            return new Receipt(ticket.id(), Duration.between(ticket.entryTime(), now), fee);
        } finally {
            // declined OR thrown (gateway timeout, pricing bug): the car is still parked
            if (!paid) activeTickets.put(ticket.id(), ticket);
        }
    }

    Map<SpotType, Long> availability() {
        Map<SpotType, Long> free = new EnumMap<>(SpotType.class);
        for (SpotType t : SpotType.values()) free.put(t, 0L);   // the display must show "0", not omit it
        for (ParkingFloor floor : floors) {
            for (ParkingSpot spot : floor.spots()) {
                if (spot.isFree()) free.merge(spot.type(), 1L, Long::sum);
            }
        }
        return free;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '4. Driver with a controllable clock (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        ParkingFloor ground = new ParkingFloor(0, List.of(
                new ParkingSpot("G-C1", 0, SpotType.COMPACT),
                new ParkingSpot("G-R1", 0, SpotType.REGULAR)));
        ParkingFloor first = new ParkingFloor(1, List.of(
                new ParkingSpot("F1-R1", 1, SpotType.REGULAR),
                new ParkingSpot("F1-L1", 1, SpotType.LARGE)));

        Instant[] now = { Instant.parse("2025-01-06T09:00:00Z") }; // test-controlled time
        PricingStrategy pricing = new GracePeriodPricing(new HourlyPricing(Map.of(
                VehicleType.MOTORCYCLE, new BigDecimal("10"),
                VehicleType.CAR, new BigDecimal("40"),
                VehicleType.TRUCK, new BigDecimal("90"))), Duration.ofMinutes(15));

        ParkingLot lot = new ParkingLot(List.of(ground, first),
                new NearestEntryStrategy(), pricing, () -> now[0]);

        Ticket bike = lot.enter(new Vehicle("KA01-BIKE", VehicleType.MOTORCYCLE));
        Ticket car = lot.enter(new Vehicle("KA01-CAR", VehicleType.CAR));
        Ticket truck = lot.enter(new Vehicle("KA01-TRUCK", VehicleType.TRUCK));
        System.out.println("bike -> " + bike.spot().id());
        System.out.println("car -> " + car.spot().id());
        System.out.println("truck -> " + truck.spot().id());
        System.out.println("free: " + lot.availability());

        try {
            lot.enter(new Vehicle("KA01-TRUCK2", VehicleType.TRUCK));
        } catch (ParkingFullException e) {
            System.out.println("refused: " + e.getMessage());
        }

        now[0] = now[0].plus(Duration.ofMinutes(130)); // 2h10m later -> 3 billable hours
        Receipt r = lot.exit(car.id(), new CardPayment());
        System.out.println("receipt: " + r);
        try {
            lot.exit(car.id(), new CardPayment());
        } catch (IllegalArgumentException e) {
            System.out.println("second exit: " + e.getMessage());
        }
        System.out.println("free: " + lot.availability());
    }
}

/* Expected output:
bike -> G-C1
car -> G-R1
truck -> F1-L1
free: {COMPACT=0, REGULAR=1, LARGE=0}
refused: No free spot for TRUCK
  card charged 120 for T1002
receipt: Receipt[ticketId=T1002, parked=PT2H10M, amount=120]
second exit: Unknown or already used ticket: T1002
free: {COMPACT=0, REGULAR=2, LARGE=0}
*/`
        },
        { t: 'callout', kind: 'note', title: 'Why allocation is not under one big lock', text: "A global `synchronized` on `enter()` would be correct and trivially simple, and for a single lot with a few gates it is even acceptable. The lock-free claim shown here scales better and, more importantly, teaches the pattern interviewers want: **find candidates without holding a lock, then claim atomically and retry on loss**." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'p', text: "Narrate the two flows with a sequence diagram. Point at where the atomic operations are: that is where your concurrency answer lives." },
        { t: 'sequence', caption: 'Entry: rank candidates, claim atomically, issue ticket.',
          actors: [
            { id: 'g', label: 'Entry gate' },
            { id: 'lot', label: 'ParkingLot' },
            { id: 'al', label: 'AllocationStrategy' },
            { id: 'sp', label: 'ParkingSpot' }
          ],
          steps: [
            { from: 'g', to: 'lot', text: 'enter(vehicle)' },
            { from: 'lot', to: 'lot', text: 'platesInside.add(plate)', note: 'atomic; rejects a duplicate vehicle' },
            { from: 'lot', to: 'al', text: 'candidates(floors, vehicle)' },
            { from: 'al', to: 'lot', text: 'ranked free spots', dashed: true },
            { from: 'lot', to: 'sp', text: 'tryOccupy() on best', note: 'compareAndSet(false,true)' },
            { from: 'sp', to: 'lot', text: 'false (lost race) -> try next', dashed: true },
            { from: 'lot', to: 'sp', text: 'tryOccupy() on next' },
            { from: 'sp', to: 'lot', text: 'true', dashed: true },
            { from: 'lot', to: 'g', text: 'Ticket(id, spot, entryTime)', dashed: true }
          ] },
        { t: 'sequence', caption: 'Exit: redeem ticket once, price, pay, then free the spot.',
          actors: [
            { id: 'g', label: 'Exit gate' },
            { id: 'lot', label: 'ParkingLot' },
            { id: 'pr', label: 'PricingStrategy' },
            { id: 'pay', label: 'PaymentProcessor' },
            { id: 'sp', label: 'ParkingSpot' }
          ],
          steps: [
            { from: 'g', to: 'lot', text: 'exit(ticketId, payer)' },
            { from: 'lot', to: 'lot', text: 'activeTickets.remove(id)', note: 'atomic; second scan finds nothing' },
            { from: 'lot', to: 'pr', text: 'fee(vehicle, entry, now)' },
            { from: 'pr', to: 'lot', text: 'amount', dashed: true },
            { from: 'lot', to: 'pay', text: 'charge(ticketId, amount)' },
            { from: 'pay', to: 'lot', text: 'true', dashed: true },
            { from: 'lot', to: 'sp', text: 'release()' },
            { from: 'lot', to: 'g', text: 'Receipt', dashed: true }
          ] },
        { t: 'p', text: "Note the order in `exit`: **free the spot only after payment succeeds**. If payment is declined or throws, the `finally` block re-inserts the ticket, so the car is still legitimately parked and the driver can retry. A timeout leaves the outcome unknown, which is why the ticket id goes to the processor: a real gateway integration uses it as the idempotency key so the retry is not charged twice. While a payment is in progress a second scan is told the ticket is unknown or used." }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'p', text: "Interviewers love the 'now add X' round. The answer format that works: name the **one class that changes**, name the classes that must not change, and say 'this is Open/Closed' ([[solid]])." },
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['New vehicle type (electric scooter, bus)', "Add an enum constant to `VehicleType`, extend the `switch` in `SpotType.fits` (the compiler rejects a switch expression that misses a constant), add its rate to the pricing map (`HourlyPricing` refuses to start without it).", '`ParkingLot`, strategies, tickets'],
          ['New spot type (EV charging)', "Add `EV_CHARGING` to `SpotType`, add an `ELECTRIC_CAR` vehicle type and update `fits`. The compiler does not check this side, so decide explicitly who may use the new spot and where it ranks in the tightest-fit order.", '`ParkingLot`, `ParkingFloor`'],
          ['New pricing (weekend surge, flat night rate, monthly pass)', "New class implementing `PricingStrategy`, or another decorator. Compose: `new WeekendSurge(new GracePeriodPricing(new HourlyPricing(...)))`; it has the entry and exit instants to work from.", 'Every existing pricing class and the service'],
          ["New allocation (lowest floor first, near the elevator)", "New `SpotAllocationStrategy`. Sort by a different key.", 'Service, spots, pricing'],
          ['New payment (UPI, wallet, FASTag)', "New `PaymentProcessor` implementation, or a lambda.", 'Everything else'],
          ['Reservations', "Add a `Reservation` entity and a `RESERVED` state to the spot (turn the boolean into an enum guarded by compare-and-set on an `AtomicReference`).", 'Pricing, payment'],
          ['Multiple lots / branches', "Introduce a `ParkingLotRegistry`; the lot already has no static state.", 'Lot internals (this is why we avoided a Singleton)']
        ], caption: 'A good extension changes one class or adds one class.' },
        { t: 'callout', kind: 'sde2', title: 'The honest weak spot', text: "Adding a vehicle type still edits `SpotType.fits`. That is an acceptable, localized edit with a compiler-checked switch. If the interviewer pushes for a fully open model, move the rule to a `CompatibilityPolicy` interface and inject it into the strategy. Say the trade-off aloud: more indirection for a rule that changes rarely." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'p', text: "Entry gates and exit gates run as separate threads (or separate processes behind one service). Walk through what could go wrong with a naive implementation, then show the fix. Background in [[concurrency-basics]]." },
        { t: 'table', head: ['Race', 'How it happens', 'Fix in this design'], rows: [
          ['Two cars get the same spot', "Gate A and gate B both read `spot.isFree() == true` and both set it taken (check-then-act).", "`tryOccupy()` is a single `compareAndSet`. Exactly one caller sees true; the other tries the next candidate. Allocation never trusts the stale candidate list."],
          ['Same ticket redeemed twice (two exit gates, a duplicated scan)', "Both threads read the ticket from a plain map, both compute a fee and release the spot, and a second car might be in that spot by the time the second release runs.", "`ConcurrentHashMap.remove(id)` returns the ticket to exactly one caller. The loser gets null and an error."],
          ['Same plate enters twice at once', "Two entry threads check a set for the plate, both find it absent, both add.", "`Set.add` on a concurrent set is atomic check-and-insert; the false return means duplicate."],
          ['Spot freed while someone still sees it in a candidate list', "Harmless: a stale free spot just fails to claim, or a newly freed spot is missed this round.", "Candidate lists are advisory snapshots. Only `tryOccupy` is authoritative."],
          ['Release before payment succeeds', "Spot is handed to a new car, then the payment fails and the first driver is stuck.", "Release only after `charge` returns true; on failure re-insert the ticket."]
        ], caption: 'Every race here is a check-then-act. The cure is making the check and the act one atomic operation.' },
        { t: 'h', text: 'Locking granularity trade-offs' },
        { t: 'compare', title: 'How coarse should the lock be?', items: [
          { name: 'One lock on the whole lot', pros: ['Obviously correct, little code', 'Easy to add multi-step invariants'], cons: ['All gates serialise, including the O(N) candidate scan', 'A slow payment call inside the lock would block entries'], useWhen: 'prototype, one or two gates, few spots' },
          { name: 'Per-spot atomic claim (this design)', pros: ['Contention only on the same spot', 'No lock held while ranking or paying', 'No deadlock possible'], cons: ['Candidate scan repeats work if many races lose', 'Cross-spot invariants (reserve two adjacent spots) need extra care'], useWhen: 'default for this problem' },
          { name: 'Per-floor lock', pros: ['Middle ground; simple counters per floor'], cons: ['Nearest-spot across floors needs multiple locks, so ordering rules to avoid deadlock'], useWhen: 'if you keep per-floor free-spot counters or queues' }
        ] },
        { t: 'p', text: "If the interviewer asks for O(1) allocation, keep a `ConcurrentLinkedQueue<ParkingSpot>` of free spots per (floor, SpotType) and `poll()` instead of scanning; releasing offers the spot back. Polling is itself atomic, so the claim race disappears and the cost becomes a per-queue operation." }
      ]
    },
    {
      id: 'testing',
      title: 'Testing the design',
      blocks: [
        { t: 'p', text: "Injected time and payment make the interesting cases one-liners. Mention these in the interview; they show you designed for testability on purpose." },
        { t: 'list', ordered: false, items: [
          "**Pricing table tests:** 14 or 15 minutes with grace gives 0; 16 minutes gives one hour; 60 minutes and 1 second gives two hours; no sleep needed because the clock is a `Supplier`.",
          "**Compatibility matrix test:** loop all `VehicleType` x `SpotType` and assert the 9 expected booleans of `fits`.",
          "**Refusal test:** fill the large spots, then enter a truck and expect `ParkingFullException` and that the plate can try again later (the rollback path).",
          "**Race test:** start 50 threads entering motorcycles (they fit every spot) into a lot with 10 spots using a `CountDownLatch`; assert exactly 10 tickets, 40 refusals and 10 distinct spot ids.",
          "**Failed payment test:** pass `(id, amt) -> false`, assert the exception, then that a retry with a working processor succeeds and the spot is released."
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. How do you find the nearest spot faster than a full scan?' },
        { t: 'p', text: "Keep a free-spot index per (floor, SpotType): a `ConcurrentSkipListSet` ordered by distance, or a queue. Allocation takes `pollFirst()` from the tightest-fit set that is non-empty, scanning floors lowest first. Release re-inserts. Cost per entry drops from O(total spots) to O(floors x types)." },
        { t: 'h', text: '2. How do you add monthly passes and a 10-minute reservation?' },
        { t: 'p', text: "A pass is a `PricingStrategy` that returns zero when the plate has a valid `Pass` (looked up through a `PassRepository` injected into it). A reservation adds a spot state RESERVED with an expiry timestamp; a scheduled sweeper (or a lazy check at claim time) converts expired reservations back to FREE. Spot state becomes an `AtomicReference<SpotState>` so transitions stay atomic." },
        { t: 'h', text: '3. Why not make Car, Bike and Truck subclasses?' },
        { t: 'p', text: "They would differ only in a constant. The behaviour that varies (which spot, what rate) is keyed by type and lives in the strategies, so inheritance buys no polymorphism and costs a class per type. If vehicles later gained real behaviour (a truck needs two adjacent spots), I would introduce subclasses or a `SpotRequirement` object at that point." },
        { t: 'h', text: '4. Now make it distributed: ten lots and a mobile app showing availability.' },
        { t: 'p', text: "Each lot keeps its own authoritative state, because the claim must be local to the barrier hardware. A central service stores per-lot availability counters, updated by events from each lot through a queue ([[message-queues]]); the app reads a cached, eventually consistent count. Within one lot, if several service replicas share the database, replace the in-memory CAS with a row-level compare-and-set (`UPDATE spot SET taken=1 WHERE id=? AND taken=0`, check rows affected) or a lock, see [[distributed-locks]]. Ticket ids come from a sequence or ID generator ([[cs-unique-id-generator]])." },
        { t: 'h', text: '5. What if the lot has a million entries a day: data and history?' },
        { t: 'p', text: "On exit, publish a `ParkingCompleted` event (ticket, spot, duration, amount) and let a separate consumer write it to analytics storage. The hot path only holds active tickets, so memory is bounded by the lot capacity." },
        { t: 'h', text: '6. How do you handle a lost ticket?' },
        { t: 'p', text: "Look up the active ticket by plate through a secondary index (`plate -> ticketId`), charge the maximum daily fee as policy, then proceed through the same `exit` path. `PricingStrategy` cannot tell that a ticket was lost, so the lost-ticket method passes a penalty pricing into the shared exit code instead of branching inside the normal one." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Requirements', 'Starts coding the classes immediately.', 'Spends five minutes on questions, states assumptions, lists out-of-scope.'],
          ['Entities', 'Seven near-empty classes (Car, Bike, CompactSpot...).', "Enums and records for labels, classes only where behaviour or identity exists. Can justify each."],
          ['Patterns', "Singleton lot, 'factory' for no reason.", 'Strategy for allocation and pricing because those change; decorator when composition appears; DI for time and payment.'],
          ['Edge cases', 'Happy path only.', 'Lot full, duplicate plate, ticket reuse, failed payment, spot freed order, rounding rules.'],
          ['Concurrency', "Says 'add synchronized' when asked.", 'Spots the check-then-act race unprompted, uses compare-and-set, explains granularity and the failure mode of each alternative.'],
          ['Testability', 'Calls Instant.now() inside the service.', 'Injects clock, payment and strategies; lists concrete tests.'],
          ['Trade-offs', 'Presents one design as the answer.', "States what was rejected (global lock, subclass hierarchy) and when it would be right."]
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'The core is an in-memory ParkingLot service over floors and spots. Allocation and pricing are strategies because they change; payment is injected. Entry ranks candidate spots then claims one with compareAndSet, exit removes the ticket from a concurrent map so it is redeemable once, and we only release the spot after payment succeeds. For multiple lots I would keep each lot authoritative locally and publish availability events centrally.'" }
      ]
    }
  ],
  takeaways: [
    "Extract nouns and verbs, then decide per noun: enum, record, class or interface. A label is an enum value, not a subclass.",
    "The two things that obviously vary, spot allocation and pricing, go behind Strategy interfaces; a Decorator composes pricing rules such as a grace period.",
    "Put the vehicle-to-spot compatibility rule in one place (`SpotType.fits`) so adding a type is a one-method change.",
    "Two gates mean two threads: replace check-then-act with an atomic claim (`compareAndSet`) and retry the next candidate on loss.",
    "Make ticket redemption atomic with `ConcurrentHashMap.remove`, and release the spot only after payment succeeds.",
    "Inject the clock, strategies and payment processor so every rule is unit-testable without sleeping.",
    "Avoid the Singleton lot; it blocks tests and multiple branches. Pass one instance explicitly."
  ],
  interviewQuestions: [
    { q: 'Design a parking lot. Walk me through your classes and how a car enters and exits.', level: 'SDE-2', hint: 'Requirements, then entities, then the two strategies, then the atomic claim.',
      answer: ['Clarify vehicle and spot types, pricing and payment; state out-of-scope.', 'Model: ParkingLot service, ParkingFloor, ParkingSpot, Ticket and Vehicle as records, enums for types.', 'Entry: rank candidates via SpotAllocationStrategy, claim with an atomic tryOccupy, issue ticket.', 'Exit: remove ticket atomically, price via PricingStrategy, charge, release spot, return receipt.', 'Mention what you would test and the concurrency risks.'] },
    { q: 'Two cars arrive at two gates at the same time and the only free spot is the same one. What happens?', level: 'SDE-2', hint: 'Check-then-act; make the claim one atomic operation.',
      answer: ['Naive code checks isFree then sets taken, so both win.', 'Fix: AtomicBoolean.compareAndSet in tryOccupy; exactly one succeeds.', 'The loser moves on to the next ranked candidate or gets a ParkingFullException.', 'No lock held across scan or payment, so gates do not block each other.'] },
    { q: 'How would you add dynamic pricing (surge at peak hours) and a monthly pass without touching ParkingLot?', level: 'SDE-2', hint: 'New PricingStrategy classes; compose with decorators.',
      answer: ['Implement PricingStrategy for surge, wrapping a base strategy as a decorator.', 'Pass holder: a strategy consulting a PassRepository returns zero.', 'Wire the composition in the application bootstrap; ParkingLot unchanged (Open/Closed).', 'Time-of-day rules read the entry and exit instants passed to `fee`, so they stay testable.'] },
    { q: 'How do you make spot allocation O(1) and still pick the nearest spot?', level: 'SDE-2', hint: 'Free-spot index per floor and type.',
      answer: ['Maintain a sorted concurrent set or queue of free spots per (floor, type).', 'Allocate by polling the tightest-fit non-empty set scanning floors in order.', 'Release offers the spot back; polling is atomic so no separate claim race.', 'Cost is O(floors x types) per entry instead of O(spots).'] },
    { q: 'Why is a Singleton ParkingLot a bad idea in an interview answer?', level: 'SDE-2', hint: 'Global state, tests, multiple instances.',
      answer: ['Global state is shared by every test and caller.', 'Cannot support two branches or parallel test cases.', 'Hides dependencies; DI makes them explicit.', 'Single instance is a deployment fact, not a class-enforced rule.'] }
  ],
  quiz: [
    { q: 'You model Car, Motorcycle and Truck as subclasses of Vehicle with no extra methods beyond a constant. What is the best critique?',
      options: ['Perfect OOP, since each vehicle is an is-a Vehicle', 'The subclasses add no behaviour; an enum on a record gives the same result with less code', 'It breaks Liskov substitution', 'It prevents the use of interfaces'], answer: 1,
      explain: 'Inheritance is for polymorphic behaviour. Here only a label differs, so an enum is simpler and the compiler can check switches over it. Nothing violates LSP, and interfaces are unaffected; the problem is needless structure.' },
    { q: 'Two entry gates run on two threads. Spot S is free. Which implementation of claiming is correct?',
      options: ['if (spot.isFree()) spot.occupied = true;', 'synchronized on the ticket object after choosing the spot', 'A volatile boolean for occupied, read then written', 'AtomicBoolean.compareAndSet(false, true) and retry another candidate on false'], answer: 3,
      explain: 'The first and third are check-then-act: both threads read free and both write. A volatile only guarantees visibility, not atomicity. Locking the ticket protects nothing shared because each thread has its own ticket. Compare-and-set makes the check and the write one step.' },
    { q: 'In exit(), where should the spot be released relative to the payment?',
      options: ['Before payment, so the lot frees capacity sooner', 'After payment succeeds, and on failure the ticket is re-inserted', 'In a finally block regardless of payment outcome', 'At the next entry that needs it'], answer: 1,
      explain: 'Releasing early lets a new car take the spot while the original driver, whose payment failed, is still inside. Release after success and keep the ticket valid on failure. A finally block would free the spot even when the fee was not collected.' },
    { q: 'Product asks for "first 15 minutes free" on top of existing hourly pricing, and later "weekend surge" on top of both. The cleanest change is:',
      options: ['Add boolean flags to HourlyPricing for each rule', 'Subclass ParkingLot for every combination', 'Wrap pricing strategies in decorators that implement PricingStrategy', 'Compute the discounts in the exit gate UI'], answer: 2,
      explain: 'Decorators let rules stack at wiring time without modifying existing classes. Flags create combinatorial branches in one class, subclassing the lot ties rules to the whole service, and doing it in the UI scatters business logic.' },
    { q: 'You use a global synchronized on enter() and call the payment gateway inside exit() under the same lock. What is the biggest risk?',
      options: ['Deadlock between entry and exit', 'A slow or hanging payment call blocks every entry gate', 'Spots can be double allocated', 'The tickets become mutable'], answer: 1,
      explain: 'Holding one lock while doing network I/O makes the slowest payment determine throughput for all gates. Double allocation is prevented, not caused, by the lock, and a single lock cannot deadlock with itself. Do the I/O outside any shared lock.' },
    { q: 'Why is a ConcurrentHashMap.remove(ticketId) a good redemption check?',
      options: ['It is faster than get', 'It returns the removed value to exactly one caller, making the redeem atomic', 'It sorts tickets by entry time', 'It makes the Ticket immutable'], answer: 1,
      explain: 'remove is an atomic read-and-delete, so two exit gates scanning the same ticket cannot both obtain it. A get followed by remove is again check-then-act. Speed and immutability are unrelated.' }
  ],
  flashcards: [
    { front: 'Why are VehicleType and SpotType enums rather than class hierarchies here?', back: 'They are closed sets that differ by label, not behaviour. An enum with a fits() method keeps the rule in one place and lets the compiler check switches.' },
    { front: 'Where does the Strategy pattern appear in the parking lot?', back: 'SpotAllocationStrategy (nearest, lowest floor) and PricingStrategy (hourly, flat, surge). Both are business rules that change often.' },
    { front: 'How do you prevent two cars from getting the same spot?', back: 'Make the claim atomic: AtomicBoolean.compareAndSet(false, true). The loser tries the next ranked candidate.' },
    { front: 'Why release the spot only after payment succeeds?', back: 'If payment fails the car is still parked. Releasing early could give the spot away; keep the ticket valid and let the driver retry.' },
    { front: 'How is "first 15 minutes free" added without editing HourlyPricing?', back: 'A GracePeriodPricing decorator implementing PricingStrategy that returns zero within the grace window and otherwise delegates.' },
    { front: 'Why inject a Supplier<Instant> clock?', back: 'So tests can simulate any duration instantly, and time is an explicit dependency instead of a hidden call to now(). Use Instant, not LocalDateTime, so a daylight-saving change cannot distort the duration.' },
    { front: 'Why avoid a Singleton ParkingLot?', back: 'Global state shared across tests, no multi-branch support and hidden dependencies. Create one instance and pass it explicitly.' },
    { front: 'How to make nearest-spot allocation O(1)?', back: 'Keep a concurrent sorted set or queue of free spots per (floor, SpotType); poll the tightest-fit one. Release offers it back.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'JLS 17, section 15.28: switch expressions', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-15.html#jls-15.28', supports: 'A switch expression over an enum without default must list every constant or it does not compile.' },
    { title: 'LocalDateTime (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/time/LocalDateTime.html', supports: 'LocalDateTime has no time zone and cannot represent an instant on the time-line.' },
    { title: 'AtomicBoolean (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/atomic/AtomicBoolean.html', supports: 'compareAndSet atomically sets the value only if it equals the expected one and reports success.' },
  ],
  resources: [
    { title: 'Strategy pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring Guru', why: 'A clear walk-through of the pattern used for allocation and pricing, with the same structure as our interfaces.', free: true },
    { title: 'Decorator pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/decorator', type: 'article', author: 'Refactoring Guru', why: 'Shows stacking behaviours around a common interface, the shape of GracePeriodPricing.', free: true },
    { title: 'java.util.concurrent.atomic package docs', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/atomic/package-summary.html', type: 'docs', author: 'Oracle', why: 'Reference for AtomicBoolean and compare-and-set semantics used to claim spots.', free: true },
    { title: 'Java Concurrency in Practice', url: 'https://jcip.net/', type: 'book', author: 'Brian Goetz et al.', why: 'The deep reference on check-then-act races, atomicity and lock granularity.', free: false }
  ],
  viz: []
});
