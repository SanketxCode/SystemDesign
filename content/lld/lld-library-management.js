SDH.addTopic({
  id: 'lld-library-management',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Library Management',
  subtitle: 'Books versus physical copies, loans, a fair hold queue, pluggable fines and observer-based notifications.',
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ['lld', 'library', 'observer-pattern', 'strategy-pattern', 'java', 'domain-modeling'],
  prereqs: ['oop-principles', 'lld-interview-framework'],
  related: ['patterns-behavioral', 'lld-parking-lot', 'lld-bookmyshow', 'lld-notification', 'uml-and-modeling', 'solid'],
  summary: 'Model a library with a catalog of books and the physical copies that get borrowed, members with limits, loans with due dates, a FIFO reservation queue per title, fines computed by a strategy and notifications through observers. The lesson is entity modelling: a Book is not a BookCopy, and getting that split right makes everything else easy.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design the core of a **library management system**. Librarians add books (with possibly many physical copies each). Members search the catalog, borrow a copy, return it, and reserve a title when every copy is out. Late returns incur fines. Members are notified when a reserved title becomes available and when a due date is near." },
        { t: 'p', text: "It looks like a CRUD exercise, which is why it is a favourite beginner question: the difficulty is not algorithms but **modelling**. Interviewers watch for one specific insight, that the thing a member *searches for* (a title, identified by ISBN) is different from the thing a member *carries home* (a copy, identified by a barcode). Candidates who put `isAvailable` on `Book` cannot answer 'what if we own three copies?'." },
        { t: 'callout', kind: 'interview', title: 'The signature trap', text: "If your `Book` class has `borrowedBy` or `status`, you have merged the abstract work and the physical object. State this distinction in your first two minutes: 'Book is catalog metadata; BookCopy is the lendable item with a status'. Everything downstream (holds per title, loans per copy, fines per loan) follows from it." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Do we track multiple copies of the same book? (Yes: books vs copies.)",
          "Member types with different limits and loan periods? (Assume standard and premium: max loans and loan days.)",
          "What happens when no copy is available: reservation queue? In what order, and does the copy get held? (FIFO queue; the returned copy is held for the first member.)",
          "How are fines computed and what do they block? (Per overdue day; large unpaid fines block new loans; strategy so it can change.)",
          "Search by what? (Title, author, subject, ISBN.)",
          "Notifications: channels? (Observer interface; email/console as examples.)",
          "Renewals, lost books, inter-library loans, e-books? (Out of scope, mentioned under extensibility.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Librarian can add a book and add copies of it.",
          "Members can search the catalog by title, author, subject or ISBN.",
          "A member can borrow an available copy if under their limit and not blocked by fines. A loan has a due date based on the member type.",
          "Returning a copy computes any fine. If someone is waiting, the copy is held for the first person in the queue and they are notified; otherwise it becomes available.",
          "A member can reserve a title only when no copy is available.",
          "Members get due-date reminders."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Correctness under concurrency:** two members must never borrow the last copy; a member must not exceed their limit by borrowing in parallel.",
          "**Fairness:** reservation queue is FIFO.",
          "**Exact money:** fines use `BigDecimal`, never `double`.",
          "**Extensible:** new fine rule, new notification channel, new member type without editing the lending flow.",
          "**Testable:** the clock is injected."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Persistence, authentication, barcode scanners, payments for fines (we only record them), reports and the librarian UI. We keep everything in memory." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Book (title, authors, ISBN)', '`record Book`', 'Immutable catalog metadata. Identity is the ISBN. Many copies share it.'],
          ['Copy of a book', '`class BookCopy` + `enum CopyStatus`', 'Has identity (barcode) and mutable state: AVAILABLE, ON_LOAN, ON_HOLD, LOST.'],
          ['Member', '`class Member` + `enum MemberType`', 'Has identity, fines and an active-loan counter. The type carries limits (data, not subclasses).'],
          ['Loan / borrow', '`record Loan`', 'A fact: which copy, which member, when borrowed, when due. Immutable; returning deletes the active loan.'],
          ['Reserve / hold', '`record Reservation` in a per-title FIFO queue', 'Queue order is the fairness rule.'],
          ['Compute fine', '`interface FineStrategy`', 'Per-day, capped, flat, member-type discounts: varies.'],
          ['Notify', '`interface LibraryObserver` + `record LibraryEvent`', 'Many listeners (email, SMS, audit) react to the same event without the lending code knowing them.'],
          ['Search', '`Predicate<Book>` helpers', 'Composable criteria without a class per query; a Specification-style approach.'],
          ['Library', '`class Library` (service)', 'Orchestrates borrow, return, reserve; owns inventories and active loans.']
        ], caption: 'The Book/BookCopy split is the central modelling decision.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`Book` **has many** `BookCopy` (via an inventory keyed by ISBN, which also owns the hold queue).",
          "`Member` **has many** `Loan`; each `Loan` **references** one `BookCopy`.",
          "`Reservation` ties a `Member` to a `Book` (not to a copy): the member wants any copy of the title.",
          "`Library` **notifies** zero or more `LibraryObserver`s and **uses** one `FineStrategy`."
        ] },
        { t: 'callout', kind: 'tip', title: 'Reserve a title, loan a copy', text: "A reservation is on the title because the member does not care which physical copy returns first. A loan is on the copy because that is what is physically out. Putting the queue on the inventory (per title) gives you fairness for free: copies come back in any order, the queue stays FIFO." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Core model: titles, copies, members, loans and reservations.',
          nodes: [
            { id: 'lib', label: 'Library', kind: 'service', sub: 'borrow, return, reserve' },
            { id: 'book', label: 'Book', kind: 'db', sub: 'isbn, title, authors' },
            { id: 'copy', label: 'BookCopy', kind: 'db', sub: 'barcode, CopyStatus' },
            { id: 'inv', label: 'Inventory', kind: 'db', sub: 'copies + hold queue' },
            { id: 'mem', label: 'Member', kind: 'db', sub: 'MemberType, fines' },
            { id: 'loan', label: 'Loan', kind: 'db', sub: 'copy, member, dueOn' },
            { id: 'res', label: 'Reservation', kind: 'db', sub: 'member, isbn' }
          ],
          edges: [
            { from: 'lib', to: 'inv', label: 'has-many' },
            { from: 'inv', to: 'copy', label: 'has-many' },
            { from: 'copy', to: 'book', label: 'copy-of' },
            { from: 'inv', to: 'res', label: 'queues' },
            { from: 'lib', to: 'mem', label: 'has-many' },
            { from: 'lib', to: 'loan', label: 'tracks' },
            { from: 'loan', to: 'copy', label: 'of' },
            { from: 'loan', to: 'mem', label: 'by' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Behaviour: strategy for fines, observers for notifications.',
          nodes: [
            { id: 'lib', label: 'Library', kind: 'service' },
            { id: 'fs', label: 'FineStrategy', kind: 'external', sub: 'interface' },
            { id: 'per', label: 'PerDayFine', kind: 'service' },
            { id: 'cap', label: 'CappedFine', kind: 'service', sub: 'decorator' },
            { id: 'obs', label: 'LibraryObserver', kind: 'external', sub: 'interface' },
            { id: 'mail', label: 'ConsoleNotifier', kind: 'service' }
          ],
          edges: [
            { from: 'lib', to: 'fs', label: 'uses' },
            { from: 'per', to: 'fs', label: 'implements', dashed: true },
            { from: 'cap', to: 'fs', label: 'implements', dashed: true },
            { from: 'cap', to: 'per', label: 'wraps' },
            { from: 'lib', to: 'obs', label: 'notifies' },
            { from: 'mail', to: 'obs', label: 'implements', dashed: true }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Strategy: `FineStrategy`', "Fine rules differ by library and change often (per day, capped at book price, waived for premium members).", "An `if` on member type inside `returnCopy`: each new rule edits the return flow. Hard-coded constants cannot be unit-tested in isolation."],
          ['Decorator: `CappedFine`', "'Never more than 500' wraps any base strategy.", "A `cap` field inside `PerDayFine`: the base class learns about every modifier."],
          ['Observer: `LibraryObserver`', "When a hold is ready or a due date is near, email, SMS and an audit log all want to know. The library should not know who.", "Calling `emailService.send()` directly in the lending code: couples borrow logic to infrastructure and makes tests send emails. See also [[lld-notification]] for a fuller notification design."],
          ['Specification-style `Predicate<Book>`', "Search by title AND author, or subject OR title, composed at runtime.", "A `searchByTitleAndAuthorAndSubject(...)` method per combination, or a class per query type."],
          ['Enum with data (`MemberType`)', "Limits are configuration. Standard and premium differ in numbers, not behaviour.", "`StandardMember extends Member` and `PremiumMember extends Member`: inheritance for two integers."]
        ], caption: 'See [[patterns-behavioral]] for Strategy and Observer in depth.' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "All lending state for one title lives in an `Inventory`, guarded by that inventory's own monitor. A member's active-loan count is an `AtomicInteger` slot counter so limits hold across titles. Notifications are collected inside the lock and **published after it is released**, so a slow listener can never block lending." },
        { t: 'code', lang: 'java', caption: '1. Model: enums, records, copy and member',
          code: `import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Predicate;
import java.util.function.Supplier;

enum CopyStatus { AVAILABLE, ON_LOAN, ON_HOLD, LOST }

enum MemberType {
    STANDARD(3, 14), PREMIUM(10, 30);

    final int maxLoans;
    final int loanDays;

    MemberType(int maxLoans, int loanDays) {
        this.maxLoans = maxLoans;
        this.loanDays = loanDays;
    }
}

record Book(String isbn, String title, List<String> authors, Set<String> subjects) {
    Book { // defensive copies: a record does not make its collections immutable
        authors = List.copyOf(authors);
        subjects = Set.copyOf(subjects);
    }
}

record Reservation(String memberId, String isbn, LocalDate createdOn) {}

record LibraryEvent(String type, String memberId, String detail) {}

class BookCopy {
    private final String barcode;
    private final String isbn;
    private CopyStatus status = CopyStatus.AVAILABLE;
    private String heldFor; // member id when ON_HOLD

    BookCopy(String barcode, String isbn) {
        this.barcode = barcode;
        this.isbn = isbn;
    }

    // All mutation happens while holding the owning Inventory's monitor.
    void markLoaned() { status = CopyStatus.ON_LOAN; heldFor = null; }
    void markAvailable() { status = CopyStatus.AVAILABLE; heldFor = null; }
    void holdFor(String memberId) { status = CopyStatus.ON_HOLD; heldFor = memberId; }
    String barcode() { return barcode; }
    String isbn() { return isbn; }
    CopyStatus status() { return status; }
    String heldFor() { return heldFor; }
}

class Member {
    private final String id;
    private final String name;
    private final MemberType type;
    private final AtomicInteger activeLoans = new AtomicInteger();
    private BigDecimal fines = BigDecimal.ZERO;

    Member(String id, String name, MemberType type) {
        this.id = id;
        this.name = name;
        this.type = type;
    }

    /** Atomic limit check across all titles: compare-and-set loop. */
    boolean tryTakeSlot() {
        int current;
        do {
            current = activeLoans.get();
            if (current >= type.maxLoans) return false;
        } while (!activeLoans.compareAndSet(current, current + 1));
        return true;
    }

    void releaseSlot() { activeLoans.decrementAndGet(); }
    synchronized void addFine(BigDecimal amount) { fines = fines.add(amount); }
    synchronized BigDecimal fines() { return fines; }
    String id() { return id; }
    String name() { return name; }
    MemberType type() { return type; }
}

record Loan(String id, BookCopy copy, Member member, LocalDate borrowedOn, LocalDate dueOn) {}`
        },
        { t: 'code', lang: 'java', caption: '2. Strategies, observers and search helpers',
          code: `interface FineStrategy {
    BigDecimal fine(LocalDate due, LocalDate returned, MemberType type);
}

class PerDayFine implements FineStrategy {
    private final BigDecimal ratePerDay;

    PerDayFine(BigDecimal ratePerDay) { this.ratePerDay = ratePerDay; }

    @Override
    public BigDecimal fine(LocalDate due, LocalDate returned, MemberType type) {
        long late = ChronoUnit.DAYS.between(due, returned);
        return late <= 0 ? BigDecimal.ZERO : ratePerDay.multiply(BigDecimal.valueOf(late));
    }
}

/** Decorator: caps any other strategy. */
class CappedFine implements FineStrategy {
    private final FineStrategy delegate;
    private final BigDecimal cap;

    CappedFine(FineStrategy delegate, BigDecimal cap) {
        this.delegate = delegate;
        this.cap = cap;
    }

    @Override
    public BigDecimal fine(LocalDate due, LocalDate returned, MemberType type) {
        return delegate.fine(due, returned, type).min(cap);
    }
}

interface LibraryObserver {
    void onEvent(LibraryEvent event);
}

class ConsoleNotifier implements LibraryObserver {
    @Override
    public void onEvent(LibraryEvent e) {
        System.out.println("  notify " + e.memberId() + ": " + e.type() + " (" + e.detail() + ")");
    }
}

final class Books {
    private Books() {}

    static Predicate<Book> titleContains(String text) {
        return b -> b.title().toLowerCase().contains(text.toLowerCase());
    }

    static Predicate<Book> byAuthor(String author) {
        return b -> b.authors().stream().anyMatch(a -> a.equalsIgnoreCase(author));
    }

    static Predicate<Book> inSubject(String subject) {
        return b -> b.subjects().contains(subject);
    }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Library service: borrow, return, reserve',
          code: `class Library {
    private static final BigDecimal FINE_BLOCK = new BigDecimal("10.00");

    /** Everything about one title: its copies and the FIFO hold queue. Guarded by its own monitor. */
    private static final class Inventory {
        final Book book;
        final List<BookCopy> copies = new ArrayList<>();
        final Deque<Reservation> holds = new ArrayDeque<>();

        Inventory(Book book) { this.book = book; }
    }

    private final Map<String, Inventory> inventories = new ConcurrentHashMap<>();
    private final Map<String, Member> members = new ConcurrentHashMap<>();
    private final Map<String, Loan> loansByBarcode = new ConcurrentHashMap<>();
    private final Set<String> barcodes = ConcurrentHashMap.newKeySet();
    private final List<LibraryObserver> observers = new CopyOnWriteArrayList<>();
    private final FineStrategy fineStrategy;
    private final Supplier<LocalDate> clock;
    private final AtomicInteger loanSeq = new AtomicInteger(); // shared by all titles

    Library(FineStrategy fineStrategy, Supplier<LocalDate> clock) {
        this.fineStrategy = fineStrategy;
        this.clock = clock;
    }

    void subscribe(LibraryObserver o) { observers.add(o); }
    void addMember(Member m) { members.put(m.id(), m); }

    void addBook(Book book) { inventories.putIfAbsent(book.isbn(), new Inventory(book)); }

    void addCopy(String isbn, String barcode) {
        Inventory inv = inventory(isbn);
        if (!barcodes.add(barcode)) throw new IllegalArgumentException("Duplicate barcode " + barcode);
        LibraryEvent event;
        synchronized (inv) {
            BookCopy copy = new BookCopy(barcode, isbn);
            inv.copies.add(copy);
            event = handOff(inv, copy); // a new copy may satisfy a waiting reservation
        }
        publish(event);
    }

    List<Book> search(Predicate<Book> criteria) {
        List<Book> result = new ArrayList<>();
        for (Inventory inv : inventories.values()) {
            if (criteria.test(inv.book)) result.add(inv.book);
        }
        return result;
    }

    Loan borrow(String memberId, String isbn) {
        Member member = member(memberId);
        Inventory inv = inventory(isbn);
        if (member.fines().compareTo(FINE_BLOCK) > 0) {
            throw new IllegalStateException(member.name() + " has unpaid fines of " + member.fines());
        }
        if (!member.tryTakeSlot()) {
            throw new IllegalStateException(member.name() + " reached the loan limit");
        }
        boolean success = false;
        try {
            synchronized (inv) {
                BookCopy copy = findCopyFor(inv, memberId);
                if (copy == null) {
                    throw new IllegalStateException("No copy of '" + inv.book.title() + "' available; reserve it");
                }
                inv.holds.removeIf(r -> r.memberId().equals(memberId)); // fulfils their reservation, if any
                copy.markLoaned();
                LocalDate today = clock.get();
                Loan loan = new Loan("L" + loanSeq.incrementAndGet(), copy, member, today, today.plusDays(member.type().loanDays));
                loansByBarcode.put(copy.barcode(), loan);
                success = true;
                return loan;
            }
        } finally {
            if (!success) member.releaseSlot(); // never leak a slot on failure
        }
    }

    BigDecimal giveBack(String barcode) {
        Loan loan = loansByBarcode.remove(barcode); // atomic: exactly one caller wins
        if (loan == null) throw new IllegalArgumentException("Copy is not on loan: " + barcode);
        BigDecimal fine = fineStrategy.fine(loan.dueOn(), clock.get(), loan.member().type());
        if (fine.signum() > 0) loan.member().addFine(fine);
        loan.member().releaseSlot();

        Inventory inv = inventory(loan.copy().isbn());
        LibraryEvent event;
        synchronized (inv) {
            event = handOff(inv, loan.copy());
        }
        publish(event); // outside the lock
        return fine;
    }

    void reserve(String memberId, String isbn) {
        Member member = member(memberId);
        Inventory inv = inventory(isbn);
        synchronized (inv) {
            for (BookCopy c : inv.copies) {
                if (c.status() == CopyStatus.AVAILABLE) {
                    throw new IllegalStateException("A copy is available; borrow it instead");
                }
                if (memberId.equals(c.heldFor())) {
                    throw new IllegalStateException("A copy is already held for you; borrow it");
                }
            }
            for (Reservation r : inv.holds) {
                if (r.memberId().equals(memberId)) throw new IllegalStateException("Already in the queue");
            }
            inv.holds.addLast(new Reservation(member.id(), isbn, clock.get()));
        }
    }

    void sendDueReminders() {
        LocalDate tomorrow = clock.get().plusDays(1);
        for (Loan loan : loansByBarcode.values()) {
            if (loan.dueOn().equals(tomorrow)) {
                publish(new LibraryEvent("DUE_SOON", loan.member().id(), loan.copy().barcode()));
            }
        }
    }

    // ---- helpers ----
    /** Caller holds the inventory lock. First in the queue gets the copy, else it becomes available. */
    private LibraryEvent handOff(Inventory inv, BookCopy copy) {
        Reservation next = inv.holds.pollFirst();
        if (next == null) {
            copy.markAvailable();
            return null;
        }
        copy.holdFor(next.memberId());
        return new LibraryEvent("HOLD_READY", next.memberId(), inv.book.title());
    }

    private BookCopy findCopyFor(Inventory inv, String memberId) {
        BookCopy available = null;
        for (BookCopy c : inv.copies) {
            if (c.status() == CopyStatus.ON_HOLD && memberId.equals(c.heldFor())) return c;
            if (c.status() == CopyStatus.AVAILABLE && available == null) available = c;
        }
        return available;
    }

    private void publish(LibraryEvent event) {
        if (event == null) return;
        for (LibraryObserver o : observers) {
            try {
                o.onEvent(event);
            } catch (RuntimeException e) { // the loan or return already happened; do not fail the caller
                System.err.println("observer failed: " + e);
            }
        }
    }

    private Member member(String id) {
        Member m = members.get(id);
        if (m == null) throw new IllegalArgumentException("Unknown member " + id);
        return m;
    }

    private Inventory inventory(String isbn) {
        Inventory inv = inventories.get(isbn);
        if (inv == null) throw new IllegalArgumentException("Unknown ISBN " + isbn);
        return inv;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '4. Driver (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        LocalDate[] today = { LocalDate.of(2025, 3, 1) };
        Library lib = new Library(new CappedFine(new PerDayFine(new BigDecimal("2.00")), new BigDecimal("100.00")),
                () -> today[0]);
        lib.subscribe(new ConsoleNotifier());

        lib.addBook(new Book("978-0441172719", "Dune", List.of("Frank Herbert"), Set.of("scifi")));
        lib.addBook(new Book("978-0132350884", "Clean Code", List.of("Robert C. Martin"), Set.of("software")));
        lib.addCopy("978-0441172719", "DUNE-1");
        lib.addCopy("978-0132350884", "CC-1");
        lib.addCopy("978-0132350884", "CC-2");
        for (String id : List.of("alice", "bob", "carol")) {
            lib.addMember(new Member(id, id, MemberType.STANDARD));
        }

        System.out.println("search: " + lib.search(Books.byAuthor("frank herbert")).get(0).title());
        Loan l = lib.borrow("alice", "978-0441172719");
        System.out.println("alice due " + l.dueOn());

        lib.reserve("bob", "978-0441172719");
        lib.reserve("carol", "978-0441172719");
        try {
            lib.borrow("carol", "978-0441172719");
        } catch (IllegalStateException e) {
            System.out.println("carol: " + e.getMessage());
        }

        today[0] = today[0].plusDays(20); // 6 days overdue
        System.out.println("fine " + lib.giveBack("DUNE-1"));
        try {
            lib.borrow("carol", "978-0441172719"); // copy is held for bob
        } catch (IllegalStateException e) {
            System.out.println("carol: " + e.getMessage());
        }
        Loan b = lib.borrow("bob", "978-0441172719");
        System.out.println("bob got " + b.copy().barcode());
        try {
            lib.borrow("alice", "978-0132350884");
        } catch (IllegalStateException e) {
            System.out.println("alice: " + e.getMessage());
        }
    }
}

/* Expected output:
search: Dune
alice due 2025-03-15
carol: No copy of 'Dune' available; reserve it
  notify bob: HOLD_READY (Dune)
fine 12.00
carol: No copy of 'Dune' available; reserve it
bob got DUNE-1
alice: alice has unpaid fines of 12.00
*/`
        },
        { t: 'callout', kind: 'note', title: 'Where the lock boundaries are', text: "Lending state for one title is guarded by one monitor (`Inventory`). The member's loan limit is an atomic counter, and so is the loan id sequence, because different titles' locks do not protect anything they share. Active loans are a `ConcurrentHashMap` whose `remove` makes a return happen once. We never hold an inventory lock while calling observers or while touching a second inventory." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Return with a waiting reservation: fine, hand-off, notification.',
          actors: [
            { id: 'm', label: 'Member A' },
            { id: 'lib', label: 'Library' },
            { id: 'fs', label: 'FineStrategy' },
            { id: 'inv', label: 'Inventory' },
            { id: 'obs', label: 'Observers' }
          ],
          steps: [
            { from: 'm', to: 'lib', text: 'giveBack(barcode)' },
            { from: 'lib', to: 'lib', text: 'loansByBarcode.remove(barcode)', note: 'atomic; a second return fails' },
            { from: 'lib', to: 'fs', text: 'fine(due, today, type)' },
            { from: 'fs', to: 'lib', text: '12.00', dashed: true },
            { from: 'lib', to: 'inv', text: 'synchronized: handOff(copy)', note: 'poll queue; copy becomes ON_HOLD for B' },
            { from: 'inv', to: 'lib', text: 'HOLD_READY event', dashed: true },
            { from: 'lib', to: 'obs', text: 'onEvent (after lock released)' },
            { from: 'lib', to: 'm', text: 'fine amount', dashed: true }
          ] },
        { t: 'sequence', caption: 'Borrow: limit check, then inventory-level claim.',
          actors: [
            { id: 'm', label: 'Member' },
            { id: 'lib', label: 'Library' },
            { id: 'mem', label: 'Member state' },
            { id: 'inv', label: 'Inventory' }
          ],
          steps: [
            { from: 'm', to: 'lib', text: 'borrow(memberId, isbn)' },
            { from: 'lib', to: 'mem', text: 'fines() > block threshold?', note: 'reject if so' },
            { from: 'lib', to: 'mem', text: 'tryTakeSlot()', note: 'CAS loop on loan counter' },
            { from: 'lib', to: 'inv', text: 'synchronized: findCopyFor(member)' },
            { from: 'inv', to: 'lib', text: 'held copy or available copy', dashed: true },
            { from: 'lib', to: 'inv', text: 'markLoaned, remove own reservation' },
            { from: 'lib', to: 'm', text: 'Loan(due date)', dashed: true }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['New fine rule (weekend free, premium discount, flat fee)', "New `FineStrategy` or decorator; `type` is already passed in.", '`Library`, loans, copies'],
          ['New notification channel (SMS, push)', "New class implementing `LibraryObserver`; `subscribe` it.", 'Lending code (Open/Closed)'],
          ['Renewals', "`Library.renew(barcode)`: if no queue for the title (`inv.holds.isEmpty()`), create a new `Loan` with a later due date. Policy limits as a `RenewalPolicy` interface.", 'Model, fines'],
          ['Hold expiry (pick up within 3 days)', "Store `heldUntil` on `BookCopy`; a scheduled sweeper calls `handOff` again for expired holds and notifies the member of the expiry.", 'Borrow/return flows'],
          ['New media types (DVD, e-book)', "Introduce `Item` as the supertype of `Book`; e-books have unlimited copies so a `LendingPolicy` per item type decides availability.", 'Strategies, observers'],
          ['New member type (student, staff)', "Add enum constant with limits.", 'Everything else'],
          ['Lost copy', "Add `markLost()`; return flow charges a replacement fee through the fine strategy and the copy leaves circulation.", 'Queue logic'],
          ['Search at scale', "Replace the linear scan with inverted indexes (title token to ISBN set) behind the same `search` method; at scale use a search engine, see [[search-engines]].", 'Callers of `search`']
        ] }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Last copy borrowed twice', "Two members check `status == AVAILABLE` on the same copy and both mark it loaned.", "The check and the `markLoaned` happen under the title's `Inventory` monitor, so they are one atomic step."],
          ['Member exceeds loan limit', "A member with two loans borrows two different titles at the same time; each check sees 2 of 3.", "`tryTakeSlot()` is a compare-and-set loop on an `AtomicInteger`; only one wins the third slot. The slot is released if the borrow fails (try/finally)."],
          ['Copy given to the wrong person', "A return puts the copy on the shelf; a stranger borrows it in the instant before the first reserver does.", "`handOff` runs under the same lock as the return and sets `ON_HOLD` for the first in the queue; `findCopyFor` only gives a held copy to its member."],
          ['Shared counter under per-title locks', "`++loanSeq` inside an inventory monitor looks protected, but two titles hold two different monitors, so both can read the same number.", "Use an `AtomicInteger`: data shared across titles needs its own protection."],
          ['Double return', "Two threads (a double click, two desks) return the same barcode: double fine, slot decremented twice.", "`ConcurrentHashMap.remove(barcode)` returns the loan to one caller only. (A very late duplicate, after the copy has been lent again, would need the loan id in the request.)"],
          ['Slow observer blocks lending', "An observer sends email while the inventory lock is held; every borrow for that title waits.", "Events are created inside the lock but published after it is released, so two events may arrive out of order. An observer's exception is caught so it cannot fail a completed return."],
          ['Queue order violated', "Two reservations arrive simultaneously.", "`holds.addLast` is inside the inventory lock; the lock defines the order."]
        ] },
        { t: 'p', text: "**Granularity.** One lock per title keeps unrelated titles independent. A single library-wide lock is simpler but makes a popular title's slow path block everyone. A lock per copy is too fine: the hand-off has to look at the whole queue and all copies of the title, so the unit of consistency is the title. Cross-title invariants (the member limit) use an atomic counter rather than nested locks, which avoids lock-ordering problems entirely. If the library were backed by a database, the same ideas become a transaction with `SELECT ... FOR UPDATE` on the inventory row, or an optimistic version column on each copy (see [[transactions-acid]])." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. How would you implement due-date reminders reliably?' },
        { t: 'p', text: "A scheduled job (once a day) queries loans due tomorrow and publishes `DUE_SOON` events; observers deliver them. Making it idempotent matters: store `reminderSentOn` on the loan, or use an idempotency key (loanId + date), so a re-run does not email twice. In a distributed setting the job runs on a scheduler with a lock ([[distributed-locks]]) so exactly one instance fires." },
        { t: 'h', text: '2. How do you stop one person hoarding reservations?' },
        { t: 'p', text: "Cap active reservations per member in the member type (like loan limits), reject duplicates for the same title, and expire holds that are not picked up so the copy moves to the next person." },
        { t: 'h', text: '3. How would you design search for a million books?' },
        { t: 'p', text: "Keep `Book` metadata in a database and index title/author/subject in a search engine with an inverted index and prefix support. The `Library.search` signature stays; the implementation delegates. See [[search-engines]]. Cache popular queries." },
        { t: 'h', text: '4. Why is money a BigDecimal and why compare with signum()?' },
        { t: 'p', text: "Binary floating point cannot represent 0.10 exactly, so sums drift. `BigDecimal` is exact decimal (when built from a string); compare with `compareTo`/`signum`, never `equals` (which treats 2.0 and 2.00 as different)." },
        { t: 'h', text: '5. Make it distributed: many branches sharing one catalog.' },
        { t: 'p', text: "The catalog (metadata) is read-heavy and replicates well. Copies and loans belong to a branch, so shard by branch and keep each branch's inventory consistent locally with a database transaction. Cross-branch holds ('any branch') become a saga or an asynchronous transfer request ([[saga-pattern]]); users see 'in transit' as a copy status." },
        { t: 'h', text: '6. What if an interviewer says a Book can have different editions?' },
        { t: 'p', text: "Add a `Work` (abstract creation) above `Book` (edition, ISBN) above `BookCopy`. Holds can be placed at Work or Edition level via a policy. This is the same split, applied one level up: metadata that many things share is separate from the thing that is lent." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Modelling', 'Book has status and borrower.', 'Book vs BookCopy vs Loan vs Reservation, with a reason for each; queue on the title.'],
          ['Patterns', 'Names Observer and Strategy but forces them everywhere.', 'Strategy for fines, Observer for events, predicates for search, with the rejected alternative named.'],
          ['Edge cases', 'Borrow and return only.', 'Limits, fines blocking, reserve when copy available, hold hand-off, double return, hold expiry, lost items.'],
          ['Concurrency', "'Synchronize the borrow method'.", 'Lock per title, atomic slot counter for cross-title limit, publish events outside locks, atomic loan removal.'],
          ['Money', 'double.', 'BigDecimal, decorator for caps.'],
          ['Testability', 'LocalDate.now().', 'Injected clock, observers verified with a fake.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'Titles and copies are separate: a per-title inventory owns copies and a FIFO hold queue and is the lock unit. Borrowing checks fines and takes a slot atomically, then claims a copy under the title lock; returning hands the copy to the first reserver. Fines are a strategy with decorators, notifications are observers published after releasing locks.'" }
      ]
    }
  ],
  takeaways: [
    "Separate the catalog entry (Book, by ISBN) from the lendable object (BookCopy, by barcode); status and borrower live on the copy.",
    "Put the reservation queue per title and hand a returned copy to the first waiting member under the same lock as the return.",
    "Fines are a Strategy (with Decorators for caps); notifications are Observers so lending never knows about email.",
    "Use enums with data (MemberType limits) instead of subclasses when only numbers differ.",
    "The unit of consistency is the title: one monitor per inventory; cross-title limits use an atomic counter.",
    "Create events inside the lock, publish them after releasing it.",
    "Money is BigDecimal; compare with compareTo or signum."
  ],
  interviewQuestions: [
    { q: 'Design a library management system. What are the core entities and why?', level: 'SDE-2', hint: 'Book versus BookCopy is the key insight.',
      answer: ['Book (ISBN metadata), BookCopy (barcode, status), Member (type, fines, limit), Loan, Reservation.', 'Reservation queue per title; loans per copy.', 'FineStrategy and LibraryObserver as extension points.', 'State the out-of-scope items.'] },
    { q: 'Two members try to borrow the last copy simultaneously. What happens in your design?', level: 'SDE-2', hint: 'Check-then-act under the inventory lock.',
      answer: ['Both threads call borrow; the copy lookup and markLoaned happen under the title Inventory monitor.', 'First wins; second finds no copy and gets an error suggesting a reservation.', 'The loser releases its member slot in a finally block.', 'Different titles do not block each other.'] },
    { q: 'How do you guarantee that a reserved copy goes to the first person waiting?', level: 'SDE-2', hint: 'Hand-off inside the return operation.',
      answer: ['On return, under the inventory lock, poll the FIFO queue.', 'If someone is waiting, mark the copy ON_HOLD for that member rather than AVAILABLE.', 'findCopyFor gives a held copy only to its member.', 'Publish HOLD_READY after the lock is released.', 'An unclaimed hold blocks the copy (the member may be at their limit or fined), so add a hold expiry that passes it to the next person; the reference code does not include it.'] },
    { q: 'How would you add a new fine policy and a new notification channel?', level: 'SDE-2', hint: 'Open/Closed with interfaces.',
      answer: ['Implement FineStrategy (or wrap with a decorator) and inject it.', 'Implement LibraryObserver and subscribe it.', 'No change to Library borrow/return code.', 'Mention testing with fakes.'] }
  ],
  quiz: [
    { q: 'The library owns three copies of the same title. Where should the "available/on loan" status live?',
      options: ['On BookCopy, because status is per physical item', 'On Book, as a boolean', 'On Member, as a list of borrowed ISBNs', 'On Library, as a map from title to boolean'], answer: 0,
      explain: 'Status belongs to the physical item. A boolean on Book cannot represent two copies in different states. Tracking only on Member loses which copy is available, and a title-level boolean breaks with multiple copies.' },
    { q: 'A member with limit 3 and 2 current loans borrows two different titles at the same time on two threads. How do you stop a fourth?',
      options: ['Synchronize each inventory separately', 'An atomic counter with compare-and-set on the member (tryTakeSlot)', 'Check the count at the start of borrow and trust it', 'Use volatile on the loan count'], answer: 1,
      explain: 'The two titles use different inventory locks, so title locks cannot protect a cross-title invariant. A check-then-act on a plain or volatile int races. A CAS loop makes the limit check and increment one atomic step.' },
    { q: 'Why publish LibraryEvents after leaving the synchronized block?',
      options: ['Observers need the lock to read the event', 'Events are not immutable', 'It guarantees events arrive sorted', 'A slow observer would otherwise block every borrow and return for that title'], answer: 3,
      explain: 'Calling foreign code while holding a lock risks long waits and even deadlocks if the observer calls back into the library. Build the event under the lock, send it outside. Ordering is not guaranteed by this choice and observers do not need the lock.' },
    { q: 'You compute fines with double and a rate of 0.10 per day for 3 days across thousands of loans. What is the concern?',
      options: ['Doubles are too slow', 'Binary floating-point cannot represent 0.10 exactly, so sums drift and rounding bugs appear', 'Doubles overflow at 100', 'Nothing; doubles are fine for money'], answer: 1,
      explain: 'Decimal fractions like 0.10 have no exact binary representation, so totals accumulate error. BigDecimal or integer minor units keep arithmetic exact. Speed and overflow are not the issue.' },
    { q: 'Where does the reservation queue belong?',
      options: ['On each Member as a list of titles they want', 'On each BookCopy', 'Per title (the inventory), because a member wants any copy of that title', 'In the Loan'], answer: 2,
      explain: 'The queue expresses demand for a title, independent of which copy returns first. Per-copy queues would force members to wait for a specific copy and break fairness. A member-side list loses the global FIFO order.' },
    { q: 'A returned copy is marked AVAILABLE first, then the code checks the hold queue in a second step outside the lock. What goes wrong?',
      options: ['Nothing, the steps are cheap', 'A different member can borrow it between the two steps, skipping the queue', 'The fine is charged twice', 'The loan count drifts'], answer: 1,
      explain: 'The window between AVAILABLE and the hand-off lets a stranger take the copy, violating FIFO fairness. Hand-off must be part of the same critical section as the return, which sets ON_HOLD directly.' }
  ],
  flashcards: [
    { front: 'Book vs BookCopy: why both?', back: 'Book is shared catalog metadata (ISBN). BookCopy is the physical lendable item with a barcode and its own status. Status on Book cannot model several copies.' },
    { front: 'Where does the hold queue live and why?', back: 'Per title in the inventory: a member wants any copy, and a single FIFO queue keeps fairness whichever copy returns first.' },
    { front: 'How is the cross-title loan limit enforced safely?', back: 'An AtomicInteger slot counter on Member with a compare-and-set loop (tryTakeSlot), released in finally if the borrow fails.' },
    { front: 'Which patterns appear in this design?', back: 'Strategy (fines) with a Decorator (cap), Observer (notifications), predicates for composable search, enum-with-data for member types.' },
    { front: 'Why create events inside the lock but publish outside?', back: 'Observers are foreign code; calling them under a lock risks blocking everyone or deadlocking. Hand-off decisions still need the lock.' },
    { front: 'How do you make a return happen exactly once?', back: 'ConcurrentHashMap.remove(barcode) on the active-loans map returns the loan to only one caller.' },
    { front: 'Why BigDecimal and compareTo for fines?', back: 'Exact decimal arithmetic; equals() treats 2.0 and 2.00 as different, so compare with compareTo or signum.' }
  ],
  resources: [
    { title: 'Observer pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring Guru', why: 'Clear explanation of publishers and subscribers, matching how the library notifies without knowing the channels.', free: true },
    { title: 'BigDecimal (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', type: 'docs', author: 'Oracle', why: 'Why compareTo differs from equals and how scale and rounding work for money.', free: true },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', type: 'docs', author: 'Oracle', why: 'Documents the atomic remove and putIfAbsent operations used for loans and inventories.', free: true }
  ],
  sources: [
    { title: 'Java Language Specification 17, chapter 17 (Threads and Locks)', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'A monitor only excludes threads that lock the same object, so state shared across titles needs its own protection.' },
    { title: 'Java SE 17 API: AtomicInteger', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html', supports: 'compareAndSet and incrementAndGet are atomic read-modify-write operations.' },
    { title: 'Java SE 17 API: ConcurrentHashMap', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'Single-key operations such as remove and putIfAbsent are atomic.' },
    { title: 'Java SE 17 API: BigDecimal', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/math/BigDecimal.html', supports: 'equals is scale sensitive while compareTo is not; construct from strings for exact decimal values.' },
    { title: 'Oracle Java Tutorials: Primitive Data Types', url: 'https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html', supports: 'float and double should not be used for currency.' }
  ],
  checked: '2026-12-13',
  viz: []
});
