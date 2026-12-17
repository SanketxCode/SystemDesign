import java.time.Clock;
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
