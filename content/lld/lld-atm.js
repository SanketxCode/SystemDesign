SDH.addTopic({
  id: 'lld-atm',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: ATM',
  subtitle: 'Card, PIN, balance, withdrawal and deposit: State for the session, Chain of Responsibility for notes, and a bank account that stays correct when two machines hit it at once.',
  level: 1,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'atm', 'state-pattern', 'chain-of-responsibility', 'concurrency', 'compensation', 'java'],
  prereqs: ['oop-principles', 'patterns-behavioral', 'lld-interview-framework'],
  related: ['lld-vending-machine', 'lld-elevator', 'cs-payment-system', 'transactions-acid', 'concurrency-basics', 'solid'],
  summary: 'Design the software of an ATM: a session state machine (idle, card inserted, authenticated), PIN checking with lockout, a cash dispenser built as a chain of per-denomination handlers, transactions with a daily limit, and a bank account whose balance remains correct under concurrent withdrawals. The twist is that debiting the account and dispensing cash are two systems, so failure needs compensation.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "An ATM lets a bank customer insert a card, enter a PIN, check a balance, withdraw cash and deposit money. Under the hood it is a **small embedded program talking to a remote bank**, with a physical cash cassette that can run out of particular notes, a PIN that must be protected, and a rule that nobody may withdraw more than a daily limit." },
        { t: 'p', text: "This is a sibling of the vending machine ([[lld-vending-machine]]): the session is a state machine, and dispensing money is a combinatorial task. But the ATM adds two new ideas. First, **two systems must stay consistent**: the bank account and the physical cash drawer. You cannot make them one transaction, so you order the steps and write a compensation. Second, **many ATMs hit the same account**, so the account's balance and daily-limit check must be atomic at the bank." },
        { t: 'callout', kind: 'interview', title: 'What the interviewer listens for', text: "(1) A state diagram for the session, (2) notes dispensed with Chain of Responsibility, (3) PIN attempts and lockout, (4) 'what if the machine jams after we debit?', (5) 'two ATMs, one account'. Hit all five and you are already above the median." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Which operations? (Balance, withdraw, deposit; transfers and statements are out of scope.)",
          "Which notes does the ATM hold? (2000, 500, 100; only multiples of 100 can be dispensed. The denominations are illustrative: India withdrew the Rs 2000 note from circulation in 2023.)",
          "Authentication rules? (4-digit PIN, three wrong attempts block the card and the ATM retains it.)",
          "Limits? (A daily withdrawal limit per account, enforced by the bank.)",
          "Where does the balance live? (At the bank; the ATM talks to a `BankService` interface.)",
          "What if the ATM cannot make the requested amount from its notes? (Refuse before touching the account.)",
          "What if the dispenser fails after the account is debited? (Reverse the debit and record a failed transaction.)",
          "Receipts, languages, accessibility, cardless withdrawals? (Out of scope.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Insert card, then enter PIN; on success the session becomes authenticated.",
          "Three consecutive wrong PINs block the card and the machine retains it.",
          "An authenticated user can view the balance, withdraw and deposit; then eject the card.",
          "A withdrawal is accepted only if it is a multiple of the smallest note, the ATM can compose it from available notes, the balance suffices and the daily limit is not exceeded.",
          "Every withdrawal and deposit attempt in an authenticated session is recorded as a transaction with a result.",
          "Deposit credits the account (no cash validation logic in scope)."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Security:** the PIN is never stored or logged in clear; attempts are limited.",
          "**Consistency:** the account balance never goes negative or over the daily limit, even with concurrent ATMs.",
          "**Atomicity of outcome:** the customer never ends up debited without cash (a reversal or reconciliation restores it) and never gets cash without a debit.",
          "**Extensible:** new note denominations, new transaction types, new authentication factors.",
          "**Testable:** bank, clock and dispenser are injected."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Real cryptography (PIN blocks, HSMs, EMV chips), network protocols, hardware drivers, fraud detection, cash replenishment logistics, and a UI." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['ATM', '`class Atm` (state-pattern context)', 'Holds the session (card, account), the current state, the dispenser and the bank client.'],
          ['Session phase: idle, card inserted, authenticated', '`interface AtmState` + 3 classes', 'Allowed operations and their behaviour depend on the phase.'],
          ['Card, PIN', '`CardRecord` inside the bank', 'The ATM only forwards card number and PIN; verification and attempt counting belong to the bank, where they cannot be bypassed.'],
          ['Account', '`class Account`', 'Balance, daily limit and the atomic debit rule. The contended resource.'],
          ['Bank', '`interface BankService` + `InMemoryBank`', 'The ATM depends on an abstraction. A real implementation is a remote call.'],
          ['Cash dispenser', '`class CashDispenser`', 'Plans and commits note combinations; has a jam fault in tests.'],
          ['Note handler', '`class NoteHandler` chained by denomination', 'Chain of Responsibility: each handler takes what it can and passes the rest on.'],
          ['Transaction', '`record Transaction`', 'Immutable audit record: type, amount, account, outcome.'],
          ['Withdraw, deposit, balance', 'methods on the authenticated state', 'Operations only valid after authentication.']
        ], caption: 'PIN checking lives in the bank, not in the ATM: the ATM is an untrusted terminal.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`Atm` **has a** current `AtmState`, **has a** `CashDispenser` and **uses** a `BankService`.",
          "`CashDispenser` **has a** head `NoteHandler`; each handler **links to** the next smaller denomination.",
          "`InMemoryBank` **has many** `Account` and `CardRecord`; a card **maps to** one account."
        ] },
        { t: 'callout', kind: 'tip', title: 'Who owns which rule?', text: "Put each rule where it cannot be bypassed. PIN attempts and the daily limit are the **bank's** rules (the ATM can be hacked or offline; the bank is the authority). Note availability is the **ATM's** rule (only the machine knows its cassette). The withdrawal flow stitches the two." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Structure: the ATM context, its states, and the collaborators.',
          nodes: [
            { id: 'atm', label: 'Atm', kind: 'service', sub: 'context: session, state' },
            { id: 'st', label: 'AtmState', kind: 'external', sub: 'interface' },
            { id: 'idle', label: 'IdleState', kind: 'service' },
            { id: 'card', label: 'HasCardState', kind: 'service' },
            { id: 'auth', label: 'AuthenticatedState', kind: 'service' },
            { id: 'bank', label: 'BankService', kind: 'external', sub: 'interface' },
            { id: 'disp', label: 'CashDispenser', kind: 'service' }
          ],
          edges: [
            { from: 'atm', to: 'st', label: 'has-a (current)' },
            { from: 'idle', to: 'st', label: 'implements', dashed: true },
            { from: 'card', to: 'st', label: 'implements', dashed: true },
            { from: 'auth', to: 'st', label: 'implements', dashed: true },
            { from: 'atm', to: 'bank', label: 'uses' },
            { from: 'atm', to: 'disp', label: 'has-a' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Session state machine. Any request not shown as an arrow is rejected by the current state.',
          nodes: [
            { id: 'sidle', label: 'Idle' },
            { id: 'scard', label: 'HasCard' },
            { id: 'sauth', label: 'Authenticated' }
          ],
          edges: [
            { from: 'sidle', to: 'scard', label: 'insert card' },
            { from: 'scard', to: 'sauth', label: 'PIN ok' },
            { from: 'scard', to: 'sidle', label: 'eject or card blocked' },
            { from: 'sauth', to: 'sidle', label: 'eject' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Chain of Responsibility for notes, and the bank side.',
          nodes: [
            { id: 'disp', label: 'CashDispenser', kind: 'service' },
            { id: 'h2k', label: 'NoteHandler 2000', kind: 'service' },
            { id: 'h5', label: 'NoteHandler 500', kind: 'service' },
            { id: 'h1', label: 'NoteHandler 100', kind: 'service' },
            { id: 'bank', label: 'InMemoryBank', kind: 'service' },
            { id: 'acct', label: 'Account', kind: 'db', sub: 'balance, daily limit' },
            { id: 'cr', label: 'CardRecord', kind: 'db', sub: 'pin hash, attempts' }
          ],
          edges: [
            { from: 'disp', to: 'h2k', label: 'head' },
            { from: 'h2k', to: 'h5', label: 'next' },
            { from: 'h5', to: 'h1', label: 'next' },
            { from: 'bank', to: 'acct', label: 'has-many' },
            { from: 'bank', to: 'cr', label: 'has-many' },
            { from: 'cr', to: 'acct', label: 'unlocks' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['State: `AtmState`', "Operations are legal only in certain phases: you cannot withdraw before authenticating, nor enter a PIN with no card. Each phase handles the same buttons differently.", "Booleans like `cardInserted`, `pinOk`: illegal combinations (pinOk without a card) are representable. Enum plus switch: every new phase edits every method."],
          ['Chain of Responsibility: `NoteHandler`', "Composing 3700 from 2000/500/100 notes: each denomination handler takes as many of its note as it can and forwards the remainder. Adding a note is inserting one handler (but a 200 note also changes whether greedy planning is safe; see follow-up 2).", "A loop over a sorted denomination array is also fine for fixed denominations (and simpler). We use a chain to show the pattern the interviewer expects, and because handlers can carry their own rules (limit notes per withdrawal, reserve notes) without a central method growing."],
          ['Dependency inversion: `BankService` interface', "The ATM must be testable and must not know how the bank is reached (HTTP, ISO 8583, in-memory).", "Direct field access to accounts from the ATM: duplicates bank rules and cannot be secured."],
          ['Compensation (undo the debit)', "Debit and dispense cannot be one transaction. We debit first and reverse if hardware fails.", "Dispense first then debit: a crash after dispensing gives free cash. Two-phase commit with hardware: unrealistic. See [[saga-pattern]] for the general idea."],
          ['Immutable `Transaction` records', 'Audit trail.', 'Mutable statuses: history can change.']
        ], caption: 'State and Chain of Responsibility are covered in [[patterns-behavioral]].' },
        { t: 'callout', kind: 'warn', title: 'Order of operations matters', text: "Plan the notes first (no side effects), then debit the account (atomic at the bank), then physically dispense and commit the cassette counts. If the plan fails, no money moved. If the debit fails (funds or limit), no cash moved. If the dispense fails after the debit, you reverse the debit. At no point can cash leave without a debit." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Amounts are whole currency units in `long` for readability (use minor units in real systems, as in [[lld-splitwise]]). The `Account` guards balance, daily limit and the record of applied request ids with its own monitor. Each withdrawal carries a request id, so a debit is applied at most once and a reversal is applied at most once. The bank is shared across ATMs; each ATM is single-session, so its own methods are `synchronized` for safety." },
        { t: 'code', lang: 'java', caption: '1. Bank side: accounts, cards, authentication',
          code: `import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

enum AuthResult { OK, WRONG_PIN, BLOCKED }

class InsufficientFundsException extends RuntimeException {
    InsufficientFundsException(String message) { super(message); }
}

class DailyLimitExceededException extends RuntimeException {
    DailyLimitExceededException(String message) { super(message); }
}

class Account {
    private record Debit(long amount, LocalDate day, boolean reversed) {}

    private final String id;
    private final long dailyLimit;
    private final Map<String, Debit> debits = new HashMap<>(); // by request id, guarded by this
    private long balance;
    private long withdrawnToday;
    private LocalDate day;

    Account(String id, long balance, long dailyLimit) {
        this.id = id;
        this.balance = balance;
        this.dailyLimit = dailyLimit;
    }

    /** Check and update in one critical section: the heart of 'two ATMs, one account'. */
    synchronized void debit(String requestId, long amount, LocalDate today) {
        requirePositive(amount);
        Debit seen = debits.get(requestId);
        if (seen != null) {
            if (seen.reversed()) throw new IllegalStateException("Request " + requestId + " was reversed");
            if (seen.amount() != amount) throw new IllegalArgumentException("Request id reused");
            return; // replay of an applied request: succeed without debiting twice
        }
        if (!today.equals(day)) {
            day = today;
            withdrawnToday = 0;
        }
        if (amount > dailyLimit - withdrawnToday) {
            throw new DailyLimitExceededException("Daily limit " + dailyLimit + " exceeded");
        }
        if (balance < amount) throw new InsufficientFundsException("Insufficient funds");
        balance -= amount;
        withdrawnToday += amount;
        debits.put(requestId, new Debit(amount, today, false));
    }

    /** Safe to call twice, and safe even if the debit never arrived. */
    synchronized void reverseDebit(String requestId) {
        Debit d = debits.get(requestId);
        if (d == null) {
            debits.put(requestId, new Debit(0, null, true)); // a late debit with this id is refused
        } else if (!d.reversed()) {
            balance += d.amount();
            if (d.day().equals(day)) withdrawnToday -= d.amount(); // never credit a later day's limit
            debits.put(requestId, new Debit(d.amount(), d.day(), true));
        }
    }

    synchronized void deposit(long amount) {
        requirePositive(amount);
        balance += amount;
    }

    synchronized long balance() { return balance; }
    String id() { return id; }

    private static void requirePositive(long amount) {
        if (amount <= 0) throw new IllegalArgumentException("Amount must be positive");
    }
}

interface BankService {
    AuthResult authenticate(String cardNumber, String pin);
    int attemptsLeft(String cardNumber);
    String accountOf(String cardNumber);
    long balance(String accountId);
    void withdraw(String accountId, String requestId, long amount);
    void reverseWithdrawal(String accountId, String requestId);
    void deposit(String accountId, long amount);
}

class InMemoryBank implements BankService {
    private static final int MAX_ATTEMPTS = 3;

    private static final class CardRecord {
        final String accountId;
        final String pinHash;
        int failedAttempts;
        boolean blocked;

        CardRecord(String accountId, String pinHash) {
            this.accountId = accountId;
            this.pinHash = pinHash;
        }
    }

    private final Map<String, Account> accounts = new ConcurrentHashMap<>();
    private final Map<String, CardRecord> cards = new ConcurrentHashMap<>();
    private final Supplier<LocalDate> clock;

    InMemoryBank(Supplier<LocalDate> clock) { this.clock = clock; }

    void openAccount(Account account) { accounts.put(account.id(), account); }

    void issueCard(String cardNumber, String pin, String accountId) {
        cards.put(cardNumber, new CardRecord(accountId, hash(cardNumber, pin)));
    }

    @Override
    public AuthResult authenticate(String cardNumber, String pin) {
        CardRecord card = card(cardNumber);
        synchronized (card) { // attempts are counted atomically, even across ATMs
            if (card.blocked) return AuthResult.BLOCKED;
            if (card.pinHash.equals(hash(cardNumber, pin))) {
                card.failedAttempts = 0;
                return AuthResult.OK;
            }
            card.failedAttempts++;
            if (card.failedAttempts >= MAX_ATTEMPTS) {
                card.blocked = true;
                return AuthResult.BLOCKED;
            }
            return AuthResult.WRONG_PIN;
        }
    }

    @Override
    public int attemptsLeft(String cardNumber) {
        CardRecord card = card(cardNumber);
        synchronized (card) { return MAX_ATTEMPTS - card.failedAttempts; }
    }

    @Override public String accountOf(String cardNumber) { return card(cardNumber).accountId; }
    @Override public long balance(String accountId) { return account(accountId).balance(); }
    @Override public void withdraw(String accountId, String requestId, long amount) {
        account(accountId).debit(requestId, amount, clock.get());
    }
    @Override public void reverseWithdrawal(String accountId, String requestId) {
        account(accountId).reverseDebit(requestId);
    }
    @Override public void deposit(String accountId, long amount) { account(accountId).deposit(amount); }

    private CardRecord card(String cardNumber) {
        CardRecord c = cards.get(cardNumber);
        if (c == null) throw new IllegalArgumentException("Unknown card");
        return c;
    }

    private Account account(String id) {
        Account a = accounts.get(id);
        if (a == null) throw new IllegalArgumentException("Unknown account");
        return a;
    }

    /** Demo hashing only. Real systems use HSMs and PIN blocks; 4 digits are brute-forceable offline. */
    private static String hash(String salt, String pin) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest((salt + ":" + pin).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. Cash dispenser: chain of responsibility',
          code: `/** One link per denomination. Plans without side effects first, commits only on success. */
class NoteHandler {
    private final int denomination;
    private int count;
    private NoteHandler next;

    NoteHandler(int denomination, int count) {
        this.denomination = denomination;
        this.count = count;
    }

    NoteHandler setNext(NoteHandler next) {
        this.next = next;
        return next; // allows h2000.setNext(h500).setNext(h100)
    }

    boolean plan(long remaining, Map<Integer, Integer> plan) {
        int use = (int) Math.min(remaining / denomination, count);
        if (use > 0) plan.put(denomination, use);
        long left = remaining - (long) use * denomination;
        if (left == 0) return true;
        return next != null && next.plan(left, plan);
    }

    void commit(Map<Integer, Integer> plan) {
        count -= plan.getOrDefault(denomination, 0);
        if (next != null) next.commit(plan);
    }

    int denomination() { return denomination; }
    int count() { return count; }
    NoteHandler next() { return next; }
}

class CashDispenser {
    private final NoteHandler head;
    private boolean jammed;

    CashDispenser(NoteHandler head) { this.head = head; }

    Optional<Map<Integer, Integer>> plan(long amount) {
        Map<Integer, Integer> plan = new TreeMap<>((a, b) -> Integer.compare(b, a)); // 2000, 500, 100
        return head.plan(amount, plan) ? Optional.of(plan) : Optional.empty();
    }

    void dispense(Map<Integer, Integer> plan) {
        if (jammed) throw new IllegalStateException("Dispenser jammed");
        head.commit(plan);
    }

    void setJammed(boolean jammed) { this.jammed = jammed; }
}

record Transaction(String id, String type, long amount, String accountId, String result) {}`
        },
        { t: 'code', lang: 'java', caption: '3. ATM context and states',
          code: `interface AtmState {
    String name();
    void insertCard(Atm atm, String cardNumber);
    void enterPin(Atm atm, String pin);
    Map<Integer, Integer> withdraw(Atm atm, long amount);
    long balance(Atm atm);
    void deposit(Atm atm, long amount);
    void ejectCard(Atm atm);
}

abstract class BaseState implements AtmState {
    public void insertCard(Atm atm, String cardNumber) { throw new IllegalStateException("Card already inserted"); }
    public void enterPin(Atm atm, String pin) { throw new IllegalStateException("No card or PIN not expected"); }
    public Map<Integer, Integer> withdraw(Atm atm, long amount) { throw new IllegalStateException("Authenticate first"); }
    public long balance(Atm atm) { throw new IllegalStateException("Authenticate first"); }
    public void deposit(Atm atm, long amount) { throw new IllegalStateException("Authenticate first"); }
    public void ejectCard(Atm atm) { atm.endSession(); }
}

class IdleState extends BaseState {
    public String name() { return "IDLE"; }

    @Override
    public void insertCard(Atm atm, String cardNumber) {
        atm.startSession(cardNumber);
        atm.setState(new HasCardState());
    }

    @Override
    public void ejectCard(Atm atm) { throw new IllegalStateException("No card inserted"); }
}

class HasCardState extends BaseState {
    public String name() { return "HAS_CARD"; }

    @Override
    public void insertCard(Atm atm, String cardNumber) { throw new IllegalStateException("Card already inserted"); }

    @Override
    public void enterPin(Atm atm, String pin) {
        AuthResult result = atm.bank().authenticate(atm.cardNumber(), pin);
        switch (result) {
            case OK -> atm.setState(new AuthenticatedState());
            case WRONG_PIN -> throw new IllegalStateException(
                    "Wrong PIN, " + atm.bank().attemptsLeft(atm.cardNumber()) + " attempts left");
            case BLOCKED -> {
                atm.endSession(); // card retained by the machine
                throw new IllegalStateException("Card blocked and retained");
            }
        }
    }
}

class AuthenticatedState extends BaseState {
    public String name() { return "AUTHENTICATED"; }

    @Override
    public Map<Integer, Integer> withdraw(Atm atm, long amount) { return atm.performWithdraw(amount); }

    @Override
    public long balance(Atm atm) { return atm.bank().balance(atm.accountId()); }

    @Override
    public void deposit(Atm atm, long amount) {
        if (amount <= 0) throw new IllegalArgumentException("Amount must be positive");
        atm.bank().deposit(atm.accountId(), amount);
        atm.log(atm.nextId(), "DEPOSIT", amount, "OK");
    }
}

class Atm {
    private static final int MIN_NOTE = 100;

    private final String atmId;
    private final BankService bank;
    private final CashDispenser dispenser;
    private final List<Transaction> journal = new ArrayList<>();
    private AtmState state = new IdleState();
    private String cardNumber;
    private String accountId;
    private int txSeq;

    Atm(String atmId, BankService bank, CashDispenser dispenser) {
        this.atmId = atmId;
        this.bank = bank;
        this.dispenser = dispenser;
    }

    // ---- public API: one session at a time, so every call is serialised ----
    synchronized void insertCard(String cardNumber) { state.insertCard(this, cardNumber); }
    synchronized void enterPin(String pin) { state.enterPin(this, pin); }
    synchronized Map<Integer, Integer> withdraw(long amount) { return state.withdraw(this, amount); }
    synchronized long balance() { return state.balance(this); }
    synchronized void deposit(long amount) { state.deposit(this, amount); }
    synchronized void ejectCard() { state.ejectCard(this); }
    synchronized String stateName() { return state.name(); }
    synchronized List<Transaction> journal() { return List.copyOf(journal); }

    // ---- used by states while the lock is held ----
    BankService bank() { return bank; }
    String cardNumber() { return cardNumber; }
    String accountId() { return accountId; }
    void setState(AtmState next) { state = next; }

    void startSession(String card) {
        String account = bank.accountOf(card); // throws for an unknown card, before any state changes
        cardNumber = card;
        accountId = account;
    }

    void endSession() {
        cardNumber = null;
        accountId = null;
        state = new IdleState();
    }

    /** Unique per ATM and attempt. A real ATM must persist the counter so restarts do not reuse ids. */
    String nextId() { return atmId + "-" + (++txSeq); }

    void log(String id, String type, long amount, String result) {
        journal.add(new Transaction(id, type, amount, accountId, result));
    }

    /** Plan notes (no side effects), debit atomically at the bank, then dispense; compensate on failure. */
    Map<Integer, Integer> performWithdraw(long amount) {
        String id = nextId(); // one id per attempt: journal key and idempotency key
        if (amount <= 0 || amount % MIN_NOTE != 0) {
            log(id, "WITHDRAW", amount, "FAILED_INVALID_AMOUNT");
            throw new IllegalArgumentException("Amount must be a positive multiple of " + MIN_NOTE);
        }
        Map<Integer, Integer> plan = dispenser.plan(amount).orElseGet(() -> {
            log(id, "WITHDRAW", amount, "FAILED_NO_NOTES");
            throw new IllegalStateException("ATM cannot dispense " + amount + " with the notes it has");
        });
        try {
            bank.withdraw(accountId, id, amount); // atomic balance + daily-limit check
        } catch (InsufficientFundsException | DailyLimitExceededException e) {
            log(id, "WITHDRAW", amount, "FAILED_" + e.getClass().getSimpleName()); // definitely not debited
            throw e;
        } catch (RuntimeException e) {
            reverse(id, amount, "REVERSED_UNKNOWN_OUTCOME"); // e.g. timeout: the debit may have happened
            throw e;
        }
        try {
            dispenser.dispense(plan);
        } catch (RuntimeException e) {
            reverse(id, amount, "REVERSED_HARDWARE_FAULT"); // compensation: the customer is made whole
            throw e;
        }
        log(id, "WITHDRAW", amount, "OK");
        return plan;
    }

    private void reverse(String id, long amount, String result) {
        try {
            bank.reverseWithdrawal(accountId, id);
            log(id, "WITHDRAW", amount, result);
        } catch (RuntimeException e) {
            log(id, "WITHDRAW", amount, "REVERSAL_PENDING"); // reconciliation must finish this
        }
    }
}`
        },
        { t: 'code', lang: 'java', caption: '4. Driver (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        LocalDate[] today = { LocalDate.of(2025, 4, 1) };
        InMemoryBank bank = new InMemoryBank(() -> today[0]);
        bank.openAccount(new Account("ACC1", 20000, 10000));
        bank.issueCard("4111", "1234", "ACC1");
        bank.openAccount(new Account("ACC2", 5000, 10000));
        bank.issueCard("4222", "9999", "ACC2");

        NoteHandler h2000 = new NoteHandler(2000, 5);
        h2000.setNext(new NoteHandler(500, 10)).setNext(new NoteHandler(100, 20));
        CashDispenser dispenser = new CashDispenser(h2000);
        Atm atm = new Atm("ATM1", bank, dispenser);

        atm.insertCard("4111");
        try {
            atm.enterPin("0000");
        } catch (IllegalStateException e) {
            System.out.println(e.getMessage());
        }
        atm.enterPin("1234");
        System.out.println("state=" + atm.stateName() + " balance=" + atm.balance());
        System.out.println("withdraw 3700 -> " + atm.withdraw(3700));
        try {
            atm.withdraw(7000);
        } catch (DailyLimitExceededException e) {
            System.out.println("withdraw 7000 -> " + e.getMessage());
        }
        try {
            atm.withdraw(150);
        } catch (IllegalArgumentException e) {
            System.out.println("withdraw 150 -> " + e.getMessage());
        }
        dispenser.setJammed(true);
        try {
            atm.withdraw(500);
        } catch (IllegalStateException e) {
            System.out.println("withdraw 500 -> " + e.getMessage() + ", balance=" + atm.balance());
        }
        dispenser.setJammed(false);
        atm.deposit(1000);
        System.out.println("balance=" + atm.balance());
        atm.ejectCard();
        atm.journal().forEach(t -> System.out.println("  " + t));

        atm.insertCard("4222");
        for (int i = 0; i < 3; i++) {
            try {
                atm.enterPin("0000");
            } catch (IllegalStateException e) {
                System.out.println(e.getMessage());
            }
        }
        System.out.println("state=" + atm.stateName());
    }
}

/* Expected output:
Wrong PIN, 2 attempts left
state=AUTHENTICATED balance=20000
withdraw 3700 -> {2000=1, 500=3, 100=2}
withdraw 7000 -> Daily limit 10000 exceeded
withdraw 150 -> Amount must be a positive multiple of 100
withdraw 500 -> Dispenser jammed, balance=16300
balance=17300
  Transaction[id=ATM1-1, type=WITHDRAW, amount=3700, accountId=ACC1, result=OK]
  Transaction[id=ATM1-2, type=WITHDRAW, amount=7000, accountId=ACC1, result=FAILED_DailyLimitExceededException]
  Transaction[id=ATM1-3, type=WITHDRAW, amount=150, accountId=ACC1, result=FAILED_INVALID_AMOUNT]
  Transaction[id=ATM1-4, type=WITHDRAW, amount=500, accountId=ACC1, result=REVERSED_HARDWARE_FAULT]
  Transaction[id=ATM1-5, type=DEPOSIT, amount=1000, accountId=ACC1, result=OK]
Wrong PIN, 2 attempts left
Wrong PIN, 1 attempts left
Card blocked and retained
state=IDLE
*/`
        }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Withdrawal: plan, debit, dispense, compensate on failure.',
          actors: [
            { id: 'u', label: 'Customer' },
            { id: 'atm', label: 'Atm (Authenticated)' },
            { id: 'cd', label: 'CashDispenser' },
            { id: 'bk', label: 'BankService' }
          ],
          steps: [
            { from: 'u', to: 'atm', text: 'withdraw(3700)' },
            { from: 'atm', to: 'atm', text: 'validate: positive multiple of 100' },
            { from: 'atm', to: 'cd', text: 'plan(3700)', note: 'chain: 2000 x1, 500 x3, 100 x2; no side effects' },
            { from: 'cd', to: 'atm', text: 'plan', dashed: true },
            { from: 'atm', to: 'bk', text: 'withdraw(account, id, 3700)', note: 'atomic balance + daily limit check' },
            { from: 'bk', to: 'atm', text: 'ok (or Insufficient / LimitExceeded)', dashed: true },
            { from: 'atm', to: 'cd', text: 'dispense(plan)', note: 'commit cassette counts' },
            { from: 'cd', to: 'atm', text: 'jam -> exception', dashed: true },
            { from: 'atm', to: 'bk', text: 'reverseWithdrawal(account, id)', note: 'only if the jam happened' },
            { from: 'atm', to: 'u', text: 'notes or error', dashed: true }
          ] },
        { t: 'sequence', caption: 'Authentication with lockout.',
          actors: [
            { id: 'u', label: 'Customer' },
            { id: 'atm', label: 'Atm' },
            { id: 'bk', label: 'BankService' }
          ],
          steps: [
            { from: 'u', to: 'atm', text: 'insertCard(4111)' },
            { from: 'atm', to: 'bk', text: 'accountOf(card)', note: 'state -> HasCard' },
            { from: 'u', to: 'atm', text: 'enterPin(0000)' },
            { from: 'atm', to: 'bk', text: 'authenticate(card, pin)' },
            { from: 'bk', to: 'atm', text: 'WRONG_PIN (attempts left 2)', dashed: true },
            { from: 'u', to: 'atm', text: 'enterPin(1234)' },
            { from: 'atm', to: 'bk', text: 'authenticate(card, pin)' },
            { from: 'bk', to: 'atm', text: 'OK -> state Authenticated', dashed: true },
            { from: 'atm', to: 'u', text: 'menu', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['New note (200)', "Insert `new NoteHandler(200, n)` in the chain between 500 and 100, and replace greedy planning with a search (200 does not divide 500; see follow-up 2). Change `MIN_NOTE` if smaller notes appear.", 'States, bank, `Atm` flow'],
          ['Transfers, mini statement, PIN change', "Add methods to `AtmState` (default throwing in `BaseState`), implement them in `AuthenticatedState`, add matching `BankService` methods.", 'Idle and card states'],
          ['Biometric / OTP step', "Insert a new `OtpPendingState` between HasCard and Authenticated; `enterPin` success transitions to it.", 'Dispenser and bank'],
          ['Different withdrawal strategy (prefer small notes, keep large for later)', "Extract a `NotePlanner` strategy used by `CashDispenser.plan`; the chain becomes one implementation.", 'Atm and bank'],
          ['Per-transaction limit, fees', "A `WithdrawalPolicy` chain evaluated in `performWithdraw` before the bank call (another Chain of Responsibility).", 'States'],
          ['Cardless withdrawal via OTP', "A new entry state that authenticates by code rather than card; reuse `AuthenticatedState`.", 'Dispenser'],
          ['Real bank integration', "Implement `BankService` against the network protocol, with timeouts and idempotency keys (see concurrency).", 'Everything else']
        ] },
        { t: 'p', text: "Notice that the three 'add' rows touching `AtmState` require changing the interface; that is the known cost of State when you add *actions* (as opposed to adding *states*, which is cheap). Say this honestly; it shows you understand the trade-off, and the `BaseState` default-throw class keeps it to one place." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Overdraft from two ATMs', "Two ATMs withdraw 8000 from an account with 10000 at the same moment. Each reads balance 10000, each subtracts.", "`Account.debit` is `synchronized`: read balance, check, subtract is one critical section. In a database: `UPDATE account SET balance = balance - :a WHERE id = :id AND balance >= :a` and check one row changed."],
          ['Daily limit bypass', "Two ATMs each check `withdrawnToday + amount <= limit` before either records its withdrawal.", "The limit check and `withdrawnToday += amount` live in the same synchronized method as the balance check."],
          ['PIN guessing in parallel', "An attacker runs guesses from several ATMs simultaneously, each reading `failedAttempts == 1`.", "Authentication increments and checks attempts inside a per-card critical section at the bank."],
          ['Debit and dispense are not atomic', "Network timeout: did the bank debit or not? Hardware jam after the debit.", "Order: plan, debit, dispense. Reverse on hardware failure. On an unknown bank outcome dispense nothing and reverse by request id; if the reversal also fails, journal it for reconciliation. Never retry with a new id, see [[idempotency-exactly-once]]."],
          ['The same request reaches the bank twice, or a reversal is retried', "A retry after a timeout debits twice, or two reversals credit twice.", "The account records each request id inside the same critical section as the balance change. A replayed debit does nothing, and a reversal applies once. A reversal that arrives before its debit leaves a marker so the late debit is refused."],
          ['Two sessions on one ATM', "A second user inserts a card while a session is open (software bug or hardware glitch).", "All Atm methods are `synchronized` and `insertCard` is only legal in Idle."],
          ['Cassette counts vs plan', "Plan computed from counts that change before commit.", "Plan and commit happen under the single ATM lock."]
        ] },
        { t: 'p', text: "**Visibility.** `synchronized` gives more than mutual exclusion: an unlock happens-before every later lock of the same monitor, so the next ATM thread sees the updated balance. Every read and write of the balance goes through that monitor." },
        { t: 'p', text: "**Granularity.** One lock per account at the bank means different customers never contend, and each ATM serialises only its own single session. A lock per bank (global) would turn a nationwide network into one queue. Cross-account operations (transfers) lock two accounts: always acquire them in account-id order to avoid deadlock, or do it as one database transaction ([[transactions-acid]])." },
        { t: 'callout', kind: 'sde2', title: 'Withdrawal as a mini-saga', text: "Debit is the 'pivot' of a tiny saga: before it, everything can be abandoned freely (plan, validations); after it, the only way back is the compensating `reverseWithdrawal`. If the process crashes between debit and dispense, the bank's record must show a pending withdrawal that a reconciliation job resolves by checking the ATM's hardware journal. That is the same idea as [[saga-pattern]] at miniature scale." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. What if the ATM loses connectivity to the bank in the middle of a withdrawal?' },
        { t: 'p', text: "Each withdrawal carries a unique request id as an idempotency key. If the debit call times out the ATM does not dispense; the code above reverses by request id, which is safe whether or not the debit was applied. An alternative is to ask the bank for the outcome, or retry with the same id. If the reversal cannot be delivered, or the ATM crashes between debit and dispense, reconciliation finishes the job. A real ATM would persist its journal before each external step (the in-memory list above does not)." },
        { t: 'h', text: '2. Greedy notes can fail. Is that a problem here?' },
        { t: 'p', text: "Not with 2000/500/100: each note divides the next larger one, so largest-first finds a combination whenever one exists, even with limited stock (any smaller notes that would replace a larger one can be swapped back for it). Add a note that breaks that property and greedy can refuse a payable amount: with 500 and 200 notes, asked for 600, it takes a 500, is left with 100 it cannot make, and refuses, though 200 x3 works. The fix is the same as in the vending machine: replace the chain's planning with a bounded DFS or DP in a `NotePlanner` strategy, as in [[lld-vending-machine]]. A machine may also prefer to conserve a scarce denomination, which is a policy to put in the same planner." },
        { t: 'h', text: '3. How do you store PINs?' },
        { t: 'p', text: "The ATM never stores a PIN. In card payment systems the PIN is typically encrypted inside the keypad hardware and verified by the issuer using a hardware security module (treat the exact flow as background, not something this design verifies). In our model the bank stores only a salted hash; because a 4-digit PIN has just 10,000 values, hashing alone does not protect against offline attacks. The real defence is attempt limiting and keeping the data inside an HSM." },
        { t: 'h', text: '4. How would the whole thing scale to a network of 100,000 ATMs?' },
        { t: 'p', text: "The ATM is a thin client. The bank side is the system design problem: accounts sharded by account id, each withdrawal a conditional write (compare-and-set on balance) or a transaction on one shard, idempotency keys, an append-only ledger, and an event stream for fraud detection and notifications. ATMs report cassette levels and faults to a monitoring service via a queue so cash replenishment can be scheduled. See [[cs-payment-system]]." },
        { t: 'h', text: '5. How do you add a daily limit that resets at midnight in the customer\'s timezone?' },
        { t: 'p', text: "Store the day key as a local date computed from the account's configured zone (`clock.get()` injected as a zone-aware supplier), not the server's zone. Alternatively keep a rolling 24-hour window of withdrawals. Both are bank policies, so change `Account` (or a `LimitPolicy` strategy), not the ATM." },
        { t: 'h', text: '6. What if the card is inserted but the user walks away?' },
        { t: 'p', text: "A session timeout: on every operation record `lastActivity`; a watchdog (scheduled executor) ends the session and ejects or retains the card after, say, 30 seconds. Because the state is behind the machine lock, the timeout simply calls `endSession` under the same lock." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Session model', 'Flags like isAuthenticated.', 'State pattern, illegal operations rejected by the current state, default-throw base class.'],
          ['Rule ownership', 'ATM holds PIN and balance.', 'Bank owns PIN attempts, balance, limits; ATM owns cassette and hardware.'],
          ['Dispensing', 'Nested ifs on 2000/500/100.', 'Chain of Responsibility with plan/commit separation; notes the greedy caveat and a strategy fix.'],
          ['Failure handling', 'Assumes success.', 'Orders steps so cash never leaves without a debit; compensates on jam; idempotency keys for timeouts.'],
          ['Concurrency', 'Not discussed.', 'Account-level atomic debit and daily limit, per-card attempt counting, DB conditional-update translation, lock ordering for transfers.'],
          ['Security', 'Plain-text PIN.', 'Hashed or HSM-verified, attempt limiting, never logged; knows 4-digit hashing is weak alone.'],
          ['Testability', 'Hard-coded bank.', 'BankService interface, injected clock, jammable dispenser.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'The ATM is a state machine (idle, has card, authenticated) delegating to a BankService, which owns PIN attempts, balances and the daily limit atomically per account. Withdrawal plans notes with a chain of per-denomination handlers without side effects, debits the account, then dispenses; if the hardware fails, the debit is reversed. Concurrency lives at the account, and timeouts are handled with idempotency keys and reconciliation.'" }
      ]
    }
  ],
  takeaways: [
    "Model the session as a State machine: idle, card inserted, authenticated; the current state rejects illegal operations, so no flag checks are scattered around.",
    "Put each rule where it cannot be bypassed: PIN attempts, balance and daily limit at the bank; notes and hardware at the ATM.",
    "Dispense with Chain of Responsibility: each denomination handler takes what it can and forwards the rest; plan first, commit later.",
    "Order withdrawal as plan notes, debit atomically, dispense, and reverse the debit if the hardware fails.",
    "Account debit must check balance and daily limit and update both in one critical section (or one conditional UPDATE).",
    "Count PIN attempts atomically at the bank; hashing a 4-digit PIN does not protect it, attempt limits and an HSM do.",
    "Timeouts require idempotency keys and reconciliation; never blindly retry a money movement."
  ],
  interviewQuestions: [
    { q: 'Design an ATM. Walk through the classes, the states and a withdrawal.', level: 'SDE-2', hint: 'State, BankService, chain of note handlers, plan-debit-dispense.',
      answer: ['Atm context with states Idle, HasCard, Authenticated; BankService interface owns PIN, balance, limits.', 'CashDispenser built from a chain of NoteHandlers; plan without side effects, commit later.', 'Withdraw: validate, plan notes, bank.withdraw (atomic), dispense, compensate on hardware failure.', 'Record every attempt as an immutable Transaction.'] },
    { q: 'Two ATMs withdraw from the same account at the same time. How do you prevent an overdraft or exceeding the daily limit?', level: 'SDE-2', hint: 'Atomic check-and-update at the account.',
      answer: ['The balance check, limit check and updates happen in one critical section per account.', 'Per-account lock keeps unrelated customers parallel.', 'In SQL: conditional UPDATE with balance >= amount, verify affected rows; limit tracked in the same transaction.', 'Transfers lock two accounts in id order.'] },
    { q: 'The account was debited but the cash dispenser jammed. What do you do?', level: 'SDE-2', hint: 'Compensation and ordering.',
      answer: ['Debit before dispense so cash never leaves without a debit.', 'On dispense failure call reverseWithdrawal and journal the outcome.', 'If the process crashes between the two, reconciliation compares the bank pending record with the ATM journal.', 'Use an idempotency key so retries are safe.'] },
    { q: 'Explain how Chain of Responsibility applies to dispensing notes. What are its limitations?', level: 'SDE-2', hint: 'Each handler takes what it can and forwards the remainder.',
      answer: ['Handlers ordered 2000, 500, 100; each takes min(remaining/denom, count) and passes on the rest.', 'Adding a denomination is inserting a handler.', 'With 2000/500/100 greedy is safe even with limited stock because each note divides the next; a set such as 500/200 breaks it, so use a planner with bounded search.', 'Plan first and commit counts after the bank debit succeeds.'] },
    { q: 'How do you protect PINs and limit brute force?', level: 'SDE-2', hint: 'Attempt counter at the bank, encrypted PIN pad.',
      answer: ['ATM never stores the PIN; the bank verifies it, ideally in an HSM.', 'Count failed attempts atomically per card at the bank and block after N.', 'Do not log PINs; hashing alone is weak for 4 digits.', 'Retain or block the card and alert on suspicious patterns.'] }
  ],
  quiz: [
    { q: 'A state design lets AuthenticatedState.withdraw exist but IdleState.withdraw throws. What is the main benefit over an isAuthenticated flag?',
      options: ['Each state decides what is legal, so there is no flag combination to forget to check', 'It makes withdrawals faster', 'It removes the need for a bank service', 'It allows multiple threads to withdraw at once'], answer: 0,
      explain: 'With State the legality of an operation is decided by which class is current, so there are no scattered flag checks to forget. It has no effect on speed, does not replace the bank, and concurrency still needs locks.' },
    { q: 'In which order should a withdrawal perform its steps so that cash never leaves without a debit?',
      options: ['Dispense, then debit', 'Debit and dispense in parallel', 'Plan notes, debit the account, dispense, and reverse the debit if dispensing fails', 'Debit, then plan the notes, then dispense'], answer: 2,
      explain: 'Planning first avoids debiting for an amount the machine cannot make; debiting before dispensing guarantees the bank record exists before cash leaves; a failed dispense is compensated by reversing. Dispensing first risks free cash on a crash, and debit before planning can charge for impossible amounts.' },
    { q: 'Two ATMs both read an account balance of 10000 and each withdraw 8000. What prevents both succeeding?',
      options: ['Using volatile on the balance field', 'Checking the balance in the ATM before calling the bank', 'A critical section (or conditional update) in the bank that checks and subtracts atomically', 'Making Atm methods synchronized'], answer: 2,
      explain: 'The race is between two different machines, so only the shared resource, the account at the bank, can serialise them. Synchronizing each Atm does not help because they are different objects; volatile does not make read-modify-write atomic.' },
    { q: 'Why is the PIN attempt counter maintained at the bank rather than in the ATM?',
      options: ['ATMs have no memory', 'The ATM is an untrusted terminal and attackers may use many ATMs; the bank is the single authority', 'It is faster', 'Java forbids counters in states'], answer: 1,
      explain: 'A counter held per ATM could be bypassed by trying a different machine, or by tampering with the terminal. Counting at the issuer under a per-card critical section enforces the limit globally.' },
    { q: 'Greedy note planning fails to dispense an amount the cassette could make. Which change is most appropriate?',
      options: ['Replace the chain with a single big if-else', 'Introduce a NotePlanner strategy that uses bounded search or DP, keeping the same plan/commit contract', 'Remove the daily limit', 'Dispense a smaller amount silently'], answer: 1,
      explain: 'The planning algorithm is the part that varies, so extract it behind an interface and use a search that finds any valid combination. Silent partial dispensing violates the amount the customer asked for and was debited.' },
    { q: 'The bank call for the debit times out. What is the safest behaviour?',
      options: ['Dispense anyway; the debit probably worked', 'Retry the debit with a new request id until it succeeds', 'Do not dispense; query or retry using the same idempotency key to learn the outcome', 'Reset the ATM'], answer: 2,
      explain: 'An unknown outcome means the debit may or may not have happened. Using the same idempotency key makes retries safe because the bank applies it at most once. A new id could double debit, and dispensing without confirmation risks giving away cash.' }
  ],
  flashcards: [
    { front: 'Which states does the ATM session have and why State pattern?', back: 'Idle, HasCard, Authenticated. Each button behaves differently per phase; the State pattern lets each state class reject what is illegal in that phase.' },
    { front: 'Where do the PIN attempt counter and daily limit live?', back: 'At the bank: it is the single authority; the ATM is an untrusted terminal. The ATM owns only cassette and hardware rules.' },
    { front: 'Correct order of a withdrawal?', back: 'Validate, plan notes (no side effects), debit the account atomically, dispense and commit counts, reverse the debit if the dispenser fails.' },
    { front: 'How does Chain of Responsibility dispense notes?', back: 'Handlers ordered by denomination; each takes min(remaining/denom, count) and passes the remainder on. Add a note by inserting a handler.' },
    { front: 'How do you prevent overdraft from two ATMs?', back: 'Atomic check-and-subtract on the account: a synchronized method, or UPDATE ... WHERE balance >= amount checking affected rows.' },
    { front: 'What do you do on a bank timeout?', back: 'Do not dispense. Use an idempotency key to retry or query the outcome; reconcile later. Never retry with a new id.' },
    { front: 'Why is hashing a 4-digit PIN not enough?', back: 'Only 10,000 possibilities, so an offline attack is trivial. Real protection is attempt limiting and HSM-held keys.' }
  ],
  resources: [
    { title: 'Chain of Responsibility (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/chain-of-responsibility', type: 'article', author: 'Refactoring Guru', why: 'The pattern behind the denomination handlers, with variants where handlers can stop or continue.', free: true },
    { title: 'State pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring Guru', why: 'The session state machine, including how transitions are triggered from within states.', free: true },
    { title: 'PIN Security guidance (PCI Security Standards Council)', url: 'https://www.pcisecuritystandards.org/document_library/', type: 'docs', author: 'PCI SSC', why: 'The document library holds the PIN security requirements that explain why PINs are handled in hardware, not application code.', free: true }
  ],
  viz: [],
  sources: [
    { title: 'Java Language Specification 17, chapter 17 (Threads and Locks)', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'synchronized gives mutual exclusion, and an unlock happens-before later locks of the same monitor, so balance updates are visible across threads.' },
    { title: 'PostgreSQL documentation: Transaction Isolation', url: 'https://www.postgresql.org/docs/current/transaction-iso.html', supports: 'Under Read Committed a concurrent UPDATE waits and re-evaluates its WHERE clause, which is why a conditional balance update prevents overdraft.' },
    { title: 'AWS Builders Library: Making retries safe with idempotent APIs', url: 'https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/', supports: 'A caller-supplied request id, recorded atomically with the change, makes retries safe; reusing it with different parameters should be rejected.' },
    { title: 'Reserve Bank of India: 2000 denomination banknotes', url: 'https://www.rbi.org.in/commonman/English/Scripts/PressReleases.aspx?Id=3449', supports: 'The Rs 2000 note was withdrawn from circulation in May 2023 (it remained legal tender).' }
  ],
  checked: '2026-12-13'
});
