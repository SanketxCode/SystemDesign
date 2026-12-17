import java.util.List;

/** The four headings. dRow and dCol are the change in row and column for one step. */
enum Direction {
    UP(-1, 0), DOWN(1, 0), LEFT(0, -1), RIGHT(0, 1);

    final int dRow, dCol;

    Direction(int dRow, int dCol) { this.dRow = dRow; this.dCol = dCol; }

    Direction opposite() {
        return switch (this) { case UP -> DOWN; case DOWN -> UP; case LEFT -> RIGHT; case RIGHT -> LEFT; };
    }
}

/** A cell. Row 0 is the top row, column 0 is the left column. */
record Point(int row, int col) {}

enum Status { RUNNING, GAME_OVER, WON }

/** The only source of randomness. next(bound) returns a value in [0, bound). Tests replace it with a script. */
interface IntSource {
    int next(int bound);
}

/** One game. Created through Solution.create. It has no clock, no keyboard and prints nothing. */
interface SnakeGame {
    /** Records the player's wish for the next tick. See the brief for the exact rule. */
    void turn(Direction d);

    /** Advances the game by one step and returns the status after the step. */
    Status tick();

    Status status();

    /** Number of foods eaten. */
    int score();

    /** The snake's cells, head first. A snapshot: changing the returned list must not change the game. */
    List<Point> snake();

    /** The cell holding the food, or null when the game is WON and no cell is free. */
    Point food();
}
