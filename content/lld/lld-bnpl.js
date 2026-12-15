SDH.addTopic({
  id: 'lld-bnpl',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Buy Now Pay Later',
  subtitle: 'A credit limit, an inventory count and a repayment ledger, all of which must stay correct when many threads touch them at once.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'bnpl', 'strategy-pattern', 'concurrency', 'money', 'idempotency', 'java'],
  prereqs: ['oop-principles', 'concurrency-basics', 'lld-interview-framework'],
  related: ['lld-splitwise', 'lld-bookmyshow', 'idempotency-exactly-once', 'isolation-levels-mvcc', 'patterns-behavioral', 'uml-and-modeling', 'solid'],
  summary: 'Design an in-memory Buy Now Pay Later service: merchants with stock, customers with credit limits, orders split into instalments, dues and repayments. The hard parts are not the classes. They are keeping the credit check and the stock decrement atomic under concurrency, handling money without rounding bugs, making repayment safe to retry, and adding a new instalment plan without editing existing code.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Buy Now Pay Later (BNPL) lets a customer take a product today and pay for it over several instalments. A lender grants each customer a **credit limit**. Buying something uses part of that limit, and repaying gives it back. The merchant is paid by the lender up front, so the lender carries the risk, which is why the limit check must never be wrong." },
        { t: 'p', text: "You are asked to build the core in memory: a merchant catalogue with inventory, customers with credit limits, orders paid in instalments, a view of what a customer owes, and repayments. There is no payment gateway and no database. What the interviewer is really testing is whether you notice that three separate facts (remaining stock, remaining credit, and the repayment ledger) change together and each can be corrupted by two requests arriving at the same moment." },
        { t: 'callout', kind: 'interview', title: 'How to open', text: "Say the invariants before you draw anything: stock never goes below zero, a customer's used credit never exceeds the limit, the instalments of an order always add up to its total, and a repayment applied twice is a bug. Every design choice below exists to protect one of those four sentences." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Does the customer pay anything at purchase time? (No, unless an instalment plan says so. A plan can make the first instalment due immediately.)",
          "Is the credit limit consumed by the order total, and released as principal is repaid? (Yes. There are no interest or late fees in the base design; they are a follow-up.)",
          "Can one order contain several products? (One product and a quantity per order, to keep the focus. A multi-line cart is an extension covered below.)",
          "Which instalment plans exist? (Equal parts at a fixed interval to begin with. New plans must be addable at runtime.)",
          "What may a customer repay: a whole order, part of it, a specific instalment? (Any positive amount up to the order's outstanding balance, applied to the oldest unpaid instalment first.)",
          "What happens to a blacklisted customer? (Cannot place new orders. Must still be able to repay, otherwise you trap them in debt.)",
          "Is this single-process or distributed? (Single process now. The path to a database is a follow-up.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Admin adds merchants and products with a price and a stock count; admin registers customers with a credit limit; admin can blacklist and un-blacklist a customer.",
          "A customer buys a quantity of a product choosing an instalment plan. The order is accepted only if stock and available credit both allow it.",
          "The order total is split into instalments with due dates according to the plan.",
          "A customer can ask for total dues and for the overdue amount.",
          "A customer can repay against an order. The same repayment request sent twice has the effect of one.",
          "Domain failures are reported with specific exception types."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Correct money:** no rounding drift; instalments sum to the total to the last minor unit.",
          "**Concurrency-safe:** two simultaneous purchases can neither oversell stock nor overspend credit.",
          "**Atomic purchase:** a purchase that fails halfway leaves stock and credit exactly as they were.",
          "**Extensible:** new instalment plans without editing existing classes.",
          "**Testable:** time comes from an injected `Clock`, so overdue logic can be tested without waiting."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Real payment collection, interest and late fees, credit scoring, refunds and returns, multi-currency, notifications, and a UI. Several of these appear as follow-ups with a sketch of how they would slot in." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Merchant', '`record Merchant(id, name)`', 'Immutable catalogue data.'],
          ['Product', '`record Product(id, merchantId, name, price)`', 'Immutable. Price is a `long` in minor units. Stock is deliberately NOT here: stock changes, a product definition does not.'],
          ['Stock of a product', '`class Inventory`', 'The one mutable counter per product, with its own tiny lock.'],
          ['Customer with a limit', '`class Customer`', 'Owns the credit limit, the amount used, the blacklist flag, its orders and its repayment receipts, plus the lock that guards all of them.'],
          ['Order', '`class Order`', 'Customer, product, quantity, total and a list of instalments.'],
          ['Instalment', '`class Instalment`', 'Amount, due date and how much of it has been paid.'],
          ['Pay in parts', '`interface InstalmentPlan`', 'How a total is cut up is a policy with several implementations: Strategy.'],
          ['Repay', '`BnplService.repay` + `Receipt`', 'A receipt stored under an idempotency key is how a retry is recognised.'],
          ['Failures', '`BnplException` and subclasses', 'Callers can catch one base type or react to a specific cause.']
        ], caption: 'Product versus Inventory is the key split: immutable definition on one side, a guarded counter on the other.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`BnplService` **has many** `Merchant`, `Product`, `Inventory` and `Customer`, and **uses** a `PlanRegistry` and a `Clock`.",
          "`Customer` **has many** `Order`; `Order` **has many** `Instalment` and **refers to** one `Product`.",
          "`PlanRegistry` **maps** a plan name to an `InstalmentPlan` implementation; `Order` creation asks the chosen plan to split the total."
        ] },
        { t: 'callout', kind: 'tip', title: 'Where the lock lives', text: "Put the lock inside the object that owns the invariant. The credit invariant belongs to one customer, so the lock is a field of `Customer`. Stock belongs to one product, so `Inventory` guards itself. A single global lock would be correct but would make every customer wait for every other customer." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Structure: the service coordinates; the customer guards credit; the plan is the swappable policy.',
          nodes: [
            { id: 'svc', label: 'BnplService', kind: 'service', sub: 'buy, repay, dues, blacklist' },
            { id: 'reg', label: 'PlanRegistry', kind: 'service', sub: 'name -> plan' },
            { id: 'plan', label: 'InstalmentPlan', kind: 'external', sub: 'interface' },
            { id: 'eq', label: 'EqualInstalmentPlan', kind: 'service' },
            { id: 'half', label: 'HalfNowPlan', kind: 'service', sub: 'added later' },
            { id: 'cust', label: 'Customer', kind: 'db', sub: 'limit, used, lock' },
            { id: 'ord', label: 'Order', kind: 'db' },
            { id: 'ins', label: 'Instalment', kind: 'db' },
            { id: 'prod', label: 'Product', kind: 'db', sub: 'immutable' },
            { id: 'inv', label: 'Inventory', kind: 'db', sub: 'stock, own lock' }
          ],
          edges: [
            { from: 'svc', to: 'reg', label: 'looks up plan' },
            { from: 'reg', to: 'plan', label: 'holds' },
            { from: 'eq', to: 'plan', label: 'implements', dashed: true },
            { from: 'half', to: 'plan', label: 'implements', dashed: true },
            { from: 'svc', to: 'cust', label: 'has-many' },
            { from: 'cust', to: 'ord', label: 'has-many' },
            { from: 'ord', to: 'ins', label: 'has-many' },
            { from: 'ord', to: 'prod', label: 'refers to' },
            { from: 'svc', to: 'inv', label: 'one per product' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Life of one instalment: it only moves forward, and overdue is a function of the date, not a stored state.',
          nodes: [
            { id: 'created', label: 'Unpaid', kind: 'service', sub: 'paid = 0' },
            { id: 'part', label: 'Partly paid', kind: 'service', sub: '0 < paid < amount' },
            { id: 'done', label: 'Settled', kind: 'service', sub: 'paid = amount' }
          ],
          edges: [
            { from: 'created', to: 'part', label: 'partial repayment' },
            { from: 'created', to: 'done', label: 'full repayment' },
            { from: 'part', to: 'done', label: 'rest repaid' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Strategy: `InstalmentPlan`', "How a total becomes instalments (count, spacing, front-loading) varies by product, merchant or promotion. The service calls `plan.split(total, start)` and does not care which plan it got.", "An `if (plan == \"3x30\") ... else if (...)` chain inside `buy`: every new plan edits tested code and risks the others."],
          ['Registry (lookup by name)', "Lets a plan be added at runtime with `register`. The next `buy` that names it finds it.", "A hard-coded enum of plans: adding one means editing and redeploying the enum."],
          ['Immutable value objects', "`Product`, `Merchant` and `Receipt` are records. They can be shared across threads without locks.", "Mutable beans with setters: you would need to reason about who changes price while an order is being priced."],
          ['Lock per aggregate', "A customer's credit, orders and receipts change together, so one `ReentrantLock` guards that group. Inventory guards itself.", "One global lock (correct but slow), or atomic counters per field (cannot make two fields change together)."],
          ['Exception hierarchy', "`BnplException` base with `OutOfStockException`, `InsufficientCreditException` and others lets an API layer map each to an HTTP status.", "Returning `false` or error codes: callers forget to check, and the reason is lost."],
          ['Injected `Clock`', "Due dates and overdue amounts depend on today. A test can move time.", "Calling `LocalDate.now()` directly: untestable without sleeping."]
        ], caption: 'Strategy and the alternatives are covered in [[patterns-behavioral]]; the open/closed reasoning is in [[solid]].' }
      ]
    },
    {
      id: 'money',
      title: 'Money handling: integer minor units, not double',
      blocks: [
        { t: 'p', text: "Every amount in this design is a `long` count of the smallest currency unit (paise or cents). A price of 100.00 is stored as `10000`. Binary floating point (`double`) cannot represent most decimal fractions exactly, so sums drift: adding ten amounts of 0.10 does not give exactly 1.00. In a ledger that drift becomes a customer who owes 0.00000001 forever." },
        { t: 'p', text: "The other defensible choice is `BigDecimal`, which the [Java SE 17 API](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html) describes as immutable, arbitrary-precision signed decimal numbers with an integer scale. It is the right tool when you must support several currencies with different decimal places, or do percentage maths such as interest, because you choose a rounding mode explicitly. Its cost is verbosity and allocation. For a single-currency core, `long` minor units are faster, trivially comparable and impossible to round by accident." },
        { t: 'h', text: 'Splitting without losing a unit' },
        { t: 'p', text: "Dividing 10000 into 3 instalments gives 3333 with 1 left over. Truncating three times creates 9999 and loses a unit. The plan instead computes `base = total / parts` and `remainder = total % parts` and gives one extra minor unit to each of the first `remainder` instalments. Instalments are 3334, 3333, 3333, and they sum to exactly 10000. The test in the reference code asserts this." },
        { t: 'callout', kind: 'warn', title: 'Overflow is real with longs', text: "`price * quantity` can overflow a `long` for absurd inputs. `Math.multiplyExact` throws an `ArithmeticException` instead of silently wrapping to a negative total that would pass the credit check." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "The code below compiles and runs as one file. The last block is a demo `main` that exercises every flow, including three concurrency cases. Read it in three passes: model and exceptions, then strategies and the service, then the demo." },
        { t: 'code', lang: 'java', caption: '1. Exceptions, model and the per-customer lock',
          code: `import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

/** Custom exceptions: one base type so callers can catch "any BNPL failure", subclasses for precise handling. */
class BnplException extends RuntimeException {
    BnplException(String message) { super(message); }
}
class NotFoundException extends BnplException {
    NotFoundException(String what) { super("Not found: " + what); }
}
class OutOfStockException extends BnplException {
    OutOfStockException(String product) { super("Out of stock: " + product); }
}
class InsufficientCreditException extends BnplException {
    InsufficientCreditException(long needed, long available) {
        super("Needs " + needed + " but only " + available + " credit is available");
    }
}
class CustomerBlacklistedException extends BnplException {
    CustomerBlacklistedException(String customerId) { super("Customer is blacklisted: " + customerId); }
}
class InvalidRepaymentException extends BnplException {
    InvalidRepaymentException(String message) { super(message); }
}

/** All money is a long count of minor units (paise or cents). No floating point anywhere. */
record Product(String id, String merchantId, String name, long price) {}

record Merchant(String id, String name) {}

/** Stock for one product. Its own small lock, never held while another lock is requested. */
class Inventory {
    private int quantity;

    Inventory(int quantity) { this.quantity = quantity; }

    synchronized void reserve(int n, String productName) {
        if (quantity < n) throw new OutOfStockException(productName);
        quantity -= n;
    }

    synchronized void release(int n) { quantity += n; }
    synchronized int quantity() { return quantity; }
}

class Instalment {
    final int number;
    final long amount;
    final LocalDate dueDate;
    long paid; // guarded by the owning customer's lock

    Instalment(int number, long amount, LocalDate dueDate) {
        this.number = number;
        this.amount = amount;
        this.dueDate = dueDate;
    }

    long outstanding() { return amount - paid; }
}

class Order {
    final String id;
    final String customerId;
    final Product product;
    final int quantity;
    final long total;
    final List<Instalment> instalments;

    Order(String id, String customerId, Product product, int quantity, long total, List<Instalment> instalments) {
        this.id = id;
        this.customerId = customerId;
        this.product = product;
        this.quantity = quantity;
        this.total = total;
        this.instalments = instalments;
    }

    long outstanding() { return instalments.stream().mapToLong(Instalment::outstanding).sum(); }
}

/** Receipt stored under the idempotency key so a retried repayment returns the same answer. */
record Receipt(String key, String orderId, long applied) {}

/**
 * One customer account. Every read-modify-write of credit, dues and repayments takes this lock,
 * which makes "check the limit, then deduct" a single atomic step per customer.
 */
class Customer {
    final String id;
    final String name;
    final ReentrantLock lock = new ReentrantLock();
    private final long creditLimit;
    private long used;                   // sum of outstanding principal across all orders
    private boolean blacklisted;
    private final Map<String, Order> orders = new ConcurrentHashMap<>();
    private final Map<String, Receipt> receipts = new ConcurrentHashMap<>();

    Customer(String id, String name, long creditLimit) {
        this.id = id;
        this.name = name;
        this.creditLimit = creditLimit;
    }

    long creditLimit() { return creditLimit; }
    long available() { return creditLimit - used; }
    long used() { return used; }
    boolean blacklisted() { return blacklisted; }
    void setBlacklisted(boolean value) { blacklisted = value; }
    void addUsed(long delta) { used += delta; }
    Map<String, Order> orders() { return orders; }
    Map<String, Receipt> receipts() { return receipts; }
}` },
        { t: 'code', lang: 'java', caption: '2. Instalment strategies, registry and the service',
          code: `/** Strategy: how a total is cut into instalments. New plans are new classes; nothing existing changes. */
interface InstalmentPlan {
    String name();
    List<Instalment> split(long total, LocalDate start);
}

/** n equal parts every 'intervalDays'. The remainder of an uneven split goes to the earliest instalments. */
class EqualInstalmentPlan implements InstalmentPlan {
    private final int parts;
    private final int intervalDays;

    EqualInstalmentPlan(int parts, int intervalDays) {
        if (parts < 1) throw new IllegalArgumentException("parts must be >= 1");
        this.parts = parts;
        this.intervalDays = intervalDays;
    }

    public String name() { return parts + "x" + intervalDays + "d"; }

    public List<Instalment> split(long total, LocalDate start) {
        long base = total / parts;
        long remainder = total % parts;
        List<Instalment> list = new ArrayList<>();
        for (int i = 0; i < parts; i++) {
            long amount = base + (i < remainder ? 1 : 0); // sums back to total exactly
            list.add(new Instalment(i + 1, amount, start.plusDays((long) intervalDays * (i + 1))));
        }
        return list;
    }
}

/** Added "live" in the demo: 50 percent now, the rest in one later payment. Zero edits to older classes. */
class HalfNowPlan implements InstalmentPlan {
    public String name() { return "half-now"; }

    public List<Instalment> split(long total, LocalDate start) {
        long first = total / 2 + total % 2;
        return List.of(new Instalment(1, first, start), new Instalment(2, total - first, start.plusDays(30)));
    }
}

/** Registry: plans are looked up by name at order time, so registering one makes it available instantly. */
class PlanRegistry {
    private final Map<String, InstalmentPlan> plans = new ConcurrentHashMap<>();

    void register(InstalmentPlan plan) { plans.put(plan.name(), plan); }

    InstalmentPlan get(String name) {
        InstalmentPlan plan = plans.get(name);
        if (plan == null) throw new NotFoundException("instalment plan " + name);
        return plan;
    }
}

class BnplService {
    private final Map<String, Merchant> merchants = new ConcurrentHashMap<>();
    private final Map<String, Product> products = new ConcurrentHashMap<>();
    private final Map<String, Inventory> inventory = new ConcurrentHashMap<>();
    private final Map<String, Customer> customers = new ConcurrentHashMap<>();
    private final PlanRegistry plans;
    private final Clock clock;
    private final AtomicLong orderSeq = new AtomicLong();

    BnplService(PlanRegistry plans, Clock clock) {
        this.plans = plans;
        this.clock = clock;
    }

    // ---- catalogue and customer admin ----
    void addMerchant(Merchant m) { merchants.put(m.id(), m); }

    void addProduct(Product p, int stock) {
        if (!merchants.containsKey(p.merchantId())) throw new NotFoundException("merchant " + p.merchantId());
        if (p.price() <= 0 || stock < 0) throw new IllegalArgumentException("price must be > 0 and stock >= 0");
        products.put(p.id(), p);
        inventory.put(p.id(), new Inventory(stock));
    }

    void addCustomer(Customer c) { customers.put(c.id, c); }

    int stock(String productId) { return inventory.get(productId).quantity(); }

    Customer customer(String id) {
        Customer c = customers.get(id);
        if (c == null) throw new NotFoundException("customer " + id);
        return c;
    }

    void blacklist(String customerId, boolean value) {
        Customer c = customer(customerId);
        c.lock.lock();
        try { c.setBlacklisted(value); } finally { c.lock.unlock(); }
    }

    // ---- buy ----
    Order buy(String customerId, String productId, int qty, String planName) {
        if (qty < 1) throw new IllegalArgumentException("qty must be >= 1");
        Customer c = customer(customerId);
        Product p = products.get(productId);
        if (p == null) throw new NotFoundException("product " + productId);
        InstalmentPlan plan = plans.get(planName);
        long total = Math.multiplyExact(p.price(), (long) qty); // throws instead of silently overflowing

        c.lock.lock(); // lock order is always customer -> inventory; inventory never takes a customer lock
        try {
            if (c.blacklisted()) throw new CustomerBlacklistedException(c.id);
            if (c.available() < total) throw new InsufficientCreditException(total, c.available());
            inventory.get(productId).reserve(qty, p.name()); // may throw: nothing has been changed yet
            c.addUsed(total);
            Order order = new Order("O" + orderSeq.incrementAndGet(), c.id, p, qty, total,
                    plan.split(total, LocalDate.now(clock)));
            c.orders().put(order.id, order);
            return order;
        } finally {
            c.lock.unlock();
        }
    }

    // ---- dues and repayment ----
    long totalDue(String customerId) {
        Customer c = customer(customerId);
        c.lock.lock();
        try { return c.orders().values().stream().mapToLong(Order::outstanding).sum(); }
        finally { c.lock.unlock(); }
    }

    long overdue(String customerId) {
        Customer c = customer(customerId);
        LocalDate today = LocalDate.now(clock);
        c.lock.lock();
        try {
            return c.orders().values().stream().flatMap(o -> o.instalments.stream())
                    .filter(i -> i.dueDate.isBefore(today)).mapToLong(Instalment::outstanding).sum();
        } finally { c.lock.unlock(); }
    }

    /** Applies money to the order's oldest unpaid instalments. Safe to retry with the same key. */
    Receipt repay(String customerId, String orderId, long amount, String idempotencyKey) {
        if (amount <= 0) throw new InvalidRepaymentException("amount must be positive");
        Customer c = customer(customerId);
        c.lock.lock();
        try {
            Receipt previous = c.receipts().get(idempotencyKey);
            if (previous != null) return previous; // duplicate delivery: same receipt, no second charge
            Order order = c.orders().get(orderId);
            if (order == null) throw new NotFoundException("order " + orderId);
            if (amount > order.outstanding()) {
                throw new InvalidRepaymentException("amount " + amount + " exceeds outstanding " + order.outstanding());
            }
            long left = amount;
            for (Instalment i : order.instalments) {
                long pay = Math.min(left, i.outstanding());
                i.paid += pay;
                left -= pay;
                if (left == 0) break;
            }
            c.addUsed(-amount); // credit is released as principal is repaid
            Receipt receipt = new Receipt(idempotencyKey, orderId, amount);
            c.receipts().put(idempotencyKey, receipt);
            return receipt;
        } finally {
            c.lock.unlock();
        }
    }
}` },
        { t: 'code', lang: 'java', caption: '3. Demo: every flow plus the concurrency cases',
          code: `/** Test clock whose time can be moved forward. */
class MutableClock extends Clock {
    private volatile java.time.Instant now;
    MutableClock(java.time.Instant start) { now = start; }
    void advanceDays(long days) { now = now.plus(java.time.Duration.ofDays(days)); }
    public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
    public Clock withZone(java.time.ZoneId zone) { return this; }
    public java.time.Instant instant() { return now; }
}

public class Main {
    static void check(boolean cond, String msg) {
        if (!cond) throw new AssertionError(msg);
        System.out.println("ok   " + msg);
    }

    public static void main(String[] args) throws Exception {
        MutableClock clock = new MutableClock(java.time.Instant.parse("2026-01-01T00:00:00Z"));
        PlanRegistry plans = new PlanRegistry();
        plans.register(new EqualInstalmentPlan(3, 30));
        BnplService svc = new BnplService(plans, clock);
        svc.addMerchant(new Merchant("M1", "Gadget Hub"));
        svc.addProduct(new Product("P1", "M1", "Headphones", 100_00), 1);   // 100.00, one unit
        svc.addProduct(new Product("P2", "M1", "Cable", 10_01), 100);      // 10.01
        svc.addCustomer(new Customer("C1", "Asha", 500_00));
        svc.addCustomer(new Customer("C2", "Ben", 500_00));
        svc.addCustomer(new Customer("C3", "Cy", 30_00));

        // 1. buy, uneven split: 100.00 / 3 leaves 1 minor unit for the first instalment
        Order o1 = svc.buy("C1", "P1", 1, "3x30d");
        check(o1.instalments.stream().map(i -> i.amount).toList().equals(List.of(33_34L, 33_33L, 33_33L)), "remainder goes to first instalment");
        check(svc.customer("C1").available() == 400_00, "credit reduced by total");

        // 2. out of stock (last unit sold), and credit untouched
        try { svc.buy("C2", "P1", 1, "3x30d"); check(false, "should fail"); }
        catch (OutOfStockException e) { check(svc.customer("C2").available() == 500_00, "failed buy leaves credit unchanged"); }

        // 3. insufficient credit
        try { svc.buy("C3", "P2", 4, "3x30d"); check(false, "should fail"); }
        catch (InsufficientCreditException e) { check(svc.stock("P2") == 100, "credit failure leaves stock unchanged"); }

        // 4. repayment, idempotent
        Receipt r1 = svc.repay("C1", o1.id, 40_00, "pay-1");
        Receipt r2 = svc.repay("C1", o1.id, 40_00, "pay-1");
        check(r1 == r2 && svc.totalDue("C1") == 60_00, "retry with same key applies once");
        check(svc.customer("C1").available() == 440_00, "credit released after repayment");
        try { svc.repay("C1", o1.id, 70_00, "pay-2"); check(false, "should fail"); }
        catch (InvalidRepaymentException e) { check(true, "overpayment rejected: " + e.getMessage()); }

        // 5. overdue after time passes
        check(svc.overdue("C1") == 0, "nothing overdue on day 0");
        clock.advanceDays(65);
        check(svc.overdue("C1") == 26_67, "unpaid part of instalments due by day 60 is overdue");

        // 6. blacklist blocks buying but not repaying
        svc.blacklist("C1", true);
        try { svc.buy("C1", "P2", 1, "3x30d"); check(false, "should fail"); }
        catch (CustomerBlacklistedException e) { check(true, "blacklisted customer cannot buy"); }
        svc.repay("C1", o1.id, 60_00, "pay-3");
        check(svc.totalDue("C1") == 0, "blacklisted customer can still repay");

        // 7. new plan registered live
        plans.register(new HalfNowPlan());
        Order o2 = svc.buy("C2", "P2", 3, "half-now");
        check(o2.total == 30_03 && o2.instalments.get(0).amount == 15_02, "half-now plan used without touching old classes");

        // 8. concurrency: two threads, last unit
        svc.addProduct(new Product("P3", "M1", "Charger", 20_00), 1);
        svc.addCustomer(new Customer("C4", "Dee", 1000_00));
        svc.addCustomer(new Customer("C5", "Eli", 1000_00));
        check(raceForLastUnit(svc, "C4", "C5") == 1, "exactly one of two threads gets the last unit");
        check(svc.stock("P3") == 0, "stock is zero, never negative");

        // 9. concurrency: credit allows only 3 of 10 simultaneous 10.00 purchases
        svc.addProduct(new Product("P4", "M1", "Case", 10_00), 100);
        svc.addCustomer(new Customer("C6", "Fay", 30_00));
        java.util.concurrent.atomic.AtomicInteger success = new java.util.concurrent.atomic.AtomicInteger();
        List<Thread> ts = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            Thread t = new Thread(() -> {
                try { svc.buy("C6", "P4", 1, "3x30d"); success.incrementAndGet(); } catch (InsufficientCreditException ignored) {}
            });
            ts.add(t);
            t.start();
        }
        for (Thread t : ts) t.join();
        check(success.get() == 3 && svc.customer("C6").available() == 0 && svc.stock("P4") == 97, "credit limit never exceeded under 10 threads");

        // 10. concurrency: same repayment key delivered by 8 threads
        Order o3 = svc.buy("C5", "P2", 10, "3x30d"); // 100.10
        List<Thread> rs = new ArrayList<>();
        for (int i = 0; i < 8; i++) { Thread t = new Thread(() -> svc.repay("C5", o3.id, 50_00, "dup-key")); rs.add(t); t.start(); }
        for (Thread t : rs) t.join();
        check(o3.outstanding() == 100_10 - 50_00, "duplicate repayment applied exactly once");
        System.out.println("ALL OK");
    }

    static int raceForLastUnit(BnplService svc, String a, String b) throws Exception {
        java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger wins = new java.util.concurrent.atomic.AtomicInteger();
        List<Thread> ts = new ArrayList<>();
        for (String id : List.of(a, b)) {
            Thread t = new Thread(() -> {
                try { go.await(); svc.buy(id, "P3", 1, "3x30d"); wins.incrementAndGet(); }
                catch (OutOfStockException e) { System.out.println(id + " lost the race: " + e.getMessage()); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            });
            ts.add(t);
            t.start();
        }
        go.countDown();
        for (Thread t : ts) t.join();
        return wins.get();
    }
}` },
        { t: 'callout', kind: 'note', title: 'What the run proves', text: "The demo prints one line per assertion and ends with ALL OK. The three thread tests are: two threads buying the last unit (exactly one wins and stock is zero, not negative), ten threads buying against a limit that affords three (exactly three succeed and available credit is exactly zero), and eight threads sending the same repayment key (applied once)." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Buying with instalments. The customer lock is held across the credit check, the stock reservation and the credit deduction.',
          actors: [
            { id: 'cl', label: 'Caller' },
            { id: 'svc', label: 'BnplService' },
            { id: 'cu', label: 'Customer' },
            { id: 'inv', label: 'Inventory' },
            { id: 'pl', label: 'InstalmentPlan' }
          ],
          steps: [
            { from: 'cl', to: 'svc', text: 'buy(C1, P1, 1, "3x30d")' },
            { from: 'svc', to: 'svc', text: 'lookup product, plan; total = price x qty', note: 'multiplyExact guards overflow' },
            { from: 'svc', to: 'cu', text: 'lock()' },
            { from: 'svc', to: 'cu', text: 'blacklisted? available >= total?', note: 'throws before anything changes' },
            { from: 'svc', to: 'inv', text: 'reserve(qty)', note: 'throws OutOfStockException if short' },
            { from: 'svc', to: 'cu', text: 'used += total' },
            { from: 'svc', to: 'pl', text: 'split(total, today)' },
            { from: 'pl', to: 'svc', text: 'instalments summing to total', dashed: true },
            { from: 'svc', to: 'cu', text: 'store order; unlock()' },
            { from: 'svc', to: 'cl', text: 'Order', dashed: true }
          ] },
        { t: 'sequence', caption: 'Repayment with a retry. The second call finds the stored receipt and changes nothing.',
          actors: [
            { id: 'cl', label: 'Caller' },
            { id: 'svc', label: 'BnplService' },
            { id: 'cu', label: 'Customer' }
          ],
          steps: [
            { from: 'cl', to: 'svc', text: 'repay(C1, O1, 4000, "pay-1")' },
            { from: 'svc', to: 'cu', text: 'lock(); receipts.get("pay-1")', note: 'miss' },
            { from: 'svc', to: 'cu', text: 'apply 4000 to oldest unpaid instalments' },
            { from: 'svc', to: 'cu', text: 'used -= 4000; save Receipt; unlock()' },
            { from: 'svc', to: 'cl', text: 'Receipt(applied=4000)', dashed: true },
            { from: 'cl', to: 'svc', text: 'repay(C1, O1, 4000, "pay-1")  (network retry)' },
            { from: 'svc', to: 'cu', text: 'lock(); receipts.get("pay-1")', note: 'hit' },
            { from: 'svc', to: 'cl', text: 'same Receipt, nothing applied', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: new plans, fees and blacklisting',
      blocks: [
        { t: 'h', text: 'A new instalment strategy added live' },
        { t: 'p', text: "The requirement is that a new plan must appear without touching existing classes. In the demo, `HalfNowPlan` is a new class, registered with `plans.register(new HalfNowPlan())` while the service is running. The next `buy(..., \"half-now\")` resolves it from the registry. `BnplService`, `EqualInstalmentPlan` and `Order` are unchanged, which is the open/closed principle applied: open for extension through a new implementation, closed for modification of working code." },
        { t: 'p', text: "The registry is a `ConcurrentHashMap`, so registration and lookup are safe from different threads. A plan registered after an order is placed does not affect that order, because the order stored its instalments at creation time. If you later change a plan's behaviour, old orders keep the schedule they were sold." },
        { t: 'h', text: 'A pricing or fee strategy' },
        { t: 'p', text: "Interest or a processing fee is a second axis of variation, so it gets a second interface: `FeePolicy.fee(total, plan)` returning minor units. The service computes `payable = total + fee` and passes `payable` to `plan.split`. Credit used should be the payable amount, which is a business decision to state aloud. Because fee and plan vary independently, combining them is composition, not a subclass per pair." },
        { t: 'h', text: 'Blacklisting (the bonus)' },
        { t: 'p', text: "A blacklist is a flag on `Customer`, set under the customer lock by `blacklist(id, true)`. `buy` checks it inside the same lock as the credit check, so there is no window where a customer is blacklisted but a concurrent purchase slips through. Repayment ignores the flag: blocking repayment would stop the customer from clearing the debt that caused the problem. In production the reasons (overdue by more than N days, fraud signal) belong in an event or rule engine that calls `blacklist`, not in `buy`." },
        { t: 'h', text: 'Multi-line carts' },
        { t: 'p', text: "An order with several products needs all stocks reserved or none. Reserve in a fixed order (sorted by product id) and roll back reserved lines if a later one fails. Inventory locks are only ever held one at a time inside the customer lock, so sorting is for deterministic behaviour rather than deadlock, but it is cheap and prevents surprises if you ever hold two." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and the locking choice',
      blocks: [
        { t: 'p', text: "Read [[concurrency-basics]] first if check-then-act, atomicity and visibility are new terms. Here are the three races and their fixes." },
        { t: 'table', head: ['Race', 'What goes wrong without a fix', 'Fix'], rows: [
          ['Two threads buy the last unit', "Both read `quantity = 1`, both see enough, both decrement. Stock becomes -1 and one customer is promised an item that does not exist.", "`Inventory.reserve` is `synchronized`: the check and the decrement are one atomic step. The second thread sees 0 and throws `OutOfStockException`."],
          ['Two purchases by the same customer', "Both read `available = 30.00`, both buy 20.00, both pass the check, used credit reaches 40.00 against a 30.00 limit.", "Per-customer `ReentrantLock` held across the check and the deduction. Purchases by different customers do not block each other."],
          ['Duplicate repayment delivery', "A retry runs after the first attempt succeeded, so the customer is credited twice.", "The receipt lookup and the apply happen under the same customer lock, so two copies of one key serialise and the second finds the receipt."]
        ], caption: 'Each fix puts the check and the action inside one critical section.' },
        { t: 'h', text: 'Why a lock per customer rather than atomics' },
        { t: 'p', text: "An `AtomicLong` with compare-and-set can protect one number. A purchase changes several things that must agree: the credit used, the stock and the order list. If you CAS the credit first and the stock reservation then fails, you must undo the credit, and another thread may have observed the temporary state. A lock around the whole sequence is simpler to reason about, and a purchase is a few microseconds of in-memory work, so contention is small. The [ReentrantLock API](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html) documents the `lock()` then `try { } finally { unlock() }` idiom used throughout the service." },
        { t: 'h', text: 'Lock ordering and deadlock' },
        { t: 'p', text: "The service takes the customer lock and, inside it, the inventory monitor. It never does the reverse: `Inventory` methods contain no calls back into a customer. A fixed order, customer then inventory, makes a cycle impossible. If a feature ever needed two customers at once (a balance transfer), acquire their locks in sorted id order for the same reason." },
        { t: 'h', text: 'Why stock reservation happens before credit deduction, and what if it fails' },
        { t: 'p', text: "The order inside the critical section is: validate (blacklist, credit), reserve stock, then deduct credit and record the order. Anything that can throw runs before anything that cannot be undone. If `reserve` throws, no credit has moved. If you add a step after the deduction that can fail, such as persisting the order, call `inventory.release(qty)` and `addUsed(-total)` in a catch block so the purchase stays all-or-nothing." },
        { t: 'callout', kind: 'tip', title: 'A visibility note', text: "`Instalment.paid` and the `used` field are plain fields. They are safe because every read and write happens while holding the customer lock, and lock acquire and release give the happens-before ordering that makes writes visible. Reading them without the lock (a quick getter for a dashboard) would need `volatile` or the lock." }
      ]
    },
    {
      id: 'database',
      title: 'From in-memory to a database',
      blocks: [
        { t: 'p', text: "Once state lives in a database and the service runs on several instances, a Java lock protects only one process. The invariants must be enforced where the data lives." },
        { t: 'table', head: ['In memory', 'With a relational database'], rows: [
          ['`ReentrantLock` per customer', "`SELECT ... FROM customer WHERE id = ? FOR UPDATE` inside a transaction (pessimistic), or a `version` column with `UPDATE ... WHERE id = ? AND version = ?` and retry (optimistic). Pessimistic suits a hot account; optimistic suits rare conflicts."],
          ['`Inventory.reserve`', "A single conditional statement: `UPDATE inventory SET qty = qty - ? WHERE product_id = ? AND qty >= ?`. Zero rows updated means out of stock. The database applies the check and the decrement atomically."],
          ['Credit check then deduct', "`UPDATE customer SET used = used + ? WHERE id = ? AND used + ? <= credit_limit`. Again zero rows means insufficient credit. A `CHECK (used <= credit_limit)` constraint is the last line of defence."],
          ['Atomic purchase', "One transaction around the credit update, stock update and order insert. If any statement fails, everything rolls back, replacing the manual undo code."],
          ['Receipts map', "A table with a `UNIQUE (customer_id, idempotency_key)` constraint. Insert the receipt in the same transaction as the repayment; a duplicate key violation means it was already processed. See [[idempotency-exactly-once]]."],
          ['Instalments list', "An `instalment` table keyed by order id and number, with an index on `(due_date, status)` for overdue scans."],
          ['`long` minor units', "`BIGINT` columns. Avoid floating column types for money."]
        ], caption: 'The idea carries over: put the check and the action in one atomic statement or transaction.' },
        { t: 'p', text: "Isolation level matters. Under snapshot-style isolation two transactions can each read the old `used` value and both write; the conditional `UPDATE` avoids this because the database locks the row while it evaluates the condition. At read committed the waiting statement re-checks the row after the other transaction commits; at stricter snapshot levels many databases abort the loser instead, so the application must be ready to retry. A read-then-write in application code gets neither protection. [[isolation-levels-mvcc]] explains the anomaly. Rows touched in more than one table should be locked in a consistent order across code paths to avoid database deadlocks, and the application should retry a transaction the database aborts as a deadlock victim." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: '1. What happens when two threads buy the last unit at the same time?' },
        { t: 'p', text: "Exactly one succeeds. `reserve` checks and decrements under the inventory monitor, so one thread sees quantity 1 and takes it; the other sees 0 and gets `OutOfStockException`. Because the customer lock is already held when `reserve` throws, no credit was deducted, so the loser pays nothing. Demonstrate with a `CountDownLatch` to release both threads together." },
        { t: 'h', text: '2. How do you keep credit-limit checks consistent, and why this lock?' },
        { t: 'p', text: "A `ReentrantLock` per customer held across check and deduct. The reason: the invariant `used <= limit` spans a read and a write, so only making them one atomic step preserves it. Per-customer granularity means concurrency across customers is unaffected. I would not use `synchronized` on the service (global bottleneck) or a lock-free CAS on `used` alone (it cannot make stock and credit change together)." },
        { t: 'h', text: '3. Which custom exceptions, and checked or unchecked?' },
        { t: 'p', text: "A base `BnplException extends RuntimeException`, with `OutOfStockException`, `InsufficientCreditException`, `CustomerBlacklistedException`, `InvalidRepaymentException` and `NotFoundException`. They are unchecked because the callers are usually an API layer with a single handler that maps types to status codes, and forcing every intermediate method to declare them adds noise. Programming errors (`qty < 1`) stay `IllegalArgumentException`." },
        { t: 'h', text: '4. Draw the UML' },
        { t: 'p', text: "Use the class diagram above. Mark `InstalmentPlan` as an interface with two implementations (dashed, hollow arrow for realisation in real UML), `BnplService` composing `Customer` and `Inventory`, and `Customer` composing `Order` which composes `Instalment`. Composition (filled diamond) fits because an order does not outlive its customer record in this model. See [[uml-and-modeling]]." },
        { t: 'h', text: '5. How is repayment idempotent?' },
        { t: 'p', text: "The caller supplies a key (a UUID generated once per user intent and reused on retries). The service looks the key up under the customer lock. A hit returns the stored receipt; a miss applies the payment and stores the receipt before releasing the lock. Two concurrent copies serialise on the lock, so exactly one applies. Reusing a key with a different amount should be rejected; the demo keeps the receipt only, a stricter version would store the amount and compare. Payment providers document the same pattern for safe retries; see the [Stripe idempotent requests reference](https://docs.stripe.com/api/idempotent_requests)." },
        { t: 'h', text: '6. How would you add late fees or overdue handling?' },
        { t: 'p', text: "Add a scheduled job that scans instalments past due date and creates a fee instalment through a `FeePolicy`. Keep overdue as a function of date, as in `overdue()`, rather than a stored flag, so it cannot go stale. A blacklist rule then reads `overdue(customer) > threshold`." },
        { t: 'h', text: '7. How do you test it?' },
        { t: 'p', text: "Inject the clock and move it forward. Assert the sum-of-instalments invariant for many totals and part counts. Run the thread tests many times, since a race that fails one run in a hundred still fails. Assert final state (stock, used credit, dues), not only that no exception was thrown." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'compare', title: 'Adequate versus strong', items: [
          { name: 'Adequate', pros: ['Classes for customer, product, order; buy and repay work for one user.', 'Uses `double` for amounts or one `synchronized` on everything without saying why.'], cons: ['Check-then-act on credit and stock with no lock.', 'Instalment logic hard-coded in `buy`; no failure types.'], useWhen: 'This passes a junior round but not SDE-2.' },
          { name: 'Strong', pros: ['States the four invariants first, then maps each to a mechanism.', 'Integer minor units with a remainder rule, `multiplyExact`, and a reason for rejecting `double`.', 'Per-customer lock across check and deduct, explains ordering and why not a global lock or lone atomics.', 'Strategy plus registry for live plans; idempotency key for repayment; blacklist still allows repayment.', 'Describes the database version: conditional `UPDATE`, unique key on idempotency, transaction boundary.'], cons: ['Takes more time; protect the core flow first and add the rest as follow-ups.'], useWhen: 'This is the answer that earns a strong-hire signal.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Traps to avoid', text: "Using `ConcurrentHashMap` and believing the purchase is now thread-safe (each call is atomic, the sequence is not). Reserving stock before checking credit and forgetting to release on failure. Making repayment idempotent with a check outside the lock. Storing money in `float`." }
      ]
    }
  ],
  takeaways: [
    "State the invariants first: stock >= 0, used credit <= limit, instalments sum to the total, a repayment applies at most once. Each mechanism protects one of them.",
    "Store money as `long` minor units (or `BigDecimal` with an explicit rounding mode), never `double`; give the split remainder to the first instalments so nothing is lost.",
    "Check-then-act across several fields needs one critical section. A per-customer `ReentrantLock` around check, reserve and deduct keeps the limit exact without a global bottleneck.",
    "Do anything that can throw before anything that is hard to undo, so a failed purchase leaves stock and credit untouched.",
    "Strategy plus a registry lets a new instalment plan go live by adding one class and one `register` call; no existing class changes.",
    "Idempotent repayment means: look up the key and apply the payment inside the same lock, then store the receipt. In a database, a unique constraint on the key does that job.",
    "A blacklisted customer must not buy but must be able to repay.",
    "In a database the same checks become conditional `UPDATE` statements inside one transaction; Java locks do not span processes."
  ],
  interviewQuestions: [
    { q: 'Two customers click buy on the last unit at the same instant. Walk through what your code does.', level: 'SDE-2', hint: 'Check and decrement must be one atomic step.',
      answer: ['Each purchase takes its own customer lock, so they run in parallel up to the stock step.', '`Inventory.reserve` is synchronized: one sees 1 and decrements, the other sees 0 and throws `OutOfStockException`.', 'The loser has not deducted credit because the stock failure happens before the deduction.', 'Prove it with two threads released by a latch and assert stock is 0, never negative.'] },
    { q: 'Why not use a double for prices, and what would you use?', level: 'SDE-2', hint: 'Binary fractions are inexact.',
      answer: ['Doubles cannot represent most decimal fractions exactly, so sums drift and equality checks fail.', 'Use `long` minor units for a single currency, or `BigDecimal` with explicit rounding for multi-currency or percentage maths.', 'Split with `total / n` and `total % n`, giving the remainder to the first instalments, so the parts sum exactly.', 'Use `Math.multiplyExact` to catch overflow.'] },
    { q: 'How do you make repayment idempotent?', level: 'SDE-2', hint: 'A key and a stored receipt.',
      answer: ['The client sends a unique key per intended payment and reuses it on retry.', 'Under the customer lock, look the key up; if found, return the stored receipt unchanged.', 'Otherwise apply, then store the receipt in the same critical section so concurrent duplicates serialise.', 'In a database use a unique constraint on (customer, key) in the same transaction as the update.'] },
    { q: 'The business wants a new instalment plan next week and does not want a redeploy of existing logic. What do you do?', level: 'SDE-2', hint: 'Open/closed with Strategy.',
      answer: ['Define `InstalmentPlan` with `split(total, start)`.', 'Add a new implementation class and `register` it in the registry.', 'The service looks plans up by name at order time, so no existing class changes.', 'Old orders keep their stored schedule, because instalments are materialised at purchase.'] },
    { q: 'How would the design change with a relational database and several app servers?', level: 'SDE-2', hint: 'Push the check into the statement.',
      answer: ['Replace Java locks with conditional updates: `qty = qty - ? WHERE qty >= ?` and `used = used + ? WHERE used + ? <= limit`.', 'Wrap credit, stock and order insert in one transaction so failure rolls back everything.', 'Unique constraint on the idempotency key; `BIGINT` money columns.', 'Mention isolation levels and retrying on deadlock or serialization failure.'] }
  ],
  quiz: [
    { q: 'Two threads each call `buy` for the last unit of a product, and `Inventory.reserve` is not synchronized. What can happen?',
      options: ['Exactly one succeeds because Java evaluates one thread first', 'Both fail with an exception', 'One thread is blocked forever', 'Both pass the quantity check and stock becomes -1'], answer: 3,
      explain: 'Without atomicity both threads read quantity 1 before either writes, so both pass and both decrement. Java gives no ordering guarantee here. Making the check and decrement one synchronized step is what forces the second thread to see 0.' },
    { q: 'A customer with a 30.00 limit sends two 20.00 purchases at once. Both read available = 30.00. Which fix actually preserves the limit?',
      options: ['Make the `used` field volatile', 'Hold one per-customer lock across the check and the deduction', 'Use `ConcurrentHashMap` for the orders map', 'Check the limit twice'], answer: 1,
      explain: 'The problem is a read then a write that must be indivisible. `volatile` gives visibility but not atomicity, a concurrent map protects only its own operations, and checking twice still leaves a gap between check and write. A lock around both steps closes the gap.' },
    { q: 'Total 100.00 is split into 3 instalments by truncating each part to 33.33. What is wrong, and what is the fix?',
      options: ['The parts sum to 99.99, so a unit is lost; give the remainder to the first instalments', 'Nothing, rounding is normal', 'The parts must be equal, so reject the plan', 'Use double so the third part is 33.333333'], answer: 0,
      explain: 'Truncation loses one minor unit, so the customer could never finish repaying or the lender is short. Integer division plus distributing the remainder keeps the sum exact. Doubles reintroduce drift, and rejecting the plan is unnecessary.' },
    { q: 'The payment app retries a repayment after a timeout, with the same idempotency key, while the first request is still running. How do you stay correct?',
      options: ['Look up the key before taking any lock, then lock', 'Apply payments twice and reverse one later', 'Do the key lookup and the apply inside the same customer lock', 'Ignore keys and compare amounts and times'], answer: 2,
      explain: 'A lookup outside the lock lets both copies see a miss and both apply. Serialising the lookup and apply under one lock makes the second copy see the first one\'s receipt. Matching on amount and time wrongly rejects legitimate repeat payments.' },
    { q: 'You add a step after the credit deduction that saves the order to disk and it can throw. What must you do?',
      options: ['Nothing, the lock will roll back automatically', 'Swallow the exception and continue', 'Retry forever inside the lock', 'Catch the failure, release the reserved stock and restore the credit, then rethrow'], answer: 3,
      explain: 'A lock gives mutual exclusion, not rollback. Failure after side effects needs explicit compensation, or in a database a transaction. Swallowing leaves stock and credit consumed for an order that does not exist.' },
    { q: 'A blacklisted customer owes money and tries to repay. What should happen?',
      options: ['Reject, since they are blacklisted', 'Accept: blacklisting blocks new orders only', 'Accept only after an admin approves', 'Accept but do not release their credit'], answer: 1,
      explain: 'Blocking repayment would trap the customer in debt and hurt the lender. The blacklist guards the purchase path. Releasing credit as principal is repaid is also the normal behaviour regardless of the flag.' },
    { q: 'Which statement best describes the lock order in this service?',
      options: ['Customer then inventory, and inventory never calls back into a customer', 'Inventory then customer, to fail fast on stock', 'Any order, because the locks are reentrant', 'One global lock for everything'], answer: 0,
      explain: 'A consistent order with no reverse acquisition cannot form a cycle, so it cannot deadlock. Reentrancy only helps when the same thread re-enters the same lock; it does nothing for two threads taking two locks in opposite orders.' }
  ],
  flashcards: [
    { front: 'Why use integer minor units for money?', back: 'Decimal fractions are not exactly representable in binary floating point, so sums drift. A `long` of paise or cents is exact, cheap and comparable. Use `BigDecimal` with an explicit rounding mode for multi-currency or interest maths.' },
    { front: 'How do you split 10000 into 3 instalments without losing money?', back: '`base = total / 3 = 3333`, `remainder = total % 3 = 1`. The first `remainder` instalments get base + 1, so the parts are 3334, 3333, 3333 and sum to 10000.' },
    { front: 'What makes the credit check consistent under concurrency?', back: 'A per-customer lock held across check and deduct. The invariant used <= limit spans a read and a write, so both must sit in one critical section.' },
    { front: 'Why is a per-customer lock better than one global lock here?', back: 'Customers are independent: one customer buying should not block another. Contention exists only between requests for the same customer, which is exactly where the invariant needs protection.' },
    { front: 'How does idempotent repayment work?', back: 'The client sends a key reused on retries. Under the customer lock the service looks up the key and returns the stored receipt on a hit. On a miss it applies the payment and stores the receipt before unlocking.' },
    { front: 'Which Strategy interface lets new instalment plans go live?', back: '`InstalmentPlan.split(total, start)`. A new class implements it and is registered by name; `BnplService` looks it up at order time and never changes.' },
    { front: 'Why can blacklisted customers still repay?', back: 'Blacklisting guards new credit. Blocking repayment would stop them clearing the debt. The `buy` path checks the flag inside the customer lock; `repay` does not.' },
    { front: 'In-memory lock versus database: how does the credit check translate?', back: '`UPDATE customer SET used = used + ? WHERE id = ? AND used + ? <= credit_limit`. Zero rows updated means insufficient credit. Do it with the stock update and order insert in one transaction.' },
    { front: 'Why do the throwing steps go before the irreversible ones?', back: 'So a failed purchase changes nothing. Validate and reserve first; deduct credit and record the order last. If a late step can fail, add compensation or use a database transaction.' }
  ],
  checked: '2026-12-15',
  sources: [
    { title: 'BigDecimal (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', supports: 'BigDecimal is immutable, arbitrary-precision, and represented by an unscaled integer value and an integer scale.' },
    { title: 'ReentrantLock (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html', supports: 'Documents the lock() followed by try/finally unlock() usage idiom and the optional fairness parameter.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'Individual map operations such as compute and merge are performed atomically, which protects the map but not a multi-step sequence built from several calls.' },
    { title: 'Idempotent requests (Stripe API reference)', url: 'https://docs.stripe.com/api/idempotent_requests', supports: 'Idempotency keys exist so a request can be retried safely without performing the same operation twice.' }
  ],
  resources: [
    { title: 'Strategy pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring Guru', why: 'The pattern behind interchangeable instalment plans, with a structure diagram you can reproduce in an interview.', free: true },
    { title: 'Idempotent requests (Stripe API reference)', url: 'https://docs.stripe.com/api/idempotent_requests', type: 'docs', author: 'Stripe', why: 'A production description of idempotency keys for retried payment requests.', free: true },
    { title: 'BigDecimal (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', type: 'docs', author: 'Oracle', why: 'Scale and rounding rules to use when integer minor units are not enough.', free: true },
    { title: 'ReentrantLock (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html', type: 'docs', author: 'Oracle', why: 'The lock used per customer, including the standard try/finally usage.', free: true }
  ],
  viz: []
});
