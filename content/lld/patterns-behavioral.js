SDH.addTopic({
  id: 'patterns-behavioral',
  track: 'lld',
  kind: 'concept',
  title: 'Behavioral Patterns: Strategy, Observer, State, Command, Chain',
  subtitle: 'Who decides what happens, when, and how do you change that decision without rewriting the caller?',
  level: 2,
  minutes: 55,
  importance: 3,
  tags: ['design-patterns', 'strategy', 'observer', 'state', 'command', 'chain-of-responsibility', 'template-method', 'iterator', 'java'],
  prereqs: ['oop-principles', 'solid', 'patterns-creational'],
  related: ['patterns-structural', 'concurrency-basics', 'uml-and-modeling', 'lld-interview-framework', 'lld-vending-machine', 'lld-elevator'],
  summary: 'Behavioral patterns assign responsibilities between objects so that algorithms, reactions, workflows and requests can change without edits to their callers. This topic gives Strategy, Observer, State, Command, Chain of Responsibility, Template Method and Iterator a smell, a before/after Java refactor and a JDK example each, covers Mediator and Visitor briefly, and ends with a decision table mapping code smells to patterns.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the if/else that keeps growing',
      blocks: [
        { t: 'p', text: "Behavioural problems show up as code that is *correct today and painful tomorrow*. A parking fee is computed with a `switch` on vehicle type; then weekend pricing arrives; then monthly passes. An order class has `if (status == PAID) ... else if (status == SHIPPED)` in six methods; then `RETURNED` is added and you miss one method. When an order is placed the controller directly calls email, inventory, analytics and loyalty code; a fifth reaction means editing the controller again. Each case is the same disease: **a decision that varies is hard-coded inside code that should be stable**." },
        { t: 'p', text: "Behavioural patterns are the standard cures. Each isolates one kind of variation behind an interface so you add a class instead of editing a conditional. They are the patterns interviewers most expect to see in LLD answers: a pricing strategy in parking lot, a state machine in vending machine and ATM, observers in notification and stock tickers, commands for undo, chains for validation and approval." },
        { t: 'table', head: ['Pattern', 'The variation it isolates', 'Smell it cures'], rows: [
          ['Strategy', 'Which algorithm to use', 'Type switch inside a method (pricing, sorting, routing)'],
          ['Observer', 'Who reacts when something happens', 'One class calling five others after an event'],
          ['State', 'How an object behaves in each state', 'Status checks repeated in many methods'],
          ['Command', 'A request as an object (queue, undo, log)', 'Need undo, retry, scheduling, macro, audit of actions'],
          ['Chain of Responsibility', 'Which handler deals with a request', 'Nested ifs that pass a request through checks or tiers'],
          ['Template Method', 'The steps of a fixed algorithm', 'Copy-pasted skeleton with a few differing steps'],
          ['Iterator', 'How to traverse a collection', 'Callers know the internal structure of a collection']
        ], caption: 'Each behavioural pattern removes one specific hard-coded decision.' },
        { t: 'callout', kind: 'note', title: 'Lambdas have simplified several of these', text: "In Java 8+ a Strategy, Command or Observer with one method is just a lambda or method reference. The patterns remain valuable as *vocabulary and structure*, but you do not need a named class for each. Reach for a class when the behaviour has state, needs a name for documentation, or has multiple methods." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Strategy: swap the algorithm',
      blocks: [
        { t: 'p', text: "**Strategy** puts each algorithm behind a common interface and lets the context hold one. The context calls the interface and does not know or care which implementation it has. This is Open/Closed from [[solid]] in its purest form." },
        { t: 'code', lang: 'java', caption: 'BEFORE: new pricing rule means editing a method that is already tested and used everywhere.', code: `long fee(String ticketType, int minutes) {
    if (ticketType.equals("HOURLY")) {
        return ((minutes + 59) / 60) * 2000L;
    } else if (ticketType.equals("FLAT_DAY")) {
        return 15000L;
    } else if (ticketType.equals("WEEKEND")) {
        return ((minutes + 59) / 60) * 1500L;
    }
    throw new IllegalArgumentException(ticketType);
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: each rule is a small class (or lambda). The context is stable.', code: `public interface FeeStrategy {
    long feePaise(int minutes);
}

public class HourlyFee implements FeeStrategy {
    private final long perHourPaise;
    public HourlyFee(long perHourPaise) { this.perHourPaise = perHourPaise; }
    @Override public long feePaise(int minutes) {
        long hours = (minutes + 59) / 60;               // round up to whole hours
        return hours * perHourPaise;
    }
}

public class FlatDayFee implements FeeStrategy {
    private final long flatPaise;
    public FlatDayFee(long flatPaise) { this.flatPaise = flatPaise; }
    @Override public long feePaise(int minutes) { return flatPaise; }
}

public class ParkingTicket {
    private final String plate;
    private final FeeStrategy strategy;                 // injected, replaceable
    public ParkingTicket(String plate, FeeStrategy strategy) {
        this.plate = plate;
        this.strategy = strategy;
    }
    public long checkout(int minutesParked) { return strategy.feePaise(minutesParked); }
}

ParkingTicket t1 = new ParkingTicket("KA01AB1234", new HourlyFee(2000));
long fee = t1.checkout(130);                            // 3 hours -> 6000

// a one-off rule is just a lambda
ParkingTicket t2 = new ParkingTicket("KA05XY9", minutes -> minutes <= 15 ? 0 : 5000);` },
        { t: 'diagram', dir: 'LR', caption: 'Strategy: the context depends on the interface; concrete strategies are interchangeable.',
          nodes: [
            { id: 'ctx', label: 'ParkingTicket', kind: 'service', sub: 'context' },
            { id: 'st', label: '<<iface>> FeeStrategy', kind: 'gateway' },
            { id: 'h', label: 'HourlyFee', kind: 'service' },
            { id: 'f', label: 'FlatDayFee', kind: 'service' },
            { id: 'w', label: 'WeekendFee', kind: 'service' }
          ],
          edges: [
            { from: 'ctx', to: 'st', label: 'has-a' },
            { from: 'h', to: 'st', dashed: true, label: 'implements' },
            { from: 'f', to: 'st', dashed: true, label: 'implements' },
            { from: 'w', to: 'st', dashed: true, label: 'implements' }
          ] },
        { t: 'p', text: "The JDK's best-known strategy is `Comparator`: `list.sort(Comparator.comparing(Ticket::entryTime).reversed())` passes a sorting strategy into a stable sorting algorithm. Others: `ThreadPoolExecutor`'s `RejectedExecutionHandler`, `java.util.concurrent` `ThreadFactory`, Spring's `PasswordEncoder`." },
        { t: 'callout', kind: 'tip', title: 'Strategy vs State', text: "They look identical (a context delegating to an interface). In Strategy the **client** picks the strategy and it rarely changes; strategies do not know about each other. In State the **object itself** switches implementations as it moves through its lifecycle, and states often know the next state." }
      ]
    },
    {
      id: 'observer',
      title: 'Observer: publish an event, let others react',
      blocks: [
        { t: 'p', text: "**Observer** (also publish/subscribe) lets one object, the *subject*, notify a list of *observers* when something happens, without knowing who they are. It inverts the dependency: the order service stops calling email and inventory; they subscribe to 'order placed'. Adding loyalty points is a new subscriber with no change to the order service." },
        { t: 'code', lang: 'java', caption: 'BEFORE: OrderService knows every downstream reaction. Every new reaction edits it.', code: `public void place(Order order) {
    repository.save(order);
    emailService.sendConfirmation(order);
    inventoryService.reserve(order);
    analytics.track("order_placed", order.id());
    // next sprint: loyaltyService.addPoints(order); ... and the one after
}` },
        { t: 'code', lang: 'java', caption: 'AFTER: a tiny type-safe event publisher; subscribers register themselves.', code: `import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

public record OrderPlaced(String orderId, String customerId, long totalPaise) {}

public class EventPublisher<E> {
    private final List<Consumer<E>> subscribers = new CopyOnWriteArrayList<>();

    public void subscribe(Consumer<E> subscriber) { subscribers.add(subscriber); }
    public void unsubscribe(Consumer<E> subscriber) { subscribers.remove(subscriber); }

    public void publish(E event) {
        for (Consumer<E> s : subscribers) {
            try {
                s.accept(event);
            } catch (RuntimeException e) {
                System.err.println("subscriber failed: " + e);   // one bad observer must not break the rest
            }
        }
    }
}

public class OrderService {
    private final OrderRepository repository;
    private final EventPublisher<OrderPlaced> events;

    public OrderService(OrderRepository repository, EventPublisher<OrderPlaced> events) {
        this.repository = repository;
        this.events = events;
    }

    public void place(Order order) {
        repository.save(order);
        events.publish(new OrderPlaced(order.id(), order.customerId(), order.totalPaise()));
    }
}

// wiring in main()
EventPublisher<OrderPlaced> events = new EventPublisher<>();
events.subscribe(e -> emailService.sendConfirmation(e.orderId()));
events.subscribe(e -> inventoryService.reserve(e.orderId()));
events.subscribe(e -> analytics.track("order_placed", e.orderId()));` },
        { t: 'sequence', caption: 'Publishing an event: the subject knows only the subscriber interface.', actors: [{ id: 'o', label: 'OrderService' }, { id: 'p', label: 'EventPublisher' }, { id: 'e', label: 'Email subscriber' }, { id: 'i', label: 'Inventory subscriber' }],
          steps: [
            { from: 'o', to: 'p', text: 'publish(OrderPlaced)' },
            { from: 'p', to: 'e', text: 'accept(event)' },
            { from: 'p', to: 'i', text: 'accept(event)' },
            { from: 'p', to: 'o', text: 'return', dashed: true }
          ] },
        { t: 'h', text: 'Design decisions that interviewers probe' },
        { t: 'list', ordered: false, items: [
          "**Push or pull?** Push sends the data in the event (shown above). Pull sends only 'something changed' and observers query the subject. Push is simpler; pull avoids stale or oversized payloads.",
          "**Sync or async?** The loop above runs observers on the publisher's thread: a slow subscriber slows the order call. Hand each event to an `ExecutorService` or a queue ([[message-queues]]) when reactions are slow or must not fail the main flow.",
          "**Failure isolation.** Catch exceptions per subscriber. Decide whether the subject should know about failures.",
          "**Thread safety.** Use `CopyOnWriteArrayList` (cheap iteration, costly mutation, ideal for few subscribers) so subscribing during a publish does not throw `ConcurrentModificationException`. See [[concurrency-basics]].",
          "**Memory leaks.** A subscriber that is never unsubscribed is kept alive by the subject: the *lapsed listener* leak. Provide unsubscribe, or hold weak references.",
          "**Ordering and cycles.** Observers that publish further events can create loops; document ordering as unspecified."
        ] },
        { t: 'p', text: "Real systems: Swing and JavaFX listeners, `java.beans.PropertyChangeListener`, `Flow.Subscriber` in `java.util.concurrent`, Spring's `ApplicationEventPublisher`, and at system scale pub/sub brokers such as Kafka ([[pub-sub]]). The old `java.util.Observable` is deprecated since Java 9; it was a class, not an interface, and not type-safe." }
      ]
    },
    {
      id: 'state',
      title: 'State: behaviour that depends on a lifecycle',
      blocks: [
        { t: 'p', text: "When an object behaves differently depending on its current state, and the same `if (state == X)` checks appear in many methods, model each state as an object (or enum constant) that implements the behaviour for itself. The object delegates to its current state and transitions are explicit and in one place." },
        { t: 'code', lang: 'java', caption: 'BEFORE: every method checks status; adding RETURNED means editing all of them and hoping you did not miss one.', code: `class Order {
    String status = "NEW";

    void pay() {
        if (status.equals("NEW")) status = "PAID";
        else throw new IllegalStateException("cannot pay in " + status);
    }
    void ship() {
        if (status.equals("PAID")) status = "SHIPPED";
        else throw new IllegalStateException("cannot ship in " + status);
    }
    void cancel() {
        if (status.equals("NEW") || status.equals("PAID")) status = "CANCELLED";
        else throw new IllegalStateException("cannot cancel in " + status);
    }
}` },
        { t: 'code', lang: 'java', caption: 'AFTER (enum states): default is illegal; each state overrides only what it allows. The transition table is visible at a glance.', code: `public enum OrderStatus {
    NEW {
        @Override OrderStatus pay()    { return PAID; }
        @Override OrderStatus cancel() { return CANCELLED; }
    },
    PAID {
        @Override OrderStatus ship()   { return SHIPPED; }
        @Override OrderStatus cancel() { return CANCELLED; }       // refund triggered elsewhere
    },
    SHIPPED {
        @Override OrderStatus deliver() { return DELIVERED; }
    },
    DELIVERED,
    CANCELLED;

    OrderStatus pay()     { throw illegal("pay"); }
    OrderStatus ship()    { throw illegal("ship"); }
    OrderStatus deliver() { throw illegal("deliver"); }
    OrderStatus cancel()  { throw illegal("cancel"); }

    private IllegalStateException illegal(String action) {
        return new IllegalStateException("cannot " + action + " when " + this);
    }
}

public class Order {
    private OrderStatus status = OrderStatus.NEW;

    public void pay()    { status = status.pay(); }
    public void ship()   { status = status.ship(); }
    public void cancel() { status = status.cancel(); }
    public OrderStatus status() { return status; }
}` },
        { t: 'diagram', dir: 'LR', caption: 'Order lifecycle as a state machine. An action not drawn from a state is illegal.',
          nodes: [
            { id: 'n', label: 'NEW', kind: 'service' },
            { id: 'p', label: 'PAID', kind: 'service' },
            { id: 's', label: 'SHIPPED', kind: 'service' },
            { id: 'd', label: 'DELIVERED', kind: 'service' },
            { id: 'c', label: 'CANCELLED', kind: 'external' }
          ],
          edges: [
            { from: 'n', to: 'p', label: 'pay' },
            { from: 'p', to: 's', label: 'ship' },
            { from: 's', to: 'd', label: 'deliver' },
            { from: 'n', to: 'c', label: 'cancel' },
            { from: 'p', to: 'c', label: 'cancel' }
          ] },
        { t: 'p', text: "When states need their own *data* or collaborators (a vending machine's `HasMoney` state remembers the inserted coins and holds a reference to the dispenser), use the full pattern: a `State` interface, a class per state, and a context that holds the current state and passes itself in. [[lld-vending-machine]] and [[lld-atm]] are the canonical interview applications, and [[lld-elevator]] uses states for idle, moving up, moving down and door open." },
        { t: 'code', lang: 'java', caption: 'Class-based State: states carry behaviour, and decide transitions via the context.', code: `interface TurnstileState {
    void insertCoin(Turnstile t);
    void push(Turnstile t);
}

class Locked implements TurnstileState {
    public void insertCoin(Turnstile t) { t.setState(new Unlocked()); }
    public void push(Turnstile t) { System.out.println("locked: insert a coin"); }
}

class Unlocked implements TurnstileState {
    public void insertCoin(Turnstile t) { System.out.println("already unlocked"); }
    public void push(Turnstile t) { t.setState(new Locked()); }
}

class Turnstile {
    private TurnstileState state = new Locked();
    void setState(TurnstileState s) { this.state = s; }
    public void insertCoin() { state.insertCoin(this); }
    public void push() { state.push(this); }
}` },
        { t: 'callout', kind: 'warn', title: 'When a state pattern is too much', text: "Two or three states with one or two transitions is fine as an `enum` plus a `switch` in one method. Reach for State when transitions and behaviours are numerous or growing. Also validate transitions at the entity level when state is persisted: a database row can be updated concurrently ([[concurrency-basics]]); use a compare-and-set style update (`UPDATE ... WHERE status = 'NEW'`)." }
      ]
    },
    {
      id: 'command',
      title: 'Command: a request as an object',
      blocks: [
        { t: 'p', text: "**Command** turns an action into an object with an `execute()` method. Once an action is a value you can **queue** it, **log** it, **retry** it, **schedule** it, **combine** several into a macro, and **undo** it (give the command an `undo()`). The invoker does not know what the command does; the receiver does the real work." },
        { t: 'code', lang: 'java', caption: 'A text editor with unlimited undo and redo.', code: `import java.util.ArrayDeque;
import java.util.Deque;

public interface Command {
    void execute();
    void undo();
}

public class Document {                                  // receiver
    private final StringBuilder text = new StringBuilder();
    void insert(int pos, String s) { text.insert(pos, s); }
    void delete(int pos, int len)  { text.delete(pos, pos + len); }
    public String text() { return text.toString(); }
}

public class InsertCommand implements Command {
    private final Document doc;
    private final int pos;
    private final String s;

    public InsertCommand(Document doc, int pos, String s) { this.doc = doc; this.pos = pos; this.s = s; }

    @Override public void execute() { doc.insert(pos, s); }
    @Override public void undo()    { doc.delete(pos, s.length()); }
}

public class Editor {                                    // invoker
    private final Deque<Command> undoStack = new ArrayDeque<>();
    private final Deque<Command> redoStack = new ArrayDeque<>();

    public void run(Command c) {
        c.execute();
        undoStack.push(c);
        redoStack.clear();                               // a new action invalidates redo history
    }

    public void undo() {
        if (undoStack.isEmpty()) return;
        Command c = undoStack.pop();
        c.undo();
        redoStack.push(c);
    }

    public void redo() {
        if (redoStack.isEmpty()) return;
        Command c = redoStack.pop();
        c.execute();
        undoStack.push(c);
    }
}

Document doc = new Document();
Editor editor = new Editor();
editor.run(new InsertCommand(doc, 0, "Hello"));
editor.run(new InsertCommand(doc, 5, " world"));    // "Hello world"
editor.undo();                                       // "Hello"
editor.redo();                                       // "Hello world"` },
        { t: 'p', text: "Familiar Commands: `Runnable` and `Callable` submitted to an `ExecutorService` are commands with no undo; Swing `Action`; a database migration (`up` and `down`); and, at system scale, the messages on a job queue. [[event-sourcing]] stores every change as a command or event so state can be rebuilt." },
        { t: 'callout', kind: 'tip', title: 'Interview use', text: "Say 'Command' when the problem mentions undo/redo, a history, scheduling or queueing operations, macros, or audit logs (text editor, drawing app, ATM transaction journal, elevator request queue). It also makes retry safe if the command is idempotent ([[idempotency-exactly-once]])." }
      ]
    },
    {
      id: 'chain',
      title: 'Chain of Responsibility: pass it along until someone handles it',
      blocks: [
        { t: 'p', text: "**Chain of Responsibility** links handlers in a sequence. Each handler either deals with the request or passes it to the next. The sender holds only the head of the chain. The same idea powers HTTP middleware, servlet filters, logging levels and approval workflows. Variants: *first match wins* (approval tiers, ATM cash dispensing) or *every handler participates* (filters, validation)." },
        { t: 'code', lang: 'java', caption: 'Expense approval: the chain finds the lowest tier that is allowed to approve.', code: `public abstract class Approver {
    private Approver next;

    public Approver linkWith(Approver next) { this.next = next; return next; }

    public final String approve(long amountPaise) {
        if (canApprove(amountPaise)) return name() + " approved " + amountPaise;
        if (next == null) return "no one can approve " + amountPaise;
        return next.approve(amountPaise);
    }

    protected abstract boolean canApprove(long amountPaise);
    protected abstract String name();
}

public class Manager extends Approver {
    protected boolean canApprove(long a) { return a <= 1_000_000L; }    // up to Rs 10,000
    protected String name() { return "Manager"; }
}

public class Director extends Approver {
    protected boolean canApprove(long a) { return a <= 10_000_000L; }   // up to Rs 1,00,000
    protected String name() { return "Director"; }
}

public class Cfo extends Approver {
    protected boolean canApprove(long a) { return true; }
    protected String name() { return "CFO"; }
}

Approver chain = new Manager();
chain.linkWith(new Director()).linkWith(new Cfo());
System.out.println(chain.approve(5_000_000L));      // Director approved 5000000` },
        { t: 'sequence', caption: 'A Rs 50,000 request travels up the chain until a handler accepts it.', actors: [{ id: 'c', label: 'Client' }, { id: 'm', label: 'Manager' }, { id: 'd', label: 'Director' }],
          steps: [
            { from: 'c', to: 'm', text: 'approve(5,000,000 paise)' },
            { from: 'm', to: 'm', text: 'canApprove? no (limit 1,000,000)' },
            { from: 'm', to: 'd', text: 'next.approve(...)' },
            { from: 'd', to: 'd', text: 'canApprove? yes' },
            { from: 'd', to: 'c', text: 'Director approved', dashed: true }
          ] },
        { t: 'p', text: "JDK and framework usage: `javax.servlet.Filter` chains and Spring Security's filter chain; Java logging's `Logger` parent delegation; exception handling's `catch` clauses (checked in order); Netty pipelines; the ATM cash dispenser in [[lld-atm]] (try 2000s, then 500s, then 100s). In validation, a chain of small `Validator` objects keeps each rule isolated and reorderable." },
        { t: 'callout', kind: 'warn', title: 'Pitfalls of chains', text: "A request can fall off the end unhandled; always define the terminal behaviour. Long chains are hard to debug: log which handler fired. Ordering is semantics: authentication before authorisation before rate-limiting is not interchangeable." }
      ]
    },
    {
      id: 'template-iterator',
      title: 'Template Method and Iterator',
      blocks: [
        { t: 'h', text: 'Template Method: fixed skeleton, pluggable steps' },
        { t: 'p', text: "A base class defines an algorithm as a `final` method calling abstract or overridable *hooks*; subclasses fill in the steps. It removes copy-pasted skeletons. It uses inheritance, so apply the cautions from [[oop-principles]]: the base class is designed for extension, the template method is `final`, and hooks are documented." },
        { t: 'code', lang: 'java', code: `public abstract class ReportExporter {

    public final String export(java.util.List<String[]> rows) {        // the template
        StringBuilder out = new StringBuilder();
        out.append(header());
        for (String[] row : rows) out.append(formatRow(row));
        out.append(footer());
        return out.toString();
    }

    protected abstract String formatRow(String[] cells);               // required step
    protected String header() { return ""; }                           // optional hooks
    protected String footer() { return ""; }
}

public class CsvExporter extends ReportExporter {
    @Override protected String formatRow(String[] cells) { return String.join(",", cells) + System.lineSeparator(); }
}

public class HtmlExporter extends ReportExporter {
    @Override protected String header() { return "<table>"; }
    @Override protected String footer() { return "</table>"; }
    @Override protected String formatRow(String[] cells) {
        return "<tr><td>" + String.join("</td><td>", cells) + "</td></tr>";
    }
}` },
        { t: 'p', text: "JDK echoes: `AbstractList` and `AbstractMap` (implement `get` and `size`, inherit the rest), `InputStream.read(byte[])` built over the abstract `read()`, `HttpServlet.service` calling `doGet` or `doPost`, JUnit's `setUp`/`tearDown`. Prefer Strategy when the variation is a single step and you would rather compose than inherit; prefer Template Method when the skeleton has many fixed steps and several variants." },
        { t: 'h', text: 'Iterator: traverse without knowing the structure' },
        { t: 'p', text: "An **Iterator** gives sequential access to a collection's elements without exposing how they are stored. In Java it is built in: any class implementing `Iterable<T>` works with the enhanced `for` loop. Implement it when you have a custom structure (paged results, a tree, a library's shelves) or want lazy generation." },
        { t: 'code', lang: 'java', caption: 'A lazy range: no list of a million numbers is ever created.', code: `import java.util.Iterator;
import java.util.NoSuchElementException;

public final class Range implements Iterable<Integer> {
    private final int startInclusive;
    private final int endExclusive;

    public Range(int startInclusive, int endExclusive) {
        this.startInclusive = startInclusive;
        this.endExclusive = endExclusive;
    }

    @Override public Iterator<Integer> iterator() {
        return new Iterator<>() {
            private int next = startInclusive;
            @Override public boolean hasNext() { return next < endExclusive; }
            @Override public Integer next() {
                if (!hasNext()) throw new NoSuchElementException();
                return next++;
            }
        };
    }
}

for (int n : new Range(1, 4)) System.out.println(n);       // 1 2 3` },
        { t: 'callout', kind: 'warn', title: 'Fail-fast iterators', text: "`ArrayList`'s iterator throws `ConcurrentModificationException` if the list is structurally modified during iteration (even by the same thread, in a for-each loop that calls `list.remove`). Use `iterator.remove()`, `removeIf`, or a concurrent collection such as `CopyOnWriteArrayList` or `ConcurrentHashMap`, whose iterators are weakly consistent. See [[concurrency-basics]]." }
      ]
    },
    {
      id: 'mediator-visitor',
      title: 'Mediator and Visitor, briefly',
      blocks: [
        { t: 'h', text: 'Mediator' },
        { t: 'p', text: "When many objects talk to each other directly you get a web of dependencies (each of N components knows N-1 others). A **Mediator** is a hub: components talk only to it, and it coordinates. A chat room (users send to the room, which fans out), an air-traffic tower, a UI dialog where changing a checkbox enables a button. It reduces coupling at the price of making the mediator complex: guard against it becoming a god class. `java.util.concurrent.ExecutorService` is a loose example: tasks never talk to threads directly, the executor mediates." },
        { t: 'h', text: 'Visitor' },
        { t: 'p', text: "**Visitor** lets you add a new operation to a family of classes without editing them, using *double dispatch*: the element calls `visitor.visit(this)` so the right overload runs for both the element type and the visitor type. It suits a stable set of element types with many evolving operations (an expression tree with evaluate, print, optimise). In modern Java a **sealed interface plus pattern-matching switch** often replaces it more simply." },
        { t: 'code', lang: 'java', caption: 'Requires Java 21: pattern matching in switch does not compile on Java 17 without preview flags.', code: `sealed interface Expr permits Num, Add, Mul {}
record Num(int value) implements Expr {}
record Add(Expr left, Expr right) implements Expr {}
record Mul(Expr left, Expr right) implements Expr {}

static int eval(Expr e) {
    return switch (e) {                                  // Java 21 pattern matching, exhaustive
        case Num n -> n.value();
        case Add a -> eval(a.left()) + eval(a.right());
        case Mul m -> eval(m.left()) * eval(m.right());
    };
}

int result = eval(new Add(new Num(2), new Mul(new Num(3), new Num(4))));   // 14` },
        { t: 'p', text: "Pattern-matching `switch` over sealed types is finalised in Java 21 (preview in 17 to 20); on 17 itself, use the classic Visitor or `instanceof` patterns. The trade-off is symmetrical: Visitor and sealed switches make *adding an operation* easy and *adding a type* hard, while ordinary polymorphism makes *adding a type* easy and *adding an operation* hard." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Which pattern for which smell',
      blocks: [
        { t: 'table', head: ['Smell you see', 'Reach for', 'Because', 'Watch out for'], rows: [
          ['switch or if-chain choosing an algorithm', 'Strategy', 'Each variant becomes a class or lambda', 'Class explosion for tiny rules; use lambdas'],
          ['One class calls many others after an event', 'Observer', 'Decouples publisher from reactions', 'Sync slowness, leaks, ordering, failures'],
          ['Same status checks in many methods', 'State', 'Behaviour lives with each state; transitions explicit', 'Overkill for 2 to 3 states'],
          ['Need undo, redo, queue, schedule, audit', 'Command', 'Action becomes data', 'Undo for side effects you cannot reverse'],
          ['Nested checks passing a request along tiers or filters', 'Chain of Responsibility', 'Handlers independent, reorderable', 'Unhandled request; ordering bugs'],
          ['Several classes copy the same algorithm skeleton', 'Template Method', 'Skeleton written once', 'Inheritance coupling; prefer Strategy for single steps'],
          ['Callers depend on a collection\'s internals', 'Iterator', 'Uniform traversal', 'Concurrent modification'],
          ['Many peers know each other', 'Mediator', 'Hub replaces N-squared links', 'God-class mediator'],
          ['Many operations over a fixed type family', 'Visitor / sealed switch', 'New operations without touching types', 'Hard to add new element types']
        ], caption: 'Pattern selection by smell. Patterns are cures, not decorations.' },
        { t: 'compare', title: 'State vs Strategy vs Command', items: [
          { name: 'State', pros: ['Object changes behaviour as it moves through a lifecycle', 'Transitions are explicit'], cons: ['More classes; states must know transitions'], useWhen: 'Behaviour depends on a mode: vending machine, order lifecycle, elevator.' },
          { name: 'Strategy', pros: ['Client chooses an interchangeable algorithm', 'Stateless strategies are easy to share'], cons: ['Client must know the options'], useWhen: 'Pricing, routing, sorting, compression: same job, different method.' },
          { name: 'Command', pros: ['Action is data: queue, log, undo', 'Decouples invoker from receiver'], cons: ['One class per action; undo is hard with external side effects'], useWhen: 'Undo/redo, task queues, macro recording, audit.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The over-engineering test', text: "Ask: how many variants exist today and how many do I expect? One variant, no expected second: write the code directly. Two stable variants: a simple `if` is fine. Three or more, or any that must be added without redeploying core code: now a pattern earns its place. Say this aloud in the interview; it demonstrates judgement." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'table', head: ['Pattern', 'JDK', 'Frameworks and systems'], rows: [
          ['Strategy', '`Comparator`, `RejectedExecutionHandler`, `ThreadFactory`', 'Spring `PasswordEncoder`, load-balancing algorithms ([[load-balancing]])'],
          ['Observer', '`PropertyChangeListener`, `Flow.Subscriber`, Swing listeners', 'Spring `ApplicationEvent`, Kafka and other pub/sub systems'],
          ['State', '`Thread.State` (describes a state machine), `TCP` connection states', 'Workflow engines, order and payment lifecycles'],
          ['Command', '`Runnable`, `Callable`, `ExecutorService.submit`', 'Job queues, database migrations, event sourcing'],
          ['Chain of Responsibility', '`catch` clause order, `java.util.logging.Logger` parents', 'Servlet filters, Spring Security filters, Netty pipeline, middleware stacks'],
          ['Template Method', '`AbstractList`, `InputStream`, `HttpServlet.service`', 'JUnit lifecycle, `JdbcTemplate` callbacks'],
          ['Iterator', '`Iterable`, `Iterator`, `ListIterator`, `Stream`', 'Database cursors, paginated API clients']
        ], caption: 'The behavioural patterns underlie much of the JDK concurrency and collections APIs.' },
        { t: 'p', text: "Notice how often these patterns connect to scale concepts. Observer becomes pub/sub ([[pub-sub]]) when subscribers live in other services. Command becomes a job in a queue ([[message-queues]]). Chain of responsibility becomes API gateway middleware ([[api-gateway]]). The LLD pattern and the HLD component are the same idea at different scales, a connection worth stating in interviews." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: how to say it and what follows',
      blocks: [
        { t: 'p', text: "In an LLD round, the behavioural patterns are where the points are. You want to propose one **because the requirements said something that matches the smell**: 'pricing can change per vehicle and time of day' (Strategy); 'the machine behaves differently after a coin is inserted' (State); 'notify several parties when a booking is confirmed' (Observer); 'support undo' (Command); 'requests escalate to a higher level' (Chain)." },
        { t: 'callout', kind: 'interview', title: '30-second answer: Strategy', text: "'Strategy defines a family of algorithms behind one interface so the context can use any of them and I can add a new one without changing the context. In parking, FeeStrategy has hourly, flat-day and weekend implementations; the ticket holds one and delegates. It replaces a type switch, follows open/closed, and each strategy is easy to unit test. Comparator is the JDK example.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: Observer, and its risks', text: "'The subject keeps a list of subscribers and notifies them on an event, so it does not depend on who reacts: the order service publishes OrderPlaced and email, inventory and analytics subscribe. Risks are synchronous slow subscribers, exceptions in one breaking the rest, and listener leaks if nobody unsubscribes. I would isolate failures per subscriber, use a copy-on-write list for thread safety, and move to an async queue if reactions are slow.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'State versus Strategy?' (Who switches it, and do implementations know about each other?)",
          "'How would you implement undo for an action that sent an email?' (You cannot; use compensation, or do not offer undo; mention saga-style compensation in [[saga-pattern]].)",
          "'Make this observer asynchronous.' (Executor, or an event queue; discuss ordering, retries and at-least-once delivery.)",
          "'How do you add a new state without editing existing states?' (Hard with explicit transitions in states; centralise a transition table if states churn.)",
          "'Strategy via inheritance or lambdas?' (Lambdas for single-method, stateless strategies; classes when they carry configuration or multiple methods.)",
          "'How does Chain of Responsibility differ from Decorator?' (A chain handler may stop the request; a decorator always forwards and adds behaviour.)"
        ] },
        { t: 'p', text: "Applications in this track: [[lld-parking-lot]] and [[lld-rate-limiter]] (Strategy), [[lld-vending-machine]], [[lld-atm]] and [[lld-elevator]] (State), [[lld-notification]], [[lld-bookmyshow]] and [[lld-food-ordering]] (Observer), [[lld-logger]] (Chain, Strategy for formatters and appenders), [[lld-chess]] (Command for move history and undo). See [[lld-interview-framework]] for where pattern selection fits in the 45-minute flow." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Strategy explosion for trivial rules.** Ten classes each with one line. Use lambdas, an enum with behaviour, or a table of parameters (`HourlyFee(rate)`).",
          "**Observers that break the publisher.** Swallow or log per-subscriber failures, or one bad subscriber stops later ones.",
          "**Lapsed listeners.** Subscribers never removed leak memory and receive events after they should be dead.",
          "**State as a string field.** A `String status` and scattered `equals` is the problem State solves; use an enum or classes and validate transitions in one place.",
          "**Unreversible commands.** An `undo()` that cannot truly reverse (sent email, charged card) misleads; implement compensation or make the command non-undoable.",
          "**Chain with no terminal handler.** Unhandled requests fall off silently; define a default.",
          "**Template Method with public hooks and no `final`.** Subclasses may override the skeleton itself and break the contract.",
          "**Removing from a list inside a for-each.** `ConcurrentModificationException`; use `removeIf` or an explicit iterator.",
          "**Naming patterns instead of problems.** Say what varies and why you isolated it, then name the pattern."
        ] }
      ]
    }
  ],
  takeaways: [
    "Behavioural patterns isolate one kind of hard-coded decision behind an interface so you add a class rather than edit a conditional.",
    "Strategy swaps an algorithm chosen by the client; State swaps behaviour as the object itself moves through a lifecycle.",
    "Observer decouples a publisher from its reactions; handle failure isolation, thread safety (copy-on-write), unsubscription and sync versus async delivery.",
    "Command makes an action a value, enabling queues, logs, retries and undo/redo; undo is only honest for reversible effects.",
    "Chain of Responsibility passes a request along independent handlers (middleware, approvals); define the terminal case and mind the order.",
    "Template Method fixes a skeleton and lets subclasses fill steps; prefer Strategy when a single step varies and composition suffices.",
    "Iterator is built into Java via Iterable; beware ConcurrentModificationException when mutating during traversal.",
    "Pick patterns from the requirements' smell (type switch, status checks, event fan-out, undo, escalation) and justify against the over-engineering test."
  ],
  interviewQuestions: [
    { q: 'Design the pricing for a parking lot that supports hourly, flat-day and weekend rates and may add monthly passes later. Which pattern and why?', level: 'SDE-2', hint: 'Strategy; where is the selection done?',
      answer: [
        'A FeeStrategy interface with HourlyFee, FlatDayFee, WeekendFee; the ticket delegates and never switches on type.',
        'Selection happens in one place (a factory or rule engine that maps vehicle type and time to a strategy), so a monthly pass is a new class.',
        'Each strategy is pure and unit-testable; simple rules can be lambdas.',
        'Cite open/closed and mention that rule composition (peak surcharge) can use a decorator over a strategy.'
      ] },
    { q: 'Implement the Observer pattern for order events. How do you make it safe with threads and slow subscribers?', level: 'SDE-2', hint: 'Copy-on-write list, failure isolation, async dispatch.',
      answer: [
        'Subscribers register with a publisher; publish iterates and notifies each; use CopyOnWriteArrayList so subscribe during publish is safe.',
        'Catch exceptions per subscriber so one failure does not stop the rest.',
        'For slow subscribers, dispatch via an executor or queue; discuss ordering, retries and idempotent handlers.',
        'Provide unsubscribe to avoid lapsed-listener leaks; at larger scale this becomes a pub/sub broker.'
      ] },
    { q: 'How would you model a vending machine with states idle, has-money, dispensing and out-of-stock? Why State and not flags?', level: 'SDE-2', hint: 'Context plus state objects; transitions.',
      answer: [
        'VendingMachine context delegates insertCoin, selectProduct, dispense and refund to a current State.',
        'Each state implements allowed actions and rejects others; transitions set the next state on the context.',
        'Avoids scattered if (flag) checks and makes illegal actions impossible by construction.',
        'Add a state by adding a class; for a tiny machine an enum with constant-specific behaviour is enough.'
      ] },
    { q: 'Add undo/redo to a drawing app. Walk through the design and its limits.', level: 'SDE-2', hint: 'Command with two stacks.',
      answer: [
        'Each action is a Command with execute and undo; the editor keeps an undo stack and a redo stack.',
        'Executing a new command clears the redo stack.',
        'Commands store enough info to reverse (position, previous value) or use mementos for snapshots.',
        'Limits: external side effects cannot be undone; memory growth needs a history bound; concurrent editing needs more (operational transforms or CRDTs).'
      ] },
    { q: 'Compare Chain of Responsibility and Decorator, and give a use for each.', level: 'SDE-2', hint: 'Can a link stop the request?',
      answer: [
        'Chain: each handler may handle and stop the request or pass it on (approval tiers, validators, middleware).',
        'Decorator: always forwards to the wrapped object and adds behaviour around it (logging, compression).',
        'Both are linked objects with a shared interface; the difference is stopping and intent.',
        'Examples: servlet filter chain versus BufferedInputStream wrapping.'
      ] }
  ],
  quiz: [
    { q: 'A `ShippingCost` method switches on carrier name in four places. Management says a new carrier will be added every month. What is the best change?', options: [
      'Add a comment explaining the switch',
      'Move the switch into a helper class',
      'Replace it with a ShippingStrategy interface per carrier and select the strategy at one place',
      'Use inheritance: one subclass of Order per carrier'
    ], answer: 2, explain: 'Strategy isolates the carrier-specific algorithm so a new carrier is a new class and a one-line registration. A helper class keeps the same switches, and subclassing Order mixes carrier concerns into the order entity.' },
    { q: 'Your `EventPublisher.publish` loops over a `List<Consumer<E>>`. One subscriber throws a RuntimeException; the remaining subscribers never receive the event. What is the most appropriate fix?', options: [
      'Make the publish method synchronized',
      'Catch and log exceptions per subscriber inside the loop',
      'Remove the throwing subscriber permanently',
      'Make the list static'
    ], answer: 1, explain: 'Failure isolation per subscriber keeps one faulty observer from blocking others. Synchronized does nothing for exceptions, removing the subscriber hides the issue, and static is unrelated. For slow subscribers consider async dispatch as well.' },
    { q: 'An `Order` with a `String status` has `pay()`, `ship()`, `cancel()` each containing if-else on the status. Business adds RETURNED state with new rules. What goes wrong with the current design and what fixes it?', options: [
      'Nothing; add more else-if branches',
      'Each method needs to be edited and a forgotten one silently permits an illegal transition; use State (enum with constant-specific behaviour or state classes) so each state declares what it allows',
      'The status should be an Integer',
      'Use Observer to track status changes'
    ], answer: 1, explain: 'State centralises the behaviour per state and makes illegal transitions fail by default. The if-chains duplicate rules across methods, which is how a missed edit becomes a production bug. Observer reports changes but does not constrain them.' },
    { q: 'A text editor has to support Ctrl+Z after sending a message to a server which then emailed 5,000 users. What does Command-based undo achieve, and what does it not?', options: [
      'It can only undo local state; the emails were an external side effect, so you need compensation (a correction notice) rather than undo',
      'It reverses the emails automatically',
      'It prevents the emails from being sent',
      'Command pattern forbids undo for network actions'
    ], answer: 0, explain: 'Command stores how to reverse the local change, but external effects like sent email cannot be un-sent. The honest design either does not offer undo for such actions or runs a compensating action, as in the saga pattern.' },
    { q: 'You loop `for (Item i : cart.items()) { if (i.expired()) cart.items().remove(i); }` on an `ArrayList` and occasionally get `ConcurrentModificationException`, even in a single thread. Why, and what is the fix?', options: [
      'Another thread is calling it; add synchronized',
      'The list is too large',
      'The enhanced for-loop uses a fail-fast iterator that detects structural modification by anything except itself; use items.removeIf(Item::expired) or iterator.remove()',
      'expired() returns null'
    ], answer: 2, explain: 'The Iterator compares a modification count and throws if the list changed outside the iterator. This happens in a single thread. removeIf or iterator.remove() update the list through the iterator-safe path.' }
  ],
  flashcards: [
    { front: 'Strategy in one sentence', back: 'A family of interchangeable algorithms behind one interface; the context delegates and the client picks the implementation.' },
    { front: 'Strategy versus State', back: 'Strategy: client selects the algorithm, strategies are independent. State: the object changes its own implementation along a lifecycle and states often trigger transitions.' },
    { front: 'Observer: key design decisions', back: 'Push or pull data, sync or async notification, failure isolation per subscriber, thread-safe subscriber list, unsubscription to avoid leaks.' },
    { front: 'Why CopyOnWriteArrayList for observers?', back: 'Iteration needs no lock and tolerates subscribe or unsubscribe during notification; writes copy the array, fine for few subscribers.' },
    { front: 'Command: what does it enable?', back: 'Queueing, scheduling, logging, retry, macros and undo/redo, because an action becomes an object with execute() and optional undo().' },
    { front: 'Chain of Responsibility vs Decorator', back: 'A chain handler may stop the request; a decorator always forwards and adds behaviour. Both link objects through a shared interface.' },
    { front: 'Template Method in one sentence', back: 'A final method defines the algorithm skeleton and calls abstract or hook steps that subclasses implement.' },
    { front: 'Fail-fast iterator', back: 'ArrayList and HashMap iterators throw ConcurrentModificationException when the collection is structurally modified outside the iterator; use iterator.remove or removeIf.' },
    { front: 'Mediator purpose', back: 'A central coordinator so peers talk to it, not each other, reducing N-squared dependencies; risk is a god-class mediator.' },
    { front: 'Visitor versus sealed switch', back: 'Both add operations over a closed type family without editing the types; Java 21 pattern-matching switch over sealed types is often simpler than classic Visitor.' },
    { front: 'Smell to pattern: type switch, status checks, event fan-out, undo, escalation', back: 'Strategy, State, Observer, Command, Chain of Responsibility respectively.' }
  ],
  resources: [
    { title: 'takeUforward: Strategy pattern', url: 'https://takeuforward.org/blogs/lld/strategy-design-pattern', type: 'article', author: 'takeUforward', why: 'Strategy explained with a worked example.', free: true },
    { title: 'takeUforward: Observer pattern', url: 'https://takeuforward.org/blogs/lld/observer-design-pattern', type: 'article', author: 'takeUforward', why: 'Observer explained with a worked example.', free: true },
    { title: 'Refactoring.Guru: Strategy', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'Applicability, structure and Java example; includes the comparison with State and Command.', free: true },
    { title: 'Refactoring.Guru: Observer', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring.Guru', why: 'Publisher/subscriber structure with Java code and notes on pros and cons.', free: true },
    { title: 'Refactoring.Guru: State', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring.Guru', why: 'Finite-state-machine view with a Java example of a media player.', free: true },
    { title: 'Refactoring.Guru: Command', url: 'https://refactoring.guru/design-patterns/command', type: 'article', author: 'Refactoring.Guru', why: 'Undo/redo and queueing with Java code and relationships to Memento and Chain.', free: true },
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Chain of Responsibility, Template Method, Iterator, Mediator and Visitor pages with Java code.', free: true },
  ]
});
