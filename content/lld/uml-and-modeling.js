SDH.addTopic({
  id: 'uml-and-modeling',
  track: 'lld',
  kind: 'concept',
  title: 'UML & Modeling Entities from Requirements',
  subtitle: 'Turn a paragraph of requirements into classes and relationships, and draw just enough UML to think and communicate.',
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ['uml', 'class-diagram', 'modeling', 'sequence-diagram', 'state-diagram', 'entities', 'lld'],
  prereqs: ['oop-principles'],
  related: ['solid', 'lld-interview-framework', 'patterns-structural', 'patterns-behavioral', 'lld-parking-lot'],
  summary: 'UML is a shared drawing language for object designs; in an LLD interview you need only a small subset. This topic teaches class-diagram notation, the six relationships and how each appears in Java, a repeatable noun and verb extraction technique that turns requirements into entities, a worked meeting-room-booking example, quick sequence and state diagrams, and a clear rule for how much UML to draw in 45 minutes.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a map before the journey',
      blocks: [
        { t: 'p', text: "You are given a paragraph: 'Employees book meeting rooms for a time slot. A room has a capacity and equipment. Bookings cannot overlap. Admins can block rooms for maintenance. Send a reminder before the meeting.' Without a plan, a beginner opens an editor and starts typing `class Room`. Twenty minutes later there is a `Manager` class doing everything, no one is sure whether a booking belongs to a room or a user, and an interviewer is asking 'where does the overlap check live?'" },
        { t: 'p', text: "A **model** is a deliberately simplified picture of the problem: which things exist, what each is responsible for, and how they relate. **UML** (Unified Modeling Language) is a standard notation for drawing that picture. The notation matters less than the thinking it forces: deciding what is an entity versus an attribute, who owns whom, and which arrows are allowed to exist. Drawing a class diagram on a whiteboard is the cheapest possible refactoring: erasing a box costs nothing, rewriting 300 lines of Java costs ten minutes." },
        { t: 'callout', kind: 'analogy', title: 'An architect\'s floor plan', text: "A floor plan does not show the plumbing diameter or paint colour. It shows rooms, doors and what connects to what, which is exactly what you need to decide whether the kitchen is too far from the dining room. A class diagram is a floor plan for code: boxes (classes), doors (relationships), and just enough detail to judge the layout." },
        { t: 'h', text: 'What you actually need from UML' },
        { t: 'list', ordered: false, items: [
          "**Class diagram** (essential): entities, attributes, key methods, relationships. This is the main artefact in an LLD round.",
          "**Sequence diagram** (very useful): the order of calls for one important use case, such as 'book a room'.",
          "**State diagram** (useful for lifecycles): booking or vending-machine states and transitions.",
          "Use-case, activity, component and deployment diagrams rarely matter in LLD interviews. Know they exist and move on."
        ] },
        { t: 'p', text: "The skill is not drawing pretty diagrams. It is converting words into a structure you can defend, then into Java. The sections below teach notation, then the extraction technique, then a full worked example. The step-by-step interview process that wraps all this is [[lld-interview-framework]]; the design rules you apply to the result are in [[oop-principles]] and [[solid]]." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Class diagram notation',
      blocks: [
        { t: 'p', text: "A class is a rectangle split into three compartments: **name**, **attributes** (fields), **operations** (methods). Prefix symbols show visibility: `+` public, `-` private, `#` protected, `~` package. Types follow the name after a colon (`price: long`). Static members are underlined (in plain text, mark with `static`). An *interface* carries the stereotype `<<interface>>` above its name; an *abstract class* has an italic name or `<<abstract>>`." },
        { t: 'code', lang: 'text', caption: 'A class box in plain text. On a whiteboard you will usually draw just the first compartment and a few key members.', code: `+----------------------------+
|          Booking           |
+----------------------------+
| - id: String               |
| - room: Room               |
| - slot: TimeSlot           |
| - status: BookingStatus    |
+----------------------------+
| + confirm(): void          |
| + cancel(): void           |
| + overlaps(other): boolean |
+----------------------------+` },
        { t: 'h', text: 'Multiplicity and roles' },
        { t: 'p', text: "On the line between two classes, numbers say how many instances take part: `1` exactly one, `0..1` optional, `*` or `0..*` any number, `1..*` at least one. A label near an end names the *role* (`organizer`, `attendees`). Multiplicity tells you what Java type to use: `1` becomes a plain field, `0..1` might be `Optional` or nullable, `*` becomes a `List` or `Set`." },
        { t: 'h', text: 'The six relationships' },
        { t: 'p', text: "Interview diagrams go wrong mostly through using the wrong arrow. Learn these six in order of strength, weakest first." },
        { t: 'table', head: ['Relationship', 'Meaning', 'Notation (UML)', 'Test question', 'Java shape'], rows: [
          ['Dependency', 'A uses B briefly (parameter, local variable, return type)', 'Dashed line with open arrow, A to B', 'Does A merely call or mention B?', 'Method parameter or local var of type B'],
          ['Association', 'A knows B over time; a structural link', 'Solid line (arrow shows navigability)', 'Does A keep a reference to B?', 'Field of type B in A'],
          ['Aggregation', 'Whole has parts, but parts live independently', 'Solid line, hollow diamond at the whole', 'Can B exist without A, and be shared?', 'Field B in A, B created elsewhere and passed in'],
          ['Composition', 'Whole owns parts; parts die with the whole', 'Solid line, filled diamond at the whole', 'If A is deleted, must B go too?', 'A creates B in its constructor; B not exposed or shared'],
          ['Inheritance (generalisation)', 'A is a kind of B', 'Solid line, hollow triangle at the parent', 'Is it truly "is-a" with the same contract?', 'class A extends B'],
          ['Realization', 'A implements the contract B', 'Dashed line, hollow triangle at the interface', 'Does A promise B\'s methods?', 'class A implements B']
        ], caption: 'Remember: dependency is dashed open-arrow; realization is dashed hollow triangle; composition is the filled diamond.' },
        { t: 'h', text: 'Each relationship in Java' },
        { t: 'code', lang: 'java', code: `// DEPENDENCY: BookingService only uses Clock while doing a job
class BookingService {
    boolean isPast(Booking b, java.time.Clock clock) {      // Clock is a parameter
        return b.slot().end().isBefore(java.time.Instant.now(clock));
    }
}

// ASSOCIATION: a Booking keeps a reference to its Room
class Booking {
    private final Room room;
    Booking(Room room) { this.room = room; }
}

// AGGREGATION: a Department has Employees, but employees exist without it
class Department {
    private final java.util.List<Employee> members = new java.util.ArrayList<>();
    void add(Employee e) { members.add(e); }                // Employee created elsewhere
}

// COMPOSITION: a Building owns its Floors; they are created and die with it
class Building {
    private final java.util.List<Floor> floors = new java.util.ArrayList<>();
    Building(int floorCount) {
        for (int i = 0; i < floorCount; i++) floors.add(new Floor(i));   // created inside
    }
}

// INHERITANCE and REALIZATION
interface Notifier { void notify(String to, String text); }   // contract
class EmailNotifier implements Notifier { public void notify(String to, String text) { } }   // realization
abstract class Vehicle { }
class Car extends Vehicle { }                                // inheritance` },
        { t: 'callout', kind: 'tip', title: 'Aggregation versus composition: do not agonise', text: "Many practitioners, and the UML spec's own vagueness on aggregation, make it a low-value distinction. In an interview, decide by lifecycle: if the part is created by, owned by and dies with the whole (floors of a parking building, line items of an order), draw composition. If you cannot decide, draw plain association with multiplicity and say so; clear multiplicities are worth more than a correct diamond." },
        { t: 'diagram', dir: 'TB', caption: 'All six relationships in one picture (simplified). Dashed edges are dependency and realization; the labels give the relationship.',
          nodes: [
            { id: 'bs', label: 'BookingService', kind: 'service' },
            { id: 'bk', label: 'Booking', kind: 'service' },
            { id: 'rm', label: 'Room', kind: 'service' },
            { id: 'ck', label: 'Clock', kind: 'external' },
            { id: 'bl', label: 'Building', kind: 'service' },
            { id: 'fl', label: 'Floor', kind: 'service' },
            { id: 'nf', label: '<<iface>> Notifier', kind: 'gateway' },
            { id: 'em', label: 'EmailNotifier', kind: 'service' }
          ],
          edges: [
            { from: 'bs', to: 'ck', label: 'dependency', dashed: true },
            { from: 'bk', to: 'rm', label: 'association 1' },
            { from: 'bl', to: 'fl', label: 'composition 1..*' },
            { from: 'em', to: 'nf', label: 'realization', dashed: true },
            { from: 'bs', to: 'bk', label: 'association 0..*' }
          ] }
      ]
    },
    {
      id: 'noun-verb',
      title: 'From requirements to entities: noun and verb extraction',
      blocks: [
        { t: 'p', text: "The most reliable beginner technique for finding classes is to read the requirements slowly and mark **nouns** (candidate classes or attributes) and **verbs** (candidate methods, or sometimes whole objects). Then prune ruthlessly, because most nouns are not classes." },
        { t: 'steps', title: 'The extraction procedure', items: [
          { title: '1. Highlight every noun', text: "Collect them all: employee, meeting room, capacity, equipment, time slot, booking, admin, maintenance, reminder, meeting." },
          { title: '2. Classify each noun', text: "**Entity** (has identity and behaviour or lifecycle, such as Room, Booking). **Value object** (defined by its values, immutable, such as TimeSlot, Money). **Attribute** (a simple property, such as capacity). **Actor** (a role that triggers actions, such as Admin). **Synonym or noise** ('meeting' and 'booking' may be the same thing)." },
          { title: '3. Highlight every verb', text: "book, cancel, block, send reminder, check overlap, find available rooms. Ask of each: which object has the data needed to do this? That object owns the method." },
          { title: '4. Promote verbs with weight', text: "Some verbs deserve to become objects: an action with its own data, lifecycle or variations (Reminder with schedule and channel, Payment, Transaction). Rule: if you need to store it, queue it, undo it or vary it, it is a class." },
          { title: '5. Draw relationships using multiplicity', text: "For each pair of entities ask: does one hold the other? how many on each side? who owns the lifetime? Resolve many-to-many through a third class (an association class), such as Booking between Employee and Room." },
          { title: '6. Look for variation', text: "Words like 'different types', 'various', 'may later support' signal an interface or inheritance point ([[solid]]'s open/closed). Words like 'at most one' or 'cannot overlap' signal invariants to enforce in a particular class." }
        ] },
        { t: 'callout', kind: 'warn', title: 'Not every noun is a class', text: "'Capacity' is an `int` on `Room`, not a `Capacity` class. 'Admin' is likely a role or a `User` with a `Role` enum, not a subclass tree. 'Meeting' and 'booking' are probably one entity. Creating a class per noun is the commonest beginner error; it produces anemic classes with only getters ([[oop-principles]])." },
        { t: 'h', text: 'Where does each rule live?' },
        { t: 'p', text: "After listing entities, assign every rule and verb a single owner by asking 'who has the information?'. 'Bookings cannot overlap' needs all bookings of one room, so it belongs to `Room` (or a `RoomCalendar` it owns), not to `Booking` (which knows only itself) and not to a global manager. 'Find available rooms for a slot and capacity' needs all rooms, so it belongs to a service or repository that holds rooms. This is the *information expert* idea from GRASP: assign responsibility to the class that has the data to fulfil it, which tends to produce high cohesion and low coupling." }
      ]
    },
    {
      id: 'worked-example',
      title: 'Worked example: meeting room booking',
      blocks: [
        { t: 'callout', kind: 'note', title: 'Requirements (as given)', text: "Employees book meeting rooms for a time slot. A room has a capacity and may have equipment (projector, whiteboard). Bookings for the same room cannot overlap. Admins can block a room for maintenance. Employees can cancel their own bookings. A reminder is sent 10 minutes before a booking starts. Users can search for free rooms by slot, minimum capacity and required equipment." },
        { t: 'h', text: 'Step 1 and 2: nouns classified' },
        { t: 'table', head: ['Noun', 'Verdict', 'Reason'], rows: [
          ['Employee, Admin', 'Entity `User` with `Role`', 'Same data; admin differs by permissions, not structure'],
          ['Meeting room', 'Entity `Room`', 'Has identity, capacity, equipment, a calendar'],
          ['Capacity', 'Attribute (`int`)', 'Simple value'],
          ['Equipment', 'Enum `Equipment` and `Set<Equipment>` on Room', 'Closed vocabulary; a class only if it gets behaviour'],
          ['Time slot', 'Value object `TimeSlot(start, end)` with `overlaps`', 'Immutable, defined by values, has logic'],
          ['Booking', 'Entity `Booking`', 'Identity, status, owner, room, slot; the association class between User and Room'],
          ['Maintenance block', 'A `Booking` of type BLOCK, or `Booking` with status BLOCKED', 'Avoids a parallel concept; overlap rule then covers it for free'],
          ['Reminder', 'Behaviour, separable: `ReminderService` / `Notifier` interface', 'Varies by channel; triggered by time']
        ], caption: 'The pruning step: ten nouns became three entities, one value object, one enum, one attribute and one service.' },
        { t: 'h', text: 'Step 3: verbs and owners' },
        { t: 'table', head: ['Verb', 'Owner', 'Why'], rows: [
          ['book(user, room, slot)', '`BookingService` (coordinates), delegating to `Room.reserve`', 'Needs user, room and persistence; the overlap rule is Room\'s'],
          ['checkOverlap / reserve', '`Room`', 'Room holds its bookings (information expert)'],
          ['cancel', '`Booking.cancel(user)`', 'Booking owns its status; checks that the requester is the owner'],
          ['block for maintenance', '`BookingService.block(admin, room, slot)`', 'Needs permission check (Role) then reuses the reserve path'],
          ['findAvailable(slot, minCapacity, equipment)', '`RoomSearchService`', 'Needs all rooms'],
          ['send reminder', '`ReminderService` using `Notifier`', 'Varies by channel; time-triggered']
        ] },
        { t: 'h', text: 'Step 4: the class diagram' },
        { t: 'diagram', dir: 'LR', caption: 'Meeting-room class diagram. Booking sits between User and Room; Room owns its bookings; Notifier is an interface for the reminder channel.',
          nodes: [
            { id: 'us', label: 'User', kind: 'user', sub: 'id, name, role' },
            { id: 'bk', label: 'Booking', kind: 'service', sub: 'id, slot, status' },
            { id: 'rm', label: 'Room', kind: 'service', sub: 'id, capacity, equipment' },
            { id: 'ts', label: 'TimeSlot', kind: 'service', sub: 'value object' },
            { id: 'bsv', label: 'BookingService', kind: 'service' },
            { id: 'rss', label: 'RoomSearchService', kind: 'service' },
            { id: 'rem', label: 'ReminderService', kind: 'cron' },
            { id: 'nf', label: '<<iface>> Notifier', kind: 'gateway' }
          ],
          edges: [
            { from: 'bk', to: 'us', label: 'owner 1' },
            { from: 'rm', to: 'bk', label: 'owns 0..* (composition)' },
            { from: 'bk', to: 'ts', label: 'has 1' },
            { from: 'bsv', to: 'rm', label: 'uses' },
            { from: 'rss', to: 'rm', label: 'searches 0..*' },
            { from: 'rem', to: 'bk', label: 'reads upcoming', dashed: true },
            { from: 'rem', to: 'nf', label: 'sends via' }
          ] },
        { t: 'h', text: 'Step 5: skeleton in Java' },
        { t: 'code', lang: 'java', caption: 'The diagram translates almost line by line. The overlap rule lives where the data lives.', code: `import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

public record TimeSlot(Instant start, Instant end) {
    public TimeSlot {
        if (!start.isBefore(end)) throw new IllegalArgumentException("start must be before end");
    }
    public boolean overlaps(TimeSlot other) {
        return start.isBefore(other.end) && other.start.isBefore(end);    // half-open intervals
    }
}

public enum Equipment { PROJECTOR, WHITEBOARD, VIDEO_CALL }
public enum Role { EMPLOYEE, ADMIN }
public enum BookingStatus { CONFIRMED, CANCELLED, BLOCKED }

public record User(String id, String name, Role role) {}

public class Booking {
    private final String id;
    private final User owner;
    private final TimeSlot slot;
    private BookingStatus status;

    Booking(String id, User owner, TimeSlot slot, BookingStatus status) {
        this.id = id; this.owner = owner; this.slot = slot; this.status = status;
    }

    public TimeSlot slot() { return slot; }
    public BookingStatus status() { return status; }

    public void cancel(User requester) {
        if (!requester.id().equals(owner.id()) && requester.role() != Role.ADMIN)
            throw new SecurityException("only the owner or an admin can cancel");
        if (status == BookingStatus.CANCELLED) return;               // idempotent
        status = BookingStatus.CANCELLED;
    }

    boolean isActive() { return status != BookingStatus.CANCELLED; }
}

public class Room {
    private final String id;
    private final int capacity;
    private final Set<Equipment> equipment;
    private final List<Booking> bookings = new ArrayList<>();         // composition: Room owns them

    public Room(String id, int capacity, Set<Equipment> equipment) {
        this.id = id; this.capacity = capacity;
        this.equipment = equipment.isEmpty() ? EnumSet.noneOf(Equipment.class) : EnumSet.copyOf(equipment);
    }

    public boolean isFree(TimeSlot slot) {
        for (Booking b : bookings) if (b.isActive() && b.slot().overlaps(slot)) return false;
        return true;
    }

    // not yet thread-safe: two threads can both pass isFree. See concurrency-basics.
    public Booking reserve(String bookingId, User owner, TimeSlot slot, BookingStatus status) {
        if (!isFree(slot)) throw new IllegalStateException("room " + id + " not free");
        Booking b = new Booking(bookingId, owner, slot, status);
        bookings.add(b);
        return b;
    }

    public boolean fits(int minCapacity, Set<Equipment> required) {
        return capacity >= minCapacity && equipment.containsAll(required);
    }
}` },
        { t: 'p', text: "Two modelling decisions are worth defending aloud. First, blocking a room for maintenance reuses `reserve` with status `BLOCKED`, so the no-overlap invariant covers maintenance for free instead of being duplicated. Second, the `reserve` method has a check-then-act race; the marked comment is a deliberate hook for the concurrency discussion in [[concurrency-basics]]. The process around this design, including when to raise such issues, is in [[lld-interview-framework]]." }
      ]
    },
    {
      id: 'behaviour-diagrams',
      title: 'Sequence and state diagrams',
      blocks: [
        { t: 'p', text: "A class diagram is static: it shows structure. To show *behaviour over time* use a sequence diagram (who calls whom in what order for one scenario) or a state diagram (the lifecycle of one object). Both are quick to sketch and are excellent for catching missing methods: if a call arrow has no matching method in your class diagram, you found a gap." },
        { t: 'h', text: 'Sequence diagram: book a room' },
        { t: 'p', text: "Vertical lifelines are participants; horizontal arrows are calls; dashed arrows are returns. Read top to bottom. Draw only the happy path plus the one failure branch that matters." },
        { t: 'sequence', caption: 'Booking flow: the service validates, delegates the overlap rule to the room, then schedules a reminder.', actors: [{ id: 'u', label: 'User' }, { id: 's', label: 'BookingService' }, { id: 'r', label: 'Room' }, { id: 'rs', label: 'ReminderService' }],
          steps: [
            { from: 'u', to: 's', text: 'book(user, roomId, slot)' },
            { from: 's', to: 'r', text: 'reserve(id, user, slot)' },
            { from: 'r', to: 'r', text: 'isFree(slot)? scan active bookings' },
            { from: 'r', to: 's', text: 'Booking (or IllegalStateException)', dashed: true },
            { from: 's', to: 'rs', text: 'schedule(booking, start - 10 min)' },
            { from: 's', to: 'u', text: 'confirmation', dashed: true }
          ] },
        { t: 'h', text: 'State diagram: booking lifecycle' },
        { t: 'p', text: "Nodes are states; arrows are transitions labelled with the event that causes them (and optionally a guard in brackets). The diagram makes illegal transitions visible: you cannot go from CANCELLED back to CONFIRMED. Turn it into code with the State pattern or an enum with transition rules ([[patterns-behavioral]])." },
        { t: 'diagram', dir: 'LR', caption: 'A richer booking lifecycle than the three-value `BookingStatus` enum in the code example, shown to illustrate state notation. Any transition not drawn is illegal.',
          nodes: [
            { id: 'rq', label: 'REQUESTED', kind: 'service' },
            { id: 'cf', label: 'CONFIRMED', kind: 'service' },
            { id: 'st', label: 'STARTED', kind: 'service' },
            { id: 'cm', label: 'COMPLETED', kind: 'service' },
            { id: 'cn', label: 'CANCELLED', kind: 'external' }
          ],
          edges: [
            { from: 'rq', to: 'cf', label: 'room free' },
            { from: 'rq', to: 'cn', label: 'room taken' },
            { from: 'cf', to: 'st', label: 'start time reached' },
            { from: 'cf', to: 'cn', label: 'cancel' },
            { from: 'st', to: 'cm', label: 'end time reached' }
          ] },
        { t: 'callout', kind: 'tip', title: 'Text-based tools', text: "For notes or documentation you can generate diagrams from text with Mermaid or PlantUML, which keeps diagrams versioned next to code. In an interview you will draw on a whiteboard or a plain drawing tool, so practise sketching by hand." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'How much UML to draw in an interview',
      blocks: [
        { t: 'p', text: "The common failure is over-drawing. A 45-minute LLD round leaves roughly 10 to 12 minutes for modelling. Spending 25 minutes on a perfect diagram leaves no time for the code the interviewer actually evaluates. UML is a thinking aid, not the deliverable." },
        { t: 'table', head: ['Artefact', 'Draw it?', 'Level of detail', 'Time'], rows: [
          ['Class diagram', 'Yes, always', 'Boxes with class name and 2 to 5 key members; relationship lines with multiplicity; mark interfaces. Skip getters, setters, every field', '5 to 8 min'],
          ['Sequence diagram', 'For the one or two core flows, if time', 'Participants and main calls; one failure branch', '2 to 3 min'],
          ['State diagram', 'Only if an entity has a real lifecycle (vending, order, elevator, booking)', 'States and labelled transitions', '2 min'],
          ['Use-case diagram', 'No', 'List actors and use cases as bullets instead', '1 min'],
          ['Component, deployment', 'No (that is HLD)', 'Use [[lld-interview-framework]] to stay inside class level', '0']
        ], caption: 'Budget for a 45-minute LLD round.' },
        { t: 'h', text: 'Rules of thumb' },
        { t: 'list', ordered: false, items: [
          "**Show structure that carries decisions.** Interfaces at variation points, ownership (composition), multiplicities, and the owner of key rules.",
          "**Hide what the code will say anyway.** Private helpers, boilerplate accessors, every attribute.",
          "**Evolve, do not perfect.** Start with entities and arrows; add methods as flows demand them.",
          "**Notation need not be perfect, but be consistent.** Say 'solid diamond means owns' once, and the interviewer will follow.",
          "**Keep code and diagram in sync.** If you rename a class in code, update the diagram or tell them.",
          "**Let the diagram drive the walk-through.** Point at it as you narrate the flow; do not leave it as a poster you never refer to."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "A strong candidate's diagram shows *decisions*: 'Room owns its bookings, so the overlap check is atomic in one place', 'Notifier is an interface because channels will vary', 'TimeSlot is a value object so it is immutable and reusable'. A weak diagram is a bag of noun-named boxes joined by unlabeled lines." }
      ]
    },
    {
      id: 'real-world',
      title: 'Where modelling and UML show up in practice',
      blocks: [
        { t: 'p', text: "Outside interviews the heavy, tool-driven UML of the 1990s has largely given way to lightweight sketches. Martin Fowler's distinction is useful: UML as **sketch** (draw to communicate or think, informal, throwaway), as **blueprint** (complete diagrams from which code is written, rare today) and as **programming language** (executable models, niche). Interview usage is the sketch mode." },
        { t: 'list', ordered: false, items: [
          "**Design reviews** often include a class or sequence sketch in the document or on a whiteboard, usually drawn with Mermaid, PlantUML, draw.io or Excalidraw.",
          "**Domain-driven design** uses the same entity and value-object vocabulary as the extraction technique above: entities have identity, value objects are immutable and compared by value, aggregates enclose invariants ([[domain-driven-design]]).",
          "**Database schemas** parallel class diagrams: entity-relationship diagrams use similar multiplicities. An association class (Booking) becomes a join table with its own columns.",
          "**IDEs** can reverse-engineer class diagrams from code, which is a fast way to understand an unfamiliar module; treat them as a map, not documentation to maintain.",
          "**API design** (request/response flows) is usually drawn as sequence diagrams, the same notation as in the booking flow above."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Interviewers do not ask 'draw UML' in isolation at SDE-2; they watch the entities you propose and the quality of your relationships. You will be asked about notation in screening rounds and in follow-ups: 'what is the difference between aggregation and composition?', 'what does this arrow mean?', 'how do you represent an interface?'. Have crisp answers, and demonstrate the extraction technique out loud." },
        { t: 'callout', kind: 'interview', title: '30-second answer: how do you go from requirements to classes?', text: "'I read the requirements and underline nouns and verbs. Nouns become entities, value objects or just attributes: I drop synonyms and anything that is only a field. Verbs become methods, and each goes to the class that owns the data needed to perform it. Where a verb has its own data or variation, like a payment or a reminder, it becomes a class or interface. Then I draw relationships with multiplicity, deciding ownership by lifecycle, and look for places where requirements hint at variation, and put interfaces there.'" },
        { t: 'callout', kind: 'interview', title: '30-second answer: aggregation versus composition', text: "'Both are has-a. In aggregation the parts can exist independently and may be shared, like employees in a department; in composition the whole owns the parts and they die with it, like floors in a building or line items in an order. In code, composition usually means the whole creates the parts and never hands out sole ownership.'" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "'Dependency versus association?' (Transient use in a method versus a held reference.)",
          "'How do you model many-to-many?' (An association class such as Booking or Enrollment with its own attributes.)",
          "'Inheritance or interface, in the diagram?' (Hollow triangle with solid line versus dashed; prefer interfaces for roles, see [[oop-principles]].)",
          "'Where does this validation belong?' (Information expert: the class that holds the data.)",
          "'Show me the flow for the main use case.' (Sequence sketch; check every call has a method on the class diagram.)",
          "'Is that attribute a class?' (Does it have identity, behaviour or variation? If not, a field or value object.)"
        ] },
        { t: 'p', text: "Practise the technique on [[lld-parking-lot]], [[lld-library-management]] and [[lld-food-ordering]]: highlight nouns and verbs of their problem statements, compare your entity list to the reference design, and note which nouns you wrongly promoted to classes." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**A class per noun.** Produces dozens of data holders. Prune attributes, synonyms and roles.",
          "**Manager and Handler classes with all the logic.** If the entities are only getters, behaviour has been stolen from them. Return rules to the class that has the data.",
          "**Wrong arrow direction.** The diamond goes on the *owner*, the triangle on the *parent or interface*. A reversed arrow reads as the opposite design.",
          "**Everything is inheritance.** Draw interfaces for roles and composition for features; deep hierarchies are rarely right.",
          "**No multiplicities.** Without 1 / 0..* you have not decided anything and the Java field types are guesses.",
          "**Skipping the many-to-many.** Direct lists on both sides create circular ownership; introduce the association class.",
          "**Drawing every attribute and getter.** Wastes time and hides the decisions. Show what matters.",
          "**Diagram never used again.** If the code diverges from the diagram without comment, the diagram misleads. Refer back to it, update it.",
          "**Skipping the lifecycle.** An entity with states (booking, order) but no state diagram often hides illegal transitions in the code."
        ] }
      ]
    }
  ],
  takeaways: [
    "UML is a thinking tool; for LLD interviews you need the class diagram, plus quick sequence and state sketches for core flows and lifecycles.",
    "Learn six relationships by strength: dependency, association, aggregation, composition, inheritance, realization, and the Java shape of each.",
    "Decide composition versus aggregation by lifecycle (created by, owned by, dies with); when unsure, use association with clear multiplicities.",
    "Extract entities by marking nouns and verbs: classify nouns as entities, value objects, attributes or noise; give each verb to the class that owns the data.",
    "Resolve many-to-many relationships with an association class (Booking, Enrollment) that carries its own data.",
    "Put each rule where the data lives (information expert); an overlap check belongs to the room that owns the bookings.",
    "Budget 8 to 12 minutes for modelling; draw decisions (interfaces, ownership, multiplicity), not boilerplate.",
    "Check the diagram against the flow: every call in the sequence sketch must map to a method on a class."
  ],
  interviewQuestions: [
    { q: 'Given a requirements paragraph, how do you identify the classes and their responsibilities?', level: 'SDE-1', hint: 'Nouns, verbs, prune, assign owners.',
      answer: [
        'Mark nouns and verbs; classify nouns as entity, value object, attribute, actor or synonym; prune aggressively.',
        'Give each verb to the class that has the data to perform it (information expert); promote verbs with their own data or variation into classes.',
        'Resolve many-to-many with an association class and draw relationships with multiplicities.',
        'Look for variation words (types, later, may support) to place interfaces; validate with a sequence sketch of the main use case.'
      ] },
    { q: 'Explain association, aggregation and composition with Java examples.', level: 'SDE-1', hint: 'Lifecycle and ownership.',
      answer: [
        'Association: one class holds a reference to another (Booking has a Room field).',
        'Aggregation: whole and parts with independent lifecycles; parts created elsewhere and passed in (Department with Employees).',
        'Composition: whole creates and owns the parts, which die with it (Building with Floors).',
        'In practice decide by lifecycle; if uncertain, draw association with multiplicity.'
      ] },
    { q: 'Where would you put the "no overlapping bookings" rule in a room-booking system and why?', level: 'SDE-2', hint: 'Information expert and concurrency.',
      answer: [
        'In Room (or a calendar object it owns), because it holds all bookings for that room.',
        'Not in Booking (only knows itself) and not in a global manager (becomes a god class).',
        'Because the check and insertion happen in one place, it can be made atomic with a lock per room, which is the concurrency fix.',
        'Model maintenance blocks as bookings with a BLOCKED status so the same rule applies.'
      ] },
    { q: 'How much UML do you draw in a 45-minute LLD round?', level: 'SDE-2', hint: 'Time budget and what to show.',
      answer: [
        'A class diagram with key members, interfaces and multiplicities in 5 to 8 minutes; sequence for one or two flows; a state diagram only if there is a real lifecycle.',
        'Show decisions, hide boilerplate; use it to drive the walk-through.',
        'Skip use-case, component and deployment diagrams.',
        'The code and extensibility discussion carries more weight than diagram polish.'
      ] }
  ],
  quiz: [
    { q: 'A `Playlist` holds `Song` objects. Songs are added from a global catalogue, appear in many playlists, and deleting a playlist must not delete songs. Which relationship should the diagram show?', options: [
      'Composition, with the diamond on Playlist',
      'Inheritance from Song to Playlist',
      'Aggregation (or association) with the hollow diamond on Playlist',
      'Realization'
    ], answer: 2, explain: 'Songs outlive the playlist and are shared, so the whole does not own the part: aggregation or plain association. Composition would imply songs are deleted with the playlist, and inheritance or realization do not model has-a.' },
    { q: 'In a requirements paragraph for a library, you find the nouns book, member, loan, due date, fine and librarian. Which modelling choice is the best?', options: [
      'Make a class for each noun, including DueDate and Librarian as subclasses of Member',
      'Treat Loan as an association class between Member and Book, due date as an attribute (or value), fine as a computed value or small entity, and librarian as a role',
      'Use a single class Library that has everything',
      'Make Loan an interface'
    ], answer: 1, explain: 'Loan connects a many-to-many (members borrow many books over time) and carries its own data, so it is an association class. Due date is a simple attribute; librarian is a role, not a subtype. One class for everything creates a god class; a class per noun produces anemic entities.' },
    { q: 'In your class diagram, `Booking` draws a line to `Notifier` with a solid line and a filled diamond at Booking. The interviewer asks what you mean. Which statement matches what you drew?', options: [
      'Booking depends on Notifier only inside a method',
      'Notifier implements Booking',
      'Booking extends Notifier',
      'Booking owns Notifier and the notifier is destroyed with the booking, which is probably not what you intended'
    ], answer: 3, explain: 'A filled diamond is composition: the whole owns and controls the lifetime of the part. A shared notification channel is not owned by each booking; association or dependency (dashed) was likely right. Inheritance uses a hollow triangle and realization is dashed with a hollow triangle.' },
    { q: 'You sketch a sequence diagram for "cancel booking" and notice a call `booking.refund()` that appears on no class in your class diagram. What is the best response?', options: [
      'Ignore it; the diagram is only a sketch',
      'Delete the call from the sequence diagram',
      'Treat it as a gap: decide which class owns refund (and whether payment is a separate entity) and update the class diagram',
      'Add refund() to every class'
    ], answer: 2, explain: 'Cross-checking flows against structure is the main benefit of the sequence sketch. The missing method reveals either a missing responsibility or a missing entity (Payment). Ignoring or deleting hides a requirement; adding it everywhere destroys cohesion.' },
    { q: 'You have 12 minutes for modelling in a 45-minute round. Which plan is best?', options: [
      'Draw complete UML: all attributes, getters, use-case, component and deployment diagrams',
      'Write code immediately without any diagram',
      'Draw only a database ER diagram',
      'Draw the class diagram with key members and multiplicities, sketch one sequence for the core flow, and add a state diagram only if there is a lifecycle'
    ], answer: 3, explain: 'The goal is decision-focused structure plus a check against the main flow in limited time. Full UML consumes time that belongs to code and extensibility; skipping design invites a god class; an ER diagram is a database view, not a class model.' }
  ],
  flashcards: [
    { front: 'Class box compartments and visibility symbols', back: 'Name, attributes, operations. + public, - private, # protected, ~ package.' },
    { front: 'Dependency', back: 'A uses B briefly (parameter, local variable). Dashed line with an open arrow.' },
    { front: 'Association', back: 'A holds a reference to B over time. Solid line, optional arrow for navigability, with multiplicity.' },
    { front: 'Aggregation versus composition', back: 'Both has-a. Aggregation: parts independent and shareable (hollow diamond). Composition: whole owns parts and they die with it (filled diamond).' },
    { front: 'Inheritance versus realization notation', back: 'Inheritance: solid line with hollow triangle at the parent. Realization (implements): dashed line with hollow triangle at the interface.' },
    { front: 'Multiplicity notation', back: '1 exactly one, 0..1 optional, * or 0..* many, 1..* at least one. Drives Java field types.' },
    { front: 'Noun and verb extraction in one line', back: 'Nouns become entities, value objects or attributes (prune synonyms); verbs become methods owned by the class that has the data.' },
    { front: 'Association class', back: 'A class that resolves a many-to-many relationship and carries its own data, such as Booking between User and Room.' },
    { front: 'Information expert', back: 'Assign a responsibility to the class that holds the data needed to fulfil it, producing high cohesion and low coupling.' },
    { front: 'Which UML diagrams matter for LLD interviews?', back: 'Class diagram (essential), sequence for core flows, state diagram for real lifecycles. Skip use-case, component and deployment.' },
    { front: 'Entity versus value object', back: 'Entity has identity and lifecycle (Booking). Value object is immutable and compared by value (TimeSlot, Money).' }
  ],
  resources: [
    { title: 'takeUforward: UML diagram types and choosing the right model', url: 'https://takeuforward.org/blogs/system-design/uml-diagram-types-and-choosing-the-right-model', type: 'article', author: 'takeUforward', why: 'Overview of UML diagram kinds and when each fits.', free: true },
    { title: 'takeUforward: UML class diagrams and relationships', url: 'https://takeuforward.org/blogs/system-design/uml-class-diagrams-and-relationships', type: 'article', author: 'takeUforward', why: 'Class diagram notation and the relationships between classes.', free: true },
    { title: 'takeUforward: UML sequence diagrams', url: 'https://takeuforward.org/blogs/lld/uml-sequence-diagrams-and-interaction-messages', type: 'article', author: 'takeUforward', why: 'Interaction messages between objects over time.', free: true },
    { title: 'takeUforward: UML use case diagrams', url: 'https://takeuforward.org/blogs/system-design/uml-use-case-diagrams-with-actor-and-relationship-examples', type: 'article', author: 'takeUforward', why: 'Actors and use case relationships with examples.', free: true },
    { title: 'takeUforward: UML state machine diagrams', url: 'https://takeuforward.org/blogs/system-design/uml-state-machine-diagrams-with-transition-examples', type: 'article', author: 'takeUforward', why: 'States and transitions with examples.', free: true },
    { title: 'takeUforward: UML activity diagrams', url: 'https://takeuforward.org/blogs/lld/uml-activity-diagrams-and-control-flow', type: 'article', author: 'takeUforward', why: 'Control flow modelling with activity diagrams.', free: true },
    { title: 'Refactoring.Guru: Design patterns catalogue', url: 'https://refactoring.guru/design-patterns', type: 'article', author: 'Refactoring.Guru', why: 'Class diagrams for every pattern, a good place to practise reading UML.', free: true },
    { title: 'UML Class Diagrams (overview)', url: 'https://www.uml-diagrams.org/class-diagrams-overview.html', type: 'article', author: 'uml-diagrams.org', why: 'Complete reference for class diagram notation and relationships; use it to check arrow shapes.', free: true },
    { title: 'Martin Fowler: UML Mode', url: 'https://martinfowler.com/bliki/UmlMode.html', type: 'article', author: 'Martin Fowler', why: 'Sketch versus blueprint versus programming language: how much UML is worth drawing.', free: true },
    { title: 'UML Distilled', url: 'https://martinfowler.com/books/uml.html', type: 'book', author: 'Martin Fowler', why: 'Short, pragmatic book covering the 20 percent of UML that people actually use.', free: false },
    { title: 'Mermaid diagramming syntax', url: 'https://mermaid.js.org', type: 'tool', author: 'Mermaid', why: 'Text-to-diagram tool for class, sequence and state diagrams you can keep next to code.', free: true },
  ]
});
