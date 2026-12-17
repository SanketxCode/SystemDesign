SDH.addMachine({
  "id": "mc-parking-lot",
  "title": "Multi-floor Parking Lot",
  "subtitle": "Tickets, slot types, a pluggable allocation strategy, an exact hourly fee on an injected clock, and no slot ever handed out twice.",
  "level": 1,
  "minutes": 90,
  "topic": "lld-parking-lot",
  "language": "java",
  "brief": [
    {
      "t": "p",
      "text": "A shopping centre has a multi-storey car park with several entry and exit gates that all work at the same time. A vehicle arrives, the system picks a free slot of the right kind and prints a ticket. When the vehicle leaves, the driver presents the ticket and pays a fee based on how long it stayed. Your job is the core of that system: the allocation of slots, the tickets, the fee, and the availability counts. No UI, no payment gateway, no persistence."
    },
    {
      "t": "p",
      "text": "The shipped `Api.java` holds the types below; do not change it. You implement the two factories in `Solution.java` and return your own class behind `ParkingLotApi`. The tests see nothing but the interface and the factories, so structure your classes as you like. Time comes only from the `java.time.Clock` you are given (the tests use `ManualClock`); never read the wall clock and never sleep."
    },
    {
      "t": "h",
      "text": "Entities"
    },
    {
      "t": "table",
      "head": [
        "Type",
        "Meaning"
      ],
      "rows": [
        [
          "`VehicleType`",
          "`MOTORCYCLE`, `CAR`, `TRUCK`. `type.slotType()` gives the one slot type it may use."
        ],
        [
          "`SlotType`",
          "`SMALL`, `MEDIUM`, `LARGE`. **A vehicle only ever parks in its own slot type**: motorcycle in SMALL, car in MEDIUM, truck in LARGE. A free LARGE slot is never given to a car (a bonus idea, not a rule)."
        ],
        [
          "`Layout`",
          "The building. `Layout.of(\"SMM\", \"SML\")` is two floors of three slots. Floors are numbered from 0. The character position is the slot number minus one, so slot numbers start at 1 on every floor, and a lower number is closer to the entrance. Floor 0 is closest to the entrance, then floor 1, and so on."
        ],
        [
          "`Slot`",
          "`(floor, number, type)`, one physical slot."
        ],
        [
          "`Vehicle`",
          "`(plate, type)`. A blank plate or null type is rejected by the constructor."
        ],
        [
          "`Ticket`",
          "`(id, plate, vehicleType, floor, slot, entryTime)`. `entryTime` is `clock.instant()` at the moment of parking. Ticket ids are non-blank and unique; their format is up to you."
        ]
      ],
      "caption": "Value types shipped in Api.java."
    },
    {
      "t": "h",
      "text": "Operations"
    },
    {
      "t": "table",
      "head": [
        "Signature",
        "Behaviour"
      ],
      "rows": [
        [
          "`Ticket park(Vehicle v)`",
          "Allocates a slot and returns the ticket. Throws `LotFullException` when no free slot of the vehicle's slot type exists anywhere in the building, and `VehicleAlreadyParkedException` when that plate already has an active ticket. A rejected call changes nothing: no slot is used and the plate is not marked as parked."
        ],
        [
          "`long unpark(String ticketId)`",
          "Frees the slot and returns the fee. Throws `InvalidTicketException` for an id that was never issued (null and blank included) and `TicketAlreadyUsedException` (a subclass of `InvalidTicketException`) when the ticket has already been used to leave. A rejected call changes nothing; in particular a second use of a ticket must never free a slot that now holds another vehicle."
        ],
        [
          "`int available(int floor, SlotType t)`",
          "Free slots of that type on that floor. A floor outside the building is an `IllegalArgumentException`."
        ],
        [
          "`int available(SlotType t)`",
          "Free slots of that type in the whole building."
        ],
        [
          "`Solution.create(Layout, Clock)`",
          "A lot with the **default** behaviour: nearest allocation and the hourly pricing below."
        ],
        [
          "`Solution.create(Layout, AllocationStrategy, PricingRule, Clock)`",
          "The same lot with your plugged-in strategy and pricing rule instead of the defaults."
        ]
      ]
    },
    {
      "t": "h",
      "text": "Allocation"
    },
    {
      "t": "list",
      "ordered": false,
      "items": [
        "The lot first filters the free slots down to those of the vehicle's slot type and sorts them **nearest first**: lowest floor, then lowest slot number. It then calls `strategy.choose(vehicle, freeCompatibleSlots)` and the strategy returns one of them.",
        "The default strategy takes the first element of that list, i.e. the nearest slot.",
        "The list given to a strategy contains only slots that are currently free and of the right type, and is never empty: if there is no such slot the lot throws `LotFullException` without calling the strategy.",
        "A strategy may be asked more than once per `park` (for example when another gate claimed the chosen slot first and the lot tries again), so it must be a pure function of its arguments."
      ]
    },
    {
      "t": "h",
      "text": "Pricing: the default hourly rule"
    },
    {
      "t": "p",
      "text": "The fee is computed from the exact time between `ticket.entryTime()` and `clock.instant()` at the moment of `unpark`, as a `Duration` with full precision (do not round it to minutes or seconds first)."
    },
    {
      "t": "list",
      "ordered": true,
      "items": [
        "If the stay is **15 minutes or less** (exactly 15:00 included, and zero), the fee is 0.",
        "Otherwise the stay is billed in **started hours**: `hours = ceil(stay / 1 hour)`. So 15:00.001 up to exactly 60:00 is 1 hour; 60:00.001 up to exactly 120:00 is 2 hours; and so on. There is no daily cap.",
        "The fee is `hours * rate` in whole currency units, with the rate per hour of **10 for a motorcycle, 20 for a car and 50 for a truck**.",
        "A custom `PricingRule` replaces all of this: the lot calls `rule.fee(vehicleType, stay)` once per `unpark` and returns its result."
      ]
    },
    {
      "t": "h",
      "text": "Worked sample"
    },
    {
      "t": "p",
      "text": "`Layout.of(\"SMM\", \"SML\")`: floor 0 has slot 1 SMALL, slots 2 and 3 MEDIUM; floor 1 has slot 1 SMALL, slot 2 MEDIUM, slot 3 LARGE. Default strategy and pricing."
    },
    {
      "t": "code",
      "lang": "text",
      "code": "10:00  park(CAR KA-01)         -> ticket A: floor 0, slot 2\n10:00  park(CAR KA-02)         -> ticket B: floor 0, slot 3\n10:05  park(MOTORCYCLE MH-09)  -> ticket C: floor 0, slot 1\n10:10  park(CAR KA-03)         -> ticket D: floor 1, slot 2\n10:10  park(CAR KA-04)         -> LotFullException (all 3 MEDIUM slots taken)\n10:10  park(CAR KA-01)         -> VehicleAlreadyParkedException\n10:10  available(0, MEDIUM)=0  available(MEDIUM)=0  available(SMALL)=1  available(1, LARGE)=1\n10:14  unpark(A)               -> 0        (14 minutes, inside the 15-minute grace)\n10:14  park(CAR KA-04)         -> floor 0, slot 2   (the slot A freed is the nearest again)\n11:05  unpark(C)               -> 10       (60:00 exactly = 1 hour at 10)\n11:05  unpark(B)               -> 40       (65 minutes = 2 started hours at 20)\n11:05  unpark(B)               -> TicketAlreadyUsedException\n11:05  unpark(\"nope\")          -> InvalidTicketException\n11:05  available(0, MEDIUM)    -> 1        (B's slot is free, KA-04 still holds slot 2)"
    },
    {
      "t": "callout",
      "kind": "note",
      "title": "Concurrency in one sentence",
      "text": "Several gates call `park` and `unpark` at once. Two vehicles must never receive the same slot, one ticket must free its slot exactly once however many gates scan it, and one plate must never hold two tickets. The tests check all three with many threads released at the same instant."
    }
  ],
  "requirements": [
    "Model floors, slots, slot types, vehicles and tickets from the given `Layout`; each vehicle type uses only its own slot type.",
    "`park` returns a ticket with the floor, slot number, plate, type and the clock's entry time, and ids that are unique.",
    "Default allocation is nearest to the entrance (lowest floor, then lowest slot number) and a freed slot becomes eligible again immediately.",
    "The allocation strategy is pluggable through `AllocationStrategy`, and receives exactly the free, compatible slots in nearest-first order.",
    "`unpark` computes the fee with the exact hourly rule (15 minutes free, started hours, 10/20/50) and frees the slot.",
    "Fee computation is pluggable through `PricingRule` without editing the lot.",
    "Lot full, unknown ticket, used ticket, duplicate plate and bad floor are rejected with the stated exceptions, leaving all counts unchanged.",
    "`available(floor, type)` and `available(type)` are always consistent with the tickets that are active.",
    "Thread safe: no double allocation of a slot, no double free, no two tickets for one plate, with many gates working concurrently."
  ],
  "bonus": [
    "Add a second allocation strategy (for example fill the highest floor first, or spread vehicles evenly across floors) and a second pricing rule (for example a flat evening rate) as new classes, without editing the existing strategy, rule or the lot.",
    "Allow a vehicle to use a larger slot when its own type is full (motorcycle in MEDIUM, car in LARGE) behind a configurable rule, keeping the 'smallest fit first' preference.",
    "Reserved and EV-charging slots: a new slot attribute and a vehicle requirement, handled without a growing chain of `if` statements.",
    "A display board observer that is told when availability changes (listener interface, no polling) and a simple console implementation.",
    "A lost-ticket exit by plate with a fixed penalty fee, going through the same exit path as a normal ticket.",
    "Make the nearest-slot lookup fast (a sorted free set per slot type) instead of scanning every slot on every park."
  ],
  "rules": [
    "In memory only. Java 17 and the standard library only: no frameworks, no libraries, no database.",
    "Do not edit `Api.java` or `Tests.java`. Implement both factories in `Solution.java`; add as many classes as you want.",
    "Compile and run with the command shown: `javac -d out *.java && java -cp out Tests`. Every test must print PASS before you score yourself.",
    "All time comes from the injected clock: no `System.currentTimeMillis`, no `Instant.now()`, no sleeping in your code or your own tests.",
    "Keep the code readable: small classes, clear names, no god class. Do not make the lot a singleton.",
    "Write a few tests or a `main` demo of your own for what the shipped tests do not cover (your bonus work, extra fee cases).",
    "Time box: 90 minutes. Get the single-threaded flow green first, then make it thread safe, then take a bonus item."
  ],
  "pitfalls": [
    "Putting the fee rules and the slot choice as `if` / `switch` chains inside the lot instead of behind `PricingRule` and `AllocationStrategy`. The brief asks for both to be replaceable.",
    "Rounding the stay to whole minutes or hours with integer division before applying the rule: 60 minutes and 1 second must be 2 hours, 15:00 exactly must be free, 15:01 must not.",
    "Finding the nearest free slot by scanning and then marking it occupied as two separate steps. Two gates pick the same slot. Claim must be a single atomic action that only one thread can win, with a retry when it loses.",
    "Freeing the slot in `unpark` before checking that the ticket is still active: a double scan frees a slot that a new vehicle already holds. Remove or flip the ticket atomically first.",
    "Computing availability by counting a separate counter that can drift from the real slots, so `available` disagrees with the tickets after a failed park or a double exit.",
    "Leaving the plate marked as parked when `park` throws `LotFullException`, so the same vehicle can never enter again.",
    "Using floor and slot numbers from zero, or handing a vehicle a slot of another type because it is 'free anyway'.",
    "Making the lot a singleton or putting static mutable state in it: two lots in one process (as the tests create) then share slots.",
    "Reading `LocalDateTime.now()` or similar inside the lot instead of the injected clock, which makes the fee untestable."
  ],
  "files": [
    {
      "name": "Api.java",
      "role": "starter",
      "note": "Value types, strategy and pricing interfaces, exceptions, ParkingLotApi and ManualClock. Compiles as given; do not edit.",
      "code": `import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

enum VehicleType {
    MOTORCYCLE, CAR, TRUCK;

    /** The only slot type this vehicle may use. */
    SlotType slotType() {
        return switch (this) {
            case MOTORCYCLE -> SlotType.SMALL;
            case CAR -> SlotType.MEDIUM;
            case TRUCK -> SlotType.LARGE;
        };
    }
}

enum SlotType { SMALL, MEDIUM, LARGE }

/** A vehicle asking for a slot. The plate must be non-blank and the type non-null, else IllegalArgumentException. */
record Vehicle(String plate, VehicleType type) {
    Vehicle {
        if (plate == null || plate.isBlank()) throw new IllegalArgumentException("plate must not be blank");
        if (type == null) throw new IllegalArgumentException("type must not be null");
    }
}

/** One physical slot. floor starts at 0, number starts at 1 on every floor. */
record Slot(int floor, int number, SlotType type) { }

/** What the entry gate hands out. floor and slot identify where the vehicle was sent. */
record Ticket(String id, String plate, VehicleType vehicleType, int floor, int slot, Instant entryTime) { }

/**
 * The building. floors.get(0) is floor 0; the character position in a floor string is the slot number minus 1,
 * and a lower number is closer to the entrance. Layout.of("SMM", "SML") is two floors of three slots each:
 * floor 0 has slot 1 SMALL, slot 2 MEDIUM, slot 3 MEDIUM.
 */
record Layout(List<List<SlotType>> floors) {
    Layout {
        if (floors == null || floors.isEmpty()) throw new IllegalArgumentException("at least one floor is required");
        List<List<SlotType>> copy = new ArrayList<>();
        for (List<SlotType> f : floors) copy.add(List.copyOf(f));
        floors = List.copyOf(copy);
    }

    /** Each string is one floor; S = SMALL, M = MEDIUM, L = LARGE. Any other character is an IllegalArgumentException. */
    static Layout of(String... floors) {
        List<List<SlotType>> out = new ArrayList<>();
        for (String f : floors) {
            List<SlotType> slots = new ArrayList<>();
            for (char c : f.toCharArray()) {
                switch (c) {
                    case 'S' -> slots.add(SlotType.SMALL);
                    case 'M' -> slots.add(SlotType.MEDIUM);
                    case 'L' -> slots.add(SlotType.LARGE);
                    default -> throw new IllegalArgumentException("unknown slot letter: " + c);
                }
            }
            out.add(slots);
        }
        return new Layout(out);
    }
}

/** Decides which free slot a vehicle gets. See the brief for what the lot passes in. */
interface AllocationStrategy {
    Optional<Slot> choose(Vehicle vehicle, List<Slot> freeCompatibleSlots);
}

/** Computes the fee for one stay, in whole currency units. */
interface PricingRule {
    long fee(VehicleType type, Duration parked);
}

class LotFullException extends RuntimeException {
    public LotFullException(String message) { super(message); }
}

/** The ticket id is unknown (or null or blank). */
class InvalidTicketException extends RuntimeException {
    public InvalidTicketException(String message) { super(message); }
}

/** The ticket was valid but has already been used to leave. Is an InvalidTicketException. */
class TicketAlreadyUsedException extends InvalidTicketException {
    public TicketAlreadyUsedException(String message) { super(message); }
}

/** A vehicle with this plate is already parked. */
class VehicleAlreadyParkedException extends RuntimeException {
    public VehicleAlreadyParkedException(String message) { super(message); }
}

/** The one type the tests talk to. Your implementation class can be named and structured however you like. */
interface ParkingLotApi {
    Ticket park(Vehicle vehicle);

    /** Frees the slot and returns the fee for the stay. */
    long unpark(String ticketId);

    /** Free slots of one type on one floor. An unknown floor is an IllegalArgumentException. */
    int available(int floor, SlotType type);

    /** Free slots of one type in the whole building. */
    int available(SlotType type);
}

/** A clock that only moves when a test says so. Safe to share between threads. */
final class ManualClock extends Clock {
    private final AtomicLong nanos = new AtomicLong();
    private final Instant start;

    ManualClock() { this(Instant.parse("2026-03-02T10:00:00Z")); }
    ManualClock(Instant start) { this.start = start; }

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
      "note": "Your work starts here: implement the two factories (and any classes you need).",
      "code": `import java.time.Clock;

/**
 * The tests create your parking lot only through these two factories.
 * Put your implementation in this file or in new files next to it; the tests never see your class names.
 */
class Solution {
    /** Default behaviour: nearest slot first, and the hourly pricing rule from the brief. */
    static ParkingLotApi create(Layout layout, Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }

    /** Same lot with your own allocation strategy and pricing rule plugged in. */
    static ParkingLotApi create(Layout layout, AllocationStrategy strategy, PricingRule pricing, Clock clock) {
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
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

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
    static Vehicle car(String plate) { return new Vehicle(plate, VehicleType.CAR); }
    static Vehicle bike(String plate) { return new Vehicle(plate, VehicleType.MOTORCYCLE); }
    static Vehicle truck(String plate) { return new Vehicle(plate, VehicleType.TRUCK); }

    static void at(Ticket t, int floor, int slot) {
        check(t.floor() == floor && t.slot() == slot,
                "expected floor " + floor + " slot " + slot + " but got floor " + t.floor() + " slot " + t.slot());
    }

    /** Parks, lets the given time pass, leaves, and returns the fee. */
    static long stay(VehicleType type, Duration d) {
        ManualClock clock = new ManualClock();
        ParkingLotApi lot = Solution.create(Layout.of("SML"), clock);
        Ticket t = lot.park(new Vehicle("P-1", type));
        clock.advance(d);
        return lot.unpark(t.id());
    }

    static void fee(VehicleType type, Duration d, long expected) {
        long got = stay(type, d);
        check(got == expected, type + " parked " + d + ": expected fee " + expected + " but got " + got);
    }

    static <T> T get(Future<T> f) {
        try { return f.get(10, TimeUnit.SECONDS); }
        catch (TimeoutException e) { throw new AssertionError("a worker did not finish within 10 s (deadlock?)"); }
        catch (Exception e) { throw new AssertionError("worker failed: " + e); }
    }

    static void await(CountDownLatch latch, String what) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) throw new AssertionError("timed out waiting for: " + what);
        } catch (InterruptedException e) { throw new AssertionError("interrupted"); }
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

        // ----- value types (shipped in Api.java) -----
        test("Vehicle rejects a blank plate or a null type", () -> {
            expectThrows(IllegalArgumentException.class, () -> new Vehicle("  ", VehicleType.CAR));
            expectThrows(IllegalArgumentException.class, () -> new Vehicle(null, VehicleType.CAR));
            expectThrows(IllegalArgumentException.class, () -> new Vehicle("KA-1", null));
        });

        test("Layout.of numbers slots from 1 and rejects unknown letters", () -> {
            Layout l = Layout.of("SM", "L");
            check(l.floors().size() == 2 && l.floors().get(0).get(1) == SlotType.MEDIUM && l.floors().get(1).get(0) == SlotType.LARGE, "parsed layout");
            expectThrows(IllegalArgumentException.class, () -> Layout.of("SX"));
        });

        // ----- parking -----
        test("each vehicle type is sent to its own slot type", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("LMS"), new ManualClock());
            at(lot.park(bike("B-1")), 0, 3);
            at(lot.park(car("C-1")), 0, 2);
            at(lot.park(truck("T-1")), 0, 1);
        });

        test("a vehicle never uses a slot of another type, even a bigger free one", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("LLM"), new ManualClock());
            expectThrows(LotFullException.class, () -> lot.park(bike("B-1")));
            at(lot.park(car("C-1")), 0, 3);
            expectThrows(LotFullException.class, () -> lot.park(car("C-2")));
            check(lot.available(SlotType.LARGE) == 2, "large slots untouched");
        });

        test("default strategy: lowest floor first, then lowest slot number", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("SMM", "MM"), new ManualClock());
            at(lot.park(car("C-1")), 0, 2);
            at(lot.park(car("C-2")), 0, 3);
            at(lot.park(car("C-3")), 1, 1);
            at(lot.park(car("C-4")), 1, 2);
            expectThrows(LotFullException.class, () -> lot.park(car("C-5")));
        });

        test("a slot that is freed becomes the nearest again", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("MM", "MM"), new ManualClock());
            Ticket a = lot.park(car("C-1")), b = lot.park(car("C-2"));
            lot.park(car("C-3"));
            lot.unpark(a.id());
            at(lot.park(car("C-4")), 0, 1);
            lot.unpark(b.id());
            at(lot.park(car("C-5")), 0, 2);
        });

        test("ticket carries plate, type and the clock's entry time, and ids are unique", () -> {
            ManualClock clock = new ManualClock();
            ParkingLotApi lot = Solution.create(Layout.of("MM"), clock);
            Ticket a = lot.park(car("KA-01"));
            clock.advance(Duration.ofMinutes(5));
            Ticket b = lot.park(car("KA-02"));
            check("KA-01".equals(a.plate()) && a.vehicleType() == VehicleType.CAR, "plate and type on the ticket");
            check(a.id() != null && !a.id().isBlank() && !a.id().equals(b.id()), "ticket ids must be non-blank and unique");
            check(a.entryTime().equals(new ManualClock().instant()), "first entry time is the clock's time");
            check(b.entryTime().equals(a.entryTime().plus(Duration.ofMinutes(5))), "second entry time is 5 minutes later");
        });

        test("lot full: LotFullException for that type, other types still park", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("SM"), new ManualClock());
            lot.park(car("C-1"));
            LotFullException e = expectThrows(LotFullException.class, () -> lot.park(car("C-2")));
            check(lot.available(SlotType.MEDIUM) == 0, "no state corrupted by the failed park");
            at(lot.park(bike("B-1")), 0, 1);
        });

        test("a failed park does not leave the plate marked as parked", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("M"), new ManualClock());
            Ticket a = lot.park(car("C-1"));
            expectThrows(LotFullException.class, () -> lot.park(car("C-2")));
            lot.unpark(a.id());
            at(lot.park(car("C-2")), 0, 1);
        });

        test("the same plate cannot be parked twice, but can park again after leaving", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("MMM"), new ManualClock());
            Ticket a = lot.park(car("KA-01"));
            expectThrows(VehicleAlreadyParkedException.class, () -> lot.park(car("KA-01")));
            check(lot.available(SlotType.MEDIUM) == 2, "the rejected park must not take a slot");
            lot.unpark(a.id());
            lot.park(car("KA-01"));
        });

        test("availability per floor and type follows park and unpark", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("SMM", "SML"), new ManualClock());
            check(lot.available(0, SlotType.MEDIUM) == 2 && lot.available(1, SlotType.MEDIUM) == 1, "initial MEDIUM");
            check(lot.available(SlotType.SMALL) == 2 && lot.available(SlotType.LARGE) == 1 && lot.available(SlotType.MEDIUM) == 3, "initial totals");
            check(lot.available(0, SlotType.LARGE) == 0 && lot.available(1, SlotType.LARGE) == 1, "LARGE per floor");
            Ticket a = lot.park(car("C-1"));
            lot.park(car("C-2"));
            Ticket c = lot.park(car("C-3"));
            check(lot.available(0, SlotType.MEDIUM) == 0 && lot.available(1, SlotType.MEDIUM) == 0, "both floors full of cars");
            check(lot.available(SlotType.MEDIUM) == 0 && lot.available(SlotType.SMALL) == 2, "totals after parking");
            lot.unpark(c.id());
            check(lot.available(1, SlotType.MEDIUM) == 1 && lot.available(SlotType.MEDIUM) == 1, "slot freed on floor 1");
            lot.unpark(a.id());
            check(lot.available(0, SlotType.MEDIUM) == 1 && lot.available(SlotType.MEDIUM) == 2, "slot freed on floor 0");
        });

        test("available(floor, type) rejects a floor that does not exist", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("M", "M"), new ManualClock());
            expectThrows(IllegalArgumentException.class, () -> lot.available(2, SlotType.MEDIUM));
            expectThrows(IllegalArgumentException.class, () -> lot.available(-1, SlotType.MEDIUM));
        });

        // ----- unpark and errors -----
        test("unpark frees the slot so a full lot accepts a vehicle again", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("M"), new ManualClock());
            Ticket a = lot.park(car("C-1"));
            expectThrows(LotFullException.class, () -> lot.park(car("C-2")));
            lot.unpark(a.id());
            check(lot.available(SlotType.MEDIUM) == 1, "slot free again");
            at(lot.park(car("C-2")), 0, 1);
        });

        test("unknown, null and blank ticket ids are InvalidTicketException", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("M"), new ManualClock());
            lot.park(car("C-1"));
            expectThrows(InvalidTicketException.class, () -> lot.unpark("no-such-ticket"));
            expectThrows(InvalidTicketException.class, () -> lot.unpark(null));
            expectThrows(InvalidTicketException.class, () -> lot.unpark(""));
            check(lot.available(SlotType.MEDIUM) == 0, "a bad ticket frees nothing");
        });

        test("using a ticket a second time is TicketAlreadyUsedException and frees nothing", () -> {
            ParkingLotApi lot = Solution.create(Layout.of("M"), new ManualClock());
            Ticket a = lot.park(car("C-1"));
            lot.unpark(a.id());
            Ticket b = lot.park(car("C-2"));                       // takes the slot a just left
            expectThrows(TicketAlreadyUsedException.class, () -> lot.unpark(a.id()));
            check(lot.available(SlotType.MEDIUM) == 0, "the second car is still parked, its slot must stay taken");
            lot.unpark(b.id());
            check(lot.available(SlotType.MEDIUM) == 1, "b leaves normally");
        });

        // ----- pricing -----
        test("fee: the first 15 minutes are free, including exactly 15:00 and zero", () -> {
            fee(VehicleType.CAR, Duration.ZERO, 0);
            fee(VehicleType.CAR, Duration.ofMinutes(14), 0);
            fee(VehicleType.TRUCK, Duration.ofMinutes(15), 0);
            fee(VehicleType.MOTORCYCLE, Duration.ofMinutes(15), 0);
        });

        test("fee: one started hour after the grace period (15:01 to 60:00 is 1 hour)", () -> {
            fee(VehicleType.CAR, Duration.ofMinutes(15).plusSeconds(1), 20);
            fee(VehicleType.CAR, Duration.ofMinutes(16), 20);
            fee(VehicleType.CAR, Duration.ofMinutes(60), 20);
        });

        test("fee: every started hour is billed (60:01 is 2 hours, 120:00 is 2, 120:01 is 3)", () -> {
            fee(VehicleType.CAR, Duration.ofMinutes(60).plusSeconds(1), 40);
            fee(VehicleType.CAR, Duration.ofMinutes(60).plusMillis(1), 40);
            fee(VehicleType.CAR, Duration.ofMinutes(120), 40);
            fee(VehicleType.CAR, Duration.ofMinutes(120).plusSeconds(1), 60);
        });

        test("fee: hourly rates are 10 motorcycle, 20 car, 50 truck", () -> {
            fee(VehicleType.MOTORCYCLE, Duration.ofHours(1), 10);
            fee(VehicleType.CAR, Duration.ofHours(1), 20);
            fee(VehicleType.TRUCK, Duration.ofHours(1), 50);
            fee(VehicleType.TRUCK, Duration.ofHours(3).plusMinutes(1), 200);
            fee(VehicleType.MOTORCYCLE, Duration.ofMinutes(130), 30);
        });

        test("fee: no daily cap, a 25 hour stay is 25 hours", () -> {
            fee(VehicleType.CAR, Duration.ofHours(25), 500);
            fee(VehicleType.TRUCK, Duration.ofHours(48).plusMinutes(1), 2450);
        });

        // ----- pluggability -----
        test("a custom allocation strategy decides the slot and sees only free compatible slots in nearest-first order", () -> {
            List<List<Slot>> seen = new ArrayList<>();
            AllocationStrategy farthest = (v, free) -> {
                if (free.isEmpty()) throw new AssertionError("the strategy must not be called with an empty list");
                seen.add(new ArrayList<>(free));
                return Optional.of(free.get(free.size() - 1));
            };
            PricingRule zero = (t, d) -> 0;
            ParkingLotApi lot = Solution.create(Layout.of("SMM", "MS"), farthest, zero, new ManualClock());
            at(lot.park(car("C-1")), 1, 1);
            check(!seen.isEmpty(), "strategy was never asked");
            List<Slot> first = seen.get(seen.size() - 1);
            check(first.equals(List.of(new Slot(0, 2, SlotType.MEDIUM), new Slot(0, 3, SlotType.MEDIUM), new Slot(1, 1, SlotType.MEDIUM))),
                    "first list passed to the strategy: " + first);
            at(lot.park(car("C-2")), 0, 3);
            List<Slot> second = seen.get(seen.size() - 1);
            check(second.equals(List.of(new Slot(0, 2, SlotType.MEDIUM), new Slot(0, 3, SlotType.MEDIUM))),
                    "the slot already taken must be gone from the second list: " + second);
            at(lot.park(bike("B-1")), 1, 2);
            expectThrows(LotFullException.class, () -> lot.park(truck("T-1")));
        });

        test("a custom pricing rule is used with the vehicle type and the exact stay", () -> {
            List<String> calls = new ArrayList<>();
            PricingRule flat = (type, d) -> { calls.add(type + ":" + d.toMinutes()); return 7; };
            ManualClock clock = new ManualClock();
            ParkingLotApi lot = Solution.create(Layout.of("L"), (v, free) -> Optional.of(free.get(0)), flat, clock);
            Ticket t = lot.park(truck("T-1"));
            clock.advance(Duration.ofMinutes(95));
            check(lot.unpark(t.id()) == 7, "fee comes from the plugged-in rule");
            check(calls.equals(List.of("TRUCK:95")), "rule called once with type and exact duration: " + calls);
        });

        // ----- concurrency -----
        test("CONCURRENT: 100 gates racing for 20 slots park exactly 20 vehicles, no slot twice", () -> {
            for (int rep = 0; rep < 5; rep++) {
                ParkingLotApi lot = Solution.create(Layout.of("MMMMMMMMMM", "MMMMMMMMMM"), new ManualClock());
                int n = 100;
                ExecutorService ex = pool(n);
                try {
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
                    List<Future<Ticket>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) {
                        String plate = "KA-" + i;
                        fs.add(ex.submit(() -> {
                            ready.countDown();
                            go.await();
                            try { return lot.park(car(plate)); } catch (LotFullException e) { return null; }
                        }));
                    }
                    await(ready, "workers ready");
                    go.countDown();
                    Set<String> slots = new HashSet<>(), ids = new HashSet<>();
                    int parked = 0;
                    for (Future<Ticket> f : fs) {
                        Ticket t = get(f);
                        if (t == null) continue;
                        parked++;
                        check(slots.add(t.floor() + "/" + t.slot()), "round " + rep + ": slot " + t.floor() + "/" + t.slot() + " was given to two vehicles");
                        check(ids.add(t.id()), "ticket id " + t.id() + " issued twice");
                    }
                    check(parked == 20, "round " + rep + ": expected 20 parked, got " + parked);
                    check(lot.available(SlotType.MEDIUM) == 0, "no free slot may remain");
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: park and unpark churn never double-books a slot and leaks none", () -> {
            for (int rep = 0; rep < 3; rep++) {
                ParkingLotApi lot = Solution.create(Layout.of("MM", "MM"), new ManualClock());
                int threads = 8, loops = 300;
                ConcurrentHashMap<String, String> owner = new ConcurrentHashMap<>();
                ExecutorService ex = pool(threads);
                try {
                    CountDownLatch ready = new CountDownLatch(threads), go = new CountDownLatch(1);
                    List<Future<Integer>> fs = new ArrayList<>();
                    for (int w = 0; w < threads; w++) {
                        int id = w;
                        fs.add(ex.submit(() -> {
                            ready.countDown();
                            go.await();
                            int conflicts = 0;
                            for (int i = 0; i < loops; i++) {
                                Ticket t;
                                try { t = lot.park(car("W" + id)); } catch (LotFullException e) { continue; }
                                String key = t.floor() + "/" + t.slot();
                                if (owner.putIfAbsent(key, "W" + id) != null) conflicts++;
                                owner.remove(key, "W" + id);
                                lot.unpark(t.id());
                            }
                            return conflicts;
                        }));
                    }
                    await(ready, "workers ready");
                    go.countDown();
                    int conflicts = 0;
                    for (Future<Integer> f : fs) conflicts += get(f);
                    check(conflicts == 0, "round " + rep + ": " + conflicts + " times a slot was handed out while still occupied");
                    check(lot.available(SlotType.MEDIUM) == 4, "all 4 slots must be free again, got " + lot.available(SlotType.MEDIUM));
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: one ticket used by 16 exit gates succeeds once and frees the slot once", () -> {
            for (int rep = 0; rep < 10; rep++) {
                ParkingLotApi lot = Solution.create(Layout.of("MM"), new ManualClock());
                Ticket a = lot.park(car("C-1"));
                lot.park(car("C-2"));
                int n = 16;
                ExecutorService ex = pool(n);
                try {
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
                    List<Future<Boolean>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) fs.add(ex.submit(() -> {
                        ready.countDown();
                        go.await();
                        try { lot.unpark(a.id()); return true; } catch (InvalidTicketException e) { return false; }
                    }));
                    await(ready, "workers ready");
                    go.countDown();
                    int ok = 0;
                    for (Future<Boolean> f : fs) if (get(f)) ok++;
                    check(ok == 1, "round " + rep + ": exactly one exit may succeed, got " + ok);
                    check(lot.available(SlotType.MEDIUM) == 1, "round " + rep + ": exactly one slot freed, available=" + lot.available(SlotType.MEDIUM));
                    lot.park(car("C-3"));
                    expectThrows(LotFullException.class, () -> lot.park(car("C-4")));
                } finally { ex.shutdownNow(); }
            }
        });

        test("CONCURRENT: the same plate entering at 16 gates gets one ticket", () -> {
            for (int rep = 0; rep < 10; rep++) {
                ParkingLotApi lot = Solution.create(Layout.of("MMMMMMMMMMMMMMMMMM"), new ManualClock());
                int n = 16;
                ExecutorService ex = pool(n);
                try {
                    CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
                    List<Future<Boolean>> fs = new ArrayList<>();
                    for (int i = 0; i < n; i++) fs.add(ex.submit(() -> {
                        ready.countDown();
                        go.await();
                        try { lot.park(car("KA-SAME")); return true; } catch (VehicleAlreadyParkedException e) { return false; }
                    }));
                    await(ready, "workers ready");
                    go.countDown();
                    int ok = 0;
                    for (Future<Boolean> f : fs) if (get(f)) ok++;
                    check(ok == 1, "round " + rep + ": exactly one park may succeed, got " + ok);
                    check(lot.available(SlotType.MEDIUM) == 17, "round " + rep + ": only one slot may be used, available=" + lot.available(SlotType.MEDIUM));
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
      "label": "Core flows work",
      "points": 25,
      "full": "Park, unpark, availability and the nearest-first allocation all behave as in the worked sample: correct floor and slot numbers, own slot type only, freed slots reused, lot full handled."
    },
    {
      "id": "pricing",
      "label": "Exact fee rule",
      "points": 10,
      "full": "The 15-minute grace, started-hour rounding with exact boundaries, per-type rates and no cap are right, computed from the full-precision duration on the injected clock."
    },
    {
      "id": "invariants",
      "label": "Invariants and error cases",
      "points": 15,
      "full": "Unknown, null and used tickets, duplicate plates and bad floors are rejected with the stated exceptions, and every rejection leaves slots, counts and plate registry unchanged."
    },
    {
      "id": "concurrency",
      "label": "Concurrency safety",
      "points": 20,
      "full": "All four concurrency tests pass on repeated runs. You can explain the atomic claim of a slot, the single use of a ticket, the plate guard, and why the advisory free list may be stale while the claim is authoritative."
    },
    {
      "id": "extensibility",
      "label": "Extensibility",
      "points": 12,
      "full": "A new allocation strategy or a new pricing rule is one new class plus wiring, with no edit to the lot or the existing rules; the lot depends on the interfaces only."
    },
    {
      "id": "quality",
      "label": "Code quality and naming",
      "points": 10,
      "full": "Small cohesive classes, no god class, immutable value types, no singleton or static mutable state, names from the domain, no dead code."
    },
    {
      "id": "tests",
      "label": "Own tests or demo",
      "points": 5,
      "full": "You wrote extra tests or a demo for something the shipped tests do not cover, using the injected clock rather than sleeps."
    },
    {
      "id": "bonus",
      "label": "Bonus work",
      "points": 3,
      "full": "At least one bonus item (extra strategy or rule, larger-slot fallback, EV or reserved slots, display board) is implemented cleanly and tested without editing existing classes beyond wiring."
    }
  ],
  "checked": "2026-12-15"
});
