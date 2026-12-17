import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reference solution. One lock guards all state: simple, obviously correct, fast enough for in-memory work. */
class Solution {
    static OrderingApi create(Clock clock) { return new OrderingService(clock); }
}

/** A restaurant that can serve an order, with the price it would charge. */
record Candidate(RestaurantState restaurant, long totalMinor) { }

/** Strategy: ranks candidates, best first. The service appends the restaurant id as the final tie-break. */
interface SelectionStrategy {
    Comparator<Candidate> ranking();
}

class LowestPrice implements SelectionStrategy {
    public Comparator<Candidate> ranking() { return Comparator.comparingLong(Candidate::totalMinor); }
}

class HighestRating implements SelectionStrategy {
    public Comparator<Candidate> ranking() {
        return Comparator.comparingDouble((Candidate c) -> c.restaurant().rating).reversed();
    }
}

class RestaurantState {
    final String id;
    final String name;
    final int capacity;
    double rating;
    int active;
    final Map<String, Long> menu = new HashMap<>();

    RestaurantState(String id, String name, int capacity, double rating) {
        this.id = id; this.name = name; this.capacity = capacity; this.rating = rating;
    }
}

class OrderRecord {
    final String id, customerId;
    final RestaurantState restaurant;
    final List<OrderLine> lines;
    final long totalMinor;
    final Instant placedAt;
    OrderStatus status = OrderStatus.ACCEPTED;

    OrderRecord(String id, String customerId, RestaurantState restaurant, List<OrderLine> lines, long totalMinor, Instant placedAt) {
        this.id = id; this.customerId = customerId; this.restaurant = restaurant;
        this.lines = lines; this.totalMinor = totalMinor; this.placedAt = placedAt;
    }

    Order snapshot() {
        return new Order(id, customerId, restaurant.id, lines, totalMinor, status, placedAt);
    }
}

class OrderingService implements OrderingApi {
    private final Clock clock;
    private final Map<String, RestaurantState> restaurants = new HashMap<>();
    private final Map<String, OrderRecord> orders = new HashMap<>();
    private final Map<SelectionPolicy, SelectionStrategy> strategies = new EnumMap<>(SelectionPolicy.class);
    private long sequence;

    OrderingService(Clock clock) {
        this.clock = clock;
        strategies.put(SelectionPolicy.LOWEST_PRICE, new LowestPrice());
        strategies.put(SelectionPolicy.HIGHEST_RATING, new HighestRating());
    }

    private static void requireText(String s, String what) {
        if (s == null || s.isBlank()) throw new InvalidRequestException(what + " must not be blank");
    }

    private static void requireRating(double r) {
        if (Double.isNaN(r) || r < 0.0 || r > 5.0) throw new InvalidRequestException("rating must be in [0, 5]");
    }

    private RestaurantState restaurant(String id) {
        RestaurantState r = id == null ? null : restaurants.get(id);
        if (r == null) throw new UnknownRestaurantException("unknown restaurant: " + id);
        return r;
    }

    @Override public synchronized void addRestaurant(String restaurantId, String name, int capacity, double rating) {
        requireText(restaurantId, "restaurantId");
        requireText(name, "name");
        if (capacity < 1) throw new InvalidRequestException("capacity must be >= 1");
        requireRating(rating);
        if (restaurants.containsKey(restaurantId)) throw new InvalidRequestException("duplicate restaurant: " + restaurantId);
        restaurants.put(restaurantId, new RestaurantState(restaurantId, name, capacity, rating));
    }

    @Override public synchronized void setMenuItem(String restaurantId, String itemId, long priceMinor) {
        RestaurantState r = restaurant(restaurantId);
        requireText(itemId, "itemId");
        if (priceMinor < 1) throw new InvalidRequestException("price must be >= 1");
        r.menu.put(itemId, priceMinor);
    }

    @Override public synchronized void removeMenuItem(String restaurantId, String itemId) {
        restaurant(restaurantId).menu.remove(itemId);
    }

    @Override public synchronized void updateRating(String restaurantId, double rating) {
        RestaurantState r = restaurant(restaurantId);
        requireRating(rating);
        r.rating = rating;
    }

    @Override public synchronized Order placeOrder(String customerId, List<OrderLine> lines, SelectionPolicy policy) {
        requireText(customerId, "customerId");
        if (policy == null) throw new InvalidRequestException("policy is required");
        if (lines == null || lines.isEmpty()) throw new InvalidRequestException("order has no lines");
        Set<String> seen = new HashSet<>();
        for (OrderLine l : lines) {
            if (l == null || l.itemId() == null || l.itemId().isBlank()) throw new InvalidRequestException("bad line");
            if (l.quantity() < 1) throw new InvalidRequestException("quantity must be >= 1");
            if (!seen.add(l.itemId())) throw new InvalidRequestException("duplicate item: " + l.itemId());
        }
        List<Candidate> candidates = new ArrayList<>();
        for (RestaurantState r : restaurants.values()) {
            if (r.active >= r.capacity) continue;
            long total = 0;
            boolean servesAll = true;
            for (OrderLine l : lines) {
                Long price = r.menu.get(l.itemId());
                if (price == null) { servesAll = false; break; }
                total += price * l.quantity();
            }
            if (servesAll) candidates.add(new Candidate(r, total));
        }
        Comparator<Candidate> order = strategies.get(policy).ranking()
                .thenComparing(c -> c.restaurant().id);
        Candidate best = candidates.stream().min(order)
                .orElseThrow(() -> new NoRestaurantAvailableException("no restaurant can fulfil this order"));
        best.restaurant().active++;
        OrderRecord rec = new OrderRecord("ORD-" + (++sequence), customerId, best.restaurant(),
                List.copyOf(lines), best.totalMinor(), clock.instant());
        orders.put(rec.id, rec);
        return rec.snapshot();
    }

    private OrderRecord record(String orderId) {
        OrderRecord o = orderId == null ? null : orders.get(orderId);
        if (o == null) throw new UnknownOrderException("unknown order: " + orderId);
        return o;
    }

    @Override public synchronized Order getOrder(String orderId) { return record(orderId).snapshot(); }

    @Override public synchronized void markDispatched(String orderId) {
        OrderRecord o = record(orderId);
        if (o.status != OrderStatus.ACCEPTED) throw new InvalidStateException(o.status + " -> DISPATCHED is not allowed");
        o.status = OrderStatus.DISPATCHED;
    }

    @Override public synchronized void markDelivered(String orderId) {
        OrderRecord o = record(orderId);
        if (o.status != OrderStatus.DISPATCHED) throw new InvalidStateException(o.status + " -> DELIVERED is not allowed");
        o.status = OrderStatus.DELIVERED;
        o.restaurant.active--;
    }

    @Override public synchronized int activeOrders(String restaurantId) { return restaurant(restaurantId).active; }
}
