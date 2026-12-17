import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.locks.ReadWriteLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import java.util.regex.Pattern;

/** Reference solution: a Composite tree behind one read-write lock. */
final class Solution {
    private Solution() {}

    static FileSystemApi create(Clock clock) { return new MemoryFileSystem(clock); }

    static Filters filters() { return new BasicFilters(); }
}

abstract class Entry {
    final String name;
    Dir parent;
    Instant modified;

    Entry(String name, Instant now) { this.name = name; this.modified = now; }
    abstract long size();
    abstract boolean isDir();

    String path() {
        if (parent == null) return "/";
        String up = parent.path();
        return (up.equals("/") ? "" : up) + "/" + name;
    }

    NodeInfo info() { return new NodeInfo(path(), name, isDir(), size(), modified); }
}

class FileEntry extends Entry {
    String content = "";
    FileEntry(String name, Instant now) { super(name, now); }
    long size() { return content.length(); }
    boolean isDir() { return false; }
}

class Dir extends Entry {
    final Map<String, Entry> children = new TreeMap<>();
    Dir(String name, Instant now) { super(name, now); }
    long size() { return 0; }
    boolean isDir() { return true; }
    void add(Entry e, Instant now) { e.parent = this; children.put(e.name, e); modified = now; }
    void remove(Entry e, Instant now) { children.remove(e.name); e.parent = null; modified = now; }
}

class MemoryFileSystem implements FileSystemApi {
    private final Clock clock;
    private final Dir root;
    private final ReadWriteLock lock = new ReentrantReadWriteLock();
    private String cwd = "/";

    MemoryFileSystem(Clock clock) { this.clock = clock; this.root = new Dir("", clock.instant()); }

    private List<String> normalize(String path) {
        Deque<String> out = new ArrayDeque<>();
        String full = path.startsWith("/") ? path : cwd + "/" + path;
        for (String part : full.split("/")) {
            if (part.isEmpty() || part.equals(".")) continue;
            if (part.equals("..")) { if (!out.isEmpty()) out.removeLast(); }
            else out.addLast(part);
        }
        return new ArrayList<>(out);
    }

    private Entry lookup(List<String> parts, String original) {
        Entry cur = root;
        for (String p : parts) {
            if (!(cur instanceof Dir d)) throw new NotADirectoryException("not a directory: " + cur.path());
            cur = d.children.get(p);
            if (cur == null) throw new NotFoundException("no such file or directory: " + original);
        }
        return cur;
    }

    private Dir parentOf(List<String> parts, String original) {
        Entry p = lookup(parts.subList(0, parts.size() - 1), original);
        if (!(p instanceof Dir d)) throw new NotADirectoryException("not a directory: " + p.path());
        return d;
    }

    public void mkdir(String path, boolean parents) {
        lock.writeLock().lock();
        try {
            List<String> parts = normalize(path);
            if (parts.isEmpty()) {
                if (parents) return;
                throw new AlreadyExistsException("already exists: /");
            }
            Dir cur = root;
            for (int i = 0; i < parts.size(); i++) {
                boolean last = i == parts.size() - 1;
                Entry next = cur.children.get(parts.get(i));
                if (next == null) {
                    if (!last && !parents) throw new NotFoundException("no such directory: " + parts.get(i));
                    next = new Dir(parts.get(i), clock.instant());
                    cur.add(next, clock.instant());
                } else if (last) {
                    if (parents && next instanceof Dir) return;
                    throw new AlreadyExistsException("already exists: " + next.path());
                } else if (!(next instanceof Dir)) {
                    throw new NotADirectoryException("not a directory: " + next.path());
                }
                cur = (Dir) next;
            }
        } finally { lock.writeLock().unlock(); }
    }

    public void cd(String path) {
        lock.writeLock().lock();
        try {
            List<String> parts = normalize(path);
            Entry e = lookup(parts, path);
            if (!(e instanceof Dir)) throw new NotADirectoryException("not a directory: " + path);
            cwd = "/" + String.join("/", parts);
        } finally { lock.writeLock().unlock(); }
    }

