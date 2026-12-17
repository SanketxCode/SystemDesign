import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentSkipListSet;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

final class Solution {
    static ParkingLotApi create(Layout layout, Clock clock) {
        return new Lot(layout, new NearestStrategy(), new HourlyPricing(), clock);
    }
    static ParkingLotApi create(Layout layout, AllocationStrategy strategy, PricingRule pricing, Clock clock) {
        return new Lot(layout, strategy, pricing, clock);
    }
}

final class NearestStrategy implements AllocationStrategy {
    public Optional<Slot> choose(Vehicle v, List<Slot> free) { return free.isEmpty() ? Optional.empty() : Optional.of(free.get(0)); }
}

/** First 15 minutes free; then every started hour is billed at the vehicle's rate. */
final class HourlyPricing implements PricingRule {
    private static final Duration GRACE = Duration.ofMinutes(15);
    public long fee(VehicleType type, Duration parked) {
        if (parked.compareTo(GRACE) <= 0) return 0;
        long hourNanos = Duration.ofHours(1).toNanos();
        long hours = (parked.toNanos() + hourNanos - 1) / hourNanos;
        return hours * rate(type);
    }
    private static long rate(VehicleType t) {
        return switch (t) { case MOTORCYCLE -> 10; case CAR -> 20; case TRUCK -> 50; };
    }
}

/** Free slots live in one sorted concurrent set per slot type; claiming a slot is a single remove() that only one thread can win. */
final class Lot implements ParkingLotApi {
    private static final Comparator<Slot> NEAREST = Comparator.comparingInt(Slot::floor).thenComparingInt(Slot::number);

    private final Map<SlotType, ConcurrentSkipListSet<Slot>> free = new EnumMap<>(SlotType.class);
    private final int floors;
    private final AllocationStrategy strategy;
    private final PricingRule pricing;
    private final Clock clock;
    private final Map<String, Entry> tickets = new ConcurrentHashMap<>();   // kept after exit so a double exit is told apart from an unknown id
    private final Set<String> parkedPlates = ConcurrentHashMap.newKeySet();
    private final AtomicLong seq = new AtomicLong();

    private record Entry(Ticket ticket, Slot slot, AtomicBoolean used) { }

    Lot(Layout layout, AllocationStrategy strategy, PricingRule pricing, Clock clock) {
        this.strategy = strategy; this.pricing = pricing; this.clock = clock;
        for (SlotType t : SlotType.values()) free.put(t, new ConcurrentSkipListSet<>(NEAREST));
        floors = layout.floors().size();
        for (int f = 0; f < floors; f++) {
            List<SlotType> row = layout.floors().get(f);
            for (int i = 0; i < row.size(); i++) free.get(row.get(i)).add(new Slot(f, i + 1, row.get(i)));
        }
    }

    public Ticket park(Vehicle v) {
        if (!parkedPlates.add(v.plate())) throw new VehicleAlreadyParkedException(v.plate() + " is already parked");
        try {
            ConcurrentSkipListSet<Slot> pool = free.get(v.type().slotType());
            for (;;) {
                List<Slot> snapshot = new ArrayList<>(pool);              // advisory: only remove() below is authoritative
                if (snapshot.isEmpty()) throw new LotFullException("no free " + v.type().slotType() + " slot");
                Slot pick = strategy.choose(v, snapshot).orElseThrow(() -> new LotFullException("strategy found no slot"));
                if (!pool.remove(pick)) continue;                         // another gate took it first: choose again
                Ticket t = new Ticket("T-" + seq.incrementAndGet(), v.plate(), v.type(), pick.floor(), pick.number(), clock.instant());
                tickets.put(t.id(), new Entry(t, pick, new AtomicBoolean()));
                return t;
            }
        } catch (RuntimeException e) {
            parkedPlates.remove(v.plate());
            throw e;
        }
    }

    public long unpark(String id) {
        Entry e = id == null ? null : tickets.get(id);
        if (e == null) throw new InvalidTicketException("unknown ticket " + id);
        if (!e.used().compareAndSet(false, true)) throw new TicketAlreadyUsedException("ticket " + id + " was already used");
        long fee = pricing.fee(e.ticket().vehicleType(), Duration.between(e.ticket().entryTime(), clock.instant()));
        free.get(e.slot().type()).add(e.slot());
        parkedPlates.remove(e.ticket().plate());
        return fee;
    }

    public int available(int floor, SlotType type) {
        if (floor < 0 || floor >= floors) throw new IllegalArgumentException("no floor " + floor);
        int n = 0;
        for (Slot s : free.get(type)) if (s.floor() == floor) n++;
        return n;
    }

    public int available(SlotType type) { return free.get(type).size(); }
}
