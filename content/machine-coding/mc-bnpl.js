SDH.addMachine({
  id: 'mc-bnpl',
  title: 'Buy Now Pay Later',
  subtitle: 'Catalogue, credit limits, instalment plans, repayments and overdue amounts, safe under concurrency.',
  level: 2,
  minutes: 90,
  topic: 'lld-bnpl',
  language: 'java',
  brief: [
    { t: 'p', text: "You are building the in-memory core of a Buy Now Pay Later service. Merchants list products with a price and a stock count. Customers have a credit limit. A customer buys a product and pays for it in instalments instead of upfront. The system tracks what each customer still owes, what is overdue, and applies repayments. There is no payment gateway, no database and no HTTP layer. The interviewer is watching for correct money handling, atomic purchases and a design where a new instalment plan is a new class rather than an edit." },
    { t: 'h', text: 'Entities' },
    { t: 'table', head: ['Entity', 'What it is'], rows: [
      ['Merchant, Product', "A product has an id, a price in minor units (a `long`, for example paise or cents) and a stock count. Stock never goes below zero."],
      ['Customer', "Has a credit limit. **Available credit** = limit minus the unpaid amount over all of the customer's orders. A customer can be blacklisted."],
      ['Order', "One product, one quantity, one plan. Total = price x quantity. The total is split into instalments, each with an amount and a due date."],
      ['InstalmentPlan', "The pluggable policy that turns a total and a purchase date into instalments. The system ships with two plans and must accept more at runtime through `registerPlan`."],
      ['Repayment', "Money applied to one order. It carries an idempotency key so a retried request is applied once."]
    ], caption: 'The interface and the value types are in Api.java. You write the implementation behind Solution.create.' },
    { t: 'h', text: 'Operations (see Api.java for exact types)' },
    { t: 'table', head: ['Signature', 'Behaviour'], rows: [
      ['`addMerchant(merchantId, name)`', "Registers a merchant."],
      ['`addProduct(productId, merchantId, name, price, stock)`', "Unknown merchant: `NotFoundException`. `price <= 0` or `stock < 0`: `IllegalArgumentException`. Zero stock is allowed."],
      ['`addCustomer(customerId, name, creditLimit)`', "A negative limit throws `IllegalArgumentException`."],
      ['`setBlacklisted(customerId, flag)`', "Turns the blacklist flag on or off."],
      ['`registerPlan(plan)`', "Makes `plan.name()` usable in `buy` from now on. Adding a plan must not require editing existing classes."],
      ['`buy(customerId, productId, quantity, planName)`', "Returns an `OrderView`. Rules are below."],
      ['`repay(customerId, orderId, amount, idempotencyKey)`', "Returns a `Receipt`. Rules are below."],
      ['`totalDue(customerId)`', "Unpaid amount over all orders of the customer."],
      ['`overdue(customerId)`', "Unpaid amount of instalments whose due date is **strictly before** today. An instalment due today is not overdue. Today is `LocalDate.now(clock)` using the Clock given to `Solution.create`."],
      ['`availableCredit(customerId)`', "Limit minus `totalDue`."],
      ['`stock(productId)`, `order(customerId, orderId)`', "Queries. An order id that does not belong to that customer is `NotFoundException`. `order(...)` returns the same values `buy` returned, with current `paid` amounts."]
    ] },
    { t: 'h', text: 'Rules the tests rely on' },
    { t: 'list', ordered: false, items: [
      "**Built-in plans.** `PAY_IN_3`: three instalments due 30, 60 and 90 days after the purchase date. `PAY_IN_2`: two instalments due 15 and 30 days after the purchase date.",
      "**Exact split.** Instalments sum to exactly the order total. Divide as evenly as possible and give the extra minor units, one each, to the earliest instalments. Total 10000 over 3 gives 3334, 3333, 3333.",
      "**Purchase checks.** `quantity < 1` is `IllegalArgumentException`. Unknown customer, product or plan name is `NotFoundException`. A blacklisted customer gets `CustomerBlacklistedException`. A total larger than available credit gets `InsufficientCreditException`; a total **equal** to available credit is allowed. Not enough stock gets `OutOfStockException`; buying exactly the remaining stock is allowed.",
      "**All or nothing.** A purchase that fails for any reason changes no stock, no credit and creates no order.",
      "**Repayment.** `amount <= 0` or `amount` greater than the order's outstanding amount is `InvalidRepaymentException` and changes nothing. A valid amount is applied to the order's instalments in number order, filling the oldest unpaid instalment first and spilling into the next. Each repayment releases the same amount of credit. Unknown customer or order is `NotFoundException`. A blacklisted customer **can** repay.",
      "**Idempotency.** Keys are scoped to the customer. A second `repay` with a key the customer already used successfully applies nothing and returns a `Receipt` equal to the first one, whatever amount it carries.",
      "**Failures are typed.** All domain exceptions extend `BnplException`, already defined in Api.java.",
      "**Thread safety.** Any method may be called from many threads at once. Stock never goes negative, used credit never exceeds the limit and money is never applied twice."
    ] },
    { t: 'h', text: 'Worked sample' },
    { t: 'code', lang: 'text', code: "clock = 2026-01-01\naddMerchant(M1); addProduct(PHONE, M1, price=10000, stock=10); addCustomer(C1, limit=50000)\n\nbuy(C1, PHONE, 1, PAY_IN_3)\n  -> order O1 total 10000\n     instalments 3334 due 2026-01-31, 3333 due 2026-03-02, 3333 due 2026-04-01\n  stock(PHONE) = 9, availableCredit(C1) = 40000, totalDue(C1) = 10000\n\nrepay(C1, O1, 3000, \"k1\")  -> Receipt(k1, O1, 3000)   instalment 1 paid 3000\nrepay(C1, O1, 3000, \"k1\")  -> an equal Receipt, nothing applied again\nrepay(C1, O1, 1000, \"k2\")  -> instalment 1 now paid 3334, instalment 2 paid 666\ntotalDue(C1) = 6000, availableCredit(C1) = 44000\nrepay(C1, O1, 6001, \"k3\")  -> InvalidRepaymentException (only 6000 outstanding)\n\nclock moves to 2026-02-01: overdue(C1) = 0      (instalment 1 is settled)\nclock moves to 2026-03-03: overdue(C1) = 2667   (instalment 2 has 2667 left, it was due 2026-03-02)" },
    { t: 'callout', kind: 'note', title: 'Time and tests', text: "Tests move a custom `Clock` forward and call your code again. Read the date only through the Clock you receive. The test clock uses UTC." }
  ],
  requirements: [
    "`buy` creates an order, reduces stock and available credit, and returns instalments built by the chosen plan, with the remainder rule for uneven totals.",
    "Ship `PAY_IN_3` and `PAY_IN_2` with the due dates in the brief, and let `registerPlan` add another plan that `buy` can use immediately.",
    "Never let stock go below zero or used credit go above the limit, including when many threads buy at once.",
    "A failed purchase (out of stock, not enough credit, blacklisted, bad input) leaves stock, credit and orders exactly as they were.",
    "`repay` applies money to the oldest unpaid instalments first, releases credit, rejects overpayment and non-positive amounts, and is idempotent per customer and key, also under concurrent duplicates.",
    "A blacklisted customer cannot buy but can repay; un-blacklisting restores buying.",
    "`totalDue`, `overdue` and `availableCredit` stay correct across several orders and partial payments; overdue uses only the injected Clock and treats an instalment due today as not overdue.",
    "Report each failure with the exception type named in the brief."
  ],
  bonus: [
    "Blacklisting rules: blacklist a customer automatically when overdue stays above a threshold, with the rule as a pluggable policy.",
    "Write a third instalment plan (for example weekly) or a plan with an upfront part, and register it without editing any existing class. Show it in your own demo.",
    "A multi-line cart: buy several products in one order, all or nothing across the lines, with stock and credit taken atomically.",
    "Custom exception messages that carry the amounts, and a single place that maps exception types to error codes.",
    "Late fees on overdue instalments, computed by a separate strategy so repay and overdue stay simple."
  ],
  rules: [
    "In memory only. No database, no frameworks, no libraries beyond the Java 17 standard library.",
    "Run it with `javac -d out *.java && java -cp out Tests` from the folder with all files. Do not edit Tests.java or Api.java types the tests depend on.",
    "Start from `Solution.create`. You may add as many classes as you like in new files or in Solution.java.",
    "Write a small `main` or extra tests of your own for anything the provided tests do not cover, such as your bonus work.",
    "Keep the code readable: small classes, clear names, no god class. Comment the reason for any lock, not the obvious.",
    "Time box: 90 minutes. Get buy and repay working first, then concurrency, then polish."
  ],
  pitfalls: [
    "Using `double` for money or `Math.round` on a split, so instalments drift away from the total by a unit.",
    "Check-then-act on credit or stock without a lock: two buyers both pass the check and the limit or stock is breached.",
    "Reserving stock first and forgetting to give it back when the credit check fails, or the reverse, so a failed purchase leaks state.",
    "Storing overdue as a flag that nobody updates, instead of computing it from the Clock at query time.",
    "Remembering the idempotency key after the money was applied but not atomically, so concurrent duplicates both apply.",
    "Checking overpayment against the order total instead of its outstanding amount, or against one instalment instead of the order.",
    "One global `synchronized` on everything with no reasoning, or locks taken in different orders that can deadlock.",
    "An `if/else` or `switch` on the plan name inside `buy`, so a new plan means editing tested code.",
    "Blocking blacklisted customers from repaying, which traps them in debt."
  ],
  files: [
    { name: 'Api.java', role: 'starter', note: 'Interfaces, records and exceptions the tests use. It compiles as given. Do not change the signatures.', code: `import java.time.LocalDate;
import java.util.List;

/** Base type of every domain failure. Unchecked so callers are not forced to declare it. */
class BnplException extends RuntimeException {
    public BnplException(String message) { super(message); }
}

/** An unknown customer, product, merchant, order or plan name. */
class NotFoundException extends BnplException {
    public NotFoundException(String message) { super(message); }
}

/** Not enough stock for the requested quantity. */
class OutOfStockException extends BnplException {
    public OutOfStockException(String message) { super(message); }
}

/** The order total is more than the customer's available credit. */
class InsufficientCreditException extends BnplException {
    public InsufficientCreditException(String message) { super(message); }
}

/** A blacklisted customer tried to buy. */
class CustomerBlacklistedException extends BnplException {
    public CustomerBlacklistedException(String message) { super(message); }
}

/** A repayment that is not positive, or is larger than what the order still owes. */
class InvalidRepaymentException extends BnplException {
    public InvalidRepaymentException(String message) { super(message); }
}

/** One scheduled payment: a number starting at 1, an amount in minor units and a due date. */
record Instalment(int number, long amount, LocalDate dueDate) {}

/**
 * The pluggable part. A plan turns an order total into instalments. The system must work
 * with any implementation, including ones registered after it started.
 */
interface InstalmentPlan {
    /** Unique name that callers pass to buy(...), for example "PAY_IN_3". */
    String name();

    /** Instalment amounts must add up to exactly total. purchaseDate is today according to the Clock. */
    List<Instalment> split(long total, LocalDate purchaseDate);
}

/** Read-only snapshot of one instalment of an order. outstanding = amount - paid. */
record InstalmentView(int number, long amount, long paid, LocalDate dueDate) {
    public long outstanding() { return amount - paid; }
}

/** Read-only snapshot of an order. Instalments are in number order. */
record OrderView(String id, String customerId, String productId, int quantity, long total,
                 List<InstalmentView> instalments) {
    public long outstanding() { return instalments.stream().mapToLong(InstalmentView::outstanding).sum(); }
}

/** Proof of one applied repayment. The same idempotency key always yields an equal Receipt. */
record Receipt(String idempotencyKey, String orderId, long applied) {}

/** The whole public surface the tests use. All amounts are long minor units (cents, paise). */
interface BnplSystem {
    // ---- admin ----
    void addMerchant(String merchantId, String name);
    void addProduct(String productId, String merchantId, String name, long price, int stock);
    void addCustomer(String customerId, String name, long creditLimit);
    void setBlacklisted(String customerId, boolean blacklisted);
    /** Makes a new plan available to buy(...). Must not require changes to existing classes. */
    void registerPlan(InstalmentPlan plan);

    // ---- customer actions ----
    OrderView buy(String customerId, String productId, int quantity, String planName);
    Receipt repay(String customerId, String orderId, long amount, String idempotencyKey);

    // ---- queries ----
    /** Sum still unpaid over all of the customer's orders. */
    long totalDue(String customerId);
    /** Unpaid amount of instalments whose due date is strictly before today (today comes from the Clock). */
    long overdue(String customerId);
    /** creditLimit minus the unpaid amount over all orders. */
    long availableCredit(String customerId);
    int stock(String productId);
    OrderView order(String customerId, String orderId);
}
` },
    { name: 'Solution.java', role: 'starter', note: 'Your entry point. Implement BnplSystem and return it from create.', code: `import java.time.Clock;

/**
 * Edit this file. Tests.java calls only BnplSystem and this factory, so you are free to
 * structure your own classes (in this file or new files in this folder) however you like.
 * Read today's date with LocalDate.now(clock), never LocalDate.now().
 */
public class Solution {
    static BnplSystem create(Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
` },
    { name: 'Tests.java', role: 'tests', note: 'Self-checking tests (19 cases, 4 concurrent). Never edited. Prints PASS or FAIL per case and a RESULT line.', code: `import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntFunction;

/**
 * Self-checking tests. Do not edit. Run: javac -d out *.java && java -cp out Tests
 * Every test builds its own fresh system through Solution.create(clock).
 */
public class Tests {
    static final LocalDate START = LocalDate.of(2026, 1, 1);
    static final AtomicInteger passed = new AtomicInteger(), total = new AtomicInteger();

    // ---------- tiny harness ----------
    static void test(String name, Runnable body) {
        total.incrementAndGet();
        try {
            body.run();
            passed.incrementAndGet();
            System.out.println("PASS " + name);
        } catch (Throwable t) {
            String msg = String.valueOf(t.getMessage());
            if (!(t instanceof AssertionError)) msg = t.getClass().getSimpleName() + ": " + msg;
            System.out.println("FAIL " + name + ": " + msg);
        }
    }

    static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    static void eq(long expected, long actual, String what) {
        if (expected != actual) throw new AssertionError(what + ": expected " + expected + " but was " + actual);
    }

    /** Insists on the given exception class or a subclass; any other outcome (including no exception) fails. */
    static void expectThrows(Class<? extends Throwable> type, Runnable body) {
        try {
            body.run();
        } catch (Throwable t) {
            if (type.isInstance(t)) return;
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t.getClass().getSimpleName() + ": " + t.getMessage());
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    /** Runs n tasks that all start at the same moment. Each result is the return value or the Throwable thrown. */
    static List<Object> parallel(int n, IntFunction<Object> task) {
        ExecutorService pool = Executors.newFixedThreadPool(n, r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
        try {
            CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
            List<Future<Object>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                final int id = i;
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    try { return task.apply(id); } catch (Throwable t) { return t; }
                }));
            }
            if (!ready.await(10, TimeUnit.SECONDS)) throw new AssertionError("worker threads did not start");
            go.countDown();
            List<Object> out = new ArrayList<>();
            for (Future<Object> f : futures) {
                try { out.add(f.get(10, TimeUnit.SECONDS)); }
                catch (TimeoutException e) { throw new AssertionError("a thread did not finish within 10 s (deadlock?)"); }
                catch (ExecutionException e) { throw new AssertionError("worker failed: " + e.getCause()); }
            }
            return out;
        } catch (InterruptedException e) {
            throw new AssertionError("interrupted");
        } finally {
            pool.shutdownNow();
        }
    }

    static long countOk(List<Object> results) { return results.stream().filter(r -> !(r instanceof Throwable)).count(); }

    static long countFailed(List<Object> results, Class<? extends Throwable> type) {
        long n = 0;
        for (Object r : results) {
            if (r instanceof Throwable t) {
                if (!type.isInstance(t)) throw new AssertionError("unexpected failure: " + t);
                n++;
            }
        }
        return n;
    }

    // ---------- fixtures ----------
    static class TestClock extends Clock {
        private volatile Instant now = START.atStartOfDay().toInstant(ZoneOffset.UTC);
        void advanceDays(long days) { now = now.plusSeconds(days * 86400); }
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return this; }
        public Instant instant() { return now; }
    }

    /** Pays half now (rounded up) and the rest 30 days later. Used to prove plans are pluggable. */
    static class HalfNowPlan implements InstalmentPlan {
        public String name() { return "HALF_NOW"; }
        public List<Instalment> split(long total, LocalDate d) {
            long second = total / 2;
            return List.of(new Instalment(1, total - second, d), new Instalment(2, second, d.plusDays(30)));
        }
    }

    static BnplSystem fresh(TestClock clock) {
        BnplSystem s = Solution.create(clock);
        s.addMerchant("M1", "Merchant One");
        return s;
    }

    /** Merchant M1, product PHONE at 10000 with stock 10, customer C1 with limit 50000. */
    static BnplSystem seeded(TestClock clock) {
        BnplSystem s = fresh(clock);
        s.addProduct("PHONE", "M1", "Phone", 10000, 10);
        s.addCustomer("C1", "Asha", 50000);
        return s;
    }

    // ---------- main ----------
    public static void main(String[] args) {
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: tests did not finish within 90 s (deadlock or endless loop)");
            System.out.println("RESULT passed=" + passed.get() + " total=" + (total.get() + 1));
            System.out.flush();
            Runtime.getRuntime().halt(1);
        });
        watchdog.setDaemon(true);
        watchdog.start();

        test("buy creates an order with PAY_IN_3 instalments", () -> {
            TestClock clock = new TestClock();
            BnplSystem s = seeded(clock);
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            check(o.id() != null && !o.id().isEmpty(), "order needs an id");
            eq(10000, o.total(), "total");
            eq(3, o.instalments().size(), "instalment count");
            eq(3334, o.instalments().get(0).amount(), "first instalment");
            eq(3333, o.instalments().get(1).amount(), "second instalment");
            eq(3333, o.instalments().get(2).amount(), "third instalment");
            check(o.instalments().get(0).dueDate().equals(START.plusDays(30)), "first due 30 days after purchase");
            check(o.instalments().get(1).dueDate().equals(START.plusDays(60)), "second due 60 days after purchase");
            check(o.instalments().get(2).dueDate().equals(START.plusDays(90)), "third due 90 days after purchase");
            eq(0, o.instalments().get(0).paid(), "nothing paid yet");
            eq(9, s.stock("PHONE"), "stock after one sale");
            eq(40000, s.availableCredit("C1"), "available credit");
            eq(10000, s.totalDue("C1"), "total due");
            OrderView again = s.order("C1", o.id());
            check(again.equals(o), "order(...) returns the same snapshot");
        });

        test("buy with quantity multiplies the price and PAY_IN_2 splits odd totals", () -> {
            BnplSystem s = fresh(new TestClock());
            s.addProduct("PEN", "M1", "Pen", 5000, 10);
            s.addProduct("ODD", "M1", "Odd", 10001, 10);
            s.addCustomer("C1", "Asha", 1_000_000);
            OrderView a = s.buy("C1", "PEN", 3, "PAY_IN_3");
            eq(15000, a.total(), "total of 3 pens");
            eq(7, s.stock("PEN"), "stock after buying 3");
            OrderView b = s.buy("C1", "ODD", 1, "PAY_IN_2");
            eq(2, b.instalments().size(), "PAY_IN_2 has two instalments");
            eq(5001, b.instalments().get(0).amount(), "remainder goes to the first instalment");
            eq(5000, b.instalments().get(1).amount(), "second instalment");
            check(b.instalments().get(0).dueDate().equals(START.plusDays(15)), "first due after 15 days");
            check(b.instalments().get(1).dueDate().equals(START.plusDays(30)), "second due after 30 days");
        });

        test("instalments always sum to the total, remainder to the first instalments", () -> {
            BnplSystem s = fresh(new TestClock());
            s.addCustomer("C1", "Asha", 1_000_000_000L);
            for (int price = 3; price <= 60; price++) {
                s.addProduct("X" + price, "M1", "Item", price, 5);
                for (String plan : new String[] {"PAY_IN_3", "PAY_IN_2"}) {
                    OrderView o = s.buy("C1", "X" + price, 1, plan);
                    long sum = 0, min = Long.MAX_VALUE, max = 0, previous = Long.MAX_VALUE;
                    for (InstalmentView i : o.instalments()) {
                        sum += i.amount();
                        min = Math.min(min, i.amount());
                        max = Math.max(max, i.amount());
                        check(i.amount() <= previous, "total " + price + " " + plan + ": extra units belong to the earliest instalments");
                        previous = i.amount();
                    }
                    eq(price, sum, "sum of instalments for total " + price + " " + plan);
                    check(max - min <= 1, "total " + price + " " + plan + ": instalments differ by more than one minor unit");
                }
            }
        });

        test("credit limit boundary: exactly the limit is allowed, one unit more is not", () -> {
            BnplSystem s = fresh(new TestClock());
            s.addProduct("P", "M1", "Item", 5000, 10);
            s.addCustomer("EXACT", "A", 10000);
            s.addCustomer("SHORT", "B", 9999);
            s.buy("EXACT", "P", 2, "PAY_IN_3");
            eq(0, s.availableCredit("EXACT"), "credit fully used");
            expectThrows(InsufficientCreditException.class, () -> s.buy("EXACT", "P", 1, "PAY_IN_3"));
            expectThrows(InsufficientCreditException.class, () -> s.buy("SHORT", "P", 2, "PAY_IN_3"));
            eq(8, s.stock("P"), "only the successful purchase took stock");
        });

        test("failed purchase for insufficient credit changes nothing", () -> {
            BnplSystem s = fresh(new TestClock());
            s.addProduct("P", "M1", "Item", 1000, 5);
            s.addCustomer("C1", "Asha", 2500);
            expectThrows(InsufficientCreditException.class, () -> s.buy("C1", "P", 3, "PAY_IN_3"));
            eq(5, s.stock("P"), "stock untouched");
            eq(2500, s.availableCredit("C1"), "credit untouched");
            eq(0, s.totalDue("C1"), "no dues");
            s.buy("C1", "P", 2, "PAY_IN_3");
            eq(3, s.stock("P"), "later valid purchase still works");
            eq(500, s.availableCredit("C1"), "credit after valid purchase");
        });

        test("failed purchase for missing stock changes nothing", () -> {
            BnplSystem s = fresh(new TestClock());
            s.addProduct("P", "M1", "Item", 1000, 2);
            s.addCustomer("C1", "Asha", 1_000_000);
            expectThrows(OutOfStockException.class, () -> s.buy("C1", "P", 3, "PAY_IN_3"));
            eq(2, s.stock("P"), "stock untouched");
            eq(1_000_000, s.availableCredit("C1"), "credit untouched");
            s.buy("C1", "P", 2, "PAY_IN_3");
            eq(0, s.stock("P"), "buying exactly the remaining stock works");
            expectThrows(OutOfStockException.class, () -> s.buy("C1", "P", 1, "PAY_IN_3"));
            eq(998_000, s.availableCredit("C1"), "credit only reflects the successful order");
        });

        test("blacklisted customer cannot buy but can still repay", () -> {
            BnplSystem s = seeded(new TestClock());
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            s.setBlacklisted("C1", true);
            expectThrows(CustomerBlacklistedException.class, () -> s.buy("C1", "PHONE", 1, "PAY_IN_3"));
            eq(9, s.stock("PHONE"), "blocked purchase took no stock");
            eq(40000, s.availableCredit("C1"), "blocked purchase used no credit");
            s.repay("C1", o.id(), 4000, "k1");
            eq(6000, s.totalDue("C1"), "repayment accepted while blacklisted");
            s.setBlacklisted("C1", false);
            s.buy("C1", "PHONE", 1, "PAY_IN_3");
            eq(8, s.stock("PHONE"), "purchase works again after un-blacklisting");
        });

        test("repayment goes to the oldest unpaid instalment first and releases credit", () -> {
            BnplSystem s = seeded(new TestClock());
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3"); // 3334, 3333, 3333
            Receipt r = s.repay("C1", o.id(), 3000, "k1");
            check(r.applied() == 3000 && r.orderId().equals(o.id()) && r.idempotencyKey().equals("k1"), "receipt fields");
            eq(7000, s.totalDue("C1"), "due after first repayment");
            eq(43000, s.availableCredit("C1"), "credit released");
            eq(3000, s.order("C1", o.id()).instalments().get(0).paid(), "first instalment paid so far");
            s.repay("C1", o.id(), 1000, "k2");
            OrderView v = s.order("C1", o.id());
            eq(3334, v.instalments().get(0).paid(), "first instalment settled");
            eq(666, v.instalments().get(1).paid(), "rest spills into the second instalment");
            eq(0, v.instalments().get(2).paid(), "third untouched");
            eq(6000, s.totalDue("C1"), "due after second repayment");
            eq(44000, s.availableCredit("C1"), "credit after second repayment");
        });

        test("same idempotency key applies once, a new key applies again", () -> {
            BnplSystem s = seeded(new TestClock());
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            Receipt first = s.repay("C1", o.id(), 2000, "KEY-1");
            Receipt second = s.repay("C1", o.id(), 2000, "KEY-1");
            check(first.equals(second), "a retry returns an equal receipt");
            eq(8000, s.totalDue("C1"), "applied exactly once");
            eq(42000, s.availableCredit("C1"), "credit released exactly once");
            s.repay("C1", o.id(), 2000, "KEY-2");
            eq(6000, s.totalDue("C1"), "a different key is a different repayment");
        });

        test("overpayment and non-positive amounts are rejected without any change", () -> {
            BnplSystem s = seeded(new TestClock());
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            expectThrows(InvalidRepaymentException.class, () -> s.repay("C1", o.id(), 10001, "k1"));
            expectThrows(InvalidRepaymentException.class, () -> s.repay("C1", o.id(), 0, "k2"));
            expectThrows(InvalidRepaymentException.class, () -> s.repay("C1", o.id(), -5, "k3"));
            eq(10000, s.totalDue("C1"), "nothing applied by rejected repayments");
            eq(40000, s.availableCredit("C1"), "credit unchanged by rejected repayments");
            s.repay("C1", o.id(), 10000, "k4");
            eq(0, s.totalDue("C1"), "exact outstanding amount is accepted");
            eq(50000, s.availableCredit("C1"), "all credit released");
            expectThrows(InvalidRepaymentException.class, () -> s.repay("C1", o.id(), 1, "k5"));
        });

        test("overdue comes from the injected clock: strictly after the due date", () -> {
            TestClock clock = new TestClock();
            BnplSystem s = seeded(clock);
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3"); // due day 30, 60, 90
            eq(0, s.overdue("C1"), "day 0");
            clock.advanceDays(30);
            eq(0, s.overdue("C1"), "day 30: due today is not overdue yet");
            clock.advanceDays(1);
            eq(3334, s.overdue("C1"), "day 31: first instalment overdue");
            s.repay("C1", o.id(), 1000, "k1");
            eq(2334, s.overdue("C1"), "partial payment reduces overdue");
            clock.advanceDays(30);
            eq(5667, s.overdue("C1"), "day 61: two instalments overdue, 1000 already paid");
            clock.advanceDays(30);
            eq(9000, s.overdue("C1"), "day 91: everything overdue");
            eq(9000, s.totalDue("C1"), "total due equals overdue once all dates have passed");
            s.repay("C1", o.id(), 5000, "k2");
            eq(4000, s.overdue("C1"), "repayment reduces overdue");
        });

        test("dues add up across orders and repaying one order leaves the other alone", () -> {
            BnplSystem s = seeded(new TestClock());
            s.addProduct("CASE", "M1", "Case", 2000, 10);
            OrderView a = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            OrderView b = s.buy("C1", "CASE", 2, "PAY_IN_2");
            eq(14000, s.totalDue("C1"), "dues of both orders");
            eq(36000, s.availableCredit("C1"), "credit across both orders");
            s.repay("C1", b.id(), 4000, "k1");
            eq(10000, s.totalDue("C1"), "only order b reduced");
            eq(0, s.order("C1", b.id()).outstanding(), "order b settled");
            eq(10000, s.order("C1", a.id()).outstanding(), "order a untouched");
        });

        test("unknown ids, unknown plan and bad quantity", () -> {
            BnplSystem s = seeded(new TestClock());
            s.addCustomer("C2", "Ben", 50000);
            OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
            expectThrows(NotFoundException.class, () -> s.buy("NOPE", "PHONE", 1, "PAY_IN_3"));
            expectThrows(NotFoundException.class, () -> s.buy("C1", "NOPE", 1, "PAY_IN_3"));
            expectThrows(NotFoundException.class, () -> s.buy("C1", "PHONE", 1, "NO_SUCH_PLAN"));
            expectThrows(NotFoundException.class, () -> s.repay("C1", "O-none", 100, "k1"));
            expectThrows(NotFoundException.class, () -> s.repay("C2", o.id(), 100, "k2"));
            expectThrows(NotFoundException.class, () -> s.totalDue("NOPE"));
            expectThrows(IllegalArgumentException.class, () -> s.buy("C1", "PHONE", 0, "PAY_IN_3"));
            eq(9, s.stock("PHONE"), "failed calls changed nothing");
            eq(10000, s.totalDue("C1"), "order of C1 untouched by C2's attempt");
            check(new NotFoundException("x") instanceof BnplException, "NotFoundException is a BnplException");
        });

        test("a plan registered at runtime is used by the next purchase", () -> {
            TestClock clock = new TestClock();
            BnplSystem s = seeded(clock);
            expectThrows(NotFoundException.class, () -> s.buy("C1", "PHONE", 1, "HALF_NOW"));
            s.registerPlan(new HalfNowPlan());
            OrderView o = s.buy("C1", "PHONE", 1, "HALF_NOW");
            eq(2, o.instalments().size(), "two instalments");
            eq(5000, o.instalments().get(0).amount(), "first half");
            check(o.instalments().get(0).dueDate().equals(START), "first instalment due on the purchase date");
            check(o.instalments().get(1).dueDate().equals(START.plusDays(30)), "second due 30 days later");
            eq(0, s.overdue("C1"), "due today is not overdue");
            clock.advanceDays(1);
            eq(5000, s.overdue("C1"), "day after purchase the first half is overdue");
        });

        test("admin input is validated", () -> {
            BnplSystem s = fresh(new TestClock());
            expectThrows(NotFoundException.class, () -> s.addProduct("P", "NO-MERCHANT", "Item", 100, 1));
            expectThrows(IllegalArgumentException.class, () -> s.addProduct("P", "M1", "Item", 0, 1));
            expectThrows(IllegalArgumentException.class, () -> s.addProduct("P", "M1", "Item", 100, -1));
            expectThrows(IllegalArgumentException.class, () -> s.addCustomer("C", "A", -1));
            s.addProduct("P", "M1", "Item", 100, 0);
            eq(0, s.stock("P"), "zero stock is allowed");
        });

        test("concurrent: many buyers, one unit left, exactly one wins", () -> {
            for (int round = 0; round < 400; round++) {
                BnplSystem s = fresh(new TestClock());
                s.addProduct("LAST", "M1", "Last one", 7000, 1);
                for (int c = 0; c < 16; c++) s.addCustomer("C" + c, "N", 20000);
                List<Object> results = parallel(16, i -> s.buy("C" + i, "LAST", 1, "PAY_IN_3"));
                eq(1, countOk(results), "successful buyers in round " + round);
                eq(15, countFailed(results, OutOfStockException.class), "losers get OutOfStockException");
                eq(0, s.stock("LAST"), "stock never negative");
                long spent = 0;
                for (int c = 0; c < 16; c++) spent += 20000 - s.availableCredit("C" + c);
                eq(7000, spent, "only the winner used credit");
            }
        });

        test("concurrent: one customer, many threads, credit never exceeds the limit", () -> {
            for (int round = 0; round < 10; round++) {
                BnplSystem s = fresh(new TestClock());
                s.addProduct("P", "M1", "Item", 100, 1000);
                s.addCustomer("C1", "Asha", 1000);
                List<Object> results = parallel(40, i -> s.buy("C1", "P", 1, "PAY_IN_3"));
                eq(10, countOk(results), "orders that fit the limit in round " + round);
                eq(30, countFailed(results, InsufficientCreditException.class), "the rest are rejected");
                eq(0, s.availableCredit("C1"), "credit exactly used, never negative");
                eq(990, s.stock("P"), "stock matches the successful orders");
                eq(1000, s.totalDue("C1"), "dues match the successful orders");
            }
        });

        test("concurrent: the same idempotency key from many threads applies once", () -> {
            for (int round = 0; round < 10; round++) {
                BnplSystem s = seeded(new TestClock());
                OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
                List<Object> results = parallel(12, i -> s.repay("C1", o.id(), 1000, "SAME-KEY"));
                eq(12, countOk(results), "every duplicate call returns normally");
                for (Object r : results) check(r.equals(results.get(0)), "all duplicates get an equal receipt");
                eq(9000, s.totalDue("C1"), "applied exactly once in round " + round);
                eq(41000, s.availableCredit("C1"), "credit released exactly once");
            }
        });

        test("concurrent: racing repayments can never overpay the order", () -> {
            for (int round = 0; round < 10; round++) {
                BnplSystem s = seeded(new TestClock());
                OrderView o = s.buy("C1", "PHONE", 1, "PAY_IN_3");
                List<Object> results = parallel(30, i -> s.repay("C1", o.id(), 1000, "key-" + i));
                eq(10, countOk(results), "only ten repayments of 1000 fit in round " + round);
                eq(20, countFailed(results, InvalidRepaymentException.class), "the rest are rejected as overpayment");
                eq(0, s.totalDue("C1"), "order fully paid, not beyond");
                eq(50000, s.availableCredit("C1"), "credit back to the limit, not above");
            }
        });

        System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
        System.exit(passed.get() == total.get() ? 0 : 1);
    }
}
` }
  ],
  run: 'javac -d out *.java && java -cp out Tests',
  rubric: [
    { id: 'core', label: 'Core flows work', points: 20, full: "buy, instalment split, repay, totalDue, availableCredit and order queries behave exactly as the brief says, and the provided tests for these flows pass." },
    { id: 'invariants', label: 'Invariants and edge cases', points: 20, full: "Boundaries are right (credit equal to total, last unit of stock, overdue on the due date), failed purchases change nothing, overpayment and bad input are rejected, and the remainder rule holds for every total." },
    { id: 'concurrency', label: 'Concurrency safety', points: 20, full: "Credit check, stock reservation and order creation are one atomic step per customer, the idempotency lookup and the application of money are atomic, lock order is consistent, and the concurrent tests pass on every run." },
    { id: 'extensibility', label: 'Extensibility of plans', points: 15, full: "InstalmentPlan is a real strategy resolved by name from a registry; adding a plan touches no existing class, and buy contains no plan-specific branches." },
    { id: 'errors', label: 'Error handling', points: 10, full: "Each failure uses the specific exception type, validation happens before any state change, and no failure leaves partial state." },
    { id: 'quality', label: 'Code quality and naming', points: 8, full: "Small cohesive classes with clear names, money kept in long minor units, immutable value types, no duplicated logic, and locks documented by the invariant they protect." },
    { id: 'own-tests', label: 'Own tests or demo', points: 4, full: "A runnable main or extra tests that exercise at least one case the provided tests do not, such as your bonus feature." },
    { id: 'bonus', label: 'Bonus work', points: 3, full: "At least one bonus item is implemented cleanly without weakening the core guarantees." }
  ],
  checked: '2026-12-15'
});
