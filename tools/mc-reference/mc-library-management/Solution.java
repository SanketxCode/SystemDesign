import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/** Reference solution. One lock guards all state; each operation is short and in-memory. */
class Solution {
    static LibraryApi create(Clock clock) { return new LibraryService(clock, new PerDayFine(50)); }
}

/** Strategy: how a late return is priced. */
interface FinePolicy {
    long fineFor(int daysLate);
}

class PerDayFine implements FinePolicy {
    private final long perDayMinor;
    PerDayFine(long perDayMinor) { this.perDayMinor = perDayMinor; }
    @Override public long fineFor(int daysLate) { return daysLate <= 0 ? 0 : daysLate * perDayMinor; }
}

class Title {
    final String isbn, title, author;
    int total;
    int onShelf;       // copies not on loan; includes copies held for reservers
    int held;          // copies held for the first `held` members of the queue
    final List<String> queue = new ArrayList<>();
    final TreeSet<String> borrowers = new TreeSet<>();

    Title(String isbn, String title, String author) { this.isbn = isbn; this.title = title; this.author = author; }

    int available() { return onShelf - held; }

    /** A copy arrives on the shelf (new copy or return): hold it for the next waiting reserver if any. */
    void copyArrives() {
        onShelf++;
        if (queue.size() > held) held++;
    }

    BookInfo info() { return new BookInfo(isbn, title, author, total, available()); }
}

class Member {
    final String id, name;
    final Map<String, Loan> loans = new HashMap<>();
    long fines;
    Member(String id, String name) { this.id = id; this.name = name; }
}

class LibraryService implements LibraryApi {
    static final int MAX_LOANS = 3;
    static final int LOAN_DAYS = 14;

    private final Clock clock;
    private final FinePolicy finePolicy;
    private final Map<String, Title> titles = new HashMap<>();
    private final Map<String, Member> members = new HashMap<>();

    LibraryService(Clock clock, FinePolicy finePolicy) { this.clock = clock; this.finePolicy = finePolicy; }

    private static void text(String s, String what) {
        if (s == null || s.isBlank()) throw new InvalidRequestException(what + " must not be blank");
    }

    private Member member(String id) {
        Member m = id == null ? null : members.get(id);
        if (m == null) throw new UnknownMemberException("unknown member: " + id);
        return m;
    }

    private Title title(String isbn) {
        Title t = isbn == null ? null : titles.get(isbn);
        if (t == null) throw new UnknownBookException("unknown book: " + isbn);
        return t;
    }

    private static final Comparator<BookInfo> BY_TITLE =
            Comparator.comparing(BookInfo::title, String.CASE_INSENSITIVE_ORDER).thenComparing(BookInfo::isbn);

    @Override public synchronized void addBook(String isbn, String title, String author, int copies) {
        text(isbn, "isbn"); text(title, "title"); text(author, "author");
        if (copies < 1) throw new InvalidRequestException("copies must be >= 1");
        Title t = titles.computeIfAbsent(isbn, k -> new Title(isbn, title, author));
        for (int i = 0; i < copies; i++) { t.total++; t.copyArrives(); }
    }

    @Override public synchronized void registerMember(String memberId, String name) {
        text(memberId, "memberId"); text(name, "name");
        if (members.containsKey(memberId)) throw new InvalidRequestException("duplicate member: " + memberId);
        members.put(memberId, new Member(memberId, name));
    }

    @Override public synchronized Loan borrow(String memberId, String isbn) {
        Member m = member(memberId);
        Title t = title(isbn);
        if (m.loans.containsKey(isbn)) throw new AlreadyBorrowedException(memberId + " already has " + isbn);
        if (m.loans.size() >= MAX_LOANS) throw new LimitExceededException(memberId + " is at the loan limit");
        int pos = t.queue.indexOf(memberId);
        if (pos >= 0 && pos < t.held) {          // a copy is held for this member
            t.queue.remove(pos);
            t.held--;
        } else if (t.available() > 0) {
            // by the queue invariant nobody is waiting without a held copy when available() > 0
        } else {
            throw new NoCopyAvailableException("no copy of " + isbn + " is available to " + memberId);
        }
        t.onShelf--;
        LocalDate today = LocalDate.now(clock);
        Loan loan = new Loan(memberId, isbn, today, today.plusDays(LOAN_DAYS));
        m.loans.put(isbn, loan);
        t.borrowers.add(memberId);
        return loan;
    }

    @Override public synchronized ReturnReceipt returnBook(String memberId, String isbn) {
        Member m = member(memberId);
        Title t = title(isbn);
        Loan loan = m.loans.remove(isbn);
        if (loan == null) throw new NoSuchLoanException(memberId + " has no loan of " + isbn);
        t.borrowers.remove(memberId);
        long late = ChronoUnit.DAYS.between(loan.dueOn(), LocalDate.now(clock));
        int daysLate = (int) Math.max(0, late);
        long fine = finePolicy.fineFor(daysLate);
        m.fines += fine;
        t.copyArrives();
        return new ReturnReceipt(memberId, isbn, daysLate, fine);
    }

    @Override public synchronized int reserve(String memberId, String isbn) {
        Member m = member(memberId);
        Title t = title(isbn);
        if (m.loans.containsKey(isbn)) throw new AlreadyBorrowedException(memberId + " already has " + isbn);
        if (t.queue.contains(memberId)) throw new AlreadyReservedException(memberId + " already waits for " + isbn);
        if (t.available() > 0) throw new CopyAvailableException("a copy of " + isbn + " is available, borrow it");
        t.queue.add(memberId);
        return t.queue.size();
    }

    @Override public synchronized List<String> reservationQueue(String isbn) { return List.copyOf(title(isbn).queue); }

    @Override public synchronized BookInfo getBook(String isbn) { return title(isbn).info(); }

    private List<BookInfo> search(java.util.function.Predicate<Title> p) {
        List<BookInfo> out = new ArrayList<>();
        for (Title t : titles.values()) if (p.test(t)) out.add(t.info());
        out.sort(BY_TITLE);
        return out;
    }

    @Override public synchronized List<BookInfo> searchByTitle(String q) {
        text(q, "search text");
        String needle = q.toLowerCase();
        return search(t -> t.title.toLowerCase().contains(needle));
    }

    @Override public synchronized List<BookInfo> searchByAuthor(String q) {
        text(q, "search text");
        String needle = q.toLowerCase();
        return search(t -> t.author.toLowerCase().contains(needle));
    }

    @Override public synchronized List<BookInfo> availableBooks() { return search(t -> t.available() > 0); }

    @Override public synchronized List<String> borrowers(String isbn) { return List.copyOf(title(isbn).borrowers); }

    @Override public synchronized List<Loan> loansOf(String memberId) {
        List<Loan> out = new ArrayList<>(member(memberId).loans.values());
        out.sort(Comparator.comparing(Loan::borrowedOn).thenComparing(Loan::isbn));
        return out;
    }

    @Override public synchronized List<Loan> overdueLoans() {
        LocalDate today = LocalDate.now(clock);
        List<Loan> out = new ArrayList<>();
        for (Member m : members.values()) for (Loan l : m.loans.values()) if (l.dueOn().isBefore(today)) out.add(l);
        out.sort(Comparator.comparing(Loan::dueOn).thenComparing(Loan::memberId).thenComparing(Loan::isbn));
        return out;
    }

    @Override public synchronized long finesOwed(String memberId) { return member(memberId).fines; }
}
