import java.time.Clock;

public class Solution {
    static FlightSystem create(Clock clock) {
        return new FlightImpl(clock);
    }
}
