SDH.addTopic({
  id: "consistent-hashing",
  track: "storage",
  kind: "concept",
  title: "Consistent Hashing",
  subtitle: "Spread keys across nodes so that adding or removing a node moves only about 1/N of them, not almost all.",
  level: 2,
  minutes: 30,
  importance: 3,
  tags: ["consistent-hashing", "hash-ring", "virtual-nodes", "sharding", "distributed-cache", "dynamo"],
  prereqs: ["sharding-partitioning"],
  related: ["resharding-hotspots", "replication", "distributed-cache", "load-balancing", "gossip-protocol", "quorums"],
  summary: "Consistent hashing maps both nodes and keys onto a circular hash space so that a key belongs to the next node clockwise. When a node joins or leaves, only the keys in its neighbourhood move. This topic builds the ring, adds virtual nodes and replication, compares jump hash and rendezvous hashing, and works a numeric example against modulo hashing.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: the problem with mod N",
      blocks: [
        { t: "p", text: "You run a cache cluster of 3 servers and place each key on server `hash(key) mod 3`. Lookups are one line of code, load is even, life is good. Then traffic grows and you add a fourth server, so the formula becomes `hash(key) mod 4`. The trouble: for a given key, `mod 3` and `mod 4` agree only about one time in four. Roughly **three quarters of all keys now map to a different server**. Every one of those is a cache miss that falls through to the database. A planned capacity increase becomes a self-inflicted outage: the cache is effectively empty at the moment you most needed it, and the database takes the full load ([[cache-pitfalls]])." },
        { t: "p", text: "The same problem hits sharded databases ([[sharding-partitioning]]): changing the number of shards would require moving most of the data. What we want is a scheme where adding one node to a cluster of N moves only the keys that **the new node should now own**, about 1/(N+1) of the total, and nothing moves between the old nodes. **Consistent hashing** (Karger et al., MIT, 1997, originally for web caching) delivers exactly that." },
        { t: "callout", kind: "analogy", title: "Seats around a circular table", text: "Imagine guests (keys) and waiters (nodes) arranged on a big clock face. Each guest is served by the first waiter found walking clockwise from the guest's seat. If a new waiter stands at 4 o'clock, only the guests who were between the previous waiter and 4 o'clock change waiters. If a waiter leaves, only his guests move, all to the next waiter clockwise. Everyone else is undisturbed." }
      ]
    },
    {
      id: "how-it-works",
      title: "How the ring works",
      blocks: [
        { t: "steps", title: "The algorithm", items: [
          { title: "1. Define a circular hash space", text: "Choose a hash function (MD5, SHA-1, Murmur3, xxHash) with output range 0 to 2^32 - 1 or 2^64 - 1 and imagine the range bent into a circle, so the largest value is adjacent to 0." },
          { title: "2. Place nodes on the ring", text: "Hash each node's identifier (name or IP and port) to a position. That position is the node's token." },
          { title: "3. Place keys on the ring", text: "Hash each key with the same function to get its position." },
          { title: "4. Assign each key to a node", text: "Walk clockwise from the key's position; the first node you meet owns the key. If you run off the end, wrap around to the lowest node." },
          { title: "5. Look up efficiently", text: "Keep the node positions in a sorted array and use binary search for the first position greater than or equal to the key's hash: O(log N) per lookup." }
        ] },
        { t: "h", text: "A worked example on a ring of 0 to 99" },
        { t: "p", text: "Use a tiny ring so we can do it by hand. Three nodes sit at A = 20, B = 50, C = 80. A node owns the keys in the arc **ending at its position and starting just after the previous node**: A owns (80, 20] which wraps around, B owns (20, 50], C owns (50, 80]. Six keys with hashed positions:" },
        { t: "table", head: ["Key", "Hash position", "Next node clockwise", "Owner"], rows: [
          ["k1", "5", "A at 20", "A"],
          ["k2", "15", "A at 20", "A"],
          ["k3", "35", "B at 50", "B"],
          ["k4", "55", "C at 80", "C"],
          ["k5", "70", "C at 80", "C"],
          ["k6", "90", "wraps past 99 to A at 20", "A"]
        ], caption: "Initial placement: A has k1, k2, k6; B has k3; C has k4, k5." },
        { t: "diagram", dir: "LR", caption: "The ring flattened into a line (positions 0 to 99, wrapping from 99 back to 0). Each key belongs to the first node at or after it.", nodes: [
          { id: "k1", label: "k1 @5", kind: "storage" },
          { id: "k2", label: "k2 @15", kind: "storage" },
          { id: "a", label: "Node A @20", kind: "db" },
          { id: "k3", label: "k3 @35", kind: "storage" },
          { id: "b", label: "Node B @50", kind: "db" },
          { id: "k4", label: "k4 @55", kind: "storage" },
          { id: "k5", label: "k5 @70", kind: "storage" },
          { id: "c", label: "Node C @80", kind: "db" },
          { id: "k6", label: "k6 @90", kind: "storage", sub: "wraps to A" }
        ], edges: [
          { from: "k1", to: "a" }, { from: "k2", to: "a" }, { from: "k3", to: "b" }, { from: "k4", to: "c" }, { from: "k5", to: "c" }, { from: "k6", to: "a", label: "wrap", dashed: true }
        ] },
        { t: "h", text: "Adding a node" },
        { t: "p", text: "Add node D at position 65. D takes ownership of the arc (50, 65], carved out of C's arc. The only key in that arc is k4 at 55, which moves from C to D. **Keys k1, k2, k3, k5, k6 do not move**: 1 of 6 keys moved, and it moved only between the new node and its clockwise neighbour. The data transfer can be done by C streaming that range to D." },
        { t: "h", text: "Removing (or losing) a node" },
        { t: "p", text: "Now remove B at 50. B's arc (20, 50] is absorbed by the next node clockwise, C. Key k3 at 35 moves from B to C. No other key moves. If B crashed rather than left politely, the same thing happens as soon as clients and peers learn it is gone, except that B's data must come from replicas ([[replication]])." },
        { t: "calc", title: "Same event, two schemes: add the 4th node to a 3-node cluster", lines: [
          { label: "Modulo hashing, keys 1 to 12, 3 nodes -> 4 nodes", expr: "key mod 3 vs key mod 4", result: "unchanged: keys 1, 2, 12" },
          { label: "Keys that move under modulo", expr: "12 - 3", result: "9 of 12 = 75 percent" },
          { label: "Theoretical minimum movement", expr: "1 / 4 of the keys go to the new node", result: "25 percent (3 of 12)" },
          { label: "Consistent hashing (expected)", expr: "about 1 / (N+1)", result: "about 25 percent, all to the new node" },
          { label: "Simulation, 100,000 keys, 100 virtual nodes per server (MD5 positions)", expr: "3 -> 4 servers", result: "about 27 percent moved vs 75 percent for mod" }
        ], note: "Modulo moves n/(n+1) of the keys when growing from n to n+1 nodes (75 percent for 3 to 4, 99 percent for 99 to 100). Consistent hashing moves about 1/(n+1). The simulation numbers are from a quick local run and vary a little with the hash function." },
        { t: "viz", id: "consistent-hashing", caption: "Add and remove nodes, change virtual-node counts, and watch exactly which keys move compared with modulo hashing." },
        { t: "code", lang: "python", code: "import bisect, hashlib\n\ndef h(s):                                   # position on a 32-bit ring\n    return int(hashlib.md5(s.encode()).hexdigest(), 16) % (2 ** 32)\n\nclass Ring:\n    def __init__(self, nodes, vnodes=100):\n        # each physical node appears at many positions (virtual nodes)\n        self.ring = sorted((h(f\"{n}#{i}\"), n) for n in nodes for i in range(vnodes))\n        self.points = [p for p, _ in self.ring]\n\n    def lookup(self, key, replicas=3):\n        i = bisect.bisect_left(self.points, h(key)) % len(self.ring)   # first point >= hash, wrapping\n        owners = []\n        while len(owners) < replicas:                                   # walk clockwise, skip duplicate physical nodes\n            node = self.ring[i % len(self.ring)][1]\n            if node not in owners:\n                owners.append(node)\n            i += 1\n        return owners\n\nring = Ring([\"A\", \"B\", \"C\", \"D\"])\nprint(ring.lookup(\"user:42\"))                # a preference list of 3 distinct physical nodes", caption: "About 20 lines. Adding a node means inserting its virtual-node positions into the sorted list and streaming the affected ranges." }
      ]
    },
    {
      id: "vnodes",
      title: "Virtual nodes: fixing uneven load",
      blocks: [
        { t: "p", text: "With one position per node, the ring is a few random points, and random points split a circle very unevenly: one node may own 40 percent of the space and another 10 percent. In the simulation above with just one position per server, four servers ended up with roughly 31, 30, 28 and 10 percent of the keys. Worse, when a node dies, **all** its load falls on its single clockwise neighbour, which may then fall over too (a cascading failure)." },
        { t: "p", text: "The fix is **virtual nodes (vnodes)**: each physical node is hashed to many positions (`A#0`, `A#1`, ... `A#127`) scattered around the ring. Each physical node now owns many small arcs. Three effects:" },
        { t: "list", items: [
          "**Smoother balance.** With v tokens per node, the load imbalance shrinks roughly with the square root of v. Around 100 to 256 virtual nodes per server give single-digit-percent imbalance. In the simulation, 100 vnodes per server gave 27, 25, 25 and 24 percent.",
          "**Failure load spreads.** When a node dies, its many small arcs go to many different neighbours, so every survivor takes a small share instead of one node taking all of it.",
          "**Heterogeneity.** A machine with twice the capacity gets twice as many virtual nodes.",
          "**Faster rebuilds.** A joining node streams small ranges from many peers in parallel."
        ] },
        { t: "p", text: "The cost: more metadata (N times v ring entries), more ranges to track and repair, and more complexity for operations that operate on ranges. Cassandra historically defaulted to 256 tokens per node and lowered the default to 16 in version 4.0 with a smarter token allocation algorithm, because large vnode counts made repair and streaming slow and reduced availability for some multi-node failure scenarios. Treat the right number as a tuning decision, not a constant." },
        { t: "compare", title: "One token per node vs virtual nodes", items: [
          { name: "One token per node", pros: ["Tiny ring, trivial bookkeeping", "Simple ranges, easy to reason about and repair", "Can be balanced manually by choosing tokens"], cons: ["Random placement is uneven", "A failure dumps load on one neighbour", "Adding a node splits one arc, a single hot source"], useWhen: "Small, hand-managed clusters with carefully assigned tokens." },
          { name: "Virtual nodes", pros: ["Statistically even load", "Failure load shared across many nodes", "Capacity-weighted placement"], cons: ["More metadata and more ranges", "Repair and streaming touch many ranges", "More chance a replica set shares a failure domain unless allocation is smart"], useWhen: "Most dynamic clusters: Dynamo-style stores, cache fleets, object stores." }
        ] }
      ]
    },
    {
      id: "replication-on-ring",
      title: "Replication on the ring",
      blocks: [
        { t: "p", text: "Dynamo, Cassandra and Riak use the ring for replication as well as placement. For a replication factor of N = 3, a key is stored on its owning node (the **coordinator**) and on the next two **distinct physical nodes** clockwise. That list of nodes is the key's **preference list**. Because vnodes can place the same physical node twice in a row, the walk skips positions that belong to a physical node already chosen, as in the code above. Production systems go further and skip nodes in the same rack or availability zone so that replicas are in different failure domains ([[replication]])." },
        { t: "diagram", dir: "LR", caption: "Replication factor 3 on a four-node ring in the order A, B, C, D. A key hashes between B and C, so C is the coordinator and the two next nodes clockwise, D and A, hold replicas.", nodes: [
          { id: "key", label: "Key X",kind: "client", sub: "hash lands before C" },
          { id: "c", label: "Node C", kind: "db", sub: "coordinator, replica 1" },
          { id: "d", label: "Node D", kind: "db", sub: "replica 2" },
          { id: "a", label: "Node A", kind: "db", sub: "replica 3" },
          { id: "b", label: "Node B", kind: "db", sub: "not in k4's list" }
        ], edges: [
          { from: "key", to: "c", label: "first clockwise" }, { from: "c", to: "d", label: "next clockwise" }, { from: "d", to: "a", label: "next clockwise" }, { from: "a", to: "b", label: "ring continues", dashed: true }, { from: "b", to: "c", dashed: true }
        ] },
        { t: "p", text: "Reads and writes then use quorums over the preference list: write to W of the 3, read from R of the 3, with W + R > 3 for overlap ([[quorums]]). If a node in the list is down, Dynamo and Riak can use a **sloppy quorum** with **hinted handoff**: the write goes to the next healthy node on the ring with a hint to forward it to the intended owner when it returns. Cassandra also stores hints (on the coordinator), but they do not count toward a normal quorum. Membership itself (who is on the ring, who is down) is spread by [[gossip-protocol]] so there is no central coordinator, and divergence between replicas is reconciled with Merkle trees ([[merkle-anti-entropy]])." }
      ]
    },
    {
      id: "variants",
      title: "Alternatives: jump hash, rendezvous hashing, Maglev, and fixed slots",
      blocks: [
        { t: "p", text: "A ring is not the only way to get minimal movement. Know these four, and when each is the better fit." },
        { t: "h", text: "Rendezvous (highest random weight) hashing" },
        { t: "p", text: "For each key, compute a score `hash(node, key)` for every node and pick the node with the **highest score**. When a node is added, it wins only the keys for which its score is the new highest, so only those keys move (about 1/(N+1)). When a node is removed, only its keys move, each to whichever node scored second highest, which spreads the load naturally without virtual nodes. Pros: very simple, no ring data structure, balances well, and weights are easy (scale the score). Cons: O(N) hashes per lookup, so it suits small N (tens to hundreds): CDN edge node selection, load balancing pools, picking among a few cache servers." },
        { t: "h", text: "Jump consistent hash" },
        { t: "p", text: "A tiny algorithm from Google (Lamping and Veach, 2014) that maps a 64-bit key to a bucket number in `0..N-1` using no memory and O(log N) time, with perfectly even distribution and minimal movement when you **grow** N. The limitation: buckets must be numbered 0 to N-1, so you can add or remove only the **last** bucket. You cannot remove an arbitrary failed node. It fits systems where shards are numbered and only grow, for example mapping to database shard numbers, but not dynamic caches whose servers come and go." },
        { t: "code", lang: "python", code: "def jump_hash(key: int, num_buckets: int) -> int:\n    b, j = -1, 0\n    while j < num_buckets:\n        b = j\n        key = (key * 2862933555777941757 + 1) & 0xFFFFFFFFFFFFFFFF\n        j = int((b + 1) * (float(1 << 31) / float((key >> 33) + 1)))\n    return b\n\n# growing from 4 to 5 buckets: a key either stays or moves to the NEW bucket 4, never between old buckets.", caption: "Jump consistent hash. A handful of lines, no state." },
        { t: "h", text: "Maglev hashing" },
        { t: "p", text: "Google's software load balancer builds a fixed-size lookup table (a large prime size) populated by a permutation scheme so that each backend gets nearly equal slots and a backend change disrupts few entries. Lookups are O(1) array reads, ideal for packet-rate load balancing. Disruption is somewhat higher than a ring's minimum, a trade accepted for speed and evenness ([[load-balancing]])." },
        { t: "h", text: "Fixed hash slots (a pre-sharded ring)" },
        { t: "p", text: "Choose a large fixed number of slots up front, hash each key to a slot (`CRC16(key) mod 16384` in Redis Cluster), and maintain an explicit table that assigns slots to nodes. Adding a node means reassigning some slots and migrating exactly those slots. It is consistent hashing in spirit with a directory ([[sharding-partitioning]]) and is easy to operate, to observe and to reason about. Many databases (Redis Cluster, Couchbase vBuckets, Elasticsearch's fixed primary shard count, Kafka partitions) rely on this idea." },
        { t: "table", head: ["Scheme", "Lookup cost", "Memory", "Arbitrary node add/remove", "Notes"], rows: [
          ["mod N", "O(1)", "none", "Yes, but 1 - 1/N of keys move", "Fine for fixed N only"],
          ["Hash ring + vnodes", "O(log (N x v))", "N x v entries", "Yes", "Dynamo, Cassandra, memcached clients (ketama), Riak"],
          ["Rendezvous (HRW)", "O(N)", "none", "Yes", "Simple; good for small N; weights easy"],
          ["Jump hash", "O(log N)", "none", "Only add or remove the last bucket", "Perfect balance; numbered shards"],
          ["Maglev", "O(1)", "table of about 65k entries or more", "Yes, with small disruption", "Load balancers"],
          ["Fixed slots + map", "O(1)", "slot table", "Yes, move slots explicitly", "Redis Cluster, Couchbase, Kafka partitions"]
        ], caption: "Choosing among minimal-disruption schemes." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs, pitfalls and limits of the ring",
      blocks: [
        { t: "list", items: [
          "**Hot keys are not fixed.** Hashing balances the number of keys, not the traffic per key. One celebrity key still lands on one node (and its replicas). Mitigate with caching, key splitting or extra replicas for hot keys ([[resharding-hotspots]]).",
          "**Data movement is still real.** \"Only 1/N of keys move\" is a big win over mod N, but it is still real data to stream, throttle and verify. Plan bootstrap and decommission as operations with rate limits.",
          "**Stale ring views.** Clients, routers and nodes may disagree about membership for a moment, so a key may be written to the old owner during a transition. Systems add versioned membership, forwarding and repair to tolerate it.",
          "**Failure domains.** Naive clockwise replication can put all replicas in one rack. Use rack- and zone-aware placement.",
          "**Range queries are lost.** Hashing destroys key order, so ranges and prefixes scatter across the ring. If you need ordered scans, use range partitioning with splits (HBase, Spanner).",
          "**Vnode count is a trade.** More vnodes improve balance but increase metadata and repair work.",
          "**Not a replacement for load balancing awareness.** Heterogeneous nodes need weights; overloaded nodes need bounded-load variants (consistent hashing with bounded loads, as used in some load balancers, caps each node's share and spills the excess to the next node).",
          "**Hash function quality.** Use a well-distributed non-cryptographic hash (Murmur3, xxHash) or MD5-like; do not use Java's raw `hashCode()` or sequential ids as ring positions."
        ] },
        { t: "callout", kind: "sde2", title: "Consistent hashing is a means, not the point", text: "The goal is **stable assignment under membership change**. State that goal first, then pick the mechanism. For a cache fleet with churn, a ring with vnodes. For a few CDN edges, rendezvous. For numbered database shards that only grow, jump hash or fixed slots. Showing that you can choose, rather than reciting the ring, is the SDE-2 signal." }
      ]
    },
    {
      id: "real-world",
      title: "Where it is used",
      blocks: [
        { t: "list", items: [
          "**Amazon Dynamo (2007)** introduced the vnode ring with preference lists and sloppy quorums for the shopping cart; **DynamoDB** is a different, managed system (it hash-partitions on the partition key and splits partitions automatically) and its internals are not the same as the paper.",
          "**Apache Cassandra and ScyllaDB:** a token ring with virtual nodes and the partitioner (Murmur3 by default) hashing the partition key; replication strategies place replicas on successive ring positions across racks and datacenters.",
          "**Riak** follows the Dynamo design closely, using a fixed number of ring partitions (vnodes) mapped to physical nodes.",
          "**Memcached client libraries:** libketama popularised ring-based client-side sharding so that adding a memcached server invalidates only a fraction of cached keys ([[distributed-cache]], [[cs-distributed-cache]]).",
          "**CDNs:** the idea was born at Akamai (the 1997 paper and the company's founding work); edge clusters use consistent or rendezvous hashing to map URLs to caches so that each object is cached on few servers ([[cdn]]).",
          "**Load balancers and service meshes:** Envoy supports ring-hash and Maglev load-balancing policies for session affinity; HAProxy offers consistent hashing options ([[load-balancing]]).",
          "**Object stores and distributed file systems:** OpenStack Swift uses a ring to map objects to devices; Ceph's CRUSH is a related deterministic placement algorithm that takes failure domains into account ([[object-storage]]).",
          "**Kafka** assigns messages to partitions by hashing the key (a fixed partition count, not a ring), and consumer group rebalancing is a separate assignment problem ([[kafka-deep-dive]])."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"With hash mod N, changing the number of nodes remaps almost every key, for example 75 percent when going from 3 to 4, which wipes a cache or forces a huge data migration. Consistent hashing puts nodes and keys on the same hash ring and assigns each key to the first node clockwise. Adding a node takes over only one arc, so about 1/N of keys move, and removing a node hands its arc to its neighbour. Because a few random points are uneven, each server gets many virtual nodes for balanced load and spread-out failure impact. For replication, a key goes to the next N distinct nodes clockwise. It is used in Dynamo, Cassandra, memcached clients and CDNs.\"" },
        { t: "p", text: "Bring it up whenever the design says \"shard by key\" with nodes that come and go: distributed cache, key-value store, object store, sharded database, sticky load balancing, chat connection routing ([[cs-distributed-cache]], [[cs-key-value-store]], [[cs-url-shortener]], [[cs-chat-system]], [[cs-object-store]]). Draw the ring, put three nodes and a few keys on it, and show what moves when you add one." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"What happens when a node fails?\"** Its arcs fall to the next nodes clockwise (spread over many with vnodes); replicas already hold its data; hinted handoff covers writes during the outage.",
          "**\"How do you handle a hot key?\"** Consistent hashing does not; cache, replicate the hot key to more nodes, or split it with a suffix.",
          "**\"How many virtual nodes?\"** Enough for even balance (about 100 to 256 in classic designs, fewer with smarter allocation); trade against metadata and repair cost.",
          "**\"How do clients know the ring?\"** Smart clients hold a copy refreshed from a coordination service or gossip; or a router tier holds it ([[service-discovery]]); membership changes are versioned.",
          "**\"Why not just use a database of key to node mappings?\"** A directory works and gives full control, but it is a critical, scaled service; the ring computes placement with no lookup.",
          "**\"Compare with rendezvous or jump hash.\"** Rendezvous: simple, O(N), weights easy. Jump: no memory, perfect balance, but only grows from the end."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Using one token per node and expecting balance.** Always use virtual nodes or carefully assigned tokens.",
          "**Hashing with a weak function or a per-process-seeded hash** (some languages randomise string hashes between runs). Every client must compute identical positions, so use a stable, specified hash function and encode the algorithm and parameters in your client library.",
          "**Different clients with different vnode counts or node names,** which silently disagree on ownership. Standardise on a shared library.",
          "**Adding many nodes at once without throttling streaming,** which saturates the network and slows production traffic.",
          "**Ignoring replica placement across failure domains,** so one rack failure removes all copies of a key.",
          "**Assuming consistent hashing gives consistency.** The name is about stable assignment, not about consistency in the CAP or ACID sense.",
          "**Forgetting that caches warm slowly.** Even a perfect 1/N move means 1/N cold cache; stagger changes and consider pre-warming.",
          "**Using the ring where range scans are needed.** Choose range partitioning instead ([[sharding-partitioning]])."
        ] }
      ]
    }
  ],
  takeaways: [
    "hash(key) mod N remaps about n/(n+1) of keys when you grow from n to n+1 nodes: 75 percent for 3 to 4. That wipes caches and forces massive data migration.",
    "Consistent hashing places nodes and keys on a circular hash space; a key belongs to the first node clockwise. Adding or removing a node moves only the keys in its arc, about 1/N of the total.",
    "Virtual nodes give each physical node many ring positions, which evens out load, spreads failure impact, supports weighted capacity and parallelises streaming, at the cost of more metadata.",
    "Replication on the ring means storing a key on the next N distinct physical nodes clockwise (the preference list), ideally across racks or zones, combined with quorums and hinted handoff.",
    "Rendezvous hashing is simpler and O(N) per lookup; jump hash needs no memory but only supports growing and shrinking at the end; Maglev trades a little disruption for O(1) lookup; fixed slots with a map are the pragmatic operational choice.",
    "Consistent hashing balances key counts, not traffic: hot keys still need caching or splitting. It also gives up range queries.",
    "Used by Dynamo, Cassandra, Riak, memcached clients, CDNs, Envoy ring-hash and object stores."
  ],
  interviewQuestions: [
    { q: "Explain consistent hashing and why it is better than hash mod N for a cache cluster.", level: "SDE-2", hint: "What fraction of keys move when you add a server?", answer: ["Mod N: changing N remaps about n/(n+1) of keys, so a 3 to 4 server change invalidates roughly 75 percent of the cache and stampedes the database.", "Ring: hash nodes and keys onto the same circle; each key goes to the first node clockwise.", "Adding a node takes only the arc between it and its predecessor, about 1/N of keys; removing a node hands its arc to the next node.", "Virtual nodes smooth the load.", "Mention cache warm-up and stampede protection ([[cache-pitfalls]])."] },
    { q: "How do virtual nodes work, and what problem do they solve?", level: "SDE-2", hint: "Random points on a circle are uneven.", answer: ["Each physical node is hashed at many positions; each position is a vnode owning a small arc.", "Evens out load: imbalance shrinks roughly with the square root of the number of vnodes.", "On failure the dead node's arcs go to many different neighbours, avoiding a cascade onto one node.", "Supports weighted capacity (more vnodes for bigger machines).", "Costs: more metadata, more ranges to repair and stream."] },
    { q: "Design the key placement for a 100-node key-value store with replication factor 3 and rack awareness.", level: "SDE-2", hint: "Preference list and failure domains.", answer: ["Ring with vnodes; hash the key to find the coordinator.", "Preference list: walk clockwise, taking the next distinct physical nodes and skipping nodes that share a rack or zone with a chosen replica.", "Quorum reads and writes (W=2, R=2) over the list; hinted handoff when a node is down.", "Gossip for membership; Merkle-tree anti-entropy for repair.", "Add nodes gradually, throttling streaming; hot keys handled by caching."] },
    { q: "When would you pick rendezvous hashing or jump hash over a ring?", level: "SDE-2", hint: "How many nodes, and do they come and go arbitrarily?", answer: ["Rendezvous: small N (tens), simple code, no data structure, easy weights; O(N) per lookup is fine. CDN edge selection, backend pools.", "Jump hash: numbered shards that only grow or shrink at the end, zero memory, perfect balance; cannot remove an arbitrary failed node.", "Ring with vnodes: dynamic membership with failures and large N, as in Dynamo-style stores and cache fleets.", "Fixed slots plus an explicit map if you want operational simplicity."] }
  ],
  quiz: [
    { q: "A cache cluster uses key mod 3. You add a fourth server and switch to key mod 4. Approximately what fraction of keys now map to a different server, and what is the practical effect?", options: ["About 25 percent, with a small bump in misses", "About 75 percent, causing a large burst of cache misses on the database", "None, since keys are stable", "About 50 percent, which is fine for any system"], answer: 1, explain: "A key keeps its server only when key mod 3 equals key mod 4, which is about one in four keys. So roughly 3/4 move. In a cache that is a flood of misses to the database. Consistent hashing would move about 1/4, all to the new server." },
    { q: "On a ring with nodes A@20, B@50, C@80 (positions 0 to 99), where does a key hashing to 95 live, and which key set moves if node D is added at 65?", options: ["C owns 95; keys between 50 and 65 move to D", "A owns 95 (wrapping around); keys in (50, 65] move from C to D", "B owns 95; all keys move", "D owns everything above 65"], answer: 1, explain: "Going clockwise from 95 you wrap past 99 to 0 and reach A at 20. Adding D at 65 splits C's arc (50, 80] and D takes (50, 65], so only keys in that interval move, from C to D." },
    { q: "With one position per server, one node's removal causes its clockwise neighbour to double its load and fail in turn. What design change prevents this cascade?", options: ["Give each physical server many virtual nodes so its arcs spread among many neighbours", "Use mod N hashing instead", "Use a stronger hash function", "Add a second ring"], answer: 0, explain: "Virtual nodes scatter each server's ownership around the ring, so when it fails, its arcs transfer to many different servers, each absorbing a small increment. A stronger hash alone does not fix the structural issue of one neighbour inheriting the whole arc." },
    { q: "You have 64 numbered database shards that will grow to 128, 256 and so on, and you never remove a shard out of order. Which scheme is the most economical?", options: ["A ring with 1,000 vnodes per shard", "Rendezvous hashing over all shards", "Jump consistent hash", "Hash mod N with periodic full migrations"], answer: 2, explain: "Jump hash needs no memory, balances perfectly and moves the minimum when buckets are added at the end, which matches shards that only grow. It cannot remove arbitrary buckets, but this scenario never needs that. Rendezvous costs O(N) per lookup and mod N reshuffles everything." },
    { q: "A viral item causes one cache node to hit 100 percent CPU even though keys are evenly spread across the ring. Why does consistent hashing not help, and what does?", options: ["The ring is unbalanced; add more virtual nodes", "The hash function is broken; replace it", "Consistent hashing cannot be used with caches", "The ring balances key counts, not traffic per key; replicate or cache the hot key more widely, or split it into suffixed copies"], answer: 3, explain: "A single key always maps to the same node, no matter how well the ring balances the number of keys. Hot keys need extra replicas, a local client cache or key splitting. More vnodes would not change where this key lives." },
    { q: "In a Dynamo-style store with replication factor 3, why does the preference-list walk skip ring positions that belong to a physical node already chosen?", options: ["To make lookups faster", "Because virtual nodes of the same server can be adjacent, and two replicas on one machine would not protect against its failure", "To reduce the number of vnodes", "Because the ring forbids duplicates"], answer: 1, explain: "With vnodes, the next positions clockwise may belong to the same physical machine. Counting them as separate replicas would put several copies on one server, so one failure could lose them all. Skipping duplicates (and ideally same-rack nodes) ensures replicas live on distinct failure domains." }
  ],
  flashcards: [
    { front: "Problem with hash mod N", back: "Changing N remaps about n/(n+1) of keys (75 percent for 3 to 4), causing mass cache misses or data movement." },
    { front: "Consistent hashing in one sentence", back: "Hash nodes and keys onto a circle; each key belongs to the first node clockwise, so a membership change moves only about 1/N of keys." },
    { front: "Virtual nodes", back: "Many ring positions per physical node, for balanced load, failure load spread across many nodes and capacity weighting." },
    { front: "Preference list", back: "The list of N distinct physical nodes clockwise from a key's position that store its replicas." },
    { front: "Rendezvous hashing", back: "Choose the node with the highest hash(node, key). Minimal movement, no ring, O(N) per lookup, easy weights." },
    { front: "Jump consistent hash", back: "Stateless O(log N) algorithm mapping a key to a bucket 0..N-1 with perfect balance; supports growth only at the end." },
    { front: "What does a node removal do on the ring?", back: "Its arcs pass to the next nodes clockwise (many neighbours with vnodes); replicas already hold the data." },
    { front: "Hinted handoff", back: "A healthy node temporarily accepts writes for a down replica and forwards them when it returns, used with sloppy quorums." },
    { front: "Does consistent hashing handle hot keys?", back: "No. It balances key counts, not request rates; use caching, replication or key splitting." },
    { front: "Fixed hash slots", back: "A fixed number of slots (Redis Cluster uses 16,384) mapped to nodes by a table; rebalancing moves whole slots." },
    { front: "Who invented consistent hashing?", back: "Karger et al. at MIT, 1997, for distributed web caching; later the basis for Akamai and Dynamo-style stores." }
  ],
  resources: [
    { title: "Consistent Hashing and Random Trees", url: "https://www.cs.princeton.edu/courses/archive/fall09/cos518/papers/chash.pdf", type: "paper", author: "Karger et al.", why: "The original 1997 paper; read the introduction for the motivation and the definition of a view-consistent hash.", free: true },
    { title: "Dynamo: Amazon's Highly Available Key-value Store", url: "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf", type: "paper", author: "DeCandia et al.", why: "Section 4.2 on partitioning and virtual nodes is the canonical engineering use of the ring.", free: true },
    { title: "A Fast, Minimal Memory, Consistent Hash Algorithm (Jump Hash)", url: "https://arxiv.org/abs/1406.2294", type: "paper", author: "Lamping and Veach", why: "Short paper with the 5-line algorithm and the exact movement guarantees.", free: true },
    { title: "Maglev: A Fast and Reliable Software Network Load Balancer", url: "https://research.google/pubs/maglev-a-fast-and-reliable-software-network-load-balancer/", type: "paper", author: "Eisenbud et al.", why: "Google's lookup-table consistent hashing for load balancers; contrast with the ring.", free: true },
    { title: "Implementing efficient consistent hashing (Ably)", url: "https://ably.com/blog/implementing-efficient-consistent-hashing", type: "article", author: "Ably Engineering", why: "Practical engineering article on building a ring and avoiding common pitfalls.", free: true },
    { title: "Apache Cassandra: Dynamo architecture", url: "https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html", type: "docs", author: "Apache Cassandra", why: "How tokens, vnodes and replication strategies appear in a production database.", free: true }
  ],
  viz: ["consistent-hashing"]
});
