SDH.addTopic({
  id: 'lld-music-player',
  track: 'lld',
  kind: 'lld-problem',
  title: 'LLD: Music Player (Spotify-style)',
  subtitle: 'A queue that holds a play order, a shuffle that visits every song once, a player modelled as states, and an offline store with two kinds of storage.',
  level: 2,
  minutes: 50,
  importance: 2,
  tags: ['lld', 'music-player', 'state-pattern', 'strategy-pattern', 'observer', 'shuffle', 'fisher-yates', 'lru', 'thread-safety', 'java'],
  prereqs: ['oop-principles', 'lld-interview-framework', 'patterns-behavioral'],
  related: ['lld-lru-cache', 'lld-notification', 'concurrency-basics', 'solid', 'cdn', 'search-engines', 'cs-youtube-netflix', 'lld-rate-limiter'],
  summary: 'Design the class model of a music player: catalogue (songs, albums, artists, playlists), a play queue with sequential and shuffled orders, repeat modes, play/pause/next/previous as a state machine, search, a per-user library with recently played, and offline downloads with cache eviction. Shuffle is a Fisher-Yates permutation walked with a cursor, state is the State pattern, order is a Strategy, and the UI is fed by an Observer.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "You are asked: **design a music player** in the style of a streaming app. Users browse and search songs, build playlists, press play, skip forward and back, shuffle, repeat, and keep listening on a train with no signal. The prompt is deliberately wide. The interview is about choosing a small core and building it cleanly: a player that is correct under every combination of shuffle, repeat and skip, a design where adding a new playback behaviour does not mean rewriting the player, and a clear line between what the client class model owns and what a server owns." },
        { t: 'p', text: "There are two prompts in this family. The **LLD** version, this topic, asks for classes, interfaces, patterns and a thread-safe core. The **HLD** version ([[cs-youtube-netflix]] for the streaming side, [[cdn]] for delivering audio, [[search-engines]] for catalogue search) asks how millions of users stream from a catalogue of tens of millions of tracks. A strong LLD answer says where the seam is, which the last follow-up below makes explicit." },
        { t: 'callout', kind: 'interview', title: 'What is being scored', text: "Three things. First, the shuffle: do you know why picking a random song each time repeats songs, and can you write a Fisher-Yates permutation? Second, whether the player's behaviour is a small state machine rather than a pile of booleans (`isPlaying`, `isPaused`, `isStopped`). Third, whether new behaviour (a new shuffle, a new notification, offline mode) is added by writing a new class instead of editing `Player`." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and clarifying questions',
      blocks: [
        { t: 'h', text: 'Clarifying questions to ask' },
        { t: 'list', ordered: false, items: [
          "What is the unit of playback: a single song, an album, a playlist, search results? (Anything that can become a list of songs; the queue holds a snapshot of songs.)",
          "Shuffle: truly random, or never repeat a song until every song has played once? (Assume the second: a pass visits every song exactly once.)",
          "Repeat modes? (Off, repeat one, repeat all.) Does 'next' skip a repeat-one song? (Yes; repeat one applies only when a track ends by itself.)",
          "What does 'previous' do in the middle of a song? (Restarting the song is common behaviour; the audio position belongs to the audio engine, so we model it as an extension.)",
          "Search: by title, artist, album? Prefix matching? Ranking? (Title, artist and album with prefix matching; ranking and typo tolerance belong to the search service.)",
          "Per user: library of liked songs, playlists, recently played? (Yes.)",
          "Offline: which songs, how much space, who decides what to evict? (Explicit downloads are kept until the user removes them; streamed songs are cached and evicted least-recently-used.)",
          "One device or several? Is the catalogue local or on a server? (One client with a pluggable catalogue service; multi-device sync is the HLD.)"
        ] },
        { t: 'h', text: 'Functional requirements' },
        { t: 'list', ordered: true, items: [
          "Model songs, albums, artists, playlists, and a per-user library (likes, playlists, recently played).",
          "Search the catalogue by title, artist and album.",
          "Player operations: play a list from a position, play, pause, stop, next, previous, add to queue, play next.",
          "Shuffle on and off at any time without interrupting the current song; during a shuffled pass no song repeats.",
          "Repeat off, repeat one, repeat all.",
          "Notify interested parties (UI, library, analytics) when the track, state or queue changes.",
          "Offline: download songs explicitly, cache streamed ones, play only what is available when offline."
        ] },
        { t: 'h', text: 'Non-functional requirements' },
        { t: 'list', ordered: false, items: [
          "Responsive: skip must feel instant; no work proportional to the catalogue size on the hot path.",
          "Thread-safe: the UI thread, the audio callback thread and background download threads all touch the player.",
          "Extensible: new playback orders and new subscribers must not modify existing classes.",
          "Testable: the audio device is an interface with a fake; shuffle takes an injected random source."
        ] },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: ["Audio decoding and buffering, crossfade and gapless playback, DRM, lyrics, social features, recommendations, and multi-device handoff. Mentioned only where the boundary matters."] }
      ]
    },
    {
      id: 'entities',
      title: 'Entities: from nouns and verbs to classes',
      blocks: [
        { t: 'table', head: ['Noun / verb', 'Becomes', 'Why'], rows: [
          ['song, artist', '`Song`, `Artist` records', 'Immutable values with identity by id. Safe to share between threads and to keep in queues, caches and sets.'],
          ['album', '`Album` record', 'A titled group of tracks by one artist. Mostly a browsing unit; playback only needs its songs.'],
          ['playlist', '`Playlist`', 'Mutable, user-owned ordered list. Starting playback takes a **snapshot** so later edits do not change a running queue.'],
          ['queue', '`PlayQueue`', 'The songs to play, a play order (a permutation of indexes) and a cursor. Next and previous are cursor moves.'],
          ['shuffle, in order', '`PlaybackOrder` with `SequentialOrder`, `ShuffleOrder`', 'Strategy: how to turn n songs into an order.'],
          ['repeat off/one/all', '`RepeatMode` enum', 'Small closed set of behaviours handled in one place, `PlayQueue.next`.'],
          ['play, pause, stop', '`Player` and `PlayerState`', 'State pattern: what a command does depends on the current state.'],
          ['speaker', '`AudioEngine`', 'Interface to the platform audio; a fake records calls in tests.'],
          ['notify the UI', '`PlayerListener`', 'Observer for track, state and queue changes.'],
          ['library, recently played', '`UserLibrary`', 'Likes, playlists, bounded recently-played list; it listens to the player.'],
          ['search', '`CatalogService`, `InMemoryCatalog`', 'The interface is the seam to the server; the in-memory index is one implementation.'],
          ['downloads, cache', '`OfflineStore`', 'Pinned downloads plus an LRU cache within one byte budget.']
        ], caption: 'Entities and the reason each exists.' },
        { t: 'p', text: "Two decisions worth stating early. First, **the queue is a snapshot, not a view of the playlist**: users expect edits to a playlist not to shuffle the song under their ears. Second, **the queue stores the play order separately from the songs**: that is what makes shuffle on and off, previous, and play-next all simple cursor and list operations." }
      ]
    },
    {
      id: 'class-diagram',
      title: 'Class diagram',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'The player owns a queue and a state; everything else is injected behind an interface.', nodes: [
          { id: 'ui', label: 'UI / app', kind: 'client' },
          { id: 'pl', label: 'Player', kind: 'service', sub: 'state + commands' },
          { id: 'st', label: 'PlayerState', kind: 'service', sub: 'STOPPED / PLAYING / PAUSED' },
          { id: 'q', label: 'PlayQueue', kind: 'service', sub: 'items + order + cursor' },
          { id: 'po', label: 'PlaybackOrder', kind: 'service', sub: 'Sequential / Shuffle' },
          { id: 'ae', label: 'AudioEngine', kind: 'external' },
          { id: 'ls', label: 'PlayerListener', kind: 'queue', sub: 'UI, library, analytics' },
          { id: 'cat', label: 'CatalogService', kind: 'search', sub: 'local index or server' },
          { id: 'off', label: 'OfflineStore', kind: 'storage', sub: 'pinned + LRU cache' }
        ], edges: [
          { from: 'ui', to: 'pl', label: 'commands' },
          { from: 'pl', to: 'st', label: 'delegates play/pause/stop' },
          { from: 'pl', to: 'q', label: 'next / previous' },
          { from: 'q', to: 'po', label: 'builds order' },
          { from: 'pl', to: 'ae', label: 'play(song)' },
          { from: 'pl', to: 'ls', label: 'publishes events' },
          { from: 'ui', to: 'cat', label: 'search(query)' },
          { from: 'pl', to: 'off', label: 'playable? (offline)', dashed: true }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'The user-data side: a library listens to the player and owns playlists and recents.', nodes: [
          { id: 'u', label: 'User', kind: 'user' },
          { id: 'lib', label: 'UserLibrary', kind: 'service', sub: 'likes, recents' },
          { id: 'pls', label: 'Playlist', kind: 'storage', sub: 'songs, snapshot()' },
          { id: 'sg', label: 'Song', kind: 'storage', sub: 'record' },
          { id: 'pl2', label: 'Player', kind: 'service' }
        ], edges: [
          { from: 'u', to: 'lib', label: 'owns' },
          { from: 'lib', to: 'pls', label: 'has many' },
          { from: 'pls', to: 'sg', label: 'contains' },
          { from: 'pl2', to: 'lib', label: 'onTrackChanged', dashed: true }
        ] },
        { t: 'p', text: "`Player` depends on three abstractions (`AudioEngine`, `PlaybackOrder`, `PlayerListener`) and on the concrete `PlayQueue` it owns. It does not know how search works, where songs live, or who is listening. `UserLibrary` implements `PlayerListener`, so recently played is maintained without a single line about it in `Player`." }
      ]
    },
    {
      id: 'design-patterns-used',
      title: 'Design patterns used',
      blocks: [
        { t: 'table', head: ['Pattern', 'Where', 'Problem it solves here', 'Rejected alternative'], rows: [
          ['State ([[patterns-behavioral]])', '`PlayerState` with `STOPPED`, `PLAYING`, `PAUSED`', 'The same command (`play`, `pause`) does different things per state: pause while paused is a no-op, play while stopped starts the current song, play while paused resumes. [The State pattern](https://refactoring.guru/design-patterns/state) lets an object change behaviour as its internal state changes.', 'Booleans `isPlaying`, `isPaused` with nested ifs; they admit impossible combinations such as playing and paused.'],
          ['Strategy', '`PlaybackOrder`: `SequentialOrder`, `ShuffleOrder`', 'The way an order is built varies; the queue only needs a permutation. New orders (weighted, artist-spread, by popularity) are new classes.', 'A `shuffle` flag with the shuffle code inside the queue.'],
          ['Observer', '`PlayerListener`', 'UI, recently-played, analytics and a lock-screen widget all react to the same events and none of them belongs in the player.', 'The player calling `ui.refresh()`, `library.record()` and `analytics.log()` directly.'],
          ['Adapter / boundary interface', '`AudioEngine`, `CatalogService`', 'Hide the platform and the network behind interfaces so the model runs in a unit test.', 'Calling the platform audio API from `Player`.'],
          ['Value objects', '`Song`, `Artist`, `Album` records', 'Immutable and hashable, so safe in sets, caches and across threads.', 'Mutable entities with setters shared by every list.']
        ], caption: 'Patterns, with the rejected alternative.' },
        { t: 'callout', kind: 'tip', title: 'State here versus state in a circuit breaker', text: "These states hold no data of their own: the song, queue and engine live in `Player`, so three enum constants with an abstract method each are enough. In [[lld-circuit-breaker]] each state owns counters and is a separate object created per transition. Choose per problem: stateless states are enum constants, stateful states are objects." },
        { t: 'callout', kind: 'note', title: 'Where State stops', text: "Only the commands whose meaning depends on state (`play`, `pause`, `stop`) go through `PlayerState`. `next` and `previous` behave the same in every state (move the cursor and start that song), so they are plain methods. Forcing every method through the state objects is a common over-application of the pattern." }
      ]
    },
    {
      id: 'shuffle',
      title: 'Shuffle: Fisher-Yates and why a random pick repeats',
      blocks: [
        { t: 'p', text: "The first idea most people write is `songs.get(random.nextInt(songs.size()))` on every next. It is random and it repeats. With 5 songs, the chance that 5 consecutive picks cover all 5 songs is 5! / 5^5 = 120 / 3,125, about 3.8 percent, and the demo below measures 3,801 of 100,000 runs. Users hear the same song twice in a row, or never hear a song at all in an hour. The product requirement is a different one: **visit every song once, in a random order, then start a new pass**." },
        { t: 'h', text: 'Option 1: remember what was played' },
        { t: 'p', text: "Keep a set of played songs and re-draw until you hit an unplayed one. It works, but the last few draws are slow (when 1 of n songs remains, the expected number of draws is n), it needs a rule for the end of a pass, and 'previous' needs a separate history. Fine for a quick answer; it is not the one to defend." },
        { t: 'h', text: 'Option 2: build the whole order once (Fisher-Yates)' },
        { t: 'p', text: "Generate a random permutation of the indexes up front, then walk it with a cursor. A pass visits each song once by construction, previous is `cursor - 1`, and the order survives pause and resume. The Fisher-Yates shuffle builds the permutation in place in O(n): start at the last position, swap it with a random position from the not-yet-fixed prefix (including itself), move one step left, repeat. The Java standard library's `Collections.shuffle` [describes the same approach](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/Collections.html): it walks the list backwards, repeatedly swapping a randomly chosen element from the portion up to the current position into the current position." },
        { t: 'steps', title: 'Fisher-Yates on [A, B, C, D] (positions 0 to 3)', items: [
          { title: 'i = 3', text: 'Pick j uniformly from 0..3 (four choices). Swap positions 3 and j. Position 3 is now final.' },
          { title: 'i = 2', text: 'Pick j from 0..2 (three choices). Swap 2 and j. Position 2 is now final.' },
          { title: 'i = 1', text: 'Pick j from 0..1 (two choices). Swap 1 and j.' },
          { title: 'done', text: '4 x 3 x 2 = 24 equally likely outcomes, one per permutation of four songs. Nothing is left to choose for position 0.' }
        ] },
        { t: 'callout', kind: 'warn', title: 'The tempting variant that is biased', text: "Looping `i` from 0 to n-1 and swapping `a[i]` with `a[random(0..n-1)]` (any index) looks equivalent and is not. It has n^n equally likely random outcomes, and n^n cannot be divided evenly among n! permutations for n above 2, so some permutations are more likely than others. [Wikipedia's article on the Fisher-Yates shuffle](https://en.wikipedia.org/wiki/Fisher%E2%80%93Yates_shuffle) makes the same point. The demo shows it on 3 songs: 60,000 runs give permutation counts from about 8,855 to 11,234 for the wrong version and 9,902 to 10,078 for Fisher-Yates." },
        { t: 'h', text: 'The details that make it a music player, not a textbook' },
        { t: 'list', ordered: false, items: [
          "**Current song stays first.** When the user turns shuffle on mid-song, the current song is swapped to position 0 and only positions 1..n-1 are shuffled, so the song keeps playing and previous history starts clean.",
          "**Turning shuffle off** rebuilds the identity order and positions the cursor on the current song, so playback continues from where the user is in the original order.",
          "**New pass, no boundary repeat.** With repeat-all, reaching the end reshuffles. If the new first song equals the one that just played, swap it with the second. This is a tiny bias at the pass boundary and nobody wants to hear one song twice in a row; say it is a deliberate trade.",
          "**Play next and add to queue** insert into the order list directly after the cursor, or at the end, regardless of shuffle.",
          "**Injected `Random`.** Tests pass a seeded `Random` and get a repeatable order."
        ] },
        { t: 'callout', kind: 'interview', title: 'Say this out loud', text: "I do not pick a random song each time. I build a random permutation with Fisher-Yates once per pass, walk it with a cursor, and rebuild it when the pass ends. That gives no repeats within a pass, O(1) next and previous, and an order that is uniform because Fisher-Yates has n! equally likely outcomes." }
      ]
    },
    {
      id: 'code',
      title: 'Reference implementation (Java 17)',
      blocks: [
        { t: 'p', text: "Single file `Main.java`, compiled with `javac` and run; the blocks below are concatenated in order and the last one is the driver that exercises every flow, including the concurrent cases. `PlayQueue` is deliberately not thread-safe on its own: `Player` is the only owner and serialises access, which is cheaper and simpler than locking inside every collection." },
        { t: 'code', lang: 'java', caption: '1. Model, catalogue seam, in-memory index with prefix search, playlists.', code: `import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import java.util.function.Supplier;

record Artist(String id, String name) {}
record Song(String id, String title, Artist artist, String album, int seconds, long bytes) {}
record Album(String title, Artist artist, List<Song> tracks) {}

enum RepeatMode { OFF, ONE, ALL }

/** The seam to the server: the player only needs these two questions answered. */
interface CatalogService {
    Optional<Song> byId(String id);
    List<Song> search(String query);
}

/** In-memory catalogue with a prefix-searchable inverted index (token to songs). */
final class InMemoryCatalog implements CatalogService {
    private final Map<String, Song> byId = new ConcurrentHashMap<>();
    private final ConcurrentSkipListMap<String, Set<Song>> index = new ConcurrentSkipListMap<>();

    void addAlbum(Album album) { album.tracks().forEach(this::add); }

    void add(Song s) {
        byId.put(s.id(), s);
        for (String t : tokens(s.title() + " " + s.artist().name() + " " + s.album()))
            index.computeIfAbsent(t, k -> ConcurrentHashMap.newKeySet()).add(s);
    }

    public Optional<Song> byId(String id) { return Optional.ofNullable(byId.get(id)); }

    /** Every query word must prefix-match some token of the song. Results sorted by title. */
    public List<Song> search(String query) {
        Set<Song> result = null;
        for (String q : tokens(query)) {
            Set<Song> hits = new HashSet<>();
            index.subMap(q, q + Character.MAX_VALUE).values().forEach(hits::addAll);
            if (result == null) result = hits; else result.retainAll(hits);
        }
        List<Song> out = new ArrayList<>(result == null ? Set.of() : result);
        out.sort((a, b) -> a.title().compareTo(b.title()));
        return out;
    }

    private static List<String> tokens(String text) {
        List<String> out = new ArrayList<>();
        for (String t : text.toLowerCase().split("[^a-z0-9]+")) if (!t.isEmpty()) out.add(t);
        return out;
    }
}

final class Playlist {
    private final String name;
    private final List<Song> songs = new CopyOnWriteArrayList<>();
    Playlist(String name) { this.name = name; }
    String name() { return name; }
    void add(Song s) { songs.add(s); }
    void remove(Song s) { songs.remove(s); }
    List<Song> snapshot() { return List.copyOf(songs); }   // the queue gets a copy, later edits do not leak in
}` },
        { t: 'code', lang: 'java', caption: '2. Playback orders (Strategy) and the queue with repeat modes.', code: `/** Strategy: turns "n songs, this one must play first" into a play order. */
interface PlaybackOrder {
    int[] order(int size, int first);
}

final class SequentialOrder implements PlaybackOrder {
    public int[] order(int size, int first) {
        int[] a = new int[size];
        for (int i = 0; i < size; i++) a[i] = i;
        return a;
    }
}

/** Fisher-Yates: every permutation is equally likely and every song appears exactly once. */
final class ShuffleOrder implements PlaybackOrder {
    private final Random rnd;
    ShuffleOrder(Random rnd) { this.rnd = rnd; }
    public int[] order(int size, int first) {
        int[] a = new int[size];
        for (int i = 0; i < size; i++) a[i] = i;
        int start = 0;
        if (first >= 0) { swap(a, 0, first); start = 1; }        // current song stays first
        for (int i = size - 1; i > start; i--)                    // walk backwards
            swap(a, i, start + rnd.nextInt(i - start + 1));       // pick from the not-yet-fixed prefix, i included
        return a;
    }
    private static void swap(int[] a, int i, int j) { int t = a[i]; a[i] = a[j]; a[j] = t; }
}

/** Songs plus a play order (a permutation of indexes) and a cursor into that order. Not thread-safe by itself. */
final class PlayQueue {
    private final List<Song> items = new ArrayList<>();
    private final List<Integer> order = new ArrayList<>();
    private final PlaybackOrder sequential = new SequentialOrder();
    private final PlaybackOrder shuffle;
    private boolean shuffled;
    private RepeatMode repeat = RepeatMode.OFF;
    private int pos = -1;

    PlayQueue(PlaybackOrder shuffle) { this.shuffle = shuffle; }

    void load(List<Song> songs, int start) {
        items.clear(); items.addAll(songs);
        reorder(songs.isEmpty() ? -1 : start);
    }
    int size() { return items.size(); }
    Song current() { return pos < 0 || items.isEmpty() ? null : items.get(order.get(pos)); }
    void setRepeat(RepeatMode m) { repeat = m; }

    void setShuffle(boolean on) {
        shuffled = on;
        if (!items.isEmpty()) reorder(pos < 0 ? -1 : order.get(pos));   // keep the current song playing
    }

    /** "Play next": plays right after the current song, whatever the order. */
    void addNext(Song s) { items.add(s); order.add(pos + 1, items.size() - 1); }
    /** "Add to queue": plays at the end of the current pass. */
    void addLast(Song s) { items.add(s); order.add(items.size() - 1); }

    /** auto = the track ended by itself; a manual skip ignores REPEAT_ONE. Returns null at the end. */
    Song next(boolean auto) {
        if (items.isEmpty()) return null;
        if (auto && repeat == RepeatMode.ONE) return current();
        if (pos + 1 < order.size()) { pos++; return current(); }
        if (repeat != RepeatMode.ALL) return null;
        int last = order.get(pos);
        reorder(-1);                                               // new pass: reshuffle, but never repeat the last song first
        if (items.size() > 1 && order.get(0) == last) Collections.swap(order, 0, 1);
        return current();
    }

    Song previous() {
        if (pos > 0) pos--;
        else if (repeat == RepeatMode.ALL && !order.isEmpty()) pos = order.size() - 1;
        return current();
    }

    private void reorder(int first) {
        int[] a = (shuffled ? shuffle : sequential).order(items.size(), first);
        order.clear();
        for (int i : a) order.add(i);
        pos = first < 0 ? 0 : order.indexOf(first);
    }
}` },
        { t: 'code', lang: 'java', caption: '3. The player: State pattern, Observer, notification after the lock is released.', code: `interface AudioEngine { void play(Song s); void pause(); void resume(); void stop(); }

/** Observer: the UI, the library and analytics subscribe; the player never knows who. */
interface PlayerListener {
    default void onTrackChanged(Song s) {}
    default void onStateChanged(PlayerState from, PlayerState to) {}
    default void onQueueChanged() {}
}

/** State pattern. The states hold no data (it lives in Player), so constants are enough. */
enum PlayerState {
    STOPPED {
        PlayerState play(Player p) { return p.startCurrent(); }
        PlayerState pause(Player p) { return this; }
        PlayerState stop(Player p) { return this; }
    },
    PLAYING {
        PlayerState play(Player p) { return this; }
        PlayerState pause(Player p) { p.engine.pause(); return PAUSED; }
        PlayerState stop(Player p) { p.engine.stop(); return STOPPED; }
    },
    PAUSED {
        PlayerState play(Player p) { p.engine.resume(); return PLAYING; }
        PlayerState pause(Player p) { return this; }
        PlayerState stop(Player p) { p.engine.stop(); return STOPPED; }
    };
    abstract PlayerState play(Player p);
    abstract PlayerState pause(Player p);
    abstract PlayerState stop(Player p);
}

final class Player {
    final AudioEngine engine;
    private final PlayQueue queue;
    private final List<PlayerListener> listeners = new CopyOnWriteArrayList<>();
    private final List<Runnable> pending = new ArrayList<>();      // events raised while holding the lock
    private Predicate<Song> playable = s -> true;                  // offline mode swaps this
    private PlayerState state = PlayerState.STOPPED;

    Player(AudioEngine engine, PlaybackOrder shuffle) { this.engine = engine; this.queue = new PlayQueue(shuffle); }

    void addListener(PlayerListener l) { listeners.add(l); }

    // --- commands: lock, mutate, release the lock, then notify ---
    void playQueue(List<Song> songs, int start) { act(() -> { queue.load(songs, start); queued(); setState(startCurrent()); }); }
    void play()      { act(() -> setState(state.play(this))); }
    void pause()     { act(() -> setState(state.pause(this))); }
    void stop()      { act(() -> setState(state.stop(this))); }
    void next()      { act(() -> advance(() -> queue.next(false))); }
    void previous()  { act(() -> advance(queue::previous)); }
    void onTrackFinished() { act(() -> advance(() -> queue.next(true))); }   // called by the audio thread
    void setShuffle(boolean on)    { act(() -> { queue.setShuffle(on); queued(); }); }
    void setRepeat(RepeatMode m)   { act(() -> { queue.setRepeat(m); queued(); }); }
    void addNext(Song s)           { act(() -> { queue.addNext(s); queued(); }); }
    void setPlayable(Predicate<Song> p) { act(() -> playable = p); }

    synchronized PlayerState state() { return state; }
    synchronized Song nowPlaying() { return queue.current(); }

    // --- internals, always called with the lock held ---
    PlayerState startCurrent() {
        Song s = queue.current();
        if (s == null) return PlayerState.STOPPED;
        engine.play(s);
        pending.add(() -> listeners.forEach(l -> l.onTrackChanged(s)));
        return PlayerState.PLAYING;
    }

    private void advance(Supplier<Song> mover) {
        for (int i = 0; i <= queue.size(); i++) {                  // skip songs that cannot play (offline)
            Song s = mover.get();
            if (s == null) break;
            if (playable.test(s)) { setState(startCurrent()); return; }
        }
        setState(state.stop(this));                                // end of queue, or nothing playable
    }

    private void setState(PlayerState next) {
        PlayerState old = state;
        state = next;
        if (old != next) pending.add(() -> listeners.forEach(l -> l.onStateChanged(old, next)));
    }
    private void queued() { pending.add(() -> listeners.forEach(PlayerListener::onQueueChanged)); }

    private void act(Runnable action) {
        List<Runnable> events;
        synchronized (this) {
            action.run();
            events = new ArrayList<>(pending);
            pending.clear();
        }
        events.forEach(Runnable::run);                             // listeners may call back into the player safely
    }
}` },
        { t: 'code', lang: 'java', caption: '4. User library (recently played) and the offline store (pinned downloads plus LRU cache).', code: `/** Recently played (bounded, most recent first, no duplicates), likes and playlists for one user. */
final class UserLibrary implements PlayerListener {
    private final Set<String> liked = ConcurrentHashMap.newKeySet();
    private final Map<String, Playlist> playlists = new ConcurrentHashMap<>();
    private final Deque<Song> recent = new ArrayDeque<>();
    private final int recentLimit;

    UserLibrary(int recentLimit) { this.recentLimit = recentLimit; }

    void like(Song s) { liked.add(s.id()); }
    boolean isLiked(Song s) { return liked.contains(s.id()); }
    Playlist playlist(String name) { return playlists.computeIfAbsent(name, Playlist::new); }

    public void onTrackChanged(Song s) {
        synchronized (recent) {
            recent.remove(s);
            recent.addFirst(s);
            while (recent.size() > recentLimit) recent.removeLast();
        }
    }
    List<Song> recentlyPlayed() { synchronized (recent) { return List.copyOf(recent); } }
}

/** Offline storage: explicit downloads are pinned, streamed songs are cached and evicted least-recently-used. */
final class OfflineStore {
    private final long capacity;
    private final Map<String, Long> cached = new LinkedHashMap<>(16, 0.75f, true);   // access order = LRU order
    private final Map<String, Long> pinned = new HashMap<>();
    private long cachedBytes, pinnedBytes;

    OfflineStore(long capacity) { this.capacity = capacity; }

    synchronized boolean isAvailable(Song s) { return pinned.containsKey(s.id()) || cached.get(s.id()) != null; }
    synchronized long usedBytes() { return cachedBytes + pinnedBytes; }

    synchronized void cache(Song s) {
        if (isAvailable(s)) return;
        makeRoom(s.bytes());
        cached.put(s.id(), s.bytes()); cachedBytes += s.bytes();
    }

    synchronized void download(Song s) {
        if (pinned.containsKey(s.id())) return;
        Long was = cached.remove(s.id());
        if (was != null) { cachedBytes -= was; pinned.put(s.id(), was); pinnedBytes += was; return; }
        makeRoom(s.bytes());
        pinned.put(s.id(), s.bytes()); pinnedBytes += s.bytes();
    }

    synchronized void removeDownload(Song s) {
        Long b = pinned.remove(s.id());
        if (b != null) pinnedBytes -= b;
    }

    private void makeRoom(long need) {
        if (pinnedBytes + need > capacity) throw new IllegalStateException("storage full: remove a download first");
        Iterator<Long> eldestFirst = cached.values().iterator();
        while (pinnedBytes + cachedBytes + need > capacity) { cachedBytes -= eldestFirst.next(); eldestFirst.remove(); }
    }
}` },
        { t: 'code', lang: 'java', caption: '5. Driver: all flows, shuffle statistics, and the multithreaded checks.', code: `public class Main {
    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        System.out.println("ok   " + what);
    }

    /** Records what the audio hardware would be asked to do. */
    static final class FakeEngine implements AudioEngine {
        final List<String> log = Collections.synchronizedList(new ArrayList<>());
        public void play(Song s) { log.add(s.id()); }
        public void pause() { log.add("pause"); }
        public void resume() { log.add("resume"); }
        public void stop() { log.add("stop"); }
    }

    static Song song(String id, String title, Artist a, String album, long bytes) { return new Song(id, title, a, album, 200, bytes); }

    public static void main(String[] args) throws Exception {
        Artist lanterns = new Artist("a1", "The Lanterns"), mira = new Artist("a2", "Mira Voss");
        List<Song> tracks = List.of(
            song("s1", "Dawn Signal", lanterns, "Harbor Lights", 100), song("s2", "Paper Boats", lanterns, "Harbor Lights", 100),
            song("s3", "Low Tide", mira, "Salt", 100), song("s4", "Static Garden", mira, "Salt", 100),
            song("s5", "Harbor Rain", mira, "Salt", 100));
        InMemoryCatalog catalog = new InMemoryCatalog();
        catalog.addAlbum(new Album("Harbor Lights", lanterns, tracks.subList(0, 2)));
        catalog.addAlbum(new Album("Salt", mira, tracks.subList(2, 5)));

        // 1. Search: prefix match on every word, over title, artist and album.
        check(catalog.search("harb").size() == 3, "'harb' finds the album title and the title 'Harbor Rain'");
        check(catalog.search("mira rain").size() == 1, "two words must both match: artist and title");
        check(catalog.search("zzz").isEmpty(), "no match gives an empty list, not an error");

        // 2. Sequential playback, states, repeat modes.
        FakeEngine engine = new FakeEngine();
        Player player = new Player(engine, new ShuffleOrder(new Random(7)));
        UserLibrary library = new UserLibrary(3);
        List<String> events = new CopyOnWriteArrayList<>();
        player.addListener(library);
        player.addListener(new PlayerListener() {            // a UI: calls back into the player from a callback
            public void onTrackChanged(Song s) { events.add("track:" + player.nowPlaying().id()); }
            public void onStateChanged(PlayerState f, PlayerState t) { events.add(f + ">" + t); }
        });
        player.playQueue(tracks, 0);
        check(player.state() == PlayerState.PLAYING && player.nowPlaying().id().equals("s1"), "playQueue starts song 1");
        player.pause();  player.pause();
        check(player.state() == PlayerState.PAUSED, "pause is idempotent");
        player.play();
        player.next();   player.next();
        check(player.nowPlaying().id().equals("s3"), "two skips reach song 3");
        player.previous();
        check(player.nowPlaying().id().equals("s2"), "previous goes back one");
        player.setRepeat(RepeatMode.ONE);
        player.onTrackFinished();
        check(player.nowPlaying().id().equals("s2"), "REPEAT_ONE replays the same song when a track ends");
        player.next();
        check(player.nowPlaying().id().equals("s3"), "REPEAT_ONE does not block a manual skip");
        player.setRepeat(RepeatMode.OFF);
        player.next(); player.next();
        player.onTrackFinished();
        check(player.state() == PlayerState.STOPPED, "REPEAT_OFF stops after the last song");
        player.setRepeat(RepeatMode.ALL);
        player.play();
        check(player.state() == PlayerState.PLAYING && player.nowPlaying().id().equals("s5"), "play() restarts the last song");
        player.onTrackFinished();
        check(player.nowPlaying().id().equals("s1"), "REPEAT_ALL wraps to the first song");
        check(events.contains("PLAYING>PAUSED") && events.contains("PAUSED>PLAYING") && events.contains("PLAYING>STOPPED"),
                "listeners saw every state change");
        check(library.recentlyPlayed().size() == 3, "recently played is bounded to 3 and de-duplicated");

        // 3. Shuffle: every pass plays each song exactly once; the current song stays first.
        Player sh = new Player(new FakeEngine(), new ShuffleOrder(new Random(42)));
        sh.playQueue(tracks, 2);
        sh.setShuffle(true);
        check(sh.nowPlaying().id().equals("s3"), "turning shuffle on keeps the current song playing");
        sh.setRepeat(RepeatMode.ALL);
        List<String> played = new ArrayList<>(List.of("s3"));
        for (int i = 0; i < 99; i++) { sh.next(); played.add(sh.nowPlaying().id()); }
        boolean eachPassComplete = true, boundaryRepeat = false;
        for (int p = 0; p < 20; p++) {
            Set<String> pass = new HashSet<>(played.subList(p * 5, p * 5 + 5));
            eachPassComplete &= pass.size() == 5;
            if (p > 0 && played.get(p * 5).equals(played.get(p * 5 - 1))) boundaryRepeat = true;
        }
        check(eachPassComplete, "20 consecutive shuffled passes of 5: every song exactly once per pass");
        check(!boundaryRepeat, "no song plays twice in a row across a pass boundary");
        sh.setShuffle(false);
        check(sh.nowPlaying().id().equals(played.get(99)), "turning shuffle off keeps the current song too");

        // 3b. Why not rnd.nextInt(n) per track, and why not 'swap with any index'.
        Random r = new Random(1);
        int naiveFullPasses = 0;
        for (int t = 0; t < 100_000; t++) {
            Set<Integer> seen = new HashSet<>();
            for (int k = 0; k < 5; k++) seen.add(r.nextInt(5));
            if (seen.size() == 5) naiveFullPasses++;
        }
        check(naiveFullPasses > 3_000 && naiveFullPasses < 4_700, "random pick: only about 3.8 percent of 5-song runs cover all songs (" + naiveFullPasses + " of 100000)");
        Map<String, Integer> naive3 = new HashMap<>(), yates3 = new HashMap<>();
        Random r2 = new Random(5);
        ShuffleOrder fy = new ShuffleOrder(r2);
        for (int t = 0; t < 60_000; t++) {
            int[] a = {0, 1, 2};
            for (int i = 0; i < 3; i++) { int j = r2.nextInt(3); int tmp = a[i]; a[i] = a[j]; a[j] = tmp; }   // the common wrong shuffle
            naive3.merge(Arrays.toString(a), 1, Integer::sum);
            yates3.merge(Arrays.toString(fy.order(3, -1)), 1, Integer::sum);
        }
        int nMin = Collections.min(naive3.values()), nMax = Collections.max(naive3.values());
        int yMin = Collections.min(yates3.values()), yMax = Collections.max(yates3.values());
        check(naive3.size() == 6 && nMax > 1.15 * nMin, "swap-with-any-index is biased: 6 permutations, counts " + nMin + ".." + nMax);
        check(yates3.size() == 6 && yMax < 1.05 * yMin, "Fisher-Yates is uniform: counts " + yMin + ".." + yMax);

        // 4. Queue editing and playlists as snapshots.
        Playlist road = library.playlist("road trip");
        road.add(tracks.get(0)); road.add(tracks.get(1));
        Player p2 = new Player(new FakeEngine(), new ShuffleOrder(new Random(3)));
        p2.playQueue(road.snapshot(), 0);
        road.add(tracks.get(4));
        p2.addNext(tracks.get(3));
        p2.next();
        check(p2.nowPlaying().id().equals("s4"), "'play next' jumps the queue; later playlist edits are not in the queue");

        // 5. Offline: pinned downloads, LRU cache, eviction, skipping unplayable songs.
        OfflineStore store = new OfflineStore(300);
        store.download(tracks.get(0));                  // pinned, 100
        store.cache(tracks.get(1)); store.cache(tracks.get(2));   // cache is now full: 300
        check(store.isAvailable(tracks.get(1)), "touch s2 so s3 becomes least recently used");
        store.cache(tracks.get(3));
        check(!store.isAvailable(tracks.get(2)) && store.isAvailable(tracks.get(1)) && store.usedBytes() == 300,
                "caching a 4th song evicts the least recently used cached song, not the pinned one");
        store.download(tracks.get(1));                  // promote cache entry to pinned, no extra bytes
        store.download(tracks.get(3));
        boolean full = false;
        try { store.download(tracks.get(4)); } catch (IllegalStateException e) { full = true; }
        check(full && store.isAvailable(tracks.get(0)), "downloads never evict other downloads: the user is told storage is full");
        Player off = new Player(new FakeEngine(), new ShuffleOrder(new Random(9)));
        off.setPlayable(store::isAvailable);
        off.playQueue(List.of(tracks.get(0), tracks.get(2), tracks.get(4), tracks.get(1)), 0);
        off.next();
        check(off.nowPlaying().id().equals("s2"), "offline mode skips songs that are not on the device");

        // 6. Concurrency: 8 threads hammer next() on one player; the shuffled passes stay intact.
        FakeEngine ce = new FakeEngine();
        Player cp = new Player(ce, new ShuffleOrder(new Random(11)));
        cp.playQueue(tracks, 0); cp.setShuffle(true); cp.setRepeat(RepeatMode.ALL);
        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch go = new CountDownLatch(1), done = new CountDownLatch(8);
        for (int t = 0; t < 8; t++) pool.submit(() -> {
            try { go.await(); for (int i = 0; i < 125; i++) cp.next(); } catch (InterruptedException ignored) { } finally { done.countDown(); }
        });
        go.countDown(); done.await();
        List<String> seq = new ArrayList<>(ce.log);
        boolean intact = seq.size() == 1001;
        for (int p = 0; p < 200 && intact; p++) intact = new HashSet<>(seq.subList(p * 5, p * 5 + 5)).size() == 5;
        check(intact, "1000 concurrent skips: 1001 engine calls, every 5-song pass still a permutation");

        // 7. Concurrent library and store updates.
        Playlist shared = new Playlist("shared");
        OfflineStore busy = new OfflineStore(1_000);
        CountDownLatch done2 = new CountDownLatch(8);
        for (int t = 0; t < 8; t++) { final int id = t; pool.submit(() -> {
            for (int i = 0; i < 100; i++) {
                shared.add(tracks.get(i % 5));
                busy.cache(new Song("t" + id + "-" + i, "x", lanterns, "x", 1, 10 + i % 7));
                library.onTrackChanged(tracks.get(i % 5));
            }
            done2.countDown();
        }); }
        done2.await();
        pool.shutdown();
        check(shared.snapshot().size() == 800, "800 concurrent playlist adds, none lost");
        check(busy.usedBytes() <= 1_000, "cache never exceeds its byte budget under contention (" + busy.usedBytes() + ")");
        check(library.recentlyPlayed().size() == 3, "recently played stayed within its limit");
        check(pool.awaitTermination(5, TimeUnit.SECONDS), "pool drained");
    }
}` },
        { t: 'callout', kind: 'note', title: 'Search in this design', text: "The index maps each lower-case token of title, artist and album to the songs containing it, in a sorted map. A query word is a prefix, so a range scan over `[q, q + maxChar)` returns every token starting with it; the results of the words are intersected. It is enough to demonstrate the class design. Ranking, typo tolerance, language analysis and a catalogue of tens of millions of tracks are the job of a search service (see [[search-engines]] and [[cs-typeahead]])." }
      ]
    },
    {
      id: 'flows',
      title: 'Flows',
      blocks: [
        { t: 'sequence', caption: 'Pressing next while playing: cursor move, engine call, events after the lock is released.', actors: [
          { id: 'u', label: 'UI thread' }, { id: 'p', label: 'Player' }, { id: 'q', label: 'PlayQueue' }, { id: 'e', label: 'AudioEngine' }, { id: 'l', label: 'Listeners' }
        ], steps: [
          { from: 'u', to: 'p', text: 'next()', note: 'synchronized block starts' },
          { from: 'p', to: 'q', text: 'next(auto=false)' },
          { from: 'q', to: 'p', text: 'Song', dashed: true, note: 'null at the end of a repeat-off queue' },
          { from: 'p', to: 'p', text: 'playable.test(song)', note: 'offline mode skips missing songs' },
          { from: 'p', to: 'e', text: 'play(song)' },
          { from: 'p', to: 'p', text: 'queue events, release lock' },
          { from: 'p', to: 'l', text: 'onTrackChanged(song)', note: 'UserLibrary updates recently played; the UI may call back into the player' }
        ] },
        { t: 'sequence', caption: 'A track ends on its own with repeat-all and shuffle: the pass finishes, the order is rebuilt.', actors: [
          { id: 'a', label: 'Audio thread' }, { id: 'p', label: 'Player' }, { id: 'q', label: 'PlayQueue' }, { id: 'o', label: 'ShuffleOrder' }, { id: 'e', label: 'AudioEngine' }
        ], steps: [
          { from: 'a', to: 'p', text: 'onTrackFinished()' },
          { from: 'p', to: 'q', text: 'next(auto=true)' },
          { from: 'q', to: 'q', text: 'cursor is at the last index', note: 'repeat ALL, so start a new pass' },
          { from: 'q', to: 'o', text: 'order(n, -1)' },
          { from: 'o', to: 'q', text: 'fresh permutation', dashed: true },
          { from: 'q', to: 'q', text: 'if first == last played, swap with second' },
          { from: 'q', to: 'p', text: 'first song of the new pass', dashed: true },
          { from: 'p', to: 'e', text: 'play(song)' }
        ] },
        { t: 'sequence', caption: 'Offline: a user downloads a song, goes offline, and the player skips what is not on the device.', actors: [
          { id: 'u', label: 'User' }, { id: 'p', label: 'Player' }, { id: 'o', label: 'OfflineStore' }, { id: 'e', label: 'AudioEngine' }
        ], steps: [
          { from: 'u', to: 'o', text: 'download(song)', note: 'pinned; never auto-evicted' },
          { from: 'u', to: 'p', text: 'setPlayable(store::isAvailable)' },
          { from: 'u', to: 'p', text: 'next()' },
          { from: 'p', to: 'o', text: 'isAvailable(next song)?' },
          { from: 'o', to: 'p', text: 'false', dashed: true, note: 'not downloaded, not cached' },
          { from: 'p', to: 'o', text: 'isAvailable(following song)?' },
          { from: 'o', to: 'p', text: 'true', dashed: true },
          { from: 'p', to: 'e', text: 'play(following song)' }
        ] }
      ]
    },
    {
      id: 'offline',
      title: 'Offline support and cache eviction',
      blocks: [
        { t: 'p', text: "Offline has two different storage promises hiding under one word, and separating them is the design. **Downloads** are explicit: the user chose them and expects them to be there on the plane, so they are never evicted automatically. **Cache** is implicit: songs streamed recently are kept so replaying is instant and cheap, and they can be dropped without anyone noticing. Both draw on one byte budget." },
        { t: 'table', head: ['', 'Download (pinned)', 'Cache (evictable)'], rows: [
          ['Created by', 'User action', 'Streaming a song'],
          ['Evicted when full', 'Never automatically; the user is told storage is full', 'Least recently used first'],
          ['Counts against budget', 'Yes', 'Yes'],
          ['Promotion', 'Downloading a cached song moves its bytes to pinned, with no extra space', 'Not applicable']
        ], caption: 'Two kinds of offline bytes.' },
        { t: 'p', text: "The cache is an access-ordered `LinkedHashMap`: [its access-order mode](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html) moves an entry to the end whenever it is read, so iteration visits the least recently used entry first. The usual idiom overrides `removeEldestEntry` to drop one entry per insert, which suits a count limit. Here the limit is bytes, and one new song may need several evictions, so the code evicts in a loop from the iterator. The full treatment of LRU, including a thread-safe version, is in [[lld-lru-cache]]." },
        { t: 'viz', id: 'cache-eviction', caption: 'Compare LRU with other eviction policies on the same access pattern.' },
        { t: 'list', ordered: false, items: [
          "**Check feasibility before evicting.** If pinned bytes plus the new song exceed the budget, throw before touching the cache; otherwise a failing download would first destroy the cache for nothing.",
          "**Playing offline** is a `Predicate<Song>` handed to the player. `next` and `previous` skip songs that fail it, and stop after at most one trip around the queue so a queue with nothing playable ends instead of looping forever.",
          "**Partial downloads and integrity** need a state per song (queued, downloading, complete, failed) and a checksum; the store above only holds completed files. Mention it, then move on.",
          "**Licences and expiry.** Downloaded tracks usually come with licence rules that expire if the device does not check in; model as an `expiresAt` on the pinned entry and treat expired entries as unavailable."
        ] }
      ]
    },
    {
      id: 'extensibility',
      title: 'Extensibility',
      blocks: [
        { t: 'table', head: ['Change', 'What you add', 'What stays closed to modification'], rows: [
          ['Weighted shuffle (favour liked songs), or spread songs by the same artist apart', 'A new `PlaybackOrder` implementation passed to `Player`', '`PlayQueue`, `Player`, every listener'],
          ['Radio / auto-play after the queue ends', 'A `PlaybackOrder`-like source plus a `QueueExtender` interface consulted when `next` returns null', 'The state machine'],
          ['Crossfade, gapless, volume ramp', 'A new `AudioEngine` implementation', 'Everything else'],
          ['Analytics, lock-screen widget, scrobbling', 'New `PlayerListener` classes', '`Player`'],
          ['New player state such as BUFFERING', 'One enum constant with the three methods', 'Callers; existing states that never transition into it'],
          ['Server-backed catalogue', 'A `RemoteCatalog implements CatalogService` with paging', 'Player, queue, library'],
          ['Sleep timer, play-count thresholds', 'A listener that calls `player.stop()` or counts after N seconds', '`Player`']
        ], caption: 'Open/closed in practice.' },
        { t: 'p', text: "Adding a new playback behaviour is a good moment to point at the design. A weighted shuffle must still produce a permutation (each song once per pass), so it implements `order(size, first)` and nothing else changes. If a candidate's strategy needs to see the songs, not only their count, pass the list or a key extractor to `order`; the interface can grow without touching the queue's cursor logic." }
      ]
    },
    {
      id: 'concurrency',
      title: 'Concurrency: the races and the fixes',
      blocks: [
        { t: 'p', text: "A player is touched by the UI thread (taps), the audio thread (track finished), and background workers (downloads, library sync). Commands arrive rarely compared with a rate limiter or cache, so the design favours obviously correct over lock-free. General background: [[concurrency-basics]]." },
        { t: 'table', head: ['Race', 'What goes wrong', 'Fix in this design'], rows: [
          ['Skip while a track ends', "The UI thread calls `next()` as the audio thread calls `onTrackFinished()`. Both read the cursor, both advance: one song is skipped, or the cursor passes the end.", "Every command runs inside one `synchronized` block in `act`. The queue is mutated only under that lock, so cursor moves are serialised. The demo hits one player with 8 threads x 125 skips and finds 1,001 engine calls with every five-song pass still a permutation."],
          ['State check then act', "Two threads see PLAYING, one pauses, one stops; the engine receives a pause after a stop.", "State read and transition happen inside the same lock, and `setState` is the only writer."],
          ['Callbacks while holding the lock', "A listener (UI) calls `player.nowPlaying()` from `onTrackChanged`; if that runs inside the lock on another thread, or the listener takes its own lock first, you get a deadlock.", "Events are queued as `Runnable`s during the command and run after the lock is released. A listener can call back into the player freely (the demo UI does)."],
          ['Event ordering across threads', "Events from two threads are delivered after their locks are released, so thread B's event can overtake thread A's.", "Accept for UI refresh, where the UI re-reads `state()` and `nowPlaying()`. If strict order matters, deliver through one single-threaded event executor, queued while the lock is held."],
          ['Playlist edited during playback', "Iterating a list that another thread edits throws or yields garbage.", "`Playlist` uses a copy-on-write list and hands out `snapshot()` copies; the queue never shares the playlist's list. The [CopyOnWriteArrayList](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/CopyOnWriteArrayList.html) snapshot iterator never throws `ConcurrentModificationException`, which suits a list that is traversed often and edited rarely."],
          ['Cache accounting', "Two downloads each check free space, each pass, and together overflow the budget; or an access-ordered map is read from two threads (a get changes its order, so a read is a structural change).", "All `OfflineStore` methods are `synchronized`, and the demo checks that used bytes never exceed the budget after 800 concurrent cache calls. The `LinkedHashMap` documentation notes that in access-order mode even `get` is a structural modification."],
          ['Recently played from many sources', "Two events add and trim the deque at once.", "A short `synchronized` block around remove, add-first, trim."]
        ], caption: 'Race conditions and their fixes.' },
        { t: 'callout', kind: 'warn', title: 'Not a lock-free player', text: "A candidate who reaches for `ConcurrentLinkedQueue` and atomics for the play queue is solving the wrong problem. The queue has a cursor and an order list that must change together; one lock around the player's commands is correct and fast enough for a tap-rate workload. Spend the lock-free effort on hot, high-rate structures such as the search index (`ConcurrentSkipListMap`, `ConcurrentHashMap.newKeySet()`)." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: 'State management of the player' },
        { t: 'p', text: "Three states cover the requirements: STOPPED (nothing loaded or the queue ended), PLAYING, PAUSED. The transition table is small: play moves STOPPED to PLAYING and PAUSED to PLAYING; pause moves PLAYING to PAUSED; stop moves PLAYING or PAUSED to STOPPED; every other combination is a no-op. A real client adds BUFFERING (waiting for data) and ERROR; each is one more constant, and the callers do not change. Track end is not a state but an event handled by `onTrackFinished`, which moves the cursor and either starts the next song or stops. The benefit of the pattern shows up in tests: each command in each state is a one-line assertion, and impossible combinations cannot be represented." },
        { t: 'h', text: 'New playback strategies' },
        { t: 'p', text: "`PlaybackOrder` is the extension point for **how an order is built**. Repeat modes are a closed set handled in one method, so an enum is the honest choice; if repeat behaviour kept growing (repeat a section, repeat N times) it would become a strategy too. Say the rule you used: strategies for open sets that product teams add to, enums for closed sets." },
        { t: 'h', text: 'Observer notifications to the UI' },
        { t: 'p', text: "The player publishes three event kinds: track changed, state changed, queue changed. Keep events small and let subscribers pull details (`nowPlaying()`, `state()`) to avoid stale payloads. On a UI toolkit with a main thread, the listener hops to that thread itself; the player must not know about it. Registering listeners needs a weak reference or an explicit `removeListener` in real code, otherwise a screen that closed still receives events and leaks. Listeners that throw must not break delivery to the others: wrap each call in try/catch in production code." },
        { t: 'h', text: 'Where does the catalogue live? The LLD to HLD boundary' },
        { t: 'p', text: "In the real product the catalogue is tens of millions of tracks on servers; the client never holds it. What changes in the class design is small if the seam was drawn early:" },
        { t: 'list', ordered: false, items: [
          "`CatalogService` becomes a client interface with a `RemoteCatalog` implementation. `search` returns a **page** of results with a cursor, not a list; `byId` takes a batch of ids.",
          "`Song` stays a small immutable value (id, title, artist name, duration, album). Audio bytes are not part of it; the engine receives a URL or stream token from a separate `AudioSource` that the server issues and that expires.",
          "The queue holds **ids or lightweight song records**, and resolves details lazily; a 10,000 song playlist must not mean 10,000 round trips before playing.",
          "Prefetch the next song while the current plays, which is a listener on `onTrackChanged` that warms the cache (`OfflineStore.cache`).",
          "The library (likes, playlists) is **server data with a local copy**: edits go out as operations, are idempotent, and conflict rules decide what wins across devices. That sync protocol is HLD territory.",
          "What stays in the LLD: the player state machine, queue and order logic, offline store, listeners. What moves to the HLD: catalogue storage and sharding, the search index, audio delivery through a CDN ([[cdn]], [[cs-youtube-netflix]]), licensing, recommendation, play-count aggregation, and multi-device state."
        ] },
        { t: 'p', text: "The takeaway for the interview: put every network-shaped dependency behind an interface the moment you name it, and say which side of the line each responsibility is on." },
        { t: 'h', text: 'Smaller questions that come up' },
        { t: 'list', ordered: false, items: [
          "**What does previous do in the middle of a song?** Common behaviour: restart if more than a few seconds have played, otherwise go to the previous song. The position comes from the `AudioEngine`, so add `position()` to it and branch in `Player.previous`.",
          "**Remove a song from the queue.** Remove its index from the order list and decrement every stored index above it; adjust the cursor if the removed song was at or before it.",
          "**Reorder the queue by drag and drop.** Move within the order list, not in the items list.",
          "**Gapless playback.** Preload the next song in the engine before the current one ends; the engine API gains `prepare(Song)`.",
          "**Count a play.** A play is counted after N seconds of audio, not when `play` is called; the listener starts a timer or the engine reports progress."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'compare', title: 'Adequate vs strong answer', items: [
          { name: 'Adequate', pros: ['Song, Playlist, Player classes and play/pause/next', 'A shuffle that works on a small example', 'Mentions design patterns by name'], cons: ['Random pick per next, so songs repeat', 'Booleans for player state', 'Player calls the UI directly', 'Offline treated as an afterthought'], useWhen: 'A first pass at the whiteboard.' },
          { name: 'Strong', pros: ['Queue = songs + play order + cursor; shuffle as a Fisher-Yates permutation with the current song first', 'State pattern only where behaviour depends on state; Strategy for orders; Observer for events', 'Locks released before callbacks; queue is a snapshot of the playlist', 'Two offline storage classes (pinned and cached) with LRU and a feasibility check', 'Names the LLD/HLD seam (`CatalogService`, `AudioSource`) and what moves to the server'], cons: ['Time spent on features beyond the core before it compiles in your head'], useWhen: 'The target for an SDE-2 round.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Sixty-second spoken version', text: "A Player owns a PlayQueue and a state: stopped, playing or paused, modelled as the State pattern. The queue keeps the songs, a play order and a cursor; next and previous are cursor moves. Shuffle builds a Fisher-Yates permutation with the current song first, so a pass visits every song once, and repeat-all reshuffles at the end. The order is a Strategy so new shuffles are new classes. Listeners get track, state and queue events after the lock is released. Offline separates pinned downloads from an LRU cache in one byte budget. The catalogue sits behind an interface, which is where the server takes over." }
      ]
    }
  ],
  takeaways: [
    "Model the queue as songs plus a play order (a permutation of indexes) plus a cursor. Next, previous, shuffle on/off and play-next all become small operations on the order list.",
    "A random pick per track repeats songs: for 5 songs the chance that 5 picks cover all of them is 120/3125, about 3.8 percent. Build a permutation once per pass instead.",
    "Fisher-Yates walks backwards and swaps position i with a random position from 0..i (the prefix, including i). Swapping with any index gives n^n outcomes for n! permutations, which is biased.",
    "When shuffle is toggled mid-song, keep the current song first (shuffle) or keep it current (unshuffle). When a repeat-all pass ends, reshuffle and avoid playing the same song twice in a row.",
    "Use the State pattern for the commands whose meaning depends on state (play, pause, stop); stateless states can be enum constants. Next and previous do not need it.",
    "Publish track, state and queue events through listeners, and run them after releasing the player's lock so a listener can safely call back into the player.",
    "Offline has two storage kinds in one budget: pinned downloads (never auto-evicted) and a cache evicted least-recently-used. Check feasibility before evicting anything.",
    "Put every server-shaped dependency behind an interface (`CatalogService`, `AudioEngine`, an audio source). The class model stays the same when the catalogue moves to a server."
  ],
  interviewQuestions: [
    { q: 'Design the shuffle so no song repeats until all have played. What is wrong with picking random.nextInt(n) each time?', level: 'SDE-2', hint: 'Think of a permutation walked with a cursor.', answer: [
      'A random pick has no memory: the same song can come twice, and with 5 songs the chance 5 picks cover all songs is 120/3125, about 3.8 percent.',
      'Build a random permutation of indexes once per pass with Fisher-Yates and walk it with a cursor; each song appears once per pass.',
      'Fisher-Yates: for i from n-1 down to 1, swap a[i] with a[j], j uniform in 0..i. n! equally likely outcomes.',
      'Details: current song first when shuffle is toggled on; reshuffle at the end of a repeat-all pass and avoid the same song twice across the boundary.'
    ] },
    { q: 'How would you model play, pause and stop, and why not three booleans?', level: 'SDE-2', hint: 'Which combinations of booleans are impossible?', answer: [
      'Booleans allow impossible states (playing and paused); a state enum makes only valid states representable.',
      'State pattern: STOPPED, PLAYING, PAUSED each implement play/pause/stop and return the next state; the data (song, queue) stays in the Player.',
      'Only state-dependent commands go through it; next and previous behave the same in every state.',
      'Add BUFFERING or ERROR later as one new constant.'
    ] },
    { q: 'How do you support offline playback and decide what to evict?', level: 'SDE-2', hint: 'Not all offline bytes are equal.', answer: [
      'Two kinds: pinned downloads chosen by the user (never auto-evicted) and cached streams (evictable).',
      'One byte budget for both; cache is LRU (access-ordered LinkedHashMap), evicting in a loop because one song may need several removals.',
      'Reject a download early when pinned bytes plus the new song exceed the budget, before evicting anything.',
      'Offline mode is a playable predicate on the player; next and previous skip unavailable songs and stop after one lap.',
      'Mention partial downloads, checksums and licence expiry.'
    ] },
    { q: 'The UI listener calls player.nowPlaying() inside onTrackChanged, and the player also locks internally. How do you avoid deadlocks?', level: 'SDE-2', hint: 'When are callbacks fired relative to the lock?', answer: [
      'Do not call listeners while holding the player lock; record events during the command and fire them after the synchronized block.',
      'Listeners can then call back into the player, and slow listeners do not block commands.',
      'Trade-off: events from different threads may be delivered out of order; the UI should re-read state, or use one single-threaded event executor.',
      'Use a copy-on-write list for listeners so adding one never conflicts with delivery.'
    ] },
    { q: 'The catalogue moves to a server. What changes in your classes?', level: 'SDE-2', hint: 'Which interface did you draw first?', answer: [
      'CatalogService gets a remote implementation with paged search and batch lookup; Player and PlayQueue do not change.',
      'Songs stay small immutable records; audio comes from a separate expiring source issued by the server; the queue resolves details lazily.',
      'Prefetch the next track by listening to track-changed events and warming the cache.',
      'Library data becomes server-owned with a local copy and idempotent operations; sync across devices, CDN delivery, search index and licensing are HLD topics.'
    ] }
  ],
  quiz: [
    {
      q: 'A 5-song playlist is on shuffle and the code picks songs.get(random.nextInt(5)) on every next. A user listens to 5 tracks in a row. About how often will they hear all 5 songs?',
      options: [
        'Always, because the random generator is uniform',
        'About 1 time in 26, roughly 3.8 percent',
        'About half the time',
        'Never, because a picker without memory cannot visit every song'
      ],
      answer: 1,
      explain: "Five independent uniform picks form 5^5 = 3,125 equally likely sequences and 5! = 120 of them are permutations: 120/3,125 is about 3.8 percent. 'Always' confuses uniform with non-repeating. 'Never' is too strong, it can happen, just rarely. The fix is a permutation walked with a cursor."
    },
    {
      q: 'You implement shuffle as: for i from 0 to n-1, swap a[i] with a[rnd.nextInt(n)]. Tests on 3 songs over many runs show some orders appear noticeably more often than others. Why?',
      options: [
        'The Random class is not uniform for small ranges',
        'The loop should run n+1 times',
        'Swapping an element with itself breaks the permutation',
        'There are n^n equally likely random outcomes, which cannot divide evenly among n! permutations, so some permutations get more outcomes'
      ],
      answer: 3,
      explain: "27 outcomes onto 6 permutations: some get 4 outcomes and some 5, a ratio of 1.25, which the demo reproduces. Fisher-Yates swaps a[i] only with a random position in 0..i while walking backwards, giving 3 x 2 x 1 = 6 outcomes, one per permutation. Self-swaps are fine; the bug is the range of the random index."
    },
    {
      q: 'The user is hearing song C in an unshuffled 10-song queue and turns shuffle on. What should happen to the current song?',
      options: [
        'Song C keeps playing and the rest of the queue is shuffled behind it, with C as the first element of the order',
        'Song C stops and a random song starts',
        'The whole queue including C is shuffled; C may move to the end of the order',
        'Shuffle is applied after the current pass completes'
      ],
      answer: 0,
      explain: "Interrupting audio or letting C slide to the end of the order makes the toggle feel broken. Swap C to position 0 of the order and shuffle only the remainder, and when shuffle is turned off, rebuild the identity order with the cursor on C."
    },
    {
      q: 'The player fires its listeners from inside its synchronized command method. One listener takes its own lock, then calls player.nowPlaying() (synchronized) from another thread, while the command thread, holding the player lock, calls that listener. What can happen?',
      options: [
        'Nothing, locks in Java are always reentrant across threads',
        'The listener sees stale data but never blocks',
        'A deadlock: each thread holds one lock and waits for the other',
        'The JVM detects it and throws IllegalMonitorStateException'
      ],
      answer: 2,
      explain: "Reentrancy only helps the same thread. Calling foreign code (listeners) while holding your lock invites lock-order inversion with whatever lock that code takes. The fix is to collect events inside the lock and fire them after it is released, as the reference code does."
    },
    {
      q: 'Offline cache is full of streamed songs and 100 MB of explicit downloads. A user asks to download a 20 MB album and only 5 MB of cache can be freed without touching downloads. What should the store do?',
      options: [
        'Evict the oldest downloads to make room, the user asked for something newer',
        'Evict all cached songs, then evict the oldest download if still short',
        'Check first: if pinned bytes plus the album do not fit in the budget, refuse and tell the user; otherwise evict cached songs least-recently-used until it fits',
        'Store the album anyway and exceed the budget temporarily'
      ],
      answer: 2,
      explain: "Downloads are an explicit promise, so they are never auto-evicted. The feasibility check must come before eviction: otherwise a download that is bound to fail still wipes the cache. Exceeding the budget violates the device storage limit the design exists to respect."
    },
    {
      q: 'Which is the best reason the PlayQueue copies the songs of a playlist instead of holding a reference to the playlist?',
      options: [
        'Copying is faster than referencing',
        'References to mutable lists cannot be used with generics',
        'The garbage collector cannot free a referenced list',
        'Edits to the playlist while it plays would otherwise change songs under the listener, and make the play-order indexes point at the wrong songs'
      ],
      answer: 3,
      explain: "The play order is a list of indexes into the songs. If another thread inserts or removes songs in the shared list, those indexes silently refer to different songs. A snapshot keeps the queue self-consistent; users who want to add a song to the running queue use 'play next' or 'add to queue'."
    }
  ],
  flashcards: [
    { front: 'Why does a random pick per track repeat songs?', back: 'It has no memory. For 5 songs, 5 picks cover all songs only 120/3125, about 3.8 percent, of the time. Build a permutation and walk it with a cursor.' },
    { front: 'Fisher-Yates in one sentence', back: 'Walk from the last position down, swapping each position with a random position from the not-yet-fixed prefix (itself included). n! equally likely outcomes.' },
    { front: 'Why is swapping with any index biased?', back: 'n^n equally likely outcomes cannot divide evenly among n! permutations for n above 2, so some permutations are more likely.' },
    { front: 'What does PlayQueue store?', back: 'The songs, a play order (permutation of indexes) and a cursor. Next and previous move the cursor; shuffle rebuilds the order.' },
    { front: 'Turning shuffle on mid-song', back: 'Put the current song first in the new order and shuffle only the rest, so playback is not interrupted.' },
    { front: 'Repeat one vs manual next', back: 'Repeat one replays the song when it ends by itself. A manual next still moves to the next song.' },
    { front: 'Which player commands go through the State pattern?', back: 'Only those whose meaning depends on state: play, pause, stop. Next and previous behave the same in every state.' },
    { front: 'Why fire listeners after releasing the lock?', back: 'A listener may call back into the player or take its own lock; calling it under the lock risks deadlock and lets slow listeners block commands.' },
    { front: 'Pinned download vs cached song', back: 'Pinned: user-chosen, never auto-evicted. Cached: streamed, evicted least-recently-used. Both share one byte budget.' },
    { front: 'Why check feasibility before evicting the cache?', back: 'If the new song cannot fit even with the whole cache gone, evicting first destroys the cache and still fails.' },
    { front: 'The LLD / HLD seam for a server catalogue', back: 'CatalogService (paged search, batch lookup) and an expiring audio source behind interfaces. The server owns storage, search, CDN delivery, licensing and cross-device sync.' }
  ],
  resources: [
    { title: 'Collections.shuffle (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/Collections.html', type: 'docs', author: 'Oracle', why: 'The standard library describes its shuffle as a backwards walk swapping a random earlier element into place: the same algorithm as the reference code.', free: true },
    { title: 'Fisher-Yates shuffle', url: 'https://en.wikipedia.org/wiki/Fisher%E2%80%93Yates_shuffle', type: 'article', author: 'Wikipedia', why: 'The algorithm, its variants, and the section on why the naive swap-with-any-index version is biased.', free: true },
    { title: 'State pattern', url: 'https://refactoring.guru/design-patterns/state', type: 'article', author: 'Refactoring.Guru', why: 'A beginner-friendly walk through the State pattern with a media-player style example.', free: true },
    { title: 'LinkedHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', type: 'docs', author: 'Oracle', why: 'Access-order mode and removeEldestEntry, the building blocks of a small LRU cache.', free: true },
    { title: 'Observer pattern', url: 'https://refactoring.guru/design-patterns/observer', type: 'article', author: 'Refactoring.Guru', why: 'Subscription mechanism for the player events, with the usual pitfalls.', free: true },
    { title: 'Strategy pattern', url: 'https://refactoring.guru/design-patterns/strategy', type: 'article', author: 'Refactoring.Guru', why: 'Interchangeable algorithms behind one interface, the shape of PlaybackOrder.', free: true }
  ],
  viz: ['cache-eviction'],
  checked: '2026-12-15',
  sources: [
    { title: 'Collections (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/Collections.html', supports: 'Collections.shuffle traverses the list backwards, repeatedly swapping a randomly selected element from the first element up to the current position into the current position, in linear time.' },
    { title: 'LinkedHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html', supports: 'Access-ordered maps, removeEldestEntry for automatic removal, and that get is a structural modification in access-ordered maps.' },
    { title: 'CopyOnWriteArrayList (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/CopyOnWriteArrayList.html', supports: 'Snapshot iterators do not throw ConcurrentModificationException and suit traversal-heavy lists.' },
    { title: 'ConcurrentSkipListMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentSkipListMap.html', supports: 'A concurrent map sorted by the natural order of its keys, with expected log(n) operations.' },
    { title: 'ConcurrentHashMap (Java SE 17 API)', url: 'https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html', supports: 'newKeySet() creates a concurrent Set backed by a ConcurrentHashMap.' }
  ]
});
