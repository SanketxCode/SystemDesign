SDH.addMachine({
  id: "mc-snake-game",
  title: "Snake game engine",
  subtitle: "A deterministic, tick-driven Snake model: exact moves, growth, collisions and scripted food, with no clock and no keyboard.",
  level: 1,
  minutes: 75,
  topic: "lld-snake-game",
  language: "java",
  brief: [
    {
      t: "p",
      text: "You are writing the rules engine of the classic Snake game. There is no screen, no keyboard and no timer: a caller (a game loop in a real product, the tests here) presses keys with `turn(direction)` and advances the game one step at a time with `tick()`. Everything is deterministic, because the only random choice, where the next food appears, comes from an injected `IntSource`."
    },
    {
      t: "p",
      text: "`Api.java` holds the types: `Direction`, `Point`, `Status`, `IntSource` and the interface `SnakeGame`. You write the class behind `SnakeGame` and return it from `Solution.create`. The tests call only those."
    },
    { t: "h", text: "Operations" },
    {
      t: "table",
      head: ["Method", "Behaviour"],
      rows: [
        [
          "`Solution.create(int rows, int cols, IntSource foodSource)`",
          "New game on a `rows` x `cols` board. `rows < 1` or `cols < 4` throws `IllegalArgumentException`, before the source is used."
        ],
        ["`void turn(Direction d)`", "Records the wish for the next tick (rule below)."],
        ["`Status tick()`", "Advances one step and returns the status afterwards."],
        ["`Status status()`", "`RUNNING`, `GAME_OVER` or `WON`."],
        ["`int score()`", "Number of foods eaten."],
        [
          "`List<Point> snake()`",
          "The snake cells, **head first**. A snapshot: changing the returned list, or a later tick, must not affect it."
        ],
        ["`Point food()`", "The food cell, or `null` when the board is full."]
      ],
      caption: "Cells are Point(row, col). Row 0 is the top row, column 0 the left column. UP is row - 1, DOWN is row + 1, LEFT is col - 1, RIGHT is col + 1."
    },
    { t: "h", text: "Start state" },
    {
      t: "list",
      ordered: false,
      items: [
        "The snake has length 3, lies in row `rows / 2` (integer division), and its cells head first are `(rows/2, 2)`, `(rows/2, 1)`, `(rows/2, 0)`. It is heading `RIGHT`. Score 0, status `RUNNING`.",
        "One food is placed as described under Food. The source is called exactly once during `create`."
      ]
    },
    { t: "h", text: "Turning" },
    {
      t: "list",
      ordered: false,
      items: [
        "The **heading** is the direction of the most recent move (`RIGHT` before the first tick).",
        "`turn(d)` is checked **immediately against the heading**. If `d` is the opposite of the heading the whole call is ignored: nothing is recorded and the game is not over. Otherwise `d` becomes the **pending turn**, replacing any earlier pending turn.",
        "`tick()` applies the pending turn (it becomes the heading) and clears it. With no pending turn the snake keeps its heading.",
        "So with heading `RIGHT`, `turn(UP)` then `turn(LEFT)` leaves `UP` pending (`LEFT` is ignored), while `turn(UP)` then `turn(DOWN)` leaves `DOWN` pending (`DOWN` is not the opposite of `RIGHT`). Turning to the current heading is harmless."
      ]
    },
    { t: "h", text: "One tick, in order" },
    {
      t: "list",
      ordered: true,
      items: [
        "If the status is not `RUNNING`, return it and change nothing.",
        "Apply the pending turn. The next head cell is the head plus the heading.",
        "If the next head is outside the board, the status becomes `GAME_OVER`. Walls are fatal (no wrap-around in the core).",
        "The snake is **eating** when the next head is the food cell. If it is not eating, the tail cell is vacated this tick, so the head **may enter the cell the tail is leaving**. If the next head is on any other snake cell the status becomes `GAME_OVER`.",
        "On `GAME_OVER` the snake, score and food stay exactly as they were before the tick. Otherwise the head is added; when not eating the tail is removed (length unchanged).",
        "When eating, the tail stays (the snake grows by exactly one), `score` increases by one, and new food is placed. If no free cell is left the status becomes `WON` and `food()` returns `null`."
      ]
    },
    { t: "h", text: "Food" },
    {
      t: "list",
      ordered: false,
      items: [
        "The **free cells** are the cells not occupied by the snake, listed in row-major order: row 0 from column 0 upward, then row 1, and so on.",
        "To place food the game calls `foodSource.next(freeCount)` **once** and puts the food on the free cell with that index (0-based). The tests script these indexes to put food at exact cells.",
        "Food is placed once in `create` and once after each time food is eaten, using the free cells **after** the move (the new head included, and the tail kept). If there are no free cells the source is **not** called and the game is `WON`.",
        "The source is never called at any other time."
      ]
    },
    { t: "h", text: "End of the game" },
    {
      t: "list",
      ordered: false,
      items: [
        "`GAME_OVER` and `WON` are final. Afterwards `tick()` returns the status, `turn` has no effect, and the source is not called.",
        "The board is full when the snake covers every cell: the tick that eats the last food gives `WON`."
      ]
    },
    { t: "h", text: "Worked sample" },
    {
      t: "code",
      lang: "text",
      caption: "5 rows x 8 cols. Legend: H head, o body, * food, . empty. The scripted source returns 16, then 5.",
      code: `create(5, 8, source)
  free cells = 40 - 3 = 37, source.next(37) -> 16
  index 16 = row 0 (8) + row 1 (8) + the first free cell of row 2 after (2,0),(2,1),(2,2) -> (2,3)
  snake = [(2,2),(2,1),(2,0)]   food = (2,3)   score 0
        ........
        ........
        ooH*....
        ........
        ........

tick()                      eats the food at (2,3)
  tail stays, length 4, score 1
  free cells = 40 - 4 = 36, source.next(36) -> 5, which is (0,5)
  snake = [(2,3),(2,2),(2,1),(2,0)]   food = (0,5)   returns RUNNING
        .....*..
        ........
        oooH....
        ........
        ........

turn(UP); tick()            snake = [(1,3),(2,3),(2,2),(2,1)]
turn(DOWN); tick()          DOWN reverses the heading UP: ignored, the snake keeps going up
  snake = [(0,3),(1,3),(2,3),(2,2)]
        ...H.*..
        ...o....
        ..oo....
        ........
        ........

tick()                      next head (-1,3) is off the board: returns GAME_OVER
  snake is still [(0,3),(1,3),(2,3),(2,2)], score 1
tick()                      returns GAME_OVER again, nothing changes`
    },
    {
      t: "callout",
      kind: "tip",
      title: "Test your own scenarios",
      text: "The shipped tests script the source with a helper that turns a target cell into the right index. Do the same in your own tests: pick a cell, compute its free-cell index, and assert the exact snake cells after each tick."
    }
  ],
  requirements: [
    "Create the game with the exact start state: length 3 in row `rows / 2`, heading `RIGHT`, score 0, status `RUNNING`, and reject boards with `rows < 1` or `cols < 4`.",
    "Implement `turn` as specified: checked against the heading in force, an opposite direction ignored, the last accepted turn before a tick wins.",
    "Implement `tick` in the order given: move the head, treat the board edge as fatal, remove the tail unless eating, and allow the head into the cell the tail is vacating.",
    "Eating adds exactly one segment and one point, and places new food on a free cell chosen by `foodSource.next(freeCount)` in row-major order; food never appears on the snake.",
    "Report `GAME_OVER` on a wall hit or a self hit, leaving the snake, score and food unchanged on the fatal tick, and make the game inert afterwards.",
    "Report `WON` when the snake fills the board: `food()` is `null` and the source is not called again.",
    "Each tick costs O(1) time apart from food placement; collision checks must not scan the whole body.",
    "`snake()` returns a snapshot, and `turn` may be called from another thread while `tick` runs without corrupting the state."
  ],
  bonus: [
    "Wrap-around boundary mode (a swappable boundary rule): leaving one side re-enters on the opposite side. Use `Math.floorMod`, not `%`.",
    "Different food kinds with their own points and growth (for example a golden food worth 3 points and 2 segments), chosen through a factory fed by the same injected source.",
    "Speed levels: a policy that maps the score to a tick length for the game loop, kept out of the model.",
    "Buffered input of at most two pending turns, each validated against the heading in force when it is applied, one applied per tick.",
    "Food placement in O(1) expected time on a mostly empty board (random retry) with a fallback scan when the board is crowded, still using the index protocol in tests.",
    "A small game loop class (input supplier, renderer, sleeper) that runs a scripted game without real time."
  ],
  rules: [
    "In memory only, Java 17, standard library only, no frameworks, no real clock, no threads sleeping in the model, no printing from the model.",
    "Edit `Solution.java` and add your own files; keep `Api.java` and `Tests.java` as shipped.",
    "Run with `javac -d out *.java && java -cp out Tests`. All cases must pass before you score yourself.",
    "Write your own `main` or extra tests, at least for the bonus items you add.",
    "Keep the code readable: small methods, named constants, an invariant you can state for the body storage.",
    "Time box: 75 minutes. Stop and score yourself when the clock runs out."
  ],
  pitfalls: [
    "Testing for collision before removing the tail, so the snake dies when it follows its own tail; or removing the tail even when eating, so growth does nothing.",
    "Validating a turn against the previous pending turn instead of the heading in force, which lets up then left reverse the snake into its neck.",
    "Storing the body only as a list and scanning it for every collision check; or keeping a deque and a set that drift apart on one of the exit paths (wall, bite, win).",
    "Mutating the snake before discovering the fatal move, so a game-over tick leaves a moved or shortened snake.",
    "Calling the source more or fewer times than the rules say, choosing the cell by row then column instead of one free-cell index, or letting food land on the snake.",
    "Forgetting the win case: the board is full, `food()` still returns a cell, or the source is called with a bound of 0.",
    "Returning the live internal collection from `snake()`, or reading and writing state from two threads without a lock.",
    "Hard-coding wall behaviour, sizes and a new class per rule so a wrap-around mode needs edits in `tick`."
  ],
  files: [
    {
      name: "Api.java",
      role: "starter",
      note: "Direction, Point, Status, IntSource and the SnakeGame interface. Compiles as given. Do not edit; the comments are part of the spec.",
      code: `import java.util.List;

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
`
    },
    {
      name: "Solution.java",
      role: "starter",
      note: "Stub factory. Replace the TODO body with your implementation and add your own classes here or in new files.",
      code: `/** The only file the tests call into. Return your own implementation from the factory. */
final class Solution {
    private Solution() {}

    /**
     * A new game on a rows x cols board. Throws IllegalArgumentException (before touching the source)
     * when rows < 1 or cols < 4. Every random choice must come from foodSource.
     */
    static SnakeGame create(int rows, int cols, IntSource foodSource) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }
}
`
    },
    {
      name: "Tests.java",
      role: "tests",
      note: "Self-checking tests, never edited. Scripts food positions and key presses and asserts exact cells. Includes a two-thread case with a 10 s limit per task and a 90 s watchdog.",
      code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Self-checking tests. Do not edit. They call only SnakeGame and Solution.create. */
public class Tests {
    // ---------- tiny harness ----------
    static final List<String> names = new ArrayList<>();
    static final List<Runnable> bodies = new ArrayList<>();
    static final AtomicInteger passed = new AtomicInteger();

    static void add(String name, Runnable body) { names.add(name); bodies.add(body); }

    static void check(boolean ok, String message) { if (!ok) throw new AssertionError(message); }

    static void eq(Object expected, Object actual, String what) {
        if (!Objects.equals(expected, actual)) throw new AssertionError(what + ": expected " + expected + " but got " + actual);
    }

    static void expectThrows(Class<? extends Throwable> type, Runnable body) {
        try { body.run(); }
        catch (Throwable t) {
            if (type.isInstance(t)) return;
            throw new AssertionError("expected " + type.getSimpleName() + " but got " + t.getClass().getSimpleName() + (t.getMessage() == null ? "" : " (" + t.getMessage() + ")"));
        }
        throw new AssertionError("expected " + type.getSimpleName() + " but nothing was thrown");
    }

    // ---------- scripted food source ----------
    static Point p(int r, int c) { return new Point(r, c); }

    /** Index of target among the free cells in row-major order, given the cells that are occupied at that moment. */
    static int freeIndex(int cols, Point target, Point... occupied) {
        int idx = target.row() * cols + target.col();
        for (Point o : occupied) {
            if (o.equals(target)) throw new IllegalStateException("test bug: target is occupied");
            if (o.row() * cols + o.col() < target.row() * cols + target.col()) idx--;
        }
        return idx;
    }

    /** Returns the scripted index for each placement and records every bound it was asked with. */
    static class Script implements IntSource {
        private final Deque<Integer> values = new ArrayDeque<>();
        final List<Integer> bounds = Collections.synchronizedList(new ArrayList<>());

        Script place(int cols, Point target, Point... occupied) { values.addLast(freeIndex(cols, target, occupied)); return this; }
        Script raw(int k) { values.addLast(k); return this; }

        public synchronized int next(int bound) {
            bounds.add(bound);
            Integer v = values.pollFirst();
            if (v == null) throw new AssertionError("the game asked for more food positions than the test scripted (bounds so far " + bounds + ")");
            if (v < 0 || v >= bound) throw new AssertionError("scripted index " + v + " is outside the bound " + bound + " the game passed");
            return v;
        }
    }

    static final int R = 5, C = 8;                                   // the default board for most cases
    static final Point[] START = {p(2, 2), p(2, 1), p(2, 0)};        // head first

    /** A 5 x 8 game whose first food is at the given cell. */
    static SnakeGame game(Script s, Point firstFood) {
        s.place(C, firstFood, START);
        return Solution.create(R, C, s);
    }

    static void snakeIs(SnakeGame g, Point... cells) { eq(List.of(cells), g.snake(), "snake cells (head first)"); }

    // ---------- cases ----------
    static void cases() {
        add("start state: length 3 in the middle row heading right, food from the source, score 0", () -> {
            Script s = new Script();
            SnakeGame g = game(s, p(0, 7));
            snakeIs(g, p(2, 2), p(2, 1), p(2, 0));
            eq(Status.RUNNING, g.status(), "status");
            eq(0, g.score(), "score");
            eq(p(0, 7), g.food(), "food");
            eq(List.of(37), s.bounds, "one source call with bound = free cells (40 - 3)");
        });

        add("tick moves the head one cell and keeps the length", () -> {
            SnakeGame g = game(new Script(), p(0, 7));
            eq(Status.RUNNING, g.tick(), "tick result");
            snakeIs(g, p(2, 3), p(2, 2), p(2, 1));
            g.tick();
            snakeIs(g, p(2, 4), p(2, 3), p(2, 2));
            eq(0, g.score(), "score");
            eq(p(0, 7), g.food(), "food unchanged");
        });

        add("turn changes heading and the new heading persists", () -> {
            SnakeGame g = game(new Script(), p(4, 7));
            g.turn(Direction.UP); g.tick();
            snakeIs(g, p(1, 2), p(2, 2), p(2, 1));
            g.tick();
            snakeIs(g, p(0, 2), p(1, 2), p(2, 2));
            SnakeGame h = game(new Script(), p(4, 7));
            h.turn(Direction.RIGHT); h.tick();
            snakeIs(h, p(2, 3), p(2, 2), p(2, 1));
            SnakeGame d = game(new Script(), p(0, 7));
            d.turn(Direction.DOWN); d.tick(); d.tick();
            snakeIs(d, p(4, 2), p(3, 2), p(2, 2));
        });

        add("a reverse of the current heading is ignored and is not fatal", () -> {
            SnakeGame g = game(new Script(), p(0, 7));
            g.turn(Direction.LEFT); g.tick();
            snakeIs(g, p(2, 3), p(2, 2), p(2, 1));
            eq(Status.RUNNING, g.status(), "status");
            g.turn(Direction.UP); g.tick();
            snakeIs(g, p(1, 3), p(2, 3), p(2, 2));
            g.turn(Direction.DOWN); g.tick();
            snakeIs(g, p(0, 3), p(1, 3), p(2, 3));
        });

        add("a turn is checked against the heading in force, not against an earlier pending turn", () -> {
            SnakeGame g = game(new Script(), p(4, 7));
            g.turn(Direction.UP); g.turn(Direction.LEFT);       // LEFT reverses RIGHT: the whole call is ignored
            g.tick();
            snakeIs(g, p(1, 2), p(2, 2), p(2, 1));
            g.tick();
            snakeIs(g, p(0, 2), p(1, 2), p(2, 2));
            SnakeGame h = game(new Script(), p(0, 7));
            h.turn(Direction.UP); h.turn(Direction.DOWN);       // DOWN is not a reverse of RIGHT: last accepted turn wins
            h.tick();
            snakeIs(h, p(3, 2), p(2, 2), p(2, 1));
            h.turn(Direction.LEFT);                              // heading is now DOWN, LEFT is fine
            h.tick();
            snakeIs(h, p(3, 1), p(3, 2), p(2, 2));
        });

        add("eating grows by one, scores one, and asks the source for new food among the free cells", () -> {
            Script s = new Script();
            SnakeGame g = game(s, p(2, 3));
            s.place(C, p(4, 7), p(2, 3), p(2, 2), p(2, 1), p(2, 0));
            eq(Status.RUNNING, g.tick(), "status after eating");
            snakeIs(g, p(2, 3), p(2, 2), p(2, 1), p(2, 0));
            eq(1, g.score(), "score");
            eq(p(4, 7), g.food(), "new food");
            eq(List.of(37, 36), s.bounds, "bounds: 37 free cells, then 36 with the longer snake");
            g.tick();
            snakeIs(g, p(2, 4), p(2, 3), p(2, 2), p(2, 1));
            eq(1, g.score(), "score unchanged by a plain move");
            eq(2, s.bounds.size(), "the source is not consulted when nothing was eaten");
        });

        add("food index counts free cells in row-major order, skipping the snake", () -> {
            int[][] cases = {{0, 0, 0}, {4, 1, 3}, {5, 2, 0}, {8, 2, 3}};   // k, expected row, expected col
            for (int[] c : cases) {
                Script s = new Script().raw(c[0]);
                SnakeGame g = Solution.create(3, 4, s);                  // snake on row 1, cols 2..0
                eq(p(c[1], c[2]), g.food(), "food for index " + c[0]);
                eq(List.of(9), s.bounds, "bound on a 3 x 4 board");
            }
        });

        add("each of the four walls ends the game and leaves the snake as it was", () -> {
            SnakeGame r = game(new Script(), p(0, 7));
            for (int i = 0; i < 5; i++) eq(Status.RUNNING, r.tick(), "step " + i);
            snakeIs(r, p(2, 7), p(2, 6), p(2, 5));
            eq(Status.GAME_OVER, r.tick(), "right wall");
            snakeIs(r, p(2, 7), p(2, 6), p(2, 5));

            SnakeGame t = game(new Script(), p(4, 7));
            t.turn(Direction.UP); t.tick(); t.tick();
            snakeIs(t, p(0, 2), p(1, 2), p(2, 2));
            eq(Status.GAME_OVER, t.tick(), "top wall");
            snakeIs(t, p(0, 2), p(1, 2), p(2, 2));

            SnakeGame b = game(new Script(), p(0, 7));
            b.turn(Direction.DOWN); b.tick(); b.tick();
            snakeIs(b, p(4, 2), p(3, 2), p(2, 2));
            eq(Status.GAME_OVER, b.tick(), "bottom wall");

            SnakeGame l = game(new Script(), p(4, 7));
            l.turn(Direction.UP); l.tick();
            l.turn(Direction.LEFT); l.tick(); l.tick();
            snakeIs(l, p(1, 0), p(1, 1), p(1, 2));
            eq(Status.GAME_OVER, l.tick(), "left wall");
            snakeIs(l, p(1, 0), p(1, 1), p(1, 2));
            eq(0, l.score(), "score");
        });

        add("after GAME_OVER nothing changes: ticks, turns and the food stay put", () -> {
            Script s = new Script();
            SnakeGame g = game(s, p(0, 7));
            for (int i = 0; i < 6; i++) g.tick();
            eq(Status.GAME_OVER, g.status(), "status");
            List<Point> before = g.snake();
            g.turn(Direction.UP);
            eq(Status.GAME_OVER, g.tick(), "tick after game over");
            eq(Status.GAME_OVER, g.tick(), "tick again");
            eq(before, g.snake(), "snake");
            eq(p(0, 7), g.food(), "food");
            eq(1, s.bounds.size(), "no further food requests");
        });

        add("biting its own body ends the game; the snake is left as it was before the fatal tick", () -> {
            Script s = new Script();
            s.place(8, p(3, 3), p(3, 2), p(3, 1), p(3, 0));
            s.place(8, p(3, 4), p(3, 3), p(3, 2), p(3, 1), p(3, 0));
            s.place(8, p(0, 0), p(3, 4), p(3, 3), p(3, 2), p(3, 1), p(3, 0));
            SnakeGame g = Solution.create(6, 8, s);                  // snake on row 3
            eq(p(3, 3), g.food(), "first food");
            g.tick(); g.tick();
            snakeIs(g, p(3, 4), p(3, 3), p(3, 2), p(3, 1), p(3, 0));
            eq(2, g.score(), "score");
            g.turn(Direction.UP); g.tick();
            snakeIs(g, p(2, 4), p(3, 4), p(3, 3), p(3, 2), p(3, 1));
            g.turn(Direction.LEFT); g.tick();
            snakeIs(g, p(2, 3), p(2, 4), p(3, 4), p(3, 3), p(3, 2));
            g.turn(Direction.DOWN);
            eq(Status.GAME_OVER, g.tick(), "head into (3,3), which is body and not the tail");
            snakeIs(g, p(2, 3), p(2, 4), p(3, 4), p(3, 3), p(3, 2));
            eq(2, g.score(), "score kept");
        });

        add("the head may enter the cell the tail is leaving when the snake is not eating", () -> {
            Script s = new Script();
            s.place(6, p(1, 3), p(1, 2), p(1, 1), p(1, 0));
            s.place(6, p(2, 5), p(1, 3), p(1, 2), p(1, 1), p(1, 0));
            SnakeGame g = Solution.create(3, 6, s);
            g.tick();
            snakeIs(g, p(1, 3), p(1, 2), p(1, 1), p(1, 0));
            g.turn(Direction.UP); g.tick();
            snakeIs(g, p(0, 3), p(1, 3), p(1, 2), p(1, 1));
            g.turn(Direction.LEFT); g.tick();
            snakeIs(g, p(0, 2), p(0, 3), p(1, 3), p(1, 2));
            g.turn(Direction.DOWN);
            eq(Status.RUNNING, g.tick(), "(1,2) is the tail cell and is vacated this tick");
            snakeIs(g, p(1, 2), p(0, 2), p(0, 3), p(1, 3));
            g.turn(Direction.LEFT); g.tick();
            snakeIs(g, p(1, 1), p(1, 2), p(0, 2), p(0, 3));
            eq(1, g.score(), "score");
        });

        add("filling the board wins: WON, no food, no more source calls", () -> {
            Script s = new Script().raw(0);
            SnakeGame g = Solution.create(1, 4, s);                  // snake (0,2),(0,1),(0,0); one free cell
            eq(p(0, 3), g.food(), "the only free cell");
            eq(List.of(1), s.bounds, "bound");
            eq(Status.WON, g.tick(), "tick that fills the board");
            snakeIs(g, p(0, 3), p(0, 2), p(0, 1), p(0, 0));
            eq(Status.WON, g.status(), "status");
            eq(1, g.score(), "score");
            check(g.food() == null, "food() is null once the board is full");
            g.turn(Direction.UP);
            eq(Status.WON, g.tick(), "tick after WON");
            snakeIs(g, p(0, 3), p(0, 2), p(0, 1), p(0, 0));
            eq(List.of(1), s.bounds, "the source is not asked again");
        });

        add("invalid board sizes are rejected before the source is used", () -> {
            IntSource never = b -> { throw new AssertionError("source must not be used for an invalid board"); };
            expectThrows(IllegalArgumentException.class, () -> Solution.create(0, 5, never));
            expectThrows(IllegalArgumentException.class, () -> Solution.create(5, 3, never));
            expectThrows(IllegalArgumentException.class, () -> Solution.create(-1, 8, never));
            Solution.create(1, 4, b -> 0);
        });

        add("snake() is a snapshot: changing it does not change the game, and earlier snapshots stay valid", () -> {
            SnakeGame g = game(new Script(), p(0, 7));
            List<Point> first = g.snake();
            try { first.clear(); } catch (UnsupportedOperationException ignored) { }
            snakeIs(g, p(2, 2), p(2, 1), p(2, 0));
            List<Point> second = g.snake();
            g.tick();
            eq(List.of(p(2, 2), p(2, 1), p(2, 0)), second, "an old snapshot must not move with the game");
            snakeIs(g, p(2, 3), p(2, 2), p(2, 1));
        });

        add("a long run of ticks: tick() returns the same status as status(), and the length stays constant without food", () -> {
            Script s = new Script();
            SnakeGame g = Solution.create(5, 8, s.raw(36));          // food at the last free cell, (4,7)
            eq(p(4, 7), g.food(), "food");
            Direction[] loop = {Direction.UP, Direction.RIGHT, Direction.DOWN, Direction.RIGHT};
            // up, right, down: three legal moves that stay inside the board and away from the food
            for (int i = 0; i < 3; i++) {
                g.turn(loop[i]);
                Status st = g.tick();
                eq(g.status(), st, "tick result equals status()");
                eq(3, g.snake().size(), "length");
            }
            eq(Status.RUNNING, g.status(), "still running");
        });

        add("input thread and game thread together: no exception, no torn snake, length = 3 + score", () -> {
            ExecutorService pool = Executors.newFixedThreadPool(3);
            try {
                for (int round = 0; round < 60; round++) {
                    SnakeGame g = Solution.create(40, 40, bound -> bound - 1);    // food at the last free cell
                    AtomicBoolean done = new AtomicBoolean(false);
                    CountDownLatch go = new CountDownLatch(1);
                    Future<?> ticker = pool.submit(() -> {
                        go.await();
                        for (int i = 0; i < 2000 && g.tick() == Status.RUNNING; i++) { }
                        done.set(true);
                        return null;
                    });
                    Future<?> input = pool.submit(() -> {
                        go.await();
                        Direction[] ds = Direction.values();
                        for (int i = 0; !done.get(); i++) g.turn(ds[i % 4]);
                        return null;
                    });
                    Future<?> reader = pool.submit(() -> {
                        go.await();
                        while (!done.get()) {
                            List<Point> s = g.snake();
                            check(s.size() >= 3, "snake shorter than 3");
                            check(new HashSet<>(s).size() == s.size(), "snake has a repeated cell: " + s);
                            for (int i = 1; i < s.size(); i++)
                                check(Math.abs(s.get(i).row() - s.get(i - 1).row()) + Math.abs(s.get(i).col() - s.get(i - 1).col()) == 1, "snake is not connected: " + s);
                            g.status(); g.score(); g.food();
                        }
                        return null;
                    });
                    go.countDown();
                    get(ticker); get(input); get(reader);
                    eq(3 + g.score(), g.snake().size(), "length = 3 + score");
                }
            } finally { pool.shutdownNow(); }
        });
    }

    static <T> T get(Future<T> f) {
        try { return f.get(10, TimeUnit.SECONDS); }
        catch (ExecutionException e) { throw new AssertionError("worker failed: " + e.getCause(), e.getCause()); }
        catch (TimeoutException e) { throw new AssertionError("timed out after 10 s (deadlock or livelock?)"); }
        catch (InterruptedException e) { throw new AssertionError("interrupted"); }
    }

    public static void main(String[] args) {
        cases();
        Thread watchdog = new Thread(() -> {
            try { Thread.sleep(90_000); } catch (InterruptedException e) { return; }
            System.out.println("FAIL watchdog: the run took longer than 90 s (deadlock?)");
            System.out.println("RESULT passed=" + passed.get() + " total=" + names.size());
            System.out.flush();
            Runtime.getRuntime().halt(1);
        });
        watchdog.setDaemon(true);
        watchdog.start();
        for (int i = 0; i < names.size(); i++) {
            try { bodies.get(i).run(); passed.incrementAndGet(); System.out.println("PASS " + names.get(i)); }
            catch (Throwable t) { System.out.println("FAIL " + names.get(i) + ": " + (t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage())); }
        }
        System.out.println("RESULT passed=" + passed.get() + " total=" + names.size());
        System.out.flush();
        System.exit(passed.get() == names.size() ? 0 : 1);
    }
}
`
    }
  ],
  run: "javac -d out *.java && java -cp out Tests",
  rubric: [
    {
      id: "core",
      label: "Working core flow",
      points: 25,
      full: "Start state, movement, turning, growth, score and food placement all behave exactly as specified, and every shipped movement and eating test passes."
    },
    {
      id: "rules",
      label: "Rules and edge cases",
      points: 20,
      full: "Tail removed unless eating, head allowed into the vacated tail cell, wall and self hits end the game without changing state, reverse and double press handled against the heading in force, WON on a full board, inert after the end."
    },
    {
      id: "food",
      label: "Food and determinism",
      points: 15,
      full: "All randomness goes through IntSource with exactly the specified calls and bounds; free cells are indexed in row-major order; food never on the snake; no hidden Random, clock or printing in the model."
    },
    {
      id: "structures",
      label: "Data structures and complexity",
      points: 10,
      full: "Deque (or equivalent) for the body and a set for membership, updated together on every path; the candidate can state the invariant and the per-tick cost."
    },
    {
      id: "extensibility",
      label: "Extensibility of the rules",
      points: 10,
      full: "The edge rule, food kinds or speed policy can be swapped without editing the tick logic (a boundary strategy, a factory or a policy), and the candidate can show where wrap-around would plug in."
    },
    {
      id: "threads",
      label: "Thread safety and API hygiene",
      points: 5,
      full: "turn and tick are safe from different threads (one lock per game, short critical sections), snake() returns a snapshot, getters read consistent state."
    },
    {
      id: "quality",
      label: "Code quality and own tests",
      points: 10,
      full: "Clear small methods and names, no duplicated movement logic, status as an enum rather than flags, and extra tests or a demo for cases the shipped tests do not cover."
    },
    {
      id: "bonus",
      label: "Bonus items",
      points: 5,
      full: "At least two bonus items done cleanly (wrap-around with floorMod, food kinds, speed levels, two-turn input buffer), each with a test and a short note on the trade-off."
    }
  ],
  checked: "2026-12-15"
});
