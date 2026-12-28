SDH.addTopic({
  id: 'oop-principles',
  track: 'lld',
  kind: 'concept',
  title: 'OOP Principles in Practice',
  subtitle: 'Encapsulation, abstraction, composition, polymorphism and low coupling: the habits that make classes safe to change.',
  level: 1,
  minutes: 40,
  importance: 3,
  tags: ['oop', 'encapsulation', 'composition', 'polymorphism', 'coupling', 'cohesion', 'java'],
  prereqs: [],
  related: ['solid', 'patterns-structural', 'patterns-behavioral', 'uml-and-modeling', 'lld-interview-framework'],
  summary: 'Object-oriented design is less about memorising four pillars and more about one goal: let the code change without breaking itself. This topic turns encapsulation, abstraction, inheritance versus composition, polymorphism, coupling and cohesion, the Law of Demeter and tell-do-not-ask into concrete before/after Java refactors you can reproduce on a whiteboard.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: code that fights back',
      blocks: [
        { t: 'p', text: "Imagine a parking-lot system written in a hurry. A `Ticket` class has public fields. A 400-line `ParkingManager` reads them, computes fees with a chain of `if (vehicle.type == ...)`, and writes the results back. A new requirement arrives: electric vehicles get the first hour free. You open `ParkingManager`, find three places that compute fees, change two of them, forget the third, and a customer is overcharged in production. Nothing in the language stopped you." },
        { t: 'p', text: "That pain has a name: **the design does not localise change**. Every fact (how a fee is computed, what a valid balance is, who can mutate a ticket) is smeared across many files, so one change touches many places and any place can be wrong. Object-oriented design exists to do the opposite: put each fact in exactly one place, hide it behind a small surface, and let the rest of the program talk to that surface." },
        { t: 'p', text: "Interviewers do not ask LLD questions to see whether you can recite 'encapsulation, abstraction, inheritance, polymorphism'. They watch whether the classes you draw would survive the follow-up requirement they are about to throw at you ('now add monthly passes', 'now support UPI as well as cards'). This topic is the toolbox behind that survival." },
        { t: 'callout', kind: 'analogy', title: 'A car, not an engine bay', text: "You drive a car through a steering wheel, pedals and a gear selector. You do not reach into the engine and adjust the fuel injectors while driving. The car's makers can swap the engine for an electric motor and your driving skills still work. The pedals are the *interface*; the engine is the *hidden implementation*. Good classes are cars." },
        { t: 'h', text: 'The goal behind every principle' },
        { t: 'list', ordered: false, items: [
          "**Low coupling:** a change in class A rarely forces a change in class B.",
          "**High cohesion:** everything inside a class belongs together; you can describe its job in one sentence without the word 'and'.",
          "**Protected invariants:** it is impossible, not merely discouraged, to put an object into an invalid state.",
          "**Replaceable parts:** a new payment method, pricing rule or notification channel is a new class, not an edit across ten files."
        ] },
        { t: 'p', text: "Everything that follows (the four pillars, composition over inheritance, Demeter, tell-do-not-ask) is a technique for reaching those four properties. Hold them in mind and the rules stop feeling arbitrary. The next topic, [[solid]], is the same ideas packaged as five checkable rules." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Encapsulation and abstraction: hide state, expose behaviour',
      blocks: [
        { t: 'p', text: "**Encapsulation** means an object owns its data and is the only code allowed to change it. Fields are private; the outside world uses methods that enforce the rules. The point is not hiding for its own sake. It is that the *invariants* (a balance never goes negative, a ticket is never exited twice) can be checked in one place." },
        { t: 'h', text: 'BEFORE: public data, rules scattered' },
        { t: 'code', lang: 'java', caption: 'Anyone can break the wallet, and every caller must remember the rules.', code: `public class Wallet {
    public double balance;          // double for money: rounding errors
}

// somewhere in CheckoutService
if (wallet.balance >= amount) {
    wallet.balance = wallet.balance - amount;
}

// somewhere else, a bug
wallet.balance -= 500;              // no check at all: negative balance` },
        { t: 'h', text: 'AFTER: private state, one door in' },
        { t: 'code', lang: 'java', caption: 'The invariant (balance >= 0) lives in exactly one class. Amounts are in minor units (paise) as long.', code: `public class InsufficientFundsException extends RuntimeException {
    public InsufficientFundsException(String message) { super(message); }
}

public final class Wallet {
    private long balancePaise;

    public Wallet(long openingBalancePaise) {
        if (openingBalancePaise < 0) throw new IllegalArgumentException("negative opening balance");
        this.balancePaise = openingBalancePaise;
    }

    public void debit(long amountPaise) {
        if (amountPaise <= 0) throw new IllegalArgumentException("amount must be positive");
        if (amountPaise > balancePaise) {
            throw new InsufficientFundsException("need " + amountPaise + " have " + balancePaise);
        }
        balancePaise -= amountPaise;
    }

    public void credit(long amountPaise) {
        if (amountPaise <= 0) throw new IllegalArgumentException("amount must be positive");
        balancePaise += amountPaise;
    }

    public long balancePaise() { return balancePaise; }
}` },
        { t: 'p', text: "Notice what was *not* added: a setter. `setBalance(long)` would reopen the door the class just closed. Prefer methods named after business actions (`debit`, `credit`, `markExited`) over generic setters. If a field is genuinely read-only after construction, make it `final`; the compiler then enforces what documentation can only request." },
        { t: 'callout', kind: 'warn', title: 'Private fields plus public getters and setters is not encapsulation', text: "A class that has a private field with a public getter and a public setter exposes exactly as much as a public field. Real encapsulation removes capability: fewer setters, no returning of internal mutable collections, behaviour next to the data it operates on." },
        { t: 'h', text: 'Leaking internals through collections' },
        { t: 'code', lang: 'java', caption: 'Returning a live list lets any caller bypass add(). Return a read-only view or a copy.', code: `import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class ParkingFloor {
    private final List<String> occupiedSpotIds = new ArrayList<>();

    // BEFORE: return occupiedSpotIds;  -> caller can clear() or add() freely

    // AFTER: unmodifiable view; mutations throw UnsupportedOperationException
    public List<String> occupiedSpots() {
        return Collections.unmodifiableList(occupiedSpotIds);
    }

    public void occupy(String spotId) {
        if (occupiedSpotIds.contains(spotId)) throw new IllegalStateException(spotId + " already occupied");
        occupiedSpotIds.add(spotId);
    }
}` },
        { t: 'p', text: "`Collections.unmodifiableList` returns a *view*: it reflects later changes made by the owner but rejects changes made by the caller. `List.copyOf(list)` returns an immutable snapshot instead. Choose a view when callers should see live data, a copy when they should see a stable picture." },
        { t: 'h', text: 'Abstraction: depend on what it does, not how' },
        { t: 'p', text: "**Abstraction** is deciding which details a caller needs and giving them a name that hides the rest. In Java you express it with interfaces and abstract classes. A checkout flow needs 'charge this amount'; it does not care whether Razorpay, Stripe or a test double does it. Encapsulation hides *data*; abstraction hides *decisions about how work is done*. They support each other: encapsulation makes the abstraction trustworthy because callers cannot sidestep it." },
        { t: 'code', lang: 'java', caption: 'The caller depends on a capability. Implementations can be swapped, faked in tests, or added later.', code: `public interface PaymentGateway {
    PaymentResult charge(String customerId, long amountPaise);
}

public record PaymentResult(boolean success, String transactionId) {}

public class CheckoutService {
    private final PaymentGateway gateway;   // abstraction, not RazorpayGateway

    public CheckoutService(PaymentGateway gateway) { this.gateway = gateway; }

    public String pay(String customerId, long amountPaise) {
        PaymentResult r = gateway.charge(customerId, amountPaise);
        if (!r.success()) throw new IllegalStateException("payment declined");
        return r.transactionId();
    }
}` },
        { t: 'callout', kind: 'tip', title: 'A good abstraction is stated in the caller\'s vocabulary', text: "Name methods for what the caller wants (`charge`, `reserveSpot`, `notify`) and avoid leaking implementation words (`executeSqlUpdate`, `postToRazorpayEndpoint`). If you cannot name the method without mentioning the technology, the abstraction is leaking." },
        { t: 'diagram', dir: 'LR', caption: 'The caller depends only on the interface. Everything to the right can change without touching CheckoutService.',
          nodes: [
            { id: 'co', label: 'CheckoutService', kind: 'service' },
            { id: 'pg', label: '<<interface>> PaymentGateway', kind: 'gateway' },
            { id: 'rz', label: 'RazorpayGateway', kind: 'external' },
            { id: 'st', label: 'StripeGateway', kind: 'external' },
            { id: 'fk', label: 'FakeGateway (tests)', kind: 'service' }
          ],
          edges: [
            { from: 'co', to: 'pg', label: 'uses' },
            { from: 'rz', to: 'pg', label: 'implements', dashed: true },
            { from: 'st', to: 'pg', label: 'implements', dashed: true },
            { from: 'fk', to: 'pg', label: 'implements', dashed: true }
          ] }
      ]
    },
    {
      id: 'inheritance-vs-composition',
      title: 'Inheritance versus composition',
      blocks: [
        { t: 'p', text: "**Inheritance** (`class B extends A`) says 'B is an A and automatically gets all of A's behaviour'. It is the strongest coupling Java offers: the subclass depends on the superclass's fields, its method call order, and every future change to it. **Composition** says 'B has an A and calls it when needed'. B can only use A's public surface, and A can be swapped at runtime." },
        { t: 'p', text: "The classic guidance is *favour composition over inheritance*. It is not 'never inherit'. It means: reach for composition first, and inherit only when there is a genuine, stable *is-a* relationship with the same contract (see the Liskov rule in [[solid]]), ideally from a class designed for extension or from an interface." },
        { t: 'h', text: 'A worked refactor: the notification class explosion' },
        { t: 'p', text: "The requirement starts simple: send an email. Then product asks for retries on failure, then logging, then both, then the same for SMS. Inheritance answers each request with a new subclass." },
        { t: 'code', lang: 'java', caption: 'BEFORE: every combination of behaviours needs its own subclass.', code: `class EmailSender {
    public void send(String to, String body) {
        System.out.println("EMAIL to " + to + ": " + body);
    }
}

class RetryingEmailSender extends EmailSender {
    @Override
    public void send(String to, String body) {
        for (int attempt = 1; attempt <= 3; attempt++) {
            try { super.send(to, body); return; }
            catch (RuntimeException e) { if (attempt == 3) throw e; }
        }
    }
}

class LoggingRetryingEmailSender extends RetryingEmailSender {
    @Override
    public void send(String to, String body) {
        long start = System.nanoTime();
        super.send(to, body);
        System.out.println("sent in " + (System.nanoTime() - start) + " ns");
    }
}

// Next: SmsSender, RetryingSmsSender, LoggingRetryingSmsSender,
// LoggingEmailSender (without retry)... N behaviours = 2^N subclasses.` },
        { t: 'p', text: "Three problems show up. Class count grows multiplicatively. Behaviour is fixed at compile time (you cannot add retry for one customer at runtime). And the subclass is welded to `EmailSender`: retry logic cannot be reused for SMS." },
        { t: 'code', lang: 'java', caption: 'AFTER: one small interface; each behaviour wraps another sender. Combine at runtime.', code: `public interface MessageSender {
    void send(String to, String body);
}

public class EmailSender implements MessageSender {
    @Override public void send(String to, String body) {
        System.out.println("EMAIL to " + to + ": " + body);
    }
}

public class SmsSender implements MessageSender {
    @Override public void send(String to, String body) {
        System.out.println("SMS to " + to + ": " + body);
    }
}

public class RetryingSender implements MessageSender {
    private final MessageSender delegate;
    private final int maxAttempts;

    public RetryingSender(MessageSender delegate, int maxAttempts) {
        this.delegate = delegate;
        this.maxAttempts = maxAttempts;
    }

    @Override public void send(String to, String body) {
        for (int attempt = 1; ; attempt++) {
            try { delegate.send(to, body); return; }
            catch (RuntimeException e) { if (attempt >= maxAttempts) throw e; }
        }
    }
}

public class LoggingSender implements MessageSender {
    private final MessageSender delegate;

    public LoggingSender(MessageSender delegate) { this.delegate = delegate; }

    @Override public void send(String to, String body) {
        long start = System.nanoTime();
        delegate.send(to, body);
        System.out.println("sent in " + (System.nanoTime() - start) + " ns");
    }
}

// Assembly at the edge of the program (composition root):
MessageSender sender = new LoggingSender(new RetryingSender(new SmsSender(), 3));
sender.send("+91-9800000001", "Your OTP is 4821");` },
        { t: 'p', text: "Four small classes now cover what needed eight or more, retry works for any channel, and the combination is chosen by wiring rather than by class hierarchy. This wrapping shape is the **Decorator** pattern ([[patterns-structural]]); here it fell out naturally from preferring composition." },
        { t: 'diagram', dir: 'TB', caption: 'Inheritance chain (left idea) replaced by interface plus wrapping (right idea).',
          nodes: [
            { id: 'ms', label: '<<interface>> MessageSender', kind: 'gateway' },
            { id: 'em', label: 'EmailSender', kind: 'service' },
            { id: 'sm', label: 'SmsSender', kind: 'service' },
            { id: 'rt', label: 'RetryingSender', kind: 'service', sub: 'has-a MessageSender' },
            { id: 'lg', label: 'LoggingSender', kind: 'service', sub: 'has-a MessageSender' }
          ],
          edges: [
            { from: 'em', to: 'ms', label: 'implements', dashed: true },
            { from: 'sm', to: 'ms', label: 'implements', dashed: true },
            { from: 'rt', to: 'ms', label: 'implements', dashed: true },
            { from: 'lg', to: 'ms', label: 'implements', dashed: true },
            { from: 'lg', to: 'rt', label: 'wraps' },
            { from: 'rt', to: 'sm', label: 'wraps' }
          ] },
        { t: 'h', text: 'When inheritance is the right tool' },
        { t: 'list', ordered: false, items: [
          "**True is-a with identical contract.** `ArrayList` is a `List` in every way a `List` promises. Inherit from an interface freely.",
          "**Template-style hooks in a class designed for extension.** An abstract `Notification` with a final `send()` skeleton and abstract `render()` ([[patterns-behavioral]], Template Method). The base class documents which methods to override.",
          "**Closed sealed hierarchies of data.** `sealed interface Shape permits Circle, Rectangle` models a fixed set of cases, and the compiler checks that a pattern-matching `switch` over it is exhaustive (the sealed types are Java 17; pattern `switch` needs Java 21)."
        ] },
        { t: 'callout', kind: 'warn', title: 'The JDK\'s own cautionary tale', text: "`java.util.Stack` extends `Vector`, so a Stack exposes `add(index, element)` and `get(index)`: you can insert in the middle of a 'stack'. The class reuses code but breaks the abstraction. Composition (a `Deque` field behind `push`/`pop`) would have been correct, which is why modern advice is to use `ArrayDeque` instead of `Stack`." }
      ]
    },
    {
      id: 'polymorphism',
      title: 'Polymorphism: replace type checks with dispatch',
      blocks: [
        { t: 'p', text: "**Polymorphism** means one call site, many behaviours: you call `vehicle.parkingFee(hours)` and the right formula runs depending on the object's real class. The JVM picks the method at runtime based on the actual object (*dynamic dispatch*), not the declared variable type. Its practical value for design is simple: **a long `if/else` or `switch` on a type or enum is usually a missing class.**" },
        { t: 'code', lang: 'java', caption: 'BEFORE: adding a vehicle type means editing this method, and every other method that switches on the type.', code: `enum VehicleType { BIKE, CAR, TRUCK }

class FeeCalculator {
    long feePaise(VehicleType type, int hours) {
        switch (type) {
            case BIKE:  return 1000L * hours;
            case CAR:   return 2000L * hours;
            case TRUCK: return 4000L * hours + 5000L;   // flat surcharge
            default: throw new IllegalArgumentException();
        }
    }
}
// Also: spotSizeFor(type), fineFor(type), displayName(type) ... all switch again.` },
        { t: 'code', lang: 'java', caption: 'AFTER: each type owns its rule. Adding a type adds a class; existing code is untouched.', code: `public interface Vehicle {
    String plate();
    long feePaise(int hours);
}

public record Bike(String plate) implements Vehicle {
    public long feePaise(int hours) { return 1000L * hours; }
}

public record Car(String plate) implements Vehicle {
    public long feePaise(int hours) { return 2000L * hours; }
}

public record Truck(String plate) implements Vehicle {
    public long feePaise(int hours) { return 4000L * hours + 5000L; }
}

// caller: no type test anywhere
long total = vehicle.feePaise(3);` },
        { t: 'sequence', caption: 'Dynamic dispatch: the caller only knows Vehicle; the Truck object decides the formula.', actors: [{ id: 'g', label: 'ExitGate' }, { id: 'v', label: 'Vehicle (a Truck)' }, { id: 'r', label: 'Receipt' }],
          steps: [
            { from: 'g', to: 'v', text: 'feePaise(3)', note: 'declared type Vehicle, runtime type Truck' },
            { from: 'v', to: 'v', text: '4000 * 3 + 5000 = 17000' },
            { from: 'v', to: 'g', text: '17000', dashed: true },
            { from: 'g', to: 'r', text: 'print(17000)' }
          ] },
        { t: 'h', text: 'Overriding versus overloading' },
        { t: 'p', text: "Interviewers like this trap. **Overriding** (same signature in a subclass) is resolved at *runtime* by the object's class. **Overloading** (same name, different parameter types in one class) is resolved at *compile time* by the declared types of the arguments. If you pass a `Car` through a variable declared as `Vehicle` to `park(Car c)` and `park(Vehicle v)`, the `Vehicle` overload is chosen, whatever the object really is." },
        { t: 'callout', kind: 'note', title: 'Not every switch is a smell', text: "A switch that appears once, at the boundary, to *create* the right object (parse 'CAR' into a `Car`) is fine; that is a factory ([[patterns-creational]]). The smell is the same switch repeated in five methods, because every new case then needs five edits. Sealed types (Java 17) plus pattern-matching `switch` (Java 21) give you a compiler-checked alternative when the set of cases is truly closed and behaviour belongs outside the types." }
      ]
    },
    {
      id: 'coupling-cohesion',
      title: 'Coupling, cohesion, Demeter and tell-do-not-ask',
      blocks: [
        { t: 'p', text: "Two measurements tell you whether a design is healthy before you run a single test. **Coupling** is how much one class must know about another; you want it low. **Cohesion** is how closely the members of one class relate to each other; you want it high. A cohesive class is easy to name and easy to reuse. A loosely coupled class can change without a ripple." },
        { t: 'table', head: ['Smell', 'Low cohesion example', 'High coupling example'], rows: [
          ['Symptom', "`OrderManager` handles pricing, emailing, PDF invoices and DB access", "`CheckoutService` calls `new RazorpayClient()` and reads its internal fields"],
          ['Cost', "You cannot change email wording without reading pricing code", "Switching gateways edits every class that mentions Razorpay"],
          ['Fix', "Split by responsibility: `PriceCalculator`, `InvoiceMailer`, `OrderRepository`", "Depend on an interface; receive the dependency through the constructor"]
        ], caption: 'Cohesion is about the inside of a class; coupling is about the arrows between classes.' },
        { t: 'h', text: 'Loosening coupling with dependency injection' },
        { t: 'code', lang: 'java', caption: 'Constructing your own collaborator hard-wires it. Receiving it keeps the class testable and swappable.', code: `// BEFORE: tightly coupled, untestable without a real SMTP server
class SignupService {
    private final SmtpMailer mailer = new SmtpMailer("smtp.company.com");
    void signup(String email) { /* ... */ mailer.send(email, "Welcome"); }
}

// AFTER: depends on an abstraction supplied from outside
interface Mailer { void send(String to, String body); }

class SignupService {
    private final Mailer mailer;
    SignupService(Mailer mailer) { this.mailer = mailer; }   // constructor injection
    void signup(String email) { /* ... */ mailer.send(email, "Welcome"); }
}

// production: new SignupService(new SmtpMailer("smtp.company.com"))
// test:       new SignupService((to, body) -> sent.add(to))` },
        { t: 'p', text: "Frameworks such as Spring automate the wiring, but the principle is plain Java: pass collaborators in, do not reach out and build them. This is the 'D' in [[solid]]." },
        { t: 'h', text: 'Law of Demeter: talk to your friends, not to strangers' },
        { t: 'p', text: "The **Law of Demeter** (the principle of least knowledge) says a method should call methods only on: itself, its parameters, objects it creates, and its direct fields. A chain like `order.getCustomer().getAddress().getCity()` makes the caller depend on three classes' structure. If `Address` is reorganised, a class far away stops compiling." },
        { t: 'code', lang: 'java', caption: 'Hide the navigation behind a method on the nearest object.', code: `// BEFORE
String city = order.getCustomer().getAddress().getCity();

// AFTER: Order exposes what callers actually need
public class Order {
    private final Customer customer;
    public String shippingCity() { return customer.shippingCity(); }
}
public class Customer {
    private final Address address;
    String shippingCity() { return address.city(); }
}
String city = order.shippingCity();` },
        { t: 'callout', kind: 'note', title: 'Streams and builders are not violations', text: "`list.stream().filter(...).map(...).toList()` chains calls, but each call returns the same kind of abstraction (a stream), and you are not navigating into someone's internals. Demeter targets *structural* chains through domain objects, not fluent APIs." },
        { t: 'h', text: 'Tell, do not ask' },
        { t: 'p', text: "**Tell-do-not-ask** says: instead of pulling data out of an object, deciding something, and pushing a result back, tell the object what you want and let it decide. Asking splits one piece of logic between caller and callee, so the rule is duplicated in every caller." },
        { t: 'code', lang: 'java', caption: 'The balance check belongs next to the balance.', code: `// BEFORE (ask): every caller re-implements the rule, and races between check and update
if (account.getBalance() >= amount) {
    account.setBalance(account.getBalance() - amount);
} else {
    throw new IllegalStateException("insufficient funds");
}

// AFTER (tell):
account.withdraw(amount);   // checks and updates inside; one place, can be made atomic` },
        { t: 'p', text: "Tell-do-not-ask also fixes the **anemic domain model** smell, where entities are bags of getters and setters and all logic lives in 'service' classes ([Fowler's description](https://www.martinfowler.com/bliki/AnemicDomainModel.html)). A `Ticket` that can `close(exitTime)` and `isOverdue(now)` is more cohesive than a `Ticket` plus a `TicketUtils` full of static helpers. Do not push this to extremes: logic that needs several aggregates or external systems (charging a card) belongs in a service that coordinates them." },
        { t: 'diagram', dir: 'LR', caption: 'Coupling shown as arrows. Left: caller knows three classes. Right: caller knows one.',
          nodes: [
            { id: 'c1', label: 'Caller', kind: 'service' },
            { id: 'o1', label: 'Order', kind: 'service' },
            { id: 'cu1', label: 'Customer', kind: 'service' },
            { id: 'ad1', label: 'Address', kind: 'service' },
            { id: 'c2', label: 'Caller (after)', kind: 'service' },
            { id: 'o2', label: 'Order.shippingCity()', kind: 'service' }
          ],
          edges: [
            { from: 'c1', to: 'o1', label: 'getCustomer()' },
            { from: 'c1', to: 'cu1', label: 'getAddress()' },
            { from: 'c1', to: 'ad1', label: 'getCity()' },
            { from: 'c2', to: 'o2', label: 'one call' }
          ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: when these rules become over-engineering',
      blocks: [
        { t: 'p', text: "Every principle above costs something: more classes, more indirection, more files to navigate. Applying them everywhere produces the opposite pathology to the spaghetti in the intuition section: a `PaymentGatewayFactoryProviderImpl` for a program that will only ever call one gateway. Use the following checks to decide." },
        { t: 'table', head: ['Principle', 'Pay the cost when', 'Skip it when'], rows: [
          ['Interface for every class', 'Two or more implementations exist or are likely; you need a fake in tests; a boundary crosses teams', 'One implementation, internal helper, no test seam needed. Extract the interface when the second case arrives'],
          ['Composition over inheritance', 'Behaviours combine (retry + log), or you need to swap at runtime', 'A small, stable is-a family designed for extension, or a sealed data hierarchy'],
          ['Hide data behind methods', 'Any class with an invariant or shared mutable state', 'Plain data carriers: a `record Point(int x, int y)` needs no ceremony'],
          ['Polymorphism instead of switch', 'The same switch repeats; new cases are expected', 'One switch at a factory boundary, or a closed set handled by a sealed switch'],
          ['Law of Demeter wrappers', 'The chain crosses module boundaries and is repeated', 'Short chains inside one cohesive module; do not write forwarding methods for their own sake']
        ], caption: 'Principles are heuristics. The test is whether the next likely change becomes cheaper.' },
        { t: 'callout', kind: 'sde2', title: 'Design for the follow-up you can predict, not every follow-up you can imagine', text: "At SDE-2 you are expected to leave the extension points an interviewer is likely to probe (a new vehicle type, a new payment method) and to say explicitly which ones you left out on purpose ('I would not abstract the clock yet; if we need deterministic tests I would inject a `Clock`'). Over-abstraction is read as inexperience, not diligence." },
        { t: 'h', text: 'The rule of three' },
        { t: 'p', text: "A practical brake: tolerate duplication once, notice it the second time, and generalise on the third. Abstractions invented from one example are usually shaped wrong, and a wrong abstraction is more expensive to remove than duplication is to tolerate." }
      ]
    },
    {
      id: 'real-world',
      title: 'Where you already see these ideas',
      blocks: [
        { t: 'table', head: ['Idea', 'In the JDK / frameworks', 'What to notice'], rows: [
          ['Encapsulation of collections', '`Collections.unmodifiableList`, `List.copyOf`, `List.of`', 'Return views or immutable copies instead of internal lists'],
          ['Abstraction by interface', '`List`/`ArrayList`, `Map`/`HashMap`, JDBC `Connection`, SLF4J `Logger`', 'Code against `List`; swap implementation freely. JDBC and SLF4J hide whole vendors'],
          ['Composition', '`BufferedReader(new InputStreamReader(System.in))`, `Collections.synchronizedList(list)`', 'Behaviour added by wrapping, not subclassing'],
          ['Inheritance gone wrong', '`Stack extends Vector`, `Properties extends Hashtable<Object,Object>`', 'Inherited methods that break the abstraction (`Properties` accepts non-String values through `put`)'],
          ['Polymorphism', '`Comparable`/`Comparator`, `Runnable`, `Iterator`, `InputStream` subclasses', 'The caller holds the interface; the class decides behaviour'],
          ['Dependency injection', 'Spring constructor injection with `@Service`', 'Wiring is external; classes declare needs as constructor parameters'],
          ['Tell-do-not-ask', '`Map.computeIfAbsent`, `AtomicInteger.incrementAndGet`', 'You tell the object the intent; it performs check-and-update atomically']
        ], caption: 'Recognising these in code you already use makes the vocabulary stick.' },
        { t: 'p', text: "`Map.computeIfAbsent` is a clean example of the principle paying off beyond style. The 'ask' version (`if (!map.containsKey(k)) map.put(k, v)`) has a race between the check and the put in concurrent code ([[concurrency-basics]]). The 'tell' version hands the whole intent to the map, which can implement it atomically." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: how to say it and what follows',
      blocks: [
        { t: 'p', text: "OOP questions appear in two forms: direct ('explain encapsulation versus abstraction', 'why composition over inheritance?') and indirect (your class diagram in a design round either demonstrates these ideas or does not). Prepare a crisp spoken answer for each and a code example you can write in under two minutes." },
        { t: 'callout', kind: 'interview', title: '30-second answer: composition over inheritance', text: "'Inheritance couples the subclass to the parent's internals and fixes behaviour at compile time, and combinations of behaviour multiply into subclasses. With composition I depend on an interface and hold a collaborator, so I can combine behaviours by wrapping, swap them at runtime, and test each part alone. I inherit only for a real is-a with the same contract, like a class designed for extension. For example, retry and logging around a message sender: two small wrappers instead of a subclass for every combination.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: encapsulation versus abstraction', text: "'Encapsulation protects data: private state, changed only through methods that enforce invariants. Abstraction hides complexity: callers see a small interface of what to do, not how. Encapsulation is about safety of state; abstraction is about simplifying the view. A Wallet with private balance and a debit method is encapsulation; a PaymentGateway interface is abstraction.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'Is a class with private fields and getters/setters encapsulated?' (No. Remove setters, add behaviour.)",
          "'When would you still use inheritance?' (Real is-a, sealed hierarchy, template hooks in an abstract base.)",
          "'Abstract class or interface?' (Interface for a capability contract and multiple inheritance of type; abstract class when sharing state or a template skeleton. Java 8+ default methods blur this, but an interface still cannot hold instance state.)",
          "'How do you test a class that calls an external service?' (Inject an interface; use a fake.)",
          "'What is the difference between association, aggregation and composition?' (See [[uml-and-modeling]]. In short: uses, has-a with independent life, has-a with owned life.)"
        ] },
        { t: 'p', text: "In an LLD round, show these ideas through your design rather than announcing them: private state with intent-revealing methods, an interface at each point you expect variation, and constructor-injected dependencies. See them applied in [[lld-parking-lot]] (polymorphic fee rules) and [[lld-notification]] (channel abstraction and decorators), and the process wrapper in [[lld-interview-framework]]." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Getters and setters on everything.** It looks like encapsulation and delivers none. Expose behaviour, keep data private, make fields `final` where possible.",
          "**Returning internal mutable state.** A getter that returns your `ArrayList` or a `Date` hands out the keys. Return unmodifiable views, copies or immutable types (`java.time`).",
          "**Inheritance for code reuse.** If the only reason to extend is to avoid retyping a method, use composition or move the code to a helper.",
          "**Calling overridable methods from a constructor.** The subclass override runs before the subclass fields are initialised and sees default values. Make such methods `final` or `private`.",
          "**God classes.** `Manager`, `Helper`, `Util`, `Processor` that do everything. Name the one responsibility; if you cannot, split it.",
          "**Interface for everything.** An interface with one implementation and no test need is noise. Extract when variation actually appears.",
          "**Equating polymorphism with inheritance.** Lambdas and interface implementations are polymorphic with no inheritance tree at all.",
          "**Money in `double`.** Binary floating point cannot represent 0.1 exactly. Use integer minor units or `BigDecimal` with explicit rounding."
        ] }
      ]
    }
  ],
  takeaways: [
    "Object-oriented design is about localising change: each fact lives in one place behind a small surface.",
    "Real encapsulation removes capability (no raw setters, no leaked mutable collections) so invariants hold in one class.",
    "Abstraction hides how work is done behind a caller-vocabulary interface; encapsulation hides data. They reinforce each other.",
    "Favour composition: wrap collaborators behind an interface to combine behaviours at runtime instead of multiplying subclasses.",
    "Inherit only for a genuine is-a with the same contract or a deliberately designed hierarchy; java.util.Stack extends Vector is the cautionary tale.",
    "A switch on type repeated in several methods is a missing polymorphic class; one switch inside a factory is fine.",
    "Aim for low coupling and high cohesion; inject dependencies through constructors, apply Demeter to structural chains, and tell objects what to do instead of asking for their data.",
    "Principles are heuristics with a cost: extract interfaces and wrappers when variation is real, not before."
  ],
  interviewQuestions: [
    { q: 'Why favour composition over inheritance? Show an example.', level: 'SDE-2', hint: 'Think combinations of behaviour and runtime flexibility.',
      answer: [
        'Inheritance couples the subclass to parent internals and binds behaviour at compile time; combinations of features multiply subclasses.',
        'Composition holds a collaborator behind an interface: wrap RetryingSender(LoggingSender(SmsSender)) and choose the combination at wiring time.',
        'Each wrapper is tested alone and reused across channels.',
        'Still inherit for a true is-a with identical contract or an abstract template designed for extension.'
      ] },
    { q: 'What is the difference between encapsulation and abstraction? Is a class with private fields and public getters and setters encapsulated?', level: 'SDE-1', hint: 'One is about protecting state, one about hiding complexity.',
      answer: [
        'Encapsulation: private data modified only through methods that guard invariants.',
        'Abstraction: expose what an operation does through an interface, hide how.',
        'Private fields with unrestricted getters and setters expose as much as public fields; invariants cannot be enforced.',
        'Fix: remove setters, name methods after business actions (debit, markExited), return unmodifiable views of collections.'
      ] },
    { q: 'Your code has switch statements on a vehicle type in five places. How do you refactor, and when would you leave the switch alone?', level: 'SDE-2', hint: 'Replace conditional with polymorphism; one switch at a boundary may remain.',
      answer: [
        'Introduce a Vehicle interface with the varying behaviours (feePaise, spotSize) and a class per type, each owning its rules.',
        'New type means one new class; no existing method edited (open for extension).',
        'Keep one switch inside a factory that maps input (a string or enum) to the object.',
        'Leave a switch if the set is closed and behaviour is better kept outside; a sealed interface with pattern-matching switch (Java 21+) is compiler-checked.'
      ] },
    { q: 'Explain the Law of Demeter and tell-do-not-ask. How do they relate to coupling?', level: 'SDE-2', hint: 'Each reduces how much a caller knows about other classes.',
      answer: [
        'Demeter: call methods only on yourself, parameters, fields and objects you create; avoid reaching through a.getB().getC().',
        'Tell-do-not-ask: tell an object what you want rather than pulling its data to decide externally.',
        'Both reduce structural knowledge; a change inside Address no longer breaks distant callers.',
        'Side benefit: the rule lives next to the data, and can be made atomic in concurrent code.'
      ] },
    { q: 'Abstract class or interface in Java 17?', level: 'SDE-1', hint: 'State and template skeleton versus capability contract.',
      answer: [
        'Interface: a capability contract; a class may implement many; default methods allow evolution but no instance state.',
        'Abstract class: shared fields, constructors and a template skeleton with abstract hooks; single inheritance.',
        'Default to an interface, add an abstract base class only to share state or a final template method.',
        'Sealed interfaces fit closed hierarchies of data.'
      ] }
  ],
  quiz: [
    { q: 'A `Cart` class has `private List<Item> items` and `public List<Item> getItems()` returning the field directly. A bug report shows items disappearing from carts. What is the most likely cause and the best fix?', options: [
      'A caller received the live list and called clear() or remove(); return Collections.unmodifiableList(items) or List.copyOf(items) and add explicit methods like addItem.',
      'The field should be public so callers do not need the getter.',
      'The list should be made static so all carts share it.',
      'The getter should be synchronized to prevent items from disappearing.'
    ], answer: 0, explain: 'A private field with a getter that returns the mutable list gives every caller full mutation rights. Returning an unmodifiable view or copy and exposing intent-named methods restores the invariants. Making the field public makes it worse; static is unrelated; synchronized helps with threads but not with an intentional clear() from another class.' },
    { q: 'You must add retry logic and logging to an existing `SmsSender`, and later reuse the same retry for `EmailSender`. Which design best satisfies both?', options: [
      'RetryingSmsSender extends SmsSender, then copy it as RetryingEmailSender',
      'A MessageSender interface and a RetryingSender that wraps any MessageSender',
      'Add boolean flags retry and log to SmsSender and EmailSender',
      'Make SmsSender and EmailSender extend a common abstract class containing retry logic and a protected logging flag'
    ], answer: 1, explain: 'Wrapping behind a shared interface lets retry apply to any channel and combine with logging at runtime. Copying duplicates code, flags make each class do many things (low cohesion), and the abstract-class approach forces every sender to carry retry and logging whether it wants them and still cannot combine at runtime.' },
    { q: 'Given `void park(Vehicle v)` and `void park(Car c)` in one class, and `Vehicle v = new Car("KA01"); park(v);`, which method runs?', options: [
      'park(Car c), because the runtime type is Car',
      'It does not compile because of ambiguity',
      'A runtime error is thrown for ambiguity',
      'park(Vehicle v), because overload resolution uses the declared type of the argument'
    ], answer: 3, explain: 'Overloads are chosen at compile time from the static types of the arguments. The variable is declared Vehicle, so park(Vehicle) is chosen. Overriding, by contrast, dispatches on the runtime class. This asymmetry is a frequent interview trap.' },
    { q: 'A method does `if (account.getBalance() >= amt) account.setBalance(account.getBalance() - amt);`. Beyond style, what is the principal design defect?', options: [
      'It uses subtraction on a primitive',
      'The rule is externalised so every caller must repeat it, and check-then-act can interleave with other threads',
      'getBalance is too slow to call twice',
      'It should use a static helper class'
    ], answer: 1, explain: 'This is the "ask" anti-pattern: the invariant lives in callers and the check and update are not atomic. account.withdraw(amt) keeps the rule in one class and lets that class synchronise internally. Performance of the getter is irrelevant; a static helper would spread logic even further.' },
    { q: 'Which statement about `java.util.Stack extends Vector` is the best lesson for design?', options: [
      'Inheritance is always wrong in Java',
      'Stack is correct but slow',
      'It reuses code but exposes methods like get(index) and add(index, e) that violate the stack abstraction; composition would have kept the surface minimal',
      'Vector should have been final to stop subclassing'
    ], answer: 2, explain: 'The lesson is about surface area: inheriting everything leaks operations that break the intended abstraction. It is not that inheritance is always wrong, and it is not primarily about speed. Modern code uses ArrayDeque, which exposes the deque operations deliberately.' },
    { q: 'A teammate proposes an interface plus a factory plus a builder for a class `AppConfig` that has three string fields and one implementation. What is your best response?', options: [
      'Approve; every class should have an interface',
      'Reject all of it; never use patterns',
      'Ask to use inheritance instead',
      'Keep it a simple class or record; add an interface or builder when a second implementation or many optional parameters appear'
    ], answer: 3, explain: 'Abstractions pay off where variation exists. With one implementation and three fields, indirection only adds files. Extracting later is cheap, whereas a speculative abstraction often has the wrong shape. This is the rule-of-three reasoning, not a rejection of patterns.' }
  ],
  flashcards: [
    { front: 'Encapsulation (practical definition)', back: 'An object owns its state and exposes behaviour that enforces invariants; outsiders cannot put it in an invalid state. Removing setters matters more than adding private.' },
    { front: 'Abstraction versus encapsulation', back: 'Abstraction hides how work is done behind an interface; encapsulation hides and protects data. One simplifies the view, the other protects the state.' },
    { front: 'Why favour composition over inheritance?', back: 'Inheritance couples to parent internals and is fixed at compile time; composition depends on an interface, combines behaviours at runtime and tests each part alone.' },
    { front: 'When is inheritance appropriate?', back: 'A genuine is-a with the same contract, a class designed for extension (template skeleton), or a sealed closed hierarchy of data.' },
    { front: 'Overriding versus overloading dispatch', back: 'Overriding is resolved at runtime by the object\'s class; overloading is resolved at compile time by the arguments\' declared types.' },
    { front: 'Smell: the same switch on a type in many methods', back: 'A missing polymorphic class. Move each case into its own type implementing a shared interface; keep at most one switch in a factory.' },
    { front: 'Coupling and cohesion: desired direction', back: 'Low coupling between classes (changes do not ripple), high cohesion within a class (everything belongs to one responsibility).' },
    { front: 'Law of Demeter', back: 'Call methods only on yourself, your parameters, your fields and objects you create. Avoid a.getB().getC().getD(); add a method on the nearest object.' },
    { front: 'Tell, do not ask', back: 'Tell an object what to do instead of reading its data and deciding outside. Keeps rules in one place and allows atomic implementation.' },
    { front: 'Anemic domain model', back: 'Entities that are only getters and setters with logic in service classes; low cohesion. Push behaviour to the entity that owns the data.' },
    { front: 'unmodifiableList versus List.copyOf', back: 'unmodifiableList is a read-only live view of the original; List.copyOf is an immutable snapshot that does not see later changes.' },
    { front: 'Why not call overridable methods in a constructor?', back: 'The subclass override runs before subclass fields are initialised and sees default values. Make such methods final or private.' }
  ],
  resources: [
    { title: 'takeUforward: Object-oriented analysis and design (OOAD)', url: 'https://takeuforward.org/blogs/lld/object-oriented-analysis-and-designooad', type: 'article', author: 'takeUforward', why: 'Main parts of OOAD and the core object-oriented concepts.', free: true },
    { title: 'Refactoring.Guru: Code smells', url: 'https://refactoring.guru/refactoring/smells', type: 'article', author: 'Refactoring.Guru', why: 'Catalogue of smells (switch statements, feature envy, message chains) that map directly to the principles in this topic.', free: true },
    { title: 'Martin Fowler: Anemic Domain Model', url: 'https://www.martinfowler.com/bliki/AnemicDomainModel.html', type: 'article', author: 'Martin Fowler', why: 'The classic argument for putting behaviour on entities rather than in service classes.', free: true },
    { title: 'Martin Fowler: Tell Don\'t Ask', url: 'https://martinfowler.com/bliki/TellDontAsk.html', type: 'article', author: 'Martin Fowler', why: 'Short statement of the tell-do-not-ask principle with the reasoning behind it.', free: true },
    { title: 'Law of Demeter (overview)', url: 'https://en.wikipedia.org/wiki/Law_of_Demeter', type: 'article', author: 'Wikipedia', why: 'Precise formulation of the allowed receivers and the history of the principle.', free: true },
    { title: 'Java Concurrency in Practice (book home page)', url: 'https://jcip.net/', type: 'book', author: 'Brian Goetz et al.', why: 'Read after this topic when immutability and thread safety matter; the chapters on safe publication and immutability extend the encapsulation ideas here.', free: false }
  ]
});
