import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

/** Reference solution. Lock order is always customer account -> stock; stock never takes an account lock. */
class BnplImpl implements BnplSystem {
    private record ProductInfo(String id, String name, long price) {}

    private static final class Stock {
        private int quantity;
        Stock(int quantity) { this.quantity = quantity; }
        synchronized void reserve(int n, String name) {
            if (quantity < n) throw new OutOfStockException("Out of stock: " + name);
            quantity -= n;
        }
        synchronized int quantity() { return quantity; }
    }

    private static final class OrderState {
        final String id, productId;
        final int quantity;
        final long total;
        final List<Instalment> plan;
        final long[] paid;
        OrderState(String id, String productId, int quantity, long total, List<Instalment> plan) {
            this.id = id; this.productId = productId; this.quantity = quantity; this.total = total;
            this.plan = plan; this.paid = new long[plan.size()];
        }
        long outstanding() {
            long sum = 0;
            for (int i = 0; i < paid.length; i++) sum += plan.get(i).amount() - paid[i];
            return sum;
        }
    }

    private static final class Account {
        final String id;
        final long limit;
        final ReentrantLock lock = new ReentrantLock();
        boolean blacklisted;
        final Map<String, OrderState> orders = new LinkedHashMap<>();
        final Map<String, Receipt> receipts = new LinkedHashMap<>();
        Account(String id, long limit) { this.id = id; this.limit = limit; }
        long used() { return orders.values().stream().mapToLong(OrderState::outstanding).sum(); }
    }

    private static final class FixedPlan implements InstalmentPlan {
        private final String name;
        private final int parts, intervalDays;
        FixedPlan(String name, int parts, int intervalDays) { this.name = name; this.parts = parts; this.intervalDays = intervalDays; }
        public String name() { return name; }
        public List<Instalment> split(long total, LocalDate start) {
            long base = total / parts, remainder = total % parts;
            List<Instalment> list = new ArrayList<>();
            for (int i = 0; i < parts; i++) {
                list.add(new Instalment(i + 1, base + (i < remainder ? 1 : 0), start.plusDays((long) intervalDays * (i + 1))));
            }
            return list;
        }
    }

    private final Clock clock;
    private final Map<String, String> merchants = new ConcurrentHashMap<>();
    private final Map<String, ProductInfo> products = new ConcurrentHashMap<>();
    private final Map<String, Stock> stocks = new ConcurrentHashMap<>();
    private final Map<String, Account> accounts = new ConcurrentHashMap<>();
    private final Map<String, InstalmentPlan> plans = new ConcurrentHashMap<>();
    private final AtomicLong orderSeq = new AtomicLong();

    BnplImpl(Clock clock) {
        this.clock = clock;
        registerPlan(new FixedPlan("PAY_IN_3", 3, 30));
        registerPlan(new FixedPlan("PAY_IN_2", 2, 15));
    }

    private Account account(String id) {
        Account a = accounts.get(id);
        if (a == null) throw new NotFoundException("customer " + id);
        return a;
    }

    public void addMerchant(String merchantId, String name) { merchants.put(merchantId, name); }

    public void addProduct(String productId, String merchantId, String name, long price, int stock) {
        if (!merchants.containsKey(merchantId)) throw new NotFoundException("merchant " + merchantId);
        if (price <= 0 || stock < 0) throw new IllegalArgumentException("price must be > 0 and stock >= 0");
        products.put(productId, new ProductInfo(productId, name, price));
        stocks.put(productId, new Stock(stock));
    }

    public void addCustomer(String customerId, String name, long creditLimit) {
        if (creditLimit < 0) throw new IllegalArgumentException("credit limit must be >= 0");
        accounts.put(customerId, new Account(customerId, creditLimit));
    }

    public void setBlacklisted(String customerId, boolean blacklisted) {
        Account a = account(customerId);
        a.lock.lock();
        try { a.blacklisted = blacklisted; } finally { a.lock.unlock(); }
    }

