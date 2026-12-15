SDH.addTopic({
  id: 'lld-splitwise',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Splitwise (Expense Sharing)',
  subtitle: 'Split strategies, an exact-to-the-paisa ledger, and the debt-simplification algorithm interviewers love.',
  level: 2,
  minutes: 50,
  importance: 3,
  tags: ['lld', 'splitwise', 'strategy-pattern', 'money', 'graph', 'greedy', 'java'],
  prereqs: ['oop-principles', 'patterns-behavioral', 'lld-interview-framework'],
  related: ['lld-library-management', 'lld-food-ordering', 'solid', 'concurrency-basics', 'cs-payment-system'],
  summary: 'Design an expense-sharing app: users add expenses to groups, split them equally, by exact amounts or by percentage, and see who owes whom. The problem rewards three things: a Strategy per split type, money handled in integer minor units with a deterministic rounding rule, and a debt-simplification pass that turns many pairwise debts into the fewest transfers.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Friends on a trip pay for different things: one books the hotel, another pays for dinner, a third pays for the cab. Everyone should end up paying their fair share, but nobody wants to make fifteen small transfers. Design a system where **users in a group record expenses, specify how each expense is split, see balances, settle up and ask for a simplified list of who should pay whom**." },
        { t: 'p', text: "Three skills are checked. **Polymorphism through Strategy**: equal, exact and percentage splits behave differently but plug into the same flow. **Numerical correctness**: 100.00 split three ways cannot be 33.33 times three; someone absorbs a paisa and the books must still balance to zero. **Algorithmic thinking**: reducing a web of debts to few transfers is a small graph problem with a clean greedy solution, and explaining its limits shows depth." },
        { t: 'callout', kind: 'interview', title: 'Why it is a favourite', text: "It has no pattern boilerplate to hide behind. The interviewer can see in ten minutes whether you handle rounding, whether your balance sheet can drift, and whether you can explain the simplification algorithm with a worked example." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Are expenses always in a group, or can two users share outside a group? (Model a group; a two-person group covers the 1:1 case.)",
          "Split types: equal, exact amounts, percentages? Shares (ratios) too? (Equal, exact, percentage; shares as an extension.)",
          "Single currency? (Yes; mention currency conversion as out of scope.)",
          "Can several people pay for one expense? (Single payer; multi-payer under extensibility.)",
          "How should rounding work when an amount does not divide evenly? (Deterministic: distribute leftover minor units; totals must always add up exactly.)",
          "What does 'simplify debts' mean? (Minimise the number of transfers needed to clear all balances in a group.)",
          "Persistence, notifications, receipts, recurring expenses? (Out of scope.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Create users and groups; add users to a group.",
          "Add an expense to a group: payer, total, participants, split type and its parameters.",
          "Validate the split: exact amounts must sum to the total, percentages to 100.",
          "Show, per group, who owes whom (pairwise) and each user's net balance.",
          "Record a settlement payment between two users.",
          "Return a simplified plan: the minimal list of transfers that clears the group."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Exactness:** the sum of all net balances is always exactly zero; no floating-point error.",
          "**Atomicity:** an expense updates all balances at once or not at all; readers never see half an expense.",
          "**Extensible:** a new split type is a new class.",
          "**Testable:** pure functions for splitting and simplification."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Authentication, multi-currency, receipts and images, activity feeds, reminders, and payment integration. We keep state in memory and note what a database would change." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['User', '`record User`', 'Identity and a display name.'],
          ['Group', '`class Group`', 'A set of members that owns one `Ledger`. The group is the boundary of balances and of locking.'],
          ['Expense', '`record Expense`', 'Immutable fact: who paid, the total in minor units and the resulting share per participant.'],
          ['Split equally / exactly / by percent', '`interface SplitStrategy` + 3 classes', 'Same input and output (total, participants to shares) with different arithmetic and validation.'],
          ['Balance sheet', '`class Ledger`', 'Mutable aggregate: net per user and pairwise debts. Applies an expense atomically.'],
          ['Settle up', '`Ledger.settle`', 'A payment that reduces a pairwise debt; not an expense.'],
          ['Simplify', '`Ledger.simplify()` returning `List<Transfer>`', 'A pure computation on net balances. `record Transfer(from, to, amount)`.'],
          ['Money', '`long` in minor units (paise/cents)', 'Exact integers, no drift. Format only at the boundary.'],
          ['Add an expense', '`ExpenseService`', 'Validates membership, runs the strategy, checks the sum, records into the ledger.']
        ], caption: 'Keep the expense (what happened) separate from the ledger (what is owed now).' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`Group` **has many** member ids and **has one** `Ledger`.",
          "`Ledger` **records** `Expense`s and **derives** net balances and pairwise debts.",
          "`ExpenseService` **uses** a `SplitStrategy` per call; strategies are stateless or hold only their parameters."
        ] },
        { t: 'callout', kind: 'tip', title: 'Two views of the same truth', text: "The ledger keeps **net balance per user** (positive: the group owes you, negative: you owe the group) and **pairwise debts** (Bob owes Alice 120). Net balances are what simplification needs; pairwise debts are what users read ('who do I pay?'). Both are updated in the same atomic step so they cannot disagree." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Core model: groups own a ledger which records expenses.',
          nodes: [
            { id: 'svc', label: 'ExpenseService', kind: 'service', sub: 'addExpense, settleUp' },
            { id: 'grp', label: 'Group', kind: 'service', sub: 'members' },
            { id: 'led', label: 'Ledger', kind: 'service', sub: 'net, pairwise, simplify' },
            { id: 'exp', label: 'Expense', kind: 'db', sub: 'payer, total, shares' },
            { id: 'usr', label: 'User', kind: 'db' },
            { id: 'tr', label: 'Transfer', kind: 'db', sub: 'from, to, amount' }
          ],
          edges: [
            { from: 'svc', to: 'grp', label: 'has-many' },
            { from: 'grp', to: 'usr', label: 'has-many' },
            { from: 'grp', to: 'led', label: 'has-one' },
            { from: 'led', to: 'exp', label: 'records' },
            { from: 'led', to: 'tr', label: 'produces' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Strategy: every split type turns (total, participants) into shares.',
          nodes: [
            { id: 'svc', label: 'ExpenseService', kind: 'service' },
            { id: 'ss', label: 'SplitStrategy', kind: 'external', sub: 'interface' },
            { id: 'eq', label: 'EqualSplit', kind: 'service' },
            { id: 'ex', label: 'ExactSplit', kind: 'service' },
            { id: 'pc', label: 'PercentSplit', kind: 'service' }
          ],
          edges: [
            { from: 'svc', to: 'ss', label: 'uses' },
            { from: 'eq', to: 'ss', label: 'implements', dashed: true },
            { from: 'ex', to: 'ss', label: 'implements', dashed: true },
            { from: 'pc', to: 'ss', label: 'implements', dashed: true }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern / decision', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Strategy: `SplitStrategy`', "Three (soon five) ways to turn a total into shares, each with its own validation. The expense flow is identical for all of them.", "A `switch (splitType)` in `addExpense`: every new type edits the core method; the validation for each type pollutes it. A class hierarchy `EqualExpense extends Expense`: mixes what happened with how it was computed and cannot be swapped."],
          ['Strategy objects carry their own parameters', "`ExactSplit` holds the amounts, `PercentSplit` the percentages. The interface stays `split(total, participants)`.", "A fat method signature `split(total, participants, amounts, percents)` where most arguments are null for most strategies."],
          ['Minor-unit `long` money', "Exactness and speed. Addition and comparison are trivially safe.", "`double`: 0.1 + 0.2 != 0.3. `BigDecimal` also works and is acceptable (use `setScale(2, RoundingMode...)` consistently), but every operation allocates and scale mistakes are easy; integers make the rounding rule explicit."],
          ['Deterministic remainder distribution', "100.00 / 3 = 33.33...; leftover minor units are given out by a fixed rule (first participants in input order for equal, largest fractional remainder for percent).", "Rounding each share independently: the sum drifts from the total by up to n minor units and the ledger no longer balances."],
          ['Greedy debt simplification on net balances', "Fewest transfers: match the biggest debtor with the biggest creditor repeatedly.", "Settling pairwise debts as they are: up to O(n^2) transfers. Exact minimum is NP-hard (it contains subset-sum), so we use the greedy bound of at most n-1 transfers."],
          ['Immutable `Expense`', "An audit trail that never changes. Corrections are new expenses or deletions that reverse the effect.", "Editing expenses in place: you must recompute balances and cannot explain history."]
        ] },
        { t: 'p', text: "For more on Strategy see [[patterns-behavioral]]. For why we avoid binary floating point for money, see the library problem [[lld-library-management]] and the payments design in [[cs-payment-system]]." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "All amounts are `long` minor units. The `Ledger` is synchronized as a whole: one lock per group means an expense updates net balances and pairwise debts together, and group-to-group work never contends. Strategies and `simplify` are pure computations over plain data, so they are trivially testable." },
        { t: 'code', lang: 'java', caption: '1. Model and split strategies',
          code: `import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

record User(String id, String name) {}

record Transfer(String from, String to, long amount) {
    @Override
    public String toString() { return from + " pays " + to + " " + Money.format(amount); }
}

record Expense(String id, String groupId, String paidBy, long total,
               Map<String, Long> shares, String description) {
    Expense {   // copy, so no caller can edit history through the map they hold
        shares = Collections.unmodifiableMap(new LinkedHashMap<>(shares));
    }
}

final class Money {
    private Money() {}

    static String format(long minor) {
        String sign = minor < 0 ? "-" : "";
        long abs = Math.abs(minor);
        return sign + (abs / 100) + "." + String.format("%02d", abs % 100);
    }
}

interface SplitStrategy {
    /** Returns each participant's share in minor units. Shares must sum exactly to total. */
    Map<String, Long> split(long total, List<String> participants);
}

class EqualSplit implements SplitStrategy {
    @Override
    public Map<String, Long> split(long total, List<String> participants) {
        int n = participants.size();
        long base = total / n;
        long extra = total % n; // the first 'extra' participants each absorb one minor unit
        Map<String, Long> shares = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) {
            shares.put(participants.get(i), base + (i < extra ? 1 : 0));
        }
        return shares;
    }
}

class ExactSplit implements SplitStrategy {
    private final Map<String, Long> amounts;

    ExactSplit(Map<String, Long> amounts) { this.amounts = new LinkedHashMap<>(amounts); }

    @Override
    public Map<String, Long> split(long total, List<String> participants) {
        if (!amounts.keySet().equals(new LinkedHashSet<>(participants))) {
            throw new IllegalArgumentException("Exact amounts must cover exactly the participants");
        }
        if (amounts.values().stream().anyMatch(a -> a < 0)) {
            throw new IllegalArgumentException("Exact amounts cannot be negative");
        }
        long sum = amounts.values().stream().mapToLong(Long::longValue).sum();
        if (sum != total) {
            throw new IllegalArgumentException("Exact amounts sum to " + sum + " but total is " + total);
        }
        return new LinkedHashMap<>(amounts);
    }
}

class PercentSplit implements SplitStrategy {
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private final Map<String, BigDecimal> percents;

    PercentSplit(Map<String, BigDecimal> percents) { this.percents = new LinkedHashMap<>(percents); }

    @Override
    public Map<String, Long> split(long total, List<String> participants) {
        if (!percents.keySet().equals(new LinkedHashSet<>(participants))) {
            throw new IllegalArgumentException("Percentages must cover exactly the participants");
        }
        if (percents.values().stream().anyMatch(p -> p.signum() < 0)) {
            throw new IllegalArgumentException("Percentages cannot be negative");
        }
        BigDecimal sum = percents.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        if (sum.compareTo(HUNDRED) != 0) throw new IllegalArgumentException("Percentages sum to " + sum);

        int n = participants.size();
        long[] floor = new long[n];
        BigDecimal[] frac = new BigDecimal[n];
        long assigned = 0;
        for (int i = 0; i < n; i++) {
            BigDecimal exact = BigDecimal.valueOf(total).multiply(percents.get(participants.get(i))).divide(HUNDRED);
            floor[i] = exact.setScale(0, RoundingMode.DOWN).longValueExact();
            frac[i] = exact.subtract(BigDecimal.valueOf(floor[i]));
            assigned += floor[i];
        }
        // Largest-remainder method: hand the leftover minor units to the biggest fractional parts.
        Integer[] order = new Integer[n];
        for (int i = 0; i < n; i++) order[i] = i;
        Arrays.sort(order, (a, b) -> frac[b].compareTo(frac[a])); // stable sort keeps input order on ties
        for (int k = 0; k < total - assigned; k++) floor[order[k]]++;

        Map<String, Long> shares = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) shares.put(participants.get(i), floor[i]);
        return shares;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. Ledger: atomic recording, settlement and debt simplification',
          code: `class Ledger {
    private record Pair(String debtor, String creditor) {}

    private final Map<String, Long> net = new HashMap<>();   // + : is owed, - : owes
    private final Map<Pair, Long> owes = new HashMap<>();    // only one direction per pair is non-zero
    private final List<Expense> history = new ArrayList<>();
    private final List<Transfer> payments = new ArrayList<>();

    synchronized void record(Expense e) {
        history.add(e);
        for (Map.Entry<String, Long> share : e.shares().entrySet()) {
            String participant = share.getKey();
            long amount = share.getValue();
            if (participant.equals(e.paidBy()) || amount == 0) continue;
            net.merge(participant, -amount, Long::sum);
            net.merge(e.paidBy(), amount, Long::sum);
            addDebt(participant, e.paidBy(), amount);
        }
    }

    synchronized void settle(String from, String to, long amount) {
        if (amount <= 0) throw new IllegalArgumentException("Amount must be positive");
        if (from.equals(to)) throw new IllegalArgumentException("Cannot pay yourself");
        payments.add(new Transfer(from, to, amount));
        net.merge(from, amount, Long::sum);
        net.merge(to, -amount, Long::sum);
        if (owes.getOrDefault(new Pair(from, to), 0L) >= amount) {
            addDebt(to, from, amount);          // cancels part of an existing debt
        } else {
            // Paid along the simplified plan (or overpaid). Keeping the old pairs would show people
            // who are square as still owing each other, so re-derive the pairs from the nets.
            owes.clear();
            for (Transfer t : simplify()) owes.put(new Pair(t.from(), t.to()), t.amount());
        }
    }

    private void addDebt(String debtor, String creditor, long amount) {
        if (amount < 0) {                       // a reversing expense flips the direction
            addDebt(creditor, debtor, -amount);
            return;
        }
        Long reverse = owes.get(new Pair(creditor, debtor));
        if (reverse != null) {
            if (reverse > amount) { owes.put(new Pair(creditor, debtor), reverse - amount); return; }
            owes.remove(new Pair(creditor, debtor));
            amount -= reverse;
            if (amount == 0) return;
        }
        owes.merge(new Pair(debtor, creditor), amount, Long::sum);
    }

    synchronized Map<String, Long> netBalances() { return new HashMap<>(net); }

    synchronized List<Transfer> pairwiseDebts() {
        List<Transfer> out = new ArrayList<>();
        for (Map.Entry<Pair, Long> e : owes.entrySet()) {
            out.add(new Transfer(e.getKey().debtor(), e.getKey().creditor(), e.getValue()));
        }
        out.sort(Comparator.comparing(Transfer::from).thenComparing(Transfer::to));
        return out;
    }

    /** Greedy: repeatedly let the largest debtor pay the largest creditor. At most n-1 transfers. */
    synchronized List<Transfer> simplify() {
        record Bal(String id, long amount) {}
        Comparator<Bal> largestFirst = Comparator.comparingLong(Bal::amount).reversed().thenComparing(Bal::id);
        PriorityQueue<Bal> creditors = new PriorityQueue<>(largestFirst);
        PriorityQueue<Bal> debtors = new PriorityQueue<>(largestFirst);
        for (Map.Entry<String, Long> e : net.entrySet()) {
            if (e.getValue() > 0) creditors.add(new Bal(e.getKey(), e.getValue()));
            else if (e.getValue() < 0) debtors.add(new Bal(e.getKey(), -e.getValue()));
        }
        List<Transfer> plan = new ArrayList<>();
        while (!creditors.isEmpty() && !debtors.isEmpty()) {
            Bal c = creditors.poll();
            Bal d = debtors.poll();
            long pay = Math.min(c.amount(), d.amount());
            plan.add(new Transfer(d.id(), c.id(), pay));
            if (c.amount() > pay) creditors.add(new Bal(c.id(), c.amount() - pay));
            if (d.amount() > pay) debtors.add(new Bal(d.id(), d.amount() - pay));
        }
        return plan;
    }
}

class Group {
    private final String id;
    private final String name;
    private final Set<String> members;
    private final Ledger ledger = new Ledger();

    Group(String id, String name, Set<String> members) {
        this.id = id;
        this.name = name;
        this.members = ConcurrentHashMap.newKeySet();   // members can join while expenses are added
        this.members.addAll(members);
    }

    void add(String userId) { members.add(userId); }

    boolean has(String userId) { return members.contains(userId); }
    String id() { return id; }
    String name() { return name; }
    Ledger ledger() { return ledger; }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Service and driver (expected output in the comment)',
          code: `class ExpenseService {
    private final Map<String, Group> groups = new ConcurrentHashMap<>();
    private final AtomicLong seq = new AtomicLong();

    void addGroup(Group g) { groups.put(g.id(), g); }

    Expense addExpense(String groupId, String paidBy, long total, List<String> participants,
                       SplitStrategy strategy, String description) {
        Group g = groups.get(groupId);
        if (g == null) throw new IllegalArgumentException("Unknown group " + groupId);
        if (total <= 0) throw new IllegalArgumentException("Total must be positive");
        if (participants.isEmpty() || new LinkedHashSet<>(participants).size() != participants.size()) {
            throw new IllegalArgumentException("Participants must be non-empty and distinct");
        }
        if (!g.has(paidBy) || !participants.stream().allMatch(g::has)) {
            throw new IllegalArgumentException("Everyone must be a member of the group");
        }
        Map<String, Long> shares = strategy.split(total, participants);
        long sum = shares.values().stream().mapToLong(Long::longValue).sum();
        if (sum != total) throw new IllegalStateException("Strategy broke the invariant: " + sum + " != " + total);

        Expense e = new Expense("E" + seq.incrementAndGet(), groupId, paidBy, total, shares, description);
        g.ledger().record(e); // atomic w.r.t. every reader of this group's balances
        return e;
    }

    void settleUp(String groupId, String from, String to, long amount) {
        Group g = groups.get(groupId);
        if (g == null || !g.has(from) || !g.has(to)) {
            throw new IllegalArgumentException("Unknown group or member");
        }
        g.ledger().settle(from, to, amount);
    }

    Group group(String id) { return groups.get(id); }
}

public class Main {
    public static void main(String[] args) {
        ExpenseService svc = new ExpenseService();
        svc.addGroup(new Group("trip", "Goa trip", new LinkedHashSet<>(List.of("alice", "bob", "carol", "dave"))));

        svc.addExpense("trip", "alice", 10000, List.of("alice", "bob", "carol"), new EqualSplit(), "dinner");
        svc.addExpense("trip", "bob", 6000, List.of("bob", "carol", "dave"),
                new ExactSplit(Map.of("bob", 1000L, "carol", 2000L, "dave", 3000L)), "cab");
        svc.addExpense("trip", "carol", 9000, List.of("alice", "bob", "carol"),
                new PercentSplit(new LinkedHashMap<>(Map.of(
                        "alice", new BigDecimal("50"), "bob", new BigDecimal("30"), "carol", new BigDecimal("20")))),
                "movie");

        Ledger ledger = svc.group("trip").ledger();
        System.out.println("pairwise: " + ledger.pairwiseDebts());
        Map<String, Long> net = new TreeMap<>(ledger.netBalances()); // sorted for stable output
        net.forEach((k, v) -> System.out.println("net " + k + " " + Money.format(v)));
        System.out.println("sum of nets: " + net.values().stream().mapToLong(Long::longValue).sum());
        System.out.println("simplified: " + ledger.simplify());

        // Chain: A owes B 40, B owes C 40, C owes D 40  =>  one transfer clears everything.
        svc.addGroup(new Group("chain", "Chain", new LinkedHashSet<>(List.of("A", "B", "C", "D"))));
        svc.addExpense("chain", "B", 4000, List.of("A"), new ExactSplit(Map.of("A", 4000L)), "x");
        svc.addExpense("chain", "C", 4000, List.of("B"), new ExactSplit(Map.of("B", 4000L)), "y");
        svc.addExpense("chain", "D", 4000, List.of("C"), new ExactSplit(Map.of("C", 4000L)), "z");
        System.out.println("chain pairwise: " + svc.group("chain").ledger().pairwiseDebts());
        System.out.println("chain simplified: " + svc.group("chain").ledger().simplify());
    }
}

/* Expected output:
pairwise: [alice pays carol 11.67, bob pays alice 33.33, bob pays carol 7.00, dave pays bob 30.00]
net alice 21.66
net bob -10.33
net carol 18.67
net dave -30.00
sum of nets: 0
simplified: [dave pays alice 21.66, bob pays carol 10.33, dave pays carol 8.34]
chain pairwise: [A pays B 40.00, B pays C 40.00, C pays D 40.00]
chain simplified: [A pays D 40.00]
*/`
        }
      ]
    },
    {
      id: 'simplify-example',
      title: 'Worked example: simplifying debts',
      blocks: [
        { t: 'p', text: "Debts form a directed graph where an edge A to B with weight w means 'A owes B w'. Paying every edge as-is is correct but wasteful. The key observation: **only each person's net position matters**. If Alice is owed 40 in total and owes 15, the world does not care which specific people pay her, only that she receives net 25." },
        { t: 'h', text: 'Example 1: a chain collapses to one payment' },
        { t: 'p', text: "A owes B 40, B owes C 40, C owes D 40. That is three transfers. Net positions: A = -40, B = 0 (receives 40, pays 40), C = 0, D = +40. One debtor (A) and one creditor (D): **A pays D 40**. One transfer instead of three." },
        { t: 'h', text: 'Example 2: the algorithm step by step' },
        { t: 'table', head: ['Step', 'Debtors (owe)', 'Creditors (owed)', 'Action'], rows: [
          ['start', 'Dan 30, Cat 20', 'Ann 40, Bo 10', 'Net balances computed from all expenses: sum of positives equals sum of negatives (50 = 50).'],
          ['1', 'Cat 20', 'Ann 10, Bo 10', 'Largest debtor Dan (30) pays largest creditor Ann (40) amount min(30,40) = 30. Ann has 10 left.'],
          ['2', 'Cat 10', 'Bo 10', 'Cat (20) pays the larger of Ann 10 / Bo 10 (tie broken by id: Ann) 10. Cat has 10 left.'],
          ['3', 'none', 'none', 'Cat (10) pays Bo 10. Done.']
        ], caption: 'Three transfers for four people: always at most n-1, because each transfer fully settles at least one person.' },
        { t: 'callout', kind: 'warn', title: 'Greedy is not always minimal', text: "The truly minimum number of transfers needs to partition people into the largest number of subsets whose net balances each sum to zero (each subset needs size-1 transfers). Finding that partition is NP-hard (it reduces from subset-sum). Greedy gives at most n-1 and is optimal when no proper subset nets to zero. Say this in the interview: it shows you know the limit. For small groups (up to about 20 people) a bitmask DP over subsets finds the optimum in O(2^n * n)." },
        { t: 'p', text: "Complexity of the greedy pass: building the heaps is O(n log n); each loop iteration removes at least one participant from a heap, so there are at most n-1 iterations, each O(log n). Total **O(n log n)**." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Add an expense with a percentage split.',
          actors: [
            { id: 'u', label: 'User' },
            { id: 'svc', label: 'ExpenseService' },
            { id: 'st', label: 'SplitStrategy' },
            { id: 'led', label: 'Ledger' }
          ],
          steps: [
            { from: 'u', to: 'svc', text: 'addExpense(group, payer, 9000, participants, PercentSplit)' },
            { from: 'svc', to: 'svc', text: 'validate group, membership, distinct participants' },
            { from: 'svc', to: 'st', text: 'split(9000, participants)' },
            { from: 'st', to: 'svc', text: 'shares {45.00, 27.00, 18.00}', dashed: true, note: 'sum == total, remainders by largest fraction' },
            { from: 'svc', to: 'led', text: 'record(expense)', note: 'synchronized: net and pairwise updated together' },
            { from: 'led', to: 'svc', text: 'ok', dashed: true },
            { from: 'svc', to: 'u', text: 'Expense', dashed: true }
          ] },
        { t: 'sequence', caption: 'Simplify and settle.',
          actors: [
            { id: 'u', label: 'User' },
            { id: 'svc', label: 'ExpenseService' },
            { id: 'led', label: 'Ledger' }
          ],
          steps: [
            { from: 'u', to: 'led', text: 'simplify()' },
            { from: 'led', to: 'led', text: 'split net into creditors and debtors, two heaps' },
            { from: 'led', to: 'u', text: 'List<Transfer> (at most n-1)', dashed: true },
            { from: 'u', to: 'svc', text: 'settleUp(group, from, to, amount)' },
            { from: 'svc', to: 'led', text: 'settle(from, to, amount)', note: 'net and pairwise adjusted atomically' },
            { from: 'led', to: 'u', text: 'balances updated', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['Split by shares (2:1:1) or by adjustment (+10 for one person)', "New `SplitStrategy` classes (`ShareSplit`, `AdjustmentSplit`). Same largest-remainder helper can be extracted into a shared utility.", '`ExpenseService`, `Ledger`'],
          ['Multiple payers for one expense', "Replace `paidBy` with `Map<String, Long> paidAmounts` in `Expense`; `Ledger.record` credits each payer by what they paid and debits each participant by their share.", 'Strategies'],
          ['Multi-currency', "Add `Currency` to `Expense`; each group has a base currency; a `ExchangeRateProvider` interface converts at record time (store the rate used).", 'Split algorithms'],
          ['Expense edit or delete', "Delete = call `Ledger.record` with a reversing expense (negated total and shares; `addDebt` flips the direction). Edit = delete + add, under one lock so no reader sees the gap. History remains auditable.", 'Ledger arithmetic'],
          ['Recurring expenses (rent)', "A scheduler that creates expenses from a template.", 'Everything else'],
          ['Notifications (you were added to an expense)', "Observer on `ExpenseService`, as in [[lld-notification]].", 'Ledger'],
          ['Alternate simplification (optimal)', "Another implementation of a `DebtSimplifier` interface (subset DP). Today `simplify` lives on the ledger; extract the interface when a second algorithm exists.", 'Net-balance computation']
        ] }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Torn expense', "Thread 1 applies shares of an expense to Bob and Carol; thread 2 reads balances in between and sees Bob charged but Carol not. The nets no longer sum to zero.", "`Ledger.record` and every reader are `synchronized` on the ledger: an expense is applied as one unit and each read is a consistent snapshot."],
          ['Lost update on a balance', "Two expenses read-modify-write the same user's balance; one write overwrites the other.", "Same lock; or atomic merges. `HashMap` is not thread-safe, so the lock is not optional."],
          ['Settle races with simplify', "A settlement lands while simplify iterates the maps: ConcurrentModificationException or an inconsistent plan.", "`simplify` copies work under the same lock. It computes from the net map while holding it; the plan is a snapshot and may be stale by the time someone pays, which is normal."],
          ['Duplicate submission', "The client retries after a timeout and the same expense is recorded twice.", "Idempotency key on the request (client-generated id) stored with the expense; a repeat returns the existing one (not in the reference code). See [[idempotency-exactly-once]]."],
          ['Cross-group deadlock', "A transfer touching two groups' ledgers locks them in opposite orders.", "There is no cross-group operation: the group is the lock boundary. If one is added, lock by group id order."]
        ] },
        { t: 'compare', title: 'Lock granularity', items: [
          { name: 'One lock per group ledger (this design)', pros: ['Groups scale independently', 'Atomic multi-user update is trivial'], cons: ['A very large group (thousands) serialises its writes'], useWhen: 'default' },
          { name: 'One global lock', pros: ['Simplest'], cons: ['All groups queue behind each other'], useWhen: 'toy projects' },
          { name: 'Per-user atomic balances (LongAdder / atomic map)', pros: ['No lock for single-balance updates'], cons: ['An expense touches many balances: atomic individually, not together, so readers can see a torn expense'], useWhen: 'only if eventual consistency of the sum is acceptable' }
        ] },
        { t: 'p', text: "In a database the same atomicity is one transaction that inserts the expense row, its share rows and updates the per-pair balance rows. Nets sum to zero by construction, because every transaction applies equal and opposite amounts; do not expect a `CHECK` constraint to enforce it, since it cannot look at other rows. Concurrent writers to one group serialise on the group row (`SELECT ... FOR UPDATE`) or use an optimistic version column ([[transactions-acid]])." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. 100.00 split among three people: who pays the extra paisa?' },
        { t: 'p', text: "Any rule is acceptable if it is deterministic, documented and keeps the sum exact. Here the first participants in input order absorb the leftover units (3334, 3333, 3333). Better fairness: rotate the extra unit across expenses or give it to the payer. Never round each share independently: the sum would be off by up to n minor units." },
        { t: 'h', text: '2. Why not just use double?' },
        { t: 'p', text: "Because binary floating point cannot represent most decimal fractions, errors accumulate and nets stop summing to zero, producing phantom balances of 0.0000001. Use integer minor units (or `BigDecimal` with a fixed scale and rounding mode). Format only for display." },
        { t: 'h', text: '3. Is the greedy simplification optimal?' },
        { t: 'p', text: "No, only bounded: at most n-1 transfers. The optimum equals n minus the maximum number of disjoint zero-sum subsets of net balances, which is NP-hard in general (subset sum). For small groups use bitmask DP over subsets. In practice products often skip optimality and prefer **stable, explainable** plans." },
        { t: 'h', text: '4. Should simplification change what users see as debts?' },
        { t: 'p', text: "Viewing the plan changes nothing: it is a suggestion. The record is the expense and payment history. But once someone actually pays along the plan, to a person they did not directly owe, the old pairwise view no longer adds up (people with zero net would still appear to owe each other), so the reference code re-derives the pairs from the nets. Changing who owes whom can surprise users ('I now owe Dave, who I never met'), so a product should make simplification an opt-in group setting and say so." },
        { t: 'h', text: '5. Now make it a distributed, multi-region product.' },
        { t: 'p', text: "Shard by group id: a group's expenses, ledger and balances live on one shard, so ledger atomicity stays a local transaction. Store expenses as an append-only log and derive balances (event sourcing, [[event-sourcing]]) so balances can be rebuilt and audited. Mobile clients work offline and sync with idempotency keys; conflicting edits to the same expense are detected with version numbers and surfaced to users (silently keeping the last write loses a money change). Notifications go through a queue." },
        { t: 'h', text: '6. How would you test the split strategies?' },
        { t: 'p', text: "Property tests: for random totals and participant counts, shares sum exactly to the total, no share is negative, equal shares differ by at most one minor unit, percent shares differ from the exact value by less than one unit. Plus examples: 1 minor unit among 3 people, 100% to one person, percentages like 33.33/33.33/33.34." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Splits', 'switch on split type or subclasses of Expense.', 'SplitStrategy with parameterised implementations, validation inside each, adding a type is one class.'],
          ['Money', 'double or ad-hoc rounding.', 'Minor-unit longs, deterministic largest-remainder rounding, invariant check that shares sum to total.'],
          ['Balances', 'Recomputed from scratch each time, or only pairwise.', 'Ledger keeping nets and pairwise together, atomically, derivable from the expense log.'],
          ['Algorithm', "'Everyone pays everyone'.", 'Net balances, two heaps, at most n-1 transfers, states greedy is not optimal and why (NP-hard), offers DP for small n.'],
          ['Concurrency', 'Ignored.', 'Group-level lock, torn-read argument, idempotency key for retries.'],
          ['Edge cases', 'Happy path.', 'Payer not a participant, zero shares, duplicate participants, settlement more than owed, percentages not summing to 100.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'Expenses are immutable facts. A SplitStrategy turns a total into exact minor-unit shares with a deterministic remainder rule. A per-group Ledger applies each expense atomically to net balances and pairwise debts. Simplification works only on net balances with two heaps, giving at most n-1 transfers; the true minimum is NP-hard so I would offer a subset DP for small groups.'" }
      ]
    }
  ],
  takeaways: [
    "Model each split type as a SplitStrategy that turns (total, participants) into exact minor-unit shares and validates its own input.",
    "Represent money as integer minor units and distribute leftovers deterministically (largest remainder); shares must sum to the total exactly.",
    "Keep immutable Expense records and derive balances; the Ledger holds net per user and pairwise debts updated in one atomic step.",
    "Simplify debts on net balances: two heaps, largest debtor pays largest creditor, at most n-1 transfers, O(n log n).",
    "Greedy simplification is not always minimal; the optimum is NP-hard (subset-sum-like), so state the limit and mention bitmask DP for small groups.",
    "A group is the unit of consistency and locking; cross-group operations do not exist.",
    "A simplified plan is a suggestion until someone pays along it; then pairwise debts must be re-derived from net balances, while expense and payment history stay untouched."
  ],
  interviewQuestions: [
    { q: 'Design Splitwise. How do you represent splits and keep the balances correct?', level: 'SDE-2', hint: 'Strategy, minor units, atomic ledger.',
      answer: ['Entities: User, Group, immutable Expense, Ledger, Transfer.', 'SplitStrategy (equal, exact, percent) validating inputs and returning exact shares.', 'Integer minor units with deterministic leftover distribution; check shares sum to total.', 'Ledger applies an expense atomically to net balances and pairwise debts.'] },
    { q: 'Explain the debt simplification algorithm and its complexity.', level: 'SDE-2', hint: 'Net balances, two heaps.',
      answer: ['Compute net balance per person; positives are creditors, negatives debtors.', 'Repeatedly match the largest debtor with the largest creditor for min(amounts), push back remainders.', 'At most n-1 transfers, O(n log n).', 'Not always minimal: optimum relates to partitioning into zero-sum subsets (NP-hard), DP over subsets for small n.'] },
    { q: 'How do you split 100.00 among three people, or 90.00 as 33.33% / 33.33% / 33.34%?', level: 'SDE-2', hint: 'Remainder distribution keeping the sum exact.',
      answer: ['Work in minor units: 10000 / 3 = 3333 remainder 1.', 'Give the leftover unit by a documented rule (first participant, or largest fractional remainder for percents).', 'Never round each share independently.', 'Assert sum(shares) == total in the service and property-test it.'] },
    { q: 'Two people add expenses to the same group at the same time. What can go wrong?', level: 'SDE-2', hint: 'Torn reads, lost updates.',
      answer: ['An expense updates several balances; interleaving can leave nets not summing to zero or lose an update.', 'Make record and reads atomic using a per-group lock (or a DB transaction with row lock or version).', 'Idempotency key for retries.', 'Group is the consistency boundary so groups do not contend.'] },
    { q: 'How would you add expenses paid by multiple people, or in different currencies?', level: 'SDE-2', hint: 'Extend Expense, not the strategies.',
      answer: ['Replace paidBy with a map of payer to amount; ledger credits each payer.', 'Add currency to Expense and an exchange-rate provider; store the rate used at record time.', 'Strategies stay unchanged.', 'Keep the ledger in a single base currency per group.'] }
  ],
  quiz: [
    { q: 'You split 100.00 equally among three people by computing total / 3 as a double and rounding each share to 2 decimals. What goes wrong?',
      options: ['Each share is 33.33 and the three shares sum to 99.99, so the books are off by a paisa', 'Nothing; rounding to two decimals is exact', 'The split is correct but slow', 'It throws an ArithmeticException'], answer: 0,
      explain: 'Rounding independently makes the shares sum to 99.99, so someone is short a paisa and the ledger no longer balances. Work in integer minor units and distribute the remainder (3334, 3333, 3333) so the sum is exactly 10000.' },
    { q: 'A owes B 40, B owes C 40, C owes D 40. What is the minimum number of transfers to settle everyone?',
      options: ['3', '2', '1', '0'], answer: 2,
      explain: 'Net positions are A -40, B 0, C 0, D +40. A single transfer of 40 from A to D clears the group. Settling pairwise needs three transfers, which is why simplification works on net balances.' },
    { q: 'Why does the simplification algorithm run on net balances rather than on the pairwise debt graph?',
      options: ['Pairwise graphs cannot be stored in memory', 'Only each person\'s net position affects who must pay overall; intermediate pairings are irrelevant', 'Net balances are always smaller numbers', 'The pairwise graph is always acyclic'], answer: 1,
      explain: 'If the group ends up with everyone receiving or paying their net amount, the world is settled, regardless of which specific pair pays. Starting from nets lets you pair people freely and cancel cycles automatically.' },
    { q: 'Which statement about greedy debt simplification is correct?',
      options: ['It always produces the global minimum number of transfers', 'It produces at most n-1 transfers but may not be minimal, because the optimum is NP-hard', 'It can produce more than n transfers', 'It requires the debt graph to be a tree'], answer: 1,
      explain: 'Each transfer fully settles at least one person, so n-1 is an upper bound. Reaching the minimum means partitioning into the maximum number of zero-sum groups, which embeds subset-sum and is NP-hard. It does not need any special graph structure.' },
    { q: 'Two threads call ledger.record for different expenses in the same group, and the ledger uses a plain HashMap without locking. What is the most serious risk?',
      options: ['Slower throughput', 'Lost updates or corrupted map state so net balances no longer sum to zero', 'A compile error', 'Expenses are applied in alphabetical order'], answer: 1,
      explain: 'HashMap is not thread-safe; concurrent read-modify-write can lose an update or corrupt internal structure. The invariant that matters, nets sum to zero, depends on applying each expense as one unit under a lock or transaction.' },
    { q: 'Why model SplitStrategy implementations with their own constructor parameters (ExactSplit holds the amounts)?',
      options: ['So the interface can stay split(total, participants) and the service stays closed to new split types', 'Because Java forbids long parameter lists', 'To make strategies singletons', 'So they can mutate the ledger directly'], answer: 0,
      explain: 'Parameters that only one strategy needs belong to that strategy. Otherwise the shared method signature fills with nullable arguments, and each new type edits the service. Strategies should be pure and never mutate the ledger.' }
  ],
  flashcards: [
    { front: 'Why store money as long minor units?', back: 'Exact arithmetic with no floating-point drift; shares can be forced to sum exactly to the total. Format to decimals only for display.' },
    { front: 'How are leftover minor units distributed in an equal split?', back: 'base = total / n; the first (total % n) participants get one extra unit. Deterministic and the sum stays exact.' },
    { front: 'What is the largest-remainder method?', back: 'Floor each exact percentage share, then give the leftover units one by one to participants with the largest fractional parts.' },
    { front: 'How does debt simplification work?', back: 'Compute net balance per person; repeatedly let the largest debtor pay the largest creditor min(amounts) using two heaps. At most n-1 transfers, O(n log n).' },
    { front: 'Is greedy simplification optimal?', back: 'No. Minimum transfers requires the maximum number of disjoint zero-sum subsets, NP-hard. Greedy gives at most n-1; bitmask DP finds optimal for small n.' },
    { front: 'Why does Ledger.record need to be atomic?', back: 'An expense touches many balances. Readers must never see half of it, and concurrent writers must not lose updates, or nets stop summing to zero.' },
    { front: 'Should simplification rewrite stored debts?', back: 'Never the history. Viewing the plan changes nothing, but a payment along it forces the derived pairwise view to be rebuilt from net balances, so offer it as an opt-in group setting.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'BigDecimal (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', supports: '0.1 cannot be represented exactly as a double or any finite binary fraction.' },
    { title: 'HashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/HashMap.html', supports: 'HashMap is not synchronized and needs external synchronization under concurrent modification.' },
    { title: 'Arrays (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/Arrays.html', supports: 'Sorting an object array is stable, so equal remainders keep input order.' },
    { title: 'PostgreSQL docs: Constraints', url: 'https://www.postgresql.org/docs/current/ddl-constraints.html', supports: 'A CHECK constraint cannot reference rows other than the one being checked.' },
  ],
  resources: [
    { title: 'Strategy pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring Guru', why: 'The pattern behind the equal, exact and percentage splits.', free: true },
    { title: 'BigDecimal (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', type: 'docs', author: 'Oracle', why: 'RoundingMode and scale semantics, for when you represent money with BigDecimal instead of minor units.', free: true },
    { title: 'Subset sum problem (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Subset_sum_problem', type: 'article', author: 'Wikipedia', why: 'The NP-hard problem behind finding the true minimum number of settlement transfers.', free: true }
  ],
  viz: []
});
