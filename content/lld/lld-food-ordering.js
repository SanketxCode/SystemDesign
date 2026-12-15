SDH.addTopic({
  id: 'lld-food-ordering',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Food Ordering (Swiggy/Zomato)',
  subtitle: 'Menus, cart, an order state machine, pluggable pricing and partner assignment, payment abstraction and tracking observers.',
  level: 2,
  minutes: 50,
  importance: 2,
  tags: ['lld', 'food-delivery', 'state-pattern', 'strategy-pattern', 'observer-pattern', 'pricing', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'patterns-behavioral'],
  related: ['solid', 'patterns-creational', 'uml-and-modeling', 'concurrency-basics', 'lld-bookmyshow', 'lld-notification', 'lld-vending-machine', 'saga-pattern'],
  summary: 'Design the core of a food-delivery app: restaurants and menus, a single-restaurant cart, an order that moves through a validated state machine, discount and fee strategies, a delivery-partner assignment strategy, a payment gateway interface and observers for order tracking. The hard parts are legal state transitions, race-free partner assignment and failure handling between payment and assignment.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a food ordering system** like Swiggy or Zomato. A customer browses restaurants, adds dishes to a cart, pays, and watches the order progress: accepted by the restaurant, being prepared, picked up by a delivery partner, delivered." },
        { t: 'p', text: "This is a *wide* problem: dozens of nouns and a long product surface (search, ratings, offers, live maps). The skill being tested is **scoping and prioritising**. You pick the spine, which is menu to cart to priced order to state machine to partner assignment, model it cleanly, and mention the rest as extensions. Candidates who start drawing a `Rating` class in minute five run out of time before they reach the order lifecycle, which is the heart of the design." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Scope control, a real state machine (not a status string anyone can overwrite), money handled in integers, strategies for the rules that obviously change (discounts, assignment), and your answer to 'two orders race for the last free delivery partner'." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Can a cart contain items from multiple restaurants? (No: one restaurant per cart, like the real apps.)",
          "Which actors? (Customer, restaurant, delivery partner. Admin is out of scope.)",
          "Discounts: coupons, percentage, flat, minimum order? (Pluggable; start with percent-off with cap and flat-off with minimum.)",
          "Delivery charge and taxes? (Flat delivery fee waived above a threshold; percentage tax.)",
          "How is the delivery partner picked? (Nearest available, replaceable.)",
          "Payment: sync charge before the order is confirmed? Refund on cancel? (Yes; gateway behind an interface.)",
          "Order lifecycle and who can cancel when? (Customer until preparation starts; later cancellations are out of scope.)",
          "Live location tracking? (Out of scope; status updates through observers.)",
          "Scale: one city or global? (In-process LLD; discuss distributed split at the end.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Restaurants own a menu of items with prices; items can be unavailable.",
          "A customer builds a cart for one restaurant.",
          "Price the cart: subtotal, discount, delivery fee, tax, total.",
          "Place the order: charge payment, create the order in state PLACED.",
          "Restaurant confirms; system assigns the nearest free delivery partner.",
          "Order advances CONFIRMED, PREPARING, READY, PICKED_UP, DELIVERED; only legal moves allowed.",
          "Cancel before preparation: refund payment and free the partner.",
          "Subscribers are notified on every status change."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Illegal state transitions are rejected at the single place that changes status, not merely discouraged.",
          "A delivery partner is never assigned to two orders; an order is never charged twice.",
          "Pricing and assignment rules change without editing the order flow.",
          "Money is never a floating-point number."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Search and ranking, ratings, scheduled orders, group orders, live GPS, surge pricing, restaurant onboarding, admin tooling."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['restaurant, menu, item', '`Restaurant` (owns `Map<String, MenuItem>`), `MenuItem`', 'The menu is part of the restaurant aggregate. Item price is in the smallest currency unit as a `long`.'],
          ['cart, line', '`Cart`, `CartLine`', 'Mutable until checkout; enforces the one-restaurant rule.'],
          ['price, discount, fee, tax', '`PriceBreakdown` record, `DiscountStrategy`, `PricingCalculator`', 'Breakdown is a value; discounts are Strategies; calculator composes them.'],
          ['order', '`Order`', 'Identity, immutable snapshot of lines and prices, and the one piece of mutable state: status.'],
          ['status, transition', '`OrderStatus` enum with `canMoveTo`', 'A table of legal moves; `Order.moveTo` refuses anything else.'],
          ['delivery partner', '`DeliveryPartner`, `PartnerPool`', 'Pool owns availability; assignment must be atomic.'],
          ['assign nearest', '`AssignmentStrategy`', 'The rule most likely to change (nearest, rating-weighted, batching).'],
          ['pay, refund', '`PaymentGateway` interface', 'External system; mocked in tests; idempotency key per order.'],
          ['track, notify', '`OrderListener` interface', 'Observer: customer app, restaurant app, metrics subscribe.'],
          ['place, confirm, cancel', '`OrderService`', 'Orchestrates the use cases: ordering of side effects, locking per order, retries.']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Snapshot, do not reference', text: "An `Order` stores copies of line items and the prices at purchase time. If the order referenced a mutable `MenuItem` (or looked the price up in the menu again), a price change next week would rewrite history. Here `MenuItem` is an immutable record, so holding it keeps the old value; a price change replaces the entry in the menu map. Entities that change (menu) and records of events that happened (orders) must be separated." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Domain: restaurant to cart to order, with the strategies hanging off OrderService.', nodes: [
          { id: 'cust', label: 'Customer', kind: 'user' },
          { id: 'rest', label: 'Restaurant', kind: 'service', sub: 'menu items' },
          { id: 'cart', label: 'Cart', kind: 'storage', sub: 'one restaurant' },
          { id: 'svc', label: 'OrderService', kind: 'service', sub: 'orchestrator' },
          { id: 'ord', label: 'Order', kind: 'storage', sub: 'status machine' },
          { id: 'price', label: 'PricingCalculator', kind: 'worker', sub: 'DiscountStrategy' },
          { id: 'pay', label: 'PaymentGateway', kind: 'external' },
          { id: 'pool', label: 'PartnerPool', kind: 'worker', sub: 'AssignmentStrategy' },
          { id: 'obs', label: 'OrderListener', kind: 'external', sub: 'observers' }
        ], edges: [
          { from: 'cust', to: 'cart', label: 'adds items' },
          { from: 'cart', to: 'rest', label: 'items from' },
          { from: 'cust', to: 'svc', label: 'placeOrder' },
          { from: 'svc', to: 'price', label: 'price(cart)' },
          { from: 'svc', to: 'pay', label: 'charge / refund' },
          { from: 'svc', to: 'ord', label: 'creates, moves' },
          { from: 'svc', to: 'pool', label: 'reserve nearest' },
          { from: 'svc', to: 'obs', label: 'status events', dashed: true }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Order state machine. Anything not drawn is illegal.', nodes: [
          { id: 'placed', label: 'PLACED', kind: 'service' },
          { id: 'conf', label: 'CONFIRMED', kind: 'service' },
          { id: 'prep', label: 'PREPARING', kind: 'service' },
          { id: 'ready', label: 'READY', kind: 'service' },
          { id: 'picked', label: 'PICKED_UP', kind: 'service' },
          { id: 'deliv', label: 'DELIVERED', kind: 'service' },
          { id: 'canc', label: 'CANCELLED', kind: 'external' }
        ], edges: [
          { from: 'placed', to: 'conf' },
          { from: 'conf', to: 'prep' },
          { from: 'prep', to: 'ready' },
          { from: 'ready', to: 'picked' },
          { from: 'picked', to: 'deliv' },
          { from: 'placed', to: 'canc', dashed: true, label: 'cancel' },
          { from: 'conf', to: 'canc', dashed: true, label: 'cancel' }
        ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['State machine via enum ([[patterns-behavioral]])', '`OrderStatus.canMoveTo` and `Order.moveTo`', 'Illegal transitions are rejected, and the rule lives in one table.', 'A `String status` plus `if` checks scattered over services; someone eventually writes DELIVERED to a cancelled order.'],
          ['Strategy', '`DiscountStrategy`, `AssignmentStrategy`', 'Coupons and assignment algorithms change weekly; the order flow does not.', 'Branching on a coupon type or city inside `OrderService`.'],
          ['Observer', '`OrderListener`', 'Customer app, restaurant app, analytics and notifications ([[lld-notification]]) react to status changes.', '`OrderService` calling each downstream system directly.'],
          ['Port (dependency inversion)', '`PaymentGateway` interface', 'Hides a vendor SDK; swapped for a fake in tests.', 'Calling a vendor class inside the service.'],
          ['Aggregate boundary (DDD)', '`Restaurant` owns its menu; `Order` owns its lines', 'Clear unit of consistency and locking.', 'A global graph where anything can modify anything.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'p', text: "State vs a state enum: the full GoF **State pattern** gives each state its own class with behaviour. Here states carry *no distinct behaviour*, only a set of legal successors, so an enum with a transition table is simpler and honest. Mention the upgrade path: if each state starts having different allowed actions (what the restaurant UI shows, timers, side effects), promote it to State classes." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Single file `Main.java`, compiled and run. All money values are `long` in the smallest unit (paise or cents)." },
        { t: 'code', lang: 'java', caption: '1. Domain: menu, cart, pricing, state machine.', code: `import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

record MenuItem(String id, String name, long priceCents, boolean available) { }

record Restaurant(String id, String name, double x, double y, Map<String, MenuItem> menu) { }

record CartLine(MenuItem item, int quantity) {
    long total() { return item.priceCents() * quantity; }
}

class Cart {
    private final String customerId;
    private Restaurant restaurant;
    private final Map<String, CartLine> lines = new LinkedHashMap<>();

    Cart(String customerId) { this.customerId = customerId; }

    String customerId() { return customerId; }
    Restaurant restaurant() { return restaurant; }

    void add(Restaurant r, String itemId, int qty) {
        if (qty <= 0) throw new IllegalArgumentException("quantity must be positive");
        if (restaurant != null && !restaurant.id().equals(r.id())) throw new IllegalStateException("cart holds another restaurant");
        MenuItem item = r.menu().get(itemId);
        if (item == null || !item.available()) throw new IllegalArgumentException("item unavailable: " + itemId);
        restaurant = r;
        lines.merge(itemId, new CartLine(item, qty), (a, b) -> new CartLine(a.item(), a.quantity() + b.quantity()));
    }

    List<CartLine> lines() { return List.copyOf(lines.values()); }
    long subtotal() { return lines.values().stream().mapToLong(CartLine::total).sum(); }
    boolean isEmpty() { return lines.isEmpty(); }
}

interface DiscountStrategy { long discountOn(long subtotalCents); }

class NoDiscount implements DiscountStrategy {
    @Override public long discountOn(long subtotalCents) { return 0; }
}

class PercentOff implements DiscountStrategy {
    private final int percent; private final long capCents;
    PercentOff(int percent, long capCents) {
        if (percent < 0 || percent > 100 || capCents < 0) throw new IllegalArgumentException("bad discount");
        this.percent = percent; this.capCents = capCents;
    }
    @Override public long discountOn(long subtotalCents) { return Math.min(capCents, subtotalCents * percent / 100); }
}

class FlatOff implements DiscountStrategy {
    private final long amountCents; private final long minOrderCents;
    FlatOff(long amountCents, long minOrderCents) {
        if (amountCents < 0) throw new IllegalArgumentException("bad discount");
        this.amountCents = amountCents; this.minOrderCents = minOrderCents;
    }
    @Override public long discountOn(long subtotalCents) { return subtotalCents >= minOrderCents ? Math.min(amountCents, subtotalCents) : 0; }
}

record PriceBreakdown(long subtotal, long discount, long deliveryFee, long tax, long total) { }

class PricingCalculator {
    private final long deliveryFeeCents, freeDeliveryAboveCents; private final int taxPercent;
    PricingCalculator(long deliveryFeeCents, long freeDeliveryAboveCents, int taxPercent) {
        this.deliveryFeeCents = deliveryFeeCents; this.freeDeliveryAboveCents = freeDeliveryAboveCents; this.taxPercent = taxPercent;
    }
    PriceBreakdown price(long subtotal, DiscountStrategy discount) {
        long off = discount.discountOn(subtotal);
        long afterDiscount = subtotal - off;
        long fee = afterDiscount >= freeDeliveryAboveCents ? 0 : deliveryFeeCents;
        long tax = afterDiscount * taxPercent / 100;               // tax on food only
        return new PriceBreakdown(subtotal, off, fee, tax, afterDiscount + fee + tax);
    }
}

enum OrderStatus {
    PLACED, CONFIRMED, PREPARING, READY, PICKED_UP, DELIVERED, CANCELLED;

    boolean canMoveTo(OrderStatus next) {
        return switch (this) {
            case PLACED -> next == CONFIRMED || next == CANCELLED;
            case CONFIRMED -> next == PREPARING || next == CANCELLED;
            case PREPARING -> next == READY;
            case READY -> next == PICKED_UP;
            case PICKED_UP -> next == DELIVERED;
            case DELIVERED, CANCELLED -> false;
        };
    }
}

class Order {
    private final String id, customerId;
    private final Restaurant restaurant;
    private final List<CartLine> lines;
    private final PriceBreakdown price;
    private final String paymentKey;            // what the gateway knows this charge as
    private OrderStatus status = OrderStatus.PLACED;
    private DeliveryPartner partner;

    Order(String id, String customerId, Restaurant restaurant, List<CartLine> lines, PriceBreakdown price,
          String paymentKey) {
        this.id = id; this.customerId = customerId; this.restaurant = restaurant; this.lines = lines; this.price = price;
        this.paymentKey = paymentKey;
    }

    String id() { return id; }
    String customerId() { return customerId; }
    Restaurant restaurant() { return restaurant; }
    PriceBreakdown price() { return price; }
    synchronized OrderStatus status() { return status; }
    String paymentKey() { return paymentKey; }
    synchronized DeliveryPartner partner() { return partner; }
    synchronized String partnerId() { return partner == null ? null : partner.id; }
    synchronized void assignPartner(DeliveryPartner p) { this.partner = p; }

    /** The only way to change status; atomic check-then-set under the order's own lock. */
    synchronized OrderStatus moveTo(OrderStatus next) {
        if (!status.canMoveTo(next)) throw new IllegalStateException(id + ": " + status + " -> " + next + " is illegal");
        OrderStatus old = status;
        status = next;
        return old;
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Ports and the partner pool with an assignment strategy.', code: `interface PaymentGateway {
    boolean charge(String customerId, long cents, String idempotencyKey);
    void refund(String idempotencyKey);
}

interface OrderListener { void onStatusChange(Order order, OrderStatus from, OrderStatus to); }

class DeliveryPartner {
    final String id; final double x, y;
    DeliveryPartner(String id, double x, double y) { this.id = id; this.x = x; this.y = y; }
}

interface AssignmentStrategy {
    Optional<DeliveryPartner> pick(List<DeliveryPartner> available, double fromX, double fromY);
}

class NearestPartner implements AssignmentStrategy {
    @Override public Optional<DeliveryPartner> pick(List<DeliveryPartner> available, double fromX, double fromY) {
        DeliveryPartner best = null; double bestD = Double.MAX_VALUE;
        for (DeliveryPartner p : available) {
            double d = Math.hypot(p.x - fromX, p.y - fromY);
            if (d < bestD) { bestD = d; best = p; }
        }
        return Optional.ofNullable(best);
    }
}

/** Reserve is atomic: pick and remove from the free list under one lock, so no partner is double-booked. */
class PartnerPool {
    private final List<DeliveryPartner> free = new ArrayList<>();
    private final AssignmentStrategy strategy;

    PartnerPool(List<DeliveryPartner> partners, AssignmentStrategy strategy) {
        this.free.addAll(partners); this.strategy = strategy;
    }

    synchronized Optional<DeliveryPartner> reserveNear(double x, double y) {
        Optional<DeliveryPartner> chosen = strategy.pick(Collections.unmodifiableList(free), x, y);
        chosen.ifPresent(free::remove);
        return chosen;
    }

    synchronized void release(DeliveryPartner p) { if (!free.contains(p)) free.add(p); }
    synchronized int freeCount() { return free.size(); }
}` },
        { t: 'code', lang: 'java', caption: '3. OrderService: place, confirm, advance, cancel.', code: `class OrderService {
    private final PricingCalculator pricing;
    private final PaymentGateway payments;
    private final PartnerPool partners;
    private final Map<String, Order> orders = new ConcurrentHashMap<>();
    private final Map<String, CompletableFuture<Order>> requests = new ConcurrentHashMap<>();
    private final Queue<String> awaitingPartner = new ConcurrentLinkedQueue<>();
    private final Queue<String> refundsToRetry = new ConcurrentLinkedQueue<>();
    private final List<OrderListener> listeners = new CopyOnWriteArrayList<>();
    private final AtomicInteger sequence = new AtomicInteger();

    OrderService(PricingCalculator pricing, PaymentGateway payments, PartnerPool partners) {
        this.pricing = pricing; this.payments = payments; this.partners = partners;
    }

    void subscribe(OrderListener l) { listeners.add(l); }

    /** requestId comes from the client and stays the same on a retry: one request, one order, one charge. */
    Order placeOrder(String requestId, Cart cart, DiscountStrategy discount) {
        String key = cart.customerId() + ":" + requestId;
        CompletableFuture<Order> mine = new CompletableFuture<>();
        CompletableFuture<Order> first = requests.putIfAbsent(key, mine);
        if (first != null) return first.join(); // duplicate: wait for, then return, the original
        try {
            Order order = createOrder(key, cart, discount);
            mine.complete(order);
            return order;
        } catch (RuntimeException e) {
            requests.remove(key, mine); // failed, so a retry may try again with the same gateway key
            mine.completeExceptionally(e);
            throw e;
        }
    }

    private Order createOrder(String key, Cart cart, DiscountStrategy discount) {
        List<CartLine> lines = cart.lines(); // one snapshot: what we price is what we store
        if (lines.isEmpty()) throw new IllegalStateException("empty cart");
        long subtotal = 0;
        for (CartLine line : lines) {
            if (!line.item().equals(cart.restaurant().menu().get(line.item().id()))) {
                throw new IllegalStateException("menu changed, review your cart: " + line.item().name());
            }
            subtotal += line.total();
        }
        PriceBreakdown price = pricing.price(subtotal, discount);
        if (!payments.charge(cart.customerId(), price.total(), key)) throw new IllegalStateException("payment declined");
        Order order = new Order("order-" + sequence.incrementAndGet(), cart.customerId(), cart.restaurant(),
                lines, price, key);
        synchronized (order) { // nobody may move it before PLACED is announced
            orders.put(order.id(), order);
            publish(order, null, OrderStatus.PLACED);
        }
        return order;
    }

    /** Restaurant accepts; then we try to reserve a partner. Having none free is not an error. */
    void confirm(String orderId) {
        Order o = get(orderId);
        synchronized (o) {
            advance(o, OrderStatus.CONFIRMED);
            awaitingPartner.add(o.id());
        }
        assignWaiting();
    }

    /** Kitchen and rider updates. Confirm and cancel have side effects, so they have their own methods. */
    void advanceTo(String orderId, OrderStatus next) {
        if (next == OrderStatus.CONFIRMED || next == OrderStatus.CANCELLED) {
            throw new IllegalArgumentException("use confirm() or cancel()");
        }
        Order o = get(orderId);
        synchronized (o) {
            if (next == OrderStatus.PICKED_UP && o.partner() == null) {
                throw new IllegalStateException(o.id() + ": no partner assigned yet");
            }
            advance(o, next);
            if (next == OrderStatus.DELIVERED) partners.release(o.partner());
        }
        if (next == OrderStatus.DELIVERED) assignWaiting();
    }

    void cancel(String orderId) {
        Order o = get(orderId);
        synchronized (o) {
            advance(o, OrderStatus.CANCELLED);           // throws if too late; side effects only after this
            awaitingPartner.remove(o.id());
            if (o.partner() != null) partners.release(o.partner());
            try {
                payments.refund(o.paymentKey());
            } catch (RuntimeException e) {
                refundsToRetry.add(o.paymentKey());      // a real system persists this and retries
            }
        }
        assignWaiting();
    }

    /** Run after every new waiter and every release, holding no order lock on entry. */
    private void assignWaiting() {
        for (String id : awaitingPartner) {
            Order o = get(id);
            synchronized (o) {
                OrderStatus s = o.status();
                if (o.partner() == null && s != OrderStatus.CANCELLED) {
                    Optional<DeliveryPartner> p = partners.reserveNear(o.restaurant().x(), o.restaurant().y());
                    if (p.isEmpty()) return;             // stays queued until a partner is released
                    o.assignPartner(p.get());
                }
                awaitingPartner.remove(id);
            }
        }
    }

    private void advance(Order o, OrderStatus next) {
        OrderStatus from = o.moveTo(next);
        publish(o, from, next);
    }

    private Order get(String id) {
        Order o = orders.get(id);
        if (o == null) throw new IllegalArgumentException("unknown order " + id);
        return o;
    }

    /** A failing observer must not abort the order flow. */
    private void publish(Order o, OrderStatus from, OrderStatus to) {
        for (OrderListener l : listeners) {
            try {
                l.onStatusChange(o, from, to);
            } catch (RuntimeException e) {
                System.err.println("listener failed for " + o.id() + ": " + e);
            }
        }
    }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver.', code: `public class Main {
    public static void main(String[] args) {
        Map<String, MenuItem> menu = new HashMap<>();
        menu.put("m1", new MenuItem("m1", "Margherita", 25000, true));
        menu.put("m2", new MenuItem("m2", "Garlic Bread", 9000, true));
        menu.put("m3", new MenuItem("m3", "Tiramisu", 15000, false));
        Restaurant pizzeria = new Restaurant("r1", "Pizzeria", 0, 0, menu);

        PaymentGateway gateway = new PaymentGateway() {
            @Override public boolean charge(String c, long cents, String key) {
                System.out.println("charge " + c + " " + cents + " key=" + key);
                return !c.equals("broke");
            }
            @Override public void refund(String key) { System.out.println("refund key=" + key); }
        };
        PartnerPool pool = new PartnerPool(
            List.of(new DeliveryPartner("far", 10, 10), new DeliveryPartner("near", 1, 1)), new NearestPartner());
        OrderService svc = new OrderService(new PricingCalculator(4000, 40000, 5), gateway, pool);
        svc.subscribe((o, from, to) -> System.out.println(o.id() + ": " + from + " -> " + to));

        Cart cart = new Cart("alice");
        cart.add(pizzeria, "m1", 2);
        cart.add(pizzeria, "m2", 1);
        try { cart.add(pizzeria, "m3", 1); } catch (IllegalArgumentException e) { System.out.println("rejected: " + e.getMessage()); }

        Order o = svc.placeOrder("req-1", cart, new PercentOff(10, 5000));
        System.out.println("retry returns same order: " + (svc.placeOrder("req-1", cart, new PercentOff(10, 5000)) == o));
        System.out.println("price: " + o.price());
        svc.confirm(o.id());
        System.out.println("partner: " + o.partnerId() + ", free partners: " + pool.freeCount());
        svc.advanceTo(o.id(), OrderStatus.PREPARING);
        try { svc.cancel(o.id()); } catch (IllegalStateException e) { System.out.println("cancel refused: " + e.getMessage()); }
        svc.advanceTo(o.id(), OrderStatus.READY);
        svc.advanceTo(o.id(), OrderStatus.PICKED_UP);
        svc.advanceTo(o.id(), OrderStatus.DELIVERED);
        System.out.println("free partners after delivery: " + pool.freeCount());

        Cart cart2 = new Cart("bob");
        cart2.add(pizzeria, "m2", 1);
        Order o2 = svc.placeOrder("req-2", cart2, new NoDiscount());
        svc.cancel(o2.id());
        Cart broke = new Cart("broke");
        broke.add(pizzeria, "m2", 1);
        try { svc.placeOrder("req-3", broke, new NoDiscount()); } catch (IllegalStateException e) { System.out.println("failed: " + e.getMessage()); }
    }
}
/* Expected output:
rejected: item unavailable: m3
charge alice 56700 key=alice:req-1
order-1: null -> PLACED
retry returns same order: true
price: PriceBreakdown[subtotal=59000, discount=5000, deliveryFee=0, tax=2700, total=56700]
order-1: PLACED -> CONFIRMED
partner: near, free partners: 1
order-1: CONFIRMED -> PREPARING
cancel refused: order-1: PREPARING -> CANCELLED is illegal
order-1: PREPARING -> READY
order-1: READY -> PICKED_UP
order-1: PICKED_UP -> DELIVERED
free partners after delivery: 2
charge bob 13450 key=bob:req-2
order-2: null -> PLACED
order-2: PLACED -> CANCELLED
refund key=bob:req-2
charge broke 13450 key=broke:req-3
failed: payment declined
*/` }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'Place order and restaurant confirmation, with partner reservation.', actors: [
          { id: 'c', label: 'Customer' }, { id: 's', label: 'OrderService' }, { id: 'p', label: 'PaymentGateway' }, { id: 'o', label: 'Order' }, { id: 'pp', label: 'PartnerPool' }, { id: 'l', label: 'Listeners' }
        ], steps: [
          { from: 'c', to: 's', text: 'placeOrder(requestId, cart, discount)' },
          { from: 's', to: 's', text: 'price = calculator.price(subtotal, discount)' },
          { from: 's', to: 'p', text: 'charge(customer, total, key)', note: 'key = customer + requestId' },
          { from: 'p', to: 's', text: 'ok', dashed: true },
          { from: 's', to: 'o', text: 'new Order (PLACED)' },
          { from: 's', to: 'l', text: 'null -> PLACED' },
          { from: 's', to: 'o', text: 'confirm: moveTo(CONFIRMED)', note: 'restaurant accepted' },
          { from: 's', to: 'l', text: 'PLACED -> CONFIRMED' },
          { from: 's', to: 'pp', text: 'reserveNear(restaurant)', note: 'atomic pick and remove' },
          { from: 'pp', to: 's', text: 'nearest partner, or none (queued)', dashed: true }
        ] },
        { t: 'sequence', caption: 'Cancel: state change first, then refund and partner release.', actors: [
          { id: 'c', label: 'Customer' }, { id: 's', label: 'OrderService' }, { id: 'o', label: 'Order' }, { id: 'p', label: 'PaymentGateway' }, { id: 'pp', label: 'PartnerPool' }
        ], steps: [
          { from: 'c', to: 's', text: 'cancel(orderId)' },
          { from: 's', to: 'o', text: 'moveTo(CANCELLED)', note: 'throws if PREPARING or later' },
          { from: 'o', to: 's', text: 'previous status', dashed: true },
          { from: 's', to: 'pp', text: 'release(partner)' },
          { from: 's', to: 'p', text: 'refund(paymentKey)', note: 'queued for retry if it fails' },
          { from: 's', to: 'c', text: 'cancelled', dashed: true }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['New coupon type (BOGO, first-order, cashback)', 'A new `DiscountStrategy`. Stack several with a `CompositeDiscount`.', '`OrderService`, `PricingCalculator`.'],
          ['Assign by rating, load balancing or order batching', 'A new `AssignmentStrategy`.', 'Pool locking, service.'],
          ['Surge pricing or distance-based fee', 'Extract `DeliveryFeePolicy` from `PricingCalculator` and inject it.', 'Discounts, order.'],
          ['New status (RESTAURANT_REJECTED, OUT_FOR_DELIVERY)', 'Add enum constants and edges in `canMoveTo`.', 'Everything else; a single table changes.'],
          ['UPI vs card vs wallet', 'Another `PaymentGateway` implementation or a router implementing the interface.', 'Order flow.'],
          ['Push/SMS on status change', 'A listener that calls the notification service ([[lld-notification]]).', 'Order service.'],
          ['Multi-restaurant carts', 'Cart holds a map of restaurant to lines and `placeOrder` splits into sub-orders. This one is a real model change; say so.', 'Pricing strategies mostly.']
        ], caption: 'Open/Closed: the last row is honest about limits.' }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and fixes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Two orders, one free partner.** If the code did `list.get(0)` and `remove` as two steps, both orders could pick the same partner. `reserveNear` does pick and remove under one lock.",
          "**Cancel races with advance.** The customer taps cancel while the restaurant taps preparing. Without an atomic check-then-set, both succeed and you refund a meal that is cooking. `Order.moveTo` is `synchronized`, so one wins and the other receives an `IllegalStateException`.",
          "**Cancel races with partner assignment.** Cancel lands after CONFIRMED but before the partner is recorded, so nobody releases that partner. Assignment and cancel both hold the order lock, and assignment re-checks the status inside it.",
          "**Refund before state change.** If you refund first and the transition then fails, the customer got money back for a delivered order. The transition is the gate; side effects happen after it succeeds.",
          "**Double charge on retry.** A mobile client retries `placeOrder` after a timeout. `putIfAbsent` on the client's request id lets only the first call create the order, and the same string is the gateway idempotency key. The map lives in memory, so a real service needs a unique constraint in its database.",
          "**Partner leak.** A cancel that forgets to release the partner permanently shrinks the pool. Release before the call that can fail (the refund), and remember a failed refund for retry.",
          "**Listener threads.** Observers run inline while the order lock is held, which keeps events in order but means a slow listener delays that order. Failures are caught. Production: publish events to a queue or executor."
        ] },
        { t: 'compare', title: 'Locking granularity', items: [
          { name: 'One lock per order (our Order.moveTo)', pros: ['Contention only between actors acting on the same order', 'Short critical sections'], cons: ['Invariants across orders or services are not covered; order and partner stay consistent only because the service holds the order lock while changing both'], useWhen: 'State transitions of an aggregate.' },
          { name: 'One lock for the partner pool', pros: ['Simple; pick and remove are atomic', 'Pool operations are microseconds'], cons: ['All assignments in a city serialise; at scale shard by zone or geohash'], useWhen: 'LLD scope and moderate load.' },
          { name: 'Global lock for the whole service', pros: ['Trivially correct'], cons: ['Kills throughput; unnecessary'], useWhen: 'Never beyond a toy.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The cross-object invariant', text: "Payment, order state and partner assignment are three systems; no single lock covers them. The honest answer is a **saga**-style sequence with compensations: charge, create order, reserve partner; on failure refund or release in reverse. See [[saga-pattern]]. In-process we get away with ordering the steps so the cheapest-to-undo happens last." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed.** Split into services: Catalog (restaurants and menus, read-heavy, cacheable with a CDN and [[caching-fundamentals]]), Order (owns order state, strongly consistent store, state transitions as conditional updates `WHERE status = ?`), Payment, Dispatch (partner locations in a geospatial index, see [[geospatial-indexing]]) and Notification. Order service publishes events (via an outbox) to a broker; Dispatch consumes `OrderConfirmed` and replies with `PartnerAssigned`. The place-order flow becomes an orchestrated saga ([[saga-pattern]]) with refund and release as compensations. Partner reservation uses an atomic compare-and-set on the partner record or a per-zone single-writer actor to avoid double assignment.",
          "**What if no partner is free?** The code queues the order and retries whenever a partner is released, and refuses PICKED_UP until one is assigned. In production also retry on a timer; widen the search radius; notify the customer after a timeout; auto-cancel and refund past a deadline.",
          "**What if the restaurant never confirms?** A timeout transitions PLACED to CANCELLED and refunds. Timeouts are events, not threads: store `confirmBy` and let a scheduler enforce it.",
          "**How do you compute the nearest partner efficiently at scale?** Geohash or quadtree index of free partners; query the cell and its neighbours; rank by road ETA rather than straight-line distance.",
          "**How would you apply two coupons?** `CompositeDiscount` applies strategies in a fixed order, or choose the best single coupon; define stacking rules explicitly because order changes the total.",
          "**Why store money in `long`?** Floating point cannot represent most decimal fractions exactly; sums drift by cents. Use integer minor units or `BigDecimal` with explicit rounding.",
          "**How would the customer track the order live?** A WebSocket or server-sent events channel subscribed to the order's status events, with partner location pushed at an interval ([[realtime-comms]])."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Scope', 'Models everything including ratings', 'States scope up front; builds the menu to cart to order to assignment spine and parks the rest'],
          ['State', 'String or enum status set anywhere', 'Transition table enforced inside the order under its own lock; side effects after the transition succeeds'],
          ['Rules that change', 'Coupon `if` chains', 'DiscountStrategy and AssignmentStrategy, injected; composite for stacking'],
          ['Money', '`double`', 'Integer minor units, snapshots of prices on the order'],
          ['Concurrency', 'Not discussed', 'Partner double-booking, cancel versus advance, double charge; lock granularity per order and per pool'],
          ['Failure handling', 'Happy path only', 'Payment failure, no partner, restaurant timeout, refund on cancel, saga framing'],
          ['Scale', 'Add more servers', 'Service split with outbox events, geospatial dispatch, conditional state updates']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Scope hard: menu, cart, priced order, state machine and partner assignment are the spine; ratings, search and maps are extensions.',
    'Reject illegal order transitions in one place: an enum transition table enforced inside Order.moveTo under the order lock.',
    'Orders snapshot lines and prices at purchase time; never reference live menu objects from history.',
    'Discounts and partner assignment are Strategies; payment is a port; status updates are Observers.',
    'Partner reservation must be one atomic pick-and-remove; cancel versus advance is decided by the order lock.',
    'Do side effects (refund, release) only after the state transition succeeds; across services this becomes a saga with compensations.',
    'Store money as integers in minor units and pass an idempotency key to the payment gateway.'
  ],
  interviewQuestions: [
    { q: 'Design the core of a food ordering system.', level: 'SDE-2', hint: 'State the spine you will model before drawing classes.', answer: ['Restaurant with menu, one-restaurant Cart, PricingCalculator with DiscountStrategy, Order with an enforced status machine.', 'PartnerPool with AssignmentStrategy, PaymentGateway port, OrderListener observers.', 'Call out concurrency: partner double-booking, cancel versus advance, idempotent charge.'] },
    { q: 'How do you stop an order from going from DELIVERED back to PREPARING, or being cancelled while being cooked?', level: 'SDE-2', hint: 'Where does the rule live?', answer: ['Transition table in OrderStatus.canMoveTo; Order.moveTo is the only mutator and is atomic.', 'The service performs refunds and releases only after moveTo succeeds.', 'In a database, use a conditional update (WHERE status = expected) for the same guarantee.'] },
    { q: 'Two customers order at the same moment and only one delivery partner is free. What happens?', level: 'SDE-2', hint: 'Check-then-act again.', answer: ['Pick-and-remove must be atomic under the pool lock, so exactly one reservation succeeds.', 'The loser stays CONFIRMED with no partner and is retried when a partner frees up or the search widens.', 'At scale, shard pools by zone and use compare-and-set on the partner record.'] }
  ],
  quiz: [
    { q: 'Your cancel method calls payments.refund first and then order.moveTo(CANCELLED), which throws because the order is already PREPARING. What is the outcome?', options: ['Nothing happened, the exception undoes the refund', 'The customer is refunded for an order that is still being cooked', 'The order is cancelled without a refund', 'The refund is retried automatically'], answer: 1, explain: 'Exceptions do not roll back external side effects. The state transition is the gate and must succeed first; only then run the refund and release the partner.' },
    { q: 'MenuItem is a mutable class and Order stores references to it. Next week the restaurant raises the price of a pizza. What goes wrong?', options: ['Nothing, the order is complete', 'The cart rejects the item', 'The partner is reassigned', 'Historical orders and invoices now show the new price'], answer: 3, explain: 'References to mutable objects let later edits rewrite history. Orders snapshot name and price as immutable values at purchase time.' },
    { q: 'Partner assignment does: Partner p = free.get(0); free.remove(p); in two steps without a lock. Two orders confirm simultaneously. Likely result?', options: ['Both orders get different partners', 'Both orders may get the same partner, double-booking them', 'Neither order gets a partner', 'The second call blocks forever'], answer: 1, explain: 'Both threads can read the same first element before either removes it. Pick and remove must be one atomic step (a lock or a single-writer queue).' },
    { q: 'What best justifies using an enum with a transition table instead of full State classes here?', options: ['State classes are slower', 'States carry no distinct behaviour, only legal successors, so a table is simpler', 'Enums are thread-safe by default', 'The State pattern cannot model cancellation'], answer: 1, explain: 'Use State classes when each state has its own behaviour (different actions, timers, UI). When all you need is which move is legal, a table is the smallest correct design; promote to classes later if behaviour diverges.' },
    { q: 'A mobile client times out on placeOrder and retries. Which combination prevents a double charge?', options: ['A larger HTTP timeout', 'Locking the cart object', 'A client-supplied request id deduplicated by the service, and an idempotency key on the gateway call', 'Charging after delivery'], answer: 2, explain: 'The service cannot tell a retry from a new request without an identifier. Dedupe by request id at the service and pass a stable key to the gateway so a repeated charge is recognised.' },
    { q: 'You compute a 10% discount as subtotal * 0.1 using double and sum thousands of orders for a daily report. What is the risk?', options: ['Accumulated rounding errors so totals differ from the ledger by cents', 'Overflow', 'Slower pricing', 'No risk because doubles are exact for decimals'], answer: 0, explain: 'Binary floating point cannot represent most decimal fractions exactly, so results drift and comparisons fail. Use integer minor units or BigDecimal with an explicit rounding mode.' }
  ],
  flashcards: [
    { front: 'Why one restaurant per cart?', back: 'Different restaurants mean different preparation, partners and fees; one cart maps to one order, which keeps pricing and state simple.' },
    { front: 'Where do legal order transitions live?', back: 'In OrderStatus.canMoveTo, enforced by the synchronized Order.moveTo, the only mutator of status.' },
    { front: 'State enum vs State pattern classes', back: 'Enum with a transition table when states differ only in allowed successors; State classes when each state has its own behaviour.' },
    { front: 'Why snapshot prices on the Order?', back: 'Later menu changes must not rewrite history, invoices or refunds.' },
    { front: 'How to prevent a partner being double-assigned?', back: 'Pick and remove from the free list atomically (lock or single writer); at scale use compare-and-set per partner or per-zone dispatch.' },
    { front: 'Order of effects on cancel', back: 'Transition first; only if it succeeds refund payment and release the partner.' },
    { front: 'How is place-order a saga across services?', back: 'Charge, create order, reserve partner, each with a compensation (refund, cancel, release) run in reverse on failure.' },
    { front: 'How should money be stored?', back: 'As integers in minor units (paise, cents) or BigDecimal; never float or double.' }
  ],
  resources: [
    { title: 'State pattern', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring.Guru', why: 'Shows when a state machine deserves its own classes and how that differs from a transition table.', free: true },
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'The model for pluggable discounts and partner assignment rules.', free: true },
    { title: 'Observer pattern', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring.Guru', why: 'How status events fan out to customer app, restaurant app and analytics.', free: true },
  ],
  sources: [
    { title: 'Java Language Specification 17, chapter 17 (Threads and Locks)', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'synchronized gives mutual exclusion and visibility; deadlock is not prevented by the language, so order locks are never nested.' },
    { title: 'Java SE 17 API: ConcurrentHashMap', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'putIfAbsent is atomic (used for request dedupe) and computeIfAbsent functions should be short, so the charge is not made inside one.' },
    { title: 'Stripe API: Idempotent requests', url: 'https://docs.stripe.com/api/idempotent_requests', supports: 'A client-generated idempotency key lets a payment request be retried safely; reuse with different parameters is rejected.' },
    { title: 'Oracle Java Tutorials: Primitive Data Types', url: 'https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html', supports: 'float and double should not be used for currency.' }
  ],
  checked: '2026-12-13'
});
