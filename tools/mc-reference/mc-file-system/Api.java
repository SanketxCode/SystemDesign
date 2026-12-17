import java.time.Instant;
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
