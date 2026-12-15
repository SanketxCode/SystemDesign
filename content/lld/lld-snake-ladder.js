SDH.addTopic({
  id: 'lld-snake-ladder',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Snakes & Ladders / Tic-Tac-Toe',
  subtitle: 'Two classic board games, one method: model the rules as small replaceable objects, keep the game loop boring, and make win detection O(1).',
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ['lld', 'snake-and-ladder', 'tic-tac-toe', 'game-design', 'strategy-pattern', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework'],
  related: ['solid', 'patterns-behavioral', 'uml-and-modeling', 'concurrency-basics', 'lld-chess', 'lld-vending-machine', 'lld-parking-lot'],
  summary: 'Two warm-up LLD problems that teach the whole method. Snakes and Ladders: a board of cells with jumps, replaceable dice and movement rules, a turn queue and winner detection. Tic-Tac-Toe generalised to N by N: per-row, per-column and per-diagonal counters that make every win check O(1) instead of scanning the board.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked to **design Snakes and Ladders**, and often, as a quick second round, **Tic-Tac-Toe**. They are the friendliest LLD questions: everyone knows the rules, so no domain knowledge is needed, and the whole interview is about *how* you structure the answer. That makes them a good place to learn the method that scales to chess and BookMyShow." },
        { t: 'p', text: "**Snakes and Ladders**: players take turns rolling a die and moving forward on a numbered board (usually 1 to 100). Landing on the bottom of a ladder moves you up; landing on a snake's head moves you down. First to reach the last cell wins. **Tic-Tac-Toe**: two players alternately mark cells of an N by N grid; first to fill a whole row, column or diagonal wins; a full board with no winner is a draw." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Not whether you can code a game, but whether you notice the *variation points*: board size, number of dice, what happens on overshoot, whether a six gives another turn, N by N instead of 3 by 3. A strong answer isolates each one behind a tiny interface. For Tic-Tac-Toe the extra signal is the O(1) win check: a candidate who rescans the board after every move has not thought about cost." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions: Snakes and Ladders' },
        { t: 'list', ordered: false, items: [
          "Board size and layout? (Configurable last cell; assume numbered 1..N, ignore zig-zag drawing which is UI.)",
          "How many players and dice? (Two or more players; one die by default but configurable.)",
          "What if the roll overshoots the last cell? (Variant: stay put until exact roll, or bounce back. Make it a rule object.)",
          "Does rolling a six give another turn? (Variant, a rule object.)",
          "Can a snake or ladder start or end on the same cell as another? (No chains: validate it.)",
          "Is the dice roll random in tests? (Inject the dice so tests are deterministic.)",
          "Multiplayer over the network? (Out of scope; one game object, called turn by turn.)"
        ] },
        { t: 'h', text: 'Clarifying questions: Tic-Tac-Toe' },
        { t: 'list', ordered: false, items: [
          "3 by 3 only, or N by N? (N by N, win needs a full line.)",
          "Two human players, or play against a computer? (Two players; computer opponent is a follow-up.)",
          "Who starts, and is turn order enforced? (X starts; reject out-of-turn and occupied-cell moves.)",
          "Undo? (Out of scope; discuss in follow-ups.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Create a game from a board definition, a list of players, a dice and rules.",
          "`playTurn()` rolls, moves the current player, applies a snake or ladder, and reports what happened.",
          "The game ends when a player reaches the last cell; further turns are rejected.",
          "Tic-Tac-Toe: `place(player, row, col)`; reject the player whose turn it is not, validate bounds and occupancy, report in progress, win or draw."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Rules are replaceable without editing the game loop.",
          "Deterministic tests via injected dice.",
          "Tic-Tac-Toe win check O(1) per move with O(N) extra memory for counters (the board itself is N by N).",
          "A game instance is safe if two threads call it concurrently (moves are serialised)."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Rendering, networking, AI opponents, persistence of saved games, matchmaking."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'h', text: 'Snakes and Ladders' },
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['board, cell', '`Board` with a last cell and a map of jumps', 'Cells are just integers; creating a `Cell` object per square (100 of them) adds nothing but allocation.'],
          ['snake, ladder', '`Jump(from, to)` record', 'A snake and a ladder are the same thing with opposite direction. One concept, one class; `to < from` means snake.'],
          ['die, roll', '`Dice` interface; `RandomDice`, `FixedDice`', 'Randomness must be injectable. Number of dice is a constructor argument.'],
          ['player', '`Player` (name, position)', 'The only mutable per-player state.'],
          ['move forward, overshoot', '`MoveRule` interface', 'Exact-finish versus bounce-back is a rule, not an if inside the game.'],
          ['extra turn on six', '`TurnPolicy` interface', 'Another independent rule.'],
          ['game, turn', '`SnakeLadderGame`, `TurnResult` record', 'Game owns the queue and status; `TurnResult` is an immutable report for the UI or logs.'],
          ['winner, status', '`Status` enum + `winner` field', 'Explicit state instead of null checks.']
        ], caption: 'Snakes and Ladders: noun/verb extraction.' },
        { t: 'h', text: 'Tic-Tac-Toe' },
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['mark (X, O)', '`Mark` enum', 'Closed set; carries a sign (+1, -1) used by the counters.'],
          ['grid, cell', '`Mark[][]`', 'Occupancy and display.'],
          ['row/column/diagonal tallies', '`int[] rows`, `int[] cols`, `diag`, `anti`', 'The O(1) trick: updated on every move; a win is a tally of magnitude N.'],
          ['place a mark', '`place(player, row, col)`', 'Validates, updates, returns the new `State`.'],
          ['outcome', '`State` enum: IN_PROGRESS, X_WINS, O_WINS, DRAW', 'Result of a move; terminal states reject further moves.']
        ], caption: 'Tic-Tac-Toe: noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Do not model what has no behaviour or state', text: "Beginners create `Cell`, `Snake`, `Ladder`, `Square` classes and then struggle to say what each does. Ask of every class: what state does it own and what behaviour does it have? A cell with only a number is an `int`. A snake and a ladder differ only in direction, so they are one record." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Snakes and Ladders: the game depends on four small abstractions.', nodes: [
          { id: 'game', label: 'SnakeLadderGame', kind: 'service', sub: 'turn queue, status' },
          { id: 'board', label: 'Board', kind: 'storage', sub: 'lastCell, jumps' },
          { id: 'jump', label: 'Jump', kind: 'storage', sub: 'from to' },
          { id: 'dice', label: 'Dice', kind: 'service', sub: 'interface' },
          { id: 'rd', label: 'RandomDice / FixedDice', kind: 'worker' },
          { id: 'mr', label: 'MoveRule', kind: 'service', sub: 'exact / bounce' },
          { id: 'tp', label: 'TurnPolicy', kind: 'service', sub: 'extra turn?' },
          { id: 'pl', label: 'Player', kind: 'user', sub: 'name, position' },
          { id: 'res', label: 'TurnResult', kind: 'storage' }
        ], edges: [
          { from: 'game', to: 'board', label: 'resolve jumps' },
          { from: 'board', to: 'jump', label: 'has many' },
          { from: 'game', to: 'dice', label: 'roll' },
          { from: 'rd', to: 'dice', label: 'implements', dashed: true },
          { from: 'game', to: 'mr', label: 'land(pos, roll)' },
          { from: 'game', to: 'tp', label: 'extra turn?' },
          { from: 'game', to: 'pl', label: 'queue of' },
          { from: 'game', to: 'res', label: 'returns' }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Tic-Tac-Toe: one class, O(N) counters, no scanning.', nodes: [
          { id: 'ttt', label: 'TicTacToe(n)', kind: 'service', sub: 'place(mark, r, c)' },
          { id: 'grid', label: 'Mark[n][n]', kind: 'storage', sub: 'occupancy' },
          { id: 'rows', label: 'rows[n]', kind: 'cache', sub: 'signed tally' },
          { id: 'cols', label: 'cols[n]', kind: 'cache', sub: 'signed tally' },
          { id: 'dg', label: 'diag, anti', kind: 'cache', sub: 'two counters' },
          { id: 'st', label: 'State', kind: 'service', sub: 'enum result' }
        ], edges: [
          { from: 'ttt', to: 'grid', label: 'validate cell' },
          { from: 'ttt', to: 'rows', label: '+/- 1' },
          { from: 'ttt', to: 'cols', label: '+/- 1' },
          { from: 'ttt', to: 'dg', label: 'if on diagonal' },
          { from: 'ttt', to: 'st', label: 'returns' }
        ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`MoveRule`, `TurnPolicy`, `Dice`', 'Overshoot handling, extra turns and dice count are exactly the rules people vary. Each is swapped by constructor argument.', 'Boolean flags in the game (`bounceBack`, `sixGivesExtra`): the loop fills with branches and every pair of flags multiplies test cases.'],
          ['Dependency injection', 'Dice and rules passed to the game', 'Tests use `FixedDice` and assert exact positions.', '`new Random()` inside the game: untestable.'],
          ['Value objects', '`Jump`, `TurnResult`', 'Immutable, validated at construction, free to share.', 'Mutable snake/ladder objects with setters.'],
          ['Validated constructor / fail-fast', '`Board` constructor', 'A bad board (two jumps from one cell, chains, loops) is rejected before the game starts, not discovered as an infinite loop later.', 'Trusting the configuration.'],
          ['Status enum (not the GoF State pattern)', '`Status`, `State`', 'Terminal states stop further moves in one check.', 'Boolean `gameOver` plus nullable `winner`.'],
          ['Counter-based invariant (algorithmic)', 'Tic-Tac-Toe tallies', 'Win detection in O(1) by maintaining aggregates incrementally.', 'Scanning rows, columns and diagonals after every move: O(N) per move, O(N squared) if written naively.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'p', text: "Notice what is *not* here: no Singleton, no Factory, no Observer. Pattern count is not a score. If the interviewer asks for live scoreboards later, an Observer on `playTurn` is a clean addition ([[patterns-behavioral]]), but adding it up front is speculative." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "One file `Main.java`, compiled and run. Part 1 is Snakes and Ladders, part 2 is Tic-Tac-Toe, part 3 is the driver." },
        { t: 'code', lang: 'java', caption: '1. Snakes and Ladders: board, dice, rules.', code: `import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/** A snake and a ladder are the same thing: to < from means snake, to > from means ladder. */
record Jump(int from, int to) {
    boolean isSnake() { return to < from; }
}

class Board {
    private final int lastCell;
    private final Map<Integer, Integer> jumps = new HashMap<>();

    Board(int lastCell, List<Jump> jumpList) {
        if (lastCell < 2) throw new IllegalArgumentException("board too small");
        this.lastCell = lastCell;
        Set<Integer> starts = new HashSet<>();
        for (Jump j : jumpList) {
            if (j.from() < 1 || j.from() >= lastCell || j.to() < 1 || j.to() > lastCell || j.from() == j.to())
                throw new IllegalArgumentException("bad jump " + j);
            if (!starts.add(j.from())) throw new IllegalArgumentException("two jumps start at " + j.from());
            jumps.put(j.from(), j.to());
        }
        for (Jump j : jumpList)                                  // no chains: a jump may not end where another starts
            if (starts.contains(j.to())) throw new IllegalArgumentException("chained jump at " + j.to());
    }

    int lastCell() { return lastCell; }
    int resolve(int cell) { return jumps.getOrDefault(cell, cell); }
}

interface Dice { int roll(); }

class RandomDice implements Dice {
    private final int count; private final Random random;
    RandomDice(int count, Random random) { this.count = count; this.random = random; }
    @Override public int roll() {
        int sum = 0;
        for (int i = 0; i < count; i++) sum += random.nextInt(6) + 1;
        return sum;
    }
}

/** Test double: replays a fixed sequence forever. */
class FixedDice implements Dice {
    private final int[] values; private int next;
    FixedDice(int... values) { this.values = values; }
    @Override public int roll() { return values[next++ % values.length]; }
}

interface MoveRule { int land(int position, int roll, int lastCell); }

class ExactFinish implements MoveRule {
    @Override public int land(int position, int roll, int lastCell) {
        int target = position + roll;
        return target > lastCell ? position : target;            // overshoot: stay, wait for an exact roll
    }
}

class BounceBack implements MoveRule {
    @Override public int land(int position, int roll, int lastCell) {
        int target = position + roll;
        return target > lastCell ? Math.max(0, lastCell - (target - lastCell)) : target;
    }
}

interface TurnPolicy { boolean grantsExtraTurn(int roll); }

class NoExtraTurn implements TurnPolicy {
    @Override public boolean grantsExtraTurn(int roll) { return false; }
}

class SixGivesExtraTurn implements TurnPolicy {
    @Override public boolean grantsExtraTurn(int roll) { return roll == 6; }
}` },
        { t: 'code', lang: 'java', caption: '2. Snakes and Ladders: players and the game loop.', code: `class Player {
    private final String name;
    private int position;                                        // 0 = not yet on the board
    Player(String name) { this.name = name; }
    String name() { return name; }
    int position() { return position; }
    void moveTo(int cell) { this.position = cell; }
}

record TurnResult(String player, int roll, int from, int landed, int to, boolean won) {
    @Override public String toString() {
        String jump = landed == to ? "" : (to < landed ? " snake->" : " ladder->") + to;
        return player + " rolled " + roll + ": " + from + " -> " + landed + jump + (won ? " WINS" : "");
    }
}

class SnakeLadderGame {
    enum Status { IN_PROGRESS, FINISHED }

    private final Board board;
    private final Dice dice;
    private final MoveRule moveRule;
    private final TurnPolicy turnPolicy;
    private final Deque<Player> queue = new ArrayDeque<>();
    private Status status = Status.IN_PROGRESS;
    private Player winner;

    SnakeLadderGame(Board board, List<Player> players, Dice dice, MoveRule moveRule, TurnPolicy turnPolicy) {
        if (players.size() < 2) throw new IllegalArgumentException("need at least two players");
        this.board = board; this.dice = dice; this.moveRule = moveRule; this.turnPolicy = turnPolicy;
        queue.addAll(players);
    }

    /** synchronized: two threads calling playTurn must not interleave the queue and position updates. */
    synchronized TurnResult playTurn() {
        if (status == Status.FINISHED) throw new IllegalStateException("game over, winner " + winner.name());
        Player p = queue.pollFirst();
        int roll = dice.roll();
        int from = p.position();
        int landed = moveRule.land(from, roll, board.lastCell());
        int to = board.resolve(landed);
        p.moveTo(to);
        boolean won = to == board.lastCell();
        if (won) { status = Status.FINISHED; winner = p; }
        else if (turnPolicy.grantsExtraTurn(roll)) queue.addFirst(p);   // same player goes again
        else queue.addLast(p);
        return new TurnResult(p.name(), roll, from, landed, to, won);
    }

    synchronized Status status() { return status; }
    synchronized Player winner() { return winner; }
}` },
        { t: 'code', lang: 'java', caption: '3. Tic-Tac-Toe, N by N, with O(1) win detection.', code: `enum Mark {
    X(1), O(-1);
    final int sign;
    Mark(int sign) { this.sign = sign; }
    Mark other() { return this == X ? O : X; }
}

class TicTacToe {
    enum State { IN_PROGRESS, X_WINS, O_WINS, DRAW }

    private final int n;
    private final Mark[][] grid;
    private final int[] rows, cols;
    private int diag, anti, moves;
    private Mark turn = Mark.X;
    private State state = State.IN_PROGRESS;

    TicTacToe(int n) {
        if (n < 2) throw new IllegalArgumentException("n must be >= 2");
        this.n = n;
        this.grid = new Mark[n][n];
        this.rows = new int[n];
        this.cols = new int[n];
    }

    /** O(1): update four counters and test whether any reached magnitude n. */
    synchronized State place(Mark player, int row, int col) {
        if (state != State.IN_PROGRESS) throw new IllegalStateException("game finished: " + state);
        if (player != turn) throw new IllegalStateException("not " + player + "'s turn");
        if (row < 0 || row >= n || col < 0 || col >= n) throw new IllegalArgumentException("out of bounds");
        if (grid[row][col] != null) throw new IllegalArgumentException("cell taken");
        Mark m = turn;
        grid[row][col] = m;
        moves++;
        int s = m.sign;                                          // +1 for X, -1 for O
        rows[row] += s;
        cols[col] += s;
        if (row == col) diag += s;
        if (row + col == n - 1) anti += s;
        if (Math.abs(rows[row]) == n || Math.abs(cols[col]) == n || Math.abs(diag) == n || Math.abs(anti) == n)
            state = (m == Mark.X) ? State.X_WINS : State.O_WINS;
        else if (moves == n * n) state = State.DRAW;
        else turn = m.other();
        return state;
    }

    synchronized Mark nextToMove() { return turn; }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver.', code: `public class Main {
    public static void main(String[] args) {
        Board board = new Board(30, List.of(
            new Jump(3, 22), new Jump(5, 8),                      // ladders
            new Jump(17, 7), new Jump(27, 1)));                   // snakes
        SnakeLadderGame game = new SnakeLadderGame(board,
            List.of(new Player("Asha"), new Player("Ben")),
            new FixedDice(3, 5, 5, 6, 3, 4, 6, 2, 1), new ExactFinish(), new NoExtraTurn());
        int turns = 0;
        while (game.status() == SnakeLadderGame.Status.IN_PROGRESS && turns < 40) {
            System.out.println(game.playTurn());
            turns++;
        }
        System.out.println("winner: " + game.winner().name() + " after " + turns + " turns");

        System.out.println("exact finish from 8 rolling 5 on a 10 board: " + new ExactFinish().land(8, 5, 10));
        System.out.println("bounce back  from 8 rolling 5 on a 10 board: " + new BounceBack().land(8, 5, 10));
        try { new Board(10, List.of(new Jump(2, 6), new Jump(6, 3))); }
        catch (IllegalArgumentException e) { System.out.println("rejected board: " + e.getMessage()); }

        TicTacToe t = new TicTacToe(3);
        int[][] moves = {{0, 0}, {0, 1}, {1, 1}, {0, 2}, {2, 2}};
        for (int[] mv : moves)
            System.out.println("place " + mv[0] + "," + mv[1] + " -> " + t.place(t.nextToMove(), mv[0], mv[1]));
        try { t.place(Mark.O, 2, 0); } catch (IllegalStateException e) { System.out.println("after game: " + e.getMessage()); }

        TicTacToe big = new TicTacToe(4);
        for (int i = 0; i < 3; i++) { big.place(Mark.X, i, 0); big.place(Mark.O, i, 1); }   // both columns at 3
        try { big.place(Mark.O, 3, 1); } catch (IllegalStateException e) { System.out.println(e.getMessage()); }
        System.out.println("4x4 seventh move: " + big.place(Mark.X, 3, 0));   // X completes column 0
    }
}
/* Expected output (36 turns; first four and last lines shown, the middle is Ben stuck at 29 waiting for an exact 1):
Asha rolled 3: 0 -> 3 ladder->22
Ben rolled 5: 0 -> 5 ladder->8
Asha rolled 5: 22 -> 27 snake->1
Ben rolled 6: 8 -> 14
...
Ben rolled 1: 29 -> 30 WINS
winner: Ben after 36 turns
exact finish from 8 rolling 5 on a 10 board: 8
bounce back  from 8 rolling 5 on a 10 board: 7
rejected board: chained jump at 6
place 0,0 -> IN_PROGRESS
place 0,1 -> IN_PROGRESS
place 1,1 -> IN_PROGRESS
place 0,2 -> IN_PROGRESS
place 2,2 -> X_WINS
after game: game finished: X_WINS
not O's turn
4x4 seventh move: X_WINS
*/` },
        { t: 'h', text: 'Why the Tic-Tac-Toe counters work' },
        { t: 'p', text: "Give X the value +1 and O the value -1. Keep one running sum per row, per column, and for each of the two diagonals. A line is full of X exactly when its sum is +N, and full of O exactly when it is -N. Mixed lines can never reach magnitude N, because any O pulls the sum toward zero. So after each move you update at most four numbers and compare them with N: **O(1) time** and O(N) extra memory on top of the N by N grid, instead of rescanning up to 4N cells." },
        { t: 'callout', kind: 'note', title: 'Where the trick stops', text: "The counters rely on 'a win needs the *entire* line'. For Connect-Four or Gomoku (five in a row on a large board) a win is a run of length K inside a longer line, so you scan outward from the last move in four directions: O(K) per move, still independent of board area. State this when asked to generalise." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'One Snakes and Ladders turn.', actors: [
          { id: 'ui', label: 'Caller' }, { id: 'g', label: 'Game' }, { id: 'd', label: 'Dice' }, { id: 'r', label: 'MoveRule' }, { id: 'b', label: 'Board' }, { id: 'p', label: 'Player' }
        ], steps: [
          { from: 'ui', to: 'g', text: 'playTurn()' },
          { from: 'g', to: 'g', text: 'pollFirst() gives current player' },
          { from: 'g', to: 'd', text: 'roll()' },
          { from: 'd', to: 'g', text: '5', dashed: true },
          { from: 'g', to: 'r', text: 'land(position, 5, lastCell)', note: 'handles overshoot' },
          { from: 'g', to: 'b', text: 'resolve(landed)', note: 'snake or ladder applies here' },
          { from: 'g', to: 'p', text: 'moveTo(final)' },
          { from: 'g', to: 'g', text: 'won? set FINISHED, else requeue (front if extra turn)' },
          { from: 'g', to: 'ui', text: 'TurnResult', dashed: true }
        ] },
        { t: 'sequence', caption: 'One Tic-Tac-Toe move on a 3 x 3 board.', actors: [
          { id: 'p', label: 'Player' }, { id: 't', label: 'TicTacToe' }, { id: 'c', label: 'Counters' }
        ], steps: [
          { from: 'p', to: 't', text: 'place(X, 1, 1)' },
          { from: 't', to: 't', text: 'check: live, turn, bounds, empty' },
          { from: 't', to: 'c', text: 'rows[1]+=s, cols[1]+=s, diag+=s, anti+=s', note: 'centre cell is on both diagonals' },
          { from: 'c', to: 't', text: 'any |tally| == 3?', dashed: true },
          { from: 't', to: 'p', text: 'IN_PROGRESS / X_WINS / O_WINS / DRAW', dashed: true }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['Two dice, or a loaded die', 'Pass `new RandomDice(2, rng)` or a new `Dice` implementation.', 'Game loop.'],
          ['Must roll exactly to finish / bounce back', 'Choose `ExactFinish` or `BounceBack`; add another `MoveRule` for "need a 1 to start".', 'Everything else.'],
          ['Six gives an extra turn, three sixes lose the turn', 'A stateful `TurnPolicy` that counts consecutive sixes (extra turns are back to back, so one counter will do) and refuses a third extra turn. Cancelling the third move itself also changes the game loop.', 'Board and dice.'],
          ['Snakes that bite only some players, power-ups, trap cells', 'Make `Board.resolve` an interface `CellEffect` and attach effects by cell.', 'Players and dice.'],
          ['Live scoreboard, replay log', 'Observer: `GameListener.onTurn(TurnResult)`; replay is the list of `TurnResult`s.', 'Rules.'],
          ['Bots', 'Dice is already random; for decision games add a `Player` strategy interface.', 'Game state.'],
          ['Tic-Tac-Toe on N by N with K in a row', 'Replace counters with directional scan from the last move.', '`place` signature and callers.'],
          ['Computer opponent', 'A `Player`/`Strategy` interface choosing a cell; minimax for 3 by 3, heuristics or Monte Carlo search for larger boards.', 'Game state class.'],
          ['Undo', 'Keep a stack of moves; undo subtracts the sign from the counters that cell touched, clears it, and restores `turn`, `state` and `moves`.', 'Validation.']
        ], caption: 'Open/Closed: new rules are new classes.' }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency',
      blocks: [
        { t: 'p', text: "Board games are inherently turn-based, so concurrency is mostly about **making a turn atomic** when several callers (network handlers, UI threads, bots) can reach the same game object." },
        { t: 'list', ordered: false, items: [
          "**Two requests for the same turn (a double click).** Unsynchronized, both read `turn == X` and pass validation, then one overwrites the other or the counters double-count. `place` is `synchronized` and takes the player's mark, so the second X request finds that it is now O's turn and is rejected, even for a different cell.",
          "**Check-then-act on game over.** Thread A wins and sets the state while thread B has just passed `state != IN_PROGRESS`. Both validation and update are inside the same critical section.",
          "**Queue corruption in Snakes and Ladders.** `ArrayDeque` is not thread-safe. Two concurrent `playTurn` calls could poll the same player or lose one. The whole turn is `synchronized`.",
          "**Visibility.** `status()` and `winner()` are also synchronized (or the fields would be volatile) so a reader thread sees the final state.",
          "**Wrong player moves.** The game, not the caller, decides whose turn it is; `place` only checks the caller's claim. `playTurn()` as written takes no identity, so a server must pass the requesting player and reject anyone who is not at the head of the queue. A move number also stops an old retry from being applied a round later."
        ] },
        { t: 'compare', title: 'Lock granularity: per game vs global', items: [
          { name: 'One lock per game instance (ours)', pros: ['Different games run fully in parallel', 'Tiny critical sections', 'Trivial to reason about'], cons: ['None worth mentioning; a turn is inherently serial'], useWhen: 'Always for a single game.' },
          { name: 'One lock for a game server managing many games', pros: ['Simple'], cons: ['All games serialise on one lock: a global bottleneck'], useWhen: 'Never beyond a prototype; keep the registry concurrent (`ConcurrentHashMap<gameId, Game>`) and lock per game.' }
        ] },
        { t: 'callout', kind: 'sde2', text: "A game is a tiny state machine; the only way to ruin it concurrently is to let two moves interleave. One lock per game plus validate-then-update in one critical section is the complete answer. Reaching for lock-free code here is over-engineering." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed (online multiplayer).** The game object becomes server-side state keyed by a game id; clients are thin and send intents (`roll`, `place(row, col)`, with identity taken from the session) over WebSocket ([[realtime-comms]]); the server validates and broadcasts the new state to both players. Because a game has exactly one writer at a time, route all moves for a game id to the same server (consistent hashing on game id, see [[consistent-hashing]]), keep the live state in memory, and persist each move to a store (an append-only move list per game) so a crashed server can rebuild by replay. Make moves idempotent with a move number so a retried `place` is not applied twice. Matchmaking, spectators and leaderboards are separate services.",
          "**What if a ladder ends at the head of a snake?** We reject chains in `Board`. If the interviewer wants them, resolve repeatedly until a fixed point, but then you must also detect cycles (two cells pointing at each other) with a visited set or by validating the graph on construction.",
          "**How do you guarantee the game terminates?** With `ExactFinish`, a random die and a board where the last cell stays reachable, it terminates with probability 1 but has no fixed bound; snakes can drag players back. For tests use `FixedDice`; for production add a turn limit if a draw rule is needed.",
          "**How would you simulate a million games to estimate the average length?** Games are independent, so run them in parallel with a thread per core and a per-thread `Random`; the design already supports this because each game holds its own state.",
          "**Tic-Tac-Toe: why not just scan?** Scanning costs O(N) per move for the row, column and two diagonals, which is fine for N=3 and a good first answer. The counters give O(1) and are the natural answer when N is large or the engine is used inside a search that makes millions of moves.",
          "**How would you build an unbeatable 3 by 3 opponent?** Minimax over at most 9 plies (at most 9! = 362,880 move sequences, fewer with alpha-beta pruning). The `place`/undo pair is exactly the operation minimax needs; make undo cheap by reversing the counters.",
          "**How do you test it?** Inject `FixedDice` and assert positions after each turn; test boundary cases: overshoot, landing on a snake head at the last-but-one cell, a jump to the last cell, a full board draw, and out-of-turn or repeated moves."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Modelling', '`Cell`, `Snake`, `Ladder` classes with no behaviour', 'Cells are ints; snake and ladder unified as `Jump`; every class justified by state or behaviour'],
          ['Variation points', 'Hard-coded rules and `new Random()`', 'Dice, MoveRule and TurnPolicy injected; names the variants before being asked'],
          ['Validation', 'Trusts the board', 'Rejects chained jumps, duplicate starts, jumps from the last cell at construction'],
          ['Tic-Tac-Toe cost', 'Rescans the board each move', 'Signed counters, O(1) per move, explains the limits for K-in-a-row'],
          ['Concurrency', 'Not mentioned', 'Turn is one atomic critical section; lock per game, not global; idempotent move numbers online'],
          ['Testing', 'Plays by hand', 'FixedDice, deterministic assertions on boundary cases'],
          ['Extension', 'Rewrites the loop for each variant', 'Each requested change is one new class; honest about the ones that touch the model']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Model only what has state or behaviour: board cells are ints, and a snake and a ladder are one Jump record whose direction is the only difference.',
    'Inject the things that vary or are random: Dice, MoveRule (exact finish or bounce back) and TurnPolicy (extra turn on six); tests then use FixedDice.',
    'Validate the board at construction so chains, duplicate starts and impossible jumps never become infinite loops at runtime.',
    'N by N Tic-Tac-Toe keeps a signed counter per row, column and the two diagonals; a win is any counter reaching magnitude N, which is O(1) per move with O(N) extra memory beside the grid.',
    'For K-in-a-row on a large board the counters no longer apply; scan outward from the last move in four directions instead.',
    'A turn must be atomic: validate and update inside one synchronized section, with one lock per game instance.',
    'Online multiplayer is the same game object as server-side state with a single writer per game id, idempotent move numbers and a persisted move log.'
  ],
  interviewQuestions: [
    { q: 'Design Snakes and Ladders so that rules such as overshoot handling and extra turns can change.', level: 'SDE-1/SDE-2', hint: 'Which decisions will a product manager change next month?', answer: ['Board with validated jumps (snake and ladder as one Jump), Player, Dice interface, game with a turn queue.', 'MoveRule (exact finish or bounce back) and TurnPolicy (extra turn on six) as strategies injected into the game.', 'Inject FixedDice for deterministic tests; keep playTurn synchronized and return an immutable TurnResult.'] },
    { q: 'Make Tic-Tac-Toe win detection O(1) for an N by N board.', level: 'SDE-2', hint: 'What aggregate tells you a line is full of one player?', answer: ['Keep int tallies per row, per column and two for the diagonals, adding +1 for X and -1 for O on each move.', 'A line is won when its tally has absolute value N; a draw is moves == N squared.', 'Time O(1), O(N) extra memory beside the grid; explain that K-in-a-row variants need a directional scan from the last move.'] },
    { q: 'Two players click at the same moment on the same Tic-Tac-Toe cell. What happens and how do you make it correct?', level: 'SDE-2', hint: 'Where must validation and update live?', answer: ['Without synchronisation both pass the occupancy check and counters are double-counted.', 'Validate-and-update inside one synchronized method (lock per game); the loser gets a rejected move.', 'Online, add a move number so retried requests are idempotent and the server authoritatively decides whose turn it is.'] },
    { q: 'How would you extend Tic-Tac-Toe to play against the computer?', level: 'SDE-2', hint: 'Which operation does a search need?', answer: ['Introduce a Player/strategy interface that chooses a cell given the game state.', 'For 3 by 3, minimax with alpha-beta pruning; it needs cheap place and undo, which the counters support by subtracting the sign.', 'For large boards use heuristics or Monte Carlo tree search and a depth limit.'] }
  ],
  quiz: [
    { q: 'On a 4 by 4 board X holds (0,0), (1,1), (2,2) and now plays (3,3). Which counter detects the win?', options: ['The row counter, tally 4', 'The anti-diagonal counter, tally -4', 'The main diagonal counter, tally +4', 'No counter; a full scan is required'], answer: 2, explain: 'Cells with row == col lie on the main diagonal, and each X adds +1, so four X marks give +4 = N. The anti-diagonal holds cells with row + col == N - 1 and is a separate counter.' },
    { q: 'Why do the signed counters never produce a false win when a row has two X and one O on a 3 by 3 board?', options: ['The tally is +1 (2 minus 1), and only +3 or -3 means a full line', 'The O is ignored', 'Counters reset on every move', 'The row is checked by scanning as well'], answer: 0, explain: 'Each O subtracts one, so a mixed line can never reach magnitude N; only an all-X line sums to +N and an all-O line to -N.' },
    { q: 'You implement a six giving an extra turn by calling playTurn again from inside playTurn. What goes wrong?', options: ['Nothing; recursion is fine', 'The current player is already off the queue, so the inner call moves the next player; requeue at the front instead', 'The dice becomes deterministic', 'The board rejects the jump'], answer: 1, explain: 'The loop polls the current player before rolling and requeues afterwards, so a nested playTurn takes whoever is next: the wrong player gets the bonus. It also recurses on a run of sixes. Putting the player at the front of the queue keeps one turn per call.' },
    { q: 'A board has a ladder 4 to 14 and a snake 14 to 2. A player lands on 4. What does a game that resolves jumps only once do, and what does one that resolves until stable do?', options: ['Both end on 14', 'Once: ends on 14. Until stable: ends on 2 (and could loop on a cycle)', 'Once: ends on 2. Until stable: ends on 14', 'Both end on 4'], answer: 1, explain: 'Single resolution stops at 14. Repeating until no jump applies reaches 2, and two jumps pointing at each other would loop forever. That is why the Board constructor rejects chains.' },
    { q: 'Which design makes unit-testing a full Snakes and Ladders game deterministic?', options: ['Seeding the global Random in a static block', 'Calling Thread.sleep between turns', 'Running the game 1000 times and averaging', 'Injecting a Dice interface and using FixedDice in tests'], answer: 3, explain: 'Injection gives the test complete control of every roll, so positions can be asserted exactly. Global seeds couple tests to call order, and repeated runs only give statistical confidence.' }
  ],
  flashcards: [
    { front: 'Snake vs ladder: how many classes?', back: 'One. A Jump(from, to); to < from is a snake, to > from is a ladder.' },
    { front: 'Rules to inject in Snakes and Ladders', back: 'Dice (count, randomness), MoveRule (exact finish or bounce back) and TurnPolicy (extra turn on six).' },
    { front: 'Why validate the board at construction?', back: 'Chained or cyclic jumps and duplicate starts cause wrong results or infinite loops later; fail fast instead.' },
    { front: 'O(1) Tic-Tac-Toe win check', back: 'Keep signed tallies per row, column and both diagonals (+1 X, -1 O); a win is a tally with absolute value N.' },
    { front: 'Cost of the counter approach', back: 'O(1) time per move and O(N) extra memory (the grid is still N by N), versus O(N) per move to rescan lines.' },
    { front: 'When do the counters fail?', back: 'K-in-a-row on a larger board: a win is a partial line, so scan outward from the last move in four directions.' },
    { front: 'Why is a turn synchronized?', back: 'Validate-and-update must be one atomic step, otherwise two moves can interleave and corrupt the queue or counters; one lock per game.' },
    { front: 'How is online multiplayer modelled?', back: 'Server-side authoritative game state, one writer per game id, idempotent move numbers, persisted move log, state pushed over WebSocket.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'ArrayDeque (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/ArrayDeque.html', supports: 'ArrayDeque is not thread-safe without external synchronization.' },
    { title: 'JLS 17, chapter 17: Threads and Locks', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'Unlocking a monitor happens-before later locking of it, and a volatile write happens-before later reads.' },
  ],
  resources: [
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'The pattern behind MoveRule and TurnPolicy: swap rules without touching the loop.', free: true },
    { title: 'State pattern', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring.Guru', why: 'When a game status outgrows an enum and deserves state classes.', free: true },
    { title: 'Observer pattern', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring.Guru', why: 'How to add scoreboards and replays on top of playTurn without changing it.', free: true }
  ]
});
