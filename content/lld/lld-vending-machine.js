SDH.addTopic({
  id: 'lld-vending-machine',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Vending Machine',
  subtitle: 'The textbook State pattern problem: coins in, product out, correct change, safe refunds and an admin who refills it.',
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ['lld', 'vending-machine', 'state-pattern', 'change-making', 'strategy-pattern', 'java'],
  prereqs: ['oop-principles', 'patterns-behavioral', 'lld-interview-framework'],
  related: ['lld-atm', 'lld-elevator', 'lld-parking-lot', 'solid', 'uml-and-modeling'],
  summary: 'Design a vending machine that accepts coins, lets a customer pick a product, dispenses it and returns correct change, refunds on cancel, and supports admin refills. The State pattern replaces a tangle of boolean flags, a change-making strategy handles limited coin stock, and a single machine-level lock keeps inventory and cash consistent.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "A vending machine has rows of slots, each holding one kind of product with a price and a count. A customer inserts coins, selects a slot, receives the product and any change. They can cancel and get their coins back. An operator refills products and coins and collects cash." },
        { t: 'p', text: "Why interviewers like it: the behaviour of every button depends on **what the machine is currently doing**. Pressing 'select' with no money is an error, with enough money it dispenses, with too little it asks for more. If you track this with flags (`hasMoney`, `isDispensing`, `outOfOrder`) the code becomes a lattice of nested ifs. This is *the* canonical use of the **State pattern**. A second, subtler test is **change-making**: the machine can only return coins it physically has." },
        { t: 'callout', kind: 'interview', title: 'What gets you the offer', text: "Draw the state machine first, on the board, before any class. Then say: 'each state is a class implementing the same interface, so each action is a method with different behaviour per state, and I will never write if (state == X)'. Then handle the change-making edge case without being asked." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Cash only, or cards and mobile payments? (Coins only; payment is an extension.)",
          "Which coin denominations? Notes? (Coins 5, 10, 20, 50, 100 in minor units; notes out of scope.)",
          "Multiple items per transaction? (One product per purchase; customer can cancel and retry.)",
          "What if the machine cannot make exact change? (Refuse the purchase and let the customer cancel, leaving state unchanged.)",
          "Does the customer get a refund on cancel? (Yes, exactly the coins inserted.)",
          "Admin operations: refill products, load coins, collect cash? (Yes.)",
          "Is the machine networked (telemetry)? (Out of scope, mentioned in follow-ups.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Customer can insert coins; the machine tracks the running balance.",
          "Customer can select a slot: if sold out, error; if balance is below the price, ask for the shortfall; otherwise dispense and return change.",
          "Customer can cancel before dispensing and get the inserted coins back.",
          "Change is computed from the coins the machine actually holds; if impossible, the purchase is refused without side effects.",
          "Admin can refill slots, load coins and collect cash while keeping a float for change.",
          "Admin can put the machine out of service (customer money is refunded first)."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Correct money handling:** no coin is created or lost; refunds return the exact coins inserted.",
          "**Illegal actions fail loudly:** you cannot dispense without paying.",
          "**Extensible:** new states, new change algorithms, new payment types.",
          "**Thread-safe:** the machine's mutations (customer, admin, remote monitor) are serialised.",
          "**Testable** without hardware."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Hardware drivers, motors and sensors, notes and card readers, network telemetry, price promotions, and a UI. We model the logic and print messages." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Coin', '`enum Coin` with a value', 'Closed set of denominations; the value is data.'],
          ['Product', '`record Product(name, price)`', 'Immutable catalog data.'],
          ['Slot (code, product, quantity)', '`class Slot`', 'Mutable inventory unit identified by a code such as A1.'],
          ['Vending machine', '`class VendingMachine` (context)', 'Owns inventory, the cash bank, the inserted coins and the current state. Exposes the public API.'],
          ['Idle / has money / out of service', '`interface VendingState` + 3 classes', 'Each action behaves differently by state: the State pattern.'],
          ['Make change', '`interface ChangeMaker`', 'Greedy is simple; exact search handles limited coin stock. Strategy.'],
          ['Purchase result', '`record Purchase(product, change)`', 'Immutable value returned to the caller.'],
          ['Insert, select, cancel', 'methods on state interface', 'Customer actions, dispatched to the current state.'],
          ['Refill, collect cash', 'admin methods on the machine', 'Operator actions that do not depend on customer state.']
        ], caption: 'The machine is the State pattern context; states decide what each customer action does.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`VendingMachine` **has a** current `VendingState` (replaced on transitions), **has many** `Slot`, **has two** coin maps (bank and inserted) and **uses** a `ChangeMaker`.",
          "`Slot` **holds** one `Product` and a quantity.",
          "Concrete states **call back** into the machine's package-private operations (add coin, complete purchase, refund). They hold no data themselves."
        ] },
        { t: 'callout', kind: 'tip', title: 'Keep states stateless', text: "States contain behaviour, not data. All mutable data (balance, inventory, bank) lives in the machine, so replacing the state object never loses information and states can even be shared singletons." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Structure: the context delegates actions to its current state; a strategy makes change.',
          nodes: [
            { id: 'vm', label: 'VendingMachine', kind: 'service', sub: 'context: slots, bank, inserted' },
            { id: 'vs', label: 'VendingState', kind: 'external', sub: 'interface' },
            { id: 'idle', label: 'IdleState', kind: 'service' },
            { id: 'has', label: 'HasMoneyState', kind: 'service' },
            { id: 'oos', label: 'OutOfServiceState', kind: 'service' },
            { id: 'cm', label: 'ChangeMaker', kind: 'external', sub: 'interface' },
            { id: 'gr', label: 'GreedyChangeMaker', kind: 'service' },
            { id: 'ex', label: 'ExactChangeMaker', kind: 'service' },
            { id: 'slot', label: 'Slot', kind: 'db', sub: 'product, quantity' }
          ],
          edges: [
            { from: 'vm', to: 'vs', label: 'has-a (current)' },
            { from: 'idle', to: 'vs', label: 'implements', dashed: true },
            { from: 'has', to: 'vs', label: 'implements', dashed: true },
            { from: 'oos', to: 'vs', label: 'implements', dashed: true },
            { from: 'vm', to: 'cm', label: 'uses' },
            { from: 'gr', to: 'cm', label: 'implements', dashed: true },
            { from: 'ex', to: 'cm', label: 'implements', dashed: true },
            { from: 'vm', to: 'slot', label: 'has-many' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'State machine of the customer session.',
          nodes: [
            { id: 'idle', label: 'Idle', kind: 'service' },
            { id: 'has', label: 'HasMoney', kind: 'service' },
            { id: 'oos', label: 'OutOfService', kind: 'service' }
          ],
          edges: [
            { from: 'idle', to: 'has', label: 'insertCoin' },
            { from: 'has', to: 'has', label: 'insertCoin / select failed' },
            { from: 'has', to: 'idle', label: 'select ok (dispense) / cancel (refund)' },
            { from: 'idle', to: 'oos', label: 'admin: out of service' },
            { from: 'has', to: 'oos', label: 'admin: refund then OOS' },
            { from: 'oos', to: 'idle', label: 'admin: back in service' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['State: `VendingState`', "Insert, select and cancel behave differently when idle, holding money or out of service. New states (maintenance, card-processing) must not edit existing ones.", "Boolean flags and nested ifs: `if (hasMoney && !dispensing && !outOfOrder)` grows combinatorially and illegal combinations become reachable. An `enum State` with a `switch` in every method is better but still forces every new state to edit all methods (violates Open/Closed)."],
          ['Strategy: `ChangeMaker`', "How to return change is an algorithm with real alternatives: greedy (fast, fails with limited coins) versus exact search.", "Hard-coding greedy inside `VendingMachine`: a customer is refused exact change that the machine could have produced."],
          ['Enum with data: `Coin`', 'Denominations are a closed set with a numeric value.', "A `Coin` class hierarchy: no behaviour differs."],
          ['Context holds all data', 'States are stateless and replaceable.', "State objects holding balance: transitions must copy data and bugs hide in the copy."],
          ['Synchronized context', "Operations are short, in-memory and rarely contended; one lock keeps inventory, bank and balance consistent.", "Fine-grained locks per slot and per coin: more code, more deadlock risk, no real throughput gain for one physical machine."],
          ['No Singleton', 'A fleet has many machines; tests create several.', "A global `VendingMachine.getInstance()`."]
        ], caption: 'State and Strategy are covered in [[patterns-behavioral]].' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Money is in integer minor units. Inserted coins are tracked separately from the bank so a cancel returns the **exact** coins inserted. On purchase, change is computed on a scratch copy of bank plus inserted coins; the real maps change only after change is known to be possible." },
        { t: 'code', lang: 'java', caption: '1. Model and change-making strategies',
          code: `import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

enum Coin {
    FIVE(5), TEN(10), TWENTY(20), FIFTY(50), HUNDRED(100);

    final int value;

    Coin(int value) { this.value = value; }

    /** Denominations from largest to smallest. */
    static List<Coin> descending() {
        List<Coin> list = new ArrayList<>(List.of(values()));
        list.sort((a, b) -> Integer.compare(b.value, a.value));
        return list;
    }
}

record Product(String name, int price) {}

record Purchase(Product product, Map<Coin, Integer> change) {}

class Slot {
    private final Product product;
    private int quantity;

    Slot(Product product, int quantity) {
        this.product = product;
        this.quantity = quantity;
    }

    Product product() { return product; }
    int quantity() { return quantity; }
    void add(int n) { quantity += n; }
    void take() { quantity--; }
}

interface ChangeMaker {
    /** Returns the coins to hand back for the amount, or empty if impossible with the coins available. */
    Optional<Map<Coin, Integer>> makeChange(int amount, Map<Coin, Integer> available);
}

/** Fast, but can fail even when a solution exists if big coins are scarce. */
class GreedyChangeMaker implements ChangeMaker {
    @Override
    public Optional<Map<Coin, Integer>> makeChange(int amount, Map<Coin, Integer> available) {
        Map<Coin, Integer> result = new EnumMap<>(Coin.class);
        int remaining = amount;
        for (Coin coin : Coin.descending()) {
            int take = Math.min(remaining / coin.value, available.getOrDefault(coin, 0));
            if (take > 0) {
                result.put(coin, take);
                remaining -= take * coin.value;
            }
        }
        return remaining == 0 ? Optional.of(result) : Optional.empty();
    }
}

/** Depth-first search over bounded coin counts: finds a solution whenever one exists. */
class ExactChangeMaker implements ChangeMaker {
    @Override
    public Optional<Map<Coin, Integer>> makeChange(int amount, Map<Coin, Integer> available) {
        List<Coin> coins = Coin.descending();
        int[] used = new int[coins.size()];
        if (!search(coins, available, 0, amount, used)) return Optional.empty();
        Map<Coin, Integer> result = new EnumMap<>(Coin.class);
        for (int i = 0; i < used.length; i++) {
            if (used[i] > 0) result.put(coins.get(i), used[i]);
        }
        return Optional.of(result);
    }

    private boolean search(List<Coin> coins, Map<Coin, Integer> available, int idx, int remaining, int[] used) {
        if (remaining == 0) return true;
        if (idx == coins.size()) return false;
        Coin coin = coins.get(idx);
        int max = Math.min(remaining / coin.value, available.getOrDefault(coin, 0));
        for (int take = max; take >= 0; take--) { // try big coins first, back off if the rest fails
            used[idx] = take;
            if (search(coins, available, idx + 1, remaining - take * coin.value, used)) return true;
        }
        used[idx] = 0;
        return false;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. States and the machine (context)',
          code: `interface VendingState {
    String name();
    void insertCoin(VendingMachine m, Coin coin);
    Purchase select(VendingMachine m, String code);
    Map<Coin, Integer> cancel(VendingMachine m);
}

class IdleState implements VendingState {
    public String name() { return "IDLE"; }

    public void insertCoin(VendingMachine m, Coin coin) {
        m.addInserted(coin);
        m.setState(new HasMoneyState());
    }

    public Purchase select(VendingMachine m, String code) {
        throw new IllegalStateException("Insert coins first");
    }

    public Map<Coin, Integer> cancel(VendingMachine m) { return Map.of(); }
}

class HasMoneyState implements VendingState {
    public String name() { return "HAS_MONEY"; }

    public void insertCoin(VendingMachine m, Coin coin) { m.addInserted(coin); }

    public Purchase select(VendingMachine m, String code) {
        Purchase purchase = m.completePurchase(code); // throws, leaving state and coins untouched, on failure
        m.setState(new IdleState());
        return purchase;
    }

    public Map<Coin, Integer> cancel(VendingMachine m) {
        Map<Coin, Integer> refund = m.refundInserted();
        m.setState(new IdleState());
        return refund;
    }
}

class OutOfServiceState implements VendingState {
    public String name() { return "OUT_OF_SERVICE"; }

    public void insertCoin(VendingMachine m, Coin coin) {
        throw new IllegalStateException("Out of service: take your coin back");
    }

    public Purchase select(VendingMachine m, String code) {
        throw new IllegalStateException("Out of service");
    }

    public Map<Coin, Integer> cancel(VendingMachine m) { return Map.of(); }
}

class VendingMachine {
    private final Map<String, Slot> slots = new LinkedHashMap<>();
    private final Map<Coin, Integer> bank = new EnumMap<>(Coin.class);
    private final Map<Coin, Integer> inserted = new EnumMap<>(Coin.class);
    private final ChangeMaker changeMaker;
    private VendingState state = new IdleState();
    private int balance;

    VendingMachine(ChangeMaker changeMaker) { this.changeMaker = changeMaker; }

    // ---- customer API: every call is serialised and dispatched to the current state ----
    synchronized void insertCoin(Coin coin) { state.insertCoin(this, coin); }
    synchronized Purchase select(String code) { return state.select(this, code); }
    synchronized Map<Coin, Integer> cancel() { return state.cancel(this); }
    synchronized String stateName() { return state.name(); }
    synchronized int balance() { return balance; }

    // ---- admin API ----
    synchronized void refill(String code, Product product, int quantity) {
        if (quantity <= 0) throw new IllegalArgumentException("quantity must be positive");
        Slot slot = slots.get(code);
        if (slot == null || slot.quantity() == 0) slots.put(code, new Slot(product, quantity));
        else if (slot.product().equals(product)) slot.add(quantity);
        else throw new IllegalStateException("Empty slot " + code + " before changing its product or price");
    }

    synchronized void loadCoins(Coin coin, int count) {
        if (count <= 0) throw new IllegalArgumentException("count must be positive");
        bank.merge(coin, count, Integer::sum);
    }

    /** Removes cash above a float of 'keepPerCoin' coins of each kind so change stays possible. */
    synchronized Map<Coin, Integer> collectCash(int keepPerCoin) {
        if (keepPerCoin < 0) throw new IllegalArgumentException("float cannot be negative");
        Map<Coin, Integer> taken = new EnumMap<>(Coin.class);
        for (Coin c : Coin.values()) {
            int have = bank.getOrDefault(c, 0);
            if (have > keepPerCoin) {
                taken.put(c, have - keepPerCoin);
                bank.put(c, keepPerCoin);
            }
        }
        return taken;
    }

    /** Returns the coins ejected to the customer (empty if no purchase was in progress). */
    synchronized Map<Coin, Integer> setOutOfService(boolean outOfService) {
        if (outOfService) {
            Map<Coin, Integer> refund = refundInserted(); // never keep customer money
            state = new OutOfServiceState();
            return refund;
        }
        // only leave OUT_OF_SERVICE; resetting a live purchase would strand its coins
        if (state instanceof OutOfServiceState) state = new IdleState();
        return Map.of();
    }

    // ---- operations used by states; called only while the machine lock is held ----
    void setState(VendingState next) { state = next; }

    void addInserted(Coin coin) {
        inserted.merge(coin, 1, Integer::sum);
        balance += coin.value;
    }

    Map<Coin, Integer> refundInserted() {
        Map<Coin, Integer> refund = new EnumMap<>(inserted);
        inserted.clear();
        balance = 0;
        return refund;
    }

    Purchase completePurchase(String code) {
        Slot slot = slots.get(code);
        if (slot == null) throw new IllegalArgumentException("No such slot " + code);
        if (slot.quantity() == 0) throw new IllegalStateException(slot.product().name() + " is sold out");
        int price = slot.product().price();
        if (balance < price) throw new IllegalStateException("Insert " + (price - balance) + " more");

        // Work on a copy: inserted coins may be used for change, but nothing is committed yet
        Map<Coin, Integer> available = new EnumMap<>(bank);
        merge(available, inserted, 1);
        Optional<Map<Coin, Integer>> change = changeMaker.makeChange(balance - price, available);
        if (change.isEmpty()) throw new IllegalStateException("Exact change only"); // customer may cancel
        merge(bank, inserted, 1);
        merge(bank, change.get(), -1);
        slot.take();
        inserted.clear();
        balance = 0;
        return new Purchase(slot.product(), change.get());
    }

    private static void merge(Map<Coin, Integer> target, Map<Coin, Integer> delta, int sign) {
        for (Map.Entry<Coin, Integer> e : delta.entrySet()) {
            target.merge(e.getKey(), sign * e.getValue(), Integer::sum);
        }
    }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Driver (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        VendingMachine vm = new VendingMachine(new ExactChangeMaker());
        vm.refill("A1", new Product("Cola", 35), 2);
        vm.refill("B1", new Product("Chips", 20), 1);
        vm.loadCoins(Coin.FIVE, 2);
        vm.loadCoins(Coin.TEN, 2);
        vm.loadCoins(Coin.TWENTY, 1);

        vm.insertCoin(Coin.FIFTY);
        System.out.println("state=" + vm.stateName() + " balance=" + vm.balance());
        System.out.println("buy A1 -> " + vm.select("A1"));

        vm.insertCoin(Coin.TWENTY);
        try {
            vm.select("A1");
        } catch (IllegalStateException e) {
            System.out.println("select failed: " + e.getMessage());
        }
        System.out.println("cancel -> " + vm.cancel() + " state=" + vm.stateName());

        vm.insertCoin(Coin.TWENTY);
        System.out.println("buy B1 -> " + vm.select("B1"));
        vm.insertCoin(Coin.TWENTY);
        try {
            vm.select("B1");
        } catch (IllegalStateException e) {
            System.out.println("select failed: " + e.getMessage());
        }
        Map<Coin, Integer> ejected = vm.setOutOfService(true);
        System.out.println("state=" + vm.stateName() + " balance=" + vm.balance() + " ejected=" + ejected);

        // Greedy vs exact change: 60 to return from 1 x FIFTY and 3 x TWENTY.
        Map<Coin, Integer> coins = new EnumMap<>(Map.of(Coin.FIFTY, 1, Coin.TWENTY, 3));
        System.out.println("greedy: " + new GreedyChangeMaker().makeChange(60, coins));
        System.out.println("exact:  " + new ExactChangeMaker().makeChange(60, coins));
    }
}

/* Expected output:
state=HAS_MONEY balance=50
buy A1 -> Purchase[product=Product[name=Cola, price=35], change={FIVE=1, TEN=1}]
select failed: Insert 15 more
cancel -> {TWENTY=1} state=IDLE
buy B1 -> Purchase[product=Product[name=Chips, price=20], change={}]
select failed: Chips is sold out
state=OUT_OF_SERVICE balance=0 ejected={TWENTY=1}
greedy: Optional.empty
exact:  Optional[{TWENTY=3}]
*/`
        },
        { t: 'callout', kind: 'note', title: 'Why a failed select leaves everything intact', text: "`completePurchase` mutates nothing until change is proven possible: it computes change on a copy of bank plus inserted coins, so a failure (even an exception inside the change maker) has nothing to undo. The state object is only changed after success, in `HasMoneyState.select`. A thrown exception therefore means 'nothing happened', which is the contract a customer expects." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Successful purchase with change.',
          actors: [
            { id: 'c', label: 'Customer' },
            { id: 'vm', label: 'VendingMachine' },
            { id: 'st', label: 'Current state' },
            { id: 'cm', label: 'ChangeMaker' }
          ],
          steps: [
            { from: 'c', to: 'vm', text: 'insertCoin(FIFTY)' },
            { from: 'vm', to: 'st', text: 'IdleState.insertCoin', note: 'addInserted; state -> HasMoney' },
            { from: 'c', to: 'vm', text: 'select("A1")' },
            { from: 'vm', to: 'st', text: 'HasMoneyState.select' },
            { from: 'st', to: 'vm', text: 'completePurchase: stock and funds ok' },
            { from: 'vm', to: 'cm', text: 'makeChange(15, bank + inserted)' },
            { from: 'cm', to: 'vm', text: '{TEN:1, FIVE:1}', dashed: true },
            { from: 'vm', to: 'c', text: 'Purchase(Cola, change)', note: 'stock -1, bank updated, -> Idle', dashed: true }
          ] },
        { t: 'sequence', caption: 'Cancel with refund, and the exact-change failure path.',
          actors: [
            { id: 'c', label: 'Customer' },
            { id: 'vm', label: 'VendingMachine' },
            { id: 'cm', label: 'ChangeMaker' }
          ],
          steps: [
            { from: 'c', to: 'vm', text: 'select("B1") with 100 inserted' },
            { from: 'vm', to: 'cm', text: 'makeChange(80, bank + inserted)' },
            { from: 'cm', to: 'vm', text: 'empty: not enough small coins', dashed: true },
            { from: 'vm', to: 'vm', text: 'discard the scratch copy' },
            { from: 'vm', to: 'c', text: 'IllegalStateException: Exact change only', dashed: true },
            { from: 'c', to: 'vm', text: 'cancel()' },
            { from: 'vm', to: 'c', text: '{HUNDRED:1} refunded, state -> Idle', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['New state (maintenance, dispensing animation, card-processing)', "New class implementing `VendingState`; add transitions from the states that should reach it (`setState(new X())`).", 'Other states, inventory, change makers'],
          ['Card or mobile payment', "Introduce `PaymentMethod` (cash, card) with `authorize/refund`. A `CardPaymentState` handles `select`, and the change maker is not involved. Authorising is slow network I/O, so move to a pending state, call the gateway outside the lock and apply the result under it.", 'Slots, `ChangeMaker`'],
          ['New coin or notes', "Add enum constants (notes have a different escrow/refund rule: introduce a `Money` interface if behaviour differs).", 'States'],
          ['Different change algorithm (minimise coins, preserve small coins)', "New `ChangeMaker` implementation.", 'Machine and states'],
          ['Promotions (buy 2 get 1, discounts)', "A `PricingStrategy` consulted in `completePurchase` for the effective price.", 'State classes'],
          ['Multiple products per transaction', "Add a `Cart` to the context and an `AddToCartState`; purchase computes the total.", 'Change making'],
          ['Remote monitoring', "Observer notified on stock-low, cash-low, out-of-service (see [[lld-notification]]).", 'Customer flow']
        ] },
        { t: 'p', text: "The Open/Closed story ([[solid]]) is strongest here: several rows are mainly 'write one new class'. The honest cost of State is that **transitions are scattered**: to see the whole machine you read every state class, which is why the diagram above should always accompany the code." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'p', text: "A physical machine serves one customer at a time, so interviewers sometimes dismiss concurrency. Do not. There are still multiple actors: **the customer thread, the operator (admin) thread, and a remote-monitoring thread** reading status or setting out-of-service. A networked or simulated machine can also receive overlapping requests." },
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Last item sold twice', "Two `select` calls both see `quantity == 1`, both dispense, quantity goes to -1.", "All customer operations are `synchronized` on the machine, so check-then-decrement is atomic."],
          ['Refill during purchase', "Admin changes a slot while a purchase reads its price or quantity.", "Admin methods use the same lock. Purchase sees either before or after, never in between."],
          ['Cash collected while change is being computed', "`collectCash` empties the bank between `makeChange` and the bank update; change coins do not exist any more.", "Same lock around both; `collectCash` also leaves a float so that collecting does not drain the small coins."],
          ['Out-of-service during a transaction', "Remote thread flips the state while coins are inserted; customer money is lost or state is overwritten.", "`setOutOfService` refunds inserted coins inside the lock before changing state and returns them for ejection; switching service back on never resets a live purchase."],
          ['Double cancel/refund', "Two cancel clicks both refund the inserted coins.", "`refundInserted` clears `inserted` atomically under the lock; the second call returns an empty refund (idempotent)."],
          ['Torn state transition', "State pointer updated while another thread is mid-method on the old state.", "The state field is only read and written under the machine lock, and states are stateless."]
        ] },
        { t: 'compare', title: 'How coarse is the lock?', items: [
          { name: 'One lock per machine (this design)', pros: ['Obviously correct', 'Operations are microseconds, so no contention issue', 'No deadlocks possible'], cons: ['If dispensing hardware is slow and called inside the lock, other requests wait'], useWhen: 'default; call slow hardware via an asynchronous command after the state change' },
          { name: 'Separate locks (inventory, bank, balance)', pros: ['Finer parallelism'], cons: ['Purchase needs all three and an ordering rule; bugs likely and no gain for one customer'], useWhen: 'almost never' },
          { name: 'Single-threaded actor (event queue)', pros: ['No locks, serial by design, easy to log and replay'], cons: ['Async API; callers get futures'], useWhen: 'networked fleet agents' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Hardware I/O inside the lock?', text: "Dispensing is a physical, slow action. Update logical state first (inventory, bank, balance) under the lock, then enqueue a hardware command to a dispenser worker. If the motor fails, a compensating step refunds the price and a `FaultState` takes the machine or slot out of use. Never hold the machine lock while waiting on a motor." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. Is greedy change-making always correct?' },
        { t: 'p', text: "Greedy gives the fewest coins for canonical coin systems (like 5, 10, 20, 50, 100) when stock is unlimited. With **limited** coin counts it can fail while a solution exists: to return 60 with one 50 and three 20s, greedy takes the 50 and is stuck with 10 remaining, while 20+20+20 works. The exact search tries fewer large coins and backs off. For arbitrary denominations (like 1, 3, 4) even unlimited greedy is not optimal (6 as 4+1+1 instead of 3+3), and the right tool is dynamic programming over amounts (coin change DP, O(amount x denominations)). Our denominations are small, so bounded DFS is fine; for large amounts use bounded DP." },
        { t: 'h', text: '2. Why not just use an enum State and a switch?' },
        { t: 'p', text: "It is a legitimate answer for two or three states, and simpler to read. But with the switch repeated in `insertCoin`, `select`, `cancel` and every new action, adding a state means editing every method. State classes invert that: adding a state touches one new class plus the incoming transitions. I choose State once there are three or more states or more states are likely." },
        { t: 'h', text: '3. How do you handle the machine running out of change in general?' },
        { t: 'p', text: "Display 'exact change only' when the bank's small coins fall below a threshold (an Observer on the bank), refuse purchases that would require unavailable change (as in the code) and notify the operator to restock. A smarter change maker preserves scarce small coins: among the valid combinations, pick the one that uses the fewest coins of the denominations running low." },
        { t: 'h', text: '4. Make it a fleet of 100,000 networked machines.' },
        { t: 'p', text: "Each machine stays authoritative for its own inventory and cash (it must work offline). It publishes events (sale, low stock, low change, fault) to a message queue ([[message-queues]]) and a central service builds dashboards, routes restocking trips and pushes price updates as versioned config the machine pulls. Sales are deduplicated by (machineId, sequence number), because machines retry after connectivity loss; this is the idempotent consumer idea from [[idempotency-exactly-once]]." },
        { t: 'h', text: '5. How do you test this?' },
        { t: 'p', text: "Unit test each state by constructing a machine and asserting the transition: idle plus select throws, has-money plus cancel refunds exactly the inserted coins. Table-test change makers with scarce-coin scenarios and compare greedy to exact. A property test: after any sequence of random actions, per denomination, coins loaded plus coins inserted equals `bank + inserted` plus everything refunded, given as change or collected. So no coin is created or lost." },
        { t: 'h', text: '6. What if the user presses select twice quickly?' },
        { t: 'p', text: "The first call completes under the lock and moves to Idle with balance zero. The second now runs `IdleState.select`, which throws 'Insert coins first'. Correctness comes from the state machine plus the lock, not from special double-click handling." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['State handling', 'Booleans or one big switch.', 'State pattern with stateless states, a drawn state diagram and a defensible reason versus an enum.'],
          ['Money', 'Balance as double; change by subtracting.', 'Integer minor units, inserted coins tracked separately for exact refunds, actual coin stock considered.'],
          ['Change-making', 'Greedy with no caveat.', 'Greedy plus the failing example; exact search or DP; rollback when impossible.'],
          ['Failure atomicity', 'Partial updates when something fails.', 'No mutation until success is proven; exceptions mean nothing happened.'],
          ['Admin flows', 'Ignored.', 'Refill, collect cash with a float, out-of-service with refund.'],
          ['Concurrency', "Says it is single user.", 'Names admin, customer and monitoring threads; machine-level lock; keeps slow hardware outside the lock.'],
          ['Extensibility', 'Rewrites to add card payment.', 'Adds a payment state or method and shows what stays untouched.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'The machine is a context holding inventory, the coin bank and the inserted coins; its behaviour per customer action is delegated to a stateless State object (idle, has money, out of service). Change comes from a ChangeMaker strategy that respects actual coin stock, and a purchase is atomic: it changes nothing until change is proven possible. All operations share one machine lock; slow hardware runs after the logical commit.'" }
      ]
    }
  ],
  takeaways: [
    "Draw the state machine first; implement each state as a class so actions behave differently without if-chains.",
    "Keep states stateless and put all data (balance, inventory, bank, inserted coins) in the context so transitions never lose information.",
    "Track inserted coins separately from the bank so cancel refunds the exact coins.",
    "Change-making is a strategy: greedy is fast but can fail with limited coin stock; exact search or DP always finds change if it exists.",
    "Make purchases atomic: mutate nothing until change is proven possible, then commit inventory, bank and balance together.",
    "Use one machine-level lock; keep slow hardware calls outside it.",
    "Refunding on out-of-service and idempotent cancel avoid losing customer money."
  ],
  interviewQuestions: [
    { q: 'Design a vending machine. Why would you use the State pattern?', level: 'SDE-2', hint: 'Behaviour of each action depends on the current state.',
      answer: ['Insert, select and cancel behave differently in idle, has-money and out-of-service.', 'Each state is a class implementing the same interface; the machine delegates and transitions by replacing its state.', 'Avoids flag combinations and lets new states be added without editing others.', 'Keep states stateless; data lives in the context.'] },
    { q: 'How do you return change when the machine has limited coins?', level: 'SDE-2', hint: 'Greedy can fail; exact search or DP.',
      answer: ['Strategy interface ChangeMaker over the actual coin counts.', 'Greedy (largest first) is simple but can fail: 60 from one 50 and three 20s.', 'Bounded DFS or DP finds a solution if one exists.', 'If impossible, refuse the purchase with nothing committed; the customer cancels for a refund.'] },
    { q: 'What happens if a customer cancels, or the machine goes out of service, mid-transaction?', level: 'SDE-2', hint: 'Refund exactly the inserted coins.',
      answer: ['Inserted coins are tracked separately from the bank; cancel returns them exactly.', 'setOutOfService refunds first, then switches state.', 'Cancel is idempotent: the second call refunds nothing.', 'Everything occurs under the machine lock.'] },
    { q: 'What concurrency issues exist in a vending machine?', level: 'SDE-2', hint: 'Admin, customer and monitor threads.',
      answer: ['Last-item double sale and negative inventory, from unsynchronised check-then-act.', 'Refill and collect cash overlapping with a purchase and change computation.', 'State changes during a transaction losing customer money.', 'Fix: one machine lock, atomic purchase, hardware I/O outside the lock.'] }
  ],
  quiz: [
    { q: 'Which design best fits "insert, select and cancel behave differently depending on whether the machine has money"?',
      options: ['A boolean hasMoney checked in each method', 'Inheritance: VendingMachineWithMoney extends VendingMachine', 'State pattern: one class per state implementing a common interface', 'A single method with a switch on the button pressed'], answer: 2,
      explain: 'The behaviour of every action varies by state, which is exactly what State encapsulates. A boolean works for two states but multiplies as flags are added. Subclassing the machine cannot change class at runtime, and switching on the button ignores the state dimension.' },
    { q: 'The machine holds one 50 coin and three 20 coins and must return 60. Greedy largest-first fails. Why?',
      options: ['Greedy takes the 50, leaving 10 which cannot be paid, though 20+20+20 works', 'Greedy tries the smallest coins first', 'The machine has too few coins in total', 'Greedy requires sorted input'], answer: 0,
      explain: 'Greedy commits to the largest coin and never backs off. With bounded stock and no 10 coin, 50 leaves an unpayable remainder, while three 20s make 60. A search that reduces the number of large coins finds it.' },
    { q: 'A customer inserted 100 for a 35 item and the machine cannot make 65 in change. What must happen to the state?',
      options: ['Keep the 100 as a donation', 'Dispense the product anyway and owe change later', 'Move to out-of-service', 'Throw an error, leave coins, balance and inventory unchanged, allow cancel for a refund'], answer: 3,
      explain: 'A failed purchase must be atomic: no inventory taken, no coins moved. Change is tried on a copy, so the real maps are untouched and the customer can cancel to get the exact coin back. Dispensing without change or keeping money is wrong.' },
    { q: 'Why are inserted coins tracked in a separate map from the bank?',
      options: ['So cancel returns exactly the coins the customer inserted and the bank is not touched until a purchase succeeds', 'To make the machine run faster', 'Because Java maps cannot hold two kinds of coin', 'To allow negative balances'], answer: 0,
      explain: 'If inserted coins went straight into the bank, a refund would hand back whatever the change maker chooses, not the customer\'s coins, and a failed purchase would be hard to undo. A separate map gives exact refund and simple rollback.' },
    { q: 'Where should the slow motor-dispense call happen relative to the machine lock?',
      options: ['Inside the lock so nothing else can interfere', 'After the logical commit, outside the lock, via a command to a dispenser worker', 'Before the payment check', 'It does not matter in single-user machines'], answer: 1,
      explain: 'Holding a lock across slow I/O blocks admin and monitoring calls and risks deadlock if the hardware calls back. Commit logical state under the lock, then dispatch the hardware command; a fault state can compensate with a refund.' }
  ],
  flashcards: [
    { front: 'Why State pattern for a vending machine?', back: 'Each action (insert, select, cancel) behaves differently in idle, has-money and out-of-service. State classes replace flag combinations and are added without editing others.' },
    { front: 'Why should states be stateless?', back: 'All data lives in the machine (context), so swapping a state loses nothing and states can be shared or created freely.' },
    { front: 'When does greedy change-making fail?', back: 'With bounded coin stock or non-canonical denominations; e.g. 60 from one 50 plus three 20s. Use bounded DFS or DP.' },
    { front: 'How do you make purchase atomic?', back: 'Mutate nothing until change is proven possible: compute change on a copy of bank plus inserted coins, throw if impossible, otherwise commit inventory and bank under the same lock.' },
    { front: 'Why separate inserted coins from the bank?', back: 'Exact refunds on cancel and trivial rollback when a purchase fails.' },
    { front: 'What goes inside the machine lock?', back: 'Inventory, bank, inserted coins, balance and state transitions. Slow hardware I/O stays outside.' },
    { front: 'What does setOutOfService do with inserted money?', back: 'Refunds it first, then switches to OutOfServiceState so no customer money is lost.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'JLS 17, section 8.4.3.6: synchronized methods', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-8.html#jls-8.4.3.6', supports: 'A synchronized instance method holds the monitor of this object while it runs, so the machine methods exclude each other.' },
    { title: 'EnumMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/EnumMap.html', supports: 'EnumMap iterates in enum declaration order, which fixes the printed coin order.' }
  ],
  resources: [
    { title: 'State pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring Guru', why: 'The canonical explanation of the pattern, including how it differs from Strategy.', free: true },
    { title: 'Change-making problem (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Change-making_problem', type: 'article', author: 'Wikipedia', why: 'Why greedy works only for canonical coin systems and how dynamic programming solves the general case.', free: true },
    { title: 'Strategy pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring Guru', why: 'The pattern behind the interchangeable change makers; compare it with State.', free: true }
  ],
  viz: []
});
