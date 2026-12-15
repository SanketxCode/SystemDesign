SDH.addTopic({
  id: 'lld-file-system',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: In-Memory File System (mkdir, ls, search)',
  subtitle: 'A folder tree, a pure path resolver, and search built from small composable filters, with a read-write lock around the shared tree.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'file-system', 'composite', 'specification', 'n-ary-tree', 'read-write-lock', 'search', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework'],
  related: ['patterns-structural', 'patterns-behavioral', 'concurrency-basics', 'lld-lru-cache', 'lld-kv-store', 'search-engines', 'solid'],
  summary: 'Design an in-memory file system with mkdir, cd, ls, pwd, create, write, read and delete, then add search by wildcard and by composable filters on name, extension, size and modified date. The tree is a Composite, paths are resolved by a pure function that handles dot, dot-dot and absolute versus relative forms, filters are Specifications combined with AND, OR and NOT, and a read-write lock makes the shared tree thread-safe.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked to **design an in-memory file system**: folders that contain files and other folders, a shell-like set of commands (`mkdir`, `cd`, `ls`, `pwd`, create, write, read, delete), and then a **search** feature: find files whose name matches a pattern such as `*.log`, or that satisfy a combination of conditions such as 'a `.txt` file larger than 1 KB that was modified in the last week and is not under `/tmp`'." },
        { t: 'p', text: "Nothing touches a disk. The whole exercise is about structure: which classes represent the tree, how a path string becomes a node, how a search request is represented so that new conditions can be added without rewriting the search loop, and what has to change once many threads or millions of files are involved. It is a favourite because the first 15 minutes are easy and the follow-ups separate candidates." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Three things. First, whether you see that files and folders are one concept with two behaviours (the Composite pattern, see [[patterns-structural]]). Second, whether path handling is a small tested function and not string surgery scattered through every command. Third, whether search criteria are objects you can combine with AND, OR and NOT (a Specification) rather than a method with eight boolean parameters." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Single user or many? (Many terminals share one tree, each with its own working directory. This decides where the current directory lives.)",
          "Absolute and relative paths, with `.` and `..`? (Yes. `..` at the root stays at the root.)",
          "What does wildcard mean? (Only `*`, matching any run of characters in a name. `?` and character classes are an extension.)",
          "Does search match the name or the whole path? (Name, starting from a chosen folder, descending into subfolders.)",
          "Which attributes can be filtered? (Name pattern, extension, size, last modified time. Combine with AND, OR and NOT.)",
          "What happens on a duplicate name or a missing folder? (A clear error, never a silent overwrite.)",
          "Delete a non-empty folder? (Refuse unless the caller asks for a recursive delete.)",
          "Scale? (Thousands of files in memory for the main design; millions is a follow-up.)",
          "Permissions and ownership? (Out of scope for the core; discuss as an extension.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "`mkdir` creates a folder, optionally with missing parents; `cd`, `pwd` and `ls` work on absolute and relative paths.",
          "Create a file, overwrite its content, read it back; delete a file or a folder.",
          "Each node records a name, a size (files) and a last-modified time.",
          "`find(start, filter)` returns the paths of all nodes under `start` that satisfy the filter.",
          "Filters are built from name wildcard, extension, size range and modified date, and combine with AND, OR and NOT."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Path lookup costs one map lookup per path component; `ls` output is sorted and stable.",
          "A new filter type is a new class; neither the tree nor the search loop changes.",
          "The shared tree is safe under concurrent callers: many readers in parallel, one writer at a time.",
          "Tests are deterministic: time comes from an injected `Clock`."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Persistence to disk, symbolic links, hard links, file contents as real bytes, quotas, and the permission model (discussed in follow-ups)."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['file, folder', '`Node` (abstract), `FileNode`, `Dir`', 'Both have a name, a parent and a modified time. They differ in content versus children. This is the Composite shape: a folder holds nodes, and a node may be a folder.'],
          ['folder contents', '`Map<String, Node>` (a sorted `TreeMap`) inside `Dir`', 'Looking up a child by name is the hot operation; a map gives it directly and keeps `ls` sorted for free.'],
          ['path string', '`List<String>` from `normalize(cwd, path)`', 'A pure function turns any path into clean components. All commands share it.'],
          ['current directory', '`Shell.cwd` as a path string', 'It is per user, not per tree. Storing a path rather than a `Dir` reference means a deleted folder is detected on the next command.'],
          ['search criteria', '`Filter` interface; leaf filters; `And`, `Or`, `Not`', 'A Specification: one yes/no question about a node, composable.'],
          ['search', '`FileSystem.search(start, filter)`', 'A depth-first walk that asks the filter about every node.'],
          ['error', '`FsException`', 'One unchecked exception type with a message that names the offending path.'],
          ['time', '`java.time.Clock`', 'Injected so tests control modified times.']
        ], caption: 'Noun and verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Directory is not a special case of file, or the other way round', text: "A common first draft makes `Directory extends File`, or gives `File` a nullable `children` field. Both leak: a file with a children map, or a folder with content. Put the shared fields (name, parent, modified) in a base class and let each subclass own what only it has. The base class stays small because the two kinds genuinely share very little." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'The tree: a Composite. A Dir holds Nodes, and a Node may be another Dir.', nodes: [
          { id: 'shell', label: 'Shell', kind: 'user', sub: 'cwd path string' },
          { id: 'fs', label: 'FileSystem', kind: 'service', sub: 'root, lock, clock' },
          { id: 'node', label: 'Node', kind: 'storage', sub: 'name, parent, modified' },
          { id: 'dir', label: 'Dir', kind: 'storage', sub: 'TreeMap children' },
          { id: 'file', label: 'FileNode', kind: 'storage', sub: 'content, size' },
          { id: 'clock', label: 'Clock', kind: 'service', sub: 'injected' }
        ], edges: [
          { from: 'shell', to: 'fs', label: 'commands (cwd, path)' },
          { from: 'fs', to: 'dir', label: 'root' },
          { from: 'dir', to: 'node', label: 'contains many' },
          { from: 'dir', to: 'node', label: 'is a', dashed: true },
          { from: 'file', to: 'node', label: 'is a', dashed: true },
          { from: 'fs', to: 'clock', label: 'timestamps' }
        ] },
        { t: 'diagram', dir: 'TB', caption: 'The filter side: leaf Specifications and the composites that combine them.', nodes: [
          { id: 'f', label: 'Filter', kind: 'service', sub: 'test(Node)' },
          { id: 'name', label: 'nameLike(glob)', kind: 'worker' },
          { id: 'ext', label: 'extension', kind: 'worker' },
          { id: 'size', label: 'sizeBetween', kind: 'worker' },
          { id: 'mod', label: 'modifiedAfter', kind: 'worker' },
          { id: 'and', label: 'And / Or', kind: 'queue', sub: 'two children' },
          { id: 'not', label: 'Not', kind: 'queue', sub: 'one child' },
          { id: 'search', label: 'search(start, filter)', kind: 'service' }
        ], edges: [
          { from: 'name', to: 'f', label: 'implements', dashed: true },
          { from: 'ext', to: 'f', label: 'implements', dashed: true },
          { from: 'size', to: 'f', label: 'implements', dashed: true },
          { from: 'mod', to: 'f', label: 'implements', dashed: true },
          { from: 'and', to: 'f', label: 'implements', dashed: true },
          { from: 'not', to: 'f', label: 'implements', dashed: true },
          { from: 'and', to: 'not', label: 'wraps any Filter' },
          { from: 'search', to: 'f', label: 'asks test(node)' }
        ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Composite ([[patterns-structural]])', '`Node`, `Dir`, `FileNode`', 'A folder contains files and folders, and callers (search, path walk) treat both through one type. Recursion over arbitrary depth falls out.', 'Two unrelated classes and `instanceof` everywhere, or one class with a nullable children map.'],
          ['Specification (a Composite of predicates)', '`Filter`, `And`, `Or`, `Not`', 'Search criteria become values. Any boolean combination is built at runtime from a few leaves, and the search loop never changes.', 'A `search(name, ext, minSize, maxSize, after, before, ...)` method: every new criterion changes the signature and every call site.'],
          ['Strategy ([[patterns-behavioral]])', 'Each leaf `Filter` is an interchangeable matching rule', 'The search walk depends on the `Filter` interface, not on how a name or a size is compared.', 'A switch on a criterion enum inside the search.'],
          ['Dependency injection', '`Clock` into `FileSystem`', 'Modified times are deterministic in tests.', '`Instant.now()` inside the tree: filters on dates become untestable.'],
          ['Facade (light)', '`Shell`', 'One small object per user hides path normalisation and the shared tree.', 'Every caller passing the working directory to every call by hand.'],
          ['Value object', '`And`, `Or`, `Not` as records', 'Immutable, printable, safe to share between threads.', 'Mutable builders that change a filter after it has been handed to a search.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'p', text: "Composite appears twice in this design and it is worth saying so. The tree is a Composite of nodes, and the filter is a Composite of predicates: `And` and `Or` hold other filters exactly as `Dir` holds other nodes. Combined with the leaf filters this shape is usually called the Specification pattern. Do not name the pattern only; show the one-line payoff: `ext(\"txt\").and(modifiedAfter(t).not())` is a complete query." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Four pieces in one file `Main.java` that compiles and runs as shown: the node model, the filters, the file system with its path resolver and lock, and a driver that exercises every flow. Imports appear once at the top of the first block." },
        { t: 'code', lang: 'java', caption: '1. Node model: a Composite of files and folders.', code: `import java.time.*;
import java.util.*;
import java.util.concurrent.locks.*;
import java.util.regex.Pattern;

class FsException extends RuntimeException {
    FsException(String message) { super(message); }
}

abstract class Node {
    final String name;
    Dir parent;
    Instant modified;

    Node(String name, Instant now) { this.name = name; this.modified = now; }
    abstract long size();
    abstract boolean isDir();

    String path() {
        if (parent == null) return "/";
        String up = parent.path();
        return (up.equals("/") ? "" : up) + "/" + name;
    }
}

class FileNode extends Node {
    private String content = "";

    FileNode(String name, Instant now) { super(name, now); }
    long size() { return content.length(); }      // characters stand in for bytes
    boolean isDir() { return false; }
    String read() { return content; }
    void write(String text, Instant now) { content = text; modified = now; }
}

class Dir extends Node {
    final Map<String, Node> children = new TreeMap<>();   // sorted: ls and search output are stable

    Dir(String name, Instant now) { super(name, now); }
    long size() { return 0; }
    boolean isDir() { return true; }

    void add(Node n, Instant now) { n.parent = this; children.put(n.name, n); modified = now; }
    void remove(Node n, Instant now) { children.remove(n.name); n.parent = null; modified = now; }
}
` },
        { t: 'p', text: "`Node.path()` rebuilds the absolute path from the parent chain, so nodes never store their own path (which would go stale when a parent is removed). `Dir.children` is a `TreeMap` so `ls` and search results come out sorted without extra work. The cost is O(log n) per lookup instead of O(1); a `HashMap` plus sorting inside `ls` is the alternative when folders are huge." },
        { t: 'code', lang: 'java', caption: '2. Filters: a Specification with AND, OR and NOT.', code: `/** A filter is a Specification: one yes/no question about a node. */
interface Filter {
    boolean test(Node n);

    default Filter and(Filter o) { return new And(this, o); }
    default Filter or(Filter o) { return new Or(this, o); }
    default Filter not() { return new Not(this); }
}

record And(Filter l, Filter r) implements Filter {
    public boolean test(Node n) { return l.test(n) && r.test(n); }
}
record Or(Filter l, Filter r) implements Filter {
    public boolean test(Node n) { return l.test(n) || r.test(n); }
}
record Not(Filter f) implements Filter {
    public boolean test(Node n) { return !f.test(n); }
}

/** Leaf filters. Each is a tiny lambda; composites above combine them. */
final class Filters {
    private Filters() {}

    static Filter nameLike(String glob) {
        Pattern p = Pattern.compile(globToRegex(glob));
        return n -> p.matcher(n.name).matches();
    }
    static Filter extension(String ext) {
        return n -> !n.isDir() && n.name.endsWith("." + ext);
    }
    static Filter sizeBetween(long min, long max) {
        return n -> !n.isDir() && n.size() >= min && n.size() <= max;
    }
    static Filter modifiedAfter(Instant t) { return n -> n.modified.isAfter(t); }
    static Filter filesOnly() { return n -> !n.isDir(); }

    /** '*' matches any run of characters; everything else is literal. */
    static String globToRegex(String glob) {
        StringBuilder sb = new StringBuilder();
        String[] parts = glob.split("\\\\*", -1);
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) sb.append(".*");
            if (!parts[i].isEmpty()) sb.append(Pattern.quote(parts[i]));
        }
        return sb.toString();
    }
}
` },
        { t: 'p', text: "The glob converter splits on `*` and quotes every literal part with `Pattern.quote`, so a name such as `a.b(1)` cannot be misread as a regular expression. A pattern like `d*t` becomes the regex `\\Qd\\E.*\\Qt\\E`, anchored by `matches()` so it must cover the whole name." },
        { t: 'code', lang: 'java', caption: '3. File system (tree, path resolution, lock) and per-user Shell.', code: `/** The shared tree. Paths are resolved from the root, so no node pointer is held between calls. */
class FileSystem {
    private final Dir root;
    private final Clock clock;
    private final ReadWriteLock lock = new ReentrantReadWriteLock();

    FileSystem(Clock clock) { this.clock = clock; this.root = new Dir("", clock.instant()); }

    /** Pure, lexical path resolution: absolute or relative, with '.' and '..'. '..' at the root stays at the root. */
    static List<String> normalize(String cwd, String path) {
        Deque<String> out = new ArrayDeque<>();
        String full = path.startsWith("/") ? path : cwd + "/" + path;
        for (String part : full.split("/")) {
            if (part.isEmpty() || part.equals(".")) continue;
            if (part.equals("..")) { if (!out.isEmpty()) out.removeLast(); }
            else out.addLast(part);
        }
        return new ArrayList<>(out);
    }

    private Node find(List<String> parts) {
        Node cur = root;
        for (String p : parts) {
            if (!(cur instanceof Dir d)) throw new FsException("not a directory: " + cur.path());
            cur = d.children.get(p);
            if (cur == null) throw new FsException("no such file or directory: " + p);
        }
        return cur;
    }

    private Dir parentOf(List<String> parts) {
        if (parts.isEmpty()) throw new FsException("path is the root");
        Node p = find(parts.subList(0, parts.size() - 1));
        if (!(p instanceof Dir d)) throw new FsException("not a directory: " + p.path());
        return d;
    }

    void mkdir(String cwd, String path, boolean parents) {
        List<String> parts = normalize(cwd, path);
        lock.writeLock().lock();
        try {
            if (parts.isEmpty()) throw new FsException("already exists: /");
            Dir cur = root;
            for (int i = 0; i < parts.size(); i++) {
                Node next = cur.children.get(parts.get(i));
                boolean last = i == parts.size() - 1;
                if (next == null) {
                    if (!last && !parents) throw new FsException("no such directory: " + parts.get(i));
                    next = new Dir(parts.get(i), clock.instant());
                    cur.add(next, clock.instant());
                } else if (last) {
                    throw new FsException("already exists: " + next.path());
                } else if (!(next instanceof Dir)) {
                    throw new FsException("not a directory: " + next.path());
                }
                cur = (Dir) next;
            }
        } finally { lock.writeLock().unlock(); }
    }

    void create(String cwd, String path) {
        List<String> parts = normalize(cwd, path);
        lock.writeLock().lock();
        try {
            Dir parent = parentOf(parts);
            String name = parts.get(parts.size() - 1);
            if (parent.children.containsKey(name)) throw new FsException("already exists: " + parent.children.get(name).path());
            parent.add(new FileNode(name, clock.instant()), clock.instant());
        } finally { lock.writeLock().unlock(); }
    }

    void write(String cwd, String path, String text) {
        List<String> parts = normalize(cwd, path);
        lock.writeLock().lock();
        try {
            if (!(find(parts) instanceof FileNode f)) throw new FsException("is a directory: " + path);
            f.write(text, clock.instant());
        } finally { lock.writeLock().unlock(); }
    }

    String read(String cwd, String path) {
        List<String> parts = normalize(cwd, path);
        lock.readLock().lock();
        try {
            if (!(find(parts) instanceof FileNode f)) throw new FsException("is a directory: " + path);
            return f.read();
        } finally { lock.readLock().unlock(); }
    }

    List<String> ls(String cwd, String path) {
        List<String> parts = normalize(cwd, path);
        lock.readLock().lock();
        try {
            Node n = find(parts);
            if (!(n instanceof Dir d)) return List.of(n.name);
            List<String> names = new ArrayList<>();
            for (Node c : d.children.values()) names.add(c.isDir() ? c.name + "/" : c.name);
            return names;
        } finally { lock.readLock().unlock(); }
    }

    boolean isDir(String cwd, String path) {
        List<String> parts = normalize(cwd, path);
        lock.readLock().lock();
        try { return find(parts).isDir(); } finally { lock.readLock().unlock(); }
    }

    void delete(String cwd, String path, boolean recursive) {
        List<String> parts = normalize(cwd, path);
        lock.writeLock().lock();
        try {
            if (parts.isEmpty()) throw new FsException("cannot delete the root");
            Node n = find(parts);
            if (n instanceof Dir d && !d.children.isEmpty() && !recursive)
                throw new FsException("directory not empty: " + n.path());
            n.parent.remove(n, clock.instant());
        } finally { lock.writeLock().unlock(); }
    }

    /** Depth-first walk under one read lock: the result is a consistent snapshot. */
    List<String> search(String cwd, String startPath, Filter filter) {
        List<String> parts = normalize(cwd, startPath);
        lock.readLock().lock();
        try {
            List<String> hits = new ArrayList<>();
            Deque<Node> stack = new ArrayDeque<>();
            stack.push(find(parts));
            while (!stack.isEmpty()) {
                Node n = stack.pop();
                if (filter.test(n)) hits.add(n.path());
                if (n instanceof Dir d) {
                    List<Node> kids = new ArrayList<>(d.children.values());
                    for (int i = kids.size() - 1; i >= 0; i--) stack.push(kids.get(i));   // keep sorted order
                }
            }
            return hits;
        } finally { lock.readLock().unlock(); }
    }
}

/** One per user or terminal: holds only the working directory, as a path string. */
class Shell {
    private final FileSystem fs;
    private String cwd = "/";

    Shell(FileSystem fs) { this.fs = fs; }

    String pwd() { return cwd; }
    void cd(String path) {
        if (!fs.isDir(cwd, path)) throw new FsException("not a directory: " + path);
        cwd = "/" + String.join("/", FileSystem.normalize(cwd, path));
    }
    void mkdir(String path) { fs.mkdir(cwd, path, false); }
    void mkdirP(String path) { fs.mkdir(cwd, path, true); }
    void create(String path) { fs.create(cwd, path); }
    void write(String path, String text) { fs.write(cwd, path, text); }
    String read(String path) { return fs.read(cwd, path); }
    List<String> ls(String path) { return fs.ls(cwd, path); }
    void rm(String path) { fs.delete(cwd, path, false); }
    void rmRf(String path) { fs.delete(cwd, path, true); }
    List<String> find(String start, Filter f) { return fs.search(cwd, start, f); }
}
` },
        { t: 'code', lang: 'java', caption: '4. Driver: commands, errors, filters, a deleted working directory, and a concurrency smoke test. Output is in the trailing comment.', code: `public class Main {
    static class TestClock extends Clock {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        void advance(long days) { now = now.plus(Duration.ofDays(days)); }
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId z) { return this; }
        public Instant instant() { return now; }
    }

    static void attempt(String label, Runnable r) {
        try { r.run(); System.out.println(label + " -> ok"); }
        catch (FsException e) { System.out.println(label + " -> " + e.getMessage()); }
    }

    public static void main(String[] args) throws Exception {
        TestClock clock = new TestClock();
        FileSystem fs = new FileSystem(clock);
        Shell sh = new Shell(fs);

        sh.mkdirP("/home/asha/docs");
        sh.cd("home/asha");
        System.out.println("pwd: " + sh.pwd());
        sh.create("notes.txt");
        sh.write("notes.txt", "buy milk");
        clock.advance(10);
        sh.create("docs/report.pdf");
        sh.write("docs/report.pdf", "x".repeat(5000));
        sh.create("docs/draft.txt");
        sh.write("docs/draft.txt", "hello world");
        clock.advance(10);
        sh.write("docs/draft.txt", "hello world, edited");
        sh.mkdir("../ben");
        sh.create("../ben/tasks.txt");
        System.out.println("ls: " + sh.ls("."));
        System.out.println("ls ..: " + sh.ls(".."));
        sh.cd("docs/../docs/./..");
        System.out.println("pwd after dots: " + sh.pwd());
        System.out.println("read: " + sh.read("/home/asha/notes.txt"));
        System.out.println("'..' at root: " + FileSystem.normalize("/", "../../a"));

        attempt("mkdir existing", () -> sh.mkdir("docs"));
        attempt("mkdir no parent", () -> sh.mkdir("a/b"));
        attempt("create duplicate", () -> sh.create("notes.txt"));
        attempt("read missing", () -> sh.read("nope.txt"));
        attempt("read a directory", () -> sh.read("docs"));
        attempt("cd into a file", () -> sh.cd("notes.txt"));
        attempt("rm non-empty dir", () -> sh.rm("docs"));
        attempt("rm root", () -> sh.rm("/"));

        Instant cutoff = clock.now.minus(Duration.ofDays(5));
        System.out.println("*.txt: " + sh.find("/", Filters.nameLike("*.txt")));
        System.out.println("d*t: " + sh.find("/", Filters.nameLike("d*t")));
        System.out.println("txt AND recent: " + sh.find("/",
            Filters.extension("txt").and(Filters.modifiedAfter(cutoff))));
        System.out.println("files over 100: " + sh.find("/", Filters.sizeBetween(100, Long.MAX_VALUE)));
        System.out.println("pdf OR (txt AND NOT recent): " + sh.find("/", Filters.extension("pdf")
            .or(Filters.extension("txt").and(Filters.modifiedAfter(cutoff).not()))));
        System.out.println("files not txt: " + sh.find("/", Filters.filesOnly().and(Filters.extension("txt").not())));

        Shell other = new Shell(fs);
        other.cd("/home/ben");
        other.rmRf("/home/ben");
        attempt("cd after delete", () -> other.cd("."));

        // concurrency smoke test: writers add files while searchers walk the tree
        Shell s2 = new Shell(fs);
        s2.mkdirP("/work");
        Thread[] ts = new Thread[6];
        for (int t = 0; t < 3; t++) {
            final int id = t;
            ts[t] = new Thread(() -> {
                Shell mine = new Shell(fs);
                for (int i = 0; i < 200; i++) {
                    mine.create("/work/f" + id + "_" + i + ".log");
                    if (i % 2 == 0) mine.rm("/work/f" + id + "_" + i + ".log");
                }
            });
        }
        for (int t = 3; t < 6; t++) {
            ts[t] = new Thread(() -> {
                Shell mine = new Shell(fs);
                for (int i = 0; i < 200; i++)
                    for (String hit : mine.find("/work", Filters.extension("log")))
                        if (!hit.endsWith(".log")) throw new AssertionError(hit);
            });
        }
        for (Thread t : ts) t.start();
        for (Thread t : ts) t.join();
        System.out.println("files left in /work: " + s2.ls("/work").size());
    }
}
/* Output:
pwd: /home/asha
ls: [docs/, notes.txt]
ls ..: [asha/, ben/]
pwd after dots: /home/asha
read: buy milk
'..' at root: [a]
mkdir existing -> already exists: /home/asha/docs
mkdir no parent -> no such directory: a
create duplicate -> already exists: /home/asha/notes.txt
read missing -> no such file or directory: nope.txt
read a directory -> is a directory: docs
cd into a file -> not a directory: notes.txt
rm non-empty dir -> directory not empty: /home/asha/docs
rm root -> cannot delete the root
*.txt: [/home/asha/docs/draft.txt, /home/asha/notes.txt, /home/ben/tasks.txt]
d*t: [/home/asha/docs/draft.txt]
txt AND recent: [/home/asha/docs/draft.txt, /home/ben/tasks.txt]
files over 100: [/home/asha/docs/report.pdf]
pdf OR (txt AND NOT recent): [/home/asha/docs/report.pdf, /home/asha/notes.txt]
files not txt: [/home/asha/docs/report.pdf]
cd after delete -> no such file or directory: ben
files left in /work: 300
*/
` },
        { t: 'h', text: 'Path resolution in one function' },
        { t: 'p', text: "`normalize(cwd, path)` is the heart of the command layer. If the path starts with `/` it is absolute, otherwise it is appended to the working directory. Then each component is handled: empty parts (from `//` or a trailing slash) and `.` are skipped, `..` removes the last component if there is one, anything else is pushed. Because the root has no parent, `..` at the root does nothing, which matches a real shell. The function never touches the tree, so it is trivial to unit test: `normalize(\"/\", \"../../a\")` gives `[a]`." },
        { t: 'callout', kind: 'note', title: 'Lexical resolution and symbolic links', text: "Resolving `..` by dropping a component is only correct when there are no symbolic links. With a link `/a/link -> /x/y`, the path `/a/link/..` means `/x`, not `/a`. Real systems resolve one component at a time against the tree. State this limit if the interviewer adds symlinks; the fix is to walk the nodes while resolving instead of normalising first." },
        { t: 'h', text: 'Why the working directory is a string' },
        { t: 'p', text: "If `Shell` held a `Dir` reference, deleting that folder from another terminal would leave a live pointer to a detached subtree: `pwd` would be computed from a parent chain that now ends in nothing, and `create` would silently add files that nobody can reach. Keeping the path string and resolving it from the root on every command turns that into an ordinary 'no such file or directory' error, as the driver shows with `cd after delete`." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'Creating a file with a relative path.', actors: [
          { id: 'u', label: 'Caller' }, { id: 's', label: 'Shell' }, { id: 'f', label: 'FileSystem' }, { id: 'd', label: 'Dir' }
        ], steps: [
          { from: 'u', to: 's', text: 'create("docs/report.pdf")' },
          { from: 's', to: 'f', text: 'create(cwd, path)' },
          { from: 'f', to: 'f', text: 'normalize(cwd, path) gives [home, asha, docs, report.pdf]' },
          { from: 'f', to: 'f', text: 'acquire write lock' },
          { from: 'f', to: 'd', text: 'parentOf(parts): walk root, home, asha, docs' },
          { from: 'f', to: 'd', text: 'name taken? throw already exists' },
          { from: 'f', to: 'd', text: 'add(new FileNode, now)', note: 'folder modified time updates too' },
          { from: 'f', to: 'u', text: 'release lock, return', dashed: true }
        ] },
        { t: 'sequence', caption: 'Search with a composed filter.', actors: [
          { id: 'u', label: 'Caller' }, { id: 'f', label: 'FileSystem' }, { id: 'q', label: 'Filter tree' }, { id: 'n', label: 'Nodes' }
        ], steps: [
          { from: 'u', to: 'f', text: 'search("/", ext(txt).and(modifiedAfter(t)))' },
          { from: 'f', to: 'f', text: 'acquire read lock; resolve start node' },
          { from: 'f', to: 'n', text: 'pop node from stack' },
          { from: 'f', to: 'q', text: 'test(node)', note: 'And asks both children, stopping at the first false' },
          { from: 'q', to: 'f', text: 'true / false', dashed: true },
          { from: 'f', to: 'n', text: 'if Dir: push children in reverse order' },
          { from: 'f', to: 'u', text: 'sorted list of paths; release lock', dashed: true }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['Filter by owner, permission or content', 'A new `Filter` implementation (`ownedBy(user)`), after `Node` gains the field.', '`And`, `Or`, `Not`, the search loop.'],
          ['`?` and `[a-z]` in wildcards', 'Change `globToRegex` only.', 'Everything else.'],
          ['Case-insensitive name match', 'Compile the pattern with `Pattern.CASE_INSENSITIVE` in `nameLike`, or add `nameLikeIgnoreCase`.', 'Callers.'],
          ['Sort results by size or date', 'A `Comparator<Node>` passed to search; search returns nodes, callers map to paths.', 'Filters.'],
          ['Limit results or stop at the first match', 'A visitor or limit argument; the walk stops when it is satisfied.', 'Filters.'],
          ['Text query language such as `ext:txt AND size>1k`', 'A parser that builds the same `Filter` objects.', 'Everything below the parser.'],
          ['Copy, move, rename', 'New commands on `FileSystem`; a move is detach then attach under one write lock, and must reject moving a folder into its own subtree.', 'Node model.'],
          ['Symbolic links', 'A `LinkNode` plus node-by-node resolution with a loop limit.', 'Filters, and the rest of the commands.'],
          ['Change notifications', 'Observer on mutations ([[patterns-behavioral]]).', 'Commands.']
        ], caption: 'Open/Closed in practice: most requests add a class.' },
        { t: 'callout', kind: 'tip', title: 'Pushing evaluation order', text: "`And` and `Or` short-circuit, so put the cheapest and most selective test first. `extension(\"log\").and(sizeBetween(...))` rejects most nodes on a string suffix check before it looks at anything else. Name matching through a regex is the expensive leaf; keep it last." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency',
      blocks: [
        { t: 'p', text: "A file system is read far more often than it is changed: `ls`, `read` and `search` dominate. That points to a **read-write lock**: any number of readers at once, or exactly one writer ([[concurrency-basics]]). The reference code takes the write lock in `mkdir`, `create`, `write` and `delete`, and the read lock in `read`, `ls`, `isDir` and `search`." },
        { t: 'list', ordered: false, items: [
          "**Check-then-act on names.** Two threads create `/work/a.log`. Without a lock both see the name free and one silently replaces the other, or the `TreeMap` is corrupted by concurrent structural changes (`TreeMap` is not thread-safe). The existence check and the insert are one critical section under the write lock.",
          "**Delete during a walk.** A search iterating a `Dir` while another thread removes a child can throw `ConcurrentModificationException`, or return a path that no longer exists. Holding the read lock for the whole search blocks writers, so the search sees one consistent snapshot of the tree.",
          "**Half-moved subtrees.** A rename or move that detaches a node and then re-attaches it must be one write-locked step, otherwise a concurrent reader sees the file in neither place.",
          "**Visibility.** The lock's release and acquire make writes visible to the next thread that takes the lock, so plain fields in nodes are enough; no `volatile` is needed because every access happens under the lock.",
          "**Lock upgrade.** The Java read-write lock does not allow a thread that holds the read lock to take the write lock; it would deadlock waiting for itself. Decide the lock mode before you start. Downgrading, from write to read, is allowed."
        ] },
        { t: 'compare', title: 'Locking strategies', items: [
          { name: 'One `synchronized` on the whole file system', pros: ['Simplest, obviously correct'], cons: ['Readers block each other: ten parallel `ls` run one after another'], useWhen: 'A prototype or a single-threaded tool.' },
          { name: 'Read-write lock over the whole tree (ours)', pros: ['Many parallel readers', 'Snapshot-consistent search', 'Small, reviewable code'], cons: ['A long search holds off every writer', 'Writers wait for all current readers, and the default non-fair mode gives no preference to either side, so heavy read traffic can delay writers', 'One lock still serialises all writes, even to unrelated folders'], useWhen: 'Read-heavy workloads at the scale of this exercise. Default to this.' },
          { name: 'Per-directory locks (hand over hand)', pros: ['Writes in different folders run in parallel'], cons: ['Lock ordering is subtle; a move between folders needs two locks acquired in a fixed order or it deadlocks', 'Search no longer sees a consistent snapshot'], useWhen: 'Large trees with heavy concurrent writes under different subtrees.' },
          { name: 'Concurrent maps, no global lock', pros: ['Readers never block', 'Iterators do not throw ConcurrentModificationException'], cons: ['Iterators are weakly consistent: a search may or may not see concurrent changes', 'Multi-step operations (create if absent in a nested folder, move) still need care'], useWhen: 'Search can tolerate approximate results and writes are mostly independent.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Say the trade-off aloud', text: "'I would put a read-write lock around the tree because the workload is read-heavy and search needs a consistent view. The price is that one long search delays writers. If that hurts, I would shorten the critical section by snapshotting the matching directory listing, or move to per-directory locks with a fixed ordering for moves.'" }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Millions of files: how does search change?** A full walk is O(total nodes) per query. Build secondary structures that are updated on every mutation. For name search, an inverted index from name token to node ids; for suffix and prefix wildcards, a trie over names or over full paths, plus a reversed-name trie for `*.log`. For extension, a map from extension to a set of nodes. For size and date, a sorted structure (a `TreeMap` keyed by size, or a time-ordered index) so range filters become range scans. The planner picks the most selective indexed leaf, fetches candidates, and applies the remaining filters to those candidates only. This is the same idea a real search engine uses; see [[search-engines]]. The cost is write amplification: every create, delete and rename updates each index, under the same write lock.",
          "**What would you cache?** Results of repeated identical queries, keyed by the filter's canonical form and the starting folder, with invalidation by a version counter that every write increments (a cached result is valid only if its version matches). Caching path-to-node resolution helps deep trees but needs invalidation on rename and delete. See [[cache-eviction]] for the policy question.",
          "**Files deleted while a search runs?** With the read lock held, nothing is deleted mid-walk: writers wait. That is correct but blocks writers on long scans. If you cannot afford that, make the walk lock-free over concurrent maps; then the results are weakly consistent and the contract becomes 'every node that existed for the whole search is reported, nodes created or deleted during it may or may not be'. A hit can also be deleted a moment after it was returned; the caller must treat a result path as a hint and handle 'no such file' on use.",
          "**Permissions?** Add `owner`, `group` and a mode (read, write, execute bits) to `Node`. Every command checks the caller's rights on each directory it traverses (execute) and on the target. Search must skip a subtree the caller cannot list, and must not reveal that hidden nodes exist. The check lives in one place (a `PermissionChecker` injected into `FileSystem`) so commands do not each reimplement it.",
          "**How do you make it thread-safe?** The read-write lock described above: writes exclusive, reads shared. Mention the trade-off (writer starvation depends on the fairness setting, long reads delay writers) and the alternatives in the comparison table.",
          "**Why a tree of maps and not a flat map from full path to node?** A flat `Map<String, Node>` makes lookup O(1) but makes `ls` and recursive search scan every key, and renaming a folder rewrites the key of every descendant. A tree makes `ls` proportional to the folder size and rename O(1). The best of both is the tree plus an optional path index when lookups dominate.",
          "**How would you copy a folder?** Deep copy: recursively create the new subtree under one write lock, with fresh names and times. Reject copying a folder into itself, or the walk never ends.",
          "**Large files?** Store content in chunks or a separate blob store and keep only metadata in the tree; the filters never look at content. This is the same split as in [[object-storage]]."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Model', 'Separate `File` and `Folder` classes with copy-pasted fields, or one class with a nullable children map.', 'Base `Node` with the shared fields, `Dir` and `FileNode` own their specifics; says Composite and why.'],
          ['Paths', 'String splitting inside each command; `..` forgotten.', 'One pure `normalize` function handling empty parts, dot, dot-dot, absolute versus relative; root dot-dot stays at root; tested directly.'],
          ['Errors', 'Returns null or false.', 'Typed exception with the offending path; duplicate, missing, not-a-directory and non-empty delete each handled.'],
          ['Search', 'Hard-coded `findByExtension`, `findBySize`.', 'Specification with And, Or, Not; a new filter is a new class; cheap tests first.'],
          ['Concurrency', 'Says synchronized.', 'Read-write lock, names the check-then-act race, snapshot consistency for search, why upgrade deadlocks.'],
          ['Scale', 'Says use a database.', 'Names which index serves which filter (trie, extension map, sorted size and time), the write amplification, and a version-keyed result cache.'],
          ['Testing', 'Prints results.', 'Injected clock; asserts on sorted output; tests the resolver alone.']
        ], caption: 'Strong versus adequate.' },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'A Composite tree where Dir holds a sorted map of Nodes. Commands share one pure path normaliser, and the working directory is a path string so a deleted folder becomes an ordinary error. Search takes a Filter, a Specification built from leaf predicates with And, Or and Not, so new criteria are new classes. The tree sits behind a read-write lock: many readers, one writer, and a search sees a consistent snapshot. At millions of files I would add name, extension, size and time indexes, kept in step under the write lock, and cache results by a version counter.'" }
      ]
    }
  ],
  takeaways: [
    'Files and folders are a Composite: a base Node with name, parent and modified time, a Dir that owns a sorted map of children, and a FileNode that owns content.',
    'Resolve every path through one pure normalize function: skip empty and dot parts, let dot-dot drop the last component (and do nothing at the root), and treat a leading slash as absolute.',
    'Keep the working directory as a path string per user, so deleting that folder elsewhere becomes a normal not-found error instead of a dangling pointer.',
    'Model search criteria as Specifications: small Filter leaves for name, extension, size and date, combined by And, Or and Not; a new criterion is a new class.',
    'Convert wildcards to a regex by splitting on the star and quoting every literal part, and match the whole name.',
    'Use a read-write lock for the shared tree: writes are check-then-act and exclusive, reads and search are shared and see a consistent snapshot; a read lock cannot be upgraded to a write lock.',
    'At millions of files stop walking: maintain name, extension, size and time indexes under the write lock, evaluate the most selective indexed leaf first, and cache results keyed by a version counter.',
    'A search returns a hint, not a promise: a hit can be deleted right after it is returned, so callers must handle not-found on use.'
  ],
  interviewQuestions: [
    { q: 'Design an in-memory file system with mkdir, cd, ls and pwd that supports absolute and relative paths.', level: 'SDE-2', hint: 'Where does the string parsing live, and what holds the current directory?', answer: ['Composite: Node base class, Dir with a sorted child map, FileNode with content.', 'One pure normalize(cwd, path) that handles absolute versus relative, dot and dot-dot, empty parts, and keeps dot-dot at the root.', 'Per-user Shell holds the working directory as a path; the shared FileSystem resolves from the root on every call.', 'Typed errors for missing, duplicate, not-a-directory and non-empty delete.'] },
    { q: 'Add search by name wildcard and by size, extension and modified date, combinable with AND, OR and NOT.', level: 'SDE-2', hint: 'What is the smallest object that can answer yes or no about a node?', answer: ['Filter interface with test(Node): a Specification.', 'Leaf filters for name glob, extension, size range and modified time; And, Or and Not composites hold other filters.', 'The search walk is a depth-first traversal that only calls test; new criteria never change it.', 'Short-circuit evaluation and ordering cheap tests first.'] },
    { q: 'How do you make the file system thread-safe, and what does it cost?', level: 'SDE-2', hint: 'Which operations are the majority, and what must a search see?', answer: ['Read-write lock: write lock for mkdir, create, write, delete and move; read lock for ls, read and search.', 'Names the race: two creators of the same name, or a delete during iteration.', 'Cost: long searches delay writers, one lock serialises unrelated writes; alternatives are per-directory locks (ordering and deadlock risk) or concurrent maps (weakly consistent search).', 'A read lock cannot be upgraded to a write lock.'] },
    { q: 'The system now holds ten million files. How do you keep search fast?', level: 'SDE-2', hint: 'Which filter can an index answer directly?', answer: ['A full walk is O(nodes); build indexes updated on each mutation.', 'Trie or inverted index for names and suffixes, extension map, sorted maps for size and modified time.', 'Query planner picks the most selective indexed leaf, then filters candidates by the rest.', 'Trade-off: write amplification and memory; add a result cache invalidated by a version counter.'] },
    { q: 'What happens to a search when files are created or deleted while it runs?', level: 'SDE-2', hint: 'What guarantee do you want to give, and what does it cost?', answer: ['Under a read lock the answer is a consistent snapshot, at the cost of blocking writers for the duration.', 'Lock-free over concurrent maps gives weakly consistent results: nodes present throughout are reported, concurrent changes may or may not be.', 'Either way, a returned path may be stale by the time the caller uses it.'] }
  ],
  quiz: [
    { q: "The working directory is /a/b. What does normalize produce for the path ../c/./d/../e?", options: ['[a, c, e]', '[a, b, c, d, e]', '[c, e]', '[a, b, c, e]'], answer: 0, explain: "Start from /a/b/../c/./d/../e. The first dot-dot removes b, giving a. Then c is added, dot is skipped, d is added and then removed by the next dot-dot, and e is added: [a, c, e]. Option [a, b, c, e] forgets the first dot-dot, and [c, e] wrongly resolves dot-dot against the wrong base." },
    { q: 'Two terminals share one tree. Terminal 1 does cd /tmp/x. Terminal 2 deletes /tmp/x recursively. Terminal 1 now runs create a.txt. What is the best behaviour, and which design gives it?', options: ['The file is created inside the detached folder; Shell keeps a Dir reference', 'The file is created at the root', 'A not-found error; Shell keeps the cwd as a path string resolved on every command', 'The delete is refused because a terminal is inside the folder'], answer: 2, explain: "A stored Dir reference outlives the delete and silently accepts writes into an unreachable subtree. Resolving a path string from the root each time turns it into an ordinary error. Refusing the delete is what some systems do, but it needs the file system to track every shell's directory, which is not what this model has." },
    { q: 'You want `*.txt AND size > 1 KB AND NOT modified in the last day`. Which structure represents this query so the search loop does not change when a new criterion appears?', options: ['A method findFiles(name, minSize, maxModified) with extra parameters', 'An And of the name filter, the size filter and a Not around the date filter', 'A switch on a Criterion enum inside the walk', 'Three separate searches and an intersection of the results in the caller'], answer: 1, explain: 'And, Or and Not wrap other filters, so any boolean combination is a tree of Filter objects and the walk just calls test. A parameter list or enum switch changes with every new criterion. Intersecting three walks works but costs three traversals and cannot express OR or NOT cleanly.' },
    { q: 'A search thread holds the read lock and, on finding a stale entry, calls the code that takes the write lock to remove it. With a ReentrantReadWriteLock, what happens?', options: ['It upgrades automatically', 'The write lock request is granted after the reader count drops to one', 'It blocks forever, because the thread is waiting for its own read lock to be released', 'An exception is thrown immediately for every upgrade attempt'], answer: 2, explain: "The Java read-write lock does not support upgrading from read to write; the writer waits until all readers, including this thread, release. Release the read lock and then take the write lock (and re-check, since things may have changed), or decide the mode up front. Downgrading from write to read is the supported direction." },
    { q: 'Millions of files and queries like *.log AND size > 1 MB. Which plan is best?', options: ['Walk the whole tree for every query, but in parallel threads', 'Look up the .log candidates in an extension or reversed-name index, then apply the size filter to just those', 'Cache every query result forever', 'Sort the whole tree by size on each query'], answer: 1, explain: 'Use the most selective indexed leaf to get a small candidate set and test the remaining filters on it. Parallel walking still reads every node, results cached forever go stale on the next write, and sorting on each query is more work than the walk.' },
    { q: 'nameLike("a.b(1)*") is converted to a regex without quoting the literal part. What goes wrong?', options: ['Nothing; a dot and parentheses are literal in a regex', 'The dot matches any character and the parentheses become a group, so a name like aXb1 would match and the meaning changes', 'The star is rejected', 'The pattern always fails to compile'], answer: 1, explain: 'In a regex a dot matches any character and parentheses form a group, so the unquoted pattern matches names the user never meant. Quoting each literal piece makes only the star a wildcard.' }
  ],
  flashcards: [
    { front: 'Which pattern models files and folders?', back: 'Composite: a Dir holds Nodes, and a Node can itself be a Dir, so callers treat both through one type.' },
    { front: 'Which pattern models search criteria?', back: 'Specification: small Filter leaves (name, extension, size, date) combined by And, Or and Not objects that are themselves Filters.' },
    { front: 'How does normalize treat dot, dot-dot and empty parts?', back: 'Skips empty and dot parts; dot-dot removes the last component if any (the root stays the root); other parts are appended; a leading slash means absolute.' },
    { front: 'Why store the working directory as a path string?', back: 'If the folder is deleted elsewhere, resolving from the root yields a normal not-found error; a Dir reference would dangle and accept writes into an unreachable subtree.' },
    { front: 'Why quote the literal parts of a glob?', back: 'Characters such as dot and parentheses are special in regex; split on the star, Pattern.quote each piece, join with the any-run regex, and match the whole name.' },
    { front: 'Read-write lock: what does it give and cost?', back: 'Parallel readers and one exclusive writer. Cost: long reads delay writers, one lock serialises all writes, and a read lock cannot be upgraded to a write lock.' },
    { front: 'Search while files are deleted: two guarantees?', back: 'Under a read lock: a consistent snapshot, at the cost of blocking writers. Lock-free over concurrent maps: weakly consistent results. Either way a returned path can be stale.' },
    { front: 'Search at millions of files?', back: 'Maintain indexes under the write lock (trie for names, extension map, sorted size and time), start from the most selective indexed filter, then test the rest on the candidates; cache by a version counter.' },
    { front: 'Why TreeMap for children?', back: 'Sorted ls and search order without extra sorting, at O(log n) per lookup; a HashMap is O(1) average but needs sorting on ls.' }
  ],
  checked: '2026-12-15',
  sources: [
    { title: 'ReentrantReadWriteLock (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.html', supports: 'Upgrading from a read lock to the write lock is not possible; downgrading from write to read is allowed; the default non-fair mode does not impose a reader or writer preference and can postpone readers or writers.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'Iterators reflect the table at some point at or since their creation and do not throw ConcurrentModificationException; views are weakly consistent.' },
    { title: 'Pattern (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/regex/Pattern.html', supports: 'Pattern.quote returns a literal pattern string for the given string.' },
  ],
  resources: [
    { title: 'Composite pattern', url: 'https://refactoring.guru/design-patterns/composite', type: 'article', author: 'Refactoring.Guru', why: 'The tree shape behind Node, Dir and FileNode, and behind And and Or in the filters.', free: true },
    { title: 'ReentrantReadWriteLock', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.html', type: 'docs', author: 'Oracle', why: 'Exact rules for downgrading, the missing upgrade, and fair versus non-fair mode.', free: true },
    { title: 'ConcurrentHashMap', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', type: 'docs', author: 'Oracle', why: 'What weakly consistent iteration promises, for the lock-free search variant.', free: true },
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'Why each leaf filter is an interchangeable rule behind one interface.', free: true }
  ]
});
