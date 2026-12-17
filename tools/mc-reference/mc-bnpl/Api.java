import java.time.LocalDate;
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
