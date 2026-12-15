SDH.addTopic({
  id: 'lld-elevator',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Elevator System',
  subtitle: 'A bank of elevators, hall calls and cabin buttons: state pattern for each car, a pluggable dispatch strategy, and LOOK-style scheduling.',
  level: 2,
  minutes: 50,
  importance: 3,
  tags: ['lld', 'elevator', 'state-pattern', 'strategy-pattern', 'scheduling', 'java', 'concurrency'],
  prereqs: ['patterns-behavioral', 'concurrency-basics'],
  related: ['lld-parking-lot', 'lld-vending-machine', 'lld-atm', 'solid', 'lld-interview-framework', 'uml-and-modeling'],
  summary: 'Design a multi-elevator controller. Each elevator is a small state machine (idle, moving, door open) that serves a sorted set of stops using LOOK scheduling. A dispatch strategy decides which car answers a hall call. The hard parts are direction logic, assigning calls fairly, overload handling and keeping each car thread-safe while a controller thread ticks it.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "A building has several elevators serving floors 0 to N. People press a **hall button** (up or down) on a floor, and once inside press a **cabin button** for their destination. The system must decide which elevator answers each hall call, move cars floor by floor, open and close doors, refuse to move when overloaded, and never leave anyone waiting forever." },
        { t: 'p', text: "This question tests whether you can see that an elevator is a **state machine** and that choosing a car and ordering stops are two separate decisions, each deserving its own abstraction. A weak answer is a single `Elevator` class full of `if (direction == UP && ...)` branches. A strong answer has small states, a stop set that makes the scheduling rule obvious, and a dispatcher behind an interface." },
        { t: 'callout', kind: 'interview', title: 'Typical interviewer follow-ups', text: "'Which elevator do you send?', 'what if the elevator is full?', 'what if two people press at once?', 'can you make the stop order optimal?', 'how do you take an elevator out of service for maintenance?'. Prepare short, concrete answers to each; they are all in this page." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          "How many elevators and floors? Are all elevators identical and serving all floors? (Assume 2 to 8 identical cars, floors 0..N.)",
          "Are there hall buttons with direction (up/down) or one button per floor? (Assume up/down.)",
          "Is scheduling optimal or reasonable? (Assume reasonable: LOOK within a car, nearest-suitable car across cars, behind interfaces.)",
          "Weight limit and door behaviour? (Assume a capacity in kg; overload holds the door open.)",
          "Express zones, VIP keys, fire mode, destination dispatch? (Out of scope; the design should allow them as new strategies/states.)",
          "Is time simulated or real? (Design a `tick()` so the controller can run on a scheduler thread or be driven by tests.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "A hall call (floor, direction) is assigned to exactly one elevator chosen by a dispatch strategy.",
          "A cabin request (elevator, destination floor) adds a stop to that elevator.",
          "Each elevator moves one floor per tick, stops at requested floors in LOOK order, opens its door at a stop, then closes it.",
          "Passengers get on or off only while the door is open; an elevator whose load exceeds capacity keeps its door open until the load is reduced.",
          "An elevator can be taken out of service; it receives no new hall calls, but still serves the stops it has and the cabin buttons of people inside.",
          "Invalid floors are rejected."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "**Thread-safe:** passengers press buttons from many threads while a ticker thread advances cars.",
          "**Extensible:** swap dispatch algorithm, add states (maintenance, fire) without rewriting the car.",
          "**Starvation-free:** a moving car reaches every pending stop within one sweep up and down (LOOK). The exception is deliberate or physical holding: a button pressed again and again on the car\'s current floor, or an overload, keeps the doors open.",
          "**Testable:** movement is driven by `tick()`, no sleeping, no wall-clock."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'p', text: "Hardware control, door sensors, destination-dispatch panels, energy optimisation, security and floor access control, and a real-time scheduler. We also simplify hall-call direction handling: a hall call adds a stop for the floor and the car serves it on its sweep, without checking that passengers want the same direction as the sweep. Repeated presses of one hall button are also not recognised as the same call, so two cars may answer it. We call both out here and show how to refine direction handling under follow-ups." }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: nouns, verbs, relationships',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['Elevator (car)', '`class Elevator`', 'Identity (id), mutable state (floor, direction, stops, load) and invariants. Thread-safety boundary.'],
          ['Idle / moving / door open', '`interface ElevatorState` + 3 classes', 'Behaviour of `tick()` differs per state. State pattern removes the big `if` on a status field.'],
          ['Direction', '`enum Direction { UP, DOWN, IDLE }`', 'Closed set, used in logic and in hall calls.'],
          ['Stop / pending request', '`TreeSet<Integer>` inside the car', 'A sorted set makes LOOK a two-line query (`higher`, `lower`) and de-duplicates presses for free. A request object adds nothing here.'],
          ['Hall call (floor, direction)', 'method arguments to the controller', 'Immutable and short-lived; becomes a `record` if we later need queued or logged calls.'],
          ['Choose a car', '`interface DispatchStrategy`', 'Nearest, least busy, zoned, destination dispatch: varies by building.'],
          ['Controller / dispatcher', '`class ElevatorController`', 'Receives calls, asks the strategy for a car, forwards cabin requests, ticks all cars.'],
          ['Snapshot of a car', '`record ElevatorView`', 'Lets strategies read a consistent copy without touching car internals or holding locks.'],
          ['Weight / capacity', 'fields `loadKg`, `capacityKg`', 'Overload is a property check, used by the door state.']
        ], caption: 'The sorted stop set is the key insight; most of the scheduling logic disappears into it.' },
        { t: 'h', text: 'Relationships' },
        { t: 'list', ordered: false, items: [
          "`ElevatorController` **has many** `Elevator` and **uses** one `DispatchStrategy`.",
          "`Elevator` **has a** current `ElevatorState` (replaced on transitions) and **has a** sorted set of stops.",
          "`DispatchStrategy` **reads** `ElevatorView` snapshots; it never mutates a car."
        ] },
        { t: 'callout', kind: 'tip', title: 'Two decisions, two abstractions', text: "**Which car?** is a cross-car decision (dispatch strategy). **Which floor next?** is a within-car decision (LOOK over the stop set). Mixing them is the most common design error: the car should not know about other cars, and the dispatcher should not know how a car orders its stops." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'TB', caption: 'Structure: controller owns cars; each car delegates tick() to its current state.',
          nodes: [
            { id: 'ctl', label: 'ElevatorController', kind: 'service', sub: 'hallCall, cabinRequest, tick' },
            { id: 'strat', label: 'DispatchStrategy', kind: 'external', sub: 'interface' },
            { id: 'nearest', label: 'NearestCarStrategy', kind: 'service' },
            { id: 'busy', label: 'LeastBusyStrategy', kind: 'service' },
            { id: 'car', label: 'Elevator', kind: 'service', sub: 'floor, stops, load' },
            { id: 'view', label: 'ElevatorView', kind: 'db', sub: 'immutable snapshot' }
          ],
          edges: [
            { from: 'ctl', to: 'car', label: 'has-many' },
            { from: 'ctl', to: 'strat', label: 'uses' },
            { from: 'nearest', to: 'strat', label: 'implements', dashed: true },
            { from: 'busy', to: 'strat', label: 'implements', dashed: true },
            { from: 'car', to: 'view', label: 'produces' },
            { from: 'strat', to: 'view', label: 'reads' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'State pattern: transitions between car states (labels are the triggers).',
          nodes: [
            { id: 'idle', label: 'IdleState', kind: 'service' },
            { id: 'mov', label: 'MovingState', kind: 'service' },
            { id: 'door', label: 'DoorOpenState', kind: 'service' },
            { id: 'st', label: 'ElevatorState', kind: 'external', sub: 'interface step(e)' }
          ],
          edges: [
            { from: 'idle', to: 'mov', label: 'stop ahead' },
            { from: 'mov', to: 'door', label: 'arrived at stop' },
            { from: 'idle', to: 'door', label: 'stop on this floor' },
            { from: 'door', to: 'idle', label: 'door closed, not overloaded' },
            { from: 'mov', to: 'idle', label: 'no stops left' },
            { from: 'idle', to: 'st', label: 'implements', dashed: true },
            { from: 'mov', to: 'st', label: 'implements', dashed: true },
            { from: 'door', to: 'st', label: 'implements', dashed: true }
          ] }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used, and what we rejected',
      blocks: [
        { t: 'table', head: ['Pattern', 'Problem it solves HERE', 'Alternative rejected, and why'], rows: [
          ['State: `ElevatorState`', "`tick()` behaves differently when idle (pick a direction), moving (advance one floor) and door open (wait, check overload). New states (maintenance, fire recall) must not touch existing ones.", "An `enum Status` and a `switch` in `tick()` plus direction flags: one method grows with every state and every combination of flags (doorOpen && overloaded && movingUp) becomes a bug farm."],
          ['Strategy: `DispatchStrategy`', "Which car takes a hall call is a policy: nearest, least busy, zoned for express, destination dispatch. Buildings differ and the policy is the thing product experiments with.", "Hard-coding 'nearest' in the controller: swapping means editing and re-testing the controller. Subclassing the controller: couples the policy to everything else."],
          ['LOOK via sorted set (not a pattern, a data-structure choice)', "Within a car, serve stops in the current direction, reverse only when nothing is ahead. A `TreeSet` finds the next stop up or down without scanning (it is a balanced tree).", "FCFS queue of requests: the car zig-zags between floors and wastes trips. SCAN (go to the end of the building before reversing): wasted travel when no stops exist at the ends."],
          ['Immutable snapshot (`ElevatorView`)', "Strategies need car data while the car is being modified by other threads.", "Passing the live `Elevator` to strategies: forces them to know locking rules and risks reading half-updated state."],
          ['Dependency injection', 'Strategy and the cars are passed to the controller; tick is driven externally.', "Controller creating its own cars and a private thread: untestable and timing-dependent."]
        ] },
        { t: 'h', text: 'Scheduling algorithms in one table' },
        { t: 'table', head: ['Algorithm', 'Idea', 'Pros', 'Cons'], rows: [
          ['FCFS', 'Serve in arrival order', 'Fair, trivial', 'Very long trips; poor throughput'],
          ['SSTF / nearest', 'Go to the closest pending floor', 'Short average wait', 'Can starve far floors under steady load'],
          ['SCAN', 'Sweep to the top/bottom end, then reverse', 'No starvation, predictable', 'Travels to ends even if no stops there'],
          ['LOOK (used)', 'Sweep only as far as the last stop in the direction, then reverse', 'No starvation, no useless travel', 'Slightly longer wait for a request just behind the car']
        ], caption: 'Disk scheduling ideas applied to elevators. LOOK is the standard interview answer.' }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Each `Elevator` owns its lock (`synchronized` methods) and is advanced by `tick()`. States are tiny classes calling package-private helpers that are only valid inside `tick()`, which already holds the car's monitor. The controller never holds a lock while talking to a car, so there is no lock ordering to get wrong." },
        { t: 'code', lang: 'java', caption: '1. Model and state classes',
          code: `import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;

enum Direction { UP, DOWN, IDLE }

/** Immutable snapshot handed to strategies; no live references to the car. */
record ElevatorView(int id, int floor, Direction direction, int lowStop, int highStop,
                    int pending, boolean available) {}

interface ElevatorState {
    String name();
    void step(Elevator e); // always called while holding the elevator's lock
}

class IdleState implements ElevatorState {
    public String name() { return "IDLE"; }

    public void step(Elevator e) {
        if (e.openIfStopHere()) return;
        Direction d = e.chooseDirection();
        e.setDirection(d);
        if (d != Direction.IDLE) e.setState(new MovingState());
    }
}

class MovingState implements ElevatorState {
    public String name() { return "MOVING"; }

    public void step(Elevator e) {
        e.moveOneFloor();
        if (e.openIfStopHere()) return;
        e.setDirection(e.chooseDirection());
        if (e.direction() == Direction.IDLE) e.setState(new IdleState());
    }
}

class DoorOpenState implements ElevatorState {
    public String name() { return "DOOR_OPEN"; }

    public void step(Elevator e) {
        if (e.isOverloaded()) {
            System.out.println("  E" + e.id() + " overloaded, door held open");
            return;
        }
        e.setState(new IdleState()); // door closes; Idle decides where to go next
    }
}`
        },
        { t: 'code', lang: 'java', caption: '2. The elevator: sorted stops, LOOK direction logic, thread-safe API',
          code: `class Elevator {
    private final int id;
    private final int minFloor;
    private final int maxFloor;
    private final int capacityKg;
    private final TreeSet<Integer> stops = new TreeSet<>();
    private int floor;
    private Direction direction = Direction.IDLE;
    private ElevatorState state = new IdleState();
    private int loadKg;
    private boolean outOfService;

    Elevator(int id, int minFloor, int maxFloor, int startFloor, int capacityKg) {
        this.id = id;
        this.minFloor = minFloor;
        this.maxFloor = maxFloor;
        this.floor = startFloor;
        this.capacityKg = capacityKg;
    }

    // ---- public, thread-safe API ----
    /** Hall call: refused when out of service, so the controller can pick another car. */
    synchronized boolean addStop(int target) {
        requireValid(target);
        if (outOfService) return false;
        stops.add(target); // set semantics: repeated presses collapse
        return true;
    }

    /** Cabin button: always accepted, so riders in a draining car can still get out. */
    synchronized boolean addCabinStop(int target) {
        requireValid(target);
        stops.add(target);
        return true;
    }

    private void requireValid(int target) {
        if (target < minFloor || target > maxFloor) {
            throw new IllegalArgumentException("Floor out of range: " + target);
        }
    }

    synchronized void tick() { state.step(this); }

    /** Load changes only through an open door, so a closed car can never become overloaded. */
    synchronized boolean board(int kg) {
        if (!(state instanceof DoorOpenState)) return false;
        loadKg += kg;
        return true;
    }

    synchronized boolean unboard(int kg) {
        if (!(state instanceof DoorOpenState)) return false;
        loadKg = Math.max(0, loadKg - kg);
        return true;
    }
    synchronized void setOutOfService(boolean value) { outOfService = value; }

    synchronized ElevatorView view() {
        int low = stops.isEmpty() ? floor : stops.first();
        int high = stops.isEmpty() ? floor : stops.last();
        return new ElevatorView(id, floor, direction, low, high, stops.size(), !outOfService);
    }

    @Override
    public synchronized String toString() {
        return "E" + id + "@" + floor + " " + state.name() + " " + direction + " stops=" + stops;
    }

    int id() { return id; } // final field: safe to read without the lock

    // ---- helpers for states: valid only while tick() holds the lock ----
    Direction direction() { return direction; }
    void setDirection(Direction d) { direction = d; }
    void setState(ElevatorState s) { state = s; }
    boolean isOverloaded() { return loadKg > capacityKg; }

    void moveOneFloor() {
        floor += (direction == Direction.UP) ? 1 : -1;
    }

    boolean openIfStopHere() {
        if (stops.remove(floor)) {
            state = new DoorOpenState();
            return true;
        }
        return false;
    }

    /** LOOK: keep going while stops exist ahead, reverse only when nothing is ahead. */
    Direction chooseDirection() {
        Integer up = stops.higher(floor);
        Integer down = stops.lower(floor);
        if (up == null && down == null) return Direction.IDLE;
        if (direction == Direction.UP && up != null) return Direction.UP;
        if (direction == Direction.DOWN && down != null) return Direction.DOWN;
        if (up == null) return Direction.DOWN;
        if (down == null) return Direction.UP;
        return (up - floor <= floor - down) ? Direction.UP : Direction.DOWN; // idle: nearest first
    }
}`
        },
        { t: 'code', lang: 'java', caption: '3. Dispatch strategies and the controller',
          code: `interface DispatchStrategy {
    /** Returns the best available car, or null if none. */
    Elevator select(List<Elevator> elevators, int floor, Direction wanted);
}

class NearestCarStrategy implements DispatchStrategy {
    @Override
    public Elevator select(List<Elevator> elevators, int floor, Direction wanted) {
        Elevator best = null;
        int bestCost = Integer.MAX_VALUE;
        for (Elevator e : elevators) {
            ElevatorView v = e.view();
            if (!v.available()) continue;
            int cost = cost(v, floor, wanted);
            if (cost < bestCost) {
                bestCost = cost;
                best = e;
            }
        }
        return best;
    }

    static int cost(ElevatorView v, int floor, Direction wanted) {
        int distance = Math.abs(v.floor() - floor);
        if (v.direction() == Direction.IDLE) return distance;
        boolean onTheWay = (v.direction() == Direction.UP && floor >= v.floor() && wanted != Direction.DOWN)
                || (v.direction() == Direction.DOWN && floor <= v.floor() && wanted != Direction.UP);
        if (onTheWay) return distance;
        // Must finish its sweep, then come back: distance to the far end plus the way back.
        int farEnd = v.direction() == Direction.UP ? v.highStop() : v.lowStop();
        return Math.abs(farEnd - v.floor()) + Math.abs(farEnd - floor);
    }
}

class LeastBusyStrategy implements DispatchStrategy {
    @Override
    public Elevator select(List<Elevator> elevators, int floor, Direction wanted) {
        Elevator best = null;
        int fewest = Integer.MAX_VALUE;
        for (Elevator e : elevators) {
            ElevatorView v = e.view();
            if (v.available() && v.pending() < fewest) {
                fewest = v.pending();
                best = e;
            }
        }
        return best;
    }
}

class ElevatorController {
    private final List<Elevator> elevators;
    private final DispatchStrategy strategy;

    ElevatorController(List<Elevator> elevators, DispatchStrategy strategy) {
        this.elevators = new ArrayList<>(elevators);
        this.strategy = strategy;
    }

    /** No controller lock is held while calling a car, so cars cannot deadlock each other. */
    boolean hallCall(int floor, Direction wanted) {
        for (int attempt = 0; attempt < elevators.size(); attempt++) {
            Elevator e = strategy.select(elevators, floor, wanted);
            if (e == null) return false;
            if (e.addStop(floor)) return true; // false if it went out of service meanwhile: re-select
        }
        return false;
    }

    boolean cabinRequest(int elevatorId, int floor) {
        for (Elevator e : elevators) {
            if (e.id() == elevatorId) return e.addCabinStop(floor); // id is final
        }
        throw new IllegalArgumentException("No such elevator: " + elevatorId);
    }

    void tick() {
        for (Elevator e : elevators) e.tick();
    }

    void print(String label) {
        StringBuilder sb = new StringBuilder(label).append(": ");
        for (Elevator e : elevators) sb.append(e).append(" | ");
        System.out.println(sb);
    }
}`
        },
        { t: 'code', lang: 'java', caption: '4. Driver (expected output in the comment)',
          code: `public class Main {
    public static void main(String[] args) {
        Elevator e1 = new Elevator(1, 0, 10, 0, 600);
        Elevator e2 = new Elevator(2, 0, 10, 8, 600);
        ElevatorController ctl = new ElevatorController(List.of(e1, e2), new NearestCarStrategy());

        System.out.println("hall 3 UP -> " + ctl.hallCall(3, Direction.UP));
        System.out.println("hall 7 DOWN -> " + ctl.hallCall(7, Direction.DOWN));
        ctl.print("t0");
        for (int t = 1; t <= 4; t++) { ctl.tick(); ctl.print("t" + t); }

        // E1 is now at floor 3 with doors open: a passenger boards and presses 9.
        e1.board(700);                    // over the 600 kg limit
        ctl.cabinRequest(1, 9);
        ctl.tick(); ctl.print("overload");
        e1.unboard(150);                  // someone steps out
        for (int t = 0; t < 8; t++) ctl.tick();
        ctl.print("later");
    }
}

/* Expected output:
hall 3 UP -> true
hall 7 DOWN -> true
t0: E1@0 IDLE IDLE stops=[3] | E2@8 IDLE IDLE stops=[7] |
t1: E1@0 MOVING UP stops=[3] | E2@8 MOVING DOWN stops=[7] |
t2: E1@1 MOVING UP stops=[3] | E2@7 DOOR_OPEN DOWN stops=[] |
t3: E1@2 MOVING UP stops=[3] | E2@7 IDLE DOWN stops=[] |
t4: E1@3 DOOR_OPEN UP stops=[] | E2@7 IDLE IDLE stops=[] |
  E1 overloaded, door held open
overload: E1@3 DOOR_OPEN UP stops=[9] | E2@7 IDLE IDLE stops=[] |
later: E1@9 DOOR_OPEN UP stops=[] | E2@7 IDLE IDLE stops=[] |
*/`
        },
        { t: 'callout', kind: 'note', title: 'tick() and real time', text: "In production a `ScheduledExecutorService` calls `controller.tick()` once per simulated second (or each elevator has its own thread and tick period). The design is identical, and tests call `tick()` directly." }
      ]
    },
    {
      id: 'flows',
      title: 'Key flows',
      blocks: [
        { t: 'sequence', caption: 'Hall call: strategy picks a car, the car records a stop, ticks do the rest.',
          actors: [
            { id: 'p', label: 'Passenger' },
            { id: 'ctl', label: 'Controller' },
            { id: 'ds', label: 'DispatchStrategy' },
            { id: 'car', label: 'Elevator' }
          ],
          steps: [
            { from: 'p', to: 'ctl', text: 'hallCall(floor 3, UP)' },
            { from: 'ctl', to: 'ds', text: 'select(elevators, 3, UP)' },
            { from: 'ds', to: 'car', text: 'view() for each car', note: 'synchronized snapshot, lock released immediately' },
            { from: 'ds', to: 'ctl', text: 'best car (min cost)', dashed: true },
            { from: 'ctl', to: 'car', text: 'addStop(3)' },
            { from: 'car', to: 'ctl', text: 'true (false if out of service: re-select)', dashed: true },
            { from: 'ctl', to: 'p', text: 'accepted', dashed: true }
          ] },
        { t: 'sequence', caption: 'One car over ticks: from idle to arrival, door and next stop.',
          actors: [
            { id: 'sch', label: 'Ticker' },
            { id: 'car', label: 'Elevator' },
            { id: 'st', label: 'Current state' }
          ],
          steps: [
            { from: 'sch', to: 'car', text: 'tick()' },
            { from: 'car', to: 'st', text: 'IdleState.step: chooseDirection -> UP', note: 'sets MovingState' },
            { from: 'sch', to: 'car', text: 'tick()' },
            { from: 'car', to: 'st', text: 'MovingState.step: moveOneFloor' },
            { from: 'st', to: 'car', text: 'floor reached a stop? remove it, DoorOpenState', dashed: true },
            { from: 'sch', to: 'car', text: 'tick()' },
            { from: 'car', to: 'st', text: 'DoorOpenState.step: overloaded? hold : IdleState' },
            { from: 'sch', to: 'car', text: 'tick()' },
            { from: 'car', to: 'st', text: 'IdleState.step: next stop ahead or reverse or idle' }
          ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility: how do we add...?',
      blocks: [
        { t: 'table', head: ['Requirement', 'What changes', 'What stays untouched'], rows: [
          ['Another dispatch algorithm (zoned, express)', "New class implementing `DispatchStrategy`; wire it in `main`.", '`Elevator`, states, controller'],
          ['Maintenance / fire-recall mode', "New `ElevatorState` (`FireRecallState`: clears stops, adds ground floor, ignores new stops). Switch to it through a new `synchronized` method on `Elevator` (`setState` itself must only run under the car lock), and make `addStop` refuse while in that state.", 'Other states, strategies'],
          ['Hall call direction awareness (only pick up passengers going the same way)', "Track `upStops` and `downStops` sets in the car (or a `Stop(floor, direction)` record) and have `chooseDirection` consult the matching set.", 'Controller and strategy contracts'],
          ['Different car capacities and speeds', "Constructor parameters; add the speed to `ElevatorView` so the cost function can use it.", 'Everything else'],
          ['VIP/express floors', "A strategy that only considers cars whose `serves(floor)` is true, plus a per-car floor predicate.", 'LOOK logic'],
          ['Metrics and logging', "Observer on state transitions: `setState` publishes an event to listeners.", 'State classes']
        ], caption: 'New behaviour arrives as new classes; existing ones change only where noted.' },
        { t: 'p', text: "This is the Open/Closed principle ([[solid]]) in practice: a new state or strategy is added by writing a class, not by editing a `switch`. The one honest cost is that states reach into `Elevator` helpers; if that bothers you, pass a narrow `CarControls` interface instead of the whole elevator, which also helps mocking." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races in this design',
      blocks: [
        { t: 'p', text: "Three kinds of thread touch the system: **passenger threads** pressing buttons (many at once), **ticker threads** moving cars, and an **admin thread** toggling service state. See [[concurrency-basics]] for the vocabulary." },
        { t: 'table', head: ['Race', 'How it happens', 'Fix'], rows: [
          ['Corrupted stop set', "Passenger thread calls `stops.add` while the ticker reads or removes. `TreeSet` is not synchronized, so concurrent modification can lose updates or corrupt the tree, and an iteration (such as `toString`) may throw `ConcurrentModificationException`.", "Every public method of `Elevator` is `synchronized` on the car. One lock per car guards stops, floor, direction and state together, which keeps the invariant 'direction matches stops' intact."],
          ['Stale dispatch decision', "Strategy reads car A as the nearest, then A moves or goes out of service before `addStop`.", "Accept staleness: the decision is advisory. `addStop` returns false for an out-of-service car and the controller re-selects. A suboptimal choice is correct, never corrupt."],
          ['Two simultaneous calls pick the same idle car', "Both strategy calls see car A idle at distance 2 and both assign it.", "Harmless for safety; only the balance suffers. Adding `pending` to the cost helps sequential calls, but truly simultaneous ones can still read the same snapshot; to prevent that, serialise dispatch with one controller-level lock around select plus addStop."],
          ['Deadlock between cars', "A controller method locks car A then car B (for a transfer or rebalance) while another does B then A.", "Never hold two car locks. The controller calls one car at a time and snapshots via `view()` which releases the lock immediately. If rebalancing is needed, take locks in id order."],
          ['Board/unboard vs door state', "Passengers board while the ticker decides to close the door.", "`board` and `tick` share the car lock, and `board` succeeds only while the door is open. Either the load is added before the door check, which then holds the door, or the door has closed and boarding is refused."],
          ['Lost tick or double tick', "Two ticker threads advance the same car.", "Exactly one ticker per car by construction (single scheduler), and `tick` is synchronized so even a mistake cannot interleave steps."]
        ] },
        { t: 'compare', title: 'Locking models for the controller', items: [
          { name: 'Per-car lock (this design)', pros: ['Cars progress independently', 'Simple reasoning: one lock, one car'], cons: ['Cross-car decisions use snapshots, so they can be stale'], useWhen: 'default' },
          { name: 'Single global lock', pros: ['Perfectly consistent dispatch decisions'], cons: ['All cars and all buttons serialise', 'A slow listener inside the lock stalls the building'], useWhen: 'tiny prototypes' },
          { name: 'Event loop / actor per car', pros: ['No locks at all: requests are messages in the car\'s queue', 'Natural fit for ticking'], cons: ['Asynchronous results; harder to unit-test synchronously', 'More plumbing'], useWhen: 'when you also need to push events to UIs or a distributed system' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Say this out loud', text: "'A TreeSet is not thread-safe, so each car owns one monitor guarding all its mutable state. Dispatch uses immutable snapshots and tolerates staleness, because a slightly wrong choice is cheap but a corrupted stop set is a stuck elevator.'" }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions interviewers ask',
      blocks: [
        { t: 'h', text: '1. How do you honour the up/down on the hall button?' },
        { t: 'p', text: "Replace the single stop set with two sets, `upStops` and `downStops`, plus the cabin destinations. A car sweeping UP serves cabin stops and `upStops` above it, goes to the highest stop of either set, and then sweeps DOWN serving `downStops`. A hall call UP on floor 3 when the car is moving DOWN past 3 goes into `upStops` and is served on the next upward sweep. The cost function in the dispatcher already prefers cars whose direction matches." },
        { t: 'h', text: '2. Can you guarantee no starvation?' },
        { t: 'p', text: "LOOK bounds the travel before a stop is served by one sweep up and down, because the car only reverses when nothing is ahead. The one hole in this code is a button pressed repeatedly on the current floor, which reopens the doors before the car can leave, like a door-open button; a real car would add a maximum dwell time. Nearest-first (SSTF) can starve a distant floor under constant nearby traffic, which is why the within-car rule is LOOK even though the dispatcher uses distance." },
        { t: 'h', text: '3. What if all elevators are busy or out of service?' },
        { t: 'p', text: "`hallCall` returns false only when no car is available. The code stops there; an extension would keep an unassigned queue and retry it on every tick; once any car becomes available the call is assigned. The UI shows the call as pending. The caller must never drop the request silently." },
        { t: 'h', text: '4. How would you add destination dispatch (passengers type their floor before boarding)?' },
        { t: 'p', text: "The controller receives (from, to) pairs and a strategy groups passengers with similar destinations into the same car, choosing the car that minimises total stops. The car API can stay the same (addStop(from), then addCabinStop(to) after boarding), but `DispatchStrategy.select` must now receive the destination, so its signature and the controller change too." },
        { t: 'h', text: '5. Now make it distributed / a fleet of buildings.' },
        { t: 'p', text: "Each building runs its own controller because latency and safety demand local control; a central service collects telemetry (events from state transitions published through a queue, see [[message-queues]]) for dashboards, predictive maintenance and traffic analytics. If a building has several controller processes for HA, use leader election so exactly one ticks the cars, and persist the stop sets so a failover resumes where it stopped." },
        { t: 'h', text: '6. How do you test it?' },
        { t: 'p', text: "Drive `tick()` manually and assert on `toString()` or snapshots. Cases: a request on the current floor opens the door immediately; direction reverses only when nothing is ahead; overload holds the door; an out-of-service car receives nothing; a 200-thread stress test of `hallCall` while ticking never throws and ends with every requested floor served." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong SDE-2'], rows: [
          ['Modelling', "One Elevator class with status strings and nested ifs.", 'State pattern for car behaviour; dispatch as a strategy; sorted set for stops; snapshot views.'],
          ['Algorithms', "'Go to the nearest request' with no discussion.", 'Names FCFS/SSTF/SCAN/LOOK, picks LOOK and justifies it, explains starvation.'],
          ['Edge cases', 'Happy path.', 'Invalid floors, duplicate presses, request on current floor, overload, out-of-service, no available car.'],
          ['Concurrency', "'Make methods synchronized'.", 'One lock per car, no cross-car locking, snapshots for dispatch, staleness argument, alternative of actors.'],
          ['Extensibility', 'Struggles with hall direction or fire mode.', 'Shows the exact new class or set for each follow-up and ties to Open/Closed.'],
          ['Testability', 'Uses Thread.sleep.', 'tick() driven by tests; states small enough to unit test individually.']
        ] },
        { t: 'callout', kind: 'sde2', title: 'One-minute close', text: "'The controller is a thin router. A dispatch strategy picks a car using immutable snapshots; each car keeps a sorted set of stops and serves them with LOOK through a tiny state machine of idle, moving and door open. Each car has its own lock; stale dispatch decisions are harmless. New modes are new states, new policies are new strategies.'" }
      ]
    }
  ],
  takeaways: [
    "An elevator is a state machine: model idle, moving and door-open as State classes so tick() has no giant switch.",
    "Separate 'which car?' (a DispatchStrategy using snapshots) from 'which floor next?' (LOOK over a sorted stop set).",
    "A TreeSet of stops makes LOOK trivial (`higher`/`lower`) and collapses duplicate presses.",
    "LOOK avoids starvation and useless trips to the building ends; SSTF can starve far floors; FCFS wastes travel.",
    "Guard each car with its own lock, never hold two car locks, and let dispatch decisions be stale but harmless.",
    "Overload is just a door-state rule: while load exceeds capacity, stay open.",
    "Drive movement by tick() so tests need no sleeping and production uses a scheduler."
  ],
  interviewQuestions: [
    { q: 'Design an elevator system with multiple elevators. How do you decide which elevator serves a hall call?', level: 'SDE-2', hint: 'Dispatch strategy with a cost function; separate it from per-car ordering.',
      answer: ['Put selection behind DispatchStrategy; nearest-car cost = distance when idle or on the way, else sweep end plus return.', 'Strategy reads immutable snapshots, never mutates cars.', 'Within a car, LOOK over a sorted stop set decides order.', 'Mention alternatives: least busy, zoned, destination dispatch.'] },
    { q: 'Why is the State pattern a good fit for the elevator?', level: 'SDE-2', hint: 'Behaviour of tick() depends on what the car is doing.',
      answer: ['Idle chooses direction, moving advances a floor, door-open waits and checks overload.', 'Each state is a small class; adding fire or maintenance mode adds a class.', 'Avoids a status enum and a switch with flag combinations.', 'Transitions are explicit and testable.'] },
    { q: 'Two people press buttons at the same time on different threads. What can go wrong and how do you fix it?', level: 'SDE-2', hint: 'TreeSet is not thread-safe; per-car lock.',
      answer: ['Concurrent add and iteration corrupts the TreeSet or throws.', 'Make Elevator methods synchronized on a per-car monitor.', 'Dispatch uses snapshots; a stale choice is acceptable and addStop returns false if the car is out of service, triggering re-selection.', 'Never hold two car locks to avoid deadlock.'] },
    { q: 'Compare SCAN and LOOK, and explain why FCFS is a poor choice.', level: 'SDE-2', hint: 'Disk scheduling analogy.',
      answer: ['SCAN sweeps to the end of the building before reversing; LOOK reverses at the last stop in that direction.', 'LOOK saves wasted travel with identical starvation guarantees.', 'FCFS zig-zags: serving requests in arrival order ignores geometry.', 'SSTF has short waits but can starve distant floors.'] },
    { q: 'How would you honour hall button direction?', level: 'SDE-2', hint: 'Separate up and down stop sets.',
      answer: ['Keep upStops and downStops plus cabin destinations.', 'Sweep UP serves cabin stops and upStops; reverse at the highest; sweep DOWN serves downStops.', 'Dispatcher cost prefers cars whose direction matches the call.', 'Only the car internals and cost function change.'] }
  ],
  quiz: [
    { q: 'A car is going UP, currently at floor 4, with stops {2, 7}. Under LOOK, what does it do next?',
      options: ['Go down to 2 because it is closer in count of floors', 'Continue up to 7, then reverse to 2', 'Stop immediately and re-plan', 'Go to the top floor first (SCAN), then come back'], answer: 1,
      explain: 'LOOK keeps its direction while any stop exists ahead (7), then reverses. Going to 2 first is nearest-first and can starve. Going to the top floor is SCAN, which wastes travel when no stops exist there.' },
    { q: 'Why does the dispatcher receive ElevatorView snapshots rather than Elevator objects?',
      options: ['Snapshots are faster to allocate', 'Records cannot be mutated by the garbage collector', 'To make Elevator immutable', 'Strategies would otherwise need to know the car locking rules and could read half-updated state'], answer: 3,
      explain: 'A snapshot is read under the car lock once, then used lock-free. Passing the live car spreads synchronization knowledge into every strategy and invites inconsistent reads. Speed and immutability of the car are not the reasons.' },
    { q: 'Which design choice most directly allows adding a fire-recall mode without editing existing movement code?',
      options: ['A new ElevatorState class plus a way to switch to it', 'Adding a boolean fireMode to Elevator checked in tick()', 'Subclassing ElevatorController', 'A second TreeSet'], answer: 0,
      explain: 'State classes are closed to modification and open to extension: a new state is a new class. A boolean flag adds another branch to every method that must consider it. Subclassing the controller or adding a set does not change per-car behaviour.' },
    { q: 'Two threads call hallCall simultaneously and both pick idle car A. What is the correct view?',
      options: ['A data race that corrupts the car', 'A deadlock', 'Fine for correctness since addStop is synchronized and stops are a set; only balance may suffer', 'The second call must be rejected'], answer: 2,
      explain: 'Each addStop takes the car lock and the set de-duplicates. The only impact is both calls going to A rather than splitting load; including pending count in the cost mitigates that. Nothing deadlocks and nothing needs rejecting.' },
    { q: 'A controller method needs to look at car A and car B together and it locks A then B. Another path locks B then A. What is the risk, and the fix?',
      options: ['Starvation; use LOOK', 'Deadlock; avoid holding two car locks or always lock in id order', 'Lost update; use volatile', 'Nothing, locks are reentrant'], answer: 1,
      explain: 'Opposite lock orders on two monitors is the classic deadlock. Reentrancy only helps the same thread re-acquire the same lock. The design avoids it by taking one lock at a time through snapshots.' },
    { q: 'The car is at its stop with the door open and 700 kg of passengers in a 600 kg elevator. What should the door state do on tick()?',
      options: ['Close and move anyway, then alarm', 'Remove the extra passengers automatically', 'Stay open and signal overload until the load is within capacity', 'Move to the nearest floor'], answer: 2,
      explain: 'Safety rule: never move while overloaded. The state keeps the door open, and normal flow resumes once someone unboards. Auto-removal is not something software can do, and moving defeats the safety purpose.' }
  ],
  flashcards: [
    { front: 'Why model an elevator with the State pattern?', back: 'tick() behaves differently when idle, moving and door open. Each state is a class, so adding modes (fire, maintenance) means adding a class instead of editing a switch.' },
    { front: 'What is LOOK scheduling?', back: 'Keep moving in the current direction while stops exist ahead; reverse only when none remain. Like SCAN but without travelling to the building end.' },
    { front: 'Why store stops in a TreeSet?', back: 'higher() and lower() give the next stop each way in O(log n), and set semantics collapse duplicate presses.' },
    { front: 'Which two decisions does an elevator controller separate?', back: 'Which car answers a call (DispatchStrategy across cars) and which floor a car visits next (LOOK inside a car).' },
    { front: 'Why does dispatch use ElevatorView snapshots?', back: 'They avoid leaking lock rules and half-updated reads; a stale decision is harmless because addStop re-validates.' },
    { front: 'How is deadlock avoided between cars?', back: 'Never hold two car locks at once; the controller calls one car at a time and snapshots release the lock immediately.' },
    { front: 'What does the door state do on overload?', back: 'Stays open and skips the transition to Idle until load is within capacity.' },
    { front: 'Why drive the system with tick()?', back: 'Deterministic tests and a single place to plug a scheduler; no Thread.sleep in logic.' }
  ],
  resources: [
    { title: 'State pattern (Refactoring Guru)', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring Guru', why: 'Canonical explanation of the pattern used for the car states and why it beats a status switch.', free: true },
    { title: 'Elevator algorithm (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Elevator_algorithm', type: 'article', author: 'Wikipedia', why: 'The SCAN/LOOK idea in its original disk-scheduling setting, with the starvation reasoning.', free: true },
    { title: 'Java synchronized and intrinsic locks (Oracle tutorial)', url: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/syncmeth.html', type: 'docs', author: 'Oracle', why: 'How synchronized methods give each elevator a monitor guarding its mutable state.', free: true }
  ],
  viz: [],
  sources: [
    { title: 'Java SE 17 API: TreeSet', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/TreeSet.html', supports: 'TreeSet is not synchronized, its iterators are fail-fast on a best-effort basis, add/remove/contains are log(n), and higher/lower return null when nothing is found.' },
    { title: 'Oracle Java Tutorials: Synchronized Methods', url: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/syncmeth.html', supports: 'Synchronized methods on one object do not interleave and establish happens-before, which is why one lock per car is enough.' },
    { title: 'Java Language Specification 17, chapter 17 (Threads and Locks)', url: 'https://docs.oracle.com/javase/specs/jls/se17/html/jls-17.html', supports: 'Monitor semantics, final-field safety, and that the language does not prevent deadlock between locks taken in opposite orders.' }
  ],
  checked: '2026-12-13'
});
