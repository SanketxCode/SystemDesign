import java.time.LocalDate;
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
