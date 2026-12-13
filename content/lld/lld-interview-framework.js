SDH.addTopic({
  id: 'lld-interview-framework',
  track: 'lld',
  kind: 'concept',
  title: 'The LLD Interview Framework',
  subtitle: 'An eight-step routine that turns a vague "design a parking lot" into clean, extensible, testable Java in 45 minutes.',
  level: 1,
  minutes: 45,
  importance: 3,
  tags: ['lld', 'interview', 'framework', 'oop', 'design-patterns', 'java', 'process'],
  prereqs: ['oop-principles', 'solid'],
  related: ['uml-and-modeling', 'patterns-creational', 'patterns-structural', 'patterns-behavioral', 'concurrency-basics', 'lld-parking-lot', 'interview-framework'],
  summary: 'A low-level design interview rewards a repeatable process more than a clever idea. This topic gives an eight-step framework (clarify, entities, relationships, APIs and interfaces, patterns, core code, concurrency and extensibility, test), a 45-minute time budget, what SDE-2 interviewers actually score, the common mistakes, and a fully worked miniature example (a coupon engine) that you can reproduce on a whiteboard.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: why a process beats talent',
      blocks: [
        { t: 'p', text: "You are told: 'Design a parking lot. You have 45 minutes.' A common failure looks like this. The candidate starts typing `class ParkingLot` immediately, invents a `Vehicle` hierarchy with `Car`, `Bike`, `Truck`, adds fee logic inside `ParkingLot`, realises ten minutes later that the lot has multiple floors, bolts on a `Floor` class, discovers that payment was never discussed, and finishes with 200 lines of code that run no scenario, no test, no extension. The candidate is not weak; the candidate had no *process*." },
        { t: 'p', text: "The strong version of the same hour is boring and predictable. Five minutes pinning down requirements. Five minutes of nouns and verbs. A sketch of the relationships. The method signatures that the outside world will call. A decision on which two or three patterns genuinely help. Then code, built outward from the single most important flow, followed by a pass on concurrency and extensibility and a quick test. Every minute has a purpose, and the interviewer can always see where you are." },
        { t: 'p', text: "Unlike a system design (HLD) interview, an LLD interview has a small, bounded, mostly-known problem. The interviewer is not testing whether you can invent something new. They are testing whether you can **model a messy real-world domain as clean classes, make sensible trade-offs, write correct Java under pressure, and defend extension points**. That is a skill you can rehearse until it is nearly automatic, and this framework is the rehearsal script." },
        { t: 'callout', kind: 'analogy', title: 'A recipe, not a gamble', text: "A chef making a familiar dish follows mise en place (prep), then cooking, then plating, regardless of how hungry the guests are. The framework is the mise en place for LLD: prepare requirements and entities first, so the code phase is assembly rather than improvisation." },
        { t: 'h', text: 'How LLD differs from HLD' },
        { t: 'table', head: ['', 'LLD (this track)', 'HLD (system design)'], rows: [
          ['Scope', 'One service or library; classes and methods', 'Many services, databases, networks'],
          ['Output', 'Class design plus working core code (Java)', 'Architecture diagram plus capacity and trade-offs'],
          ['Core skills', 'OOP, SOLID, patterns, concurrency in one process', 'Scalability, consistency, storage, caching'],
          ['Numbers', 'Rarely; mostly correctness and extensibility', 'QPS, storage and bandwidth estimates'],
          ['Failure mode', 'God class, rigid design, no extension points, bugs in code', 'Single points of failure, wrong data store, no scaling story']
        ], caption: 'Same candidate, different muscles. For the HLD process, see [[interview-framework]].' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'The eight-step framework',
      blocks: [
        { t: 'p', text: "Memorise the eight steps and the one-line purpose of each. You will say them aloud at the start ('I will clarify requirements, identify entities, ...'), which also tells the interviewer you have a plan." },
        { t: 'diagram', dir: 'LR', caption: 'The eight steps. Steps 1 to 5 are design; 6 is implementation; 7 and 8 are hardening. Loop back freely when a later step reveals a gap.',
          nodes: [
            { id: 's1', label: '1 Clarify', kind: 'user' },
            { id: 's2', label: '2 Entities', kind: 'service' },
            { id: 's3', label: '3 Relationships', kind: 'service' },
            { id: 's4', label: '4 APIs', kind: 'gateway' },
            { id: 's5', label: '5 Patterns', kind: 'service' },
            { id: 's6', label: '6 Core code', kind: 'worker' },
            { id: 's7', label: '7 Concurrency + extend', kind: 'lb' },
            { id: 's8', label: '8 Test', kind: 'cron' }
          ],
          edges: [
            { from: 's1', to: 's2' }, { from: 's2', to: 's3' }, { from: 's3', to: 's4' }, { from: 's4', to: 's5' },
            { from: 's5', to: 's6' }, { from: 's6', to: 's7' }, { from: 's7', to: 's8' }
          ] },
        { t: 'steps', title: 'The framework', items: [
          { title: '1. Clarify requirements', text: "Ask questions until you can list functional requirements (what the system does), constraints (scale, single JVM or distributed, concurrency expectations) and explicit non-goals. Restate them. Agree on 3 to 5 core use cases; everything else is an extension." },
          { title: '2. Identify entities', text: "Mark nouns and verbs ([[uml-and-modeling]]). Decide which nouns are entities, value objects, enums or just attributes. Say aloud what you are deliberately not modelling." },
          { title: '3. Define relationships', text: "Sketch a class diagram: has-a versus is-a, multiplicities, who owns the lifecycle. Place each rule on the class that has the data (information expert)." },
          { title: '4. Design the APIs and interfaces', text: "Write the public method signatures of the façade or service the outside world uses (`park`, `unpark`, `book`, `cancel`), and the interfaces at expected variation points (`FeeStrategy`, `PaymentGateway`). Decide inputs, outputs and error behaviour: exceptions, `Optional` or a result type." },
          { title: '5. Choose design patterns, only where they earn it', text: "Map smells in the requirements to patterns: varying algorithm to Strategy ([[patterns-behavioral]]), lifecycle to State, fan-out to Observer, creation by input to Factory ([[patterns-creational]]), wrappers to Decorator or Adapter ([[patterns-structural]]). Name the pain each solves; skip the rest." },
          { title: '6. Code the core flow', text: "Implement the one most important end-to-end flow first, compiling-quality Java, top-down: interfaces, then entities, then the service orchestrating the flow. Keep methods small and names domain-first. Leave trivial parts as clearly marked stubs." },
          { title: '7. Handle concurrency and extensibility', text: "Walk through 'what if two threads do this?' using the checklist in [[concurrency-basics]], then 'what if product asks for X?' showing the extension is a new class, not a rewrite. Mention persistence and distribution as boundaries." },
          { title: '8. Test and wrap up', text: "Run a scenario by hand, or write two or three unit tests (happy path, boundary, failure). Summarise decisions, trade-offs and what you would do with more time." }
        ] },
        { t: 'h', text: 'Step 1 in detail: the clarifying questions that matter' },
        { t: 'p', text: "Weak candidates ask five random questions. Strong candidates ask questions that **change the design**. Use this checklist, adapting to the domain." },
        { t: 'table', head: ['Category', 'Example questions (parking lot)', 'What it changes in the design'], rows: [
          ['Actors', 'Who uses it: drivers, attendants, admins?', 'Which APIs exist; roles and permissions'],
          ['Core use cases', 'Park, unpark, pay, find nearest spot? Reservations?', 'Scope of entities and flows'],
          ['Variation', 'Vehicle types? Pricing by hour or flat? Multiple payment types?', 'Where interfaces and patterns go'],
          ['Scale and topology', 'One lot or many? Single machine? Persistent?', 'In-memory versus repository; need for locks'],
          ['Concurrency', 'Multiple entrances operating at once?', 'Atomic allocation, per-entity locks'],
          ['Failure and edge cases', 'Lost ticket? Lot full? Payment fails?', 'Error handling, states'],
          ['Non-goals', 'UI, real payment integration, hardware?', 'Stub boundaries explicitly']
        ], caption: 'Each question should be able to change a class, an interface or a lock.' },
        { t: 'callout', kind: 'tip', title: 'State assumptions out loud', text: "If the interviewer says 'you decide', pick the simplest reasonable assumption and say it: 'I will assume a single JVM with in-memory storage, pricing per hour rounded up, and I will isolate persistence behind a repository interface'. A named assumption cannot later be held against you." }
      ]
    },
    {
      id: 'time-budget',
      title: 'The 45-minute time budget',
      blocks: [
        { t: 'p', text: "Interview rounds vary (45, 60 or 90 minutes), but the proportions hold. The most common time sin is spending half the round on diagrams and having 10 minutes left for code, which is what is actually scored. The second is writing code before the interface is settled, then rewriting it." },
        { t: 'table', head: ['Minutes', 'Step', 'Deliverable on the board', 'Check before moving on'], rows: [
          ['0 to 5', '1. Clarify', 'Bulleted requirements, assumptions, non-goals', 'Interviewer nodded to the scope'],
          ['5 to 10', '2 and 3. Entities and relationships', 'Class diagram sketch with multiplicities', 'Every verb has an owner'],
          ['10 to 14', '4. APIs and interfaces', 'Method signatures of the facade; interfaces at variation points', 'Core use case callable end to end'],
          ['14 to 17', '5. Patterns', 'Two or three patterns, each with a stated reason', 'No pattern without a named pain'],
          ['17 to 35', '6. Code the core flow', 'Compiling-quality Java for the main flow', 'The main scenario traces through the code'],
          ['35 to 41', '7. Concurrency and extensibility', 'Locks or atomics placed; one extension demonstrated', 'Shared state and invariant named'],
          ['41 to 45', '8. Test and wrap', 'Scenario trace or tests; summary of trade-offs', 'Questions invited']
        ], caption: 'A 45-minute LLD round. In a 60-minute round, give the extra time to code and test.' },
        { t: 'callout', kind: 'note', title: 'Flex the order, never the content', text: "Interviewers often interrupt: 'let us skip to code' or 'how does this handle two threads?'. Follow them, but touch the skipped steps in a sentence later ('we did not draw it, but entities are X, Y, Z'). Do not let a redirect delete a whole stage from your answer." },
        { t: 'h', text: 'Where candidates lose time' },
        { t: 'list', ordered: false, items: [
          "**Perfect diagrams.** 8 minutes drawing every attribute. A sketch with names and arrows suffices.",
          "**Gold-plating the model.** Ten entity types for a four-use-case problem. Cut until the main flow still works, then stop.",
          "**Writing every getter and setter.** Use records and say 'accessors omitted'.",
          "**Skipping the interface step.** Code written before method signatures are agreed is rewritten when the interviewer asks how it is called.",
          "**Coding breadth-first.** Writing all classes shallowly and no complete flow. Prefer one flow executed end to end."
        ] }
      ]
    },
    {
      id: 'worked-example',
      title: 'A fully worked miniature: a coupon engine',
      blocks: [
        { t: 'p', text: "To see the framework as a whole, here is a deliberately small problem and the path through all eight steps: **'Design a coupon system for an online store.'** The point is not the coupon domain; it is to see how every step produces something concrete that the next step uses. For full-size versions of the same process see [[lld-parking-lot]], [[lld-bookmyshow]] and [[lld-food-ordering]]." },
        { t: 'h', text: 'Step 1: clarify (what I would say and ask)' },
        { t: 'list', ordered: false, items: [
          "**Use cases:** apply a coupon code to a cart and get the payable amount; admins create coupons.",
          "**Coupon kinds:** percentage off and flat amount off, each with a minimum cart value. More kinds likely later (buy-one-get-one, category specific).",
          "**Limits:** each coupon has a maximum total number of redemptions. One coupon per cart.",
          "**Concurrency:** many checkouts at once; the redemption limit must never be exceeded.",
          "**Assumptions:** single JVM, in-memory, amounts in paise (integers), cart already priced. Non-goals: persistence, expiry dates (mentioned as an extension), UI."
        ] },
        { t: 'h', text: 'Steps 2 and 3: entities and relationships' },
        { t: 'p', text: "Nouns: cart, item, coupon, code, percentage, flat amount, minimum value, redemption limit. **Entities and values:** `Cart` and `CartItem` (immutable values), `Coupon` (identity: its code; mutable redemption count), `DiscountRule` (the varying part, an interface), `CouponService` (the façade). 'Percentage' and 'flat' are *kinds of rule*, not kinds of coupon: the coupon has a rule (composition over inheritance, [[oop-principles]]). Verbs: apply, validate minimum, compute discount, consume redemption. The discount computation belongs to the rule (it has the percent), the redemption counter belongs to `Coupon` (it owns the count), and orchestration belongs to `CouponService`." },
        { t: 'diagram', dir: 'LR', caption: 'Class diagram for the coupon engine. Coupon has a rule (strategy) and owns its redemption counter; the service coordinates.',
          nodes: [
            { id: 'cs', label: 'CouponService', kind: 'service', sub: 'apply(code, cart)' },
            { id: 'cp', label: 'Coupon', kind: 'service', sub: 'code, remainingUses' },
            { id: 'dr', label: '<<iface>> DiscountRule', kind: 'gateway', sub: 'discountPaise(cart)' },
            { id: 'po', label: 'PercentOff', kind: 'service' },
            { id: 'fo', label: 'FlatOff', kind: 'service' },
            { id: 'ct', label: 'Cart', kind: 'service', sub: 'items' },
            { id: 'ci', label: 'CartItem', kind: 'service', sub: 'sku, unitPaise, qty' }
          ],
          edges: [
            { from: 'cs', to: 'cp', label: 'looks up 0..*' },
            { from: 'cp', to: 'dr', label: 'has 1' },
            { from: 'po', to: 'dr', label: 'implements', dashed: true },
            { from: 'fo', to: 'dr', label: 'implements', dashed: true },
            { from: 'ct', to: 'ci', label: 'contains 1..*' },
            { from: 'cs', to: 'ct', label: 'reads', dashed: true }
          ] },
        { t: 'h', text: 'Step 4: APIs and interfaces' },
        { t: 'code', lang: 'java', caption: 'Public surface and the one extension interface, written before any implementation.', code: `public interface DiscountRule {
    long discountPaise(Cart cart);          // 0 when not applicable
}

public class CouponService {                                     // signatures only; bodies come in step 6
    public void register(Coupon coupon);                         // admin
    public PriceBreakdown apply(String code, Cart cart);         // throws on unknown or exhausted
}

public record PriceBreakdown(long subtotalPaise, long discountPaise, long payablePaise) {}` },
        { t: 'h', text: 'Step 5: patterns' },
        { t: 'list', ordered: false, items: [
          "**Strategy** for `DiscountRule`: the discount algorithm varies and will grow (BOGO, category specific). Cure for a `switch (couponType)`.",
          "**Factory (later, if parsing from config):** a `RuleFactory.fromConfig(...)`; skipped for now since rules are built in code.",
          "**No Singleton:** `CouponService` is created once in `main` and injected; no static accessor."
        ] },
        { t: 'h', text: 'Step 6: core code' },
        { t: 'code', lang: 'java', caption: 'The complete core flow. Roughly 90 lines; accessors omitted where not needed.', code: `import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

public record CartItem(String sku, long unitPaise, int quantity) {
    public long totalPaise() { return unitPaise * quantity; }
}

public record Cart(List<CartItem> items) {
    public Cart { items = List.copyOf(items); }                  // immutable snapshot
    public long subtotalPaise() {
        long sum = 0;
        for (CartItem i : items) sum += i.totalPaise();
        return sum;
    }
}

public interface DiscountRule {
    long discountPaise(Cart cart);
}

public record PercentOff(int percent, long minSubtotalPaise) implements DiscountRule {
    public PercentOff {
        if (percent < 1 || percent > 100) throw new IllegalArgumentException("percent 1..100");
    }
    @Override public long discountPaise(Cart cart) {
        long subtotal = cart.subtotalPaise();
        return subtotal >= minSubtotalPaise ? subtotal * percent / 100 : 0;
    }
}

public record FlatOff(long flatPaise, long minSubtotalPaise) implements DiscountRule {
    @Override public long discountPaise(Cart cart) {
        long subtotal = cart.subtotalPaise();
        return subtotal >= minSubtotalPaise ? Math.min(flatPaise, subtotal) : 0;
    }
}

public class CouponExhaustedException extends RuntimeException {
    public CouponExhaustedException(String code) { super("coupon exhausted: " + code); }
}

public class Coupon {
    private final String code;
    private final DiscountRule rule;
    private final AtomicInteger remainingUses;                   // shared mutable state

    public Coupon(String code, DiscountRule rule, int maxUses) {
        this.code = code;
        this.rule = rule;
        this.remainingUses = new AtomicInteger(maxUses);
    }

    public String code() { return code; }
    public DiscountRule rule() { return rule; }

    /** Atomically claims one redemption; false if none left. */
    public boolean tryConsume() {
        while (true) {
            int current = remainingUses.get();
            if (current <= 0) return false;
            if (remainingUses.compareAndSet(current, current - 1)) return true;
        }
    }

    public void giveBack() { remainingUses.incrementAndGet(); }  // e.g. payment failed
}

public record PriceBreakdown(long subtotalPaise, long discountPaise, long payablePaise) {}

public class CouponService {
    private final Map<String, Coupon> coupons = new ConcurrentHashMap<>();

    public void register(Coupon coupon) {
        if (coupons.putIfAbsent(coupon.code(), coupon) != null)
            throw new IllegalStateException("duplicate code " + coupon.code());
    }

    public PriceBreakdown apply(String code, Cart cart) {
        Coupon coupon = coupons.get(code);
        if (coupon == null) throw new IllegalArgumentException("unknown coupon " + code);

        long subtotal = cart.subtotalPaise();
        long discount = coupon.rule().discountPaise(cart);
        if (discount == 0) return new PriceBreakdown(subtotal, 0, subtotal);   // not applicable, nothing consumed

        if (!coupon.tryConsume()) throw new CouponExhaustedException(code);
        return new PriceBreakdown(subtotal, discount, subtotal - discount);
    }
}` },
        { t: 'sequence', caption: 'The core flow traced: apply a coupon to a cart.', actors: [{ id: 'c', label: 'Checkout' }, { id: 's', label: 'CouponService' }, { id: 'cp', label: 'Coupon' }, { id: 'r', label: 'DiscountRule' }],
          steps: [
            { from: 'c', to: 's', text: 'apply("SAVE10", cart)' },
            { from: 's', to: 'cp', text: 'lookup by code' },
            { from: 's', to: 'r', text: 'discountPaise(cart)', note: 'PercentOff: 10 percent if subtotal >= minimum' },
            { from: 'r', to: 's', text: '5000', dashed: true },
            { from: 's', to: 'cp', text: 'tryConsume()', note: 'atomic CAS on remainingUses' },
            { from: 's', to: 'c', text: 'PriceBreakdown(50000, 5000, 45000)', dashed: true }
          ] },
        { t: 'h', text: 'Step 7: concurrency and extensibility' },
        { t: 'p', text: "**Shared mutable state:** only `Coupon.remainingUses` and the coupon map. **Invariant:** redemptions never exceed `maxUses`. A naive `if (remaining > 0) remaining--` is check-then-act; two threads could both pass at `remaining == 1`. The compare-and-set loop in `tryConsume` makes claim atomic with no lock, and a concurrent map handles registration. `Cart` and the rules are immutable, so they need no protection. Note the design decision to consume *after* computing the discount and only when the discount is non-zero, so inapplicable carts do not burn a redemption. If payment later fails, `giveBack()` returns it; a production system would reserve with an expiry (see [[concurrency-basics]] and, across servers, a database counter with a conditional update)." },
        { t: 'p', text: "**Extensibility, shown live:** 'add buy-one-get-one on SKU-9' is `record Bogo(String sku) implements DiscountRule` and one `register` call. `CouponService`, `Coupon` and tests for existing rules are untouched, which is Open/Closed in action ([[solid]]). 'Add expiry' is a `Clock` and `expiresAt` on `Coupon` (inject the clock for testing). 'Stack two coupons' changes `apply` to accept a list and a combination policy, which is a reason to keep `apply` thin." },
        { t: 'h', text: 'Step 8: test' },
        { t: 'code', lang: 'java', caption: 'Three tests that cover the happy path, a boundary and the concurrency invariant (JUnit 5 style).', code: `@Test
void percentOffAppliesAboveMinimum() {
    CouponService svc = new CouponService();
    svc.register(new Coupon("SAVE10", new PercentOff(10, 30_000), 100));
    Cart cart = new Cart(List.of(new CartItem("SKU-9", 25_000, 2)));      // subtotal 50000

    PriceBreakdown p = svc.apply("SAVE10", cart);

    assertEquals(5_000, p.discountPaise());
    assertEquals(45_000, p.payablePaise());
}

@Test
void belowMinimumDoesNotConsumeRedemption() {
    CouponService svc = new CouponService();
    Coupon c = new Coupon("SAVE10", new PercentOff(10, 30_000), 1);
    svc.register(c);
    Cart small = new Cart(List.of(new CartItem("SKU-1", 10_000, 1)));

    assertEquals(0, svc.apply("SAVE10", small).discountPaise());
    assertTrue(c.tryConsume());                                            // the one use is still there
}

@Test
void neverExceedsMaxUsesUnderContention() throws Exception {
    CouponService svc = new CouponService();
    svc.register(new Coupon("ONCE", new FlatOff(1_000, 0), 5));
    Cart cart = new Cart(List.of(new CartItem("SKU-1", 10_000, 1)));
    java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(16);
    java.util.concurrent.atomic.AtomicInteger success = new java.util.concurrent.atomic.AtomicInteger();

    java.util.List<java.util.concurrent.Future<?>> fs = new java.util.ArrayList<>();
    for (int i = 0; i < 200; i++) {
        fs.add(pool.submit(() -> {
            try { svc.apply("ONCE", cart); success.incrementAndGet(); }
            catch (CouponExhaustedException ignored) { }
        }));
    }
    for (java.util.concurrent.Future<?> f : fs) f.get();
    pool.shutdown();

    assertEquals(5, success.get());
}` },
        { t: 'callout', kind: 'sde2', title: 'What made this answer strong', text: "Requirements named the variation (more coupon kinds) and the concurrency need (redemption limit). The model put the rule behind an interface, the counter inside the entity that owns it, and used composition rather than a coupon-type hierarchy. Code was built around one flow, compact and runnable. The concurrency fix was minimal and justified, extension was demonstrated with a concrete new class, and the tests included the invariant under contention." }
      ]
    },
    {
      id: 'what-interviewers-look-for',
      title: 'What SDE-2 interviewers look for',
      blocks: [
        { t: 'p', text: "Most companies score LLD on a rubric with a handful of dimensions. Knowing them tells you where to spend scarce minutes." },
        { t: 'table', head: ['Dimension', 'Meets the bar (SDE-2)', 'Below the bar'], rows: [
          ['Requirements', 'Asks design-changing questions; states assumptions and non-goals; restates scope', 'Starts coding at once; or asks only trivia'],
          ['Modelling', 'Sensible entities, correct relationships, behaviour placed with data', 'Class per noun; a single Manager class holding all logic; anemic entities'],
          ['OOP and SOLID', 'Interfaces at real variation points; composition; small cohesive classes', 'Type switches, deep inheritance, concrete dependencies everywhere'],
          ['Patterns', 'Few patterns, each with a stated problem', 'No patterns where needed, or patterns everywhere for show'],
          ['Code quality', 'Compiles mentally; readable names; handles errors and edge cases; idiomatic Java', 'Pseudo-code, long methods, null-heavy, magic numbers'],
          ['Extensibility', 'Demonstrates adding a new type or rule without editing core code', 'Cannot answer how a new requirement fits'],
          ['Concurrency', 'Identifies shared state and invariant; correct fix; knows single-JVM limits', 'Sprinkles synchronized randomly, or never considers it'],
          ['Testing', 'Designs for testability (injected dependencies, clock); writes or describes tests', 'No tests; untestable static dependencies'],
          ['Communication', 'Narrates trade-offs; welcomes redirects; checks in', 'Silent coding; defensive about feedback']
        ], caption: 'Typical LLD evaluation dimensions. Code quality and extensibility carry the most weight.' },
        { t: 'callout', kind: 'sde2', title: 'SDE-1 versus SDE-2', text: "At SDE-1 a working, reasonably structured solution passes. At SDE-2 you are expected to *own the design discussion*: pick the abstraction boundaries, volunteer concurrency and failure handling before being asked, explain what you chose not to do, and show that adding the next requirement costs one class. The difference is judgement and initiative, not extra patterns." },
        { t: 'h', text: 'Signals interviewers read quickly' },
        { t: 'list', ordered: false, items: [
          "Whether you wrote down the use cases and then **traced a use case** through your classes.",
          "Whether the **main class is a façade** with a handful of verbs rather than a bag of everything.",
          "Whether your **names are from the domain** (`Reservation`, `Slot`) instead of generic (`Data`, `Manager`, `Helper`).",
          "Whether **invalid states are impossible** (constructor validation, immutable values, enum states) instead of guarded by comments.",
          "Whether you **keep going when stuck**: a stated assumption and a stub beat silence."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: depth, breadth and when to stop',
      blocks: [
        { t: 'p', text: "Every LLD answer is a negotiation between **completeness** and **time**. The framework gives a default allocation, but you adjust to the problem and the interviewer." },
        { t: 'compare', title: 'Two ways to spend the code phase', items: [
          { name: 'Breadth-first (all classes, shallow)', pros: ['Shows the whole model quickly', 'Interviewer sees all entities'], cons: ['No flow works end to end', 'Many stubs invite "show me this method" questions you cannot answer', 'Bugs hide in the unfinished parts'], useWhen: 'The interviewer explicitly wants a design-only discussion.' },
          { name: 'Depth-first on the core flow', pros: ['One complete, correct scenario', 'Natural to test and trace', 'Extension points show up where the code touches them'], cons: ['Peripheral entities are only sketched', 'Needs discipline to say "stubbed" clearly'], useWhen: 'Default. Code the flow that carries the main use case, stub the rest, and say what is stubbed.' }
        ] },
        { t: 'h', text: 'How much design is enough?' },
        { t: 'list', ordered: false, items: [
          "**Interfaces:** only where you can name a second implementation or a test fake. Otherwise concrete classes; say 'I would extract an interface when a second case appears'.",
          "**Patterns:** two or three, each tied to a requirement. Mention others as extension options in one line.",
          "**Persistence:** a repository interface with an in-memory implementation is usually enough; do not design SQL tables unless asked.",
          "**Concurrency:** go deep where the problem is inherently concurrent (booking, allocation, cache, rate limiter) and brief where it is not (a calculator).",
          "**Error handling:** a small, consistent policy (domain exceptions for violations, `Optional` for not-found) beats elaborate hierarchies."
        ] },
        { t: 'callout', kind: 'warn', title: 'The opposite failure: under-engineering', text: "Candidates who over-learn 'avoid over-engineering' can swing to one `Main` class and static methods. The interviewer cannot see extensibility, testability or modelling skill in that. Show at least one deliberate extension point and one injected dependency, and name them." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world parallels',
      blocks: [
        { t: 'p', text: "The framework mirrors what experienced engineers do when designing a module in a real codebase, only compressed: a short design note (requirements and non-goals), an entity and interface sketch for review, a thin vertical slice implemented first (a 'walking skeleton'), then hardening for concurrency and failure, and tests. Design docs at many companies have exactly these headings." },
        { t: 'list', ordered: false, items: [
          "**Walking skeleton / vertical slice:** the practice of implementing one end-to-end flow first is the agile equivalent of step 6.",
          "**Domain-driven design:** entities, value objects and aggregates ([[domain-driven-design]]) are the vocabulary of steps 2 and 3.",
          "**Hexagonal or clean architecture:** step 4's interfaces for persistence and external providers are ports; their implementations are adapters ([[patterns-structural]]).",
          "**Design review checklists:** SOLID ([[solid]]) and the concurrency checklist ([[concurrency-basics]]) are what reviewers apply to your pull request, as interviewers apply them to your whiteboard."
        ] },
        { t: 'p', text: "This is why practising LLD pays off beyond interviews: the same habit produces modules that other engineers can extend. Practise with the problem set in this track, starting with the beginner-level ones: [[lld-parking-lot]], [[lld-library-management]], [[lld-vending-machine]], [[lld-atm]], [[lld-snake-ladder]]; then the harder concurrency-heavy ones: [[lld-elevator]], [[lld-bookmyshow]], [[lld-lru-cache]], [[lld-rate-limiter]], [[lld-kv-store]]; and the extensibility-heavy ones: [[lld-splitwise]], [[lld-notification]], [[lld-logger]], [[lld-food-ordering]], [[lld-chess]]." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: opening, narrating and closing',
      blocks: [
        { t: 'callout', kind: 'interview', title: 'A 30-second opening', text: "'Before I design, let me clarify scope. I will ask about the core use cases, the kinds of variation we expect, scale and concurrency. Then I will identify entities and relationships, define the main interfaces, pick patterns only where they solve a stated problem, code the core flow, then discuss thread-safety, extensibility and tests. Does that order work for you?'" },
        { t: 'callout', kind: 'interview', title: 'A 30-second closing', text: "'To summarise: the façade exposes park, unpark and pay; pricing varies behind a strategy so new tariffs are new classes; spot allocation is atomic per spot to avoid double allocation; entities hold their own invariants. Trade-offs: in-memory and single JVM, so across servers I would move allocation into a database transaction. With more time I would add reservations and a persistence layer behind a repository.'" },
        { t: 'h', text: 'Narration habits that score' },
        { t: 'list', ordered: false, items: [
          "**Think aloud in decisions, not in noise.** 'I am making Rule an interface because tariffs will change; I am keeping Spot concrete because it will not.'",
          "**Check in at boundaries.** After requirements, after the class diagram, before coding: 'Is this the scope you had in mind?'",
          "**Name what you skip.** 'I will leave validation of license plates out; here is where it would go.'",
          "**Take hints as free points.** An interviewer's question is a pointer to where the rubric is; fold it into the design and thank them rather than defend.",
          "**Trace a scenario.** After coding, walk one example through line by line, including a failure case."
        ] },
        { t: 'h', text: 'Classic follow-ups after your design' },
        { t: 'list', ordered: false, items: [
          "'Add a new vehicle type / payment method / tariff. What changes?' (One new class plus registration; nothing in core.)",
          "'Make it thread-safe.' (Name shared state and invariant; per-entity lock or CAS; see [[concurrency-basics]].)",
          "'What if the process restarts?' (Repository interface; persistence boundary; idempotent operations.)",
          "'How would you test this?' (Inject clock, repository, gateways; unit-test rules; concurrency stress test.)",
          "'How would it scale to many instances?' (State moves to a database; locks become constraints or distributed locks; link to HLD thinking in [[interview-framework]].)",
          "'Which SOLID principle does this design best show, and where does it violate one?' (Be honest about trade-offs.)"
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Common mistakes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Coding before clarifying.** You design the wrong thing perfectly.",
          "**God class named Manager or System.** Everything reachable from one class, no encapsulation, impossible to extend ([[oop-principles]]).",
          "**Class explosion from nouns.** Models for every word in the prompt; no behaviour on any of them.",
          "**Inheritance for everything.** `Car extends Vehicle extends Object` is fine; `FourWheelerElectricCarWithReservation` is not. Prefer composition and interfaces.",
          "**Patterns by name-dropping.** Naming Visitor, Abstract Factory and Mediator in one answer with no problem attached is a negative signal.",
          "**Pseudo-code in place of Java.** The code is evaluated. Use real syntax, valid generics, correct exceptions.",
          "**Ignoring edge cases.** Lot full, duplicate booking, null, zero quantity, expired items, payment failure.",
          "**Money in double.** Use long minor units or BigDecimal.",
          "**Global mutable singletons.** Hidden dependencies and untestable code ([[patterns-creational]]). Inject instead.",
          "**Concurrency as an afterthought or as an obsession.** Add it deliberately where state is shared; do not synchronize every method, and do not ignore it.",
          "**Never running the code mentally.** Trace one scenario through your classes; most bugs surface in two minutes.",
          "**Going silent.** If stuck, say what you are considering. Silence reads as being lost."
        ] }
      ]
    }
  ],
  takeaways: [
    "LLD rewards a repeatable process: clarify, entities, relationships, APIs and interfaces, patterns, core code, concurrency and extensibility, test.",
    "Ask clarifying questions that change the design (actors, variation, scale, concurrency, failures) and state assumptions and non-goals aloud.",
    "Budget roughly 5 minutes clarify, 5 modelling, 4 APIs, 3 patterns, 18 code, 6 hardening, 4 test and wrap in a 45-minute round.",
    "Write the public interface before the implementation, and code the single most important flow end to end before breadth.",
    "Use a pattern only when you can name the pain it relieves; two or three well-justified patterns beat a list of names.",
    "Demonstrate extensibility with a concrete new class and identify shared mutable state plus its invariant for concurrency.",
    "SDE-2 candidates own the design discussion: volunteer failure handling, trade-offs and the single-JVM boundary before being asked.",
    "Avoid the standard failures: coding too early, god Manager classes, class-per-noun models, pseudo-code, no tests, and silence."
  ],
  interviewQuestions: [
    { q: 'Walk me through how you approach an LLD problem you have never seen.', level: 'SDE-2', hint: 'Give the eight steps with the reason for each.',
      answer: [
        'Clarify requirements, use cases, variation, scale, concurrency and non-goals; state assumptions.',
        'Extract entities from nouns and verbs, assign behaviour to the class that owns the data, sketch relationships with multiplicity.',
        'Define the facade API and interfaces at variation points; choose patterns tied to stated pains.',
        'Code the core flow first, then address concurrency and extensibility with a concrete example, and finish with tests and trade-offs.'
      ] },
    { q: 'How do you decide which design patterns to use in a design?', level: 'SDE-2', hint: 'Map smell to pattern; resist name-dropping.',
      answer: [
        'Look for requirement phrases that signal variation: multiple types, swap algorithms, lifecycle states, notify others, undo, escalation.',
        'Match to the smell: Strategy, State, Observer, Command, Chain, Factory or Builder for creation.',
        'State the problem solved and the cost (extra classes); skip a pattern when there is a single stable variant.',
        'Prefer composition and small interfaces; mention other patterns as one-line extension options.'
      ] },
    { q: 'You have 10 minutes left and the code is half done. What do you do?', level: 'SDE-2', hint: 'Prioritise the end-to-end flow and communicate.',
      answer: [
        'Tell the interviewer the plan: finish the core flow, stub peripheral parts explicitly.',
        'Complete the one main use case so it can be traced end to end; use records and omit accessors.',
        'Spend 2 to 3 minutes on concurrency and extensibility verbally, pointing at the lines where locks or new classes would go.',
        'Close with a short trace of a scenario and the trade-offs you made because of time.'
      ] },
    { q: 'The interviewer says "now make it thread-safe". What is your process?', level: 'SDE-2', hint: 'Shared state, invariant, lightest tool, scope.',
      answer: [
        'List the shared mutable state and write the invariant it must keep (no double booking, count never exceeds limit).',
        'Find check-then-act and read-modify-write sequences; make each atomic with a per-entity lock, compare-and-set or a concurrent map method.',
        'Prefer immutability for values, lock ordering for multi-entity operations, and short critical sections with no foreign calls.',
        'State the limit: this protects one JVM; across servers use database constraints or distributed locks.'
      ] }
  ],
  quiz: [
    { q: 'The interviewer says "design a library system" and you have 45 minutes. Which opening is best?', options: [
      'Immediately write `class Library` with all methods, then ask questions when stuck',
      'Draw a full UML diagram for 20 minutes before coding',
      'Ask which use cases are in scope (borrow, return, search, fines?), what varies (membership types, loan periods), scale and concurrency, state assumptions, then model entities',
      'Ask for the database schema'
    ], answer: 2, explain: 'Clarifying questions that change the design, followed by stated assumptions, are what the first five minutes are for. Coding first risks solving the wrong problem; a 20-minute diagram burns the time needed for code; the database schema is a downstream decision in LLD.' },
    { q: 'Your solution has a `LibraryManager` containing member checks, fine calculation, book search and notification sending, with entities holding only getters. What is the main problem an SDE-2 interviewer will flag?', options: [
      'There are too few classes',
      'It uses Java instead of Python',
      'The code is too short',
      'A god class with anemic entities: low cohesion and no extension points; behaviour should move to the entities that own the data, with interfaces at variation points'
    ], answer: 3, explain: 'This is the most common modelling failure: one class owns all logic and the domain objects are data bags. The fix is to assign each rule to the information expert (fines to Loan, availability to Book) and introduce interfaces where variation is expected.' },
    { q: 'With 20 minutes of coding time, which strategy is most likely to score well?', options: [
      'Write every class with signatures and TODO bodies so the whole model is visible',
      'Implement the main use case end to end (interfaces, entities, service), stub peripheral parts explicitly, then trace a scenario',
      'Write only utility methods since they are quick to finish',
      'Write the tests first for all possible features'
    ], answer: 1, explain: 'A complete flow demonstrates correctness, makes extension points concrete and supports tracing. A shallow whole-model with TODOs invites questions you cannot answer; utilities show nothing about design; testing all features is impossible in the time.' },
    { q: 'After you finish the code, the interviewer asks, "What if two checkouts redeem the last coupon use at the same time?" What is the strongest response?', options: [
      'It will not happen in practice',
      'Make every method synchronized',
      'Switch the project to a distributed database',
      'Identify the redemption counter as the shared state and the "never exceed limit" invariant, make the claim atomic (compare-and-set or a lock on the coupon), and mention that across servers a conditional database update is needed'
    ], answer: 3, explain: 'Naming the shared state and invariant, then choosing a minimal atomic fix and noting its single-JVM scope, is the pattern interviewers reward. Blanket synchronization and dismissing the problem show lack of judgement; jumping to a distributed database ignores the question as asked.' },
    { q: 'A candidate lists Singleton, Factory, Builder, Observer, Visitor and Mediator at the start of a simple ticketing design "to show patterns". How will an experienced interviewer most likely react?', options: [
      'Positively, because more patterns means a better design',
      'Neutrally; patterns are not evaluated',
      'Negatively: patterns without a stated problem are noise and may indicate memorisation without judgement; the candidate should tie each to a requirement',
      'They will stop the interview'
    ], answer: 2, explain: 'Interviewers look for patterns used to solve a named problem with its cost acknowledged. A pattern list without reasons is a warning sign for over-engineering. Choosing two or three patterns that each solve a concrete requirement is stronger.' }
  ],
  flashcards: [
    { front: 'The eight steps of the LLD framework', back: 'Clarify requirements, identify entities, define relationships, design APIs and interfaces, choose patterns, code the core flow, handle concurrency and extensibility, test and wrap up.' },
    { front: 'What makes a clarifying question good?', back: 'It can change a class, an interface or a lock: about actors, use cases, variation, scale, concurrency, failure cases or non-goals.' },
    { front: '45-minute LLD time budget', back: 'About 5 clarify, 5 entities and relationships, 4 APIs, 3 patterns, 18 coding, 6 concurrency and extensibility, 4 test and wrap-up.' },
    { front: 'Why code the core flow first?', back: 'One complete, traceable end-to-end scenario shows correctness and extension points; breadth-first stubs hide bugs and invite questions you cannot answer.' },
    { front: 'How to justify a pattern in an interview', back: 'Name the specific pain (repeated type switch, fan-out, undo), the pattern that relieves it, and its cost in extra classes.' },
    { front: 'How to demonstrate extensibility', back: 'Show a new requirement fitting as a new class plus registration, with no edits to core classes.' },
    { front: 'Concurrency checklist for LLD', back: 'Find shared mutable state, state the invariant, find check-then-act or read-modify-write, choose per-entity lock, CAS or concurrent method, order locks, mention the single-JVM limit.' },
    { front: 'Most common LLD mistakes', back: 'Coding before clarifying, god Manager class with anemic entities, class per noun, name-dropped patterns, pseudo-code, no edge cases or tests, ignoring concurrency.' },
    { front: 'SDE-2 versus SDE-1 in LLD', back: 'SDE-2 owns the discussion: chooses boundaries, volunteers concurrency and failure handling, explains non-goals and trade-offs, and shows the next requirement costs one class.' },
    { front: 'What to say if the interviewer says "you decide"?', back: 'State the simplest sensible assumption aloud (for example single JVM, in-memory, integer paise) and note where it could change.' }
  ],
  resources: [
    { title: 'Hello Interview: Low-Level Design in a Hurry', url: 'https://www.hellointerview.com/learn/low-level-design/in-a-hurry/introduction', type: 'article', author: 'Hello Interview', why: 'A practitioner delivery framework for LLD rounds; compare its steps with the eight here and keep what suits you.', free: true },
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Quick reference to confirm which pattern fits a smell and to recall class structure under time pressure.', free: true },
    { title: 'Uncle Bob: The Single Responsibility Principle', url: 'https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html', type: 'article', author: 'Robert C. Martin', why: 'Use it as the review lens when you check your class diagram for god classes.', free: true },
    { title: 'Java Concurrency in Practice', url: 'https://jcip.net/', type: 'book', author: 'Brian Goetz et al.', why: 'Reference for the concurrency step: thread safety, immutability and safe publication.', free: false }
  ]
});
