SDH.addTopic({
  id: 'lld-chess',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Chess',
  subtitle: 'Polymorphic pieces generate their own moves, a Command makes every move undoable, and check detection falls out of try-and-undo.',
  level: 2,
  minutes: 55,
  importance: 2,
  tags: ['lld', 'chess', 'polymorphism', 'command-pattern', 'move-generation', 'undo', 'java'],
  prereqs: ['oop-principles', 'patterns-behavioral', 'lld-interview-framework'],
  related: ['lld-snake-ladder', 'lld-elevator', 'lld-vending-machine', 'solid', 'uml-and-modeling', 'concurrency-basics'],
  summary: 'Design a two-player chess game: a board, six kinds of pieces that each know how they move, move validation including not leaving your own king in check, turn management, check, checkmate and stalemate detection, and undo via the Command pattern. Castling and en passant are discussed as extensions with the extra state they need.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a chess game for two players. The system keeps an 8x8 board, lets players alternate moves, rejects illegal ones, detects check, checkmate and stalemate, and keeps a move history so a move can be undone." },
        { t: 'p', text: "Chess looks huge, and candidates freeze trying to implement every rule. The skill being tested is **scoping and decomposition**. Each piece type moves by a different rule, which begs for polymorphism. 'Is this move legal?' has two layers: *does the piece move that way* (the piece's job) and *does it leave my king attacked* (the game's job). Undo and the legality test share a mechanism: **apply a move, inspect, and take it back**. That is the Command pattern earning its keep rather than being name-dropped." },
        { t: 'callout', kind: 'interview', title: 'Scope it explicitly', text: "State at the start: 'I will implement standard piece movement, turns, check, checkmate, stalemate and undo. Castling, en passant, promotion choice and draw-by-repetition are extensions; I will show where they plug in.' Interviewers reward a clear boundary far more than a half-working full rulebook." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "Two humans on one machine, or networked or AI? (Two players; the API takes a move and returns an outcome. Network and AI sit on top.)",
          "Which rules? (All piece movement, captures, turn order, check, checkmate, stalemate. Castling, en passant, underpromotion and draw rules out of scope but extensible.)",
          "Pawn promotion? (Automatic queen for simplicity; choice is an extension.)",
          "Do we need undo and a move history? (Yes, undo any number of moves.)",
          "Move input format? (A pair of squares like e2 to e4; algebraic notation is a parsing layer.)",
          "Clocks, resignation, draw offers? (Out of scope.)",
          "Is the game used by many viewers concurrently? (Yes; reads must be consistent, writes validated by turn.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Standard starting position; white moves first and turns alternate.",
          "A move is legal only if the piece can move that way, the path rules are respected, the player owns the piece and it is their turn, and the mover's king is not in check after the move.",
          "Captures remove the opposing piece. A pawn reaching the last rank becomes a queen.",
          "After each move, determine the status for the side to move: ACTIVE, CHECK, CHECKMATE or STALEMATE.",
          "Undo restores the previous position and turn.",
          "Illegal attempts produce clear errors and leave the state unchanged."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Correctness:** a rejected move never changes the board.",
          "**Extensible:** new rules (castling, en passant) and new piece behaviour without rewriting the Game.",
          "**Thread-safe:** the two players and spectators call the same game concurrently.",
          "**Testable:** positions can be set up and moves replayed deterministically.",
          "**Reasonable speed:** checkmate detection scans all moves; fine for interactive play, and we discuss faster representations."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Castling, en passant, underpromotion, fifty-move and repetition draws, insufficient material, clocks, PGN/FEN import and export, rating, matchmaking, AI engines, and the UI." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Square / coordinates', '`record Position(row, col)`', 'Immutable value with bounds validation and algebraic parsing ("e4").'],
          ['Color', '`enum Color` with `opposite()`', 'Closed set; used for turns and ownership.'],
          ['Piece (king ... pawn)', '`abstract class Piece` + 6 subclasses', 'Each type has genuinely different move rules: this is the textbook case where subclassing is correct, because the behaviour differs.'],
          ['Board', '`class Board`', 'Owns the 8x8 grid; answers `get`, `set`, `findKing`, `isAttacked`. No game rules about turns.'],
          ['Move (from, to)', '`class MoveCommand`', 'Encapsulates execute and undo and remembers what it captured or promoted. The Command pattern.'],
          ['Game, turn, status', '`class Game`, `enum GameStatus`', 'Orchestrates turns, validates legality, keeps the history stack and computes check/mate.'],
          ['Illegal move', '`IllegalMoveException`', 'A domain error carrying a human-readable reason.'],
          ['Player', '`Color` (or a `Player` record)', 'A name and a side; here the side is enough.'],
          ['Move history', '`Deque<MoveCommand>`', 'A stack gives undo for free.']
        ], caption: 'Subclass pieces because behaviour differs; do not subclass for labels (colors, statuses).' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`Game` **has a** `Board` and **has many** `MoveCommand` (history).",
          "`Board` **has many** `Piece` (up to 32) placed by `Position`.",
          "`Piece` **uses** `Board` read-only to generate moves; it never mutates the board.",
          "`MoveCommand` **mutates** the `Board` and remembers what to restore."
        ] },
        { t: 'callout', kind: 'tip', title: 'Who knows what', text: "A piece knows *how it moves* but not whose turn it is nor whether the king is safe: that would force every piece to understand check. The Game knows turns and king safety but not how a knight jumps. Splitting responsibilities this way is what keeps each class small." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Piece hierarchy: polymorphic move generation.',
          nodes: [
            { id: 'piece', label: 'Piece (abstract)', kind: 'external', sub: 'moves(), attacks(), color' },
            { id: 'king', label: 'King', kind: 'service' },
            { id: 'queen', label: 'Queen', kind: 'service' },
            { id: 'rook', label: 'Rook', kind: 'service' },
            { id: 'bishop', label: 'Bishop', kind: 'service' },
            { id: 'knight', label: 'Knight', kind: 'service' },
            { id: 'pawn', label: 'Pawn', kind: 'service' }
          ],
          edges: [
            { from: 'king', to: 'piece', label: 'extends' },
            { from: 'queen', to: 'piece', label: 'extends' },
            { from: 'rook', to: 'piece', label: 'extends' },
            { from: 'bishop', to: 'piece', label: 'extends' },
            { from: 'knight', to: 'piece', label: 'extends' },
            { from: 'pawn', to: 'piece', label: 'extends' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Game structure: Game orchestrates; MoveCommand mutates; Board stores.',
          nodes: [
            { id: 'game', label: 'Game', kind: 'service', sub: 'turn, status, move(), undo()' },
            { id: 'board', label: 'Board', kind: 'db', sub: 'grid, isAttacked' },
            { id: 'cmd', label: 'MoveCommand', kind: 'service', sub: 'execute(), undo()' },
            { id: 'hist', label: 'History stack', kind: 'queue', sub: 'Deque of MoveCommand' },
            { id: 'piece', label: 'Piece', kind: 'external' },
            { id: 'pos', label: 'Position', kind: 'db' }
          ],
          edges: [
            { from: 'game', to: 'board', label: 'has-one' },
            { from: 'game', to: 'hist', label: 'pushes' },
            { from: 'hist', to: 'cmd', label: 'has-many' },
            { from: 'cmd', to: 'board', label: 'mutates' },
            { from: 'board', to: 'piece', label: 'has-many' },
            { from: 'piece', to: 'pos', label: 'moves to' }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern / technique', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['Polymorphism (`moves` per piece type)', "Six piece types, six different rules. `board.get(p).moves(board, p)` needs no type checks. Sliding pieces share a `slide` helper, steppers a `step` helper.", "One big `switch (piece.type)` in a `MoveValidator`: every new piece or variant edits it, and rules for unrelated pieces share a file. Enum with abstract method: acceptable, but subclasses allow per-piece fields (pawn direction)."],
          ['Command: `MoveCommand`', "Undo, and 'try the move, check king safety, take it back' used for both validation and checkmate detection. The command remembers the captured piece and promotion.", "Copying the whole board before each move: simple, but allocation heavy when probing every candidate move for checkmate. Storing diffs in the Game: the same idea without the pattern's clarity."],
          ['Separation of pseudo-legal and legal moves', "Pieces generate pseudo-legal moves (ignoring king safety). The Game filters by checking whether the king is attacked after execution.", "Each piece checking king safety itself: every piece needs a reference to the whole game and the logic is duplicated six times."],
          ['Immutable `Position` record', "Safe map key, no aliasing bugs when passed around moves.", "int[2] arrays: no equality, no validation."],
          ['Static factory method (`Board.standard()`)', "One place that knows the starting layout.", "Setup scattered across the constructor and Game."],
          ['Enum for `GameStatus`', 'Result of evaluating a position; no behaviour.', "State pattern for the game: overkill, since each status has no behaviour except 'game over' checks."]
        ], caption: 'Command and polymorphism are covered in [[patterns-behavioral]] and [[oop-principles]].' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Rows run 0..7 for ranks 1..8 and columns 0..7 for files a..h. White starts on rows 0 and 1. `Piece.moves` returns **pseudo-legal** destinations; `Piece.attacks` differs only for the pawn (a pawn attacks diagonally even onto an empty square, which matters for check detection). `Game` applies a `MoveCommand`, tests king safety and undoes it if the move is illegal. Every move and undo bumps a `version` number, so a client can say which position its move was chosen on." },
        { t: 'code', lang: 'java', caption: '1. Value types, board and pieces',
          code: `import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

enum Color {
    WHITE, BLACK;

    Color opposite() { return this == WHITE ? BLACK : WHITE; }
}

record Position(int row, int col) {
    Position {
        if (!inBounds(row, col)) throw new IllegalArgumentException("Off board: " + row + "," + col);
    }

    static boolean inBounds(int row, int col) { return row >= 0 && row < 8 && col >= 0 && col < 8; }

    /** "e2" -> row 1, col 4. */
    static Position parse(String square) {
        if (square.length() != 2) throw new IllegalArgumentException("Bad square: " + square);
        return new Position(square.charAt(1) - '1', square.charAt(0) - 'a');
    }

    @Override
    public String toString() { return "" + (char) ('a' + col) + (row + 1); }
}

final class Dirs {
    private Dirs() {}

    static final int[][] ORTHOGONAL = { {1, 0}, {-1, 0}, {0, 1}, {0, -1} };
    static final int[][] DIAGONAL = { {1, 1}, {1, -1}, {-1, 1}, {-1, -1} };
    static final int[][] ALL = { {1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1} };
    static final int[][] KNIGHT = { {2, 1}, {2, -1}, {-2, 1}, {-2, -1}, {1, 2}, {1, -2}, {-1, 2}, {-1, -2} };
}

abstract class Piece {
    private final Color color;

    Piece(Color color) { this.color = color; }

    Color color() { return color; }

    /** Uppercase letter; the board prints black pieces in lowercase. */
    abstract char symbol();

    /** Pseudo-legal destinations. Ignores whether the mover's own king ends up in check. */
    abstract List<Position> moves(Board board, Position from);

    /** Attacked squares, as needed for check tests. Pawns override this. Squares held by own pieces are
     *  left out, which is safe because a king is only tested after it has moved there. */
    List<Position> attacks(Board board, Position from) { return moves(board, from); }

    /** Sliding pieces: walk each direction until blocked; capture the first enemy piece. */
    protected List<Position> slide(Board board, Position from, int[][] directions) {
        List<Position> out = new ArrayList<>();
        for (int[] d : directions) {
            int r = from.row() + d[0];
            int c = from.col() + d[1];
            while (Position.inBounds(r, c)) {
                Position p = new Position(r, c);
                Piece occupant = board.get(p);
                if (occupant == null) {
                    out.add(p);
                } else {
                    if (occupant.color() != color) out.add(p);
                    break;
                }
                r += d[0];
                c += d[1];
            }
        }
        return out;
    }

    /** Stepping pieces: one hop per offset, onto an empty square or an enemy. */
    protected List<Position> step(Board board, Position from, int[][] offsets) {
        List<Position> out = new ArrayList<>();
        for (int[] o : offsets) {
            int r = from.row() + o[0];
            int c = from.col() + o[1];
            if (!Position.inBounds(r, c)) continue;
            Position p = new Position(r, c);
            Piece occupant = board.get(p);
            if (occupant == null || occupant.color() != color) out.add(p);
        }
        return out;
    }
}

class Rook extends Piece {
    Rook(Color c) { super(c); }
    char symbol() { return 'R'; }
    List<Position> moves(Board b, Position from) { return slide(b, from, Dirs.ORTHOGONAL); }
}

class Bishop extends Piece {
    Bishop(Color c) { super(c); }
    char symbol() { return 'B'; }
    List<Position> moves(Board b, Position from) { return slide(b, from, Dirs.DIAGONAL); }
}

class Queen extends Piece {
    Queen(Color c) { super(c); }
    char symbol() { return 'Q'; }
    List<Position> moves(Board b, Position from) { return slide(b, from, Dirs.ALL); }
}

class Knight extends Piece {
    Knight(Color c) { super(c); }
    char symbol() { return 'N'; }
    List<Position> moves(Board b, Position from) { return step(b, from, Dirs.KNIGHT); }
}

class King extends Piece {
    King(Color c) { super(c); }
    char symbol() { return 'K'; }
    List<Position> moves(Board b, Position from) { return step(b, from, Dirs.ALL); }
}

class Pawn extends Piece {
    Pawn(Color c) { super(c); }
    char symbol() { return 'P'; }

    private int forward() { return color() == Color.WHITE ? 1 : -1; }
    private int startRow() { return color() == Color.WHITE ? 1 : 6; }

    @Override
    List<Position> moves(Board board, Position from) {
        List<Position> out = new ArrayList<>();
        int oneRow = from.row() + forward();
        if (Position.inBounds(oneRow, from.col()) && board.get(new Position(oneRow, from.col())) == null) {
            out.add(new Position(oneRow, from.col()));
            int twoRow = from.row() + 2 * forward();
            if (from.row() == startRow() && board.get(new Position(twoRow, from.col())) == null) {
                out.add(new Position(twoRow, from.col()));
            }
        }
        for (Position diag : attacks(board, from)) { // diagonal move only when capturing
            Piece target = board.get(diag);
            if (target != null && target.color() != color()) out.add(diag);
        }
        return out;
    }

    @Override
    List<Position> attacks(Board board, Position from) {
        List<Position> out = new ArrayList<>();
        for (int dc : new int[] {-1, 1}) {
            int r = from.row() + forward();
            int c = from.col() + dc;
            if (Position.inBounds(r, c)) out.add(new Position(r, c));
        }
        return out;
    }
}

class Board {
    private final Piece[][] grid = new Piece[8][8];

    static Board standard() {
        Board b = new Board();
        for (Color color : Color.values()) {
            int back = color == Color.WHITE ? 0 : 7;
            int pawns = color == Color.WHITE ? 1 : 6;
            Piece[] backRank = { new Rook(color), new Knight(color), new Bishop(color), new Queen(color),
                    new King(color), new Bishop(color), new Knight(color), new Rook(color) };
            for (int col = 0; col < 8; col++) {
                b.grid[back][col] = backRank[col];
                b.grid[pawns][col] = new Pawn(color);
            }
        }
        return b;
    }

    Piece get(Position p) { return grid[p.row()][p.col()]; }
    void set(Position p, Piece piece) { grid[p.row()][p.col()] = piece; }

    List<Position> positionsOf(Color color) {
        List<Position> out = new ArrayList<>();
        for (int r = 0; r < 8; r++) {
            for (int c = 0; c < 8; c++) {
                if (grid[r][c] != null && grid[r][c].color() == color) out.add(new Position(r, c));
            }
        }
        return out;
    }

    Position findKing(Color color) {
        for (Position p : positionsOf(color)) {
            if (get(p) instanceof King) return p;
        }
        throw new IllegalStateException("No king for " + color);
    }

    boolean isAttacked(Position target, Color by) {
        for (Position from : positionsOf(by)) {
            if (get(from).attacks(this, from).contains(target)) return true;
        }
        return false;
    }

    @Override
    public String toString() {
        StringBuilder sb = new StringBuilder();
        for (int r = 7; r >= 0; r--) {
            sb.append(r + 1).append(' ');
            for (int c = 0; c < 8; c++) {
                Piece p = grid[r][c];
                char ch = p == null ? '.' : (p.color() == Color.WHITE ? p.symbol() : Character.toLowerCase(p.symbol()));
                sb.append(ch).append(' ');
            }
            sb.append('\\n');
        }
        return sb.append("  a b c d e f g h").toString();
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. Command and game orchestration',
          code: `class IllegalMoveException extends RuntimeException {
    IllegalMoveException(String message) { super(message); }
}

enum GameStatus { ACTIVE, CHECK, CHECKMATE, STALEMATE }

/** Command: knows how to apply a move and exactly how to take it back. */
class MoveCommand {
    private final Board board;
    private final Position from;
    private final Position to;
    private Piece moved;
    private Piece captured;

    MoveCommand(Board board, Position from, Position to) {
        this.board = board;
        this.from = from;
        this.to = to;
    }

    void execute() {
        moved = board.get(from);
        captured = board.get(to);
        board.set(from, null);
        boolean promotes = moved instanceof Pawn && (to.row() == 0 || to.row() == 7);
        board.set(to, promotes ? new Queen(moved.color()) : moved); // auto-queen
    }

    void undo() {
        board.set(from, moved); // the original pawn comes back if it had promoted
        board.set(to, captured);
    }

    @Override
    public String toString() { return from + "-" + to + (captured != null ? "x" : ""); }
}

class Game {
    private final Board board = Board.standard();
    private final Deque<MoveCommand> history = new ArrayDeque<>();
    private Color turn = Color.WHITE;
    private GameStatus status = GameStatus.ACTIVE;
    private int version; // only ever goes up: each move and each undo

    synchronized int version() { return version; }

    /** For network clients: rejects a duplicate or delayed request chosen on an older position. */
    synchronized void move(int expectedVersion, Color player, String from, String to) {
        if (expectedVersion != version) {
            throw new IllegalMoveException("Stale request: position is at version " + version);
        }
        move(player, from, to);
    }

    synchronized void move(Color player, String from, String to) {
        move(player, Position.parse(from), Position.parse(to));
    }

    synchronized void move(Color player, Position from, Position to) {
        if (status == GameStatus.CHECKMATE || status == GameStatus.STALEMATE) {
            throw new IllegalMoveException("Game is over: " + status);
        }
        if (player != turn) throw new IllegalMoveException("Not " + player + "'s turn");
        Piece piece = board.get(from);
        if (piece == null || piece.color() != turn) {
            throw new IllegalMoveException("No " + turn + " piece on " + from);
        }
        if (!piece.moves(board, from).contains(to)) {
            throw new IllegalMoveException(piece.symbol() + " cannot move " + from + " to " + to);
        }
        MoveCommand command = new MoveCommand(board, from, to);
        command.execute();
        if (inCheck(turn)) { // try-and-undo: the move is only legal if our king is safe afterwards
            command.undo();
            throw new IllegalMoveException("Move leaves your king in check");
        }
        history.push(command);
        version++;
        turn = turn.opposite();
        status = evaluate();
    }

    synchronized boolean undo() {
        if (history.isEmpty()) return false;
        history.pop().undo();
        version++;
        turn = turn.opposite();
        status = evaluate();
        return true;
    }

    synchronized Color turn() { return turn; }
    synchronized GameStatus status() { return status; }
    synchronized String boardText() { return board.toString(); }
    synchronized String lastMove() { return history.isEmpty() ? "none" : history.peek().toString(); }

    private boolean inCheck(Color color) {
        return board.isAttacked(board.findKing(color), color.opposite());
    }

    /** Is there any pseudo-legal move that leaves our king safe? Probe each with execute/undo. */
    private boolean hasLegalMove(Color color) {
        for (Position from : board.positionsOf(color)) {
            for (Position to : board.get(from).moves(board, from)) {
                MoveCommand probe = new MoveCommand(board, from, to);
                probe.execute();
                boolean safe = !inCheck(color);
                probe.undo();
                if (safe) return true;
            }
        }
        return false;
    }

    private GameStatus evaluate() {
        boolean check = inCheck(turn);
        if (!hasLegalMove(turn)) return check ? GameStatus.CHECKMATE : GameStatus.STALEMATE;
        return check ? GameStatus.CHECK : GameStatus.ACTIVE;
    }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Driver: Fool\'s mate, an illegal move, undo (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        Game game = new Game();
        System.out.println(game.boardText());

        try {
            game.move(Color.WHITE, "e2", "e5"); // a pawn cannot jump three squares
        } catch (IllegalMoveException e) {
            System.out.println("illegal: " + e.getMessage());
        }
        try {
            game.move(Color.BLACK, "e7", "e5"); // not black's turn
        } catch (IllegalMoveException e) {
            System.out.println("illegal: " + e.getMessage());
        }

        game.move(Color.WHITE, "f2", "f3");
        game.move(Color.BLACK, "e7", "e5");
        game.move(Color.WHITE, "g2", "g4");
        System.out.println("status before mate: " + game.status() + ", turn " + game.turn());
        game.move(Color.BLACK, "d8", "h4");
        System.out.println("status: " + game.status() + " after " + game.lastMove());
        System.out.println(game.boardText());

        try {
            game.move(Color.WHITE, "a2", "a3");
        } catch (IllegalMoveException e) {
            System.out.println("illegal: " + e.getMessage());
        }
        game.undo();
        System.out.println("after undo: " + game.status() + ", turn " + game.turn() + ", last " + game.lastMove());
    }
}

/* Expected output:
8 r n b q k b n r
7 p p p p p p p p
6 . . . . . . . .
5 . . . . . . . .
4 . . . . . . . .
3 . . . . . . . .
2 P P P P P P P P
1 R N B Q K B N R
  a b c d e f g h
illegal: P cannot move e2 to e5
illegal: Not BLACK's turn
status before mate: ACTIVE, turn BLACK
status: CHECKMATE after d8-h4
8 r n b . k b n r
7 p p p p . p p p
6 . . . . . . . .
5 . . . . p . . .
4 . . . . . . P q
3 . . . . . P . .
2 P P P P P . . P
1 R N B Q K B N R
  a b c d e f g h
illegal: Game is over: CHECKMATE
after undo: ACTIVE, turn BLACK, last g2-g4
*/`
        }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'A legal move: validate, apply as a command, test king safety, evaluate the next player.',
          actors: [
            { id: 'p', label: 'Player' },
            { id: 'g', label: 'Game' },
            { id: 'pc', label: 'Piece' },
            { id: 'cmd', label: 'MoveCommand' },
            { id: 'b', label: 'Board' }
          ],
          steps: [
            { from: 'p', to: 'g', text: 'move(WHITE, f2, f3)' },
            { from: 'g', to: 'g', text: 'check turn, piece ownership' },
            { from: 'g', to: 'pc', text: 'moves(board, f2)' },
            { from: 'pc', to: 'g', text: 'pseudo-legal squares', dashed: true },
            { from: 'g', to: 'cmd', text: 'execute()' },
            { from: 'cmd', to: 'b', text: 'set(from, null); set(to, piece)' },
            { from: 'g', to: 'b', text: 'isAttacked(myKing, opponent)?', note: 'if yes: cmd.undo() and throw' },
            { from: 'g', to: 'g', text: 'push command, flip turn, evaluate() for next player' },
            { from: 'g', to: 'p', text: 'ok / new status', dashed: true }
          ] },
        { t: 'sequence', caption: 'Checkmate detection: probe every candidate move with execute/undo.',
          actors: [
            { id: 'g', label: 'Game.evaluate' },
            { id: 'b', label: 'Board' },
            { id: 'cmd', label: 'MoveCommand' }
          ],
          steps: [
            { from: 'g', to: 'b', text: 'isAttacked(king of side to move)', note: 'in check?' },
            { from: 'g', to: 'b', text: 'positionsOf(side)' },
            { from: 'g', to: 'cmd', text: 'probe: execute() each pseudo-legal move' },
            { from: 'g', to: 'b', text: 'isAttacked(king)? still in check?' },
            { from: 'g', to: 'cmd', text: 'undo()' },
            { from: 'g', to: 'g', text: 'any safe probe -> not mate; none and in check -> CHECKMATE; none and not in check -> STALEMATE' }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: castling, en passant and more',
      blocks: [
        { t: 'p', text: "Interviewers love 'now add castling'. The design handles it, but you must be explicit about **what extra state** each special move requires and **which class owns it**." },
        { t: 'table', head: ['Rule', 'Extra information needed', 'Where it plugs in'], rows: [
          ['Castling', "Whether the king and the chosen rook have ever moved (`hasMoved` flags); squares between them empty; king not in check, not passing through or landing on an attacked square.", "Move generation for `King` adds the castle destination (needs `board.isAttacked`, so pass a `RuleContext`; keep castling out of `attacks()` or the two recurse into each other). Execution moves two pieces, so introduce `CastleCommand extends MoveCommand` (or a `Move` type with kind CASTLE) whose `undo` restores both and the moved flags. The `hasMoved` flag must be restored on undo, so commands record previous flag values."],
          ['En passant', "The previous move (was it a two-square pawn advance, to which square?). The right lasts only for the immediate reply.", "`Game` passes `lastMove` to the pawn's move generation; execution removes the captured pawn from a different square than `to`, so an `EnPassantCommand` remembers that square for undo."],
          ['Promotion choice', "The chosen piece type.", "`move(...)` gets an optional `PieceType`; `MoveCommand` takes a promotion factory instead of hard-coding Queen."],
          ['Draw by repetition / fifty-move rule', "A position key per move (Zobrist hash or FEN-like string) and a half-move clock.", "`Game.evaluate` consults a `DrawRules` list (Strategy/Chain) using history."],
          ['Insufficient material', 'Piece counts.', 'Another `DrawRules` entry.'],
          ['Chess variants (Chess960, three-check)', "Different initial layouts and extra win conditions.", "`BoardFactory` interface for setup; a `GameRules` strategy for terminal conditions."],
          ['Move notation (SAN, PGN), FEN import/export', "Disambiguation rules, serialisation.", "A separate `NotationService` that converts strings to `(from, to, promotion)` and back; the engine stays notation-free."],
          ['Clock', 'Elapsed time per side.', "A `ChessClock` observing turn changes (Observer); `Game` unchanged except events."]
        ] },
        { t: 'h', text: 'A cleaner shape for special moves' },
        { t: 'p', text: "Once special moves exist, `Game.move(from, to)` is no longer enough because 'e1 to g1' may mean castling. The usual refactor is: pieces return `List<Move>` objects (each knowing its kind), the Game picks the matching `Move` for the user's input, and each `Move` creates its own `MoveCommand`. The move generator becomes the Factory for commands, so adding en passant is adding a move kind, not editing the Game." },
        { t: 'callout', kind: 'sde2', title: 'Be honest about the cost', text: "Because `Piece.moves` currently returns only destination squares, special rules force an API change (`List<Move>`). Say so. Recognising where your first abstraction is too thin, and knowing the refactor, is itself a senior signal." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'p', text: "Chess is turn-based, so interviewers sometimes skip this, but a networked game has two players and any number of spectators calling the same `Game` instance, and sometimes the same player twice (double click, retry after timeout)." },
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Both players move at once', "White and black submit simultaneously; both pass the turn check before either flips it.", "`Game.move` is `synchronized`: the turn check, execute, king-safety test and turn flip are one critical section. The second caller sees the new turn and gets 'Not BLACK's turn'."],
          ['Duplicate submission (retry)', "An immediate duplicate fails the turn check, but one that arrives several turns later, or after an undo, may be legal in the new position and be applied.", "The client sends the `version` it saw and the server rejects any other: optimistic concurrency (`move(expectedVersion, ...)`). See [[idempotency-exactly-once]]."],
          ['Spectator reads a half-applied move', "A reader renders the board between `set(from, null)` and `set(to, piece)` inside a command.", "Reads (`boardText`, `status`) take the same lock, or the game publishes immutable snapshots after each move."],
          ['Undo racing with a move', "Opponent moves while a player undoes: history and board diverge.", "`undo` is synchronized with `move`. In real play undo needs the opponent's consent (a protocol rule, not a lock)."],
          ['Probe moves visible to others', "Checkmate detection executes and undoes candidate moves on the live board; an unsynchronised reader could see them.", "Probes run inside the same critical section. If reads must not block, evaluate on a copy of the board."]
        ] },
        { t: 'compare', title: 'Granularity', items: [
          { name: 'One lock per Game (this design)', pros: ['Simple and correct', 'Games are independent, so a server scales with the number of games'], cons: ['Readers wait while a move is validated and evaluated (brief here)'], useWhen: 'default' },
          { name: 'Immutable snapshots + copy-on-write', pros: ['Readers never block', 'Trivial to replay and broadcast positions'], cons: ['Allocates a board per move; undo is just keeping old snapshots'], useWhen: 'many spectators or engine analysis' },
          { name: 'Single-threaded actor per game', pros: ['No locks; ordered event log per game', 'Natural for networking and persistence'], cons: ['Async request/response'], useWhen: 'online server with sessions' }
        ] },
        { t: 'p', text: "Because games share nothing, scale-out is trivial: route all requests for a game id to the same node (consistent hashing by game id, see [[consistent-hashing]]) so the per-game lock or actor stays local." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. How do you detect check, checkmate and stalemate?' },
        { t: 'p', text: "**Check:** the side to move has a king on a square attacked by any enemy piece (`isAttacked`). **Checkmate:** in check and no legal move exists. **Stalemate:** not in check and no legal move exists. A legal move is a pseudo-legal move after which your own king is not attacked, so we probe each candidate with execute, test, undo. Cost: at most a few dozen candidate moves in a typical position, each followed by one attack scan over up to 16 enemy pieces, and the search stops at the first safe move. That is easily fast enough for interactive play. Engines use incremental attack tables or bitboards." },
        { t: 'h', text: '2. How would you make move generation faster?' },
        { t: 'p', text: "Represent each piece type per color as a 64-bit mask (bitboards) and generate moves with shifts and precomputed attack tables (magic bitboards for sliders). Maintain king positions incrementally rather than scanning, and test legality with pin masks instead of execute/undo. This matters only for engines searching millions of positions per second, not for a rules service." },
        { t: 'h', text: '3. How would you add an AI opponent?' },
        { t: 'p', text: "A `MoveChooser` interface returning a move for a position. A first implementation uses minimax with alpha-beta pruning and an evaluation function (material, mobility, king safety). It uses the same `MoveCommand` execute/undo to walk the tree, which is why undo had to be cheap. The Game does not know if a player is human or AI (Strategy)." },
        { t: 'h', text: '4. How do you persist and resume a game?' },
        { t: 'p', text: "Store the move list (from, to, promotion) with a game id; the position is the replay of moves from the start. Periodically snapshot FEN strings for fast loading. Replaying is also how you implement analysis, time travel and audits. This is event sourcing in miniature ([[event-sourcing]])." },
        { t: 'h', text: '5. Now make it a distributed online chess service.' },
        { t: 'p', text: "A game is a small, strongly consistent state machine: route each game to one owner node (hash by game id) running a single-writer actor; clients connect over WebSockets, and moves are validated server-side only. Persist the move log to a database and publish events to spectators and analytics through a queue. For failover, another node rebuilds the game from the move log. Matchmaking, ratings and clocks are separate services. Never trust client-side validation." },
        { t: 'h', text: '6. Why subclass Piece when I could use an enum?' },
        { t: 'p', text: "Both work. Subclassing is justified because the types differ in behaviour and in data (pawn direction and start rank), and adding a fairy piece (archbishop) is one new class. An enum with `abstract moves(...)` per constant is equivalent for fixed sets and gives exhaustiveness checking. What I would not do is a `switch(type)` in a validator." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Scoping', 'Tries to code every rule, runs out of time.', 'States scope, delivers a working core, explains where each excluded rule plugs in.'],
          ['Pieces', 'One validator with a switch on piece type.', 'Polymorphic pieces with shared slide/step helpers; pawn attack vs move distinction.'],
          ['Legality', 'Checks the piece rule only.', 'Separates pseudo-legal from legal; try-and-undo for king safety; pinned pieces and moving into check handled for free.'],
          ['Undo', 'Copies the board each time or no undo.', 'Command remembering captured and promoted piece; reused for validation and mate detection.'],
          ['End states', "Checkmate = king can't move.", 'In-check plus no legal move; stalemate distinction; the king cannot capture protected pieces.'],
          ['Extensions', "'We would add an if for castling'.", 'Names the extra state (hasMoved, last move), the Move/Command refactor and how undo restores flags.'],
          ['Concurrency', 'Ignored.', 'Per-game lock or actor, optimistic move number for retries, consistent reads for spectators.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'Pieces are polymorphic move generators returning pseudo-legal squares; the Board stores them and answers attack queries. The Game validates turn and ownership, executes a MoveCommand, and rejects the move if the mover's king is then attacked, undoing the command. The same try-and-undo drives checkmate and stalemate detection. History is a stack of commands, so undo is one pop. Special moves need extra state and richer Move objects, which I would introduce when castling is requested.'" }
      ]
    }
  ],
  takeaways: [
    "Subclass Piece because move rules genuinely differ; share `slide` for rook, bishop and queen and `step` for knight and king.",
    "Split legality into pseudo-legal moves (the piece's job) and king safety (the Game's job): execute the move, test the king, undo if unsafe.",
    "Use the Command pattern for moves: execute and undo that remember the captured piece and promotion; reuse it for validation, mate detection and the undo stack.",
    "Pawns need separate attacks (diagonals even onto empty squares) and moves (forward pushes, diagonal only to capture).",
    "Checkmate = in check and no legal move; stalemate = not in check and no legal move.",
    "Castling and en passant need extra state (hasMoved flags, last move) and richer Move objects; state this and where it plugs in rather than half-implementing it.",
    "One lock (or actor) per game keeps turns, moves and reads consistent; use a position version number to reject duplicate or stale requests."
  ],
  interviewQuestions: [
    { q: 'Design chess: classes, how pieces move, and how you validate a move.', level: 'SDE-2', hint: 'Polymorphic pieces, Game filters by king safety.',
      answer: ['Position, Color, abstract Piece with moves/attacks, Board, MoveCommand, Game.', 'Piece generates pseudo-legal moves; Game verifies turn, ownership and that the mover king is safe after execute.', 'Undo the command if the king would be attacked.', 'Scope castling and en passant as extensions with the state they need.'] },
    { q: 'How do you implement undo and why the Command pattern?', level: 'SDE-2', hint: 'Remember what the move changed.',
      answer: ['MoveCommand stores moved piece and captured piece and knows how to restore both.', 'History is a stack; undo pops and flips the turn.', 'The same execute/undo is used to probe legality without copying the board.', 'Special moves become Command subclasses that restore their extra state.'] },
    { q: 'How do you detect checkmate?', level: 'SDE-2', hint: 'In check and no legal reply.',
      answer: ['Find the side to move king and test attacked-by-opponent.', 'Enumerate pseudo-legal moves; for each execute, test king safety, undo.', 'No safe move and in check is checkmate; no safe move and not in check is stalemate.', 'Pawn attacks are diagonal even on empty squares, so attacks() differs from moves().'] },
    { q: 'What additional state and design change does castling require?', level: 'SDE-2', hint: 'hasMoved flags; two pieces move; attacked squares.',
      answer: ['hasMoved flags on king and rooks, restored on undo.', 'Squares between empty and neither the king start, pass-through nor destination attacked.', 'Move generation must expose board attack queries; Moves become objects with a kind.', 'A CastleCommand moves two pieces and undoes both.'] },
    { q: 'Both players click at the same time in an online game. What goes wrong and how do you prevent it?', level: 'SDE-2', hint: 'Critical section on turn check plus apply.',
      answer: ['Both pass the turn check before either flips it.', 'Synchronise move (or use a single-writer actor per game).', 'A position version number (it also rises on undo) to reject duplicates and stale retries.', 'Route a game to one node by game id.'] }
  ],
  quiz: [
    { q: 'Why does Pawn override attacks() separately from moves()?',
      options: ['Pawns capture backwards', 'To make pawns faster', 'Because pawns cannot be captured', 'A pawn attacks diagonally even onto an empty square, but only moves diagonally when capturing, and pushes forward only onto empty squares'], answer: 3,
      explain: 'Check detection needs the squares a pawn threatens, which are the two forward diagonals regardless of occupancy. Its move set differs: forward pushes need empty squares and diagonals need an enemy. Using moves() for attacks would miss threats to empty squares (relevant for castling) and wrongly include pushes.' },
    { q: 'A move is pseudo-legal for a pinned bishop. What rejects it?',
      options: ['The Bishop class, which checks for pins', 'The Game: after executing the move the mover king is attacked, so the command is undone and the move rejected', 'The Board constructor', 'Nothing, pinned pieces may move'], answer: 1,
      explain: 'Pieces only know their geometry. King safety is a game-level rule applied uniformly by executing the move, testing the king, and undoing. Pins, moving into check and responding to check all fall out of this single test.' },
    { q: 'The side to move is not in check and has no legal move. What is the result?',
      options: ['Checkmate', 'The game continues', 'Stalemate', 'The opponent wins on time'], answer: 2,
      explain: 'Checkmate requires being in check. No legal moves while not in check is stalemate, a draw. Mixing them up is the commonest bug in evaluate().' },
    { q: 'Why is a probing execute/undo loop better than copying the board for each candidate move?',
      options: ['It uses less memory and avoids allocating a board per candidate, relying on a cheap, exact undo', 'Copying is not possible in Java', 'It avoids the need for a Board class', 'It makes illegal moves legal'], answer: 0,
      explain: 'Checkmate detection tries every candidate move. Copying 64 squares each time allocates heavily, while command undo restores exactly what the move changed. Correctness depends on undo being exact, including captured and promoted pieces.' },
    { q: 'After an undo of a move that promoted a pawn, what must be restored on the origin square?',
      options: ['A queen', 'The original pawn', 'Nothing', 'The captured piece'], answer: 1,
      explain: 'Execute replaced the pawn with a queen on the destination; undo must put the original pawn back on the origin and restore the destination to whatever was captured. Storing the moved piece (not the promoted one) in the command gives this naturally.' },
    { q: 'An online client retries "e2e4" after a timeout, and the first request had actually succeeded. How do you avoid applying a second, different move?',
      options: ['Send the position version the move was chosen on and reject requests for any other version', 'Ignore the turn check', 'Lock the whole server', 'Disable retries'], answer: 0,
      explain: 'The version is an optimistic concurrency check: a duplicate refers to an old position and is rejected. The turn check catches an immediate duplicate but not a delayed one, and a lock cannot tell a retry from a new request. The number must rise on undo too, or an old request becomes current again.' }
  ],
  flashcards: [
    { front: 'Why separate pseudo-legal moves from legal moves?', back: 'Pieces know geometry only. The Game applies a uniform rule: after the move, the mover king must not be attacked. This handles pins and moving into check without piece-specific code.' },
    { front: 'How do you detect checkmate vs stalemate?', back: 'Both: no legal move for the side to move. Checkmate if their king is attacked, stalemate if not.' },
    { front: 'Why Command for moves?', back: 'Execute/undo that remembers captured and promoted pieces gives undo, validation probes and mate detection without copying the board.' },
    { front: 'How do pawns differ from other pieces in move generation?', back: 'Direction depends on color, double step only from start row, forward moves need empty squares, diagonals only capture; attacks() returns diagonals regardless of occupancy.' },
    { front: 'What extra state does castling need?', back: 'hasMoved flags for king and rook (restored on undo), empty squares between, and king not in, through or into check.' },
    { front: 'What extra state does en passant need?', back: 'The previous move (two-square pawn advance and its target); execution removes a pawn from a square that is not the destination, so undo must remember it.' },
    { front: 'How do you keep a networked game consistent?', back: 'Single-writer per game (lock or actor), server-side validation, a position version to reject duplicates, route a game to one node.' }
  ],
  resources: [
    { title: 'Command pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/command', type: 'article', author: 'Refactoring Guru', why: 'Covers execute/undo and history stacks, exactly the structure used for moves.', free: true },
    { title: 'Chess Programming Wiki', url: 'https://www.chessprogramming.org/Main_Page', type: 'article', author: 'Chess Programming community', why: 'Deep reference for move generation, bitboards, and legality testing when you go beyond an interview design.', free: true },
    { title: 'Chess rules (FIDE Laws of Chess)', url: 'https://handbook.fide.com/chapter/E012023', type: 'docs', author: 'FIDE', why: 'The authoritative rule text for castling, en passant, promotion and draws.', free: true }
  ],
  viz: [],
  sources: [
    { title: 'FIDE Laws of Chess (handbook chapter E012023)', url: 'https://handbook.fide.com/chapter/E012023', supports: 'Pawn moves, en passant timing, promotion choice, castling conditions, check, checkmate, stalemate and dead-position draws.' },
    { title: 'Java SE 17 API: ArrayDeque', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/ArrayDeque.html', supports: 'ArrayDeque works as a stack but is not thread-safe and rejects null, so history is accessed only under the game lock.' },
    { title: 'Java Language Specification 17, chapter 17 (Threads and Locks)', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'synchronized methods on one Game give mutual exclusion and visibility between player and spectator threads.' }
  ],
  checked: '2026-12-13'
});
