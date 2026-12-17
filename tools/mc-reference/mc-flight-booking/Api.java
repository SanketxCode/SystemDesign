import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Base type of every domain failure. Unchecked so callers are not forced to declare it. */
class BookingException extends RuntimeException {
    public BookingException(String message) { super(message); }
}

/** Unknown flight or booking id. */
class NotFoundException extends BookingException {
    public NotFoundException(String message) { super(message); }
}

/** Fewer free seats than requested. */
class SoldOutException extends BookingException {
    public SoldOutException(String message) { super(message); }
}

/** The hold is expired, was never created, or is otherwise no longer valid for confirmation. */
class HoldExpiredException extends BookingException {
    public HoldExpiredException(String message) { super(message); }
}

/**
 * A scheduled flight. price is per seat in minor units. meals are the meal options offered
 * on board, for example "veg" and "nonveg". All times are on one shared timeline (no time zones).
 */
record Flight(String id, String airline, String source, String destination,
              LocalDateTime departure, LocalDateTime arrival, long price, int seats, Set<String> meals) {}

/**
 * Search filters, combined with AND. A null field means "do not filter on this".
 * meal: the flight must offer that meal. airline: the flight must be operated by that airline.
 * maxPrice: the flight's price must be less than or equal to this value.
 */
record SearchFilter(String meal, String airline, Long maxPrice) {
    static SearchFilter none() { return new SearchFilter(null, null, null); }
}

/** An ordered list of flights, each starting where the previous one ended. */
record Itinerary(List<Flight> legs) {
    public long totalPrice() { return legs.stream().mapToLong(Flight::price).sum(); }
    public int hops() { return legs.size(); }
}

/** Seats held for a user until expiresAt. */
record Hold(String id, String flightId, String userId, int seats, LocalDateTime expiresAt) {}

/** A confirmed purchase. paid = flight price x seats at the time of confirmation. */
record Booking(String id, String flightId, String userId, int seats, long paid) {}

/** The whole public surface the tests use. All amounts are long minor units. */
interface FlightSystem {
    /** Admin. See the brief for the validation rules (IllegalArgumentException). */
    void addFlight(Flight flight);

    /** Direct flights from source to destination matching the filter, cheapest first. */
    List<Flight> searchDirect(String source, String destination, SearchFilter filter);

    /** Itinerary with the lowest total price, or empty if none exists. */
    Optional<Itinerary> cheapest(String source, String destination, SearchFilter filter, Duration minLayover);

    /** Itinerary with the fewest flights; among those, the lowest total price. Empty if none exists. */
    Optional<Itinerary> fewestHops(String source, String destination, SearchFilter filter, Duration minLayover);

    /** Free seats right now: capacity minus confirmed seats minus seats in active holds. */
    int availableSeats(String flightId);

    /** Reserves seats for ttl. Throws SoldOutException if not enough are free. */
    Hold hold(String flightId, String userId, int seats, Duration ttl);

    /** Turns an active hold into a booking. Throws HoldExpiredException if it is no longer active. */
    Booking confirm(String holdId);

    /** Cancels a booking, frees its seats and returns the refund in minor units. */
    long cancel(String bookingId);
}
