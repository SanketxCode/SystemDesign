SDH.addTopic({
  id: 'lld-logger',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Logging Framework',
  subtitle: 'Levels, formatters, appenders, a handler chain and an async queue with batching: a miniature Log4j that a beginner can explain end to end.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'logger', 'chain-of-responsibility', 'strategy-pattern', 'async', 'blocking-queue', 'rotation', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'concurrency-basics'],
  related: ['patterns-behavioral', 'patterns-creational', 'patterns-structural', 'solid', 'observability', 'lld-notification', 'message-queues'],
  summary: 'Design a logging framework: a Logger with levels, pluggable formatters, multiple appenders (console, rolling file, async), and per-appender level filtering through a chain of handlers. The senior details are an async appender built on a bounded BlockingQueue with batching and a flush-on-shutdown guarantee, an explicit overflow policy, and honest use of Singleton and Factory.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a logging framework** like Log4j, Logback or `java.util.logging`. Application code calls `logger.info(\"order placed\")`. The framework decides whether the message is important enough, formats it, and writes it to one or more destinations: the console, a file, maybe a remote collector." },
        { t: 'p', text: "The problem looks like three print statements and is actually a tour of design ideas: separating *what happened* (a record) from *how it looks* (formatter) from *where it goes* (appender); filtering by level; and the unusual constraint that **logging must be cheap and must never break the application**. A logger that blocks request threads on disk I/O, or throws an exception that fails a payment, is worse than no logger." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Clean separation of formatter, appender and filter; correct use of one or two patterns (not all of them); an async appender that does not lose messages on shutdown; and an answer to 'what if the disk is slow or the queue is full?'." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Which levels? (DEBUG < INFO < WARN < ERROR; extensible ordering.)",
          "Multiple destinations at once? (Yes: console plus file plus others.)",
          "Can different destinations have different minimum levels? (Yes: console INFO, file ERROR.)",
          "Output format: plain text, JSON? Selectable per destination? (Yes, a formatter per appender.)",
          "Synchronous or asynchronous writes? (Both; async must not lose messages on shutdown.)",
          "File rotation by size or date? (Size-based with a bounded number of backups.)",
          "Named loggers per class and hierarchy (`com.shop.orders` inherits from `com.shop`)? (Assume flat names; hierarchy is a follow-up.)",
          "Thread-safe? (Yes: many threads log concurrently.)",
          "What happens when the system is overloaded? (Configurable: block or drop with a counter.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Log at four levels; messages below the logger's threshold are discarded cheaply.",
          "Each message becomes an immutable record with timestamp, level, logger name, thread and text.",
          "Pluggable formatter and appender; a handler chain applies per-destination level thresholds.",
          "Async appender with a bounded queue, batching, and a `close()` that flushes everything.",
          "Size-based file rotation with N backups."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Low latency on the calling thread (async path: enqueue only).",
          "Thread-safe; log lines from different threads never interleave mid-line.",
          "Logging failures never propagate to the caller.",
          "Testable: timestamps from an injected clock."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Logger hierarchy and inheritance, MDC/structured context, config-file parsing, remote shipping (discussed in follow-ups)."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['level', '`Level` enum', 'Fixed, ordered set. Comparing `ordinal()` implements "at least WARN".'],
          ['log message / event', '`LogRecord` record', 'Immutable snapshot taken at the call site, safe to hand to another thread.'],
          ['format', '`Formatter` interface; `PlainFormatter`, `JsonFormatter`', 'Presentation varies independently of destination.'],
          ['destination / sink', '`Appender` interface; `ConsoleAppender`, `FileAppender`, `AsyncAppender`', 'Where bytes go. Each has its own resources and failure modes.'],
          ['level filter per destination', '`LogHandler` chain', 'Each handler checks its threshold and passes the record on.'],
          ['logger', '`Logger` class', 'The API application code touches; owns a threshold and the head of the chain.'],
          ['logger by name', '`LoggerFactory`', 'Hands out one `Logger` per name, sharing configuration.'],
          ['rotate', 'method on `FileAppender`', 'Needs file-size state, so it belongs to the appender, not to the logger.'],
          ['batch / flush / shutdown', 'inside `AsyncAppender`', 'Concurrency detail hidden behind the same `Appender` interface (Decorator).']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'Three axes of change', text: "Level (filter), format (presentation), destination (I/O). If an interviewer says 'add JSON output' that must touch only a formatter; 'add Kafka' only an appender; 'add a TRACE level' only the enum. Whenever a change touches two of these, your design has coupled them." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Logger to handler chain to appenders; the async appender decorates any appender.', nodes: [
          { id: 'app', label: 'Application code', kind: 'client' },
          { id: 'lf', label: 'LoggerFactory', kind: 'service', sub: 'name to Logger' },
          { id: 'lg', label: 'Logger', kind: 'service', sub: 'level + chain head' },
          { id: 'h1', label: 'LogHandler (INFO)', kind: 'worker' },
          { id: 'h2', label: 'LogHandler (ERROR)', kind: 'worker' },
          { id: 'ap', label: 'Appender', kind: 'service', sub: 'interface' },
          { id: 'con', label: 'ConsoleAppender', kind: 'storage' },
          { id: 'asy', label: 'AsyncAppender', kind: 'queue', sub: 'BlockingQueue' },
          { id: 'fil', label: 'FileAppender', kind: 'storage', sub: 'rotation' },
          { id: 'fmt', label: 'Formatter', kind: 'service', sub: 'Plain / Json' }
        ], edges: [
          { from: 'app', to: 'lf', label: 'getLogger(name)' },
          { from: 'lf', to: 'lg', label: 'creates' },
          { from: 'lg', to: 'h1', label: 'record' },
          { from: 'h1', to: 'h2', label: 'next' },
          { from: 'h1', to: 'con', label: 'writes' },
          { from: 'h2', to: 'asy', label: 'writes' },
          { from: 'asy', to: 'fil', label: 'delegate (worker thread)' },
          { from: 'con', to: 'ap', label: 'implements', dashed: true },
          { from: 'con', to: 'fmt', label: 'uses', dashed: true },
          { from: 'fil', to: 'fmt', label: 'uses', dashed: true }
        ] },
        { t: 'p', text: "Notice that `AsyncAppender` both implements `Appender` and holds an `Appender`. That is the **Decorator** pattern ([[patterns-structural]]): asynchrony is a capability you wrap around any destination rather than a separate subclass of every appender." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`Formatter` (and `Appender`)', 'Format and destination vary independently and are chosen at configuration time.', 'Subclasses like `JsonFileLogger`, `PlainConsoleLogger`: m x n classes.'],
          ['Chain of Responsibility', '`LogHandler` with `next`', 'Each handler applies its own threshold and forwards the record; adding a destination or filter is adding a link.', 'One loop with `if (level >= x && ...)` ladders inside the logger; every new rule edits it.'],
          ['Decorator ([[patterns-structural]])', '`AsyncAppender` wraps another `Appender`', 'Adds queueing and a worker thread without changing the wrapped sink.', '`AsyncFileAppender`, `AsyncConsoleAppender`... one per sink.'],
          ['Factory / registry ([[patterns-creational]])', '`LoggerFactory.getLogger(name)`', 'Names map to shared logger instances; configuration is applied once.', '`new Logger(...)` scattered through the code base with duplicated setup.'],
          ['Singleton (judiciously)', 'A single process-wide `LoggerFactory` instance, if any', 'Logging is a cross-cutting concern that every class needs, so a global access point is pragmatic.', 'Passing a logger through every constructor. Cleaner but noisy; and a hard Singleton that cannot be replaced in tests is worse.'],
          ['Immutable record', '`LogRecord`', 'Safe to pass across threads and queue without copying or locking.', 'Passing a mutable builder or the raw message plus a mutable context.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'callout', kind: 'warn', title: 'Be honest about the chain', text: "Textbook Chain of Responsibility stops at the first handler that handles the request. Logging handlers usually *all* act (fan-out), so this is the variant where each link processes and also forwards. Say that out loud. Log4j and Logback actually keep a list of appenders on a logger, which is also a defensible design. Choose the chain if the interviewer wants to see the pattern, and mention the list as the pragmatic equivalent." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "One file `Main.java`, compiled and run. Four parts: model and formatters, appenders (including rotation and async), the chain plus logger, and a driver that writes to a temp directory." },
        { t: 'code', lang: 'java', caption: '1. Model and formatters.', code: `import java.io.BufferedWriter;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

enum Level {
    DEBUG, INFO, WARN, ERROR;
    boolean atLeast(Level threshold) { return this.ordinal() >= threshold.ordinal(); }
}

/** Immutable snapshot taken on the caller's thread, so async appenders see the right thread name and time. */
record LogRecord(long epochMillis, Level level, String logger, String thread, String message) { }

interface Formatter {
    String format(LogRecord r);
}

class PlainFormatter implements Formatter {
    @Override public String format(LogRecord r) {
        return Instant.ofEpochMilli(r.epochMillis()) + " [" + r.level() + "] " + r.logger() + " - " + r.message();
    }
}

class JsonFormatter implements Formatter {
    @Override public String format(LogRecord r) {
        return "{\\"ts\\":" + r.epochMillis() + ",\\"level\\":\\"" + r.level() + "\\",\\"logger\\":\\"" + escape(r.logger())
            + "\\",\\"msg\\":\\"" + escape(r.message()) + "\\"}";
    }
    private static String escape(String s) {
        return s.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"").replace("\\n", "\\\\n");
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Appenders: console, rolling file, async decorator.', code: `interface Appender {
    void append(LogRecord r);
    void close();
}

class ConsoleAppender implements Appender {
    private final PrintStream out;
    private final Formatter formatter;
    ConsoleAppender(PrintStream out, Formatter formatter) { this.out = out; this.formatter = formatter; }
    @Override public void append(LogRecord r) { out.println(formatter.format(r)); }   // PrintStream.println is synchronized
    @Override public void close() { out.flush(); }
}

/** Size-based rotation: app.log -> app.log.1 -> app.log.2 ... keeping maxBackups files. */
class FileAppender implements Appender {
    private final Path file;
    private final Formatter formatter;
    private final long maxBytes;
    private final int maxBackups;
    private BufferedWriter writer;
    private long written;

    FileAppender(Path file, Formatter formatter, long maxBytes, int maxBackups) {
        this.file = file; this.formatter = formatter; this.maxBytes = maxBytes; this.maxBackups = maxBackups;
        try { open(); } catch (IOException e) { throw new IllegalStateException(e); }
    }

    private void open() throws IOException {
        writer = Files.newBufferedWriter(file, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        written = Files.size(file);
    }

    @Override public synchronized void append(LogRecord r) {
        try {
            String line = formatter.format(r) + System.lineSeparator();
            if (written + line.length() > maxBytes && written > 0) rotate();
            writer.write(line);
            written += line.length();
        } catch (IOException e) {
            System.err.println("log write failed: " + e.getMessage());   // never throw into the application
        }
    }

    private void rotate() throws IOException {
        writer.close();
        for (int i = maxBackups - 1; i >= 1; i--) {
            Path from = Path.of(file + "." + i);
            if (Files.exists(from)) Files.move(from, Path.of(file + "." + (i + 1)), StandardCopyOption.REPLACE_EXISTING);
        }
        Files.move(file, Path.of(file + ".1"), StandardCopyOption.REPLACE_EXISTING);
        open();
    }

    @Override public synchronized void close() {
        try { writer.close(); } catch (IOException e) { System.err.println("log close failed: " + e.getMessage()); }
    }
}

enum OverflowPolicy { BLOCK, DROP }

/** Decorator: callers only enqueue; one worker thread drains in batches and writes to the delegate. */
class AsyncAppender implements Appender {
    private final Appender delegate;
    private final BlockingQueue<LogRecord> queue;
    private final OverflowPolicy policy;
    private final int batchSize;
    private final AtomicLong dropped = new AtomicLong();
    private final Thread worker;
    private volatile boolean running = true;

    AsyncAppender(Appender delegate, int capacity, int batchSize, OverflowPolicy policy) {
        this.delegate = delegate; this.batchSize = batchSize; this.policy = policy;
        this.queue = new ArrayBlockingQueue<>(capacity);
        this.worker = new Thread(this::drainLoop, "log-async-worker");
        this.worker.setDaemon(true);
        this.worker.start();
    }

    @Override public void append(LogRecord r) {
        if (!running) return;
        try {
            if (policy == OverflowPolicy.BLOCK) queue.put(r);
            else if (!queue.offer(r)) dropped.incrementAndGet();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void drainLoop() {
        List<LogRecord> batch = new ArrayList<>(batchSize);
        while (running || !queue.isEmpty()) {            // keep going until the queue is empty after close()
            try {
                LogRecord first = queue.poll(50, TimeUnit.MILLISECONDS);
                if (first == null) continue;
                batch.add(first);
                queue.drainTo(batch, batchSize - 1);
                for (LogRecord r : batch) delegate.append(r);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } finally {
                batch.clear();
            }
        }
    }

    long droppedCount() { return dropped.get(); }

    @Override public void close() {
        running = false;                                 // stop accepting; worker drains what is left
        try { worker.join(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        delegate.close();
    }
}` },
        { t: 'code', lang: 'java', caption: '3. Handler chain, Logger and factory.', code: `/** Chain of Responsibility (fan-out variant): apply own threshold, write, then forward. */
class LogHandler {
    private final Level threshold;
    private final Appender appender;
    private LogHandler next;

    LogHandler(Level threshold, Appender appender) { this.threshold = threshold; this.appender = appender; }

    LogHandler linkTo(LogHandler next) { this.next = next; return next; }

    void handle(LogRecord r) {
        if (r.level().atLeast(threshold)) appender.append(r);
        if (next != null) next.handle(r);
    }
}

class Logger {
    private final String name;
    private final LongSupplier clock;
    private final LogHandler chain;
    private volatile Level level;

    Logger(String name, Level level, LongSupplier clock, LogHandler chain) {
        this.name = name; this.level = level; this.clock = clock; this.chain = chain;
    }

    void setLevel(Level level) { this.level = level; }

    void debug(String m) { log(Level.DEBUG, m); }
    void info(String m)  { log(Level.INFO, m); }
    void warn(String m)  { log(Level.WARN, m); }
    void error(String m) { log(Level.ERROR, m); }

    private void log(Level l, String message) {
        if (!l.atLeast(level)) return;                   // cheap early exit, no record allocated
        try {
            chain.handle(new LogRecord(clock.getAsLong(), l, name, Thread.currentThread().getName(), message));
        } catch (RuntimeException e) {
            System.err.println("logging failed: " + e);   // logging must not break the caller
        }
    }
}

/** One Logger per name, sharing the same chain. Create one instance per process (or inject it). */
class LoggerFactory {
    private final ConcurrentMap<String, Logger> loggers = new ConcurrentHashMap<>();
    private final Level defaultLevel;
    private final LongSupplier clock;
    private final LogHandler chain;

    LoggerFactory(Level defaultLevel, LongSupplier clock, LogHandler chain) {
        this.defaultLevel = defaultLevel; this.clock = clock; this.chain = chain;
    }

    Logger getLogger(String name) {
        return loggers.computeIfAbsent(name, n -> new Logger(n, defaultLevel, clock, chain));
    }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver: console INFO+, async rotating file ERROR+.', code: `public class Main {
    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("logdemo");
        Path logFile = dir.resolve("app.log");

        Appender console = new ConsoleAppender(System.out, new PlainFormatter());
        AsyncAppender file = new AsyncAppender(
            new FileAppender(logFile, new JsonFormatter(), 120, 2), 1024, 16, OverflowPolicy.DROP);

        LogHandler head = new LogHandler(Level.INFO, console);
        head.linkTo(new LogHandler(Level.ERROR, file));

        long[] fakeTime = {0};
        LoggerFactory factory = new LoggerFactory(Level.DEBUG, () -> fakeTime[0], head);
        Logger orders = factory.getLogger("orders");

        orders.debug("cart loaded");                     // below INFO: console ignores it
        orders.info("order 42 placed");
        fakeTime[0] = 1000;
        orders.error("payment \\"declined\\" for order 42");
        fakeTime[0] = 2000;
        orders.error("inventory service timeout");
        orders.error("retries exhausted");

        file.close();                                    // flushes queue, then closes the file
        System.out.println("same logger instance: " + (factory.getLogger("orders") == orders));
        System.out.println("dropped: " + file.droppedCount());
        try (var files = Files.list(dir)) {
            files.map(p -> p.getFileName().toString()).sorted().forEach(n -> System.out.println("file: " + n));
        }
    }
}
/* Expected output:
1970-01-01T00:00:00Z [INFO] orders - order 42 placed
1970-01-01T00:00:01Z [ERROR] orders - payment "declined" for order 42
1970-01-01T00:00:02Z [ERROR] orders - inventory service timeout
1970-01-01T00:00:02Z [ERROR] orders - retries exhausted
same logger instance: true
dropped: 0
file: app.log
file: app.log.1
file: app.log.2
*/` },
        { t: 'h', text: 'Decisions worth saying out loud' },
        { t: 'list', ordered: false, items: [
          "**The record is built on the caller's thread.** Thread name and timestamp must be captured before crossing the queue, otherwise the async worker would stamp every line with its own name.",
          "**Level check first.** A disabled `debug` does no allocation. In real frameworks this is why you see `if (logger.isDebugEnabled())` or lambda-based message suppliers: *building* an expensive message string is the cost, not the call.",
          "**Appenders never throw.** The file appender catches I/O errors and reports to `System.err`, the logger catches runtime exceptions. Logging is observability, not business logic.",
          "**`close()` ordering.** Flip `running`, let the worker drain, `join`, then close the delegate. Closing the delegate first would lose or break the final batch.",
          "**Daemon worker plus explicit close.** Daemon means the JVM can exit; the explicit close (or a shutdown hook) is what guarantees the flush."
        ] }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'An ERROR logged on a request thread: the console writes inline, the file write is deferred to the async worker.', actors: [
          { id: 't', label: 'Request thread' }, { id: 'l', label: 'Logger' }, { id: 'h', label: 'Handler chain' }, { id: 'a', label: 'AsyncAppender' }, { id: 'w', label: 'Worker + FileAppender' }
        ], steps: [
          { from: 't', to: 'l', text: 'error("payment declined")' },
          { from: 'l', to: 'l', text: 'level check, build immutable LogRecord', note: 'thread name captured here' },
          { from: 'l', to: 'h', text: 'handle(record)' },
          { from: 'h', to: 'h', text: 'INFO handler: console.append(record)' },
          { from: 'h', to: 'a', text: 'ERROR handler: append(record)' },
          { from: 'a', to: 'a', text: 'queue.offer(record)', note: 'returns immediately' },
          { from: 'l', to: 't', text: 'returns', dashed: true },
          { from: 'a', to: 'w', text: 'worker drainTo(batch) and write', note: 'off the request thread' }
        ] },
        { t: 'sequence', caption: 'Orderly shutdown guarantees the queue is flushed before the file is closed.', actors: [
          { id: 'm', label: 'Main thread' }, { id: 'a', label: 'AsyncAppender' }, { id: 'w', label: 'Worker' }, { id: 'f', label: 'FileAppender' }
        ], steps: [
          { from: 'm', to: 'a', text: 'close()' },
          { from: 'a', to: 'a', text: 'running = false', note: 'new appends are ignored' },
          { from: 'w', to: 'f', text: 'drain remaining batches' },
          { from: 'w', to: 'a', text: 'loop exits when queue empty', dashed: true },
          { from: 'm', to: 'w', text: 'join()' },
          { from: 'm', to: 'f', text: 'delegate.close()', note: 'file flushed and closed last' }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['JSON or logfmt output', 'A new `Formatter`.', 'Logger, handlers, appenders.'],
          ['Send errors to Slack or Kafka', 'A new `Appender` (wrap it in `AsyncAppender` because network calls are slow).', 'Everything else.'],
          ['TRACE or FATAL level', 'An enum constant in the right position.', 'Callers that use `atLeast`.'],
          ['Daily rotation, compression', 'A new rolling policy; extract a `RotationPolicy` interface from `FileAppender` (size today, time tomorrow).', 'Logger and formatters.'],
          ['Logger hierarchy (`com.shop` configures `com.shop.orders`)', 'A parent pointer on `Logger` and a level lookup that walks up; factory builds names split on dots.', 'Appenders and formatters.'],
          ['Context fields (request id, user id)', 'A thread-local context (MDC) copied into `LogRecord` at creation; formatters print it.', 'Appenders.'],
          ['Filter by message content or sampling', 'Another `LogHandler` subclass in the chain.', 'Existing handlers (Open/Closed).']
        ], caption: 'Each change touches exactly one axis.' },
        { t: 'p', text: "The `RotationPolicy` extraction is the best example to volunteer. Today `FileAppender` mixes two responsibilities: writing and deciding when to roll. Splitting them makes it comply with the Single Responsibility Principle ([[solid]]) and lets size, time and hybrid policies coexist." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and trade-offs',
      blocks: [
        { t: 'h', text: 'Real hazards' },
        { t: 'list', ordered: false, items: [
          "**Interleaved lines.** Two threads writing to one `BufferedWriter` without a lock can interleave halves of lines. `FileAppender.append` is `synchronized` so each line is atomic. The async worker makes this a non-issue because only one thread ever writes.",
          "**Rotation race.** Thread A checks size, thread B checks size, both rotate; one rename fails or logs go to a closed writer. Rotation happens inside the same `synchronized` block as the write.",
          "**Lost messages at shutdown.** If `close()` simply interrupts the worker, queued messages vanish. The drain-then-join order prevents this. Also register a JVM shutdown hook that calls `close()`, because logs from the last seconds before a crash matter most.",
          "**Queue full.** The producer blocks (back-pressure onto request threads, which can turn a slow disk into an outage) or drops (lose data, keep the app alive). Neither is universally right.",
          "**Check-then-act on factory creation.** Using `computeIfAbsent` avoids two logger instances per name.",
          "**Level changes at runtime.** `volatile Level` gives visibility without a lock; staleness of a few nanoseconds is harmless."
        ] },
        { t: 'compare', title: 'Overflow policy: BLOCK vs DROP', items: [
          { name: 'BLOCK', pros: ['No lost records', 'Right for audit logs'], cons: ['A slow disk stalls request threads', 'Can cause cascading latency'], useWhen: 'Audit or compliance trails where loss is unacceptable.' },
          { name: 'DROP (with a counter)', pros: ['Application latency is protected', 'Dropped count is observable'], cons: ['Incident logs may be missing exactly when the system is overloaded'], useWhen: 'Debug and info logs on latency-sensitive paths. Keep ERROR on a blocking or larger queue.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Locking granularity', text: "One lock per appender, not per logger: loggers are lightweight and stateless, and the only shared mutable resource is the output stream. Batching on the async path amortises the lock and the system call: writing 16 lines under one lock acquisition and one flush is far cheaper than 16 separate ones. The high-throughput frameworks go further with a lock-free ring buffer (Log4j2's async loggers use the LMAX Disruptor), which removes lock contention between producers entirely." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed.** Local files on hundreds of hosts are not searchable. Keep the local logger and make the appender ship records: write structured JSON lines to a local file or stdout, and let an agent (Fluent Bit, Filebeat, a sidecar) tail and forward to a durable buffer such as Kafka ([[message-queues]]), then an indexer (Elasticsearch/OpenSearch) or object storage for search and retention. Decoupling the app from the network via a local file means a collector outage never blocks request threads. Add a request or trace id to each record so a single request is traceable across services ([[observability]]). The application still depends only on the `Appender` interface.",
          "**Why not log directly to the network from the request thread?** Network calls have unbounded latency and fail independently. Local write, then asynchronous shipping, bounds both.",
          "**How do you avoid expensive string building for disabled levels?** Check the level first or accept a `Supplier<String>`; the message is built only if the level passes.",
          "**Should the logger be a Singleton?** A process-wide factory is acceptable because logging is cross-cutting, but do not hard-code static access in the classes under test; inject the factory or logger, or make the static a thin default over an overridable instance.",
          "**How would you guarantee a log line is on disk before replying to the client?** That is no longer logging; it is a write-ahead log. Use a synchronous, fsynced appender for that stream only.",
          "**Handle exceptions with stack traces?** Add a `Throwable` field to `LogRecord`; the formatter renders it. Keep stack traces on a single logical record, escaping newlines in JSON.",
          "**Sampling under load?** A handler in the chain that passes every Nth DEBUG record but never drops WARN or ERROR."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Separation', 'A Logger class that formats and writes', 'Record, formatter, appender, handler: three axes of change each behind an interface'],
          ['Patterns', 'Names Singleton and Factory', 'Uses Strategy, Decorator and the handler chain with a stated reason, and admits where Singleton is a liability'],
          ['Async', '"Put it on a thread"', 'Bounded queue, batching, overflow policy with a counter, drain-then-join shutdown, shutdown hook'],
          ['Robustness', 'Exceptions propagate', 'Logging never throws into business code and failures go to a fallback stream'],
          ['Performance', 'Ignores cost', 'Level check before allocation, record built on caller thread, per-appender lock, mentions ring buffers'],
          ['Scope', 'Single process', 'Local structured logs shipped by an agent to a queue and index, with trace ids']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Separate three axes of change: level (filter), format (Formatter) and destination (Appender); a new requirement should touch exactly one.',
    'Build an immutable LogRecord on the caller thread so async appenders keep correct thread and time information.',
    'Wrap any appender in an AsyncAppender (Decorator): bounded BlockingQueue, batch drain, explicit overflow policy and a drain-then-join close.',
    'Choose overflow behaviour deliberately: BLOCK protects data and risks latency, DROP protects latency and risks missing incident logs.',
    'Logging must never throw into the application and the level check must run before any allocation.',
    'The handler chain here is the fan-out variant of Chain of Responsibility; a list of appenders is the pragmatic equivalent.',
    'Distributed logging keeps the local appender interface and ships structured lines through an agent and a queue, never from the request thread.'
  ],
  interviewQuestions: [
    { q: 'Design a logging framework with multiple destinations and levels.', level: 'SDE-2', hint: 'Which parts vary independently?', answer: ['Level enum, immutable LogRecord, Formatter and Appender interfaces so format and destination vary independently.', 'Per-destination thresholds through a handler chain (or appender list); Logger applies its own threshold first.', 'Factory returns named loggers; thread safety by per-appender lock; rotation inside the file appender.'] },
    { q: 'How would you make logging asynchronous without losing messages on shutdown?', level: 'SDE-2', hint: 'Think about the order of operations in close().', answer: ['Callers enqueue to a bounded BlockingQueue; a worker drains in batches to the delegate appender.', 'close(): stop accepting, let the worker drain until empty, join it, then close the delegate; add a JVM shutdown hook.', 'Decide overflow policy: block or drop with a counter; keep high-severity logs on the safer path.'] },
    { q: 'Your service latency spikes whenever the log disk is slow. Why, and what do you change?', level: 'SDE-2', hint: 'Who is doing the writing?', answer: ['Synchronous appenders (or a BLOCK queue that is full) put disk latency on request threads.', 'Move to an async appender with a bounded queue and DROP for low severity, plus a counter and an alert on drops.', 'Consider logging to stdout and letting an agent handle files and shipping.'] }
  ],
  quiz: [
    { q: 'The async appender builds the log record on the worker thread, reading Thread.currentThread().getName() there. What do you observe in the output?', options: ['Correct request thread names', 'Every line shows the worker thread name, so you lose which request logged it', 'The timestamp is earlier than the real event', 'Lines are dropped'], answer: 1, explain: 'Thread-dependent data must be captured at the call site. The worker thread is the same for every record, so all lines would carry its name. Build an immutable record before enqueueing.' },
    { q: 'close() on your async appender interrupts the worker and immediately closes the file. What is the risk?', options: ['None, the queue is flushed by the JVM', 'The file is opened twice', 'Rotation fails', 'Messages still in the queue are lost, often the final errors before shutdown'], answer: 3, explain: 'Interrupting abandons whatever is queued. Correct shutdown stops accepting, drains the queue, joins the worker and only then closes the delegate.' },
    { q: 'A bounded queue with BLOCK policy fills because the disk stalls for 30 seconds. What happens to the application?', options: ['Logging silently stops', 'Request threads block on logger calls, so a logging problem becomes an outage', 'Messages are written to the console instead', 'The queue grows past its capacity'], answer: 1, explain: 'A full bounded queue with blocking puts back-pressure on callers. That protects data but couples latency to the disk. DROP with a counter protects the application instead.' },
    { q: 'Two threads call getLogger("orders") for the first time at once using get then put on a HashMap. What can go wrong?', options: ['Two Logger objects are created and one is lost, along with its level setting', 'The JVM throws ConcurrentModificationException every time', 'Nothing, since loggers are stateless', 'The second call returns null forever'], answer: 0, explain: 'Check-then-act races can create two loggers; a runtime setLevel on one is invisible to the other, and a plain HashMap can also corrupt under concurrent writes. Use ConcurrentHashMap.computeIfAbsent.' },
    { q: 'You want JSON output for the file but plain text on the console. Which design supports that with no new subclasses per combination?', options: ['A JsonConsoleLogger and a PlainFileLogger', 'A global flag in Logger', 'A Formatter injected into each appender', 'A switch on the destination name inside Logger.log'], answer: 2, explain: 'Strategy: each appender holds its own Formatter, so format and destination vary independently. Subclass-per-combination grows as formats x destinations.' }
  ],
  flashcards: [
    { front: 'Three axes of change in a logger', back: 'Level (filter), format (Formatter strategy), destination (Appender). A new requirement should touch only one.' },
    { front: 'Why is AsyncAppender a Decorator?', back: 'It implements Appender and wraps another Appender, adding a queue and worker thread to any sink without subclassing each one.' },
    { front: 'Safe shutdown order for an async appender', back: 'Stop accepting, drain the queue, join the worker, then close the delegate (plus a JVM shutdown hook).' },
    { front: 'BLOCK vs DROP on a full log queue', back: 'BLOCK keeps all data but can stall request threads; DROP protects latency but loses records, so count and alert on drops.' },
    { front: 'Why build LogRecord on the caller thread?', back: 'Thread name, timestamp and context are only correct at the call site; the immutable record is then safe to pass across threads.' },
    { front: 'Why check level before building the message?', back: 'String building is the real cost of disabled logs; an early level check or Supplier avoids allocation.' },
    { front: 'Fan-out Chain of Responsibility', back: 'Each handler applies its own rule and also forwards to the next, unlike the classic variant that stops at the first handler.' },
    { front: 'Distributed logging architecture', back: 'Write structured lines locally, let an agent ship them through a queue to an index; the app never calls the network on the request path.' }
  ],
  resources: [
    { title: 'Chain of Responsibility', url: 'https://refactoring.guru/design-patterns/chain-of-responsibility', type: 'article', author: 'Refactoring.Guru', why: 'Beginner-friendly explanation of the pattern and its variants, including the non-terminating handler used here.', free: true },
    { title: 'Logback architecture', url: 'https://logback.qos.ch/manual/architecture.html', type: 'docs', author: 'QOS.ch', why: 'Loggers, appenders, layouts and levels: the real-world model your design mirrors, including appender additivity.', free: true },
    { title: 'Log4j 2 asynchronous loggers', url: 'https://logging.apache.org/log4j/2.x/manual/async.html', type: 'docs', author: 'Apache Logging Services', why: 'How a production framework achieves low-latency async logging with a ring buffer instead of a locked queue.', free: true },
  ]
});
