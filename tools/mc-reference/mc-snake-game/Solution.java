import java.util.*;

/** Reference solution: deque for order, set for O(1) membership, one lock per game. */
final class Solution {
    private Solution() {}

    static SnakeGame create(int rows, int cols, IntSource foodSource) {
        if (rows < 1 || cols < 4) throw new IllegalArgumentException("board must be at least 1 x 4");
        return new ClassicGame(rows, cols, foodSource);
    }
}

class ClassicGame implements SnakeGame {
    private final int rows, cols;
    private final IntSource source;
    private final Deque<Point> body = new ArrayDeque<>();   // head first
    private final Set<Point> occupied = new HashSet<>();
    private Direction heading = Direction.RIGHT;
    private Direction pending;
    private int score;
    private Point food;
    private Status status = Status.RUNNING;

    ClassicGame(int rows, int cols, IntSource source) {
        this.rows = rows; this.cols = cols; this.source = source;
        for (int c = 2; c >= 0; c--) { Point p = new Point(rows / 2, c); body.addLast(p); occupied.add(p); }
        food = placeFood();
    }

    public synchronized void turn(Direction d) {
        if (status != Status.RUNNING || d == heading.opposite()) return;
        pending = d;
    }

    public synchronized Status tick() {
        if (status != Status.RUNNING) return status;
        Direction next = pending != null ? pending : heading;
        Point head = body.peekFirst();
        Point to = new Point(head.row() + next.dRow, head.col() + next.dCol);
        if (to.row() < 0 || to.row() >= rows || to.col() < 0 || to.col() >= cols) { pending = null; heading = next; return status = Status.GAME_OVER; }
        boolean eating = to.equals(food);
        boolean entersTail = to.equals(body.peekLast());
        if (occupied.contains(to) && !(entersTail && !eating)) { pending = null; heading = next; return status = Status.GAME_OVER; }
        heading = next; pending = null;
        if (!eating) occupied.remove(body.removeLast());
        body.addFirst(to);
        occupied.add(to);
        if (eating) {
            score++;
            food = placeFood();
            if (food == null) status = Status.WON;
        }
        return status;
    }

    private Point placeFood() {
        int free = rows * cols - occupied.size();
        if (free == 0) return null;
        int k = source.next(free);
        for (int r = 0; r < rows; r++)
            for (int c = 0; c < cols; c++) {
                Point p = new Point(r, c);
                if (!occupied.contains(p) && k-- == 0) return p;
            }
        throw new IllegalStateException("source returned an index outside the free cells");
    }

    public synchronized Status status() { return status; }
    public synchronized int score() { return score; }
    public synchronized List<Point> snake() { return List.copyOf(body); }
    public synchronized Point food() { return food; }
}