    public void registerPlan(InstalmentPlan plan) { plans.put(plan.name(), plan); }

    public OrderView buy(String customerId, String productId, int quantity, String planName) {
        if (quantity < 1) throw new IllegalArgumentException("quantity must be >= 1");
        Account a = account(customerId);
        ProductInfo p = products.get(productId);
        if (p == null) throw new NotFoundException("product " + productId);
        InstalmentPlan plan = plans.get(planName);
        if (plan == null) throw new NotFoundException("plan " + planName);
        long total = Math.multiplyExact(p.price(), (long) quantity);
        a.lock.lock();
        try {
            if (a.blacklisted) throw new CustomerBlacklistedException(customerId);
            long available = a.limit - a.used();
            if (total > available) throw new InsufficientCreditException("needs " + total + ", available " + available);
            stocks.get(productId).reserve(quantity, p.name()); // throws before anything is changed
            OrderState o = new OrderState("O" + orderSeq.incrementAndGet(), productId, quantity, total,
                    plan.split(total, LocalDate.now(clock)));
            a.orders.put(o.id, o);
            return view(a, o);
        } finally {
            a.lock.unlock();
        }
    }

    public Receipt repay(String customerId, String orderId, long amount, String idempotencyKey) {
        if (amount <= 0) throw new InvalidRepaymentException("amount must be positive");
        Account a = account(customerId);
        a.lock.lock();
        try {
            Receipt previous = a.receipts.get(idempotencyKey);
            if (previous != null) return previous;
            OrderState o = a.orders.get(orderId);
            if (o == null) throw new NotFoundException("order " + orderId);
            if (amount > o.outstanding()) throw new InvalidRepaymentException("exceeds outstanding " + o.outstanding());
            long left = amount;
            for (int i = 0; i < o.paid.length && left > 0; i++) {
                long pay = Math.min(left, o.plan.get(i).amount() - o.paid[i]);
                o.paid[i] += pay;
                left -= pay;
            }
            Receipt r = new Receipt(idempotencyKey, orderId, amount);
            a.receipts.put(idempotencyKey, r);
            return r;
        } finally {
            a.lock.unlock();
        }
    }

    public long totalDue(String customerId) {
        Account a = account(customerId);
        a.lock.lock();
        try { return a.used(); } finally { a.lock.unlock(); }
    }

    public long overdue(String customerId) {
        Account a = account(customerId);
        LocalDate today = LocalDate.now(clock);
        a.lock.lock();
        try {
            long sum = 0;
            for (OrderState o : a.orders.values())
                for (int i = 0; i < o.paid.length; i++)
                    if (o.plan.get(i).dueDate().isBefore(today)) sum += o.plan.get(i).amount() - o.paid[i];
            return sum;
        } finally { a.lock.unlock(); }
    }

    public long availableCredit(String customerId) {
        Account a = account(customerId);
        a.lock.lock();
        try { return a.limit - a.used(); } finally { a.lock.unlock(); }
    }

    public int stock(String productId) {
        Stock s = stocks.get(productId);
        if (s == null) throw new NotFoundException("product " + productId);
        return s.quantity();
    }

    public OrderView order(String customerId, String orderId) {
        Account a = account(customerId);
        a.lock.lock();
        try {
            OrderState o = a.orders.get(orderId);
            if (o == null) throw new NotFoundException("order " + orderId);
            return view(a, o);
        } finally { a.lock.unlock(); }
    }

    private OrderView view(Account a, OrderState o) {
        List<InstalmentView> list = new ArrayList<>();
        for (int i = 0; i < o.paid.length; i++) {
            Instalment in = o.plan.get(i);
            list.add(new InstalmentView(in.number(), in.amount(), o.paid[i], in.dueDate()));
        }
        return new OrderView(o.id, a.id, o.productId, o.quantity, o.total, List.copyOf(list));
    }
}
