import java.time.Instant;
import java.util.List;

/** Lifecycle of an order. Allowed moves: ACCEPTED -> DISPATCHED -> DELIVERED. */
enum OrderStatus { ACCEPTED, DISPATCHED, DELIVERED }

/** How the restaurant for an order is chosen. See the brief for the exact rules and tie-breaks. */
enum SelectionPolicy { LOWEST_PRICE, HIGHEST_RATING }

/** One requested item. quantity must be at least 1. */
record OrderLine(String itemId, int quantity) { }

/**
 * An immutable snapshot of an order. totalMinor is fixed when the order is placed
 * and never changes afterwards, even if the menu changes. status is the status at
 * the moment the snapshot was returned.
 */
record Order(String id, String customerId, String restaurantId, List<OrderLine> lines,
             long totalMinor, OrderStatus status, Instant placedAt) { }

class OrderingException extends RuntimeException {
    OrderingException(String message) { super(message); }
}

/** Bad argument: blank id, non-positive quantity or price, empty order, duplicate item, bad rating... */
class InvalidRequestException extends OrderingException {
    InvalidRequestException(String message) { super(message); }
}

class UnknownRestaurantException extends OrderingException {
    UnknownRestaurantException(String message) { super(message); }
}

class UnknownOrderException extends OrderingException {
    UnknownOrderException(String message) { super(message); }
}

/** No restaurant serves every item and has spare capacity. */
class NoRestaurantAvailableException extends OrderingException {
    NoRestaurantAvailableException(String message) { super(message); }
}

/** The requested status change is not allowed from the order's current status. */
class InvalidStateException extends OrderingException {
    InvalidStateException(String message) { super(message); }
}

interface OrderingApi {
    /** Registers a restaurant with an empty menu. capacity >= 1, rating in [0.0, 5.0]. Duplicate id: InvalidRequestException. */
    void addRestaurant(String restaurantId, String name, int capacity, double rating);

    /** Adds the item to the menu or replaces its price. priceMinor >= 1. Unknown restaurant: UnknownRestaurantException. */
    void setMenuItem(String restaurantId, String itemId, long priceMinor);

    /** Removes the item from the menu. Removing an item that is not on the menu does nothing. */
    void removeMenuItem(String restaurantId, String itemId);

    /** Replaces the restaurant's rating. rating in [0.0, 5.0]. */
    void updateRating(String restaurantId, double rating);

    /** Chooses a restaurant with the given policy and creates an ACCEPTED order that occupies one unit of its capacity. */
    Order placeOrder(String customerId, List<OrderLine> lines, SelectionPolicy policy);

    /** Returns a snapshot of the order. Unknown id: UnknownOrderException. */
    Order getOrder(String orderId);

    /** ACCEPTED -> DISPATCHED. Any other current status: InvalidStateException. */
    void markDispatched(String orderId);

    /** DISPATCHED -> DELIVERED and frees one unit of the restaurant's capacity. Any other current status: InvalidStateException. */
    void markDelivered(String orderId);

    /** Number of the restaurant's orders that are ACCEPTED or DISPATCHED. */
    int activeOrders(String restaurantId);
}
