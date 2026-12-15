SDH.addTopic({
  id: 'lld-notification',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Notification Service',
  subtitle: 'Email, SMS and push behind one sender interface, with templates, user preferences, priorities, retries with backoff, idempotency and a queue.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['lld', 'notification', 'strategy-pattern', 'observer-pattern', 'retries', 'idempotency', 'priority-queue', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'concurrency-basics'],
  related: ['patterns-behavioral', 'patterns-creational', 'solid', 'lld-rate-limiter', 'lld-logger', 'retries-backoff-jitter', 'idempotency-exactly-once', 'message-queues'],
  summary: 'Design a notification service that delivers a message to a user over email, SMS or push, honouring preferences, templates and priorities. Channels are Strategies, delivery is asynchronous through a priority queue, failures are retried with exponential backoff, duplicates are suppressed by an idempotency key, and listeners observe outcomes.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a notification service**. Other services say 'tell user 42 that order 1001 shipped' and the service works out how: which channels the user wants, what the text looks like, when to send, and what to do if the email provider is down. Think of the systems behind order updates, OTP codes, password resets and marketing campaigns." },
        { t: 'p', text: "The reason it is a good LLD question is that *every sentence of the requirement is a variation point*: channels differ, templates differ, users differ, priorities differ, failures differ. A weak design is one giant `sendNotification` method with a growing `switch`. A strong one gives each variation its own small abstraction and keeps the pipeline between them boring." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Strategy for channels, separation of template rendering from delivery, a defensible retry design (what is retried, how long, what then), idempotency so a retry never double-sends an OTP, and awareness that sending is slow and unreliable so it must be asynchronous." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "Which channels? (Email, SMS, push; more later.)",
          "Who calls us: internal services via API, or also scheduled campaigns? (Internal callers; campaigns are a follow-up.)",
          "Does the user control what they receive? (Yes: per-channel opt-in; marketing can be switched off, transactional messages like OTP cannot.)",
          "Are some messages more urgent? (Yes: HIGH jumps the queue, for example OTP.)",
          "What if a send fails? (Retry transient failures with exponential backoff, up to N attempts, then report failure.)",
          "Can the same request arrive twice? (Yes, callers retry; the service must not send twice.)",
          "Rate limits? (Per user, to avoid spamming; urgent messages exempt.)",
          "Delivery guarantee? (At-least-once with deduplication, effectively once per notification id.)",
          "Templates and localisation? (Named templates with parameters; locales are an extension.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Submit a notification (user, template, parameters, type, priority, idempotency id).",
          "Render a template into subject and body.",
          "Choose channels from the user's preferences.",
          "Deliver each channel independently and asynchronously, higher priority first.",
          "Retry transient failures with exponential backoff; stop after a maximum.",
          "Suppress duplicate submissions of the same id.",
          "Throttle non-urgent notifications per user.",
          "Notify observers of delivered, failed and suppressed outcomes."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Submitting must be fast: validate, enqueue, return. Providers are slow.",
          "One failing channel never blocks another.",
          "Adding a channel or a template must not change the pipeline code.",
          "Thread-safe; testable with a fake clock and fake senders."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Provider specifics (SMTP, Twilio, FCM), delivery receipts and bounce handling, scheduling for the future, localisation, analytics. Some appear in follow-ups."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['channel (email, SMS, push)', '`Channel` enum + `ChannelSender` interface', 'The enum names the kind; the interface is the Strategy that actually sends.'],
          ['notification request', '`Notification` record', 'Immutable input with an id that doubles as the idempotency key.'],
          ['type (transactional, marketing)', '`NotificationType` enum', 'Drives preference rules: marketing respects opt-out, transactional does not.'],
          ['priority', '`Priority` enum', 'Orders the queue.'],
          ['template, render', '`Template` record, looked up in a `Map<String, Template>` registry', 'Pure function from parameters to text; no I/O, trivially testable.'],
          ['user, preferences', '`User` record and `UserDirectory` interface', 'Contact points, preferred channels and a marketing opt-out flag; behind an interface because the real source is a service.'],
          ['delivery attempt', '`DeliveryTask` (comparable)', 'One notification x one channel x attempt number: the unit that is queued and retried.'],
          ['retry / backoff', '`RetryPolicy`', 'Max attempts and delay as a function of attempt. Separate so it can change.'],
          ['observer', '`DeliveryListener` interface', 'Metrics, audit and callbacks subscribe without the service knowing them.'],
          ['rate limit per user', '`UserThrottle`', 'Counts per user per window with an injected clock.'],
          ['service', '`NotificationService`', 'Orchestrates: dedupe, preferences, render, enqueue, worker, retry.']
        ], caption: 'Noun/verb extraction.' },
        { t: 'callout', kind: 'tip', title: 'The unit of work is (notification, channel)', text: "A single request may fan out to three channels. Each channel has different latency and failure behaviour, so each gets its own task, its own retry counter and its own outcome. If you queue the whole notification as one unit, a flaky SMS provider forces a re-send of the email that already succeeded." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'Pipeline: submit, dedupe, preferences, render, queue, worker, sender, observers.', nodes: [
          { id: 'api', label: 'Caller service', kind: 'client' },
          { id: 'svc', label: 'NotificationService', kind: 'service', sub: 'orchestrator' },
          { id: 'idem', label: 'Idempotency set', kind: 'cache' },
          { id: 'users', label: 'UserDirectory', kind: 'service', sub: 'prefs + contacts' },
          { id: 'tpl', label: 'TemplateRegistry', kind: 'storage' },
          { id: 'q', label: 'PriorityBlockingQueue', kind: 'queue', sub: 'DeliveryTask' },
          { id: 'wk', label: 'Worker thread', kind: 'worker' },
          { id: 'snd', label: 'ChannelSender', kind: 'service', sub: 'Email / SMS / Push' },
          { id: 'lis', label: 'DeliveryListener', kind: 'external', sub: 'observers' }
        ], edges: [
          { from: 'api', to: 'svc', label: 'submit' },
          { from: 'svc', to: 'idem', label: 'putIfAbsent(id)' },
          { from: 'svc', to: 'users', label: 'channels for user' },
          { from: 'svc', to: 'tpl', label: 'render' },
          { from: 'svc', to: 'q', label: 'enqueue per channel' },
          { from: 'q', to: 'wk', label: 'highest priority first' },
          { from: 'wk', to: 'snd', label: 'send' },
          { from: 'wk', to: 'q', label: 'retry after backoff', dashed: true },
          { from: 'wk', to: 'lis', label: 'events', dashed: true }
        ] },
        { t: 'p', text: "The service is the only class that knows the whole pipeline. Everything it touches (`UserDirectory`, `ChannelSender`, `DeliveryListener`, `RetryPolicy`) is an interface or a plain value, so each can be replaced independently in tests and in production." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['Strategy ([[patterns-behavioral]])', '`ChannelSender` with Email, Sms, Push', 'Channels differ in transport and error handling but share one operation. The service picks by enum from a registry map.', 'A `switch (channel)` inside the service: every new channel edits core code and its tests.'],
          ['Observer', '`DeliveryListener` registered on the service', 'Metrics, audit logs and webhooks react to outcomes without the service referencing them.', 'Calling a `MetricsClient` and `AuditLog` directly from the worker: tight coupling, harder tests.'],
          ['Pure function (not a GoF pattern)', '`Template.render(params)`', 'Rendering has no side effects and changes independently of delivery.', 'Building message strings inside each sender: duplicated and untestable.'],
          ['Command (task object)', '`DeliveryTask`', 'A queued, retryable, prioritised unit that carries its own attempt count.', 'Queuing lambdas: cannot be ordered, inspected or retried with state.'],
          ['Registry (a lookup map, not a Factory)', '`Map<Channel, ChannelSender>`', 'Look up the sender once by key, not by class name.', 'Reflection or `instanceof` chains.'],
          ['Dependency injection', 'Clock, retry policy, directory, senders', 'Tests run in milliseconds with fake time and scripted failures.', 'Static providers and `Thread.sleep` in production code.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'h', text: 'Retry design in one table' },
        { t: 'table', head: ['Question', 'Decision', 'Reason'], rows: [
          ['What is retried?', 'Transient errors only (timeouts, 5xx, throttling). Permanent errors (invalid number, hard bounce) fail at once.', 'Retrying a permanent failure only wastes quota. See [[retries-backoff-jitter]].'],
          ['How long between attempts?', 'Exponential: base x 2^(attempt-1), plus jitter in production.', 'Gives a struggling provider room; jitter stops synchronized retry storms.'],
          ['How many?', 'A small max (3 to 5), then report failure.', 'Unbounded retry hides outages and grows queues.'],
          ['Does a retry risk a duplicate?', 'Yes, if the provider accepted the message but the response was lost. Pass the task id as the provider idempotency key where supported.', 'See [[idempotency-exactly-once]].'],
          ['Where does the delay live?', 'A scheduler re-enqueues the task; no thread sleeps.', 'A sleeping worker blocks every other notification behind it.']
        ], caption: 'Retry policy decisions.' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "One file `Main.java`, compiled and run. A single worker thread keeps the demo deterministic; the thread-safety discussion explains how to scale it to a pool." },
        { t: 'code', lang: 'java', caption: '1. Models, template, and the policy objects.', code: `import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.PriorityBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

enum Channel { EMAIL, SMS, PUSH }
enum NotificationType { TRANSACTIONAL, MARKETING }
enum Priority { LOW, NORMAL, HIGH }

record Notification(String id, String userId, String templateId, Map<String, String> params,
                    NotificationType type, Priority priority) { }

record User(String id, String email, String phone, String deviceToken,
            Set<Channel> preferred, boolean marketingOptOut) { }

record RenderedMessage(String subject, String body) { }

record Template(String id, String subject, String body) {
    RenderedMessage render(Map<String, String> params) {
        return new RenderedMessage(fill(subject, params), fill(body, params));
    }
    private static final Pattern SLOT = Pattern.compile("[{]([A-Za-z0-9_]+)[}]");

    // One pass: a value that itself contains "{code}" is not expanded again
    private static String fill(String text, Map<String, String> params) {
        return SLOT.matcher(text).replaceAll(slot -> {
            String value = params.get(slot.group(1));
            if (value == null) throw new IllegalArgumentException("missing parameter " + slot.group(1));
            return Matcher.quoteReplacement(value);      // "$" in a value is literal text
        });
    }
}

interface UserDirectory { User find(String userId); }

class SendException extends Exception {
    final boolean transientFailure;
    SendException(String message, boolean transientFailure) { super(message); this.transientFailure = transientFailure; }
}

/** Strategy: one implementation per channel. Must be safe to call from the worker thread. */
interface ChannelSender {
    Channel channel();
    void send(User user, RenderedMessage message, String idempotencyKey) throws SendException;
}

interface DeliveryListener {
    void onEvent(String event);
}

/** Exponential backoff: base * 2^(attempt-1). Production code would add jitter. */
record RetryPolicy(int maxAttempts, long baseDelayMillis) {
    long delayAfter(int failedAttempt) { return baseDelayMillis << (failedAttempt - 1); }
    boolean canRetry(int failedAttempt) { return failedAttempt < maxAttempts; }
}

/** Fixed window per user for non-urgent traffic. Synchronised on the map entry via compute. */
class UserThrottle {
    private final int limit;
    private final long windowMillis;
    private final LongSupplier clock;
    private final Map<String, long[]> state = new ConcurrentHashMap<>();   // [windowStart, count]

    UserThrottle(int limit, long windowMillis, LongSupplier clock) {
        this.limit = limit; this.windowMillis = windowMillis; this.clock = clock;
    }

    boolean tryAcquire(String userId) {
        boolean[] ok = {false};
        long now = clock.getAsLong();
        state.compute(userId, (k, s) -> {
            if (s == null || now - s[0] >= windowMillis) s = new long[] {now, 0};
            if (s[1] < limit) { s[1]++; ok[0] = true; }
            return s;
        });
        return ok[0];
    }
}` },
        { t: 'code', lang: 'java', caption: '2. Channel strategies (simulated providers).', code: `class EmailSender implements ChannelSender {
    @Override public Channel channel() { return Channel.EMAIL; }
    @Override public void send(User u, RenderedMessage m, String key) throws SendException {
        if (u.email() == null) throw new SendException("no email address", false);
    }
}

class SmsSender implements ChannelSender {
    private final Map<String, Integer> failuresLeft;           // scripted transient failures per idempotency key prefix
    SmsSender(Map<String, Integer> failuresLeft) { this.failuresLeft = failuresLeft; }
    @Override public Channel channel() { return Channel.SMS; }
    @Override public synchronized void send(User u, RenderedMessage m, String key) throws SendException {
        if (u.phone() == null) throw new SendException("no phone number", false);
        String id = key.substring(0, key.indexOf('#'));
        int left = failuresLeft.getOrDefault(id, 0);
        if (left > 0) { failuresLeft.put(id, left - 1); throw new SendException("provider timeout", true); }
    }
}

class PushSender implements ChannelSender {
    @Override public Channel channel() { return Channel.PUSH; }
    @Override public void send(User u, RenderedMessage m, String key) throws SendException {
        if (u.deviceToken() == null) throw new SendException("no device token", false);
    }
}` },
        { t: 'code', lang: 'java', caption: '3. The service: dedupe, preferences, render, priority queue, retry, observers.', code: `/** One notification x one channel x attempt. Ordered by priority, then arrival. */
class DeliveryTask implements Comparable<DeliveryTask> {
    final Notification notification;
    final Channel channel;
    final RenderedMessage message;
    final int attempt;
    final long seq;

    DeliveryTask(Notification n, Channel c, RenderedMessage m, int attempt, long seq) {
        this.notification = n; this.channel = c; this.message = m; this.attempt = attempt; this.seq = seq;
    }

    String key() { return notification.id() + "#" + channel; }

    DeliveryTask nextAttempt(long newSeq) { return new DeliveryTask(notification, channel, message, attempt + 1, newSeq); }

    @Override public int compareTo(DeliveryTask o) {
        int byPriority = o.notification.priority().compareTo(notification.priority());   // HIGH first
        return byPriority != 0 ? byPriority : Long.compare(seq, o.seq);
    }
}

class NotificationService {
    private final UserDirectory users;
    private final Map<String, Template> templates;
    private final Map<Channel, ChannelSender> senders = new HashMap<>();
    private final RetryPolicy retry;
    private final UserThrottle throttle;
    private final List<DeliveryListener> listeners = new CopyOnWriteArrayList<>();
    private final Set<String> seen = ConcurrentHashMap.newKeySet();
    private final PriorityBlockingQueue<DeliveryTask> queue = new PriorityBlockingQueue<>();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> daemon(r, "retry-scheduler"));
    private final AtomicLong seq = new AtomicLong();
    private final AtomicInteger inFlight = new AtomicInteger();   // tasks queued, running or waiting to retry
    private final Object idle = new Object();
    private boolean started;                                      // guarded by this

    NotificationService(UserDirectory users, Map<String, Template> templates, List<ChannelSender> senderList,
                        RetryPolicy retry, UserThrottle throttle) {
        this.users = users; this.templates = templates; this.retry = retry; this.throttle = throttle;
        for (ChannelSender s : senderList) senders.put(s.channel(), s);
    }

    private static Thread daemon(Runnable r, String name) { Thread t = new Thread(r, name); t.setDaemon(true); return t; }

    void addListener(DeliveryListener l) { listeners.add(l); }

    private void emit(String event) {
        for (DeliveryListener l : listeners) {
            // a broken listener must not turn a delivery into a failure or kill the worker
            try { l.onEvent(event); } catch (RuntimeException ignored) { }
        }
    }

    /** False means "not accepted now": a duplicate, rejected or throttled. No provider call on this thread. */
    boolean submit(Notification n) {
        if (!seen.add(n.id())) { emit("DUPLICATE " + n.id()); return false; }       // atomic check-and-mark
        boolean accepted = false;
        try {
            accepted = accept(n);
        } finally {
            if (!accepted) seen.remove(n.id());       // nothing was queued, so a retry of this id must work
        }
        return accepted;
    }

    private boolean accept(Notification n) {
        User user = users.find(n.userId());
        Template t = templates.get(n.templateId());
        if (user == null || t == null) { emit("REJECTED " + n.id()); return false; }
        RenderedMessage msg = t.render(n.params());                 // throws if a parameter is missing
        Set<Channel> channels = channelsFor(user, n.type());
        if (channels.isEmpty()) { emit("SUPPRESSED " + n.id()); return true; }      // handled: nothing to send
        if (n.priority() != Priority.HIGH && !throttle.tryAcquire(n.userId())) { emit("THROTTLED " + n.id()); return false; }
        for (Channel c : channels) enqueue(new DeliveryTask(n, c, msg, 1, seq.incrementAndGet()));
        return true;
    }

    private Set<Channel> channelsFor(User user, NotificationType type) {
        // the opt-out covers marketing only; an OTP or receipt still goes out
        if (type == NotificationType.MARKETING && user.marketingOptOut()) return Set.of();
        return user.preferred();
    }

    private void enqueue(DeliveryTask task) { inFlight.incrementAndGet(); queue.add(task); }

    synchronized void start() {
        if (started) return;
        started = true;
        daemon(this::workLoop, "notify-worker").start();
    }

    private void workLoop() {
        try {
            while (true) process(queue.take());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void process(DeliveryTask task) {
        try {
            ChannelSender sender = senders.get(task.channel);
            sender.send(users.find(task.notification.userId()), task.message, task.key());
            emit("DELIVERED " + task.key() + " attempt=" + task.attempt);
            done();
        } catch (SendException e) {
            if (e.transientFailure && retry.canRetry(task.attempt)) {
                long delay = retry.delayAfter(task.attempt);
                emit("RETRY " + task.key() + " in " + delay + "ms after: " + e.getMessage());
                scheduler.schedule(() -> queue.add(task.nextAttempt(seq.incrementAndGet())), delay, TimeUnit.MILLISECONDS);
            } else {
                emit("FAILED " + task.key() + " attempt=" + task.attempt + ": " + e.getMessage());
                done();
            }
        } catch (RuntimeException e) {
            emit("FAILED " + task.key() + " unexpected: " + e);
            done();
        }
    }

    private void done() {
        if (inFlight.decrementAndGet() == 0) synchronized (idle) { idle.notifyAll(); }
    }

    /** Blocks until every accepted task has finished (delivered or permanently failed). */
    boolean awaitIdle(long timeoutMillis) throws InterruptedException {
        long deadline = System.nanoTime() + timeoutMillis * 1_000_000;
        synchronized (idle) {
            while (inFlight.get() > 0) {
                long left = (deadline - System.nanoTime()) / 1_000_000;
                if (left <= 0) return false;
                idle.wait(left);
            }
        }
        return true;
    }
}` },
        { t: 'code', lang: 'java', caption: '4. Driver: priority order, preferences, retry, duplicate, throttle.', code: `public class Main {
    public static void main(String[] args) throws Exception {
        Map<String, User> db = new HashMap<>();
        db.put("alice", new User("alice", "a@x.com", "+100", "tok-a", EnumSet.of(Channel.EMAIL, Channel.SMS), true));
        db.put("bob", new User("bob", "b@x.com", "+200", "tok-b", EnumSet.of(Channel.PUSH), false));

        Map<String, Template> templates = Map.of(
            "shipped", new Template("shipped", "Order {order} shipped", "Hi {name}, order {order} is on its way."),
            "otp", new Template("otp", "Your code", "Code {code}. Valid 5 minutes."));

        Map<String, Integer> scriptedFailures = new HashMap<>();
        scriptedFailures.put("n-2", 2);                       // SMS for n-2 times out twice, then works

        NotificationService svc = new NotificationService(
            db::get, templates,
            List.of(new EmailSender(), new SmsSender(scriptedFailures), new PushSender()),
            new RetryPolicy(3, 50),
            new UserThrottle(3, 60_000, System::currentTimeMillis));

        List<String> events = Collections.synchronizedList(new ArrayList<>());
        svc.addListener(events::add);

        // Submitted before the worker starts, so queue ordering is visible.
        svc.submit(new Notification("n-1", "bob", "shipped", Map.of("name", "Bob", "order", "1001"),
                NotificationType.MARKETING, Priority.LOW));
        svc.submit(new Notification("n-2", "alice", "shipped", Map.of("name", "Alice", "order", "1002"),
                NotificationType.TRANSACTIONAL, Priority.NORMAL));
        svc.submit(new Notification("n-3", "alice", "otp", Map.of("code", "481516"),
                NotificationType.TRANSACTIONAL, Priority.HIGH));
        boolean again = svc.submit(new Notification("n-3", "alice", "otp", Map.of("code", "481516"),
                NotificationType.TRANSACTIONAL, Priority.HIGH));
        System.out.println("duplicate accepted? " + again);

        svc.start();
        System.out.println("idle? " + svc.awaitIdle(5000));
        synchronized (events) { events.forEach(System.out::println); }
    }
}
/* Expected output:
duplicate accepted? false
idle? true
DUPLICATE n-3
DELIVERED n-3#EMAIL attempt=1
DELIVERED n-3#SMS attempt=1
DELIVERED n-2#EMAIL attempt=1
RETRY n-2#SMS in 50ms after: provider timeout
DELIVERED n-1#PUSH attempt=1
RETRY n-2#SMS in 100ms after: provider timeout
DELIVERED n-2#SMS attempt=3
*/` },
        { t: 'h', text: 'Decisions worth saying out loud' },
        { t: 'list', ordered: false, items: [
          "**`seen.add` is the idempotency gate.** `Set.add` on a concurrent set is atomic: exactly one of two simultaneous submissions of the same id wins. If nothing gets queued (unknown template, throttled, directory down) the id is released again; keeping it would silently lose the notification when the caller retries.",
          "**Delay uses a scheduler, not `sleep`.** The worker never idles during a backoff, so one slow retry does not delay other users.",
          "**Priority queue ordering has a tie-break.** Without the sequence number, equal-priority tasks have no defined order and can starve.",
          "**`inFlight` counts retries too**, so `awaitIdle` (and any shutdown built on it) waits for tasks waiting in the scheduler.",
          "**Transactional vs marketing.** Transactional messages (even to alice, who opted out of marketing) ignore the opt-out but still need a contact point; permanent errors (`no phone number`) are not retried."
        ] }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'Submit path: fast and free of network calls on the caller thread.', actors: [
          { id: 'c', label: 'Caller' }, { id: 's', label: 'NotificationService' }, { id: 'u', label: 'UserDirectory' }, { id: 'q', label: 'Queue' }
        ], steps: [
          { from: 'c', to: 's', text: 'submit(n-3, OTP, HIGH)' },
          { from: 's', to: 's', text: 'seen.add("n-3")', note: 'false means duplicate: return immediately' },
          { from: 's', to: 'u', text: 'find(alice)' },
          { from: 's', to: 's', text: 'render, pick channels, throttle', note: 'HIGH skips the throttle' },
          { from: 's', to: 'q', text: 'enqueue task per channel', note: 'EMAIL and SMS' },
          { from: 's', to: 'c', text: 'accepted', dashed: true }
        ] },
        { t: 'sequence', caption: 'Transient SMS failure: retry with exponential backoff, other channels unaffected.', actors: [
          { id: 'w', label: 'Worker' }, { id: 'sms', label: 'SmsSender' }, { id: 'sch', label: 'Scheduler' }, { id: 'q', label: 'Queue' }, { id: 'o', label: 'Listeners' }
        ], steps: [
          { from: 'w', to: 'sms', text: 'send (attempt 1)' },
          { from: 'sms', to: 'w', text: 'SendException(transient)', dashed: true },
          { from: 'w', to: 'o', text: 'RETRY in 50ms' },
          { from: 'w', to: 'sch', text: 'schedule(task.nextAttempt, 50ms)', note: 'worker is free for other tasks' },
          { from: 'sch', to: 'q', text: 'add(attempt 2)' },
          { from: 'w', to: 'sms', text: 'send (attempt 2) fails again; schedule 100ms' },
          { from: 'w', to: 'sms', text: 'send (attempt 3)' },
          { from: 'w', to: 'o', text: 'DELIVERED attempt=3' }
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change request', 'What you add', 'What stays untouched'], rows: [
          ['WhatsApp or Slack channel', 'A new enum value, a contact field on `User` and a `ChannelSender`; pass it in the sender list.', 'Service pipeline, queue, retry, listeners.'],
          ['New message (password reset)', 'A new `Template` entry; no code if templates are data.', 'Everything.'],
          ['Locale-specific templates', 'Make the registry key `(templateId, locale)`; `User` carries a locale.', 'Senders.'],
          ['Provider failover (SES then SendGrid)', 'A `FailoverSender` implementing `ChannelSender` and wrapping two senders (Composite/Decorator).', 'Service and callers.'],
          ['Different retry rules per channel', 'Look up `RetryPolicy` by channel from a map.', 'Senders.'],
          ['Scheduled / delayed notifications', 'A `sendAt` field; submit schedules `enqueue` through the scheduler.', 'Workers.'],
          ['Batching or digest ("5 new comments")', 'A decorating service that aggregates by user before calling `submit`.', 'Core service.'],
          ['Metrics and audit', 'Register another `DeliveryListener`.', 'Core service (Observer).']
        ], caption: 'Open/Closed: new behaviour as new classes or data.' },
        { t: 'p', text: "The extensibility test passes because the service never says `if (channel == EMAIL)`. The one place that enumerates channels is the list of senders handed to the constructor, which is configuration, not logic." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: races and fixes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Duplicate submission race.** Two callers send the same id; `contains` then `add` lets both through and the user gets two OTPs. `Set.add` returning boolean is atomic and fixes it. In a distributed deployment the same gate is a Redis `SET NX` with a TTL or a unique-key insert in a database.",
          "**Throttle counter race.** Read count, compare, increment is check-then-act. `ConcurrentHashMap.compute` runs the whole function atomically per key, so two requests for the same user serialise while different users do not.",
          "**Lost wakeup on idle.** `inFlight` is incremented *before* the task is queued and decremented only when finished or permanently failed. If you increment after queueing, a fast worker can finish first and drive the counter negative or announce idle too early.",
          "**Priority starvation.** A steady stream of HIGH tasks can starve LOW. Mitigations: reserve a worker for lower priorities, age tasks (raise priority over time) or use separate queues with weighted polling.",
          "**Retry concurrent with shutdown.** Tasks waiting in the scheduler are invisible to the queue. The code counts them in `inFlight`; a `stop()` method (not shown) would reject new submissions, call `awaitIdle`, then stop the scheduler and the worker.",
          "**Listeners.** A `CopyOnWriteArrayList` lets any thread register and emit without a lock, and `emit` swallows a listener's exception so it cannot mark a delivered message as failed. A slow listener still runs on the calling thread, so in production hand events to their own executor."
        ] },
        { t: 'compare', title: 'Scaling the worker', items: [
          { name: 'Single worker (demo)', pros: ['Deterministic order', 'No sender thread-safety concerns'], cons: ['One slow provider call delays everything behind it'], useWhen: 'Tests and demos only.' },
          { name: 'Worker pool over one shared priority queue', pros: ['Simple; parallelism limited only by pool size', 'Priority still respected at dequeue time'], cons: ['A slow channel can occupy all workers and starve fast ones', 'Per-user ordering is lost'], useWhen: 'A small service with similar channel latencies.' },
          { name: 'One queue and pool per channel', pros: ['Bulkhead: SMS outage cannot stop email', 'Tune concurrency to each provider limit'], cons: ['More moving parts and configuration'], useWhen: 'Production. This is what the diagram becomes: submit fans out into three queues.' }
        ] },
        { t: 'callout', kind: 'sde2', text: "Locking granularity here is mostly *avoidance*: the idempotency set and throttle are lock-free or per-key via concurrent collections; the only blocking points are the queue (built for it), `start`, and a tiny monitor for idle signalling. No lock is held while calling a provider." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Now make it distributed.** Replace the in-memory queue with a durable broker such as Kafka or SQS ([[message-queues]]), one topic or queue per channel (and a separate high-priority queue). `submit` writes the request and an outbox row in one database transaction, and a relay publishes the outbox rows to the broker (writing to the database and then publishing directly can lose the message in between); stateless workers on many machines consume. The idempotency store becomes a shared one, for example a unique `notification_id` constraint or Redis `SET NX` with TTL. Retries use delayed queues or a retry topic with increasing delays, ending in a dead-letter queue for permanent failures. Per-user throttling moves to Redis counters ([[lld-rate-limiter]]). Providers are called with an idempotency key so a retried request cannot double-send. Delivery state (queued, sent, delivered, failed) is stored per (notification, channel) for status APIs.",
          "**Exactly-once?** Not achievable end to end because the provider may accept a message and fail to answer. Aim for at-least-once delivery plus deduplication by id at the service and by provider idempotency keys: effectively once.",
          "**How do you handle OTP versus marketing at 9 AM Monday volume?** Separate queues and worker pools by priority class, so a million-email campaign cannot delay OTPs. Rate-limit campaigns at the source.",
          "**Quiet hours?** Preference field with a time window; marketing submissions inside the window are scheduled for its end, transactional ones bypass it.",
          "**How do you know a message was delivered?** The provider returns an accepted status immediately; real delivery or bounce arrives later via webhook or receipt. Store it and emit a second event.",
          "**What if a user's SMS fails permanently?** Fall back to another channel for transactional messages (a preference-ordered fallback list) or mark the phone invalid after repeated hard failures.",
          "**Why not just call the email API inline in the request handler?** Slow and unreliable third parties would put your latency and availability at their mercy, and a retry by the caller would double-send."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Channels', 'Switch statement or an `EmailNotification` hierarchy', 'ChannelSender Strategy, enum-keyed registry, new channel needs no core change'],
          ['Unit of work', 'Whole notification', '(notification, channel) task so failures and retries are independent'],
          ['Retries', '"Retry 3 times"', 'Transient vs permanent errors, exponential backoff with jitter, delay without blocking a worker, DLQ, provider idempotency key'],
          ['Idempotency', 'Not mentioned', 'Atomic dedupe on notification id, explains why exactly-once is impossible and what replaces it'],
          ['Priority and isolation', 'One FIFO queue', 'Priority ordering with tie-break, starvation awareness, per-channel bulkheads'],
          ['Preferences', 'Boolean flags', 'Type-aware rules: marketing respects opt-out, transactional does not; quiet hours; fallback channels'],
          ['Scale', 'Larger thread pool', 'Durable queues per channel, outbox, shared dedupe store, status tracking']
        ], caption: 'Strong versus adequate.' }
      ]
    }
  ],
  takeaways: [
    'Make each channel a ChannelSender Strategy and look it up in an enum-keyed map; the service never branches on channel.',
    'The unit of work is (notification, channel, attempt), so a flaky SMS provider never causes a re-send of an email that already succeeded.',
    'Submit must be fast and network-free: dedupe, check preferences, render, enqueue, return.',
    'Retry only transient errors, with exponential backoff and a cap; schedule the delay instead of sleeping in a worker.',
    'Deduplicate atomically on the notification id and pass an idempotency key to providers: at-least-once plus dedup is effectively once.',
    'Priority queues need a sequence tie-break and a starvation plan; production uses separate queues and pools per channel as bulkheads.',
    'Observers (DeliveryListener) let metrics, audit and webhooks attach without touching the pipeline.'
  ],
  interviewQuestions: [
    { q: 'Design a notification service supporting email, SMS and push with user preferences and retries.', level: 'SDE-2', hint: 'What is the unit of work, and what varies?', answer: ['ChannelSender Strategy per channel, Template for rendering, UserDirectory for preferences, observers for outcomes.', 'Submit validates, dedupes, renders and enqueues one task per channel; a worker consumes a priority queue.', 'Retry transient failures with exponential backoff via a scheduler, fail permanent ones immediately, cap attempts.'] },
    { q: 'How do you guarantee a user does not get the same OTP twice when the caller retries?', level: 'SDE-2', hint: 'Where does the identity of a request come from?', answer: ['Caller supplies a notification id (idempotency key); the service does an atomic add to a seen-set, or SET NX / unique constraint when distributed.', 'Pass the task key to the provider where supported, because a lost response after acceptance is not visible to us.', 'Say plainly that exactly-once is impossible; the target is at-least-once with deduplication.'] },
    { q: 'A campaign of 5 million emails is queued; OTPs now arrive minutes late. Fix it.', level: 'SDE-2', hint: 'Shared resources cause priority inversion.', answer: ['Separate queues and worker pools by priority class and channel (bulkheads) rather than one shared FIFO.', 'Rate-limit and spread the campaign at the producer.', 'If one queue is kept, use a priority queue with aging, but isolation is stronger.'] },
    { q: 'What do you retry and what do you not?', level: 'SDE-2', hint: 'Think about the cause of failure.', answer: ['Transient: timeouts, 5xx, throttling. Retry with backoff and jitter, limited attempts.', 'Permanent: invalid address, hard bounce, unsubscribed. Fail immediately and update the contact status.', 'Exhausted retries go to a dead-letter queue for inspection and an alert.'] }
  ],
  quiz: [
    { q: 'Your worker handles a failed SMS by calling Thread.sleep(30000) before retrying. Under load, what happens?', options: ['Only that SMS is delayed', 'The worker is blocked, so every task behind it waits, including high-priority OTPs', 'The retry runs twice', 'Nothing, because the queue is concurrent'], answer: 1, explain: 'A sleeping worker cannot take work. With one or few workers a single backoff stalls the queue. Schedule the retry on a timer that re-enqueues the task so the worker stays free.' },
    { q: 'A caller times out and resubmits notification n-9. Your code does if (!seen.contains(id)) { seen.add(id); ... }. What is the bug under concurrency?', options: ['None, contains is thread-safe', 'The set will lose the id', 'It throws ConcurrentModificationException', 'Two simultaneous submissions can both pass contains and both send'], answer: 3, explain: 'contains and add are two separate operations. Use the boolean returned by add (or putIfAbsent) so the check and mark are one atomic step.' },
    { q: 'The email succeeded and the SMS failed transiently. Your design queues the whole notification as one task and retries it. What is the user-visible consequence?', options: ['The user receives the email again on every retry', 'None', 'The SMS is never sent', 'The email is sent late'], answer: 0, explain: 'Retrying the whole notification repeats channels that already succeeded. Tasks per channel make retries independent.' },
    { q: 'The provider accepted your SMS request but the HTTP response was lost, and you retry. What reduces duplicates the most?', options: ['Retrying faster', 'Passing a stable idempotency key so the provider can recognise the repeat', 'Increasing the timeout only', 'Switching to UDP'], answer: 1, explain: 'We cannot know the provider processed the first call. A stable key per (notification, channel) lets a cooperating provider deduplicate. Without it, accept that rare duplicates are the price of at-least-once.' },
    { q: 'Marketing mail is disabled by the user, but the user requests a password reset. What should the service do?', options: ['Drop it, preferences always win', 'Ask the user to re-enable marketing first', 'Send the transactional email; opt-out applies to marketing type only', 'Send it by push only'], answer: 2, explain: 'Preferences are type-aware. Security and account messages are transactional and must be deliverable; the opt-out covers promotional content.' },
    { q: 'Which statement about a single PriorityBlockingQueue ordering by priority alone is true?', options: ['Equal-priority tasks are guaranteed FIFO', 'Equal-priority order is undefined, so add a sequence number tie-break', 'It is a stable sort by default', 'It blocks producers when full'], answer: 1, explain: 'PriorityBlockingQueue is a heap and does not preserve insertion order for equal elements. A monotonically increasing sequence in compareTo restores FIFO within a priority. It is unbounded, so it never blocks producers.' }
  ],
  flashcards: [
    { front: 'Unit of work in a notification service', back: '(notification, channel, attempt): fan out per channel so retries and failures are independent.' },
    { front: 'Transient vs permanent send failure', back: 'Transient (timeout, 5xx, throttle) is retried with backoff; permanent (invalid address, hard bounce) fails immediately.' },
    { front: 'Why schedule retries instead of sleeping?', back: 'A sleeping worker blocks all work behind it; a scheduler re-enqueues the task after the delay and the worker stays free.' },
    { front: 'Idempotency in notifications', back: 'Caller-supplied notification id deduplicated atomically at the service, plus a stable key passed to the provider; at-least-once plus dedup is effectively once.' },
    { front: 'Why a tie-break in a priority queue?', back: 'A heap does not preserve insertion order for equal priorities; add a sequence number so same-priority tasks stay FIFO.' },
    { front: 'Transactional vs marketing messages', back: 'Marketing respects opt-out and quiet hours; transactional messages such as OTP and receipts are always deliverable.' },
    { front: 'Bulkhead per channel', back: 'Separate queue and worker pool per channel so an SMS provider outage cannot starve email or push.' },
    { front: 'Where does Observer fit?', back: 'DeliveryListener subscribers receive delivered/failed/throttled events, keeping metrics and audit out of the pipeline.' }
  ],
  checked: '2026-12-13',
  sources: [
    { title: 'PriorityBlockingQueue (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/PriorityBlockingQueue.html', supports: 'The queue is unbounded and gives no ordering guarantee for equal priority; a secondary key provides FIFO tie-breaking.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'newKeySet creates a concurrent set; compute-style methods run atomically per invocation, so the function should be short.' },
    { title: 'Timeouts, retries, and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', supports: 'A timeout does not prove the side effect did not happen, so retried operations should be idempotent; jitter spreads out retries.' },
  ],
  resources: [
    { title: 'Timeouts, retries and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Amazon Builders Library', why: 'The reference treatment of retry storms, backoff and jitter that justifies the RetryPolicy design.', free: true },
    { title: 'Observer pattern', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring.Guru', why: 'Clear explanation of the subscription mechanism used for DeliveryListener.', free: true },
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'Why interchangeable algorithms (channel senders) beat a growing switch statement.', free: true }
  ]
});
