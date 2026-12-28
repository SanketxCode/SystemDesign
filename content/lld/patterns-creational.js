SDH.addTopic({
  id: 'patterns-creational',
  track: 'lld',
  kind: 'concept',
  title: 'Creational Patterns: Factory, Builder, Singleton, Prototype',
  subtitle: 'Who calls new, and how do you stop that decision from leaking into every class that needs an object?',
  level: 1,
  minutes: 45,
  importance: 3,
  tags: ['design-patterns', 'factory', 'abstract-factory', 'builder', 'singleton', 'prototype', 'java'],
  prereqs: ['oop-principles', 'solid'],
  related: ['patterns-structural', 'patterns-behavioral', 'concurrency-basics', 'lld-interview-framework', 'lld-parking-lot'],
  summary: 'Creational patterns control how objects are made so that callers depend on abstractions, not concrete classes or long constructor lists. This topic covers Factory Method (and the simple factory), Abstract Factory, Builder, Singleton with its thread-safe variants and testing downsides, and Prototype, each with a before/after Java refactor and a clear rule for when it is over-engineering.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: new is a commitment',
      blocks: [
        { t: 'p', text: "The keyword `new` welds the calling code to one concrete class. Write `new EmailNotification()` in the checkout flow, the refund flow, the password-reset flow and the marketing job, and you now have four places to edit when SMS becomes a requirement. Worse, every one of those places must know how to build the object: which constructor arguments, in which order, with which defaults. Object creation is knowledge, and scattered knowledge rots." },
        { t: 'p', text: "Creational patterns move that knowledge to one place and give callers a stable way to ask for what they need. Four different problems hide under the 'creation' label, and each pattern answers one of them:" },
        { t: 'table', head: ['Problem', 'Pattern', 'One-line idea'], rows: [
          ['Caller should not choose the concrete class', 'Factory Method / simple factory', 'A method returns the interface; the choice lives behind it'],
          ['Several objects must match as a family', 'Abstract Factory', 'One factory creates a consistent set (AWS storage with AWS queue)'],
          ['Many optional parameters, invalid combinations', 'Builder', 'Assemble step by step, validate once in build()'],
          ['Exactly one instance is meaningful', 'Singleton', 'The class controls its single instance and offers global access'],
          ['Copying an existing configured object is cheaper or simpler than rebuilding', 'Prototype', 'The object clones itself']
        ], caption: 'Match the problem to the pattern, not the other way round.' },
        { t: 'callout', kind: 'analogy', title: 'A restaurant kitchen', text: "You order 'the pasta' (the interface). You do not decide which cook, which pan or which stove. The kitchen (a factory) decides, and can change its recipe without you rewriting your order. A *builder* is the sandwich counter where you add fillings one by one and the sandwich is only handed over when it is complete." },
        { t: 'p', text: "These patterns directly realise two principles from [[solid]]: Dependency Inversion (callers depend on an interface, something else creates the implementation) and Open/Closed (a new product is a new class, not an edit to callers). Be aware that they also add indirection; the 'when to use' and 'over-engineering' notes below matter as much as the mechanics." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Factory Method and the simple factory',
      blocks: [
        { t: 'p', text: "A **simple factory** is not an official Gang of Four pattern, but it is what you will write 90% of the time: a single method that takes a description and returns an implementation of an interface. The caller sees only the interface." },
        { t: 'code', lang: 'java', caption: 'BEFORE: every caller chooses and constructs a concrete class.', code: `// in CheckoutService
Notification n;
if (channel.equals("EMAIL")) n = new EmailNotification(smtpHost);
else if (channel.equals("SMS")) n = new SmsNotification(twilioKey);
else throw new IllegalArgumentException(channel);
n.send(user, "Order placed");

// the same if-chain is copied into RefundService, PasswordResetService ...` },
        { t: 'code', lang: 'java', caption: 'AFTER: one factory owns the construction knowledge; callers receive an interface.', code: `public interface Notification {
    void send(String user, String message);
}

public enum Channel { EMAIL, SMS, PUSH }

public class EmailNotification implements Notification {
    private final String smtpHost;
    public EmailNotification(String smtpHost) { this.smtpHost = smtpHost; }
    @Override public void send(String user, String message) { /* SMTP */ }
}

public class SmsNotification implements Notification {
    private final String apiKey;
    public SmsNotification(String apiKey) { this.apiKey = apiKey; }
    @Override public void send(String user, String message) { /* SMS API */ }
}

public class NotificationFactory {
    private final String smtpHost;
    private final String smsKey;

    public NotificationFactory(String smtpHost, String smsKey) {
        this.smtpHost = smtpHost;
        this.smsKey = smsKey;
    }

    public Notification create(Channel channel) {
        return switch (channel) {
            case EMAIL -> new EmailNotification(smtpHost);
            case SMS   -> new SmsNotification(smsKey);
            case PUSH  -> throw new UnsupportedOperationException("push not wired yet");
        };
    }
}

// caller
Notification n = factory.create(Channel.SMS);
n.send("asha", "Order placed");` },
        { t: 'p', text: "The `switch` did not vanish; it moved to one place where it is expected. Adding a channel edits the factory (and adds a class), not every caller. If you want even the factory closed to modification, keep a `Map<Channel, Supplier<Notification>>` and let new channels register themselves; this is how plug-in architectures work." },
        { t: 'h', text: 'Factory Method proper: let subclasses decide' },
        { t: 'p', text: "The Gang of Four **Factory Method** is narrower: a base class defines an algorithm and delegates *one creation step* to an abstract method that subclasses implement. The base class never names the concrete product. It combines creation with the Template Method idea from [[patterns-behavioral]]." },
        { t: 'code', lang: 'java', caption: 'The processing skeleton is fixed; each subclass supplies the gateway it needs.', code: `public interface PaymentGateway {
    boolean charge(String customerId, long amountPaise);
}

public abstract class PaymentProcessor {

    // the algorithm: same for everyone
    public final String process(String customerId, long amountPaise) {
        PaymentGateway gateway = createGateway();          // factory method
        boolean ok = gateway.charge(customerId, amountPaise);
        return ok ? "PAID" : "DECLINED";
    }

    protected abstract PaymentGateway createGateway();
}

public class UpiPaymentProcessor extends PaymentProcessor {
    @Override protected PaymentGateway createGateway() {
        return (customer, amount) -> { /* call UPI rails */ return true; };
    }
}

public class CardPaymentProcessor extends PaymentProcessor {
    @Override protected PaymentGateway createGateway() {
        return (customer, amount) -> { /* call card network */ return true; };
    }
}` },
        { t: 'diagram', dir: 'TB', caption: 'Factory Method: Creator declares createGateway(); each concrete creator returns its own product.',
          nodes: [
            { id: 'pp', label: 'PaymentProcessor', kind: 'service', sub: 'process(); createGateway()' },
            { id: 'up', label: 'UpiPaymentProcessor', kind: 'service' },
            { id: 'cp', label: 'CardPaymentProcessor', kind: 'service' },
            { id: 'pg', label: '<<iface>> PaymentGateway', kind: 'gateway' },
            { id: 'ug', label: 'UpiGateway', kind: 'external' },
            { id: 'cg', label: 'CardGateway', kind: 'external' }
          ],
          edges: [
            { from: 'up', to: 'pp', label: 'extends', dashed: true },
            { from: 'cp', to: 'pp', label: 'extends', dashed: true },
            { from: 'pp', to: 'pg', label: 'uses' },
            { from: 'ug', to: 'pg', label: 'implements', dashed: true },
            { from: 'cg', to: 'pg', label: 'implements', dashed: true },
            { from: 'up', to: 'ug', label: 'creates' },
            { from: 'cp', to: 'cg', label: 'creates' }
          ] },
        { t: 'callout', kind: 'tip', title: 'Static factory methods, the JDK way', text: "`List.of(...)`, `Optional.of(...)`, `Integer.valueOf(...)`, `LocalDate.now()` and `Executors.newFixedThreadPool(n)` are static factory methods. They have names (`of`, `from`, `parse`), can return cached or sub-typed instances, and can hide the concrete class. Joshua Bloch's *Effective Java* lists this as its first item for good reason." },
        { t: 'h', text: 'When to use, when it is overkill' },
        { t: 'list', ordered: false, items: [
          "**Use** when the concrete class is chosen from input (config, enum, request type), when construction needs multiple steps, or when you need to swap implementations in tests.",
          "**Over-engineering** when there is exactly one class and the constructor is trivial. A `FooFactory` that only calls `new Foo()` is noise.",
          "**Prefer** a plain function or `Supplier<T>` when the 'factory' is a single method with no state; Java lambdas make a class unnecessary."
        ] }
      ]
    },
    {
      id: 'abstract-factory',
      title: 'Abstract Factory: creating matching families',
      blocks: [
        { t: 'p', text: "When products come in **families that must be used together**, a plain factory is not enough, because a caller could mix a cloud-A storage client with a cloud-B queue client. An **Abstract Factory** is an interface with one creation method per product in the family. Each concrete factory returns the matching set. The classic textbook illustration is UI themes (a Windows button with a Windows checkbox); a server-side equivalent is a cloud provider layer." },
        { t: 'code', lang: 'java', caption: 'One factory per provider guarantees consistent products.', code: `public interface BlobStore { void put(String key, byte[] data); }
public interface MessageQueue { void publish(String topic, String message); }

public interface InfraFactory {
    BlobStore blobStore();
    MessageQueue queue();
}

public class AwsInfraFactory implements InfraFactory {
    @Override public BlobStore blobStore() { return (k, d) -> System.out.println("S3 put " + k); }
    @Override public MessageQueue queue()  { return (t, m) -> System.out.println("SQS " + t + ": " + m); }
}

public class GcpInfraFactory implements InfraFactory {
    @Override public BlobStore blobStore() { return (k, d) -> System.out.println("GCS put " + k); }
    @Override public MessageQueue queue()  { return (t, m) -> System.out.println("PubSub " + t + ": " + m); }
}

public class ReportUploader {
    private final BlobStore store;
    private final MessageQueue queue;

    public ReportUploader(InfraFactory infra) {      // one decision, one parameter
        this.store = infra.blobStore();
        this.queue = infra.queue();
    }

    public void upload(String name, byte[] pdf) {
        store.put(name, pdf);
        queue.publish("reports", name);
    }
}

// composition root
InfraFactory infra = "gcp".equals(System.getenv("CLOUD")) ? new GcpInfraFactory() : new AwsInfraFactory();
new ReportUploader(infra).upload("q3.pdf", new byte[0]);` },
        { t: 'p', text: "Factory Method creates **one product** by subclassing; Abstract Factory creates **a family of products** by composition (you hold a factory object). In practice an Abstract Factory is often implemented with several Factory Methods inside it. JDK echoes: `javax.xml.parsers.DocumentBuilderFactory` produces parsers that fit together, and JDBC's `Connection` acts as a factory for `Statement` and `PreparedStatement` objects matching the driver." },
        { t: 'callout', kind: 'warn', title: 'Cost of adding a product', text: "Adding a new *family* (Azure) is easy: a new factory class. Adding a new *product type* (a cache client) means editing the interface and every factory. Use Abstract Factory only when families are the likely axis of change and product types are stable." }
      ]
    },
    {
      id: 'builder',
      title: 'Builder: taming constructors with many options',
      blocks: [
        { t: 'p', text: "Some objects have a handful of required fields and many optional ones. Constructors fail here in a specific way: the **telescoping constructor**. Every added option multiplies overloads, positional arguments of the same type are easy to swap, and invalid combinations are only detected at runtime, if at all." },
        { t: 'code', lang: 'java', caption: 'BEFORE: which boolean is which? Easy to swap arguments and nothing validates the combination.', code: `Order order = new Order("o-881", "cust-7", 199900L, true, false, null, 3, "WELCOME10");
// isGift? needsInvoice? ... reader has to open the constructor to know` },
        { t: 'code', lang: 'java', caption: 'AFTER: named steps, defaults, and one place for validation. The product is immutable.', code: `public final class Order {
    private final String id;
    private final String customerId;
    private final long totalPaise;
    private final boolean gift;
    private final String couponCode;      // optional, may be null
    private final int priority;

    private Order(Builder b) {
        this.id = b.id;
        this.customerId = b.customerId;
        this.totalPaise = b.totalPaise;
        this.gift = b.gift;
        this.couponCode = b.couponCode;
        this.priority = b.priority;
    }

    public String id() { return id; }
    public long totalPaise() { return totalPaise; }
    public boolean isGift() { return gift; }
    public String couponCode() { return couponCode; }
    public int priority() { return priority; }
    public String customerId() { return customerId; }

    public static Builder builder(String id, String customerId, long totalPaise) {
        return new Builder(id, customerId, totalPaise);
    }

    public static final class Builder {
        private final String id;
        private final String customerId;
        private final long totalPaise;
        private boolean gift = false;
        private String couponCode;
        private int priority = 5;

        private Builder(String id, String customerId, long totalPaise) {
            this.id = id;
            this.customerId = customerId;
            this.totalPaise = totalPaise;
        }

        public Builder gift(boolean gift) { this.gift = gift; return this; }
        public Builder coupon(String code) { this.couponCode = code; return this; }
        public Builder priority(int priority) { this.priority = priority; return this; }

        public Order build() {
            if (totalPaise <= 0) throw new IllegalStateException("total must be positive");
            if (priority < 1 || priority > 10) throw new IllegalStateException("priority 1..10");
            return new Order(this);
        }
    }
}

// usage reads like a sentence
Order order = Order.builder("o-881", "cust-7", 199_900L)
        .gift(true)
        .coupon("WELCOME10")
        .priority(3)
        .build();` },
        { t: 'p', text: "Required fields go in the `builder(...)` factory so they cannot be forgotten; optional ones have defaults and chainable setters. `build()` is the single choke point for cross-field validation, which also makes the resulting `Order` safe to share between threads because it is immutable ([[concurrency-basics]])." },
        { t: 'sequence', caption: 'The builder collects state step by step; build() validates and hands over an immutable object.', actors: [{ id: 'c', label: 'Client' }, { id: 'b', label: 'Order.Builder' }, { id: 'o', label: 'Order' }],
          steps: [
            { from: 'c', to: 'b', text: 'builder(id, cust, total)' },
            { from: 'c', to: 'b', text: 'gift(true).coupon("WELCOME10")', note: 'each call returns this' },
            { from: 'c', to: 'b', text: 'build()' },
            { from: 'b', to: 'b', text: 'validate total, priority' },
            { from: 'b', to: 'o', text: 'new Order(this)' },
            { from: 'o', to: 'c', text: 'immutable Order', dashed: true }
          ] },
        { t: 'h', text: 'Builders you already use' },
        { t: 'list', ordered: false, items: [
          "`StringBuilder` accumulates pieces and `toString()` produces the immutable `String`. It is a builder for strings, which is also why concatenating in a loop with `+` is slow.",
          "`java.net.http.HttpRequest.newBuilder(uri).header(...).POST(...).build()` and `HttpClient.newBuilder()`.",
          "`Stream.builder()`, `Locale.Builder`, `ProcessBuilder`, and Lombok's `@Builder`.",
          "Records (`record Point(int x, int y)`) cover small cases; for more than four or five fields, or optional ones, a builder reads better."
        ] },
        { t: 'callout', kind: 'note', title: 'Builder vs. telescoping constructors vs. setters', text: "A no-arg constructor with setters is the 'JavaBeans' style. It is concise, but the object is mutable, can be observed half-built, and cannot enforce required fields. A builder gives named arguments, validation and an immutable result. Choose a builder when you have roughly more than four parameters with several optional, or when the object must be immutable and valid on creation." }
      ]
    },
    {
      id: 'singleton',
      title: 'Singleton: one instance, and why it is controversial',
      blocks: [
        { t: 'p', text: "A **Singleton** ensures a class has one instance and gives a global access point. Legitimate uses are real: a process-wide configuration, a metrics registry, a thread pool, a hardware gateway. The JDK itself has one: `Runtime.getRuntime()` returns the single `Runtime` for the JVM. In LLD interviews, a singleton typically appears for a `ParkingLot`, `Logger`, `IdGenerator` or `Config`. The trap is writing it badly, so know the variants cold." },
        { t: 'h', text: 'Variant 1: eager initialisation' },
        { t: 'code', lang: 'java', code: `public final class AppConfig {
    private static final AppConfig INSTANCE = new AppConfig();   // created when class loads
    private AppConfig() { }
    public static AppConfig getInstance() { return INSTANCE; }
}` },
        { t: 'p', text: "Simple and thread-safe, because the JVM guarantees class initialisation happens once, under a lock. Downside: created even if never used, and any exception during construction fails class loading." },
        { t: 'h', text: 'Variant 2: the initialization-on-demand holder' },
        { t: 'code', lang: 'java', code: `public final class MetricsRegistry {
    private MetricsRegistry() { }

    private static class Holder {
        static final MetricsRegistry INSTANCE = new MetricsRegistry();
    }

    public static MetricsRegistry getInstance() { return Holder.INSTANCE; }
}` },
        { t: 'p', text: "Lazy and lock-free in your code: the nested `Holder` class is not loaded until `getInstance()` first runs, and the JVM's class-initialisation lock guarantees one safe construction. This is the idiom to prefer when you want laziness." },
        { t: 'h', text: 'Variant 3: double-checked locking' },
        { t: 'code', lang: 'java', caption: 'The volatile is mandatory. Without it another thread can see a non-null reference to a half-constructed object.', code: `public final class ConnectionPool {
    private static volatile ConnectionPool instance;

    private ConnectionPool() { }

    public static ConnectionPool getInstance() {
        ConnectionPool local = instance;               // one volatile read on the fast path
        if (local == null) {
            synchronized (ConnectionPool.class) {
                local = instance;
                if (local == null) {
                    instance = local = new ConnectionPool();
                }
            }
        }
        return local;
    }
}` },
        { t: 'p', text: "`instance = new ConnectionPool()` is really three steps: allocate memory, run the constructor, publish the reference. Without `volatile`, the compiler or CPU may reorder them so the reference is published *before* the constructor completes, and a second thread passing the first null-check uses a broken object. `volatile` forbids that reordering under the Java Memory Model (Java 5 onward). Pre-Java-5 DCL was genuinely broken, which is why the pattern has a bad reputation." },
        { t: 'h', text: 'Variant 4: the enum singleton' },
        { t: 'code', lang: 'java', code: `public enum IdGenerator {
    INSTANCE;

    private final java.util.concurrent.atomic.AtomicLong next = new java.util.concurrent.atomic.AtomicLong();

    public long nextId() { return next.incrementAndGet(); }
}

long id = IdGenerator.INSTANCE.nextId();` },
        { t: 'p', text: "Joshua Bloch recommends this as the best default: the JVM guarantees one instance, serialization cannot create a second one, and reflection cannot instantiate an enum. Limits: it cannot extend a class (it may implement interfaces), and initialisation is eager." },
        { t: 'table', head: ['Variant', 'Lazy', 'Thread-safe', 'Survives reflection and serialization', 'Use when'], rows: [
          ['Eager static final', 'No', 'Yes', 'No (needs readResolve and guards)', 'Cheap to create, always needed'],
          ['Holder idiom', 'Yes', 'Yes', 'No', 'Need laziness, no inheritance constraint'],
          ['Double-checked locking + volatile', 'Yes', 'Yes', 'No', 'Need laziness plus a non-class-init trigger or parameters'],
          ['Enum', 'No', 'Yes', 'Yes', 'Default choice when no base class is needed'],
          ['Synchronized getInstance()', 'Yes', 'Yes', 'No', 'Correct but takes a lock on every call; avoid on hot paths']
        ], caption: 'Singleton variants compared.' },
        { t: 'h', text: 'Why Singleton is called an anti-pattern' },
        { t: 'list', ordered: false, items: [
          "**Hidden dependencies.** A class calling `Config.getInstance()` does not declare it needs a config. Reading the constructor tells you nothing, which breaks the dependency-inversion habit from [[solid]].",
          "**Hard to test.** State leaks between tests because the instance lives for the JVM. You cannot substitute a fake without static tricks. Two tests that both mutate the singleton become order-dependent.",
          "**Global mutable state.** Any code can change it, from any thread. Concurrency bugs ([[concurrency-basics]]) become action at a distance.",
          "**Violates SRP.** The class manages its own lifecycle in addition to its job.",
          "**Not truly one per application.** One per class loader; Spring and app servers may have several; distributed deployments have one per JVM."
        ] },
        { t: 'code', lang: 'java', caption: 'Better: one instance, but injected. The class is not a singleton; the application merely creates it once.', code: `public interface IdGenerator { long nextId(); }

public class InMemoryIdGenerator implements IdGenerator {
    private final java.util.concurrent.atomic.AtomicLong next = new java.util.concurrent.atomic.AtomicLong();
    @Override public long nextId() { return next.incrementAndGet(); }
}

public class TicketService {
    private final IdGenerator ids;
    public TicketService(IdGenerator ids) { this.ids = ids; }
}

// main(): create ONE InMemoryIdGenerator and pass it to everyone who needs it.
// Spring does exactly this: beans are singleton-scoped by default,
// but the classes themselves have ordinary public constructors.` },
        { t: 'callout', kind: 'sde2', title: 'The answer that impresses', text: "Write the singleton correctly (holder or enum), then add: 'In real code I prefer to create one instance in the composition root and inject it, so the class stays testable. A language-level singleton is a last resort for things like Runtime that are truly process-wide.' That shows you know the pattern and its cost." }
      ]
    },
    {
      id: 'prototype',
      title: 'Prototype: copy a configured object',
      blocks: [
        { t: 'p', text: "**Prototype** creates new objects by copying an existing one, instead of building from scratch. It pays off when construction is expensive (loaded from a database, parsed from a file) or when you want many variations of one carefully configured template: a document template, a game unit with a base stat block, a default email with placeholders." },
        { t: 'code', lang: 'java', caption: 'A copy method (or copy constructor) that deep-copies mutable parts. Mutating the clone must not affect the original.', code: `public final class EmailTemplate {
    private final String subject;
    private final String body;
    private final java.util.List<String> cc;

    public EmailTemplate(String subject, String body, java.util.List<String> cc) {
        this.subject = subject;
        this.body = body;
        this.cc = new java.util.ArrayList<>(cc);
    }

    // copy constructor: the idiomatic Java prototype
    public EmailTemplate(EmailTemplate other) {
        this(other.subject, other.body, other.cc);
    }

    public EmailTemplate withSubject(String newSubject) {
        return new EmailTemplate(newSubject, body, cc);
    }

    public EmailTemplate addCc(String address) {
        java.util.List<String> more = new java.util.ArrayList<>(cc);
        more.add(address);
        return new EmailTemplate(subject, body, more);
    }

    public String subject() { return subject; }
    public java.util.List<String> cc() { return java.util.List.copyOf(cc); }
}

EmailTemplate welcome = new EmailTemplate("Welcome", "Hi {name}", java.util.List.of("support@co.com"));
EmailTemplate premiumWelcome = welcome.withSubject("Welcome to Premium").addCc("sales@co.com");` },
        { t: 'callout', kind: 'warn', title: 'Avoid Cloneable', text: "`java.lang.Cloneable` and `Object.clone()` are widely considered broken: `clone` is protected, does a shallow copy by default, bypasses constructors (so final fields and invariants are awkward), and has no interface method. Prefer a copy constructor, a static `copyOf`, or a `withX` method. Bloch's *Effective Java* gives the long argument; interviewers like hearing 'shallow versus deep copy' and the reason you avoid `clone()`." },
        { t: 'p', text: "Shallow copy duplicates the object but shares references to its mutable fields; deep copy duplicates the whole object graph. Forget to deep-copy the `cc` list above and two templates would silently share one list. When objects are immutable (records, `List.of`), copying degenerates into sharing, and Prototype is rarely needed at all; this is a big reason it is the least common creational pattern in modern Java." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and choosing between them',
      blocks: [
        { t: 'compare', title: 'Factory vs Builder vs Singleton: what you pay', items: [
          { name: 'Factory (simple, method, abstract)', pros: ['Callers depend on interfaces', 'One place to change when types change', 'Swappable in tests'], cons: ['Extra class and indirection', 'The switch or registry still needs maintenance', 'Abstract Factory is costly to extend with new product types'], useWhen: 'The concrete class depends on input or environment, or you need a seam for tests.' },
          { name: 'Builder', pros: ['Readable construction, named arguments', 'Validation in one place', 'Immutable result'], cons: ['Doubles the code for the class (builder boilerplate)', 'Runtime, not compile-time, check of required fields unless required ones go in the entry method'], useWhen: 'Many optional parameters or invariants across fields.' },
          { name: 'Singleton', pros: ['Guarantees one instance', 'Easy global access', 'Lazy creation possible'], cons: ['Hidden dependency and global state', 'Test pollution', 'Concurrency risks on mutable state'], useWhen: 'A genuinely process-wide resource; prefer one injected instance over a static accessor.' }
        ] },
        { t: 'h', text: 'Decision guide' },
        { t: 'table', head: ['Smell in the code', 'Reach for'], rows: [
          ['new ConcreteClass() appears in many places, selected by a string or enum', 'Simple factory or Factory Method'],
          ['Two or more objects must always match (same vendor, same theme)', 'Abstract Factory'],
          ['Constructor with 5+ parameters, several optional, or boolean flag arguments', 'Builder'],
          ['Need exactly one shared instance (config, registry)', 'One injected instance first; Singleton variant only if truly global'],
          ['Need many near-identical objects from a configured template', 'Copy constructor or withX methods (Prototype)'],
          ['Constructor is 3 plain arguments', 'Nothing; use new. No pattern is the best pattern here']
        ], caption: 'Creational patterns by code smell.' },
        { t: 'callout', kind: 'tip', title: 'Do not stack patterns for show', text: "A `PaymentFactoryBuilderSingleton` is a joke because it is common in poor interview answers. Introduce a pattern when you can name the pain it relieves: 'this switch repeats in three services', 'this constructor has eight arguments'." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where you have met it', 'Notes'], rows: [
          ['Factory Method / static factory', '`List.of`, `Optional.of`, `Calendar.getInstance()`, `NumberFormat.getInstance()`, `Executors.newCachedThreadPool()`', 'Names and return types hide the implementation class'],
          ['Abstract Factory', '`DocumentBuilderFactory`, `SAXParserFactory`, JDBC driver producing `Connection`/`Statement`/`ResultSet`', 'A vendor family chosen once'],
          ['Builder', '`StringBuilder`, `HttpRequest.newBuilder()`, `ProcessBuilder`, `Stream.builder()`, Lombok `@Builder`, protobuf message builders', 'Mutable assembler, immutable product'],
          ['Singleton', '`Runtime.getRuntime()`, Spring beans (singleton scope)', 'Spring singleton is per container and the class is not self-enforcing'],
          ['Prototype', '`ArrayList(Collection)` copy constructors, `Arrays.copyOf`, Spring `prototype` bean scope', 'Spring creates a new instance per request for prototype-scoped beans']
        ], caption: 'Creational patterns in the JDK and Spring.' },
        { t: 'p', text: "Spring's `BeanFactory` is a factory on an industrial scale: you declare what you need and the container decides which implementation to create and when. Dependency injection frameworks are, in effect, a configurable Abstract Factory plus Singleton lifecycle management that keeps classes themselves free of static accessors." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: where creational patterns appear',
      blocks: [
        { t: 'p', text: "In LLD rounds, creational patterns show up in three predictable places: a **factory** to create vehicles, notifications, payment methods or pieces on a chess board from an input type; a **builder** for objects with many options (an order, a search query, an HTTP-like request); and a **singleton** for the top-level system object such as `ParkingLot` or `Logger`. They are rarely the centrepiece; they support the design." },
        { t: 'callout', kind: 'interview', title: '30-second answer: Singleton, thread-safe', text: "'A singleton has a private constructor and a static accessor. For thread safety I use the holder idiom, or an enum if I do not need a base class. Double-checked locking also works but the instance field must be volatile, otherwise another thread can see a partly constructed object because of instruction reordering. The downside is hidden global state and hard testing, so in real code I would create one instance in main and inject it.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: Factory versus Abstract Factory versus Builder', text: "'A factory hides which class implements an interface. An abstract factory creates a whole family of related objects that must match, like AWS storage and AWS queue. A builder is for assembling one complex object step by step with validation at the end. Factories answer which class; builders answer how to configure it.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'Why must the field be volatile in double-checked locking?' (Safe publication and reordering of allocate/construct/assign.)",
          "'Can you break a singleton?' (Reflection on the private constructor, serialization, multiple class loaders, cloning; enums defeat reflection, serialization and cloning, but each class loader still gets its own instance.)",
          "'How do you unit test code that uses a singleton?' (Inject the dependency; if static, add a reset method or wrap behind an interface.)",
          "'Factory Method versus simple factory?' (Subclass-decided creation inside a template, versus a standalone creator method.)",
          "'How would you make the factory itself open for extension?' (Registry of Suppliers, or `ServiceLoader` for plug-ins.)",
          "'Builder versus constructor with many parameters?' (Readability, immutability, validation, optional fields.)"
        ] },
        { t: 'p', text: "See factories and singletons applied in [[lld-parking-lot]] (spot and vehicle creation, one lot), [[lld-notification]] (channel factory), [[lld-logger]] (logger instances, appenders) and [[lld-chess]] (piece factory). The overall approach to choosing patterns during an interview is in [[lld-interview-framework]]." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Double-checked locking without volatile.** Compiles, passes tests on x86, fails in production. Always declare the field volatile or use the holder idiom.",
          "**Synchronizing the whole getInstance().** Correct, but every call takes a lock. Fine for rare calls, a bottleneck on hot paths.",
          "**Singleton holding mutable state with no synchronisation.** One instance is shared by all threads; protect its state with locks or atomics ([[concurrency-basics]]), or make it immutable.",
          "**Factory that returns null for unknown types.** Throw `IllegalArgumentException` or return `Optional`; null spreads NullPointerExceptions to callers.",
          "**Builder that does not validate in build().** You get the verbosity of the pattern with none of the safety.",
          "**Mutable product from a builder.** If the object can be changed after build(), you lose thread safety and the guarantee that validation still holds.",
          "**Cloneable and shallow copies.** Two prototypes sharing one mutable list is a classic hidden bug.",
          "**Pattern first, problem second.** Introducing a factory for one class, or a singleton for convenience, adds cost without benefit."
        ] }
      ]
    }
  ],
  takeaways: [
    "Creational patterns move the 'which class and how to configure it' knowledge to one place so callers depend on interfaces.",
    "A simple factory (one method choosing an implementation) covers most real needs; Factory Method adds subclass-chosen creation inside a template algorithm.",
    "Abstract Factory creates matching families of objects; adding a new family is easy, adding a new product type is expensive.",
    "Use a Builder for many optional parameters or cross-field invariants; validate in build() and return an immutable object.",
    "Thread-safe Singleton: enum or holder idiom by default; double-checked locking works only with a volatile field.",
    "Singleton hides dependencies and global state and hurts testing; prefer creating one instance in main and injecting it.",
    "Prototype in Java means copy constructors or withX methods with deep copies; avoid Cloneable.",
    "A pattern is justified by a nameable pain (a repeated switch, a long constructor), not by the interview setting."
  ],
  interviewQuestions: [
    { q: 'Implement a thread-safe Singleton in Java and explain why each variant works. Which would you choose?', level: 'SDE-2', hint: 'Enum, holder, DCL with volatile; then testing.',
      answer: [
        'Holder idiom: lazy, safe because class initialisation is atomic and the nested class loads on first access.',
        'Double-checked locking: needs volatile to forbid reordering of allocation, construction and publication.',
        'Enum: JVM-guaranteed single instance, safe against reflection and serialization, but eager and cannot extend a class.',
        'Choose enum or holder; then say that in production code I would prefer one injected instance for testability.'
      ] },
    { q: 'When would you use a Builder instead of a constructor, and how do you keep the built object valid and thread-safe?', level: 'SDE-2', hint: 'Optional parameters, invariants, immutability.',
      answer: [
        'Many parameters, several optional, or invariants that span fields (for example priority range, total positive).',
        'Required fields in the builder entry method, optional with defaults, chained setters.',
        'Validate in build(); the product has a private constructor and final fields so it is immutable.',
        'Immutability makes it safe to share across threads without locks.'
      ] },
    { q: 'You are designing a notification service that supports email, SMS and push, with more channels expected. Which creational pattern and why? How do you keep it closed to modification?', level: 'SDE-2', hint: 'Factory plus registry.',
      answer: [
        'A Notification interface and a factory that maps a Channel to an implementation, so callers never name concrete classes.',
        'To avoid editing the factory for each channel, keep a Map from Channel to Supplier and register implementations at startup (or use ServiceLoader).',
        'Constructor-inject the factory into services for testability.',
        'Mention that if each channel needs several matched collaborators (client, template renderer), an abstract factory per channel family fits.'
      ] },
    { q: 'Difference between Factory Method and Abstract Factory? Give an example of each from the JDK or your own code.', level: 'SDE-1', hint: 'One product by subclass versus a family by composition.',
      answer: [
        'Factory Method: an overridable method that creates one product; subclasses decide the class (PaymentProcessor.createGateway).',
        'Abstract Factory: an interface creating several related products so they match (InfraFactory with BlobStore and MessageQueue).',
        'Factory Method uses inheritance; Abstract Factory uses an object held by composition.',
        'JDK: DocumentBuilderFactory is abstract-factory style; List.of and Calendar.getInstance are static factory methods.'
      ] },
    { q: 'Why do many engineers call Singleton an anti-pattern, and how do you mitigate it?', level: 'SDE-2', hint: 'Hidden dependencies, global state, testing.',
      answer: [
        'A static accessor hides the dependency from the constructor signature.',
        'Global mutable state creates order-dependent tests and concurrency hazards.',
        'It couples every user to the concrete class and couples lifecycle with business logic.',
        'Mitigate: single instance created in the composition root and injected via an interface; keep the singleton immutable or internally thread-safe.'
      ] }
  ],
  quiz: [
    { q: 'A `ConfigHolder` uses double-checked locking, but its static `instance` field is declared without `volatile`. What can go wrong in production?', options: [
      'Nothing; synchronized blocks make the pattern fully safe',
      'A second thread may see a non-null reference to an object whose constructor has not finished, because publication can be reordered before construction',
      'The JVM will create two instances every time',
      'getInstance() will deadlock'
    ], answer: 1, explain: 'Allocation, construction and reference assignment can be reordered, and the unsynchronised first null-check can then see a non-null but partially constructed object. volatile prevents that reordering. The synchronized block protects only threads that enter it, not the lock-free first read.' },
    { q: 'Your team has `new Report(a, b, c, d, e, f, g)` with five optional flags in the middle, and callers keep swapping two booleans. What is the best refactor?', options: [
      'Add more constructor overloads for each combination',
      'Make all fields public so callers can set them by name',
      'Use a Builder with named steps, defaults for the optionals and validation in build()',
      'Use a Singleton to hold the defaults'
    ], answer: 2, explain: 'A builder gives named arguments (no swapped booleans), default values and a place to validate. More overloads is the telescoping-constructor problem; public fields lose invariants; a singleton is unrelated to configuration complexity.' },
    { q: 'An app supports an AWS and a GCP deployment. Storage and queue clients must come from the same provider, and a third provider is expected next quarter. Which pattern fits best?', options: [
      'Builder',
      'Prototype',
      'Singleton',
      'Abstract Factory with one factory per provider'
    ], answer: 3, explain: 'Matching families of products is the Abstract Factory use case, and adding a provider is a new factory class with no caller edits. Builder configures one object; Prototype copies; Singleton does not enforce matching.' },
    { q: 'A unit test for `TicketService` fails only when run after another test class. `TicketService` calls `IdGenerator.getInstance().nextId()`. What is the most likely cause and the best fix?', options: [
      'JUnit is flaky; rerun the tests',
      'The singleton keeps state across tests; inject an IdGenerator interface through the constructor so each test supplies a fresh instance',
      'nextId() should be synchronized',
      'The IdGenerator should be converted to a Prototype'
    ], answer: 1, explain: 'Singleton state lives for the whole JVM, so tests become order-dependent. Constructor injection of an interface removes the hidden dependency and allows fresh or fake instances per test. Synchronization addresses threading, not test isolation.' },
    { q: 'You implement `Prototype` with `Object.clone()` on a class containing a `List<String> cc`. The clone is modified and the original changes too. Why?', options: [
      'clone() performs a shallow copy, so both objects share the same list instance',
      'clone() always throws an exception for lists',
      'Lists are static fields',
      'The garbage collector merged the two objects'
    ], answer: 0, explain: 'Default clone copies field references, not the objects they point to. Mutating the shared list affects both. The fix is a copy constructor that creates a new list (deep copy) or making the field immutable.' },
    { q: 'Which statement about a plain `getInstance()` marked `synchronized` is accurate?', options: [
      'It is incorrect in Java 17',
      'It is correct and thread-safe but acquires the lock on every call, which can be a bottleneck on hot paths',
      'It is faster than the holder idiom',
      'It prevents reflection attacks'
    ], answer: 1, explain: 'Synchronizing the accessor is the simplest correct lazy singleton, and it is fine for rare calls. The cost is lock contention on every call, which the holder idiom or DCL avoids. It does nothing about reflection.' }
  ],
  flashcards: [
    { front: 'What problem do creational patterns solve?', back: 'They decouple callers from concrete classes and construction details, centralising knowledge of how objects are created.' },
    { front: 'Simple factory vs Factory Method', back: 'Simple factory: one method that returns an interface implementation chosen from input. Factory Method: abstract creation step overridden by subclasses inside a template algorithm.' },
    { front: 'Abstract Factory in one line', back: 'An interface that creates a family of related objects, so products from different vendors cannot be mixed. Easy to add a family, hard to add a product type.' },
    { front: 'Builder: when and why', back: 'Many optional parameters or cross-field invariants. Named steps, defaults, validation in build(), immutable product.' },
    { front: 'Thread-safe singleton options in Java', back: 'Enum, holder idiom (lazy), eager static final, double-checked locking with a volatile field, or synchronized getInstance().' },
    { front: 'Why volatile in double-checked locking?', back: 'It forbids reordering of allocate, construct and publish, so no thread can observe a non-null reference to a half-built object.' },
    { front: 'Singleton downsides', back: 'Hidden dependencies, global mutable state, test pollution, couples lifecycle to the class. Prefer one injected instance.' },
    { front: 'Why avoid Cloneable?', back: 'clone is protected and shallow, bypasses constructors and invariants, and has no interface method. Use copy constructors or withX methods.' },
    { front: 'Shallow versus deep copy', back: 'Shallow copies share references to mutable fields; deep copies duplicate the object graph so mutation of the copy does not affect the original.' },
    { front: 'Name a JDK builder, a singleton, and a static factory', back: 'StringBuilder or HttpRequest.newBuilder; Runtime.getRuntime(); List.of or Executors.newFixedThreadPool.' }
  ],
  resources: [
    { title: 'takeUforward: GoF design pattern categories', url: 'https://takeuforward.org/blogs/system-design/gof-design-patterns-categories-and-when-to-use-them', type: 'article', author: 'takeUforward', why: 'Explains the creational, structural and behavioral categories and the design question each answers.', free: true },
    { title: 'takeUforward: Singleton in Java and initialization trade-offs', url: 'https://takeuforward.org/blogs/lld/singleton-pattern-in-java-and-initialization-tradeoffs', type: 'article', author: 'takeUforward', why: 'Parts of a Java singleton and the trade-offs between initialization styles.', free: true },
    { title: 'takeUforward: Factory method with a Java example', url: 'https://takeuforward.org/blogs/lld/factory-method-pattern-with-a-java-example', type: 'article', author: 'takeUforward', why: 'Factory method structure with Java code.', free: true },
    { title: 'Refactoring.Guru: Factory Method', url: 'https://refactoring.guru/design-patterns/factory-method', type: 'article', author: 'Refactoring.Guru', why: 'Structure, applicability and pros/cons of Factory Method with Java examples and comparison to other creational patterns.', free: true },
    { title: 'Refactoring.Guru: Builder', url: 'https://refactoring.guru/design-patterns/builder', type: 'article', author: 'Refactoring.Guru', why: 'Step-by-step builder with a director and how it solves telescoping constructors.', free: true },
    { title: 'Refactoring.Guru: Singleton', url: 'https://refactoring.guru/design-patterns/singleton', type: 'article', author: 'Refactoring.Guru', why: 'Thread-safe Java implementation and a discussion of why Singleton violates single responsibility.', free: true },
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Full catalogue with Java code, class diagrams and relationships between patterns.', free: true },
    { title: 'Java Concurrency in Practice (book home page)', url: 'https://jcip.net/', type: 'book', author: 'Brian Goetz et al.', why: 'The authoritative explanation of safe publication and the Java memory model behind double-checked locking.', free: false }
  ]
});
