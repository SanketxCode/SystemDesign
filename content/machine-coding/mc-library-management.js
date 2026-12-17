SDH.addMachine({
  id: "mc-library-management",
  title: "Library Management: loans, reservations and fines",
  subtitle: "Copies of a title, a per-member loan limit, a FIFO reservation queue that holds returned copies, exact late fines and audit queries.",
  level: 1,
  minutes: 90,
  topic: "lld-library-management",
  language: "java",
  brief: [
    {
      t: "p",
      text: "Build the core of a small library system, in memory. The library owns **titles**, each with one or more identical physical copies. **Members** borrow a copy for a fixed period and return it. When every copy of a title is out, members can join a **reservation queue**; a returned copy is held for the first person in line. Late returns cost a fine. Staff can search the catalog and run audit queries."
    },
    {
      t: "p",
      text: "There is no payment, notification or user interface. The skill being tested is modelling: a title is not a copy, a loan is a fact with dates, and the reservation queue has to stay fair while copies come back in any order and many callers act at once."
    },
    {
      t: "h",
      text: "Constants"
    },
    {
      t: "table",
      head: [
        "Rule",
        "Value"
      ],
      rows: [
        [
          "Loan period",
          "14 days. `dueOn = borrowedOn + 14 days`."
        ],
        [
          "Loan limit per member",
          "3 active loans at the same time."
        ],
        [
          "Copies of one title per member",
          "At most 1 active loan per title."
        ],
        [
          "Fine",
          "50 minor units per late day, no cap. Money is `long` minor units."
        ]
      ]
    },
    {
      t: "h",
      text: "Operations (match Api.java exactly)"
    },
    {
      t: "code",
      lang: "java",
      code: `void addBook(String isbn, String title, String author, int copies);
void registerMember(String memberId, String name);
Loan borrow(String memberId, String isbn);
ReturnReceipt returnBook(String memberId, String isbn);
int reserve(String memberId, String isbn);                // returns 1-based queue position
List<String> reservationQueue(String isbn);

BookInfo getBook(String isbn);
List<BookInfo> searchByTitle(String text);
List<BookInfo> searchByAuthor(String text);
List<BookInfo> availableBooks();

List<String> borrowers(String isbn);                      // who has the title now
List<Loan> loansOf(String memberId);
List<Loan> overdueLoans();                                // as of today
long finesOwed(String memberId);`
    },
    {
      t: "p",
      text: "Your entry point is `Solution.create(Clock clock)`, which must return your `LibraryApi`. The tests call only that factory and the interface, so structure the classes behind it as you see fit. \"Today\" is always `LocalDate.now(clock)`; the tests move a clock they control."
    },
    {
      t: "h",
      text: "Exact rules"
    },
    {
      t: "list",
      ordered: false,
      items: [
        "**Catalog.** `addBook` creates a title with `copies` copies (at least 1). Calling it again with an existing isbn adds copies and keeps the title and author from the first call.",
        "**Available copies.** `availableCopies` is the number of copies on the shelf that are **not held** for a reserver. Copies on loan and held copies are not available. `totalCopies` counts all copies the library owns.",
        "**Borrow checks, in this order:** unknown member (`UnknownMemberException`), unknown isbn (`UnknownBookException`), member already has an active loan of the title (`AlreadyBorrowedException`), member already has 3 active loans (`LimitExceededException`), then copy availability (`NoCopyAvailableException`). A failed borrow changes nothing.",
        "**Who may take a copy.** With `k` copies of the title currently held, the first `k` members of its queue may borrow (each takes a held copy and leaves the queue). Anyone else may borrow only a copy that is available. A queued member who is not among the first `k`, and any outsider while no copy is available, gets `NoCopyAvailableException`.",
        "**Return.** `returnBook` removes the loan and returns a `ReturnReceipt`. If the title's queue has a member who does not yet have a held copy, the returned copy becomes held for the earliest such member, in queue order. Otherwise it becomes available. Adding copies with `addBook` follows the same rule for each new copy. Returning without an active loan throws `NoSuchLoanException`.",
        "**Limit and reservations.** If a member whose copy is held is at the loan limit, `borrow` throws `LimitExceededException`; the copy stays held and the reservation stays in the queue.",
        "**Reserve.** Allowed only when no copy is available (a held copy is not available). Checks, in order: unknown member, unknown isbn, member has an active loan of the title (`AlreadyBorrowedException`), member already in the queue (`AlreadyReservedException`), a copy is available (`CopyAvailableException`). The position returned is the 1-based place in the queue; members who already have a held copy still count as queue entries.",
        "**Fine.** `daysLate` = whole calendar days from `dueOn` to the return date when positive, else 0. Returning on the due date or earlier is free. `fine = 50 * daysLate`. The fine is added to the member's total when the book is returned. `finesOwed` is the sum of recorded fines only; overdue books that have not been returned yet add nothing, and fines never block borrowing.",
        "**Search.** `searchByTitle` and `searchByAuthor` are case-insensitive substring matches. `availableBooks` lists titles with `availableCopies >= 1`. All three sort by title (case-insensitive), then isbn. Blank or null search text throws `InvalidRequestException`; no match gives an empty list.",
        "**Audit.** `borrowers(isbn)` is the member ids holding a copy now, sorted ascending. `loansOf(member)` sorts by `borrowedOn`, then isbn. `overdueLoans()` lists active loans with `dueOn` strictly before today (a loan is not overdue on its due date), sorted by `dueOn`, then member id, then isbn. `reservationQueue` is oldest first.",
        "**Validation.** Blank or null isbn, title, author, member id or name, `copies < 1`, or a duplicate member id throw `InvalidRequestException`. Unknown ids in query methods throw `UnknownMemberException` or `UnknownBookException`.",
        "**Concurrency.** Any method may be called from many threads. Copies must never be over-lent, the loan limit and the one-copy-per-title rule must hold under parallel borrows, and the reservation queue must stay consistent."
      ]
    },
    {
      t: "h",
      text: "Worked sample"
    },
    {
      t: "code",
      lang: "text",
      caption: "Clock starts on 2026-03-01. Dates are yyyy-mm-dd.",
      code: `addBook i1 "Rust in Practice"   "A. Rao"  1 copy
addBook i2 "Distributed Basics" "A. Rao"  2 copies
addBook i3 "Gardening Notes"    "L. Chen" 1 copy      members: m1, m2, m3, m4

2026-03-01
  borrow(m1, i1)      => Loan(m1, i1, 2026-03-01, due 2026-03-15)
  borrow(m2, i1)      => NoCopyAvailableException
  reserve(m2, i1)     => 1          reserve(m3, i1) => 2
  borrow(m1, i1)      => AlreadyBorrowedException
  reserve(m4, i2)     => CopyAvailableException (2 copies free, just borrow)
  availableBooks()    => [Distributed Basics, Gardening Notes]
  searchByAuthor("rao") => [Distributed Basics, Rust in Practice]

2026-03-20 (19 days later)
  overdueLoans()      => [Loan(m1, i1, 2026-03-01, due 2026-03-15)]
  returnBook(m1, i1)  => ReturnReceipt(m1, i1, daysLate 5, fine 250)
  finesOwed(m1)       => 250
  getBook(i1)         => availableCopies 0   (the copy is held for m2)
  borrow(m4, i1)      => NoCopyAvailableException
  borrow(m2, i1)      => Loan due 2026-04-03; queue is now [m3]`
    },
    {
      t: "callout",
      kind: "tip",
      title: "Where the variation point is",
      text: "Fine rules change often: a daily cap, a different rate, a grace period, waivers for some members. Keep the fine calculation behind its own abstraction so a new rule is a new class and `returnBook` stays untouched."
    }
  ],
  requirements: [
    "Implement every `LibraryApi` method with the exact rules and the exception checking order in the brief.",
    "Separate the title from its physical copies: track copies per title as counts or objects, and never put loan state on the title itself.",
    "Compute due dates, overdue status and fines from the injected `Clock`, never from wall time.",
    "Compute fines with the stated rule (50 per late day, free on the due date) behind a replaceable fine abstraction.",
    "Keep the reservation queue FIFO per title and hold a returned copy for the first waiting member, so nobody can jump the queue.",
    "Enforce the loan limit of 3 and one active loan per title atomically, so parallel borrows cannot exceed either.",
    "Provide the audit queries (`borrowers`, `loansOf`, `overdueLoans`, `finesOwed`) with the stated sort orders.",
    "Throw the specified exception types and leave state unchanged when a call fails."
  ],
  bonus: [
    "Add a new fine policy (a daily cap, or a grace period of 2 days) without editing the existing policy classes or `returnBook`.",
    "Add reservation expiry: a held copy not borrowed within 3 days is released to the next member in the queue, driven by the injected clock.",
    "Add member tiers with different loan limits and loan periods (for example standard 3 loans and 14 days, premium 5 loans and 21 days) as data, not subclasses.",
    "Add `cancelReservation` that passes a held copy on to the next waiting member.",
    "Replace one global lock with a lock per title plus a safe way to enforce the per-member limit, and explain the lock ordering."
  ],
  rules: [
    "Everything in memory. No frameworks, no database, no network, no build tool: Java 17 and the standard library only.",
    "Run with the command below. `Tests.java` and the types in `Api.java` are fixed; do not edit them. Put your classes in `Solution.java` or new `.java` files in the same folder.",
    "Time box: about 90 minutes. Get all tests green first, then refactor and add your own tests or a small `main` demo.",
    "Use the injected `Clock` for every date and `long` minor units for money.",
    "Keep the code readable the way you would for a review: small classes, clear names, no unexplained magic numbers.",
    "Write your own tests or a demo `main` for the cases the provided tests do not cover (your fine policy, bonus features)."
  ],
  pitfalls: [
    "Modelling a book and its physical copy as one class with a `borrowedBy` field, which makes several copies of one title and per-title reservations awkward.",
    "Letting a returned copy go back to the shelf while people are queued, so a later arrival can borrow it ahead of the first reserver.",
    "Counting held copies as available in `availableBooks`, `availableCopies` or the reserve check.",
    "Checking the loan limit and then adding the loan in two steps, so parallel borrows of different titles push a member past 3.",
    "Off-by-one fines: charging on the due date, or counting the due date as a late day. The rule is days strictly after `dueOn`.",
    "Adding overdue-but-unreturned books to `finesOwed`, or computing days late from wall time instead of the injected clock.",
    "A fine rule hard-coded inside `returnBook`, so the next policy edits the return flow.",
    "Returning internal mutable collections from queries, so callers can reorder the reservation queue.",
    "Throwing a generic `IllegalStateException` or returning null where the brief names a specific exception."
  ],
  files: [
    {
      name: "Api.java",
      role: "starter",
      note: "Interfaces, records and exceptions the tests rely on. Compiles as given; do not edit.",
      code: `import java.time.LocalDate;
import java.util.List;

/**
 * Catalog entry for one title. totalCopies counts every physical copy the library owns.
 * availableCopies counts copies that are on the shelf and not held for a reserver.
 */
record BookInfo(String isbn, String title, String author, int totalCopies, int availableCopies) { }

/** An active loan. dueOn is borrowedOn plus 14 days. */
record Loan(String memberId, String isbn, LocalDate borrowedOn, LocalDate dueOn) { }

/** Result of returning a copy. daysLate is 0 when returned on or before the due date. */
record ReturnReceipt(String memberId, String isbn, int daysLate, long fineMinor) { }

class LibraryException extends RuntimeException {
    LibraryException(String message) { super(message); }
}

/** Blank or null argument, copies below 1, duplicate member id, blank search text. */
class InvalidRequestException extends LibraryException {
    InvalidRequestException(String message) { super(message); }
}

class UnknownMemberException extends LibraryException {
    UnknownMemberException(String message) { super(message); }
}

class UnknownBookException extends LibraryException {
    UnknownBookException(String message) { super(message); }
}

/** The member already has an active loan of this title. */
class AlreadyBorrowedException extends LibraryException {
    AlreadyBorrowedException(String message) { super(message); }
}

/** The member already has the maximum number of active loans. */
class LimitExceededException extends LibraryException {
    LimitExceededException(String message) { super(message); }
}

/** No copy is available to this member right now (all out, or the free copies are held for other reservers). */
class NoCopyAvailableException extends LibraryException {
    NoCopyAvailableException(String message) { super(message); }
}

/** A reservation was requested but a copy is available, so the member should borrow instead. */
class CopyAvailableException extends LibraryException {
    CopyAvailableException(String message) { super(message); }
}

/** The member is already in this title's reservation queue. */
class AlreadyReservedException extends LibraryException {
    AlreadyReservedException(String message) { super(message); }
}

/** The member has no active loan of this title. */
class NoSuchLoanException extends LibraryException {
    NoSuchLoanException(String message) { super(message); }
}

interface LibraryApi {
    /** Adds a title with the given number of copies (>= 1). If the isbn already exists the copies are added and the original title and author are kept. */
    void addBook(String isbn, String title, String author, int copies);

    /** Registers a member. Duplicate id: InvalidRequestException. */
    void registerMember(String memberId, String name);

    /** Borrows one copy of the title for the member and returns the loan. */
    Loan borrow(String memberId, String isbn);

    /** Returns the member's copy of the title, records any fine, and passes the copy to the first waiting reserver if there is one. */
    ReturnReceipt returnBook(String memberId, String isbn);

    /** Joins the title's reservation queue and returns the 1-based position. Only allowed when no copy is available. */
    int reserve(String memberId, String isbn);

    /** Member ids in reservation order, first in line first. Empty when nobody waits. */
    List<String> reservationQueue(String isbn);

    BookInfo getBook(String isbn);

    /** Case-insensitive substring match on the title, sorted by title (case-insensitive) then isbn. Blank text: InvalidRequestException. */
    List<BookInfo> searchByTitle(String text);

    /** Case-insensitive substring match on the author, same ordering as searchByTitle. */
    List<BookInfo> searchByAuthor(String text);

    /** Titles with at least one available copy, same ordering as searchByTitle. */
    List<BookInfo> availableBooks();

    /** Member ids that currently hold a copy of the title, sorted ascending. */
    List<String> borrowers(String isbn);

    /** The member's active loans sorted by borrowedOn, then isbn. */
    List<Loan> loansOf(String memberId);

    /** Active loans whose due date is before today, sorted by dueOn, then memberId, then isbn. */
    List<Loan> overdueLoans();

    /** Total of the fines recorded at returns for this member, in minor units. */
    long finesOwed(String memberId);
}
`
    },
    {
      name: "Solution.java",
      role: "starter",
      note: "The only file the tests call into. Replace the stub in create() with your implementation; add classes here or in new files.",
      code: `import java.time.Clock;

/** Edit this file (and add your own classes in new files if you like). Tests only call Solution.create. */
class Solution {
    static LibraryApi create(Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
`
    },
    {
      name: "Tests.java",
      role: "tests",
      note: "Self-checking tests with concurrency cases and a controllable clock. Prints PASS/FAIL per case and a final RESULT line. Do not edit.",
      code: `import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Self-checking tests. Do not edit. Run: javac -d out *.java && java -cp out Tests */
public class Tests {
    static final AtomicInteger total = new AtomicInteger(), passed = new AtomicInteger();

    /** A clock the tests can move forward. Day 0 is 2026-03-01. */
    static class TestClock extends Clock {
        private volatile Instant now = Instant.parse("2026-03-01T09:00:00Z");
        void advanceDays(long days) { now = now.plusSeconds(days * 86_400); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    static void test(String name, Runnable body) {
        total.incrementAndGet();
        try {
            body.run();
            passed.incrementAndGet();
            System.out.println("PASS " + name);
        } catch (Throwable t) {
            String why = t.getMessage() != null ? t.getMessage() : t.toString();
            if (!(t instanceof AssertionError)) why = t.getClass().getSimpleName() + ": " + why;
            System.out.println("FAIL " + name + ": " + why);
        }
    }

    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    static void expectThrows(Class<? extends Throwable> type, Runnable body) {
        try {
            body.run();
        } catch (Throwable t) {
            if (type.isInstance(t)) return;
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t);
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    static final LocalDate D0 = LocalDate.of(2026, 3, 1);

    static LibraryApi lib(TestClock clock) { return Solution.create(clock); }

    static LibraryApi lib(TestClock clock, String... memberIds) {
        LibraryApi l = Solution.create(clock);
        for (String id : memberIds) l.registerMember(id, "Member " + id);
        return l;
    }

    static List<String> isbns(List<BookInfo> infos) {
        List<String> out = new ArrayList<>();
        for (BookInfo b : infos) out.add(b.isbn());
        return out;
    }

    /** The worked sample from the brief. */
    static LibraryApi sample(TestClock clock) {
        LibraryApi l = lib(clock, "m1", "m2", "m3", "m4");
        l.addBook("i1", "Rust in Practice", "A. Rao", 1);
        l.addBook("i2", "Distributed Basics", "A. Rao", 2);
        l.addBook("i3", "Gardening Notes", "L. Chen", 1);
        return l;
    }

    static <T> List<T> parallel(int n, java.util.function.IntFunction<Callable<T>> factory) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                Callable<T> task = factory.apply(i);
                futures.add(pool.submit(() -> { ready.countDown(); go.await(); return task.call(); }));
            }
            check(ready.await(10, TimeUnit.SECONDS), "workers did not start");
            go.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> f : futures) results.add(f.get(10, TimeUnit.SECONDS));
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    /** Returns "ok" on success or the exception class name, so a test can count outcomes. */
    static String outcome(Runnable r) {
        try { r.run(); return "ok"; } catch (LibraryException e) { return e.getClass().getSimpleName(); }
    }

    static long countOf(List<String> results, String what) { return results.stream().filter(what::equals).count(); }

    public static void main(String[] args) {
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: tests still running after 90 s (deadlock or endless loop?)");
            System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
            System.exit(1);
        });
        watchdog.setDaemon(true);
        watchdog.start();

        test("catalog: addBook and getBook report copies", () -> {
            LibraryApi l = lib(new TestClock());
            l.addBook("i1", "Rust in Practice", "A. Rao", 3);
            BookInfo b = l.getBook("i1");
            check(b.equals(new BookInfo("i1", "Rust in Practice", "A. Rao", 3, 3)), "got " + b);
        });

        test("catalog: adding an existing isbn adds copies and keeps the first title and author", () -> {
            LibraryApi l = lib(new TestClock());
            l.addBook("i1", "Rust in Practice", "A. Rao", 1);
            l.addBook("i1", "Other Title", "Other Author", 2);
            check(l.getBook("i1").equals(new BookInfo("i1", "Rust in Practice", "A. Rao", 3, 3)), "got " + l.getBook("i1"));
        });

        test("search by title: case-insensitive substring, sorted by title then isbn", () -> {
            LibraryApi l = lib(new TestClock());
            l.addBook("i3", "Gardening Notes", "L. Chen", 1);
            l.addBook("i1", "rust in Practice", "A. Rao", 1);
            l.addBook("i2", "Distributed Basics", "A. Rao", 1);
            l.addBook("i5", "Advanced Rust", "Z. Kim", 1);
            l.addBook("i4", "Advanced Rust", "Y. Lee", 1);
            check(isbns(l.searchByTitle("RUST")).equals(List.of("i4", "i5", "i1")), "RUST gave " + isbns(l.searchByTitle("RUST")));
            check(isbns(l.searchByTitle("ing")).equals(List.of("i3")), "'ing' should match only Gardening Notes");
            check(isbns(l.searchByTitle("zzz")).isEmpty(), "no match gives an empty list");
        });

        test("search by author: case-insensitive substring", () -> {
            LibraryApi l = sample(new TestClock());
            check(isbns(l.searchByAuthor("rao")).equals(List.of("i2", "i1")), "got " + isbns(l.searchByAuthor("rao")));
            check(isbns(l.searchByAuthor("L. CH")).equals(List.of("i3")), "got " + isbns(l.searchByAuthor("L. CH")));
        });

        test("search with blank text throws InvalidRequestException", () -> {
            LibraryApi l = sample(new TestClock());
            expectThrows(InvalidRequestException.class, () -> l.searchByTitle(""));
            expectThrows(InvalidRequestException.class, () -> l.searchByTitle("  "));
            expectThrows(InvalidRequestException.class, () -> l.searchByAuthor(null));
        });

        test("availableBooks lists titles with a free copy and tracks borrowing", () -> {
            LibraryApi l = sample(new TestClock());
            check(isbns(l.availableBooks()).equals(List.of("i2", "i3", "i1")), "all three at first, got " + isbns(l.availableBooks()));
            l.borrow("m1", "i1");
            check(isbns(l.availableBooks()).equals(List.of("i2", "i3")), "i1 has no free copy");
            l.borrow("m1", "i2");
            check(l.getBook("i2").availableCopies() == 1 && isbns(l.availableBooks()).contains("i2"), "i2 still has one free copy");
        });

        test("borrow returns a loan due 14 days after today", () -> {
            TestClock c = new TestClock();
            LibraryApi l = sample(c);
            c.advanceDays(10);
            Loan loan = l.borrow("m1", "i2");
            check(loan.equals(new Loan("m1", "i2", D0.plusDays(10), D0.plusDays(24))), "got " + loan);
            check(l.getBook("i2").availableCopies() == 1, "one copy left");
            check(l.loansOf("m1").equals(List.of(loan)), "loansOf should list the loan");
        });

        test("a member cannot borrow a second copy of the same title", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i2");
            expectThrows(AlreadyBorrowedException.class, () -> l.borrow("m1", "i2"));
            check(l.getBook("i2").availableCopies() == 1, "failed borrow must not take a copy");
            l.borrow("m2", "i2");
        });

        test("loan limit is 3: the 3rd borrow works, the 4th throws, a return makes room", () -> {
            LibraryApi l = lib(new TestClock(), "m1");
            for (int i = 1; i <= 4; i++) l.addBook("b" + i, "Title " + i, "Author", 2);
            l.borrow("m1", "b1"); l.borrow("m1", "b2"); l.borrow("m1", "b3");
            expectThrows(LimitExceededException.class, () -> l.borrow("m1", "b4"));
            check(l.getBook("b4").availableCopies() == 2, "failed borrow must not take a copy");
            l.returnBook("m1", "b2");
            l.borrow("m1", "b4");
            check(l.loansOf("m1").size() == 3, "3 active loans");
        });

        test("borrow throws NoCopyAvailableException when every copy is out", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i1");
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m2", "i1"));
        });

        test("borrowers lists member ids sorted, and shrinks on return", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m3", "i2");
            l.borrow("m1", "i2");
            check(l.borrowers("i2").equals(List.of("m1", "m3")), "got " + l.borrowers("i2"));
            l.returnBook("m3", "i2");
            check(l.borrowers("i2").equals(List.of("m1")), "got " + l.borrowers("i2"));
            check(l.borrowers("i3").isEmpty(), "nobody has i3");
        });

        test("loansOf sorts by borrowedOn then isbn", () -> {
            TestClock c = new TestClock();
            LibraryApi l = sample(c);
            l.borrow("m1", "i3");
            l.borrow("m1", "i1");
            c.advanceDays(2);
            l.borrow("m1", "i2");
            List<Loan> loans = l.loansOf("m1");
            check(loans.stream().map(Loan::isbn).toList().equals(List.of("i1", "i3", "i2")), "got " + loans);
            check(l.loansOf("m2").isEmpty(), "m2 has no loans");
        });

        test("fine is 50 per started late day; due date itself and earlier are free", () -> {
            for (int[] row : new int[][] { {-3, 0}, {0, 0}, {1, 50}, {2, 100}, {10, 500}, {40, 2000} }) {
                TestClock c = new TestClock();
                LibraryApi l = lib(c, "m1");
                l.addBook("i1", "T", "A", 1);
                l.borrow("m1", "i1");
                c.advanceDays(14 + row[0]);
                ReturnReceipt r = l.returnBook("m1", "i1");
                int late = Math.max(0, row[0]);
                check(r.equals(new ReturnReceipt("m1", "i1", late, row[1])), "returned " + row[0] + " days after due: " + r);
                check(l.finesOwed("m1") == row[1], "finesOwed " + l.finesOwed("m1") + " expected " + row[1]);
            }
        });

        test("fines add up per member across returns", () -> {
            TestClock c = new TestClock();
            LibraryApi l = lib(c, "m1", "m2");
            l.addBook("i1", "T1", "A", 2);
            l.addBook("i2", "T2", "A", 2);
            check(l.finesOwed("m1") == 0, "a new member owes nothing");
            l.borrow("m1", "i1"); l.borrow("m1", "i2"); l.borrow("m2", "i1");
            c.advanceDays(16);
            l.returnBook("m1", "i1");
            c.advanceDays(3);
            l.returnBook("m1", "i2");
            check(l.finesOwed("m1") == 2 * 50 + 5 * 50, "m1 owes 350, got " + l.finesOwed("m1"));
            check(l.finesOwed("m2") == 0, "m2 has not returned anything");
        });

        test("returning without a loan throws NoSuchLoanException", () -> {
            LibraryApi l = sample(new TestClock());
            expectThrows(NoSuchLoanException.class, () -> l.returnBook("m1", "i1"));
            l.borrow("m1", "i1");
            l.returnBook("m1", "i1");
            expectThrows(NoSuchLoanException.class, () -> l.returnBook("m1", "i1"));
            expectThrows(NoSuchLoanException.class, () -> l.returnBook("m2", "i1"));
            check(l.getBook("i1").availableCopies() == 1, "failed returns must not add copies");
        });

        test("reserve: only when no copy is available, positions are 1-based, no duplicates", () -> {
            LibraryApi l = sample(new TestClock());
            expectThrows(CopyAvailableException.class, () -> l.reserve("m2", "i1"));
            l.borrow("m1", "i1");
            check(l.reserve("m2", "i1") == 1, "first reserver is position 1");
            check(l.reserve("m3", "i1") == 2, "second reserver is position 2");
            expectThrows(AlreadyReservedException.class, () -> l.reserve("m2", "i1"));
            expectThrows(AlreadyBorrowedException.class, () -> l.reserve("m1", "i1"));
            check(l.reservationQueue("i1").equals(List.of("m2", "m3")), "queue " + l.reservationQueue("i1"));
            check(l.reservationQueue("i3").isEmpty(), "no queue on i3");
        });

        test("a returned copy is held for the first reserver (FIFO)", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i1");
            l.reserve("m2", "i1");
            l.reserve("m3", "i1");
            l.returnBook("m1", "i1");
            check(l.getBook("i1").availableCopies() == 0, "the held copy is not available");
            check(!isbns(l.availableBooks()).contains("i1"), "held copy must not show in availableBooks");
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m4", "i1"));
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m3", "i1"));
            l.borrow("m2", "i1");
            check(l.reservationQueue("i1").equals(List.of("m3")), "m2 left the queue, got " + l.reservationQueue("i1"));
            l.returnBook("m2", "i1");
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m4", "i1"));
            l.borrow("m3", "i1");
            check(l.reservationQueue("i1").isEmpty(), "queue empty");
            l.returnBook("m3", "i1");
            check(l.getBook("i1").availableCopies() == 1, "with nobody waiting the copy is available again");
            l.borrow("m4", "i1");
        });

        test("two returned copies are held for the first two reservers", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i2");
            l.borrow("m4", "i2");
            l.reserve("m2", "i2");
            l.reserve("m3", "i2");
            l.returnBook("m1", "i2");
            l.returnBook("m4", "i2");
            check(l.getBook("i2").availableCopies() == 0, "both copies are held");
            l.borrow("m3", "i2");
            l.borrow("m2", "i2");
            check(l.reservationQueue("i2").isEmpty(), "queue empty");
            check(l.borrowers("i2").equals(List.of("m2", "m3")), "borrowers " + l.borrowers("i2"));
        });

        test("a reserver can join while another member holds a copy for them in front", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i1");
            l.reserve("m2", "i1");
            l.returnBook("m1", "i1");
            check(l.reserve("m3", "i1") == 2, "a held copy does not count as available, m3 queues behind m2");
            l.borrow("m2", "i1");
            check(l.reservationQueue("i1").equals(List.of("m3")), "queue " + l.reservationQueue("i1"));
        });

        test("copies added to a title with waiting reservers go to them first", () -> {
            LibraryApi l = sample(new TestClock());
            l.borrow("m1", "i1");
            l.reserve("m2", "i1");
            l.reserve("m3", "i1");
            l.addBook("i1", "Rust in Practice", "A. Rao", 3);
            BookInfo b = l.getBook("i1");
            check(b.totalCopies() == 4 && b.availableCopies() == 1, "4 copies, 2 held, 1 on loan, 1 free; got " + b);
            l.borrow("m4", "i1");
            check(l.getBook("i1").availableCopies() == 0, "m4 took the last free copy");
            l.borrow("m3", "i1");
            l.borrow("m2", "i1");
            check(l.reservationQueue("i1").isEmpty(), "both reservers got their held copies");
        });

        test("a held copy stays held when the reserver is at the loan limit", () -> {
            LibraryApi l = lib(new TestClock(), "m1", "m2");
            l.addBook("i1", "Held", "A", 1);
            for (int i = 2; i <= 4; i++) l.addBook("b" + i, "Title " + i, "A", 1);
            l.borrow("m1", "i1");
            l.borrow("m2", "b2"); l.borrow("m2", "b3"); l.borrow("m2", "b4");
            l.reserve("m2", "i1");
            l.returnBook("m1", "i1");
            expectThrows(LimitExceededException.class, () -> l.borrow("m2", "i1"));
            check(l.reservationQueue("i1").equals(List.of("m2")), "reservation must be kept");
            check(l.getBook("i1").availableCopies() == 0, "copy is still held");
            l.returnBook("m2", "b4");
            l.borrow("m2", "i1");
            check(l.reservationQueue("i1").isEmpty(), "reservation consumed");
        });

        test("overdue list: due date itself is not overdue; sorted; empties after return", () -> {
            TestClock c = new TestClock();
            LibraryApi l = sample(c);
            l.borrow("m2", "i3");       // day 0, due day 14
            c.advanceDays(1);
            l.borrow("m1", "i1");       // day 1, due day 15
            l.borrow("m1", "i2");       // day 1, due day 15
            c.advanceDays(13);          // day 14
            check(l.overdueLoans().isEmpty(), "nothing is overdue on the due date itself");
            c.advanceDays(1);           // day 15
            List<Loan> o = l.overdueLoans();
            check(o.size() == 1 && o.get(0).equals(new Loan("m2", "i3", D0, D0.plusDays(14))), "day 15: " + o);
            c.advanceDays(1);           // day 16
            o = l.overdueLoans();
            check(o.size() == 3, "day 16: three overdue, got " + o);
            check(o.get(0).memberId().equals("m2") && o.get(1).isbn().equals("i1") && o.get(2).isbn().equals("i2"),
                    "sorted by due date, then member, then isbn: " + o);
            l.returnBook("m2", "i3");
            check(l.overdueLoans().size() == 2, "returned loan leaves the list");
        });

        test("unknown member or book throws the specific exception", () -> {
            LibraryApi l = sample(new TestClock());
            expectThrows(UnknownMemberException.class, () -> l.borrow("ghost", "i1"));
            expectThrows(UnknownBookException.class, () -> l.borrow("m1", "nope"));
            expectThrows(UnknownMemberException.class, () -> l.returnBook("ghost", "i1"));
            expectThrows(UnknownBookException.class, () -> l.returnBook("m1", "nope"));
            expectThrows(UnknownMemberException.class, () -> l.reserve("ghost", "i1"));
            expectThrows(UnknownBookException.class, () -> l.reserve("m1", "nope"));
            expectThrows(UnknownBookException.class, () -> l.getBook("nope"));
            expectThrows(UnknownBookException.class, () -> l.borrowers("nope"));
            expectThrows(UnknownBookException.class, () -> l.reservationQueue("nope"));
            expectThrows(UnknownMemberException.class, () -> l.loansOf("ghost"));
            expectThrows(UnknownMemberException.class, () -> l.finesOwed("ghost"));
        });

        test("invalid arguments throw InvalidRequestException", () -> {
            LibraryApi l = sample(new TestClock());
            expectThrows(InvalidRequestException.class, () -> l.addBook("x", "T", "A", 0));
            expectThrows(InvalidRequestException.class, () -> l.addBook("x", "T", "A", -1));
            expectThrows(InvalidRequestException.class, () -> l.addBook("", "T", "A", 1));
            expectThrows(InvalidRequestException.class, () -> l.addBook("x", " ", "A", 1));
            expectThrows(InvalidRequestException.class, () -> l.addBook("x", "T", null, 1));
            expectThrows(InvalidRequestException.class, () -> l.registerMember("m1", "Again"));
            expectThrows(InvalidRequestException.class, () -> l.registerMember(" ", "Nobody"));
            expectThrows(UnknownBookException.class, () -> l.getBook("x"));
        });

        test("worked sample from the brief", () -> {
            TestClock c = new TestClock();
            LibraryApi l = sample(c);
            check(l.borrow("m1", "i1").dueOn().equals(D0.plusDays(14)), "m1 borrows i1, due 03-15");
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m2", "i1"));
            check(l.reserve("m2", "i1") == 1 && l.reserve("m3", "i1") == 2, "positions 1 and 2");
            expectThrows(AlreadyBorrowedException.class, () -> l.borrow("m1", "i1"));
            expectThrows(CopyAvailableException.class, () -> l.reserve("m4", "i2"));
            check(isbns(l.availableBooks()).equals(List.of("i2", "i3")), "available: i2, i3");
            check(isbns(l.searchByAuthor("rao")).equals(List.of("i2", "i1")), "rao: i2, i1");
            c.advanceDays(19);
            check(l.overdueLoans().equals(List.of(new Loan("m1", "i1", D0, D0.plusDays(14)))), "m1 is overdue on 03-20");
            ReturnReceipt r = l.returnBook("m1", "i1");
            check(r.daysLate() == 5 && r.fineMinor() == 250, "5 days late, fine 250, got " + r);
            check(l.finesOwed("m1") == 250, "m1 owes 250");
            check(l.getBook("i1").availableCopies() == 0, "copy held for m2");
            expectThrows(NoCopyAvailableException.class, () -> l.borrow("m4", "i1"));
            check(l.borrow("m2", "i1").dueOn().equals(LocalDate.of(2026, 4, 3)), "m2 due 04-03");
            check(l.reservationQueue("i1").equals(List.of("m3")), "m3 still waits");
        });

        test("concurrent borrows never hand out more copies than exist", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    LibraryApi l = lib(new TestClock());
                    l.addBook("i1", "T", "A", 3);
                    for (int i = 0; i < 25; i++) l.registerMember("m" + i, "M");
                    List<String> res = parallel(25, i -> () -> outcome(() -> l.borrow("m" + i, "i1")));
                    check(countOf(res, "ok") == 3, "round " + round + ": exactly 3 borrows may succeed, got " + countOf(res, "ok"));
                    check(countOf(res, "NoCopyAvailableException") == 22, "the other 22 must fail with NoCopyAvailableException: " + res);
                    check(l.borrowers("i1").size() == 3 && l.getBook("i1").availableCopies() == 0, "3 borrowers, 0 available");
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent borrows by one member respect the loan limit", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    LibraryApi l = lib(new TestClock(), "m1");
                    for (int i = 0; i < 10; i++) l.addBook("b" + i, "Title " + i, "A", 1);
                    List<String> res = parallel(10, i -> () -> outcome(() -> l.borrow("m1", "b" + i)));
                    check(countOf(res, "ok") == 3, "round " + round + ": exactly 3 may succeed, got " + countOf(res, "ok"));
                    check(countOf(res, "LimitExceededException") == 7, "the rest must fail with LimitExceededException: " + res);
                    check(l.loansOf("m1").size() == 3, "3 active loans");
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent borrows of one title by one member give a single loan", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    LibraryApi l = lib(new TestClock(), "m1");
                    l.addBook("i1", "T", "A", 5);
                    List<String> res = parallel(8, i -> () -> outcome(() -> l.borrow("m1", "i1")));
                    check(countOf(res, "ok") == 1, "round " + round + ": exactly 1 may succeed, got " + countOf(res, "ok"));
                    check(countOf(res, "AlreadyBorrowedException") == 7, "the rest must fail with AlreadyBorrowedException: " + res);
                    check(l.getBook("i1").availableCopies() == 4, "4 copies must remain");
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent reservations get distinct positions and a FIFO queue", () -> {
            for (int round = 0; round < 20; round++) {
                try {
                    LibraryApi l = lib(new TestClock(), "holder");
                    l.addBook("i1", "T", "A", 1);
                    l.borrow("holder", "i1");
                    for (int i = 0; i < 12; i++) l.registerMember("m" + i, "M");
                    List<Integer> pos = parallel(12, i -> () -> l.reserve("m" + i, "i1"));
                    Set<Integer> distinct = new HashSet<>(pos);
                    check(distinct.size() == 12 && distinct.containsAll(List.of(1, 12)), "positions must be 1..12 without repeats, got " + pos);
                    List<String> queue = l.reservationQueue("i1");
                    check(queue.size() == 12, "queue size " + queue.size());
                    for (int i = 0; i < 12; i++) check(queue.indexOf("m" + i) + 1 == pos.get(i), "returned position must match queue order for m" + i);
                    l.returnBook("holder", "i1");
                    expectThrows(NoCopyAvailableException.class, () -> l.borrow("holder", "i1"));
                    l.borrow(queue.get(0), "i1");
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        test("concurrent borrow and return keep copy counts consistent", () -> {
            for (int round = 0; round < 10; round++) {
                try {
                    LibraryApi l = lib(new TestClock());
                    l.addBook("i1", "T", "A", 2);
                    for (int i = 0; i < 6; i++) l.registerMember("m" + i, "M");
                    AtomicInteger bad = new AtomicInteger(), done = new AtomicInteger();
                    parallel(6, i -> () -> {
                        for (int k = 0; k < 100; k++) {
                            try {
                                l.borrow("m" + i, "i1");
                                done.incrementAndGet();
                                if (l.borrowers("i1").size() > 2) bad.incrementAndGet();
                                l.returnBook("m" + i, "i1");
                            } catch (NoCopyAvailableException e) {
                                Thread.yield();
                            }
                        }
                        return null;
                    });
                    check(bad.get() == 0, "round " + round + ": more than 2 borrowers at once " + bad.get() + " times");
                    check(done.get() > 0, "no borrow ever succeeded");
                    check(l.getBook("i1").availableCopies() == 2 && l.borrowers("i1").isEmpty(), "everything returned: 2 available, got " + l.getBook("i1"));
                } catch (Exception e) { throw new RuntimeException(e); }
            }
        });

        System.out.println("RESULT passed=" + passed.get() + " total=" + total.get());
        System.exit(passed.get() == total.get() ? 0 : 1);
    }
}
`
    }
  ],
  run: "javac -d out *.java && java -cp out Tests",
  rubric: [
    {
      id: "core",
      label: "Core flows are correct",
      points: 25,
      full: "Borrow, return, reserve, the hold-for-first-reserver rule, fines and the worked sample all pass the provided tests, and the checks in borrow and reserve happen in the order the brief gives."
    },
    {
      id: "model",
      label: "Entity modelling and invariants",
      points: 15,
      full: "Titles, copies, loans and queue entries are distinct concepts; available versus held versus on-loan counts always add up; failed calls leave no partial change."
    },
    {
      id: "concurrency",
      label: "Concurrency safety",
      points: 20,
      full: "The last copy, the 3-loan limit, the one-copy-per-title rule and queue positions are all atomic, the lock scope is justified, and no lock is held while calling anything the library does not own."
    },
    {
      id: "extensibility",
      label: "Extensibility of fines",
      points: 15,
      full: "Fines go through an interface; a new policy is added without editing the existing policy or the return flow, and the wiring point (factory or constructor) is obvious."
    },
    {
      id: "errors",
      label: "Error handling",
      points: 10,
      full: "Each failure uses the specified exception type with a clear message, validation precedes mutation, and queries return copies or immutable views."
    },
    {
      id: "quality",
      label: "Code quality and naming",
      points: 8,
      full: "Small cohesive classes, immutable values for loans and receipts, date arithmetic done once in one place, and names that read like the brief."
    },
    {
      id: "tests",
      label: "Own tests or demo",
      points: 5,
      full: "Extra tests or a demo `main` cover the candidate's own fine policy or bonus features plus at least one reservation edge case."
    },
    {
      id: "bonus",
      label: "Bonus items",
      points: 2,
      full: "At least one bonus item (new fine policy, reservation expiry, tiers, cancellation) is implemented cleanly without breaking the provided tests."
    }
  ],
  checked: "2026-12-15"
});
