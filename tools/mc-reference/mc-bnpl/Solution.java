import java.time.Clock;

public class Solution {
    static BnplSystem create(Clock clock) {
        return new BnplImpl(clock);
    }
}