    public String pwd() {
        lock.readLock().lock();
        try { return cwd; } finally { lock.readLock().unlock(); }
    }

    public List<String> ls(String path) {
        lock.readLock().lock();
        try {
            Entry e = lookup(normalize(path), path);
            if (!(e instanceof Dir d)) return List.of(e.name);
            List<String> names = new ArrayList<>();
            for (Entry c : d.children.values()) names.add(c.isDir() ? c.name + "/" : c.name);
            return names;
        } finally { lock.readLock().unlock(); }
    }

    public void createFile(String path) {
        lock.writeLock().lock();
        try {
            List<String> parts = normalize(path);
            if (parts.isEmpty()) throw new AlreadyExistsException("already exists: /");
            Dir parent = parentOf(parts, path);
            String name = parts.get(parts.size() - 1);
            if (parent.children.containsKey(name)) throw new AlreadyExistsException("already exists: " + path);
            Instant now = clock.instant();
            parent.add(new FileEntry(name, now), now);
        } finally { lock.writeLock().unlock(); }
    }

    public void write(String path, String content) {
        lock.writeLock().lock();
        try {
            if (!(lookup(normalize(path), path) instanceof FileEntry f)) throw new IsADirectoryException("is a directory: " + path);
            f.content = content;
            f.modified = clock.instant();
        } finally { lock.writeLock().unlock(); }
    }

    public String read(String path) {
        lock.readLock().lock();
        try {
            if (!(lookup(normalize(path), path) instanceof FileEntry f)) throw new IsADirectoryException("is a directory: " + path);
            return f.content;
        } finally { lock.readLock().unlock(); }
    }

    public void delete(String path, boolean recursive) {
        lock.writeLock().lock();
        try {
            List<String> parts = normalize(path);
            if (parts.isEmpty()) throw new IllegalArgumentException("cannot delete the root");
            Entry e = lookup(parts, path);
            if (e instanceof Dir d && !d.children.isEmpty() && !recursive) throw new NotEmptyException("directory not empty: " + path);
            e.parent.remove(e, clock.instant());
        } finally { lock.writeLock().unlock(); }
    }

    public NodeInfo stat(String path) {
        lock.readLock().lock();
        try { return lookup(normalize(path), path).info(); } finally { lock.readLock().unlock(); }
    }

    public List<String> find(String start, Filter filter) {
        lock.readLock().lock();
        try {
            List<String> hits = new ArrayList<>();
            Deque<Entry> stack = new ArrayDeque<>();
            stack.push(lookup(normalize(start), start));
            while (!stack.isEmpty()) {
                Entry e = stack.pop();
                NodeInfo info = e.info();
                if (filter.test(info)) hits.add(info.path());
                if (e instanceof Dir d) for (Entry c : d.children.values()) stack.push(c);
            }
            Collections.sort(hits);
            return hits;
        } finally { lock.readLock().unlock(); }
    }
}

class BasicFilters implements Filters {
    public Filter nameLike(String glob) {
        StringBuilder sb = new StringBuilder();
        String[] parts = glob.split("\\*", -1);
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) sb.append(".*");
            if (!parts[i].isEmpty()) sb.append(Pattern.quote(parts[i]));
        }
        Pattern p = Pattern.compile(sb.toString(), Pattern.DOTALL);
        return n -> p.matcher(n.name()).matches();
    }
    public Filter extension(String ext) { return n -> !n.directory() && n.name().endsWith("." + ext); }
    public Filter sizeBetween(long min, long max) { return n -> !n.directory() && n.size() >= min && n.size() <= max; }
    public Filter modifiedAfter(Instant t) { return n -> n.modified().isAfter(t); }
    public Filter and(Filter a, Filter b) { return n -> a.test(n) && b.test(n); }
    public Filter or(Filter a, Filter b) { return n -> a.test(n) || b.test(n); }
    public Filter not(Filter f) { return n -> !f.test(n); }
}
