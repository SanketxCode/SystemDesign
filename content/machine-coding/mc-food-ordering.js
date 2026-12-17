SDH.addMachine({
  id: "mc-food-ordering",
  title: "Food Ordering: restaurant selection with capacity",
  subtitle: "Menus, a pluggable restaurant-selection strategy, an order lifecycle that frees capacity, and a hard capacity limit under concurrent orders.",
  level: 2,
  minutes: 90,
  topic: "lld-food-ordering",
  language: "java",
  brief: [
    {
      t: "p",
      text: "Build the ordering core of a food delivery service, in memory. Restaurants publish a menu and accept only a limited number of orders at the same time (their **capacity**). A customer sends the items they want and the service picks one restaurant for the whole order using a **selection policy**, accepts it, and tracks it until it is delivered. Delivering an order frees one unit of that restaurant's capacity."
    },
    {
      t: "p",
      text: "There is no cart, payment, delivery partner or user interface. The interesting parts are choosing the restaurant with exact, testable rules, keeping the order lifecycle legal, and never accepting more orders than a restaurant's capacity even when many customers order at once. The same domain is explored at product level in the reference design for this topic, which you can read after you finish."
    },
    {
      t: "h",
      text: "Entities"
    },
    {
      t: "table",
      head: [
        "Entity",
        "Meaning"
      ],
      rows: [
        [
          "Restaurant",
          "Id, name, `capacity` (maximum orders that are ACCEPTED or DISPATCHED at once), `rating` (0.0 to 5.0) and a menu."
        ],
        [
          "Menu item",
          "An `itemId` with a price. Prices are `long` **minor units** (for example paise or cents). Never use floating point for money."
        ],
        [
          "Order",
          "Id, customer, the chosen restaurant, the requested lines, the total price fixed at placement, a status and the time it was placed."
        ],
        [
          "SelectionPolicy",
          "`LOWEST_PRICE` or `HIGHEST_RATING`. Decides which eligible restaurant gets the order."
        ],
        [
          "OrderStatus",
          "`ACCEPTED`, then `DISPATCHED`, then `DELIVERED`. Nothing else is allowed."
        ]
      ]
    },
    {
      t: "h",
      text: "Operations (match Api.java exactly)"
    },
    {
      t: "code",
      lang: "java",
      code: `void addRestaurant(String restaurantId, String name, int capacity, double rating);
void setMenuItem(String restaurantId, String itemId, long priceMinor);   // add or replace a price
void removeMenuItem(String restaurantId, String itemId);
void updateRating(String restaurantId, double rating);                     // replaces the rating

Order placeOrder(String customerId, List<OrderLine> lines, SelectionPolicy policy);
Order getOrder(String orderId);                                            // snapshot, current status
void markDispatched(String orderId);                                       // ACCEPTED -> DISPATCHED
void markDelivered(String orderId);                                        // DISPATCHED -> DELIVERED, frees capacity
int activeOrders(String restaurantId);                                     // ACCEPTED + DISPATCHED`
    },
    {
      t: "p",
      text: "Your entry point is `Solution.create(Clock clock)`, which must return your `OrderingApi`. The tests call only that factory and the interface, so you are free to design the classes behind it any way you like."
    },
    {
      t: "h",
      text: "Exact rules"
    },
    {
      t: "list",
      ordered: false,
      items: [
        "**Eligible restaurant.** A restaurant is eligible for an order when every requested `itemId` is on its menu at that moment **and** its `activeOrders` is below its `capacity`.",
        "**Order total.** The sum of `price * quantity` over the lines, using the prices at the moment of placement. The total is stored on the order and never changes afterwards, even if the menu changes later.",
        "**LOWEST_PRICE.** Choose the eligible restaurant with the smallest total. Ties go to the restaurant whose id is smaller by `String.compareTo`. Ratings are ignored.",
        "**HIGHEST_RATING.** Choose the eligible restaurant with the highest rating. Ties go to the smaller id by `String.compareTo`. Prices are ignored (the order is still charged that restaurant's prices).",
        "**Nothing eligible.** Throw `NoRestaurantAvailableException` and change nothing. This also applies when an item is on no menu at all, or when no restaurants exist.",
        "**Placement.** A new order has status `ACCEPTED` and occupies one unit of capacity immediately. `placedAt` is `clock.instant()` of the injected clock. `id` is a unique non-blank string (its format is yours). `lines` keeps the order the caller gave.",
        "**Lifecycle.** `markDispatched` is legal only from ACCEPTED, `markDelivered` only from DISPATCHED. Any other call throws `InvalidStateException` and changes nothing. A DISPATCHED order still occupies capacity; only `markDelivered` frees it, exactly once.",
        "**Menu and rating changes.** They affect later placements only. Orders already placed keep their restaurant, lines and total. `removeMenuItem` for an item that is not on the menu does nothing.",
        "**Validation** (all throw `InvalidRequestException`, checked before any selection, and a failed call changes nothing): blank ids or names, `capacity < 1`, rating outside 0.0 to 5.0, `priceMinor < 1`, an empty line list, `quantity < 1`, the same `itemId` on two lines, a null policy, a duplicate restaurant id.",
        "**Unknown ids.** Any method given a restaurant id that was never added throws `UnknownRestaurantException`; any method given an unknown order id throws `UnknownOrderException`.",
        "**Concurrency.** Any method may be called from many threads at once. The number of ACCEPTED plus DISPATCHED orders of a restaurant must never exceed its capacity, and concurrent calls must never free the same order's capacity twice."
      ]
    },
    {
      t: "h",
      text: "Worked sample"
    },
    {
      t: "code",
      lang: "text",
      caption: "Order ids below (o1, o2, ...) are labels; your service chooses real ids. Totals are minor units.",
      code: `addRestaurant r1 "Spice Hub"   capacity 2, rating 4.2   menu: burger 250, fries 100
addRestaurant r2 "Grill House" capacity 1, rating 4.8   menu: burger 240, fries 120

1. placeOrder(burger x2, fries x1, LOWEST_PRICE)
     r1 = 2*250 + 100 = 600, r2 = 2*240 + 120 = 600   -> tie, smaller id wins
     => o1 at r1, total 600, ACCEPTED                 (active: r1=1, r2=0)
2. placeOrder(burger x1, HIGHEST_RATING)
     r2 has the best rating (4.8)
     => o2 at r2, total 240                           (active: r1=1, r2=1)
3. placeOrder(burger x1, HIGHEST_RATING)
     r2 is at capacity (1 of 1), so only r1 is eligible
     => o3 at r1, total 250                           (active: r1=2, r2=1)
4. placeOrder(burger x1, LOWEST_PRICE)
     r1 and r2 are both full   => NoRestaurantAvailableException
5. markDelivered(o2)           => InvalidStateException (o2 is still ACCEPTED)
6. markDispatched(o2); markDelivered(o2)              (active: r1=2, r2=0)
7. placeOrder(burger x1, HIGHEST_RATING)
     => o4 at r2, total 240                           (active: r1=2, r2=1)`
    },
    {
      t: "callout",
      kind: "tip",
      title: "Where the variation point is",
      text: "The restaurant-selection rule is the part that will change next (distance, preparation time, a weighted score). Keep `placeOrder` independent of how restaurants are ranked, so a new rule is a new class and not another `if` in the ordering flow."
    }
  ],
  requirements: [
    "Implement every `OrderingApi` method with the exact rules in the brief, including the tie-breaks by restaurant id.",
    "Select the restaurant through a replaceable strategy abstraction instead of a `switch` inside the ordering flow.",
    "Fix the order total at placement time in long minor units and keep it unchanged when the menu changes.",
    "Make the order lifecycle a single guarded place: only ACCEPTED -> DISPATCHED -> DELIVERED, anything else throws `InvalidStateException`.",
    "Track each restaurant's active orders so capacity is occupied on placement and freed exactly once on delivery.",
    "Never exceed a restaurant's capacity when many threads place orders at the same time, and make the check-and-reserve step atomic.",
    "Throw the specified exception types for validation failures, unknown ids, no eligible restaurant and illegal status changes, leaving state untouched on every failure.",
    "Take the order timestamp from the injected `Clock`, never from wall time."
  ],
  bonus: [
    "Add a third selection rule (for example the best rating among restaurants within 10 percent of the lowest price) without editing any existing strategy or the ordering flow.",
    "Put coupons and a surge multiplier in a separate pricing layer that runs after selection, and decide in your notes whether selection should rank by the discounted or the list price.",
    "Add order cancellation (ACCEPTED or DISPATCHED to CANCELLED) that frees capacity exactly once and is safe against a concurrent delivery.",
    "Add a per-customer idempotency key so a retried `placeOrder` returns the first order instead of creating a second one.",
    "Replace one global lock with a finer scheme (per restaurant) and explain how you keep selection plus reservation atomic."
  ],
  rules: [
    "Everything in memory. No frameworks, no database, no network, no build tool: Java 17 and the standard library only.",
    "Run with the command below. `Tests.java` and the types in `Api.java` are fixed; do not edit them. Put your classes in `Solution.java` or new `.java` files in the same folder.",
    "Time box: about 90 minutes. Get all tests green first, then refactor and add your own tests or a small `main` demo.",
    "Use the injected `Clock` for time and `long` minor units for money.",
    "Keep the code readable the way you would for a review: small classes, clear names, no unexplained magic numbers.",
    "Write your own tests or a demo `main` for the cases the provided tests do not cover (your strategy, bonus features)."
  ],
  pitfalls: [
    "Checking capacity and then incrementing the counter as two separate steps. Two threads both pass the check and the restaurant ends up over capacity.",
    "Locking only the counter but not the selection: a restaurant picked as best can become full before the reservation happens, and the order lands on the wrong restaurant or exceeds capacity.",
    "A `switch` or `if` chain on `SelectionPolicy` inside `placeOrder`. Adding a strategy then edits the core flow, which is exactly what the variation point should avoid.",
    "Computing the total from the live menu each time `getOrder` is called, so a later price change rewrites old orders.",
    "Ignoring the tie-break rules, or implementing them with an unstable comparison so equal-price restaurants are picked at random.",
    "Freeing capacity in `markDispatched`, or freeing it twice when two threads deliver the same order.",
    "Using `double` for prices and totals.",
    "Changing state before validation finishes, so a rejected order still consumes capacity.",
    "Exposing mutable internals (the menu map, the order object) so callers can change the status without going through the guarded transition."
  ],
  files: [
    {
      name: "Api.java",
      role: "starter",
      note: "Interfaces, records, enums and exceptions the tests rely on. Compiles as given; do not edit.",
      code: `import java.time.Instant;
import java.util.List;

/** Lifecycle of an order. Allowed moves: ACCEPTED -> DISPATCHED -> DELIVERED. */
enum OrderStatus { ACCEPTED, DISPATCHED, DELIVERED }

/** How the restaurant for an order is chosen. See the brief for the exact rules and tie-breaks. */
enum SelectionPolicy { LOWEST_PRICE, HIGHEST_RATING }

/** One requested item. quantity must be at least 1. */
record OrderLine(String itemId, int quantity) { }

/**
 * An immutable snapshot of an order. totalMinor is fixed when the order is placed
 * and never changes afterwards, even if the menu changes. status is the status at
 * the moment the snapshot was returned.
 */
record Order(String id, String customerId, String restaurantId, List<OrderLine> lines,
             long totalMinor, OrderStatus status, Instant placedAt) { }

class OrderingException extends RuntimeException {
    OrderingException(String message) { super(message); }
}

/** Bad argument: blank id, non-positive quantity or price, empty order, duplicate item, bad rating... */
class InvalidRequestException extends OrderingException {
    InvalidRequestException(String message) { super(message); }
}

class UnknownRestaurantException extends OrderingException {
    UnknownRestaurantException(String message) { super(message); }
}

class UnknownOrderException extends OrderingException {
    UnknownOrderException(String message) { super(message); }
}

/** No restaurant serves every item and has spare capacity. */
class NoRestaurantAvailableException extends OrderingException {
    NoRestaurantAvailableException(String message) { super(message); }
}

/** The requested status change is not allowed from the order's current status. */
class InvalidStateException extends OrderingException {
    InvalidStateException(String message) { super(message); }
}

interface OrderingApi {
    /** Registers a restaurant with an empty menu. capacity >= 1, rating in [0.0, 5.0]. Duplicate id: InvalidRequestException. */
    void addRestaurant(String restaurantId, String name, int capacity, double rating);

    /** Adds the item to the menu or replaces its price. priceMinor >= 1. Unknown restaurant: UnknownRestaurantException. */
    void setMenuItem(String restaurantId, String itemId, long priceMinor);

    /** Removes the item from the menu. Removing an item that is not on the menu does nothing. */
    void removeMenuItem(String restaurantId, String itemId);

    /** Replaces the restaurant's rating. rating in [0.0, 5.0]. */
    void updateRating(String restaurantId, double rating);

    /** Chooses a restaurant with the given policy and creates an ACCEPTED order that occupies one unit of its capacity. */
    Order placeOrder(String customerId, List<OrderLine> lines, SelectionPolicy policy);

    /** Returns a snapshot of the order. Unknown id: UnknownOrderException. */
    Order getOrder(String orderId);

    /** ACCEPTED -> DISPATCHED. Any other current status: InvalidStateException. */
    void markDispatched(String orderId);

    /** DISPATCHED -> DELIVERED and frees one unit of the restaurant's capacity. Any other current status: InvalidStateException. */
    void markDelivered(String orderId);

    /** Number of the restaurant's orders that are ACCEPTED or DISPATCHED. */
    int activeOrders(String restaurantId);
}
`
    },
    {
      name: "Solution.java",
      role: "starter",
      note: "The only file the tests call into. Replace the stub in create() with your implementation; add classes here or in new files.",
      code: `import java.time.Clock;

/** Edit this file (and add your own classes in new files if you like). Tests only call Solution.create. */
class Solution {
    static OrderingApi create(Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
`
    },
    {
      name: "Tests.java",
      role: "tests",
      note: "Self-checking tests with concurrency cases. Prints PASS/FAIL per case and a final RESULT line. Do not edit.",
      code: `import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Self-checking tests. Do not edit. Run: javac -d out *.java && java -cp out Tests */
public class Tests {
    static final AtomicInteger total = new AtomicInteger(), passed = new AtomicInteger();
    static final Instant NOW = Instant.parse("2026-01-10T12:00:00Z");

    interface Body { void run() throws Exception; }

    static void test(String name, Runnable body) {
        total.incrementAndGet();
        try {
            body.run();
            passed.incrementAndGet();
            System.out.println("PASS " + name);
        } catch (Throwable t) {
            String why = t.getMessage() != null ? t.getMessage() : t.toString();
            if (!(t instanceof AssertionError)) why = t.getClass().getSimpleName() + ": " + why;
            System.out.println("FAIL " + name + ": " + why);
        }
    }

    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    static void expectThrows(Class<? extends Throwable> type, Runnable body) {
        try {
            body.run();
        } catch (Throwable t) {
            if (type.isInstance(t)) return;
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t);
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    static OrderingApi svc() { return Solution.create(Clock.fixed(NOW, ZoneOffset.UTC)); }

    static List<OrderLine> lines(Object... pairs) {
        List<OrderLine> out = new ArrayList<>();
        for (int i = 0; i < pairs.length; i += 2) out.add(new OrderLine((String) pairs[i], (Integer) pairs[i + 1]));
        return out;
    }

    static void restaurant(OrderingApi s, String id, int cap, double rating, Object... menu) {
        s.addRestaurant(id, "Name " + id, cap, rating);
        for (int i = 0; i < menu.length; i += 2) s.setMenuItem(id, (String) menu[i], ((Number) menu[i + 1]).longValue());
    }

    static Order place(OrderingApi s, SelectionPolicy p, Object... pairs) { return s.placeOrder("cust", lines(pairs), p); }

    /** The worked sample from the brief. */
    static OrderingApi sample() {
        OrderingApi s = svc();
        restaurant(s, "r1", 2, 4.2, "burger", 250, "fries", 100);
        restaurant(s, "r2", 1, 4.8, "burger", 240, "fries", 120);
        return s;
    }

    /** Runs n tasks that all start at the same moment. Every task result is awaited for at most 10 s. */
    static <T> List<T> parallel(int n, java.util.function.IntFunction<Callable<T>> factory) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                Callable<T> task = factory.apply(i);
                futures.add(pool.submit(() -> { ready.countDown(); go.await(); return task.call(); }));
            }
            check(ready.await(10, TimeUnit.SECONDS), "workers did not start");
            go.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> f : futures) results.add(f.get(10, TimeUnit.SECONDS));
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    static Callable<String> attemptPlace(OrderingApi s, SelectionPolicy p, Object... pairs) {
        return () -> {
            try { return s.placeOrder("c", lines(pairs), p).id(); }
            catch (NoRestaurantAvailableException e) { return null; }
        };
    }

    static long count(List<String> results) { return results.stream().filter(r -> r != null).count(); }

    public static void main(String[] args) {
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: tests still running after 90 s (deadlock or endless loop?)");
            System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
            System.exit(1);
        });
        watchdog.setDaemon(true);
        watchdog.start();

        test("lowest price: cheapest restaurant that serves every item wins", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 3.0, "pizza", 500, "cola", 100);
            restaurant(s, "b", 5, 5.0, "pizza", 450, "cola", 100);
            restaurant(s, "c", 5, 1.0, "pizza", 400);
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "pizza", 2, "cola", 1);
            check(o.restaurantId().equals("b"), "expected b (950), got " + o.restaurantId());
            check(o.totalMinor() == 1000, "total should be 2*450+100=1000, got " + o.totalMinor());
        });

        test("lowest price: quantities are priced, not just unit prices", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 3.0, "x", 100, "y", 10);
            restaurant(s, "b", 5, 3.0, "x", 90, "y", 40);
            Order one = place(s, SelectionPolicy.LOWEST_PRICE, "x", 1, "y", 1);
            check(one.restaurantId().equals("a") && one.totalMinor() == 110, "1x+1y: a=110, b=130, got " + one.restaurantId() + " " + one.totalMinor());
            Order many = place(s, SelectionPolicy.LOWEST_PRICE, "x", 1, "y", 10);
            check(many.restaurantId().equals("a") && many.totalMinor() == 200, "1x+10y: a=200, b=490");
        });

        test("lowest price: restaurant missing an item is skipped", () -> {
            OrderingApi s = svc();
            restaurant(s, "cheap", 5, 5.0, "burger", 100);
            restaurant(s, "full-menu", 5, 1.0, "burger", 300, "fries", 100);
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1, "fries", 1);
            check(o.restaurantId().equals("full-menu"), "only full-menu serves both items");
        });

        test("lowest price: equal totals go to the smaller restaurant id", () -> {
            OrderingApi s = svc();
            restaurant(s, "r2", 5, 5.0, "burger", 240, "fries", 120);
            restaurant(s, "r1", 5, 1.0, "burger", 250, "fries", 100);
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 2, "fries", 1);
            check(o.totalMinor() == 600, "total should be 600, got " + o.totalMinor());
            check(o.restaurantId().equals("r1"), "tie on 600 must go to r1, got " + o.restaurantId());
        });

        test("highest rating: best rated restaurant that serves every item wins", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 4.1, "burger", 100);
            restaurant(s, "b", 5, 4.7, "burger", 900);
            restaurant(s, "c", 5, 4.9, "fries", 50);
            Order o = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(o.restaurantId().equals("b"), "c is best rated but has no burger; expected b, got " + o.restaurantId());
            check(o.totalMinor() == 900, "total 900");
        });

        test("highest rating: equal ratings go to the smaller restaurant id", () -> {
            OrderingApi s = svc();
            restaurant(s, "b", 5, 4.5, "burger", 100);
            restaurant(s, "a", 5, 4.5, "burger", 300);
            Order o = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(o.restaurantId().equals("a"), "rating tie must go to a, got " + o.restaurantId());
        });

        test("a restaurant at capacity is skipped and the next best is used", () -> {
            OrderingApi s = sample();
            Order first = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(first.restaurantId().equals("r2"), "r2 is best rated");
            Order second = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(second.restaurantId().equals("r1"), "r2 is full (capacity 1), expected r1, got " + second.restaurantId());
        });

        test("capacity boundary: exactly capacity orders are accepted, the next is rejected", () -> {
            OrderingApi s = svc();
            restaurant(s, "only", 3, 4.0, "tea", 20);
            for (int i = 0; i < 3; i++) place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1);
            check(s.activeOrders("only") == 3, "3 active orders expected");
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1));
            check(s.activeOrders("only") == 3, "a rejected order must not change the active count");
        });

        test("rejects when no restaurant serves the items or the item is unknown", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 4.0, "burger", 100);
            restaurant(s, "b", 5, 4.0, "fries", 100);
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1, "fries", 1));
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.HIGHEST_RATING, "sushi", 1));
            expectThrows(NoRestaurantAvailableException.class, () -> place(svc(), SelectionPolicy.LOWEST_PRICE, "burger", 1));
        });

        test("a new order is ACCEPTED with id, customer, lines, total and clock time", () -> {
            OrderingApi s = sample();
            Order o = s.placeOrder("alice", lines("burger", 2, "fries", 1), SelectionPolicy.LOWEST_PRICE);
            check(o.id() != null && !o.id().isBlank(), "order needs an id");
            check(o.customerId().equals("alice"), "customer id");
            check(o.restaurantId().equals("r1"), "restaurant");
            check(o.lines().equals(lines("burger", 2, "fries", 1)), "lines must be kept in the given order");
            check(o.totalMinor() == 600, "total");
            check(o.status() == OrderStatus.ACCEPTED, "status must be ACCEPTED");
            check(NOW.equals(o.placedAt()), "placedAt must come from the injected clock, got " + o.placedAt());
            Order again = s.getOrder(o.id());
            check(again.equals(o), "getOrder should return the same snapshot, got " + again);
        });

        test("order ids are unique", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 50, 4.0, "tea", 10);
            Set<String> ids = new HashSet<>();
            for (int i = 0; i < 30; i++) ids.add(place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1).id());
            check(ids.size() == 30, "30 orders must have 30 distinct ids, got " + ids.size());
        });

        test("lifecycle: ACCEPTED -> DISPATCHED -> DELIVERED", () -> {
            OrderingApi s = sample();
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1);
            s.markDispatched(o.id());
            check(s.getOrder(o.id()).status() == OrderStatus.DISPATCHED, "should be DISPATCHED");
            s.markDelivered(o.id());
            check(s.getOrder(o.id()).status() == OrderStatus.DELIVERED, "should be DELIVERED");
        });

        test("illegal status changes throw InvalidStateException", () -> {
            OrderingApi s = sample();
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1);
            expectThrows(InvalidStateException.class, () -> s.markDelivered(o.id()));
            check(s.getOrder(o.id()).status() == OrderStatus.ACCEPTED, "failed move must not change status");
            s.markDispatched(o.id());
            expectThrows(InvalidStateException.class, () -> s.markDispatched(o.id()));
            s.markDelivered(o.id());
            expectThrows(InvalidStateException.class, () -> s.markDelivered(o.id()));
            expectThrows(InvalidStateException.class, () -> s.markDispatched(o.id()));
        });

        test("capacity is held until delivery, then freed exactly once", () -> {
            OrderingApi s = svc();
            restaurant(s, "solo", 1, 4.0, "tea", 20);
            Order o = place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1);
            s.markDispatched(o.id());
            check(s.activeOrders("solo") == 1, "DISPATCHED still occupies capacity");
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1));
            s.markDelivered(o.id());
            check(s.activeOrders("solo") == 0, "DELIVERED frees capacity");
            expectThrows(InvalidStateException.class, () -> s.markDelivered(o.id()));
            check(s.activeOrders("solo") == 0, "a rejected second delivery must not free capacity again");
            place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1);
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1));
        });

        test("menu price change applies to new orders, never to placed ones", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 4.0, "burger", 100);
            Order old = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 2);
            s.setMenuItem("a", "burger", 150);
            check(s.getOrder(old.id()).totalMinor() == 200, "placed order keeps its total");
            Order fresh = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 2);
            check(fresh.totalMinor() == 300, "new order uses the new price, got " + fresh.totalMinor());
        });

        test("price change can change which restaurant is cheapest", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 4.0, "burger", 100);
            restaurant(s, "b", 5, 4.0, "burger", 120);
            check(place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1).restaurantId().equals("a"), "a first");
            s.setMenuItem("a", "burger", 130);
            check(place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1).restaurantId().equals("b"), "b is cheaper after the change");
        });

        test("removing a menu item makes the restaurant ineligible; removing a missing item is a no-op", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 5.0, "burger", 100, "fries", 50);
            restaurant(s, "b", 5, 1.0, "burger", 500, "fries", 50);
            s.removeMenuItem("a", "fries");
            s.removeMenuItem("a", "never-existed");
            check(place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1, "fries", 1).restaurantId().equals("b"), "a no longer has fries");
        });

        test("rating update changes the HIGHEST_RATING choice", () -> {
            OrderingApi s = svc();
            restaurant(s, "a", 5, 4.0, "burger", 100);
            restaurant(s, "b", 5, 3.0, "burger", 100);
            check(place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1).restaurantId().equals("a"), "a first");
            s.updateRating("b", 4.5);
            check(place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1).restaurantId().equals("b"), "b after rating update");
            s.updateRating("b", 0.0);
            s.updateRating("a", 5.0);
            check(place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1).restaurantId().equals("a"), "boundary ratings 0.0 and 5.0 are valid");
        });

        test("worked sample from the brief", () -> {
            OrderingApi s = sample();
            Order o1 = place(s, SelectionPolicy.LOWEST_PRICE, "burger", 2, "fries", 1);
            check(o1.restaurantId().equals("r1") && o1.totalMinor() == 600, "o1: r1 600");
            Order o2 = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(o2.restaurantId().equals("r2") && o2.totalMinor() == 240, "o2: r2 240");
            Order o3 = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(o3.restaurantId().equals("r1") && o3.totalMinor() == 250, "o3: r1 250");
            expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1));
            s.markDispatched(o2.id());
            s.markDelivered(o2.id());
            Order o5 = place(s, SelectionPolicy.HIGHEST_RATING, "burger", 1);
            check(o5.restaurantId().equals("r2"), "after o2 is delivered r2 is free again");
            check(s.activeOrders("r1") == 2 && s.activeOrders("r2") == 1, "active counts r1=2 r2=1");
        });

        test("invalid placeOrder arguments throw InvalidRequestException", () -> {
            OrderingApi s = sample();
            expectThrows(InvalidRequestException.class, () -> s.placeOrder("c", List.of(), SelectionPolicy.LOWEST_PRICE));
            expectThrows(InvalidRequestException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "burger", 0));
            expectThrows(InvalidRequestException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "burger", -2));
            expectThrows(InvalidRequestException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "burger", 1, "burger", 2));
            expectThrows(InvalidRequestException.class, () -> s.placeOrder("c", lines("burger", 1), null));
            check(s.activeOrders("r1") == 0 && s.activeOrders("r2") == 0, "invalid orders must not occupy capacity");
        });

        test("invalid restaurant and menu arguments throw InvalidRequestException", () -> {
            OrderingApi s = svc();
            s.addRestaurant("a", "A", 1, 5.0);
            expectThrows(InvalidRequestException.class, () -> s.addRestaurant("a", "Again", 2, 3.0));
            expectThrows(InvalidRequestException.class, () -> s.addRestaurant("z", "Z", 0, 3.0));
            expectThrows(InvalidRequestException.class, () -> s.addRestaurant("z", "Z", 1, 5.1));
            expectThrows(InvalidRequestException.class, () -> s.addRestaurant("z", "Z", 1, -0.1));
            expectThrows(InvalidRequestException.class, () -> s.setMenuItem("a", "tea", 0));
            expectThrows(InvalidRequestException.class, () -> s.setMenuItem("a", "tea", -5));
            expectThrows(InvalidRequestException.class, () -> s.updateRating("a", 6.0));
            s.addRestaurant("ok", "Ok", 1, 0.0);
        });

        test("unknown ids throw UnknownRestaurantException and UnknownOrderException", () -> {
            OrderingApi s = sample();
            expectThrows(UnknownRestaurantException.class, () -> s.setMenuItem("nope", "tea", 10));
            expectThrows(UnknownRestaurantException.class, () -> s.removeMenuItem("nope", "tea"));
            expectThrows(UnknownRestaurantException.class, () -> s.updateRating("nope", 3.0));
            expectThrows(UnknownRestaurantException.class, () -> s.activeOrders("nope"));
            expectThrows(UnknownOrderException.class, () -> s.getOrder("nope"));
            expectThrows(UnknownOrderException.class, () -> s.markDispatched("nope"));
            expectThrows(UnknownOrderException.class, () -> s.markDelivered("nope"));
        });

        test("concurrent orders never exceed one restaurant's capacity", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    OrderingApi s = svc();
                    restaurant(s, "solo", 5, 4.0, "tea", 20);
                    List<String> results = parallel(40, i -> attemptPlace(s, SelectionPolicy.LOWEST_PRICE, "tea", 1));
                    check(count(results) == 5, "round " + round + ": exactly 5 of 40 may succeed, got " + count(results));
                    check(s.activeOrders("solo") == 5, "active count must be 5");
                    check(new HashSet<>(results.stream().filter(r -> r != null).toList()).size() == 5, "order ids must be distinct");
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent orders across two restaurants fill each exactly once", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    OrderingApi s = svc();
                    restaurant(s, "a", 3, 5.0, "tea", 20);
                    restaurant(s, "b", 4, 1.0, "tea", 25);
                    SelectionPolicy[] policies = SelectionPolicy.values();
                    List<String> results = parallel(30, i -> attemptPlace(s, policies[i % 2], "tea", 1));
                    check(count(results) == 7, "round " + round + ": 3+4=7 orders may succeed, got " + count(results));
                    check(s.activeOrders("a") == 3 && s.activeOrders("b") == 4, "a=3 b=4 expected, got a=" + s.activeOrders("a") + " b=" + s.activeOrders("b"));
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent place and complete: active never exceeds capacity and ends at zero", () -> {
            for (int round = 0; round < 10; round++) {
                try {
                    OrderingApi s = svc();
                    restaurant(s, "solo", 2, 4.0, "tea", 20);
                    AtomicInteger violations = new AtomicInteger(), placed = new AtomicInteger();
                    parallel(8, i -> () -> {
                        for (int k = 0; k < 50; k++) {
                            try {
                                Order o = s.placeOrder("c" + i, lines("tea", 1), SelectionPolicy.LOWEST_PRICE);
                                placed.incrementAndGet();
                                int active = s.activeOrders("solo");
                                if (active < 1 || active > 2) violations.incrementAndGet();
                                s.markDispatched(o.id());
                                s.markDelivered(o.id());
                            } catch (NoRestaurantAvailableException e) {
                                Thread.yield();
                            }
                        }
                        return null;
                    });
                    check(violations.get() == 0, "round " + round + ": active count left [1, capacity] " + violations.get() + " times");
                    check(placed.get() > 0, "no order was ever accepted");
                    check(s.activeOrders("solo") == 0, "all orders delivered, active must be 0, got " + s.activeOrders("solo"));
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent double delivery frees capacity once", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    OrderingApi s = svc();
                    restaurant(s, "solo", 1, 4.0, "tea", 20);
                    Order o = place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1);
                    s.markDispatched(o.id());
                    List<String> results = parallel(6, i -> () -> {
                        try { s.markDelivered(o.id()); return "ok"; }
                        catch (InvalidStateException e) { return null; }
                    });
                    check(count(results) == 1, "round " + round + ": exactly one delivery may succeed, got " + count(results));
                    check(s.activeOrders("solo") == 0, "active must be 0, got " + s.activeOrders("solo"));
                    place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1);
                    expectThrows(NoRestaurantAvailableException.class, () -> place(s, SelectionPolicy.LOWEST_PRICE, "tea", 1));
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
        System.exit(passed.get() == total.get() ? 0 : 1);
    }
}
`
    }
  ],
  run: "javac -d out *.java && java -cp out Tests",
  rubric: [
    {
      id: "core",
      label: "Core flows are correct",
      points: 25,
      full: "All provided tests for both policies, tie-breaks, order totals, the lifecycle and the worked sample pass, and the ordering flow reads top to bottom: validate, find eligible restaurants, rank, reserve capacity, create the order."
    },
    {
      id: "invariants",
      label: "Invariants and edge cases",
      points: 15,
      full: "Capacity boundaries (exactly full, one over), price snapshots, menu removal, rating updates and rejected requests leave no half-applied state; the status transition rule exists in exactly one place."
    },
    {
      id: "concurrency",
      label: "Concurrency safety",
      points: 20,
      full: "Selection and capacity reservation are one atomic step, delivery frees capacity exactly once, no lock is held across caller-supplied code, and the candidate can explain why the tests cannot hang or over-accept."
    },
    {
      id: "extensibility",
      label: "Extensibility of the selection rule",
      points: 15,
      full: "Selection is behind an interface; a new strategy is added without editing existing strategies or the ordering flow, and the final id tie-break is not duplicated in every strategy."
    },
    {
      id: "errors",
      label: "Error handling",
      points: 10,
      full: "Every failure uses the specified exception type with a useful message, validation happens before any change, and nothing swallows exceptions or returns null for an error."
    },
    {
      id: "quality",
      label: "Code quality and naming",
      points: 8,
      full: "Small cohesive classes, immutable value types where possible, no leaked mutable state, money in long minor units, and names that read like the brief."
    },
    {
      id: "tests",
      label: "Own tests or demo",
      points: 5,
      full: "At least a handful of extra tests or a demo `main` that exercise the candidate's own strategy or bonus work and one failure path."
    },
    {
      id: "bonus",
      label: "Bonus items",
      points: 2,
      full: "At least one bonus item (new strategy, pricing layer, cancellation, idempotency) is implemented cleanly without breaking the provided tests."
    }
  ],
  checked: "2026-12-15"
});
