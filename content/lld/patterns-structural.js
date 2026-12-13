SDH.addTopic({
  id: 'patterns-structural',
  track: 'lld',
  kind: 'concept',
  title: 'Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite',
  subtitle: 'Wiring classes together so incompatible, layered, or tree-shaped things can be used through one clean interface.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['design-patterns', 'adapter', 'decorator', 'facade', 'proxy', 'composite', 'bridge', 'flyweight', 'java'],
  prereqs: ['oop-principles', 'solid', 'patterns-creational'],
  related: ['patterns-behavioral', 'uml-and-modeling', 'lld-interview-framework', 'lld-notification', 'lld-logger'],
  summary: 'Structural patterns describe how classes and objects are composed into larger structures. Adapter makes mismatched interfaces fit, Decorator adds behaviour by wrapping, Facade simplifies a subsystem, Proxy controls access, Composite treats trees and leaves uniformly. Bridge and Flyweight are covered briefly. Each has a before/after Java example, JDK usages, and an honest note on when it is overkill.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: shape, not behaviour',
      blocks: [
        { t: 'p', text: "Creational patterns answer 'who builds the object'. Structural patterns answer 'how do these objects connect so the rest of the code does not care about the mess behind them'. You meet the problem the day you integrate something you do not control: a legacy billing library with `makePayment(double dollars)` when your code expects `charge(long paise)`; a payment subsystem with eleven classes you must call in a precise order; a menu where a folder contains items and other folders and you want to ask 'what is your total size?' of either." },
        { t: 'p', text: "Without structure, the mess spreads. Every caller learns the legacy API's quirks, every caller repeats the eleven-step ritual, every caller writes `if (node instanceof Folder)`. With a structural pattern, one small piece of code absorbs the awkwardness and everyone else sees a tidy interface." },
        { t: 'table', head: ['Pattern', 'Intent in one line', 'Wraps...', 'Interface to the client'], rows: [
          ['Adapter', 'Make an existing class fit the interface I need', 'One incompatible object', 'Different from the wrapped one (converted)'],
          ['Decorator', 'Add responsibilities dynamically', 'One object of the same type', 'Same as the wrapped one'],
          ['Facade', 'One simple entry point to a complex subsystem', 'Many objects', 'New, simpler'],
          ['Proxy', 'Control access to an object (lazy, remote, cached, secured)', 'One object of the same type', 'Same as the wrapped one'],
          ['Composite', 'Treat individual objects and groups uniformly', 'A tree of objects', 'Same for leaf and group'],
          ['Bridge', 'Vary abstraction and implementation independently', 'An implementor hierarchy', 'Abstraction hierarchy'],
          ['Flyweight', 'Share fine-grained immutable state to save memory', 'Shared intrinsic data', 'Same']
        ], caption: 'Adapter, Decorator and Proxy all wrap one object; they differ in intent and in whether the interface changes.' },
        { t: 'callout', kind: 'note', title: 'The identical-class-diagram trap', text: "Decorator and Proxy have almost the same UML: both implement the interface they wrap. Interviewers like asking how they differ. The answer is *intent*: a decorator **adds behaviour** the client opted into (compression, logging); a proxy **stands in** for the real object and controls access to it (lazy load, permission check, caching), usually without the client choosing to." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Adapter: make the incompatible fit',
      blocks: [
        { t: 'p', text: "Your system defines `PaymentGateway`. A vendor ships `LegacyPayLib` which you cannot modify: different method name, `double` dollars, a boolean return with no id. An **Adapter** implements your interface and translates calls to the vendor API. The core code never learns the vendor exists." },
        { t: 'code', lang: 'java', caption: 'BEFORE: callers depend on the vendor API directly. Switching vendors edits every caller.', code: `// vendor class (cannot change)
class LegacyPayLib {
    boolean makePayment(String account, double dollars) { return true; }
}

// scattered through the codebase
LegacyPayLib lib = new LegacyPayLib();
boolean ok = lib.makePayment(customerId, paise / 100.0 / 83.0);   // currency math in callers` },
        { t: 'code', lang: 'java', caption: 'AFTER: the adapter owns the translation; core code depends on PaymentGateway only.', code: `public interface PaymentGateway {
    PaymentResult charge(String customerId, long amountPaise);
}

public record PaymentResult(boolean success, String reference) {}

public class LegacyPayAdapter implements PaymentGateway {
    private static final double PAISE_PER_DOLLAR = 8300.0;     // illustrative fixed rate
    private final LegacyPayLib lib;

    public LegacyPayAdapter(LegacyPayLib lib) { this.lib = lib; }

    @Override
    public PaymentResult charge(String customerId, long amountPaise) {
        double dollars = amountPaise / PAISE_PER_DOLLAR;
        boolean ok = lib.makePayment(customerId, dollars);
        return new PaymentResult(ok, ok ? "legacy-" + System.nanoTime() : null);
    }
}

PaymentGateway gateway = new LegacyPayAdapter(new LegacyPayLib());
PaymentResult r = gateway.charge("cust-7", 199_900L);` },
        { t: 'diagram', dir: 'LR', caption: 'Adapter: the client sees only the target interface; the adapter translates to the adaptee.',
          nodes: [
            { id: 'cl', label: 'CheckoutService', kind: 'service' },
            { id: 'tg', label: '<<iface>> PaymentGateway', kind: 'gateway' },
            { id: 'ad', label: 'LegacyPayAdapter', kind: 'service' },
            { id: 'le', label: 'LegacyPayLib', kind: 'external', sub: 'cannot modify' }
          ],
          edges: [
            { from: 'cl', to: 'tg', label: 'uses' },
            { from: 'ad', to: 'tg', label: 'implements', dashed: true },
            { from: 'ad', to: 'le', label: 'delegates + converts' }
          ] },
        { t: 'p', text: "JDK adapters are everywhere: `Arrays.asList(array)` adapts an array to `List`; `new InputStreamReader(System.in)` adapts bytes to characters; `Collections.enumeration(coll)` adapts a Collection to the old `Enumeration`. In Spring, `HandlerAdapter` lets the dispatcher invoke many controller styles uniformly." },
        { t: 'callout', kind: 'tip', title: 'Anti-corruption layer', text: "At larger scale the same idea is called an anti-corruption layer: wrap every third-party or legacy API behind an interface you own, so vendor concepts do not leak into your domain model. Doing this for payment, SMS and mapping providers is a standard interview move." }
      ]
    },
    {
      id: 'decorator',
      title: 'Decorator: add behaviour by wrapping',
      blocks: [
        { t: 'p', text: "A **Decorator** implements the same interface as the object it wraps, forwards calls to it, and adds behaviour before or after. Because decorators are themselves of the interface type, they stack in any order and combination. It is the answer to the subclass explosion shown in [[oop-principles]]." },
        { t: 'code', lang: 'java', caption: 'BEFORE: a subclass per combination (compressed, encrypted, both, with logging...).', code: `class FileStorage { void put(String key, byte[] data) { /* write */ } }
class CompressedFileStorage extends FileStorage { /* gzip then super.put */ }
class EncryptedFileStorage extends FileStorage { /* encrypt then super.put */ }
class CompressedEncryptedFileStorage extends FileStorage { /* both, in a fixed order */ }
// and again for S3Storage ...` },
        { t: 'code', lang: 'java', caption: 'AFTER: one interface, small wrappers, combined at runtime.', code: `import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

public interface BlobStorage {
    void put(String key, byte[] data);
    byte[] get(String key);
}

public class InMemoryStorage implements BlobStorage {
    private final Map<String, byte[]> map = new HashMap<>();
    @Override public void put(String key, byte[] data) { map.put(key, data); }
    @Override public byte[] get(String key) { return map.get(key); }
}

public class CompressingStorage implements BlobStorage {
    private final BlobStorage inner;
    public CompressingStorage(BlobStorage inner) { this.inner = inner; }

    @Override public void put(String key, byte[] data) {
        try (ByteArrayOutputStream bos = new ByteArrayOutputStream();
             GZIPOutputStream gz = new GZIPOutputStream(bos)) {
            gz.write(data);
            gz.finish();
            inner.put(key, bos.toByteArray());
        } catch (IOException e) { throw new UncheckedIOException(e); }
    }

    @Override public byte[] get(String key) {
        byte[] stored = inner.get(key);
        if (stored == null) return null;
        try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(stored))) {
            return gz.readAllBytes();
        } catch (IOException e) { throw new UncheckedIOException(e); }
    }
}

public class LoggingStorage implements BlobStorage {
    private final BlobStorage inner;
    public LoggingStorage(BlobStorage inner) { this.inner = inner; }

    @Override public void put(String key, byte[] data) {
        System.out.println("PUT " + key + " (" + data.length + " bytes)");
        inner.put(key, data);
    }
    @Override public byte[] get(String key) {
        System.out.println("GET " + key);
        return inner.get(key);
    }
}

BlobStorage storage = new LoggingStorage(new CompressingStorage(new InMemoryStorage()));
storage.put("report.txt", "hello hello hello".getBytes());` },
        { t: 'diagram', dir: 'LR', caption: 'Decorators stack: each layer forwards inward and may transform data on the way.',
          nodes: [
            { id: 'cl', label: 'Client', kind: 'client' },
            { id: 'lg', label: 'LoggingStorage', kind: 'service' },
            { id: 'cm', label: 'CompressingStorage', kind: 'service' },
            { id: 'im', label: 'InMemoryStorage', kind: 'storage' }
          ],
          edges: [
            { from: 'cl', to: 'lg', label: 'put(key, data)' },
            { from: 'lg', to: 'cm', label: 'put' },
            { from: 'cm', to: 'im', label: 'put(gzip(data))' }
          ] },
        { t: 'p', text: "Order matters: compress then encrypt works; encrypt then compress does not (ciphertext is incompressible). The `java.io` library is the textbook case: `new BufferedInputStream(new GZIPInputStream(new FileInputStream(f)))` stacks decorators over a base stream. `Collections.synchronizedList(list)` and `Collections.unmodifiableList(list)` wrap a list and change its behaviour, the same shape (the latter is commonly described as either decorator or protection proxy depending on how you read its intent). In Spring, `@Transactional` and `@Cacheable` work by wrapping your bean in a proxy that adds behaviour around calls." },
        { t: 'callout', kind: 'warn', title: 'Costs of decorators', text: "Many small classes; stack traces are deep; identity checks (`==`, `instanceof`) see the wrapper, not the original; and a decorator that forgets to forward one method silently drops behaviour. If the interface is big (20 methods), a decorator is tedious. Keep the interface small, which is ISP from [[solid]] again." }
      ]
    },
    {
      id: 'facade',
      title: 'Facade: one front door',
      blocks: [
        { t: 'p', text: "A **Facade** is a class that offers a simple, task-oriented API over a complicated subsystem. It does not hide the subsystem (power users may still use it); it gives common callers the short path. Placing an order touches inventory, payment, shipping and notification. Every controller that places an order repeating the sequence is a bug farm." },
        { t: 'code', lang: 'java', caption: 'BEFORE: each caller orchestrates four services in the right order and handles partial failure itself.', code: `// OrderController, AdminOrderTool, ReorderJob all contain:
inventory.reserve(sku, qty);
PaymentResult p = payment.charge(customerId, amountPaise);
if (!p.success()) { inventory.release(sku, qty); throw new IllegalStateException("declined"); }
shipping.schedule(orderId, address);
notifier.send(customerId, "Order placed");` },
        { t: 'code', lang: 'java', caption: 'AFTER: the facade has the one correct sequence. Callers say what they want.', code: `public class OrderFacade {
    private final InventoryService inventory;
    private final PaymentGateway payment;
    private final ShippingService shipping;
    private final Notifier notifier;

    public OrderFacade(InventoryService inventory, PaymentGateway payment,
                       ShippingService shipping, Notifier notifier) {
        this.inventory = inventory;
        this.payment = payment;
        this.shipping = shipping;
        this.notifier = notifier;
    }

    public void placeOrder(String orderId, String customerId, String sku, int qty,
                           long amountPaise, String address) {
        inventory.reserve(sku, qty);
        PaymentResult p = payment.charge(customerId, amountPaise);
        if (!p.success()) {
            inventory.release(sku, qty);
            throw new IllegalStateException("payment declined for order " + orderId);
        }
        shipping.schedule(orderId, address);
        notifier.send(customerId, "Order " + orderId + " placed");
    }
}

// callers
orderFacade.placeOrder("o-881", "cust-7", "SKU-9", 2, 199_900L, "12 MG Road");` },
        { t: 'p', text: "Typical real examples: `JdbcTemplate` hides connection, statement and exception handling; SLF4J is a facade over logging backends; `java.net.http.HttpClient` hides sockets and TLS. In an LLD interview a facade is often the top-level class named `ParkingLot`, `LibrarySystem` or `ATM` that exposes a handful of verbs and delegates to the real collaborators." },
        { t: 'callout', kind: 'warn', title: 'Facade must not become a god class', text: "A facade should coordinate, not contain business rules. If it grows past a screen of orchestration it is turning into the 400-line manager you were avoiding; extract domain logic back into the entities and keep the facade thin." }
      ]
    },
    {
      id: 'proxy',
      title: 'Proxy: a stand-in that controls access',
      blocks: [
        { t: 'p', text: "A **Proxy** has the same interface as the real object and sits between the client and it. Four common roles: **virtual proxy** (create the expensive object lazily), **protection proxy** (check permissions), **caching proxy** (remember results), **remote proxy** (represent an object in another process; a gRPC or REST client stub is exactly this). The client does not change." },
        { t: 'code', lang: 'java', caption: 'A caching proxy: the client calls the same interface; repeated calls skip the slow remote service.', code: `import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public interface ExchangeRates {
    double rate(String from, String to);
}

public class RemoteExchangeRates implements ExchangeRates {
    @Override public double rate(String from, String to) {
        // slow HTTP call to a rates provider
        return 83.2;
    }
}

public class CachingExchangeRates implements ExchangeRates {
    private final ExchangeRates real;
    private final Map<String, Double> cache = new ConcurrentHashMap<>();

    public CachingExchangeRates(ExchangeRates real) { this.real = real; }

    @Override public double rate(String from, String to) {
        return cache.computeIfAbsent(from + "->" + to, k -> real.rate(from, to));
    }
}` },
        { t: 'sequence', caption: 'First call goes to the real service; the second is answered by the proxy.', actors: [{ id: 'c', label: 'Client' }, { id: 'p', label: 'CachingExchangeRates' }, { id: 'r', label: 'RemoteExchangeRates' }],
          steps: [
            { from: 'c', to: 'p', text: 'rate(USD, INR)' },
            { from: 'p', to: 'r', text: 'rate(USD, INR)', note: 'cache miss' },
            { from: 'r', to: 'p', text: '83.2', dashed: true },
            { from: 'p', to: 'c', text: '83.2', dashed: true },
            { from: 'c', to: 'p', text: 'rate(USD, INR)', note: 'second call' },
            { from: 'p', to: 'c', text: '83.2 (from cache)', dashed: true }
          ] },
        { t: 'p', text: "A real cache needs an expiry policy and a size bound ([[lld-lru-cache]]); this one is deliberately minimal." },
        { t: 'h', text: 'JDK dynamic proxies: one proxy for any interface' },
        { t: 'p', text: "Writing a hand-made proxy per interface is repetitive when the concern is cross-cutting (timing, logging, retries). `java.lang.reflect.Proxy` generates a proxy at runtime for any interface and routes every call through one `InvocationHandler`. This is the mechanism under Spring AOP's JDK-proxy mode and many mocking libraries." },
        { t: 'code', lang: 'java', code: `import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;

public final class Timing {
    private Timing() { }

    public static <T> T timed(T target, Class<T> iface) {
        Object proxy = Proxy.newProxyInstance(
            iface.getClassLoader(),
            new Class<?>[] { iface },
            (p, method, args) -> {
                long start = System.nanoTime();
                try {
                    return method.invoke(target, args);
                } catch (InvocationTargetException e) {
                    throw e.getCause();                  // unwrap the real exception
                } finally {
                    System.out.println(method.getName() + " took " + (System.nanoTime() - start) + " ns");
                }
            });
        return iface.cast(proxy);
    }
}

ExchangeRates rates = Timing.timed(new RemoteExchangeRates(), ExchangeRates.class);
rates.rate("USD", "INR");` },
        { t: 'callout', kind: 'note', title: 'Proxy vs Decorator vs Adapter vs Facade', text: "**Adapter** changes the interface. **Decorator** keeps it and adds features the client selects. **Proxy** keeps it and controls access, typically managing the real object's lifecycle itself. **Facade** invents a new, simpler interface over many objects. If you are asked to distinguish them, state the interface relationship first, then the intent." }
      ]
    },
    {
      id: 'composite',
      title: 'Composite: trees that behave like single objects',
      blocks: [
        { t: 'p', text: "Whenever the data is a tree (folders and files, menus and sub-menus, an organisation chart, a bundle of products with discounts, nested UI panels) and callers want to do the same thing to a single item or a whole subtree, use **Composite**. The trick is a common interface implemented by both **leaves** and **composites**; a composite holds children of that interface type and delegates to them." },
        { t: 'code', lang: 'java', caption: 'BEFORE: the caller must type-test and recurse by hand, everywhere it needs a total.', code: `long total(Object node) {
    if (node instanceof File f) return f.sizeBytes;
    long sum = 0;
    for (Object child : ((Folder) node).children) sum += total(child);
    return sum;
}
// repeated for count(), print(), search()... each with its own instanceof ladder` },
        { t: 'code', lang: 'java', caption: 'AFTER: each node answers for itself; recursion is a side effect of polymorphism.', code: `import java.util.ArrayList;
import java.util.List;

public interface FsNode {
    String name();
    long sizeBytes();
}

public record FileNode(String name, long sizeBytes) implements FsNode { }

public class FolderNode implements FsNode {
    private final String name;
    private final List<FsNode> children = new ArrayList<>();

    public FolderNode(String name) { this.name = name; }

    public FolderNode add(FsNode child) { children.add(child); return this; }

    @Override public String name() { return name; }

    @Override public long sizeBytes() {
        long sum = 0;
        for (FsNode c : children) sum += c.sizeBytes();
        return sum;
    }
}

FolderNode root = new FolderNode("src")
    .add(new FileNode("Main.java", 2_000))
    .add(new FolderNode("util")
        .add(new FileNode("Strings.java", 800))
        .add(new FileNode("Dates.java", 1_200)));
long bytes = root.sizeBytes();   // 4000` },
        { t: 'diagram', dir: 'TB', caption: 'Composite: a Folder is an FsNode that contains FsNodes, so trees nest to any depth.',
          nodes: [
            { id: 'n', label: '<<iface>> FsNode', kind: 'gateway', sub: 'name(), sizeBytes()' },
            { id: 'f', label: 'FileNode (leaf)', kind: 'service' },
            { id: 'd', label: 'FolderNode (composite)', kind: 'service', sub: 'children: List<FsNode>' }
          ],
          edges: [
            { from: 'f', to: 'n', label: 'implements', dashed: true },
            { from: 'd', to: 'n', label: 'implements', dashed: true },
            { from: 'd', to: 'n', label: 'contains 0..*' }
          ] },
        { t: 'p', text: "JDK echoes: Swing's `Container` holds `Component`s (which may be Containers); `javax.swing.tree.TreeNode`; Spring Security's composite voters. Interview uses: file system, org chart, menus with sub-menus, nested comments, a `Bundle` of products with a combined price, and chess move validators composed of simpler rules." },
        { t: 'callout', kind: 'tip', title: 'Where do add() and remove() live?', text: "Two designs. *Transparency*: put `add` on the common interface, so leaves must throw (an LSP violation). *Safety*: put `add` only on the composite and accept that building code needs the composite type. Prefer safety in Java; it keeps leaf classes honest, and matches [[solid]]'s Liskov rule." }
      ]
    },
    {
      id: 'bridge-flyweight',
      title: 'Bridge and Flyweight, briefly',
      blocks: [
        { t: 'h', text: 'Bridge: two dimensions of variation' },
        { t: 'p', text: "If you have two independent axes (message *type*: alert, receipt, marketing; delivery *channel*: email, SMS, push) subclassing gives a cross-product of classes: AlertEmail, AlertSms, ReceiptEmail ... **Bridge** splits them: the abstraction (message kind) holds a reference to an implementor (channel) and the two hierarchies evolve independently. N plus M classes instead of N times M." },
        { t: 'code', lang: 'java', code: `interface Channel { void deliver(String to, String text); }
class EmailChannel implements Channel { public void deliver(String to, String text) { /* SMTP */ } }
class SmsChannel   implements Channel { public void deliver(String to, String text) { /* SMS  */ } }

abstract class Message {
    protected final Channel channel;                       // the bridge
    protected Message(Channel channel) { this.channel = channel; }
    abstract void send(String to);
}

class AlertMessage extends Message {
    AlertMessage(Channel channel) { super(channel); }
    void send(String to) { channel.deliver(to, "ALERT: suspicious login"); }
}

class ReceiptMessage extends Message {
    private final long amountPaise;
    ReceiptMessage(Channel channel, long amountPaise) { super(channel); this.amountPaise = amountPaise; }
    void send(String to) { channel.deliver(to, "Receipt for " + amountPaise / 100 + " rupees"); }
}

new AlertMessage(new SmsChannel()).send("+91-9800000001");` },
        { t: 'p', text: "Bridge looks like Strategy structurally; the difference is intent and scale: Bridge is designed up front to separate two hierarchies; Strategy swaps one algorithm. JDBC (`DriverManager` abstraction over vendor drivers) is the textbook Bridge." },
        { t: 'h', text: 'Flyweight: share to save memory' },
        { t: 'p', text: "**Flyweight** shares immutable, fine-grained state between many objects. Split an object's state into **intrinsic** (shared, immutable, context-free) and **extrinsic** (passed in by the caller). A chess game has 32 pieces but only 12 kinds; a text editor has a million characters but a few hundred glyph shapes; a map has millions of tiles but dozens of tile images. Store one flyweight per kind and pass position or coordinates as arguments." },
        { t: 'code', lang: 'java', code: `import java.util.EnumMap;
import java.util.Map;

enum PieceType { KING, QUEEN, ROOK, BISHOP, KNIGHT, PAWN }

final class PieceStyle {                               // flyweight: immutable, shared
    final PieceType type;
    final String sprite;
    private PieceStyle(PieceType type) { this.type = type; this.sprite = "sprites/" + type + ".png"; }

    private static final Map<PieceType, PieceStyle> CACHE = new EnumMap<>(PieceType.class);
    static synchronized PieceStyle of(PieceType type) {
        return CACHE.computeIfAbsent(type, PieceStyle::new);
    }

    void draw(int row, int col) {                      // extrinsic state passed in
        System.out.println("draw " + sprite + " at " + row + "," + col);
    }
}` },
        { t: 'p', text: "The JDK uses Flyweight in `Integer.valueOf` (caches -128 to 127 by default), the `String` pool, and `Boolean.valueOf`. That caching is why `Integer a = 127, b = 127; a == b` is true while 1000 compared this way is false, a classic interview gotcha. Use Flyweight only when profiling shows millions of near-identical objects; it complicates code and requires strict immutability of the shared part." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs, and when it is over-engineering',
      blocks: [
        { t: 'table', head: ['Pattern', 'You gain', 'You pay', 'Skip it when'], rows: [
          ['Adapter', 'Isolation from vendors and legacy code', 'One extra class and a translation step', 'You own the class and can change its interface directly'],
          ['Decorator', 'Runtime-combinable behaviours, no subclass explosion', 'Many tiny classes, deep call stacks, forgotten-forwarding bugs', 'One or two fixed behaviours; a simple flag or subclass is clearer'],
          ['Facade', 'Simple API, one place for the correct sequence', 'Can become a god class; can hide capabilities', 'The subsystem is already simple (two calls)'],
          ['Proxy', 'Lazy, cached, secured or remote access without client change', 'Added latency and subtle semantics (what is cached?)', 'A direct call is clear and cheap'],
          ['Composite', 'Uniform handling of trees', 'Overly general interface; leaf/composite differences leak', 'The structure is not truly recursive, or operations differ per level'],
          ['Bridge', 'N plus M classes instead of N times M', 'Up-front abstraction; harder to read', 'Only one axis varies'],
          ['Flyweight', 'Large memory savings for huge object counts', 'Intrinsic/extrinsic split and strict immutability', 'Fewer than thousands of objects']
        ], caption: 'Each structural pattern buys flexibility with indirection.' },
        { t: 'callout', kind: 'sde2', title: 'What interviewers look for', text: "They want to see structural patterns used to solve a stated problem, with the interface named first: 'I will wrap each payment provider in an adapter so the domain only knows PaymentGateway', or 'Folder and File share a node interface so size and search recurse without instanceof'. Dropping five pattern names into a diagram without a problem for each is a negative signal." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'table', head: ['Pattern', 'JDK', 'Frameworks and systems'], rows: [
          ['Adapter', '`Arrays.asList`, `InputStreamReader`, `Collections.enumeration`', 'Spring `HandlerAdapter`; SLF4J bridges; database drivers'],
          ['Decorator', '`BufferedInputStream`, `GZIPInputStream`, `Collections.synchronizedList`', 'Servlet filters wrapping requests; Spring Security filter chain; Guava forwarding collections'],
          ['Facade', '`java.net.http.HttpClient`, `ExecutorService`', '`JdbcTemplate`, SLF4J, Spring `RestTemplate`'],
          ['Proxy', '`java.lang.reflect.Proxy`, RMI stubs, `Collections.unmodifiableList` (view)', 'Spring AOP (`@Transactional`, `@Cacheable`), Hibernate lazy-loading proxies, gRPC client stubs'],
          ['Composite', 'Swing `Container`/`Component`, `javax.swing.tree.TreeNode`', 'DOM trees, UI frameworks, file systems'],
          ['Bridge', 'JDBC `DriverManager`/`Driver`', 'Logging API with pluggable backends'],
          ['Flyweight', '`Integer.valueOf`, String pool', 'Game tile maps, glyph caches']
        ], caption: 'These patterns are not academic; most Java developers use all of them weekly.' },
        { t: 'p', text: "Hibernate's lazy loading is a virtual proxy: a `Customer.getOrders()` collection looks like a normal list, but is a proxy that queries the database on first access. That is also why accessing it after the session closes throws `LazyInitializationException`: the proxy's real object cannot be fetched anymore. It is an example of the semantic subtlety proxies can introduce." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: how to say it and where it fits',
      blocks: [
        { t: 'p', text: "Structural patterns come up less often than behavioural ones in LLD problems, but they are the quiet backbone. Typical placements: **Facade** as the top-level system class; **Adapter** around every external provider (payment, SMS, maps); **Decorator** for stackable features (logging appenders, coffee-style add-ons, notification channels with retry); **Composite** for hierarchical data (file system, menu, org chart, chess rule sets); **Proxy** for caching or access control in front of a slow or sensitive service." },
        { t: 'callout', kind: 'interview', title: '30-second answer: Decorator versus inheritance', text: "'Decorator wraps an object of the same interface and adds behaviour before or after delegating. Unlike subclassing, I can combine behaviours at runtime in any order, like logging around compression around storage, with one small class per behaviour instead of a subclass per combination. java.io streams are the classic example. The cost is more small classes and order sensitivity.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: Adapter versus Facade versus Proxy', text: "'An adapter changes one interface into another so incompatible code can work together. A facade gives a new simple interface to a whole subsystem. A proxy keeps the same interface and controls access to the real object, for example caching or permission checks. Adapter converts, facade simplifies, proxy guards.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'How does Decorator differ from Proxy?' (Intent: add features versus control access; proxies often create or own the real subject.)",
          "'Where would you put add() in a Composite?' (Safety versus transparency; prefer on the composite only.)",
          "'How does Spring implement @Transactional?' (Proxy around the bean; self-invocation bypasses the proxy, a classic gotcha.)",
          "'Is a facade just a service class?' (A facade is a role: thin coordination over a subsystem; business rules belong in the domain.)",
          "'How would you add caching to an existing service without modifying it?' (Caching proxy or decorator implementing the same interface.)",
          "'Why is Integer == Integer sometimes true?' (Flyweight cache of small values.)"
        ] },
        { t: 'p', text: "See these patterns in practice: [[lld-notification]] (adapters over providers, decorators for retry), [[lld-logger]] (appenders and formatters), [[lld-library-management]] and [[lld-parking-lot]] (a facade as the system entry point), [[lld-chess]] (flyweight-style piece types), [[lld-lru-cache]] (a cache placed in front of a store). Behaviour-oriented patterns are in [[patterns-behavioral]], and the overall flow of an LLD round is in [[lld-interview-framework]]." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Adapter that leaks the vendor.** If the adapter's interface still exposes vendor exception types or data formats, the isolation is fake. Translate errors and data too.",
          "**Decorator that forgets to forward a method.** A new interface method with a default implementation can silently bypass decoration. Add tests that exercise every method through the wrapper.",
          "**Order-sensitive decorators.** Encrypt-then-compress is ineffective; authorise-then-cache differs from cache-then-authorise. Document or encapsulate the order in one factory.",
          "**Facade as a god class.** Orchestrate, do not own rules. Keep the entities rich ([[oop-principles]]).",
          "**Proxy self-invocation.** In Spring, a method calling another method of the same bean skips the proxy, so `@Transactional` or `@Cacheable` on the inner call has no effect.",
          "**Caching proxy with no invalidation or bound.** Unbounded maps are memory leaks; stale data is a correctness bug. Define TTL and size.",
          "**Composite with parent cycles.** A folder added into its own subtree causes infinite recursion. Guard against it if callers can restructure trees.",
          "**Flyweight with mutable shared state.** Shared objects must be immutable or they become cross-thread, cross-object bugs ([[concurrency-basics]])."
        ] }
      ]
    }
  ],
  takeaways: [
    "Structural patterns shape how objects connect: Adapter converts an interface, Decorator adds behaviour, Facade simplifies a subsystem, Proxy controls access, Composite unifies leaves and groups.",
    "Adapter, Decorator and Proxy all wrap one object; distinguish them by intent and whether the interface changes.",
    "Prefer Decorator to subclass combinations: one small wrapper per behaviour, composed at runtime (java.io streams are the model); mind ordering.",
    "Wrap every external provider in an Adapter behind an interface you own, translating data and errors, to keep the domain clean.",
    "A Facade coordinates but must not hold business rules; in an interview the top-level system class is often a facade.",
    "Composite replaces instanceof ladders over trees with polymorphic recursion; keep add/remove on the composite only.",
    "Proxies power Spring @Transactional and Hibernate lazy loading; know the self-invocation and lazy-initialisation gotchas.",
    "Bridge and Flyweight are narrower: use Bridge for two independent axes of variation, Flyweight only for huge counts of near-identical immutable objects."
  ],
  interviewQuestions: [
    { q: 'Explain Decorator with an example, and contrast it with inheritance and with Proxy.', level: 'SDE-2', hint: 'Same interface, wrapping, intent.',
      answer: [
        'Decorator implements the interface and wraps another instance of it, adding behaviour before or after delegating (LoggingStorage over CompressingStorage over InMemoryStorage).',
        'Versus inheritance: combinations are chosen at runtime, one class per behaviour, no 2^N subclasses.',
        'Versus Proxy: same shape but a decorator adds features the client composes, a proxy controls access (lazy, cache, security) and often manages the subject lifecycle.',
        'Costs: many small classes, order sensitivity, forgotten forwarding.'
      ] },
    { q: 'You must integrate three payment providers with different SDKs into your checkout. How do you structure it?', level: 'SDE-2', hint: 'Adapter behind an interface you own, plus a factory.',
      answer: [
        'Define PaymentGateway with the domain vocabulary (charge in minor units, a result type).',
        'One Adapter per provider translates calls, currencies, errors and results; no vendor types leak out.',
        'A factory or registry selects the adapter by payment method; the checkout depends only on the interface.',
        'Test with a fake gateway; add retry or logging as decorators if needed.'
      ] },
    { q: 'Design a file system where you can compute the size of a file or a whole directory with the same call.', level: 'SDE-1', hint: 'Composite.',
      answer: [
        'Node interface with name() and sizeBytes(); File is a leaf returning its size; Folder holds a list of Nodes and sums children.',
        'Recursion arises from polymorphism, no instanceof.',
        'add/remove live on the Folder only; consider cycle prevention and thread safety for concurrent edits.',
        'Same structure serves search, count, delete and print.'
      ] },
    { q: 'How does Spring\'s @Transactional work, and what goes wrong when a method calls another @Transactional method in the same class?', level: 'SDE-2', hint: 'Proxy around the bean.',
      answer: [
        'Spring wraps the bean in a proxy (JDK or CGLIB) whose methods begin and commit or roll back a transaction around the real call.',
        'A self-invocation (this.other()) bypasses the proxy, so the inner annotation is ignored.',
        'Fix: move the inner method to another bean, or inject the proxy itself, or restructure.',
        'This is the standard illustration that proxy semantics matter.'
      ] },
    { q: 'When would you use Bridge instead of subclassing, and how is it different from Strategy?', level: 'SDE-2', hint: 'Two independent axes.',
      answer: [
        'Two dimensions vary independently (message type and delivery channel); subclassing yields N times M classes.',
        'Bridge separates the abstraction hierarchy from the implementor hierarchy and links them by reference.',
        'Strategy swaps a single algorithm inside a context; Bridge is a structural design decision made up front for two hierarchies.',
        'Structurally similar; the intent and scale differ.'
      ] }
  ],
  quiz: [
    { q: 'Your domain code calls `SmsVendor.dispatch(String num, String msg, int flags)` from fifteen classes. Procurement announces a vendor switch. What should have been done originally?', options: [
      'Make dispatch static',
      'Copy the vendor class into the codebase',
      'Create a Facade over all the classes that send SMS',
      'Define an SmsSender interface owned by the domain and an Adapter that wraps the vendor SDK'
    ], answer: 3, explain: 'An Adapter behind a domain-owned interface localises vendor knowledge in one class, so a switch means writing one new adapter. A facade simplifies a subsystem but does not isolate you from the vendor type; copying code or making it static does not decouple callers.' },
    { q: 'You stack `new Encrypting(new Compressing(storage))` for writes. Disk usage is almost unchanged from the uncompressed version. What is the most likely cause?', options: [
      'The wrapper order sends encrypted (random-looking) bytes to the compressor, so there is nothing left to compress',
      'Decorators cannot be stacked',
      'GZIP is unsuitable for Java',
      'The storage interface should be abstract'
    ], answer: 0, explain: 'Wrapper order determines the order of transformation. Here the outermost layer (encrypt) runs first, so the compressor sees ciphertext, which is incompressible. Compress first, then encrypt, i.e. new Compressing(new Encrypting(storage)). Decorators stack freely; the order is the design decision.' },
    { q: 'A `@Transactional` method `a()` in `OrderService` calls another `@Transactional(REQUIRES_NEW)` method `b()` in the same class. The second transaction never starts. Why?', options: [
      'REQUIRES_NEW is deprecated',
      'Transactions cannot be nested',
      'The call this.b() does not pass through the Spring proxy, so no transactional advice runs',
      'Spring only supports one transaction per thread per class'
    ], answer: 2, explain: 'Spring applies transactions through a proxy wrapping the bean. A call from inside the object goes directly to the target, bypassing the proxy. Move b() to another bean or call through the proxy.' },
    { q: 'Which description separates Proxy from Decorator best?', options: [
      'Decorators are classes; proxies are interfaces',
      'Proxies add new methods; decorators do not',
      'Decorators are faster than proxies',
      'A decorator adds responsibilities the client chooses; a proxy stands in for the real object to control access such as lazy loading, caching or permissions'
    ], answer: 3, explain: 'Both implement the same interface and delegate, so structure alone does not separate them. Intent does: add behaviour versus control access. Neither adds new public methods to the interface, and speed is irrelevant.' },
    { q: 'A `Menu` has `MenuItem`s and nested `SubMenu`s; rendering code is a recursive `instanceof` ladder that must be changed for every new operation (price, count, print). Which pattern removes the ladder?', options: [
      'Facade',
      'Composite with a shared MenuComponent interface',
      'Flyweight',
      'Proxy'
    ], answer: 1, explain: 'Leaves and containers share an interface, each implements the operation, and containers delegate to their children, so recursion is polymorphic. A facade would hide the menu but not remove the type tests; flyweight and proxy are unrelated.' }
  ],
  flashcards: [
    { front: 'Adapter in one sentence', back: 'A class implementing the interface clients expect that translates calls to an incompatible existing class (the adaptee).' },
    { front: 'Decorator in one sentence', back: 'A wrapper with the same interface that adds behaviour before or after delegating; stackable at runtime instead of subclass combinations.' },
    { front: 'Facade in one sentence', back: 'A simple, task-oriented class in front of a complex subsystem; coordinates but should not hold business rules.' },
    { front: 'Proxy roles', back: 'Virtual (lazy creation), protection (access control), caching, remote (a local stand-in for an object in another process).' },
    { front: 'Composite in one sentence', back: 'Leaves and groups implement one interface, groups hold children of that interface, so a whole tree is treated like a single object.' },
    { front: 'Decorator versus Proxy', back: 'Same shape; Decorator adds responsibilities the client selects, Proxy controls access and often owns the subject lifecycle.' },
    { front: 'Bridge in one sentence', back: 'Split an abstraction from its implementation into two hierarchies linked by reference so both vary independently (N + M classes, not N x M).' },
    { front: 'Flyweight: intrinsic versus extrinsic state', back: 'Intrinsic: shared, immutable, stored in the flyweight. Extrinsic: context-specific, passed in by callers.' },
    { front: 'Name JDK examples of Decorator, Adapter and Proxy', back: 'BufferedInputStream; InputStreamReader or Arrays.asList; java.lang.reflect.Proxy and Spring AOP proxies.' },
    { front: 'Why does Integer a=127,b=127 give a==b true but 1000 false?', back: 'Integer.valueOf caches -128..127 (Flyweight), so small values share instances; larger ones are new objects.' },
    { front: 'Spring self-invocation problem', back: 'Calls to this.method() bypass the proxy, so @Transactional or @Cacheable on the inner method has no effect.' }
  ],
  resources: [
    { title: 'Refactoring.Guru: Adapter', url: 'https://refactoring.guru/design-patterns/adapter', type: 'article', author: 'Refactoring.Guru', why: 'Object and class adapters with Java code, applicability checklist and relations to Facade, Decorator, Proxy.', free: true },
    { title: 'Refactoring.Guru: Decorator', url: 'https://refactoring.guru/design-patterns/decorator', type: 'article', author: 'Refactoring.Guru', why: 'Stackable wrappers with a Java example and a clear comparison with inheritance.', free: true },
    { title: 'Refactoring.Guru: Composite', url: 'https://refactoring.guru/design-patterns/composite', type: 'article', author: 'Refactoring.Guru', why: 'Tree-structured objects with Java code and the transparency versus safety discussion.', free: true },
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Facade, Proxy, Bridge and Flyweight pages with Java examples and class diagrams.', free: true },
    { title: 'Java API: java.lang.reflect.Proxy', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/reflect/Proxy.html', type: 'docs', author: 'Oracle', why: 'Reference for dynamic proxies used in the timing example and by Spring AOP.', free: true }
  ]
});
