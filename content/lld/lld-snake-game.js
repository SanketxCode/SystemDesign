SDH.addTopic({
  id: 'lld-snake-game',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Snake Game',
  subtitle: 'A deque for the body, a set for O(1) collision checks, food that never lands on the snake, and a game loop kept apart from the keyboard.',
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ['lld', 'snake', 'game-design', 'deque', 'strategy-pattern', 'factory-pattern', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework'],
  related: ['lld-snake-ladder', 'patterns-behavioral', 'patterns-creational', 'concurrency-basics', 'lld-chess', 'solid', 'realtime-comms'],
  summary: 'Design the classic Snake game: a board, a snake stored as a deque with a hash set beside it so collision checks are O(1), food placed only on free cells, direction changes that cannot reverse into the neck, and a tick-based loop. Walls versus wrap-around, food types and speed levels are strategies and a factory; a deterministic random source makes it testable.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked to **design the Snake game**. A snake moves one cell per tick on a grid. The player steers it up, down, left and right. Eating food makes it longer and raises the score. The game ends when the snake runs into a wall or into its own body. Everyone has played it, so the interview is purely about structure and edge cases." },
        { t: 'p', text: "This is a different problem from [[lld-snake-ladder]], which is the dice board game with snakes and ladders as jumps on numbered cells. Here there is one snake, it is the player, and the interesting parts are the data structure for the body, the order of operations inside a tick, and keeping real-time input separate from game rules." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Whether the body is stored so that both 'advance one step' and 'did I hit myself' are O(1) (a deque plus a set, not a list scanned each tick), whether the order inside a tick is right (the tail leaves before the collision test), whether food can ever appear under the snake, and whether the game loop is separate from input so the rules are testable without a keyboard or a clock." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Board size, fixed or configurable? (Configurable rows and columns.)",
          "What happens at an edge? (Two modes: walls end the game, wrap-around re-enters on the opposite side. Make it a swappable rule.)",
          "Starting snake? (Length 3, heading right, in the middle row.)",
          "Can the player reverse? (No. Pressing the opposite direction is ignored, not fatal.)",
          "Does eating always add one segment? (Not necessarily: food types may differ in points and growth.)",
          "Does speed change? (Yes, with the score; keep it a policy.)",
          "Real time or turn by turn? (The model advances by explicit `tick()`; a loop calls it on a timer.)",
          "Obstacles? (Optional set of blocked cells.)",
          "One player? (Yes; multiplayer is a follow-up.)",
          "What if the snake fills the whole board? (The player wins.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Start a game on an R by C board with a snake, one piece of food and a score of zero.",
          "`turn(direction)` records the player's wish; `tick()` applies it, moves the snake one cell, and reports the status.",
          "Eating food adds points, grows the snake and places new food on a free cell.",
          "Hitting a wall (in wall mode), an obstacle or the snake's own body ends the game; once over, further ticks do nothing.",
          "Filling every free cell is a win."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Each tick costs O(1) expected time, independent of snake length (apart from the rare crowded-board food scan).",
          "Rules for boundary, food and speed are replaceable without editing the tick.",
          "Deterministic tests: all randomness comes through one injected interface.",
          "Input from another thread is safe and cannot corrupt state."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Graphics, sound, high-score persistence, network play (follow-ups), AI players."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['cell, position', '`Point(row, col)` record', 'Immutable value with correct `equals` and `hashCode`, so it works as a set element and map key.'],
          ['direction, turn', '`Direction` enum with row and column deltas and `opposite()`', 'Closed set of four; the reverse check is one method call.'],
          ['snake body', '`Deque<Point>` (head first) plus `Set<Point>`', 'Deque: add at the head and remove at the tail in O(1). Set: is this cell on the snake, in O(1).'],
          ['food', '`Food(at, kind)`, `FoodKind` enum with points and growth', 'Food types differ only by data, so an enum with fields is enough.'],
          ['spawn food', '`FoodFactory`', 'A Factory decides which kind appears at a chosen cell.'],
          ['wall or wrap', '`Boundary` interface: `Walls`, `Wrap`', 'The edge rule is the first thing a product owner will vary.'],
          ['speed up', '`SpeedPolicy` interface', 'Tick length as a function of score.'],
          ['randomness', '`IntSource` interface', 'A seam so tests can script every random choice.'],
          ['tick, game over', '`SnakeGame.tick()`, `Status` enum', 'One method that advances the world; explicit RUNNING, GAME_OVER and WON states.'],
          ['loop', '`GameLoop` (separate class)', 'Reads input, ticks, renders, sleeps. It knows no game rules.']
        ], caption: 'Noun and verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'No Board class', text: "A `Board` object that holds a 2D array of cell states looks natural, but it duplicates what the snake set already knows and costs O(rows x cols) memory. The board here is just two integers, `rows` and `cols`, plus the set of blocked cells. The 2D grid exists only in `render()`, where it is built on the fly for display." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'SnakeGame owns the state; every rule that changes sits behind an interface.', nodes: [
          { id: 'loop', label: 'GameLoop', kind: 'worker', sub: 'input, tick, render, sleep' },
          { id: 'game', label: 'SnakeGame', kind: 'service', sub: 'body deque, set, food, score' },
          { id: 'bound', label: 'Boundary', kind: 'service', sub: 'Walls / Wrap' },
          { id: 'ff', label: 'FoodFactory', kind: 'service', sub: 'kind per spawn' },
          { id: 'rng', label: 'IntSource', kind: 'service', sub: 'random seam' },
          { id: 'speed', label: 'SpeedPolicy', kind: 'service', sub: 'tick length' },
          { id: 'dir', label: 'Direction', kind: 'storage', sub: 'enum' },
          { id: 'food', label: 'Food / FoodKind', kind: 'storage', sub: 'points, growth' }
        ], edges: [
          { from: 'loop', to: 'game', label: 'turn(), tick()' },
          { from: 'loop', to: 'speed', label: 'tickMillis(score)' },
          { from: 'game', to: 'bound', label: 'step(head, dir)' },
          { from: 'game', to: 'ff', label: 'create(point)' },
          { from: 'game', to: 'rng', label: 'next(bound)' },
          { from: 'ff', to: 'rng', label: 'next(bound)' },
          { from: 'game', to: 'dir', label: 'heading' },
          { from: 'ff', to: 'food', label: 'builds' }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'The two views of the snake body, kept in step on every move.', nodes: [
          { id: 'tick', label: 'tick()', kind: 'service' },
          { id: 'dq', label: 'Deque of Points', kind: 'queue', sub: 'head first; ordered' },
          { id: 'hs', label: 'HashSet of Points', kind: 'cache', sub: 'same cells; membership' },
          { id: 'col', label: 'Collision test', kind: 'service', sub: 'contains(next)' }
        ], edges: [
          { from: 'tick', to: 'dq', label: 'addFirst, removeLast' },
          { from: 'tick', to: 'hs', label: 'add, remove' },
          { from: 'tick', to: 'col', label: 'asks' },
          { from: 'col', to: 'hs', label: 'O(1) lookup' }
        ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`Boundary`, `SpeedPolicy`', 'Walls versus wrap, and the speed curve, are chosen at construction and can change without touching `tick()`.', 'A boolean `wrap` flag and speed `if` ladders inside the tick; every new mode adds a branch.'],
          ['Factory ([[patterns-creational]])', '`FoodFactory`', 'Which kind of food appears at a given cell is a policy; the game only asks for a `Food` and gets one.', '`new Food(...)` in the game, with a kind switch.'],
          ['Dependency injection', '`IntSource`, `Boundary`, `FoodFactory`', 'The game never calls `new Random()`; tests pass a script.', 'Global random: nothing is reproducible.'],
          ['Value objects', '`Point`, `Food`', 'Immutable, correct `equals` and `hashCode`; safe as hash keys.', 'A mutable `Cell` class with coordinates.'],
          ['Status enum', '`Status`', 'RUNNING, GAME_OVER and WON make illegal combinations unrepresentable.', 'A `gameOver` boolean plus a separate `won` boolean.'],
          ['Separation of loop and model', '`GameLoop` calls `SnakeGame`', 'Timing and input live outside; the model advances only when told.', 'A thread inside the game that sleeps and reads the keyboard.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'p', text: "No Singleton and no inheritance tree of snake types. Obstacles are data (a set of points), not a class hierarchy. If the interviewer asks for power-ups with behaviour such as a temporary speed boost, that is the moment to introduce a small `Effect` interface; adding it now would be speculative." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "One file `Main.java`, compiled and run exactly as shown. Block 1 is the vocabulary (points, directions, food, strategies), block 2 is the game, block 3 is the loop and a driver that exercises scripted food, a reverse key press, speed levels, a wall hit, wrap-around, growth, self-collision and the tail rule." },
        { t: 'code', lang: 'java', caption: '1. Vocabulary: Point, Direction, food, boundary and speed strategies.', code: `import java.util.*;
import java.util.function.*;

enum Direction {
    UP(-1, 0), DOWN(1, 0), LEFT(0, -1), RIGHT(0, 1);

    final int dr, dc;
    Direction(int dr, int dc) { this.dr = dr; this.dc = dc; }

    Direction opposite() {
        return switch (this) { case UP -> DOWN; case DOWN -> UP; case LEFT -> RIGHT; case RIGHT -> LEFT; };
    }
}

record Point(int row, int col) {}

/** The only source of randomness; tests script it. */
interface IntSource { int next(int bound); }

enum FoodKind {
    APPLE(1, 1), GOLDEN(3, 2);
    final int points, growth;
    FoodKind(int points, int growth) { this.points = points; this.growth = growth; }
}

record Food(Point at, FoodKind kind) {}

/** Factory: decides which kind of food appears at a cell. */
interface FoodFactory { Food create(Point at); }

class WeightedFoodFactory implements FoodFactory {
    private final IntSource rng;
    WeightedFoodFactory(IntSource rng) { this.rng = rng; }
    public Food create(Point at) {
        return new Food(at, rng.next(5) == 0 ? FoodKind.GOLDEN : FoodKind.APPLE);   // one in five is golden
    }
}

/** Strategy: what happens at the edge of the board. Empty means the snake hit something fatal. */
interface Boundary { Optional<Point> step(Point from, Direction d, int rows, int cols); }

class Walls implements Boundary {
    public Optional<Point> step(Point from, Direction d, int rows, int cols) {
        int r = from.row() + d.dr, c = from.col() + d.dc;
        return (r < 0 || r >= rows || c < 0 || c >= cols) ? Optional.empty() : Optional.of(new Point(r, c));
    }
}

class Wrap implements Boundary {
    public Optional<Point> step(Point from, Direction d, int rows, int cols) {
        return Optional.of(new Point(Math.floorMod(from.row() + d.dr, rows), Math.floorMod(from.col() + d.dc, cols)));
    }
}

/** Strategy: how long a tick lasts, given the score. */
interface SpeedPolicy { long tickMillis(int score); }

class LevelSpeed implements SpeedPolicy {
    private final long base, step, floor; private final int pointsPerLevel;
    LevelSpeed(long base, long step, long floor, int pointsPerLevel) {
        this.base = base; this.step = step; this.floor = floor; this.pointsPerLevel = pointsPerLevel;
    }
    public long tickMillis(int score) { return Math.max(floor, base - step * (score / pointsPerLevel)); }
}
` },
        { t: 'p', text: "`Wrap` uses `Math.floorMod`: Java's `%` keeps the sign of the dividend, so `-1 % 5` is `-1`, an invalid index, while `floorMod(-1, 5)` is `4`. The documentation defines the floor modulus as having the sign of the divisor." },
        { t: 'code', lang: 'java', caption: '2. The game: deque plus set, tick order, food placement.', code: `enum Status { RUNNING, GAME_OVER, WON }

class SnakeGame {
    private final int rows, cols;
    private final Boundary boundary;
    private final Set<Point> obstacles;
    private final IntSource rng;
    private final FoodFactory foods;

    private final Deque<Point> body = new ArrayDeque<>();   // head first
    private final Set<Point> occupied = new HashSet<>();    // same cells as body, for O(1) lookup
    private final Deque<Direction> inputs = new ArrayDeque<>();
    private Direction heading = Direction.RIGHT;
    private int pendingGrowth, score;
    private Food food;
    private Status status = Status.RUNNING;

    SnakeGame(int rows, int cols, Boundary boundary, Set<Point> obstacles, IntSource rng, FoodFactory foods) {
        this.rows = rows; this.cols = cols; this.boundary = boundary;
        this.obstacles = Set.copyOf(obstacles); this.rng = rng; this.foods = foods;
        int r = rows / 2;
        for (int c = 2; c >= 0; c--) { Point p = new Point(r, c); body.addLast(p); occupied.add(p); }
        this.food = placeFood();
    }

    /** Called from the input thread: only records the wish. At most two are buffered. */
    synchronized void turn(Direction d) { if (inputs.size() < 2) inputs.addLast(d); }

    synchronized Status tick() {
        if (status != Status.RUNNING) return status;
        Direction wanted = inputs.pollFirst();
        if (wanted != null && wanted != heading.opposite()) heading = wanted;   // a reverse is ignored, not fatal

        Optional<Point> step = boundary.step(body.peekFirst(), heading, rows, cols);
        if (step.isEmpty()) return status = Status.GAME_OVER;                   // hit a wall
        Point next = step.get();
        if (obstacles.contains(next)) return status = Status.GAME_OVER;

        boolean eating = food != null && next.equals(food.at());
        if (eating) { pendingGrowth += food.kind().growth; score += food.kind().points; }
        if (pendingGrowth > 0) pendingGrowth--;                                 // keep the tail: the snake grows
        else occupied.remove(body.removeLast());                                // tail leaves BEFORE the collision test
        if (occupied.contains(next)) return status = Status.GAME_OVER;          // bit itself

        body.addFirst(next);
        occupied.add(next);
        if (eating) {
            food = placeFood();
            if (food == null) status = Status.WON;                              // no free cell left
        }
        return status;
    }

    /** Never returns a cell on the snake or an obstacle; null when the board is full. */
    private Point freeCell() {
        int total = rows * cols, blocked = occupied.size() + obstacles.size();
        if (blocked >= total) return null;
        if (blocked * 2 < total) {                    // mostly empty: pick at random, expected under 2 tries
            while (true) {
                Point p = new Point(rng.next(rows), rng.next(cols));
                if (!occupied.contains(p) && !obstacles.contains(p)) return p;
            }
        }
        int k = rng.next(total - blocked);            // crowded: choose the k-th free cell by scanning
        for (int r = 0; r < rows; r++)
            for (int c = 0; c < cols; c++) {
                Point p = new Point(r, c);
                if (!occupied.contains(p) && !obstacles.contains(p) && k-- == 0) return p;
            }
        throw new IllegalStateException("unreachable");
    }

    private Food placeFood() {
        Point p = freeCell();
        return p == null ? null : foods.create(p);
    }

    synchronized int score() { return score; }
    synchronized Status status() { return status; }
    synchronized int length() { return body.size(); }
    synchronized Direction heading() { return heading; }

    synchronized String render() {
        StringBuilder sb = new StringBuilder();
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                Point p = new Point(r, c);
                sb.append(p.equals(body.peekFirst()) ? 'H' : occupied.contains(p) ? 'o' : obstacles.contains(p) ? '#'
                    : food != null && p.equals(food.at()) ? (food.kind() == FoodKind.GOLDEN ? '$' : '*') : '.');
            }
            sb.append('\\n');
        }
        return sb.toString();
    }
}
` },
        { t: 'code', lang: 'java', caption: '3. Game loop and driver. Output is in the trailing comment.', code: `/** The loop: read input, advance, render, wait. It knows nothing about keyboards or screens. */
class GameLoop {
    static void run(SnakeGame game, SpeedPolicy speed, Supplier<Direction> input,
                    Consumer<SnakeGame> renderer, LongConsumer sleeper) {
        while (game.status() == Status.RUNNING) {
            Direction d = input.get();                 // non-blocking: null when no key was pressed
            if (d != null) game.turn(d);
            game.tick();
            renderer.accept(game);
            sleeper.accept(speed.tickMillis(game.score()));
        }
    }
}

public class Main {
    /** Returns scripted values in order, and fails loudly if a value is outside the bound or the script runs out. */
    static IntSource script(int... values) {
        Iterator<Integer> it = Arrays.stream(values).boxed().iterator();
        return bound -> { int v = it.next(); if (v >= bound) throw new AssertionError(v + " >= " + bound); return v; };
    }

    public static void main(String[] args) {
        // Food: (2,4) apple, then (0,4) golden. Each spawn consumes row, col, kind.
        IntSource rng = script(2, 4, 1,  0, 4, 0,  4, 0, 1);
        SnakeGame g = new SnakeGame(5, 6, new Walls(), Set.of(), rng, new WeightedFoodFactory(rng));
        System.out.print(g.render());

        Queue<Direction> keys = new LinkedList<>();
        Collections.addAll(keys, null, null, Direction.UP, Direction.DOWN, Direction.LEFT, null, null, null);
        List<Long> waits = new ArrayList<>();
        int[] tick = {0};
        GameLoop.run(g, new LevelSpeed(300, 50, 100, 2), keys::poll,
            game -> {
                tick[0]++;
                System.out.println("tick " + tick[0] + " score=" + game.score() + " len=" + game.length()
                    + " heading=" + game.heading() + " " + game.status());
                if (tick[0] == 2 || tick[0] == 4) System.out.print(game.render());
            }, waits::add);
        System.out.println("tick waits: " + waits);

        // Wrap-around: moving right from the last column re-enters at column 0.
        SnakeGame w = new SnakeGame(3, 4, new Wrap(), Set.of(), script(0, 0, 1), new FoodFactory() {
            public Food create(Point at) { return new Food(at, FoodKind.APPLE); }
        });
        for (int i = 0; i < 6; i++) w.tick();
        System.out.println("wrap: " + w.status() + " length " + w.length() + " after 6 ticks");

        // Self collision: eat three golden items to get long, then curl into the body.
        IntSource r2 = script(2, 3, 0,  2, 4, 0,  2, 5, 0,  0, 0, 1);
        SnakeGame s = new SnakeGame(5, 8, new Walls(), Set.of(), r2, new WeightedFoodFactory(r2));
        for (int i = 0; i < 3; i++) s.tick();
        System.out.println("grown: score " + s.score() + " pending growth makes length " + s.length());
        for (int i = 0; i < 3; i++) s.tick();
        System.out.println("length after growth finished: " + s.length());
        s.turn(Direction.DOWN); s.tick();
        s.turn(Direction.LEFT); s.tick();
        s.turn(Direction.UP); s.tick();
        System.out.println("curled into itself: " + s.status());

        // Moving into the cell the tail is leaving this tick is legal: 3 columns, wrap, length 3.
        SnakeGame t = new SnakeGame(3, 3, new Wrap(), Set.of(), script(0, 0, 1), new WeightedFoodFactory(script(1)));
        System.out.println("head enters the vacated tail cell: " + t.tick() + ", length " + t.length());
    }
}
` },
        { t: 'h', text: 'The order inside a tick matters' },
        { t: 'steps', title: 'tick(), step by step', items: [
          { title: 'Apply input', text: "Take at most one buffered direction. If it is the opposite of the current heading, drop it; otherwise it becomes the heading." },
          { title: 'Compute the next head', text: "Ask the `Boundary`. Walls return empty for an off-board cell and the game ends; Wrap always returns a cell. An obstacle also ends the game." },
          { title: 'Did we eat?', text: "If the next cell holds food, add its points and add its growth to `pendingGrowth`." },
          { title: 'Move the tail, or keep it', text: "If growth is pending, consume one unit and keep the tail; otherwise remove the tail from both the deque and the set." },
          { title: 'Collision test', text: "Now test `occupied.contains(next)`. The tail is already gone, so stepping into the cell it just left is legal, which is exactly what real Snake allows when chasing your own tail." },
          { title: 'Add the new head', text: "`addFirst` on the deque, `add` on the set." },
          { title: 'Replace food', text: "If food was eaten, place new food; if no free cell remains the status becomes WON." }
        ] },
        { t: 'callout', kind: 'warn', title: 'The classic bug', text: "Testing collision before removing the tail makes the snake die when it moves into the cell its own tail is about to vacate. The reverse mistake, removing the tail even when you are eating, makes growth silently do nothing. The driver's last line checks the first; the 'grown' lines in the output check the second." },
        { t: 'h', text: 'Why food placement has two branches' },
        { t: 'p', text: "Picking a random cell and retrying if it is taken is simple and uniform over free cells. Its expected number of tries is total cells divided by free cells. While at most half the board is blocked that is under 2. On a 20 by 20 board with a snake of 380 cells it is 20 tries on average, and at 399 cells it is 400. So when the board is more than half full, the code picks a random index k among the free cells and scans to the k-th one: O(rows x cols), but only on a crowded board where it is rare and the answer is still uniform. Both branches can never return a cell on the snake, because both consult the set." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'One tick that eats food.', actors: [
          { id: 'l', label: 'GameLoop' }, { id: 'g', label: 'SnakeGame' }, { id: 'b', label: 'Boundary' }, { id: 'd', label: 'Deque + Set' }, { id: 'f', label: 'FoodFactory' }
        ], steps: [
          { from: 'l', to: 'g', text: 'turn(UP) if a key was read' },
          { from: 'l', to: 'g', text: 'tick()' },
          { from: 'g', to: 'g', text: 'take one buffered direction; ignore it if it is a reverse' },
          { from: 'g', to: 'b', text: 'step(head, heading, rows, cols)' },
          { from: 'b', to: 'g', text: 'next point, or empty = hit wall', dashed: true },
          { from: 'g', to: 'g', text: 'next equals food? score += points, pendingGrowth += growth' },
          { from: 'g', to: 'd', text: 'pendingGrowth > 0 ? keep tail : remove tail from deque and set' },
          { from: 'g', to: 'd', text: 'contains(next)? then GAME_OVER' },
          { from: 'g', to: 'd', text: 'addFirst(next), add(next)' },
          { from: 'g', to: 'f', text: 'create(freeCell())', note: 'free cell comes from the injected IntSource' },
          { from: 'g', to: 'l', text: 'Status', dashed: true }
        ] },
        { t: 'sequence', caption: 'Input thread and game thread meet only at the buffered direction.', actors: [
          { id: 'k', label: 'Input thread' }, { id: 'g', label: 'SnakeGame' }, { id: 'l', label: 'Loop thread' }
        ], steps: [
          { from: 'k', to: 'g', text: 'turn(UP)', note: 'appends to the input buffer (max 2), returns at once' },
          { from: 'k', to: 'g', text: 'turn(LEFT)' },
          { from: 'l', to: 'g', text: 'tick() #1', note: 'applies UP' },
          { from: 'l', to: 'g', text: 'tick() #2', note: 'applies LEFT, valid against UP' }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['Wrap-around mode', 'Pass `new Wrap()` instead of `new Walls()`.', '`tick()`.'],
          ['A new food type (poison that shrinks, bonus that vanishes)', 'A `FoodKind` entry (data) or, for behaviour, an `Effect` the kind carries; a new `FoodFactory` if the mix changes.', 'Collision logic.'],
          ['Speed levels', 'A different `SpeedPolicy` (by score, by length, by time). The loop reads it each tick.', 'The model, which never sees time.'],
          ['Obstacles', 'Pass a set of points; a generator class can build random mazes with the injected random source.', 'The tick; obstacles already end the game and are avoided by food.'],
          ['Teleport portals', 'A `Boundary` or `CellRule` that maps an entered cell to another.', 'Snake storage.'],
          ['Score board or sound', 'Observer on tick results ([[patterns-behavioral]]).', 'Rules.'],
          ['Two-player mode', 'A map from player to snake in one game; see follow-ups.', 'Direction, boundary, factory.'],
          ['Replays', 'Record the sequence of accepted directions plus the random script; the game is deterministic, so replaying them reproduces it.', 'Everything.']
        ], caption: 'Open/Closed: new rules are new classes or new data.' },
        { t: 'compare', title: 'Where to put food behaviour', items: [
          { name: 'Enum with data (ours)', pros: ['Tiny, easy to test', 'Points and growth are the only differences today'], cons: ['Cannot express arbitrary behaviour such as shrink or slow'], useWhen: 'All food types differ only by numbers.' },
          { name: 'Food class hierarchy with `onEat(game)`', pros: ['Any behaviour per type'], cons: ['The food now reaches into game internals; more coupling and harder tests'], useWhen: 'Behaviours differ and cannot be expressed as data. Give `onEat` a narrow interface, not the whole game.' }
        ] }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency',
      blocks: [
        { t: 'p', text: "A real Snake has at least two threads: one reads the keyboard (or network) and one runs the loop. They must not share mutable game state carelessly ([[concurrency-basics]])." },
        { t: 'list', ordered: false, items: [
          "**Input versus tick.** If the input thread wrote `heading` directly while `tick()` was reading it, the tick could see half-updated state, and the reverse check could be done against a stale value. Here `turn` only appends to a small buffer, and every public method is `synchronized`, so a tick sees either all of a change or none of it.",
          "**The fast double press.** The player is heading right and presses up then left within one tick. If the second press were validated against the *buffered* up, left would be accepted, and applied in the same tick it would reverse the snake into its own neck. Buffering both and validating each against the direction that is actually in force when it is applied is correct: up applies this tick, left next tick.",
          "**A bounded buffer.** Held keys and key repeat can flood the input thread. A buffer of two means a burst cannot queue up seconds of turns that make the snake seem to act on its own.",
          "**Render during tick.** `render()` and the status getters are synchronized too, so the display never reads a snake whose deque and set disagree for an instant.",
          "**Two collections, one invariant.** The deque and the set must always hold the same cells. They change together inside one synchronized method; there is no moment visible from outside where one has been updated and the other has not.",
          "**Not thread-safe data structures.** `ArrayDeque` and `HashSet` are not thread-safe; the lock is what protects them."
        ] },
        { t: 'callout', kind: 'sde2', text: "One game is a single-writer state machine. A single lock per game, short critical sections, and a buffered input queue are the whole story. Do not reach for lock-free structures here; call out that a server hosting many games locks per game, never globally." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Different food types, obstacles and speed levels?** Food kinds carry points and growth as data, and a `FoodFactory` chooses the kind (Factory). The edge rule and speed curve are interfaces (Strategy). Obstacles are a set of blocked cells; both the collision test and food placement consult it. None of these change `tick()`'s shape; see the extensibility table.",
          "**Keep the game loop separate from input handling?** The model has no clock and no keyboard: it advances only on `tick()` and receives intent only through `turn()`. `GameLoop` supplies both: it polls a non-blocking input source, ticks, renders through a callback and sleeps for the length the `SpeedPolicy` gives. In a UI the input source is an event queue fed by the UI thread; in tests it is a list of scripted keys and the sleeper is a recorder, so a whole game runs in microseconds.",
          "**How do you test it deterministically?** All randomness comes through `IntSource`. A scripted source returns exact values (for example a row, a column and a kind for each spawn), so tests place food precisely where they want. `java.util.Random` also repeats the same sequence for the same seed, which suits a seeded end-to-end run, but a script is better for asserting a specific scenario. Test: eating grows by the food's growth, a reverse press is ignored, wall hit ends the game, head into the vacated tail is legal, head into the body is fatal, wrap re-enters the opposite side, food never spawns on the snake, and a full board is a win.",
          "**Multiplayer?** Put several snakes in one game. Replace the single set with a map from point to snake id. Each tick, compute every snake's next head first, remove all tails that are leaving, then resolve collisions: a head on any occupied cell dies, and two heads on the same cell both die. Run it as an authoritative server that ticks in lockstep and receives each player's direction intent; clients render the state it broadcasts ([[realtime-comms]]). Latency, ordering of inputs and a fixed tick rate become the real problems. A single writer per game keeps the logic simple.",
          "**Huge board?** The body structures already scale with snake length, not board area. What breaks is anything that touches every cell: a 2D array, `render()` of the whole board, and the crowded-board food scan. Keep the sparse representation (set of snake cells, set or function of obstacles), place food by rejection sampling (the board is never crowded), render only a viewport around the head, and use a long coordinate or a hash-based obstacle function if the world is effectively infinite. Wrap-around with `floorMod` still works for any size.",
          "**How would you add undo or replay?** Record each accepted direction and the random script. Because `tick()` is deterministic given those, replaying from the start reproduces every state. Undo for a single step needs the removed tail and the previous food; storing them per tick is cheap.",
          "**Why not a 2D array of cell states?** It costs O(rows x cols) memory, needs a full clear on each frame or careful incremental updates, and still needs the deque for order. It is acceptable for a small fixed grid, but the set gives the same O(1) answers without the area cost.",
          "**Why a deque and not a linked list or an array list?** The two operations are add at one end and remove at the other. `ArrayDeque` does both in amortized constant time and is documented to be faster than `LinkedList` as a queue; `ArrayList.remove(0)` is O(n)."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Body storage', 'List of points; scans it for collision each tick.', 'Deque for order, hash set for membership; keeps both in step; O(1) per tick.'],
          ['Tick order', 'Checks collision before moving the tail.', 'Removes the tail first unless growing, then tests; explains the tail-chase case.'],
          ['Food', 'Random cell, no check.', 'Never on snake or obstacle; rejection sampling with a fallback scan when crowded; WON when full.'],
          ['Input', 'Overwrites the heading directly; can reverse on a double press.', 'Buffered intents validated against the heading in force; reverse ignored.'],
          ['Rules', 'Boolean flags.', 'Boundary, SpeedPolicy and FoodFactory as strategies and factory.'],
          ['Testing', 'Plays it by eye.', 'Injected random source and loop pieces; scripted scenarios with exact assertions.'],
          ['Scale', 'Allocates the whole grid.', 'Sparse; says which operations depend on board area and which do not.']
        ], caption: 'Strong versus adequate.' },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'SnakeGame owns a deque of points for the body and a hash set of the same points for O(1) collision. Each tick: apply one buffered turn unless it reverses, ask the Boundary strategy for the next head, remove the tail unless growing, test collision, add the head, and replace food on a free cell chosen through an injected random source. The loop, timing and input are outside the model, so tests are scripted. For a huge board everything stays proportional to snake length except rendering, which I would limit to a viewport.'" }
      ]
    }
  ],
  takeaways: [
    'Store the snake as a deque (head first) for O(1) advance and a hash set of the same cells for O(1) collision checks, and update both together.',
    'Within a tick, remove the tail (unless growing) before the collision test, so stepping into the cell the tail is leaving is legal and growth works.',
    'Food must come from free cells only: rejection sampling while the board is under half full, then pick the k-th free cell by scanning; a full board is a win.',
    'Buffer a few direction wishes and validate each against the heading actually in force when it is applied; a reverse is ignored, which also stops a fast double press from turning the snake into its neck.',
    'Walls versus wrap, speed levels and food mix are strategies and a factory, not flags; use Math.floorMod for wrap so negative indexes land correctly.',
    'Keep the model clockless: it advances on tick() and takes intent through turn(); the loop owns input, rendering and sleeping, so tests drive it without time or a keyboard.',
    'Route every random choice through one small interface so tests can script food positions exactly.',
    'For huge boards keep a sparse set of occupied cells, sample food by rejection, and render only a viewport; only whole-board scans depend on area.'
  ],
  interviewQuestions: [
    { q: 'Design the Snake game: how do you represent the snake so that moving and collision detection are cheap?', level: 'SDE-1/SDE-2', hint: 'Which two operations happen every tick?', answer: ['Deque of points with the head at the front: addFirst for the new head, removeLast for the tail, both O(1).', 'A HashSet of the same points for O(1) self-collision; update both on every move.', 'Tail leaves before the collision test unless the snake is growing.', 'Point is an immutable record so hashing is correct.'] },
    { q: 'How do you place food so it never lands on the snake, and what is the cost?', level: 'SDE-2', hint: 'What does the expected number of retries depend on?', answer: ['Pick a random cell and retry if it is in the snake set; expected tries are total over free cells.', 'Fine while the board is mostly empty; when it is more than half full, choose the k-th free cell by scanning for guaranteed termination.', 'If no free cell remains, the player has won.', 'Obstacles are excluded the same way.'] },
    { q: 'The player is heading right and taps up then left quickly. What can go wrong and how do you prevent it?', level: 'SDE-2', hint: 'Against which direction should each press be validated?', answer: ['Validating only against the latest press lets left through, and the snake reverses into its neck on the next tick.', 'Buffer a small number of turns and validate each against the heading in force when it is applied, one per tick.', 'Ignore a direct reversal rather than ending the game.', 'Keep the buffer bounded so key repeat cannot queue up many turns.'] },
    { q: 'How do you separate the game loop from input handling, and how do you test the game?', level: 'SDE-2', hint: 'What does the model need to know about time?', answer: ['The model has tick() and turn(direction) only; no clock, no keyboard, no rendering.', 'The loop polls a non-blocking input source, ticks, renders through a callback and sleeps for the length a SpeedPolicy returns.', 'A scripted random source and scripted keys make a deterministic test; the sleeper is a recorder.', 'Cover reverse, wall, self hit, tail-chase, wrap, growth and win.'] },
    { q: 'What changes for a multiplayer Snake, or for a very large board?', level: 'SDE-2', hint: 'Which structures scale with the snake, and which with the board?', answer: ['Multiplayer: map from cell to snake id; compute all next heads, remove all leaving tails, then resolve collisions simultaneously (head-to-head kills both); server ticks in lockstep and broadcasts state.', 'Huge board: sparse sets, rejection-sampled food, viewport rendering; only whole-board scans depend on area.', 'Single authoritative writer per game; per-game locking.'] }
  ],
  quiz: [
    { q: 'A snake of length 4 is heading right and its head is directly left of its own tail cell (it is curled into a ring). It is not eating. What should the next tick do?', options: ['Game over, the head touches the body', 'Move into the tail cell, because the tail leaves in the same tick', 'Ignore the tick', 'Grow by one segment'], answer: 1, explain: 'The tail is removed from the set before the collision test, so the cell it occupied is free. Testing first would wrongly end the game. If the snake were eating on this tick the tail would stay, and the move would be fatal.' },
    { q: 'The board is 20 by 20 and the snake has 380 cells. Food placement by random retry needs about how many tries, and what should you do?', options: ['About 20 tries on average; switch to choosing the k-th free cell when the board is crowded', 'About 2 tries; keep retrying', 'About 380 tries; use a larger board', 'Exactly 1 try because the random source is uniform'], answer: 0, explain: 'Expected tries are total over free cells: 400 / 20 = 20, and it grows to 400 at 399 cells with no bound on the worst case. Selecting the k-th free cell by scanning is O(area) once but always terminates and is still uniform.' },
    { q: 'You implement wrap-around with (col + dc) % cols. The snake at column 0 moves left on a 6 column board. What happens?', options: ['It re-enters at column 5', 'It re-enters at column 6', 'Index -1 is used and the game fails or misbehaves, because Java keeps the dividend sign in %', 'It stops'], answer: 2, explain: 'In Java -1 % 6 is -1, not 5. Math.floorMod(-1, 6) is 5 because the floor modulus takes the sign of the divisor. Using it makes the left edge wrap correctly.' },
    { q: 'To test that eating grows the snake by exactly two cells for the golden food, which design lets you write a precise unit test?', options: ['Seed the global Random in a static block', 'Run 1000 games and check the average length', 'Inject a scripted IntSource and food factory so the food appears at a known cell with a known kind', 'Add a debug method that forces growth'], answer: 2, explain: 'A scripted source gives full control over where and which food appears, so the test asserts the exact length after the eating tick. Averages over random runs prove nothing about a specific case, and a debug method skips the code under test.' },
    { q: 'Heading right, the player presses up and left almost together. The game keeps one pending direction, validated against the pending value. What goes wrong?', options: ['Nothing; left is rejected as a reverse', 'Up is lost, so the snake continues right', 'The snake teleports', 'Left is accepted because it is not opposite to the pending up, and applied against the real heading right it reverses the snake into its neck'], answer: 3, explain: 'Validating against the buffered value instead of the heading in force lets an illegal reverse slip through. Buffer the presses and validate each at the moment it is applied against the current heading, one per tick.' },
    { q: 'Which part of this design does not scale with a huge, mostly empty board?', options: ['The body deque and set', 'Collision checking', 'Rendering the entire board each frame', 'Boundary strategy with wrap'], answer: 2, explain: 'Body storage and collision depend on snake length, and floorMod wrap is constant time. Drawing every cell is proportional to board area, so render only a viewport around the head.' }
  ],
  flashcards: [
    { front: 'Snake body data structure?', back: 'A Deque of points, head first (addFirst, removeLast in O(1)) plus a HashSet of the same points for O(1) collision checks, updated together.' },
    { front: 'Order inside a tick', back: 'Apply input, compute next head, handle eating, remove the tail unless growing, test collision, add the head, replace food.' },
    { front: 'Why remove the tail before the collision test?', back: 'The head may legally enter the cell the tail is leaving this tick; testing first would end the game wrongly.' },
    { front: 'How is food kept off the snake?', back: 'Rejection sampling against the occupied set while under half full (expected tries under 2), else pick the k-th free cell by scanning; no free cell means a win.' },
    { front: 'How do you stop a reverse?', back: 'Compare the requested direction with the opposite of the heading in force when it is applied; ignore it if it matches. Validate buffered presses at apply time, one per tick.' },
    { front: 'Walls versus wrap', back: 'A Boundary strategy: Walls returns empty for an off-board cell (game over); Wrap uses Math.floorMod so negative indexes wrap correctly.' },
    { front: 'How is the loop separated from the model?', back: 'The model has only tick() and turn(); GameLoop polls input, ticks, renders and sleeps for the SpeedPolicy length. Tests supply scripted keys and a recording sleeper.' },
    { front: 'Deterministic testing seam', back: 'Route all randomness through an IntSource interface; tests pass a script giving exact rows, columns and food kinds.' },
    { front: 'Huge board', back: 'Sparse sets for snake and obstacles, rejection-sampled food, viewport rendering; only whole-board scans depend on area.' }
  ],
  checked: '2026-12-15',
  sources: [
    { title: 'ArrayDeque (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/ArrayDeque.html', supports: 'ArrayDeque is not thread-safe, prohibits null elements, runs most operations in amortized constant time and is likely faster than LinkedList as a queue.' },
    { title: 'HashSet (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/HashSet.html', supports: 'Constant-time add, remove and contains, assuming the hash function disperses elements properly.' },
    { title: 'Math (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Math.html', supports: 'floorMod returns a result with the same sign as the divisor and differs from the % operator.' },
    { title: 'Random (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/Random.html', supports: 'Two Random instances created with the same seed and given the same calls produce identical sequences.' }
  ],
  resources: [
    { title: 'ArrayDeque', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/ArrayDeque.html', type: 'docs', author: 'Oracle', why: 'Why a deque suits head-in, tail-out storage and what it does not promise about threads.', free: true },
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'The pattern behind Boundary and SpeedPolicy.', free: true },
    { title: 'Factory Method pattern', url: 'https://refactoring.guru/design-patterns/factory-method', type: 'article', author: 'Refactoring.Guru', why: 'The idea behind FoodFactory choosing a food kind without the game knowing the details.', free: true },
    { title: 'Math.floorMod', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Math.html', type: 'docs', author: 'Oracle', why: 'The exact definition that makes wrap-around indexes correct for negatives.', free: true }
  ]
});
