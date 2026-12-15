SDH.addTopic({
  id: 'solid',
  track: 'lld',
  kind: 'concept',
  title: 'SOLID Principles',
  subtitle: 'Five checks that tell you whether a class design will absorb the next requirement or shatter under it.',
  level: 1,
  minutes: 45,
  importance: 3,
  tags: ['solid', 'srp', 'ocp', 'lsp', 'isp', 'dip', 'clean-code', 'java'],
  prereqs: ['oop-principles'],
  related: ['patterns-behavioral', 'patterns-creational', 'patterns-structural', 'lld-interview-framework', 'uml-and-modeling'],
  summary: 'SOLID is five design principles (single responsibility, open/closed, Liskov substitution, interface segregation, dependency inversion) that keep classes small, extensible and replaceable. Each section here shows a realistic violation in Java, the refactor that fixes it, and when applying the principle is more ceremony than value.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: why a checklist at all',
      blocks: [
        { t: 'p', text: "You inherit a `PaymentService` that has grown for three years. It validates cards, calls two gateways, writes to the database, sends receipts and generates a monthly report. A product manager asks for one change: add UPI. Four engineers need to touch the same 1,800-line file, two of them break each other's merge, the card tests fail because UPI code changed a shared helper, and the receipt email now shows the wrong currency. Nothing was *wrong* with any line. The structure made every change dangerous." },
        { t: 'p', text: "SOLID, popularised by Robert C. Martin, is a set of five questions you can ask of any class or module. They do not tell you what to build; they tell you whether what you built will cope with change. If you studied [[oop-principles]] you already know the vocabulary (coupling, cohesion, abstraction). SOLID turns it into specific, checkable rules." },
        { t: 'table', head: ['Letter', 'Principle', 'Question to ask', 'Typical smell when violated'], rows: [
          ['S', 'Single Responsibility', 'How many different reasons could force this class to change?', 'God class; merge conflicts; tests need ten mocks'],
          ['O', 'Open/Closed', 'Can I add a new case without editing existing, tested code?', 'Growing if/else or switch on type'],
          ['L', 'Liskov Substitution', 'Can every subtype be used wherever the base type is expected without surprises?', 'Overrides that throw, do nothing, or check instanceof'],
          ['I', 'Interface Segregation', 'Does each client depend only on methods it really uses?', 'Fat interface; empty or throwing implementations'],
          ['D', 'Dependency Inversion', 'Do high-level policies depend on abstractions rather than concrete details?', 'new inside business logic; cannot test without a database']
        ], caption: 'The five principles as five review questions.' },
        { t: 'callout', kind: 'note', title: 'Principles, not laws', text: "SOLID is judgement guidance distilled from experience in large codebases. In a 200-line script, strict application is bureaucracy. The last section of this topic is the honest view of where to stop. Always connect a principle to a concrete change you expect; if you cannot name the change, hold back." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: S, Single Responsibility Principle',
      blocks: [
        { t: 'p', text: "**A class should have one reason to change.** Martin's wording is about *actors*: each responsibility answers to a different group of people. The accounting team changes tax rules, the design team changes invoice layout, the DBA changes storage. If one class serves all three, every group's change risks breaking another group's behaviour. SRP is not 'a class does one thing' in the sense of one method; it is 'a class serves one stakeholder concern'." },
        { t: 'code', lang: 'java', caption: 'BEFORE: three reasons to change in one class (business rule, presentation, persistence).', code: `public class Invoice {
    private final List<LineItem> items = new ArrayList<>();

    public void add(LineItem item) { items.add(item); }

    // reason 1: tax and pricing rules change (finance team)
    public long totalPaise() {
        long sum = 0;
        for (LineItem i : items) sum += i.pricePaise() * i.quantity();
        return sum + sum * 18 / 100;          // GST
    }

    // reason 2: layout changes (design team)
    public String toHtml() {
        StringBuilder sb = new StringBuilder("<table>");
        for (LineItem i : items) sb.append("<tr><td>").append(i.name()).append("</td></tr>");
        return sb.append("</table>").toString();
    }

    // reason 3: storage changes (platform team)
    public void saveToDatabase(Connection c) throws SQLException {
        // INSERT INTO invoice ...
    }
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: each class answers to one concern. Invoice keeps the domain rule; the others depend on it.', code: `public record LineItem(String name, long pricePaise, int quantity) {}

public class Invoice {
    private final List<LineItem> items = new ArrayList<>();

    public void add(LineItem item) { items.add(item); }
    public List<LineItem> items() { return List.copyOf(items); }

    public long totalPaise() {
        long sum = 0;
        for (LineItem i : items) sum += i.pricePaise() * i.quantity();
        return sum + sum * 18 / 100;
    }
}

public class InvoiceHtmlRenderer {
    public String render(Invoice invoice) {
        StringBuilder sb = new StringBuilder("<table>");
        for (LineItem i : invoice.items()) sb.append("<tr><td>").append(i.name()).append("</td></tr>");
        return sb.append("</table>").toString();
    }
}

public interface InvoiceRepository {
    void save(Invoice invoice);
}

public class JdbcInvoiceRepository implements InvoiceRepository {
    private final DataSource dataSource;
    public JdbcInvoiceRepository(DataSource dataSource) { this.dataSource = dataSource; }
    @Override public void save(Invoice invoice) { /* INSERT INTO invoice ... */ }
}` },
        { t: 'callout', kind: 'tip', title: 'Test for SRP: the "and" test and the git test', text: "Describe the class in one sentence. If it contains 'and' ('calculates totals AND renders HTML'), split. Or look at version history: if unrelated commits keep touching the same file, it has multiple reasons to change." },
        { t: 'p', text: "SRP can be over-applied. Splitting a 40-line class into five two-method classes that always change together *reduces* cohesion and makes the reader jump through files. The unit is the reason to change, not the method count. A `LineItem` record with `total()` is one responsibility even though it holds data and one calculation." }
      ]
    },
    {
      id: 'ocp',
      title: 'O: Open/Closed Principle',
      blocks: [
        { t: 'p', text: "**Software entities should be open for extension but closed for modification.** Adding behaviour should mean adding code, not editing code that already works and is already tested. The mechanism is almost always the same: identify the thing that varies, put it behind an interface (or other abstraction), and let the stable code depend on the interface." },
        { t: 'code', lang: 'java', caption: 'BEFORE: every new customer segment edits PriceCalculator and risks the others.', code: `public class PriceCalculator {
    public long finalPaise(long subtotalPaise, String customerType) {
        if (customerType.equals("REGULAR")) {
            return subtotalPaise;
        } else if (customerType.equals("PREMIUM")) {
            return subtotalPaise - subtotalPaise * 10 / 100;
        } else if (customerType.equals("EMPLOYEE")) {
            return subtotalPaise - subtotalPaise * 30 / 100;
        }
        throw new IllegalArgumentException("unknown type " + customerType);
        // Next ask: festival sale, coupon codes, first-order discount ...
    }
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: PriceCalculator is closed; new discounts are new classes.', code: `public interface DiscountPolicy {
    long discountPaise(long subtotalPaise);
}

public class NoDiscount implements DiscountPolicy {
    @Override public long discountPaise(long subtotalPaise) { return 0; }
}

public class PercentDiscount implements DiscountPolicy {
    private final int percent;
    public PercentDiscount(int percent) { this.percent = percent; }
    @Override public long discountPaise(long subtotalPaise) { return subtotalPaise * percent / 100; }
}

public class FlatOffForFirstOrder implements DiscountPolicy {
    private final long flatPaise;
    public FlatOffForFirstOrder(long flatPaise) { this.flatPaise = flatPaise; }
    @Override public long discountPaise(long subtotalPaise) { return Math.min(flatPaise, subtotalPaise); }
}

public class PriceCalculator {
    public long finalPaise(long subtotalPaise, DiscountPolicy policy) {
        return subtotalPaise - policy.discountPaise(subtotalPaise);
    }
}

// usage
long payable = new PriceCalculator().finalPaise(50_000, new PercentDiscount(10));  // 45000` },
        { t: 'p', text: "This is the **Strategy** pattern ([[patterns-behavioral]]). Where do the policies come from? Something must still map 'PREMIUM' to `new PercentDiscount(10)`. That mapping lives in one place, a factory or a configuration map, which is the only code you edit for a new segment. OCP does not remove the change; it **concentrates it at the edge** and keeps it out of tested core logic." },
        { t: 'diagram', dir: 'LR', caption: 'Closed core, open edge: the calculator never changes; new policies plug in.',
          nodes: [
            { id: 'pc', label: 'PriceCalculator', kind: 'service' },
            { id: 'dp', label: '<<interface>> DiscountPolicy', kind: 'gateway' },
            { id: 'nd', label: 'NoDiscount', kind: 'service' },
            { id: 'pd', label: 'PercentDiscount', kind: 'service' },
            { id: 'ff', label: 'FlatOffForFirstOrder', kind: 'service' },
            { id: 'new', label: 'FestivalSale (new)', kind: 'external' }
          ],
          edges: [
            { from: 'pc', to: 'dp', label: 'uses' },
            { from: 'nd', to: 'dp', dashed: true, label: 'implements' },
            { from: 'pd', to: 'dp', dashed: true, label: 'implements' },
            { from: 'ff', to: 'dp', dashed: true, label: 'implements' },
            { from: 'new', to: 'dp', dashed: true, label: 'implements' }
          ] },
        { t: 'callout', kind: 'warn', title: 'Do not guess the axis of change', text: "OCP only works if you abstract the right thing. Predicting wrong gives you an interface nobody needs and a switch you still have to edit. The cheap, reliable approach: write the simple version first; when the second or third variant arrives, you now know the axis, and the refactor is mechanical. In an interview, ask 'what is likely to vary?' and put an interface exactly there." }
      ]
    },
    {
      id: 'lsp',
      title: 'L: Liskov Substitution Principle',
      blocks: [
        { t: 'p', text: "**Anywhere you use a base type, you must be able to use a subtype without the program becoming wrong.** It is stronger than 'the code compiles'. A subtype must honour the base type's *contract*: accept at least what the base accepts (no stricter preconditions), promise at least what the base promises (no weaker postconditions), and keep its invariants. Overrides that throw `UnsupportedOperationException`, silently do nothing, or demand `instanceof` checks are the telltale signs." },
        { t: 'h', text: 'The classic: Square is not a Rectangle (when mutable)' },
        { t: 'code', lang: 'java', caption: 'BEFORE: Square compiles as a Rectangle but breaks the caller\'s assumptions.', code: `class Rectangle {
    protected int width, height;
    void setWidth(int w)  { this.width = w; }
    void setHeight(int h) { this.height = h; }
    int area() { return width * height; }
}

class Square extends Rectangle {
    @Override void setWidth(int w)  { this.width = w; this.height = w; }
    @Override void setHeight(int h) { this.width = h; this.height = h; }
}

static void stretch(Rectangle r) {
    r.setWidth(5);
    r.setHeight(2);
    // The caller reasonably expects area() == 10 for any Rectangle.
    // For a Square it is 4. Substitution broke the postcondition.
}` },
        { t: 'p', text: "Mathematically a square is a rectangle. Behaviourally, a *mutable* `Square` is not, because setting width changes height, which `Rectangle`'s contract never allowed. The fix is to model what callers need. If shapes are immutable values with an area, there is no setter to violate." },
        { t: 'code', lang: 'java', caption: 'AFTER: no shared mutation contract to break; both are safe Shapes.', code: `public sealed interface Shape permits Rectangle, Square {
    int area();
}

public record Rectangle(int width, int height) implements Shape {
    public int area() { return width * height; }
}

public record Square(int side) implements Shape {
    public int area() { return side * side; }
}` },
        { t: 'h', text: 'A payments-flavoured violation' },
        { t: 'code', lang: 'java', caption: 'BEFORE: a subtype refuses part of the contract, so the loop crashes at runtime.', code: `interface PaymentMethod {
    void pay(long amountPaise);
    void refund(long amountPaise);
}

class CardPayment implements PaymentMethod {
    public void pay(long amountPaise)    { /* charge card */ }
    public void refund(long amountPaise) { /* reverse charge */ }
}

class CashOnDelivery implements PaymentMethod {
    public void pay(long amountPaise)    { /* collected at door */ }
    public void refund(long amountPaise) {
        throw new UnsupportedOperationException("cash cannot be refunded online");
    }
}

// Caller trusts the contract:
for (PaymentMethod m : orderPayments) m.refund(100);   // blows up for COD` },
        { t: 'p', text: "The caller did nothing wrong; the subtype lied about what it can do. The fix is to stop promising `refund` to everything, which is precisely the next principle." },
        { t: 'callout', kind: 'tip', title: 'LSP smell checklist', text: "(1) An override that throws or does nothing. (2) An `instanceof` or type switch in client code to special-case a subtype. (3) A subclass that tightens a precondition ('amount must be under 1000') or weakens a promise ('may return null'). (4) A subclass that cannot honour an inherited mutator. Each of these is a vote for composition or a smaller interface." },
        { t: 'p', text: "The JDK has its own LSP violations: `Collections.unmodifiableList(...)` is a `List` whose `add` throws, so code written against `List` can fail. Java chose pragmatism and documented the exception; in your own APIs you can usually do better with a read-only interface." }
      ]
    },
    {
      id: 'isp',
      title: 'I: Interface Segregation Principle',
      blocks: [
        { t: 'p', text: "**Clients should not be forced to depend on methods they do not use.** A fat interface couples every implementer and every caller to operations they do not need, and forces stubs for the irrelevant ones. Split it into small, role-focused interfaces; a class may implement several." },
        { t: 'code', lang: 'java', caption: 'BEFORE: one big channel interface; every implementation stubs most of it.', code: `interface NotificationChannel {
    void sendEmail(String to, String subject, String body);
    void sendSms(String phone, String text);
    void sendPush(String deviceToken, String title, String body);
}

class EmailOnlyChannel implements NotificationChannel {
    public void sendEmail(String to, String subject, String body) { /* real work */ }
    public void sendSms(String phone, String text) { throw new UnsupportedOperationException(); }
    public void sendPush(String deviceToken, String title, String body) { throw new UnsupportedOperationException(); }
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: one capability per interface (or a single generic send). Refund is a separate role too.', code: `interface EmailSender { void sendEmail(String to, String subject, String body); }
interface SmsSender   { void sendSms(String phone, String text); }
interface PushSender  { void sendPush(String deviceToken, String title, String body); }

class SmtpEmailSender implements EmailSender {
    @Override public void sendEmail(String to, String subject, String body) { /* real work */ }
}

// A class that really offers two capabilities simply implements both:
class TwilioGateway implements SmsSender /* , WhatsAppSender */ {
    @Override public void sendSms(String phone, String text) { /* real work */ }
}

// And the earlier LSP problem dissolves the same way:
interface Payable { void pay(long amountPaise); }
interface Refundable extends Payable { void refund(long amountPaise); }

class CardPayment implements Refundable { /* both */
    @Override public void pay(long a) { }
    @Override public void refund(long a) { }
}
class CashOnDelivery implements Payable {
    @Override public void pay(long a) { }
}

// A refund screen asks for what it needs:
void refundAll(List<Refundable> methods) { for (Refundable r : methods) r.refund(100); }` },
        { t: 'p', text: "Now the compiler stops anyone from passing cash-on-delivery to the refund flow. A runtime crash became a compile error, which is the best kind of bug fix. The JDK shows both sides: `java.util.Collection` is reasonably sized, while `java.sql.Connection` is a famously wide interface, and implementers of `javax.swing.event.MouseInputListener`-style listeners historically relied on adapter classes to avoid empty methods." },
        { t: 'callout', kind: 'note', title: 'ISP and the client\'s point of view', text: "Design interfaces from the *caller's* needs, not the implementer's feature list. A reporting component that only reads orders should depend on `OrderReader`, not on `OrderRepository` with `save` and `delete`. This also makes mocks trivial: a one-method interface is a lambda." }
      ]
    },
    {
      id: 'dip',
      title: 'D: Dependency Inversion Principle',
      blocks: [
        { t: 'p', text: "**High-level policy should not depend on low-level detail; both should depend on abstractions.** The 'inversion' refers to the direction of the source-code dependency. Naively, `OrderService` (policy: what an order is and what happens when placed) imports `MySqlOrderRepository` (detail: how it is stored). After inversion, `OrderService` owns an interface `OrderRepository`, and the MySQL class depends on *it*. The arrow now points toward the policy." },
        { t: 'code', lang: 'java', caption: 'BEFORE: policy constructs and depends on details; cannot be tested or reused without MySQL and SMTP.', code: `public class OrderService {
    private final MySqlOrderRepository repo = new MySqlOrderRepository("jdbc:mysql://prod/orders");
    private final SmtpMailer mailer = new SmtpMailer("smtp.company.com");

    public void place(Order order) {
        repo.save(order);
        mailer.send(order.customerEmail(), "Order placed");
    }
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: abstractions owned by the policy layer; details injected from outside.', code: `public interface OrderRepository { void save(Order order); }
public interface Mailer { void send(String to, String message); }

public class OrderService {
    private final OrderRepository repo;
    private final Mailer mailer;

    public OrderService(OrderRepository repo, Mailer mailer) {
        this.repo = Objects.requireNonNull(repo);
        this.mailer = Objects.requireNonNull(mailer);
    }

    public void place(Order order) {
        repo.save(order);
        mailer.send(order.customerEmail(), "Order placed");
    }
}

public class MySqlOrderRepository implements OrderRepository { /* JDBC code */
    @Override public void save(Order order) { }
}

// Unit test: no database, no mail server
List<Order> saved = new ArrayList<>();
List<String> sent = new ArrayList<>();
OrderService svc = new OrderService(saved::add, (to, msg) -> sent.add(to));
svc.place(testOrder);` },
        { t: 'diagram', dir: 'TB', caption: 'Dependency inversion: the source-code arrows from the details now point up at the abstractions the policy owns.',
          nodes: [
            { id: 'os', label: 'OrderService (policy)', kind: 'service' },
            { id: 'or', label: '<<iface>> OrderRepository', kind: 'gateway' },
            { id: 'ml', label: '<<iface>> Mailer', kind: 'gateway' },
            { id: 'my', label: 'MySqlOrderRepository', kind: 'db' },
            { id: 'sm', label: 'SmtpMailer', kind: 'external' }
          ],
          edges: [
            { from: 'os', to: 'or', label: 'depends on' },
            { from: 'os', to: 'ml', label: 'depends on' },
            { from: 'my', to: 'or', label: 'implements', dashed: true },
            { from: 'sm', to: 'ml', label: 'implements', dashed: true }
          ] },
        { t: 'callout', kind: 'note', title: 'DIP, DI and IoC are three different things', text: "**Dependency Inversion** is the design principle (depend on abstractions). **Dependency Injection** is a technique to supply those dependencies from outside (constructor parameters). **IoC containers** (Spring, Guice) automate the injection. You can obey DIP with plain constructors and no framework, which is what you should do in an interview and in most unit tests." },
        { t: 'p', text: "Spring's `@Service` classes receiving `@Repository` interfaces through constructor injection, JDBC's `DataSource`, and SLF4J's `Logger` facade (your code logs to an interface; Logback or Log4j2 is plugged in) are all DIP in daily use. The pattern behind creating the right implementations is covered in [[patterns-creational]]." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'The honest, pragmatic view',
      blocks: [
        { t: 'p', text: "SOLID has become interview folklore, which means it is both over-quoted and under-understood. A balanced view: the principles encode real lessons, and they all cost indirection. Your job is to spend the indirection where change is likely." },
        { t: 'compare', title: 'Rigid SOLID everywhere vs. pragmatic SOLID', items: [
          { name: 'Dogmatic application', pros: ['Maximum flexibility on paper', 'Every dependency mockable'], cons: ['Dozens of tiny classes with single implementations', 'Readers chase interfaces across files', 'Abstractions guessed wrong are expensive to undo'], useWhen: 'Never as a default; maybe in a public library whose consumers you cannot see.' },
          { name: 'Pragmatic application', pros: ['Interfaces exactly at variation points and I/O boundaries', 'Small code where nothing varies', 'Refactor to a principle when a second case appears'], cons: ['Requires judgement and discipline to refactor later', 'Tests may need a seam added when first needed'], useWhen: 'Default for application code and for interviews: name the likely change, abstract exactly that.' }
        ] },
        { t: 'table', head: ['Principle', 'Most valuable when', 'Common over-application'], rows: [
          ['SRP', 'Two teams or concerns edit the same class', 'Splitting cohesive code into one-method classes'],
          ['OCP', 'A genuine, recurring axis of variation (pricing rules, channels, vehicle types)', 'Interface plus factory for something that has never varied'],
          ['LSP', 'Public hierarchies and library code where callers cannot see implementations', 'Avoiding all inheritance out of fear'],
          ['ISP', 'Interfaces implemented by many classes or consumed across modules', 'One interface per method for internal code with a single client'],
          ['DIP', 'Boundaries with I/O, time, randomness, third parties', 'Abstracting stable JDK classes such as String or List']
        ], caption: 'Where each principle earns its keep, and where it turns into ceremony.' },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Saying 'I will put an interface here because pricing rules are the most likely thing to change, and I am deliberately keeping the rest concrete' scores higher than a diagram where everything is an interface. Interviewers want to see that you can *decide* where flexibility is worth its price." },
        { t: 'h', text: 'Principles that pull against each other' },
        { t: 'list', ordered: false, items: [
          "**SRP versus cohesion.** Over-splitting scatters a concept that should be read in one place. Keep things together if they change together.",
          "**OCP versus YAGNI.** Open/closed design needs a guess about the future; 'you ain't gonna need it' says do not guess. Resolve by abstracting at the second occurrence.",
          "**DIP versus simplicity.** Every injected abstraction is another thing to wire and navigate. Reserve it for I/O boundaries and genuine variation."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'SOLID in the JDK and frameworks',
      blocks: [
        { t: 'table', head: ['Principle', 'Example', 'How it shows up'], rows: [
          ['SRP', '`java.time.LocalDate`, `DateTimeFormatter`, `ZoneId`', 'The old `java.util.Date` mixed value, formatting and zone concerns; the new API separates them'],
          ['OCP', '`Comparator`, `Collections.sort(list, comparator)`; `ExecutorService.submit(Runnable)`', 'The sorting algorithm and thread pool are closed; behaviour is plugged in'],
          ['LSP', '`List` implementations; `unmodifiableList` as the known exception', 'Callers rely on `List` contract; read-only views stretch it'],
          ['ISP', '`Iterable`, `Closeable`, `Comparable` (one-method interfaces); `RandomAccess` marker', 'Small role interfaces; the one-method ones can be implemented with lambdas'],
          ['DIP', 'SLF4J, JDBC `DataSource`, Spring constructor injection, `java.util.ServiceLoader`', 'Application code depends on an interface; the vendor is chosen at deployment']
        ], caption: 'Recognise the principles in APIs you already use.' },
        { t: 'p', text: "Frameworks also supply cautionary examples. Spring's use of interfaces such as `PlatformTransactionManager` lets one `@Transactional` annotation work with JDBC, JPA or JMS transactions: policy (demarcate a transaction) is separate from mechanism. The interface sizes in the framework reflect ISP-style splitting: `ApplicationContext` is large, but beans usually depend only on small interfaces like `ApplicationListener<E>`." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: explaining SOLID and applying it live',
      blocks: [
        { t: 'p', text: "SOLID shows up as a direct question ('explain SOLID with examples') and as a critique of your design ('which principle does this violate?'). Both reward the same preparation: one memorised violation and fix per letter, written in under two minutes, using a running domain so the story hangs together." },
        { t: 'callout', kind: 'interview', title: '30-second answer: explain SOLID', text: "'SOLID is five rules for classes that survive change. Single Responsibility: one reason to change, so I keep pricing, rendering and persistence apart. Open/Closed: add behaviour by adding classes, so discount rules sit behind an interface. Liskov: subtypes must honour the contract, so a cash-on-delivery payment cannot extend something that promises refunds. Interface Segregation: small role interfaces so nobody implements methods they do not use. Dependency Inversion: business logic depends on an interface it owns, and the database or mailer is injected. I apply them where change is likely and avoid abstracting things that never vary.'" },
        { t: 'h', text: 'Follow-ups and traps' },
        { t: 'list', ordered: false, items: [
          "'Show me an LSP violation.' (Square/Rectangle or an override that throws; explain the contract, not just the type.)",
          "'Does a switch statement always violate OCP?' (No: a single switch at a factory boundary is fine; repeated type switches are the smell.)",
          "'What is the difference between DIP and dependency injection?' (Principle versus technique.)",
          "'How does ISP relate to LSP?' (A fat interface forces empty or throwing implementations, which are LSP violations; splitting fixes both.)",
          "'Would you apply all five to a 100-line tool?' (No. Say what you would keep: testable seam at I/O, readable naming.)",
          "'Which principle matters most?' (A defensible answer: DIP and SRP buy the most testability and parallel work; OCP is where patterns come from.)"
        ] },
        { t: 'p', text: "Use the principles as a self-review step in your design: after the class diagram ([[uml-and-modeling]]), scan for 'and' in class descriptions (SRP), type switches (OCP), throwing overrides (LSP), stub methods (ISP), and `new` in core logic (DIP). Worked examples: [[lld-parking-lot]] (pricing as OCP), [[lld-vending-machine]] (state), [[lld-notification]] (ISP and DIP). The patterns that realise these principles are in [[patterns-behavioral]], [[patterns-structural]] and [[patterns-creational]]; the end-to-end process is in [[lld-interview-framework]]." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Reciting definitions without examples.** 'A class should have one reason to change' means nothing to an interviewer until you point at a class with three reasons.",
          "**Reading SRP as 'one method per class'.** The unit is a reason to change. Cohesive classes with several methods are fine.",
          "**Believing OCP means never edit a file.** You edit the composition root or factory; you avoid editing the core algorithm.",
          "**Treating LSP as 'it compiles'.** The contract (preconditions, postconditions, invariants) matters; type compatibility is only the entry ticket.",
          "**Interface per class by reflex.** Extra interfaces without variation are noise and make navigation harder.",
          "**Confusing DIP with injecting everything.** Do not invert dependencies on stable standard-library types; do invert at I/O, clock, randomness and third-party boundaries.",
          "**Applying SOLID after the fact to justify a design.** Use it as a pre-commit review while drawing, not as a post-hoc story."
        ] }
      ]
    }
  ],
  takeaways: [
    "SOLID is five review questions: reasons to change, extend without editing, substitutable subtypes, small role interfaces, depend on abstractions.",
    "SRP is about reasons to change (stakeholders), not the number of methods; test it with the 'and' test.",
    "OCP: put an interface at the real axis of variation and add behaviour by adding classes; a single factory switch is the acceptable place for the remaining edit.",
    "LSP is behavioural: a subtype that throws, ignores or tightens the contract breaks callers even if it compiles; mutable Square/Rectangle is the classic proof.",
    "ISP turns runtime failures (UnsupportedOperationException) into compile errors by splitting fat interfaces by client need.",
    "DIP means business logic owns the abstraction and details implement it; constructor injection is enough, no framework required.",
    "Spend indirection where change is likely (pricing, channels, I/O); keep stable code concrete. Over-applied SOLID is its own design failure."
  ],
  interviewQuestions: [
    { q: 'Explain SOLID with one concrete example for each principle from a single domain.', level: 'SDE-1', hint: 'Use one running domain, for example orders and payments.',
      answer: [
        'SRP: split Invoice into domain rule, HTML renderer and repository.',
        'OCP: DiscountPolicy interface so a new discount is a new class, PriceCalculator unchanged.',
        'LSP: CashOnDelivery cannot extend something that promises refund(); use Payable and Refundable.',
        'ISP: separate EmailSender, SmsSender, PushSender instead of one fat channel interface.',
        'DIP: OrderService depends on OrderRepository and Mailer interfaces, implementations injected.'
      ] },
    { q: 'Is a Square a Rectangle? What does this say about inheritance and Liskov?', level: 'SDE-2', hint: 'Think behaviour and mutation, not geometry.',
      answer: [
        'With mutable setters, Square must change both sides when one is set, breaking the Rectangle postcondition that width and height vary independently.',
        'Code that stretches a Rectangle and expects area width times height fails for Square.',
        'LSP is about contracts and behaviour, not taxonomy; a subtype must honour preconditions, postconditions and invariants.',
        'Fix: immutable shapes behind a Shape interface, or avoid the inheritance.'
      ] },
    { q: 'Your OrderService is hard to unit test because it creates a MySQL connection and an SMTP client. How do you fix it and which principles are involved?', level: 'SDE-2', hint: 'Invert the dependency and inject.',
      answer: [
        'DIP: define OrderRepository and Mailer interfaces in the policy layer and depend on them.',
        'Constructor-inject implementations; the composition root (main or Spring) wires the real ones.',
        'In tests pass lambdas or fakes; no database or mail server needed.',
        'ISP: keep each interface minimal so fakes are one-liners; SRP: the service orchestrates only.'
      ] },
    { q: 'Where would you deliberately not apply SOLID?', level: 'SDE-2', hint: 'Cost of indirection versus likelihood of change.',
      answer: [
        'Code with a single implementation and no test seam need: keep it concrete and extract an interface when a second case or a mock is required.',
        'Stable JDK types: do not wrap String or List behind your own interface.',
        'Small scripts or throwaway prototypes where speed matters more than extensibility.',
        'Never abstract an axis of change you cannot name; wait for the second occurrence.'
      ] },
    { q: 'How are ISP and LSP related, and give a code smell that signals both?', level: 'SDE-2', hint: 'Look at what an empty or throwing method implies.',
      answer: [
        'A fat interface forces implementers to stub unsupported methods, usually with UnsupportedOperationException or a no-op.',
        'Those stubs violate the contract callers rely on, which is an LSP violation.',
        'Splitting the interface into role interfaces removes the stubs and moves the error to compile time.',
        'Smell: any implementation that throws UnsupportedOperationException for an interface method.'
      ] }
  ],
  quiz: [
    { q: 'A `ReportService` class generates a sales report, formats it as PDF, and uploads it to S3. Marketing wants a new PDF layout, and ops wants to move storage to Azure. Which principle does this class most clearly violate?', options: [
      'Open/Closed',
      'Liskov Substitution',
      'Single Responsibility',
      'Interface Segregation'
    ], answer: 2, explain: 'Two different stakeholders (marketing for layout, ops for storage) would change the same class: multiple reasons to change. Splitting into data assembly, renderer and storage uploader fixes it. OCP could also be involved for the storage choice, but the core issue the scenario shows is mixed responsibilities.' },
    { q: 'Each time the business adds a new shipping carrier, a developer edits a `switch (carrier)` in `ShippingCostCalculator`, and regression bugs follow. What is the most appropriate refactor?', options: [
      'Move the switch to a static utility class',
      'Add a ShippingRate interface with one class per carrier, and select the implementation at one factory or in configuration',
      'Convert the carrier String into an enum and keep the switch',
      'Duplicate ShippingCostCalculator per carrier'
    ], answer: 1, explain: 'This is the OCP/Strategy move: the axis of variation (carrier) goes behind an interface so new carriers are new classes. An enum or utility class still requires editing the same switch; duplicating the calculator copies bugs. One selection point (factory) remains and is the acceptable place to edit.' },
    { q: 'A `ReadOnlyAccount extends Account` overrides `withdraw()` to throw `UnsupportedOperationException`. A batch job calls `withdraw` on a `List<Account>`. What principle is violated and what is the best fix?', options: [
      'Dependency Inversion; inject the batch job',
      'Single Responsibility; split the Account class',
      'Open/Closed; add more subclasses',
      'Liskov Substitution; do not model ReadOnlyAccount as an Account, introduce a read-only interface (AccountView) and a separate WithdrawableAccount'
    ], answer: 3, explain: 'The subtype refuses part of the base contract, so substituting it breaks callers. Modelling the roles separately (view versus withdrawable) lets the type system prevent the mistake. Adding subclasses or injection does not change the broken contract.' },
    { q: 'Your `Printer` interface has `print()`, `scan()` and `fax()`. `BasicPrinter implements Printer` stubs scan and fax with empty bodies. A teammate says that is fine because the code compiles. Why is it a problem?', options: [
      'Empty methods are slow',
      'It breaks the Law of Demeter',
      'It violates Dependency Inversion because Printer is abstract',
      'Clients may call scan() and silently get no result; split into Printer, Scanner and Fax roles so callers depend only on what they need (ISP)'
    ], answer: 3, explain: 'The fat interface forces a lie: callers believe scan works. This is an ISP smell with an LSP consequence. Role interfaces let BasicPrinter implement only Printer and let a scanning client demand Scanner explicitly.' },
    { q: 'In a unit test you cannot run `OrderService` without a live MySQL because it does `new MySqlOrderRepository(...)` inside. Which change implements DIP in the simplest way?', options: [
      'Make MySqlOrderRepository static',
      'Wrap the constructor in try/catch',
      'Add a mock-database flag to MySqlOrderRepository',
      'Define OrderRepository, have OrderService accept it in its constructor, and pass a fake in tests'
    ], answer: 3, explain: 'DIP plus constructor injection removes the concrete dependency from the policy class. Static state or flags keep the concrete dependency and often make tests worse. No DI framework is needed for this.' },
    { q: 'A reviewer says: "Every class in this module must have an interface to satisfy SOLID." The module has 30 classes, each with one implementation, no tests that mock them, and no plans for alternatives. What is the best reply?', options: [
      'Agree; SOLID requires an interface per class',
      'Refuse all interfaces and use inheritance',
      'Explain that interfaces belong at real variation or I/O boundaries; add them when a second implementation or test seam appears, since speculative abstractions cost readability',
      'Replace the interfaces with abstract classes'
    ], answer: 2, explain: 'SOLID is guidance about managing change. Interfaces with no variation add indirection without benefit, and the eventual extraction is cheap. Abstract classes do not help and inheritance everywhere reintroduces coupling.' }
  ],
  flashcards: [
    { front: 'Single Responsibility Principle (one sentence)', back: 'A class should have one reason to change, meaning it answers to one stakeholder concern. Test: describe it without using "and".' },
    { front: 'Open/Closed Principle', back: 'Open for extension, closed for modification: add behaviour by adding a class behind an interface, not by editing tested code. The one remaining edit sits in a factory or config.' },
    { front: 'Liskov Substitution Principle', back: 'Subtypes must be usable wherever the base type is expected without breaking behaviour: no stricter preconditions, no weaker postconditions, invariants kept.' },
    { front: 'LSP smell list', back: 'Override that throws or does nothing, instanceof checks in clients, tightened preconditions, weakened guarantees, a subclass that cannot honour an inherited mutator.' },
    { front: 'Interface Segregation Principle', back: 'No client should depend on methods it does not use. Prefer several small role interfaces; implementers choose which roles to support.' },
    { front: 'Dependency Inversion Principle', back: 'High-level policy and low-level detail both depend on abstractions, and the abstraction is owned by the policy side. Source-code arrows point toward the policy.' },
    { front: 'DIP versus dependency injection versus IoC container', back: 'DIP is the principle, DI is the technique of passing dependencies in (constructor injection), an IoC container (Spring, Guice) automates the wiring.' },
    { front: 'Why is a mutable Square a bad subtype of Rectangle?', back: 'Setting width changes height, breaking the Rectangle contract that the two vary independently, so code stretching a Rectangle gets the wrong area.' },
    { front: 'How does OCP relate to the Strategy pattern?', back: 'Strategy is the standard realisation: the varying algorithm goes behind an interface, the context stays unchanged and new strategies are new classes.' },
    { front: 'When is SOLID over-engineering?', back: 'Interfaces with one implementation and no test need, splitting cohesive code into tiny classes, abstracting stable JDK types, guessing axes of change nobody has asked for.' }
  ],
  resources: [
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Patterns are how OCP, DIP and ISP are usually realised; each page has Java examples and a relationship section.', free: true },
    { title: 'Refactoring.Guru: Code smells', url: 'https://refactoring.guru/refactoring/smells', type: 'article', author: 'Refactoring.Guru', why: 'Learn to spot the smells (switch statements, refused bequest) that point to each violated principle.', free: true },
    { title: 'Uncle Bob: The Single Responsibility Principle', url: 'https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html', type: 'article', author: 'Robert C. Martin', why: 'The author\'s own clarification that SRP is about actors and reasons to change, not tiny classes.', free: true },
    { title: 'Java tutorial: Interfaces and inheritance', url: 'https://docs.oracle.com/javase/tutorial/java/IandI/index.html', type: 'docs', author: 'Oracle', why: 'Official reference for interfaces, default methods and inheritance semantics used in the examples.', free: true }
  ]
});
