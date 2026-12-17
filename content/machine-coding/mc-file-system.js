SDH.addMachine({
  id: "mc-file-system",
  title: "In-memory file system with search",
  subtitle: "Folders and files behind a shell-like API, typed errors, and search built from composable AND, OR and NOT filters.",
  level: 2,
  minutes: 90,
  topic: "lld-file-system",
  language: "java",
  brief: [
    {
      t: "p",
      text: "You are building the storage layer of a small in-memory shell. It keeps folders and files in a tree, supports the usual commands (`mkdir`, `cd`, `pwd`, `ls`, create, read, write, delete) with absolute and relative paths, and finds nodes with a search that can combine name, extension, size and modified-time conditions. Nothing touches a disk."
    },
    {
      t: "p",
      text: "`Api.java` already holds every type the tests use: the interface `FileSystemApi`, the record `NodeInfo`, the functional interface `Filter`, the builder interface `Filters`, and the exceptions. You write the classes behind them and return them from the two factories in `Solution.java`. How you structure your own classes is up to you; the tests only call the interfaces and the factories."
    },
    { t: "h", text: "The model" },
    {
      t: "list",
      ordered: false,
      items: [
        "One `FileSystemApi` instance is one file system with **one working directory**. It starts with only the root folder `/`, and the working directory starts at `/`.",
        "A node is a file or a folder. A file holds text; its **size is the number of characters** in it. A folder has size 0. Every node has a name, and a modified time taken from `clock.instant()` of the clock given to `Solution.create`.",
        "`NodeInfo(path, name, directory, size, modified)` is the read-only view of a node that `stat` returns and that every `Filter` receives. `path` is absolute (`/` for the root), `name` is the last component (empty for the root).",
        "The working directory is remembered as a **path**, not as a pointer to a node. If that folder is deleted, relative paths fail with `NotFoundException` until the caller does `cd` to an absolute path that exists."
      ]
    },
    { t: "h", text: "Operations (exact signatures from Api.java)" },
    {
      t: "table",
      head: ["Method", "Behaviour"],
      rows: [
        [
          "`void mkdir(String path, boolean parents)`",
          "Creates a folder. With `parents = false` every folder on the way must already exist and the target must not exist. With `parents = true` missing folders on the way are created, and a target that is already a **folder** (including `/`) is not an error."
        ],
        [
          "`void cd(String path)`",
          "Changes the working directory. The target must be a folder. On any failure the working directory is unchanged."
        ],
        [
          "`String pwd()`",
          "Absolute, normalised working directory: `/` or `/a/b`, never a trailing slash."
        ],
        [
          "`List<String> ls(String path)`",
          "For a folder: its children sorted by `String.compareTo` on the **name**, each folder written with a trailing `/` (`a/`, `a.txt`). For a file: a list holding only its name."
        ],
        [
          "`void createFile(String path)`",
          "Creates an empty file. The parent must be an existing folder; the name must be free."
        ],
        [
          "`void write(String path, String content)`",
          "Replaces the whole content of an existing file (it does not append and does not create)."
        ],
        ["`String read(String path)`", "Returns the content of a file."],
        [
          "`void delete(String path, boolean recursive)`",
          "Removes a file, an empty folder, or (with `recursive = true`) a folder and everything under it. `recursive` makes no difference for a file. Deleting `/` throws `IllegalArgumentException`."
        ],
        ["`NodeInfo stat(String path)`", "Describes one node."],
        [
          "`List<String> find(String start, Filter filter)`",
          "Walks `start` and everything under it and returns the **absolute paths** of the nodes the filter accepts."
        ]
      ],
      caption: "Every method accepts absolute and relative paths."
    },
    { t: "h", text: "Path rules" },
    {
      t: "list",
      ordered: false,
      items: [
        "A path starting with `/` is absolute; any other path is resolved against the working directory.",
        "Components are separated by `/`. Empty components (from `//` or a trailing slash) and `.` are skipped. `..` removes the previous component; **`..` at the root stays at the root** (`/../..` is `/`).",
        "Resolution is purely textual and happens before any lookup: `/a/b/../c` means `/a/c`. There are no links.",
        "Walking a path from the root, the first component that is missing gives `NotFoundException`; the first component that is a **file** where a folder is needed gives `NotADirectoryException`."
      ]
    },
    { t: "h", text: "Errors" },
    {
      t: "table",
      head: ["Exception", "When"],
      rows: [
        [
          "`NotFoundException`",
          "A path, or a folder on the way to it, does not exist. Includes `mkdir` without `parents` when a parent is missing, and `createFile` when the parent folder is missing."
        ],
        [
          "`AlreadyExistsException`",
          "`mkdir` or `createFile` on a path where a file or folder already exists. Also `mkdir(path, true)` when the target is an existing **file**."
        ],
        [
          "`NotADirectoryException`",
          "`cd` or `ls` through a file, or a file in the middle of any path (for example `createFile(\"/f.txt/x\")` or `mkdir(\"/f.txt/sub\", true)` when `/f.txt` is a file)."
        ],
        ["`IsADirectoryException`", "`read` or `write` on a folder."],
        [
          "`NotEmptyException`",
          "`delete` of a folder that has children when `recursive` is false."
        ],
        ["`IllegalArgumentException`", "`delete(\"/\", ...)`."]
      ],
      caption: "All five typed errors extend FsException. A call that fails changes nothing."
    },
    { t: "h", text: "Modified time" },
    {
      t: "list",
      ordered: false,
      items: [
        "A new file or folder gets `modified = clock.instant()`. `write` sets the file's `modified` to now.",
        "A folder's `modified` changes when a **direct child is added or removed** (`mkdir`, `createFile`, `delete`). Writing to a file, or changes deeper in the tree, do not change the parent folder's `modified`."
      ]
    },
    { t: "h", text: "Search" },
    {
      t: "list",
      ordered: false,
      items: [
        "`find` considers `start` itself and every node under it, files and folders. A file `start` is a tree of one node. A missing `start` gives `NotFoundException`.",
        "Results are the nodes' absolute paths, **sorted ascending with `String.compareTo` on the whole path string**. This is not the same as a depth-first order: `/a`, `/a-1`, `/a.txt`, `/a/b` is the sorted order because `-` and `.` sort before `/`.",
        "`Filters` builds the leaf filters. `nameLike(glob)` tests the node's **name**, files and folders alike: `*` matches any run of characters including none, every other character is literal (`.`, `(`, `[`, `+`, `?` are plain characters), the whole name must match, and matching is case-sensitive.",
        "`extension(ext)`: files only, name ends with `\".\" + ext`, case-sensitive, `ext` given without the dot. `sizeBetween(min, max)`: files only, both ends inclusive. `modifiedAfter(t)`: files and folders, strictly after `t`.",
        "`and`, `or` and `not` combine filters. `not(f)` is true exactly where `f` is false, folders and the start node included. Filters are immutable and may be reused for many searches.",
        "`Filter` is a functional interface over `NodeInfo`, so a caller can write their own (`n -> n.name().length() == 5`) and pass it to `find` or to `and`, `or`, `not`. Your search must accept any filter, not only the ones you built."
      ]
    },
    { t: "h", text: "Worked session" },
    {
      t: "code",
      lang: "text",
      caption: "Starts empty. fs = Solution.create(clock), f = Solution.filters(). Sizes are characters.",
      code: `fs.mkdir("/home/asha/docs", true)
fs.cd("/home/asha")
fs.pwd()                                  -> "/home/asha"
fs.createFile("notes.txt")
fs.write("notes.txt", "buy milk")         // size 8
fs.createFile("docs/report.pdf")
fs.write("docs/report.pdf", <5000 chars>) // size 5000
fs.ls(".")                                -> ["docs/", "notes.txt"]
fs.cd("docs/../docs/./..")
fs.pwd()                                  -> "/home/asha"
fs.cd("/../..")
fs.pwd()                                  -> "/"

fs.mkdir("/home/asha/docs", false)        -> AlreadyExistsException
fs.mkdir("/tmp/x", false)                 -> NotFoundException
fs.read("/home/asha/docs")                -> IsADirectoryException
fs.cd("/home/asha/notes.txt")             -> NotADirectoryException
fs.delete("/home/asha/docs", false)       -> NotEmptyException

fs.find("/", f.nameLike("*.txt"))                          -> ["/home/asha/notes.txt"]
fs.find("/", f.sizeBetween(100, 10000))                    -> ["/home/asha/docs/report.pdf"]
fs.find("/", f.or(f.extension("pdf"), f.nameLike("n*")))   -> ["/home/asha/docs/report.pdf", "/home/asha/notes.txt"]
fs.find("/home", f.not(f.extension("pdf")))
    -> ["/home", "/home/asha", "/home/asha/docs", "/home/asha/notes.txt"]   // folders and the start node are not pdf files`
    },
    {
      t: "callout",
      kind: "note",
      title: "Time box",
      text: "Aim for a working core in the first 45 minutes: tree, path resolution, the commands and the errors. Then search and filters, then thread safety. Run the tests early and often; they print one line per case."
    }
  ],
  requirements: [
    "Implement every method of `FileSystemApi` with the path rules, results and exact exception types in the brief; a failed call leaves the tree and the working directory unchanged.",
    "Resolve all paths through one shared routine that handles absolute versus relative, empty components, `.`, `..`, and `..` at the root.",
    "`mkdir` supports the `parents` flag; `createFile`, `write`, `read`, `delete` (with `recursive`), `stat`, `ls` and `pwd` behave as specified, including sorted `ls` with trailing slashes on folders.",
    "Record the modified time from the injected `Clock` on create and write, and update a folder's modified time when a direct child is added or removed.",
    "`find` returns absolute paths sorted by `String.compareTo`, includes the start node, and accepts any `Filter`, including ones written by the caller.",
    "Implement `nameLike` (with `*` only, every other character literal), `extension`, `sizeBetween`, `modifiedAfter`, `and`, `or` and `not` exactly as defined.",
    "Adding a new kind of filter must not require editing the tree, the commands or the search loop.",
    "The instance is safe for many threads at once: concurrent creators of one path yield exactly one success, and a search running during writes never throws and never returns a corrupt result."
  ],
  bonus: [
    "Make the file system thread-safe with a read-write lock: many readers in parallel, one writer, and a search that sees one consistent snapshot. Explain why a read lock cannot be upgraded.",
    "Add a result limit to search (`find(start, filter, limit)`) that stops walking once enough hits are found, without changing the filter classes.",
    "Add `nameLikeIgnoreCase`, or a case-insensitive flag, without touching the search.",
    "Add a new filter after the fact (for example `contentContains` or `ownedBy`) in a new class only, and show in your own test that `find`, `and`, `or` and `not` did not change.",
    "Support `?` and `[a-z]` in globs by changing only the glob-to-pattern function.",
    "Add `move` or `copy`, rejecting a move of a folder into its own subtree, and explain how you keep it atomic."
  ],
  rules: [
    "In memory only: no files, no database, no frameworks. Java 17 and the standard library only.",
    "Edit `Solution.java` and add your own files; keep `Api.java` and `Tests.java` as shipped (you may add helpers next to them).",
    "Run with `javac -d out *.java && java -cp out Tests`. All cases must print PASS before you score yourself.",
    "Write your own `main` or extra tests for the cases the shipped tests do not cover (for example the bonus items).",
    "Keep the code readable: small classes, meaningful names, no copy-pasted path handling.",
    "Time box: 90 minutes. Stop and score yourself when the clock runs out, even if a bonus item is unfinished."
  ],
  pitfalls: [
    "Splitting and joining path strings inside every command instead of one resolver; `..` at the root and trailing or double slashes then break in some commands only.",
    "A `Directory extends File` hierarchy or a file with a nullable children map, instead of a shared node base with folder and file as separate types.",
    "Keeping the working directory as a reference to a folder object, so a deleted working directory silently accepts new files.",
    "Building the glob with `String.replace(\"*\", \".*\")` and compiling it as a regular expression: dots, brackets and parentheses in names are then treated as pattern syntax.",
    "A search method with a parameter per criterion, or a switch over a criterion enum, so every new filter edits the search; or a `find` that returns depth-first order instead of sorting by full path.",
    "Check-then-act without a lock: two creators of the same name both pass the existence check, or a search iterates a `HashMap` or `TreeMap` while a writer changes it.",
    "Returning `null`, `false` or a generic `RuntimeException` instead of the typed errors, or leaving half-made folders behind after a failed `mkdir`.",
    "Taking the read lock and then calling a method that takes the write lock (a read-to-write upgrade), which deadlocks.",
    "Using `Instant.now()` instead of the injected clock, which makes modified-time behaviour untestable."
  ],
  files: [
    {
      name: "Api.java",
      role: "starter",
      note: "Interfaces, record, functional interface and exceptions. Compiles as given. Do not edit; read the comments, they are part of the spec.",
      code: `import java.time.Instant;
import java.util.List;

/** Base type of every file-system error. Each error below has its own subclass. */
class FsException extends RuntimeException {
    FsException(String message) { super(message); }
}

/** A path, or a folder on the way to it, does not exist. */
class NotFoundException extends FsException {
    NotFoundException(String message) { super(message); }
}

/** Something already exists at the path you tried to create. */
class AlreadyExistsException extends FsException {
    AlreadyExistsException(String message) { super(message); }
}

/** A file was used where a folder is needed (cd onto a file, or a file in the middle of a path). */
class NotADirectoryException extends FsException {
    NotADirectoryException(String message) { super(message); }
}

/** A folder was used where a file is needed (read or write on a folder). */
class IsADirectoryException extends FsException {
    IsADirectoryException(String message) { super(message); }
}

/** A non-empty folder was deleted without asking for a recursive delete. */
class NotEmptyException extends FsException {
    NotEmptyException(String message) { super(message); }
}

/**
 * A read-only snapshot of one node, handed to filters and returned by stat.
 * path is absolute ("/" for the root), name is the last component ("" for the root),
 * size is the content length in characters for a file and 0 for a folder.
 */
record NodeInfo(String path, String name, boolean directory, long size, Instant modified) {}

/** One yes/no question about a node. Search calls it once for every node it visits. */
@FunctionalInterface
interface Filter {
    boolean test(NodeInfo node);
}

/** Builders for the filters the brief names. Every method returns a new, reusable Filter. */
interface Filters {
    /** Name (last path component) matches the glob. '*' = any run of characters, including none. Whole name, case-sensitive. */
    Filter nameLike(String glob);

    /** Files only; the name ends with "." + ext (ext has no dot, case-sensitive). */
    Filter extension(String ext);

    /** Files only; min <= size <= max, both ends inclusive. */
    Filter sizeBetween(long min, long max);

    /** Files and folders; modified is strictly after t. */
    Filter modifiedAfter(Instant t);

    Filter and(Filter a, Filter b);

    Filter or(Filter a, Filter b);

    /** True exactly when f is false, for every node, folders included. */
    Filter not(Filter f);
}

/** One in-memory file system with one working directory. Starts with only the root "/". */
interface FileSystemApi {
    /** Creates a folder. See the brief for the exact rules of the parents flag. */
    void mkdir(String path, boolean parents);

    /** Changes the working directory. On failure the working directory is unchanged. */
    void cd(String path);

    /** The working directory as an absolute, normalised path: "/" or "/a/b" (no trailing slash). */
    String pwd();

    /** Folder: child names sorted by String.compareTo on the name, folders written with a trailing "/". File: a list holding just its name. */
    List<String> ls(String path);

    /** Creates an empty file. */
    void createFile(String path);

    /** Replaces the whole content of an existing file. Never creates the file. */
    void write(String path, String content);

    String read(String path);

    /** Deletes a file or folder. A non-empty folder needs recursive = true. The root cannot be deleted. */
    void delete(String path, boolean recursive);

    NodeInfo stat(String path);

    /** Absolute paths of every node at or under start that the filter accepts, sorted by String.compareTo on the full path. */
    List<String> find(String start, Filter filter);
}
`
    },
    {
      name: "Solution.java",
      role: "starter",
      note: "Stub factories. Replace the two TODO bodies with your implementation. Add your own classes in this file or in new files.",
      code: `import java.time.Clock;

/** The only file the tests call into. Return your own implementation from both factories. */
final class Solution {
    private Solution() {}

    /** A new, empty file system. Take every timestamp from the given clock (clock.instant()). */
    static FileSystemApi create(Clock clock) {
        throw new UnsupportedOperationException("TODO: return your implementation");
    }

    /** The filter builders. They do not depend on any file system instance. */
    static Filters filters() {
        throw new UnsupportedOperationException("TODO: return your filter builders");
    }
}
`
    },
    {
      name: "Tests.java",
      role: "tests",
      note: "Self-checking tests, never edited. Prints PASS or FAIL per case and a final RESULT line. Includes concurrency cases with a 10 s limit per task and a 90 s watchdog.",
      code: `import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Self-checking tests. Do not edit. They call only FileSystemApi, Filters and the two factories in Solution. */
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

    static class TestClock extends Clock {
        private volatile Instant now = Instant.parse("2026-01-01T00:00:00Z");
        void advanceDays(long d) { now = now.plus(Duration.ofDays(d)); }
        Instant day(long d) { return Instant.parse("2026-01-01T00:00:00Z").plus(Duration.ofDays(d)); }
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId z) { return this; }
        public Instant instant() { return now; }
    }

    static List<String> L(String... s) { return List.of(s); }

    static FileSystemApi fresh() { return Solution.create(new TestClock()); }

    /**
     * Sample tree (day 0 unless noted):
     * /docs/a.txt (11 chars, rewritten on day 10), /docs/b.log (2000), /docs/old/c.txt (3), /docs/old/a.txt.bak (1),
     * /src/Main.java (120), /src/Util.java (300, created day 10), /top.txt (1).
     */
    static FileSystemApi sample(TestClock c) {
        FileSystemApi fs = Solution.create(c);
        fs.mkdir("/docs/old", true);
        fs.mkdir("/src", false);
        fs.createFile("/docs/a.txt"); fs.write("/docs/a.txt", "hello");
        fs.createFile("/docs/b.log"); fs.write("/docs/b.log", "x".repeat(2000));
        fs.createFile("/docs/old/c.txt"); fs.write("/docs/old/c.txt", "abc");
        fs.createFile("/docs/old/a.txt.bak"); fs.write("/docs/old/a.txt.bak", "z");
        fs.createFile("/src/Main.java"); fs.write("/src/Main.java", "m".repeat(120));
        fs.createFile("/top.txt"); fs.write("/top.txt", "t");
        c.advanceDays(10);
        fs.write("/docs/a.txt", "hello world");
        fs.createFile("/src/Util.java"); fs.write("/src/Util.java", "u".repeat(300));
        return fs;
    }

    // ---------- cases ----------
    static void cases() {
        add("mkdir and ls: names sorted, folders end with a slash", () -> {
            FileSystemApi fs = fresh();
            eq(L(), fs.ls("/"), "ls of an empty root");
            fs.mkdir("/b", false); fs.mkdir("/a", false); fs.createFile("/c.txt"); fs.createFile("/a.txt");
            eq(L("a/", "a.txt", "b/", "c.txt"), fs.ls("/"), "ls /");
            eq(L(), fs.ls("/a"), "ls of an empty folder");
            fs.createFile("/bx"); fs.createFile("/B"); fs.createFile("/_");
            eq(L("B", "_", "a/", "a.txt", "b/", "bx", "c.txt"), fs.ls("/"), "String.compareTo order (uppercase first)");
        });

        add("mkdir with parents creates the whole chain and is idempotent on a folder", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/x/y/z", true);
            eq(L("y/"), fs.ls("/x"), "ls /x");
            eq(L("z/"), fs.ls("/x/y"), "ls /x/y");
            fs.mkdir("/x/y/z", true);
            fs.mkdir("/x/y/w", true);
            eq(L("w/", "z/"), fs.ls("/x/y"), "ls /x/y");
            fs.cd("/x");
            fs.mkdir("p/q", true);
            eq(L("p/", "y/"), fs.ls("."), "relative mkdir -p");
            fs.mkdir("/", true);
        });

        add("mkdir errors: exists, missing parent, file in the path", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/a", false); fs.createFile("/f.txt");
            expectThrows(AlreadyExistsException.class, () -> fs.mkdir("/a", false));
            expectThrows(AlreadyExistsException.class, () -> fs.mkdir("/f.txt", false));
            expectThrows(AlreadyExistsException.class, () -> fs.mkdir("/f.txt", true));
            expectThrows(NotFoundException.class, () -> fs.mkdir("/no/such", false));
            expectThrows(NotADirectoryException.class, () -> fs.mkdir("/f.txt/sub", false));
            expectThrows(NotADirectoryException.class, () -> fs.mkdir("/f.txt/sub/deeper", true));
            eq(L("a/", "f.txt"), fs.ls("/"), "failed calls change nothing");
        });

        add("cd and pwd with absolute, relative, dot, double slash and trailing slash", () -> {
            FileSystemApi fs = fresh();
            eq("/", fs.pwd(), "initial pwd");
            fs.mkdir("/home/asha/docs", true);
            fs.cd("/home/asha"); eq("/home/asha", fs.pwd(), "absolute");
            fs.cd("docs"); eq("/home/asha/docs", fs.pwd(), "relative");
            fs.cd(".."); eq("/home/asha", fs.pwd(), "..");
            fs.cd("./docs/../docs/."); eq("/home/asha/docs", fs.pwd(), "dots");
            fs.cd("../../asha//docs/"); eq("/home/asha/docs", fs.pwd(), "double and trailing slash");
            fs.cd("/"); eq("/", fs.pwd(), "root");
            fs.cd("home/asha/"); eq("/home/asha", fs.pwd(), "relative from root");
        });

        add("dot-dot at the root stays at the root", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/a", false); fs.createFile("/f.txt");
            fs.cd("/../.."); eq("/", fs.pwd(), "cd /../..");
            fs.cd(".."); eq("/", fs.pwd(), "cd .. at root");
            fs.cd("/a/../../../a"); eq("/a", fs.pwd(), "overshooting dot-dot");
            eq(fs.ls("/"), fs.ls("/../.."), "ls /../..");
            eq(L("a/", "f.txt"), fs.ls("/a/../../"), "ls /a/../../");
        });

        add("cd errors leave the working directory unchanged", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/d", false); fs.createFile("/f.txt");
            fs.cd("/d");
            expectThrows(NotFoundException.class, () -> fs.cd("/nope"));
            expectThrows(NotADirectoryException.class, () -> fs.cd("/f.txt"));
            expectThrows(NotFoundException.class, () -> fs.cd("missing/deeper"));
            eq("/d", fs.pwd(), "pwd after failed cd");
        });

        add("createFile: empty file, duplicates, missing parent, file used as folder", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/d", false);
            fs.createFile("/d/a.txt");
            eq("", fs.read("/d/a.txt"), "new file is empty");
            eq(0L, fs.stat("/d/a.txt").size(), "new file size");
            expectThrows(AlreadyExistsException.class, () -> fs.createFile("/d/a.txt"));
            expectThrows(AlreadyExistsException.class, () -> fs.createFile("/d"));
            expectThrows(NotFoundException.class, () -> fs.createFile("/zz/a.txt"));
            expectThrows(NotADirectoryException.class, () -> fs.createFile("/d/a.txt/b"));
            fs.cd("/d");
            fs.createFile("b.txt");
            eq(L("a.txt", "b.txt"), fs.ls("."), "relative createFile");
        });

        add("write replaces the content; read and stat report it", () -> {
            FileSystemApi fs = fresh();
            fs.createFile("/n.txt");
            fs.write("/n.txt", "hello");
            eq("hello", fs.read("/n.txt"), "read");
            eq(5L, fs.stat("/n.txt").size(), "size");
            fs.write("/n.txt", "hi");
            eq("hi", fs.read("/n.txt"), "overwrite, not append");
            eq(2L, fs.stat("/n.txt").size(), "size after overwrite");
            fs.write("/n.txt", "");
            eq(0L, fs.stat("/n.txt").size(), "size after empty write");
            NodeInfo i = fs.stat("/n.txt");
            eq("/n.txt", i.path(), "path"); eq("n.txt", i.name(), "name"); eq(false, i.directory(), "directory flag");
            NodeInfo r = fs.stat("/");
            eq("/", r.path(), "root path"); eq("", r.name(), "root name"); eq(true, r.directory(), "root is a directory");
        });

        add("read and write errors: folder, missing, file used as folder", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/d", false); fs.createFile("/f.txt");
            expectThrows(IsADirectoryException.class, () -> fs.read("/d"));
            expectThrows(IsADirectoryException.class, () -> fs.write("/d", "x"));
            expectThrows(NotFoundException.class, () -> fs.read("/missing"));
            expectThrows(NotFoundException.class, () -> fs.write("/missing", "x"));
            expectThrows(NotADirectoryException.class, () -> fs.read("/f.txt/x"));
            expectThrows(NotFoundException.class, () -> fs.stat("/missing"));
            eq(L("d/", "f.txt"), fs.ls("/"), "write did not create anything");
        });

        add("delete: files, empty folders, non-empty folders, recursive, root", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/d", false); fs.createFile("/d/a.txt"); fs.createFile("/e.txt"); fs.mkdir("/empty", false);
            expectThrows(NotEmptyException.class, () -> fs.delete("/d", false));
            eq(L("a.txt"), fs.ls("/d"), "refused delete changes nothing");
            fs.delete("/e.txt", false);
            expectThrows(NotFoundException.class, () -> fs.read("/e.txt"));
            expectThrows(NotFoundException.class, () -> fs.delete("/e.txt", false));
            fs.delete("/empty", false);
            fs.delete("/d/a.txt", true);
            fs.delete("/d", false);
            eq(L(), fs.ls("/"), "everything gone");
            fs.mkdir("/p/q/r", true); fs.createFile("/p/q/r/f.txt");
            fs.delete("/p", true);
            expectThrows(NotFoundException.class, () -> fs.ls("/p/q"));
            expectThrows(NotFoundException.class, () -> fs.delete("/nothing", true));
            expectThrows(IllegalArgumentException.class, () -> fs.delete("/", true));
            expectThrows(IllegalArgumentException.class, () -> fs.delete("/", false));
        });

        add("a deleted working directory: relative paths fail, absolute paths still work", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/a/b", true);
            fs.cd("/a/b");
            fs.delete("/a", true);
            expectThrows(NotFoundException.class, () -> fs.ls("."));
            expectThrows(NotFoundException.class, () -> fs.createFile("x.txt"));
            fs.cd("/");
            eq("/", fs.pwd(), "pwd after cd /");
            fs.mkdir("/a", false);
            eq(L(), fs.ls("/a"), "re-created folder");
        });

        add("ls on a file returns its name; ls errors", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/d", false); fs.createFile("/d/f.txt");
            eq(L("f.txt"), fs.ls("/d/f.txt"), "ls of a file");
            expectThrows(NotFoundException.class, () -> fs.ls("/nope"));
            expectThrows(NotADirectoryException.class, () -> fs.ls("/d/f.txt/x"));
        });

        add("modified times: set on create and write, folders change when a child is added or removed", () -> {
            TestClock c = new TestClock();
            FileSystemApi fs = Solution.create(c);
            fs.mkdir("/d", false);
            fs.createFile("/d/f.txt");
            eq(c.day(0), fs.stat("/d/f.txt").modified(), "file created");
            eq(c.day(0), fs.stat("/d").modified(), "folder after child added");
            c.advanceDays(3);
            fs.write("/d/f.txt", "abc");
            eq(c.day(3), fs.stat("/d/f.txt").modified(), "file after write");
            eq(c.day(0), fs.stat("/d").modified(), "write does not touch the parent folder");
            c.advanceDays(2);
            fs.createFile("/d/g.txt");
            eq(c.day(5), fs.stat("/d").modified(), "folder after second child");
            c.advanceDays(1);
            fs.delete("/d/g.txt", false);
            eq(c.day(6), fs.stat("/d").modified(), "folder after child removed");
            eq(c.day(3), fs.stat("/d/f.txt").modified(), "sibling untouched");
        });

        add("find by name wildcard: star, literals, whole name, case-sensitive", () -> {
            FileSystemApi fs = sample(new TestClock());
            Filters f = Solution.filters();
            eq(L("/docs/a.txt", "/docs/old/c.txt", "/top.txt"), fs.find("/", f.nameLike("*.txt")), "*.txt");
            eq(L("/docs/a.txt"), fs.find("/", f.nameLike("a.txt")), "exact name");
            eq(L("/docs/a.txt"), fs.find("/", f.nameLike("a*txt")), "a*txt");
            eq(L("/docs/a.txt", "/docs/old/a.txt.bak"), fs.find("/", f.nameLike("a.txt*")), "a.txt*");
            eq(L("/docs/old"), fs.find("/", f.nameLike("old")), "folders match by name too");
            eq(L("/docs/old", "/docs/old/a.txt.bak", "/docs/old/c.txt"), fs.find("/docs/old", f.nameLike("*")), "* matches every name, start included");
            eq(L("/docs/a.txt", "/docs/old/a.txt.bak", "/src/Main.java", "/src/Util.java"), fs.find("/", f.nameLike("*a*")), "*a*");
            eq(L(), fs.find("/", f.nameLike("*main*")), "case-sensitive");
            eq(L(), fs.find("/", f.nameLike("a.t?t")), "? is not a wildcard");
            eq(L(), fs.find("/", f.nameLike("a_txt")), "no match");
        });

        add("glob characters other than star are literal (dot, parentheses, brackets, plus)", () -> {
            FileSystemApi fs = fresh();
            Filters f = Solution.filters();
            for (String n : new String[]{"a(1).txt", "aX1X.txt", "f[1].txt", "f1.txt", "c++.cpp", "cc.cpp", "a.txt", "aXtxt"}) fs.createFile("/" + n);
            eq(L("/a(1).txt"), fs.find("/", f.nameLike("a(1).txt")), "parentheses");
            eq(L("/f[1].txt"), fs.find("/", f.nameLike("f[1].txt")), "brackets");
            eq(L("/c++.cpp"), fs.find("/", f.nameLike("c++.cpp")), "plus");
            eq(L("/a.txt"), fs.find("/", f.nameLike("a.txt")), "dot is not any-character");
            eq(L("/a(1).txt"), fs.find("/", f.nameLike("*(1)*")), "star around a literal group");
        });

        add("find by extension: files only, exact suffix after a dot, case-sensitive", () -> {
            TestClock c = new TestClock();
            FileSystemApi fs = sample(c);
            Filters f = Solution.filters();
            eq(L("/docs/a.txt", "/docs/old/c.txt", "/top.txt"), fs.find("/", f.extension("txt")), "txt");
            eq(L("/docs/old/a.txt.bak"), fs.find("/", f.extension("bak")), "bak");
            eq(L("/src/Main.java", "/src/Util.java"), fs.find("/", f.extension("java")), "java");
            eq(L(), fs.find("/", f.extension("TXT")), "case-sensitive");
            eq(L(), fs.find("/", f.extension("xt")), "ext must follow a dot");
            fs.mkdir("/dir.txt", false);
            eq(L("/docs/a.txt", "/docs/old/c.txt", "/top.txt"), fs.find("/", f.extension("txt")), "a folder named dir.txt is not a txt file");
        });

        add("find by size: inclusive bounds, files only", () -> {
            FileSystemApi fs = sample(new TestClock());
            Filters f = Solution.filters();
            eq(L("/docs/a.txt", "/docs/old/c.txt", "/src/Main.java"), fs.find("/", f.sizeBetween(3, 120)), "3..120 includes both ends");
            eq(L("/docs/old/a.txt.bak", "/top.txt"), fs.find("/", f.sizeBetween(0, 1)), "0..1 must not return folders");
            eq(L("/docs/b.log"), fs.find("/", f.sizeBetween(2000, Long.MAX_VALUE)), "open upper end");
            eq(L(), fs.find("/", f.sizeBetween(2001, Long.MAX_VALUE)), "nothing that large");
            eq(L("/src/Util.java"), fs.find("/", f.sizeBetween(300, 300)), "single value");
        });

        add("find by modified time: strictly after, folders included", () -> {
            TestClock c = new TestClock();
            FileSystemApi fs = sample(c);
            Filters f = Solution.filters();
            eq(L("/docs/a.txt", "/src", "/src/Util.java"), fs.find("/", f.modifiedAfter(c.day(5))), "after day 5");
            eq(L(), fs.find("/", f.modifiedAfter(c.day(10))), "strictly after: equal does not count");
            eq(L("/docs/a.txt", "/src", "/src/Util.java"), fs.find("/", f.modifiedAfter(c.day(10).minusSeconds(1))), "one second before day 10");
            eq(11, fs.find("/", f.modifiedAfter(c.day(0).minusSeconds(1))).size(), "everything including the root is after day 0 minus 1s");
        });

        add("AND, OR, NOT and nested combinations", () -> {
            TestClock c = new TestClock();
            FileSystemApi fs = sample(c);
            Filters f = Solution.filters();
            eq(L("/docs/a.txt"), fs.find("/", f.and(f.extension("txt"), f.modifiedAfter(c.day(5)))), "txt AND recent");
            eq(L("/docs/b.log", "/src/Util.java"), fs.find("/", f.or(f.extension("log"), f.sizeBetween(300, 300))), "log OR size 300");
            eq(L("/docs/old", "/docs/old/a.txt.bak"), fs.find("/docs/old", f.not(f.extension("txt"))), "NOT txt keeps folders and the start node");
            eq(L("/docs/old/c.txt", "/top.txt"), fs.find("/", f.and(f.extension("txt"), f.not(f.modifiedAfter(c.day(5))))), "txt AND NOT recent");
            Filter nested = f.or(f.and(f.extension("java"), f.sizeBetween(200, 1000)), f.and(f.nameLike("*.txt"), f.not(f.sizeBetween(2, Long.MAX_VALUE))));
            eq(L("/src/Util.java", "/top.txt"), fs.find("/", nested), "(java AND 200..1000) OR (*.txt AND NOT size>=2)");
            Filter reused = f.extension("txt");
            eq(fs.find("/", reused), fs.find("/", reused), "a filter can be reused");
        });

        add("find: start node, relative start, file start, missing start", () -> {
            FileSystemApi fs = sample(new TestClock());
            Filters f = Solution.filters();
            fs.cd("/docs");
            eq(L("/docs/a.txt", "/docs/old/c.txt"), fs.find(".", f.extension("txt")), "relative start .");
            eq(L("/docs/old/c.txt"), fs.find("old", f.extension("txt")), "relative start old");
            eq(L("/src/Main.java", "/src/Util.java"), fs.find("../src", f.extension("java")), "relative start ../src");
            eq(L("/top.txt"), fs.find("/top.txt", f.nameLike("*.txt")), "start is a file that matches");
            eq(L(), fs.find("/top.txt", f.nameLike("*.log")), "start is a file that does not match");
            expectThrows(NotFoundException.class, () -> fs.find("/nowhere", f.extension("txt")));
            expectThrows(NotFoundException.class, () -> fs.find("nowhere", f.extension("txt")));
        });

        add("find result order is String.compareTo on the full path", () -> {
            FileSystemApi fs = fresh();
            fs.mkdir("/a", false); fs.createFile("/a/b"); fs.createFile("/a.txt"); fs.createFile("/a-1"); fs.createFile("/B");
            eq(L("/", "/B", "/a", "/a-1", "/a.txt", "/a/b"), fs.find("/", n -> true), "'-' < '.' < '/' in the path string");
            eq(L("/a", "/a/b"), fs.find("/a", n -> true), "start folder first");
        });

        add("a Filter written by the caller works with search and with the combinators", () -> {
            FileSystemApi fs = sample(new TestClock());
            Filters f = Solution.filters();
            Filter fiveLetters = n -> !n.directory() && n.name().length() == 5;
            eq(L("/docs/a.txt", "/docs/b.log", "/docs/old/c.txt"), fs.find("/", fiveLetters), "custom filter");
            eq(L("/docs/a.txt", "/docs/old/c.txt"), fs.find("/", f.and(fiveLetters, f.extension("txt"))), "custom AND built-in");
            Filter inDocs = n -> n.path().startsWith("/docs/");
            eq(L("/docs/old/a.txt.bak"), fs.find("/", f.and(inDocs, f.not(f.or(fiveLetters, f.nameLike("old"))))), "custom NOT OR");
        });

        add("concurrent creators in one folder, with searchers running: nothing lost, nothing thrown", () -> {
            FileSystemApi fs = fresh();
            Filters f = Solution.filters();
            fs.mkdir("/work", false);
            int writers = 8, perWriter = 100, readers = 4;
            ExecutorService pool = Executors.newFixedThreadPool(writers + readers);
            try {
                CountDownLatch go = new CountDownLatch(1);
                List<Future<?>> all = new ArrayList<>();
                for (int w = 0; w < writers; w++) {
                    final int id = w;
                    all.add(pool.submit(() -> {
                        go.await();
                        for (int i = 0; i < perWriter; i++) fs.createFile("/work/f" + id + "_" + i + ".dat");
                        return null;
                    }));
                }
                for (int r = 0; r < readers; r++) {
                    all.add(pool.submit(() -> {
                        go.await();
                        for (int i = 0; i < 40; i++) {
                            List<String> hits = fs.find("/work", f.nameLike("*.dat"));
                            List<String> sorted = new ArrayList<>(hits);
                            Collections.sort(sorted);
                            if (!sorted.equals(hits)) throw new AssertionError("search result not sorted");
                            for (String h : hits) if (!h.startsWith("/work/f") || !h.endsWith(".dat")) throw new AssertionError("bad hit " + h);
                            fs.ls("/work");
                        }
                        return null;
                    }));
                }
                go.countDown();
                for (Future<?> fu : all) get(fu);
            } finally { pool.shutdownNow(); }
            eq(writers * perWriter, fs.ls("/work").size(), "files in /work");
            eq(writers * perWriter, fs.find("/work", Solution.filters().extension("dat")).size(), "files found");
        });

        add("concurrent create of the same path: exactly one wins, the others get AlreadyExists", () -> {
            for (String kind : new String[]{"file", "folder"}) {
                FileSystemApi fs = fresh();
                int threads = 16;
                ExecutorService pool = Executors.newFixedThreadPool(threads);
                try {
                    CountDownLatch ready = new CountDownLatch(threads), go = new CountDownLatch(1);
                    List<Future<String>> all = new ArrayList<>();
                    for (int t = 0; t < threads; t++) {
                        all.add(pool.submit(() -> {
                            ready.countDown(); go.await();
                            try {
                                if (kind.equals("file")) fs.createFile("/race"); else fs.mkdir("/race", false);
                                return "ok";
                            } catch (AlreadyExistsException e) { return "exists"; }
                        }));
                    }
                    check(awaitLatch(ready), "threads did not start");
                    go.countDown();
                    int ok = 0, exists = 0;
                    for (Future<String> fu : all) { String r = get(fu); if (r.equals("ok")) ok++; else exists++; }
                    eq(1, ok, kind + ": successful creators");
                    eq(threads - 1, exists, kind + ": AlreadyExists results");
                } finally { pool.shutdownNow(); }
            }
        });

        add("concurrent creates and deletes in separate folders leave a consistent tree", () -> {
            FileSystemApi fs = fresh();
            Filters f = Solution.filters();
            int threads = 6;
            for (int t = 0; t < threads; t++) fs.mkdir("/w" + t, false);
            ExecutorService pool = Executors.newFixedThreadPool(threads + 2);
            try {
                CountDownLatch go = new CountDownLatch(1);
                AtomicBoolean done = new AtomicBoolean(false);
                List<Future<?>> workers = new ArrayList<>();
                for (int t = 0; t < threads; t++) {
                    final int id = t;
                    workers.add(pool.submit(() -> {
                        go.await();
                        for (int i = 0; i < 150; i++) {
                            String p = "/w" + id + "/f" + i + ".log";
                            fs.createFile(p);
                            fs.write(p, "data" + i);
                            if (i % 3 != 0) fs.delete(p, false);
                        }
                        return null;
                    }));
                }
                List<Future<?>> scanners = new ArrayList<>();
                for (int s = 0; s < 2; s++) {
                    scanners.add(pool.submit(() -> {
                        go.await();
                        while (!done.get()) {
                            for (String h : fs.find("/", f.extension("log"))) if (!h.endsWith(".log")) throw new AssertionError("bad hit " + h);
                        }
                        return null;
                    }));
                }
                go.countDown();
                for (Future<?> fu : workers) get(fu);
                done.set(true);
                for (Future<?> fu : scanners) get(fu);
            } finally { pool.shutdownNow(); }
            for (int t = 0; t < threads; t++) eq(50, fs.ls("/w" + t).size(), "files kept in /w" + t);
            eq(threads * 50, fs.find("/", f.extension("log")).size(), "total .log files");
        });
    }

    static boolean awaitLatch(CountDownLatch l) {
        try { return l.await(10, TimeUnit.SECONDS); } catch (InterruptedException e) { return false; }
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
      label: "Working core flows",
      points: 25,
      full: "mkdir (with and without parents), cd, pwd, ls, createFile, write, read, delete (file, empty folder, recursive) and stat all behave as specified, ls output is sorted with trailing slashes, and every shipped non-search test passes."
    },
    {
      id: "paths",
      label: "Path resolution and edge cases",
      points: 15,
      full: "One resolver handles absolute and relative paths, empty parts, dot, dot-dot and dot-dot at the root; the working directory is a path so a deleted folder gives NotFound; modified-time rules for files and folders are correct; no duplicated path logic across commands."
    },
    {
      id: "errors",
      label: "Error handling",
      points: 10,
      full: "Each failure throws the specified typed exception with a message naming the path; precedence between NotFound and NotADirectory follows the path walk; failed calls leave no partial changes; root deletion is rejected."
    },
    {
      id: "search",
      label: "Search and filter design",
      points: 20,
      full: "Filter is the only thing find knows; leaf filters and and/or/not are small separate pieces; globs quote every literal character; the result is sorted by full path string; a caller-written Filter works everywhere; a new filter type needs no edit to the tree or the search loop."
    },
    {
      id: "concurrency",
      label: "Concurrency safety",
      points: 10,
      full: "Mutations are exclusive and check-then-act is one critical section; reads and search are safe against concurrent writers (ideally a read-write lock with a consistent snapshot); no deadlock, no upgrade from read to write; the candidate can explain the cost of the chosen lock."
    },
    {
      id: "quality",
      label: "Code quality and naming",
      points: 10,
      full: "Small cohesive classes (node model, resolver, filters, file system), clear names, no dead code, no giant methods, immutability where it helps, comments only where the why is not obvious."
    },
    {
      id: "tests",
      label: "Own tests or demo",
      points: 5,
      full: "The candidate wrote extra tests or a main that exercises cases the shipped tests do not (bonus items, odd paths) and the output is easy to read."
    },
    {
      id: "bonus",
      label: "Bonus items",
      points: 5,
      full: "At least two bonus items done cleanly (for example a read-write lock, a result limit, case-insensitive match, a new filter added without touching the search), with a short note on the trade-off."
    }
  ],
  checked: "2026-12-15"
});
