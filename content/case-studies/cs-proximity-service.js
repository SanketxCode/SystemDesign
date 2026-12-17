SDH.addTopic({
  id: "cs-proximity-service",
  track: "case-studies",
  kind: "case-study",
  title: "Design Yelp / Proximity Service",
  subtitle: "Find the good coffee shops within 1 km among 200 million places, in milliseconds, without scanning the planet.",
  level: 2,
  minutes: 50,
  importance: 2,
  tags: ["yelp", "proximity", "geohash", "quadtree", "s2", "geo-search", "read-heavy", "ranking"],
  prereqs: ["geospatial-indexing", "indexing", "caching-fundamentals", "back-of-envelope"],
  related: ["cs-uber", "cs-food-delivery", "cs-hotel-booking", "search-engines", "sharding-partitioning", "resharding-hotspots", "cache-pitfalls", "change-data-capture", "replication", "cdn", "replication-lag-patterns"],
  summary: "A proximity service returns nearby places for a location and radius. Because places rarely move and reads dominate writes, the design is a compact geo index that fits in memory, replicated widely, with a place database behind it, a slow update pipeline, and a ranking layer. The interview turns on choosing between geohash, quadtree and S2, expanding the search radius, and handling dense cities.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are building the 'near me' backend of an app like Yelp or Google Places. A user's phone sends a location and a radius (and maybe a category such as 'coffee'), and we return the places within it, ranked, with names, ratings and distances. Business owners can add and edit their listings, and users can read details and reviews." },
        { t: "p", text: "The defining property is that **the data hardly moves**. A restaurant's coordinates change almost never, edits are rare, and a search can be a few minutes stale without anyone noticing. Contrast this with [[cs-uber]], where positions change every few seconds. That difference flips the design: we build a read-optimized index, replicate it heavily, and update it lazily." },
        { t: "callout", kind: "analogy", title: "Why not just compare every point", text: "Finding the nearest shops by computing the distance to all 200 million is like finding a word by reading the whole dictionary. A spatial index divides the map into labeled squares so we only open the pages near our own square." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Search places by location and radius, optionally by category or keyword", "Radius choices such as 0.5, 1, 2, 5, 20 km"],
          ["Functional", "Return ranked results with distance, rating, open status", "Paginated"],
          ["Functional", "View place details, photos, reviews", "Read path"],
          ["Functional", "Owners add, update or remove a place", "Visible in search within minutes (not instantly)"],
          ["Non-functional", "Search p99 under 100 ms", "Read-heavy"],
          ["Non-functional", "High availability and horizontal read scalability", "99.99% on search"],
          ["Non-functional", "Eventual consistency for listing updates", "Minutes is acceptable"],
          ["Non-functional", "Scale to 200M places and 100M daily users", "Global"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Writing and moderating reviews in depth, check-ins, messaging.",
          "Turn-by-turn navigation and map tiles.",
          "Personalized recommendation models (we describe the ranking hook).",
          "Tracking moving objects (see [[cs-uber]])."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Is the radius fixed by the user, or should we expand until we have enough results? (Both: user radius, with expansion when too few.)",
          "Do businesses move often? (No.)",
          "How fresh must edits be? (Within minutes is fine.)",
          "Is text search (name, menu items) needed alongside geo? (Category and name basics; rich text goes to a search engine.)",
          "Straight-line distance or travel time? (Straight-line for search; travel time is an optional annotation.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **200 million places** worldwide, **100 million daily active users** each running **5 searches**, peak **3x** average, a place record of about **1 KB** (name, address, category, hours, rating summary), an index entry of about **32 B** (geohash, place id, lat/lng, rating summary, a few filter bits), **1%** of places edited per day, **20 results** per page." },
        { t: "calc", title: "Proximity service: queries, storage, index size", lines: [
          { label: "Searches per day", expr: "1e8 x 5", result: "5e8" },
          { label: "Average search QPS", expr: "5e8 / 86,400", result: "~5,800 /s" },
          { label: "Peak search QPS (3x)", expr: "5,800 x 3", result: "~17,400 /s" },
          { label: "Place data", expr: "2e8 x 1 KB", result: "2e11 B = 200 GB" },
          { label: "Geo index size", expr: "2e8 x 32 B", result: "6.4e9 B = ~6.4 GB" },
          { label: "Index with secondary structures (3x overhead)", expr: "6.4 GB x 3", result: "~19 GB (fits in one server's RAM)" },
          { label: "Place updates per day", expr: "2e8 x 1%", result: "2e6" },
          { label: "Average update rate", expr: "2e6 / 86,400", result: "~23 /s" },
          { label: "Read to write ratio", expr: "5e8 / 2e6", result: "250 : 1" },
          { label: "Response bandwidth at peak", expr: "17,400 x 20 results x 500 B", result: "~174 MB/s = ~1.4 Gbps" },
          { label: "Search replicas at 2,000 QPS each", expr: "17,400 / 2,000", result: "~9 (run 15+ for headroom and regions)" }
        ], note: "Assumptions: 200M places, 100M DAU, 5 searches per user, 3x peak, 1 KB per place, 32 B per index entry, 1% daily edits, 20 results of about 500 B in a response, 2,000 queries per second per replica. The index overhead factor is a planning guess." },
        { t: "viz", id: "estimation-calculator", caption: "Check that doubling places to 400M still leaves the index small enough to replicate everywhere." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**The geo index is tiny (single-digit GB).** Do not shard it for capacity. Replicate the whole index to every search server and scale reads by adding replicas.",
          "**Reads outnumber writes 250 to 1**, so optimize the read path and update the index in the background.",
          "**Writes are trivial (23 per second)**, so any database can take them; choose for modeling and operations.",
          "**The load is CPU and latency on reads**: 17,400 queries per second with filtering and ranking, which caching helps for popular places.",
          "**Place details (200 GB) are the bigger dataset** and can be sharded by place id and cached."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "code", lang: "json", caption: "GET /v1/places/nearby?lat=12.9716&lng=77.5946&radius_m=1000&category=coffee&limit=20", code: `{
  "results": [
    { "place_id": "pl_88a1", "name": "Third Wave", "category": "coffee",
      "location": { "lat": 12.9721, "lng": 77.5933 }, "distance_m": 150,
      "rating": 4.5, "rating_count": 812, "open_now": true }
  ],
  "next_cursor": "eyJzY29yZSI6MC44MSwiaWQiOiJwbF83N2IifQ",
  "searched_radius_m": 1000
}` },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/places/nearby", "Search", "Public or token; rate limited; cacheable by cell"],
          ["GET /v1/places/{id}", "Details", "CDN cacheable with ETag"],
          ["POST /v1/places", "Owner creates a place", "Authenticated, idempotency key, verification pending"],
          ["PATCH /v1/places/{id}", "Edit", "Owner only, optimistic version (If-Match)"],
          ["DELETE /v1/places/{id}", "Remove", "Soft delete, tombstone to the index"],
          ["GET /v1/places/{id}/reviews?cursor=", "Reviews", "Cursor pagination"]
        ], caption: "Endpoints." },
        { t: "p", text: "Design notes. Radius is capped (say 50 km) and limit is capped (50), so a request cannot ask for the world. Pagination is **cursor-based** on the (score, place id) tuple; offset pagination over a ranked list is expensive and unstable ([[api-design-best-practices]]). Writes carry an `Idempotency-Key` and version preconditions ([[idempotency-exactly-once]]); a stale edit returns `412`. Errors: `400` for coordinates out of range, `429` with `Retry-After`, `503` with a fallback to cached results. The response echoes `searched_radius_m` because the server may expand or shrink it." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Two data sets with different needs: the **place record** (source of truth, moderate size, owner edits) and the **geo index** (derived, tiny, read constantly)." },
        { t: "code", lang: "sql", caption: "Source of truth and the simplest possible geo index.", code: `CREATE TABLE places (
  place_id    BIGINT PRIMARY KEY,
  owner_id    BIGINT, name VARCHAR(200), category INT,
  lat DOUBLE, lng DOUBLE,
  address VARCHAR(300), hours JSON,
  rating_avg DECIMAL(2,1), rating_count INT,
  status VARCHAR(12),          -- ACTIVE, PENDING, REMOVED
  version INT, updated_at TIMESTAMP
);
-- Geo index as a table: one row per (cell, place). Composite primary key.
CREATE TABLE geo_index (
  geohash   CHAR(6)  NOT NULL,   -- finest precision kept
  place_id  BIGINT   NOT NULL,
  category  INT      NOT NULL,
  lat FLOAT, lng FLOAT,          -- exact distance without reading places
  rating_avg DECIMAL(2,1), rating_count INT,  -- ranking inputs
  PRIMARY KEY (geohash, place_id)
);
-- Prefix search: WHERE geohash >= 'tdr1w' AND geohash < 'tdr1x'` },
        { t: "p", text: "A geohash is a base-32 string where sharing a longer prefix means being in the same smaller box, so an ordinary B-tree ([[indexing]]) answers 'everything in cell X' with a range scan on the prefix. Keep one row per place per cell; do **not** store a list of place ids in one column, because concurrent updates would then rewrite a growing blob." },
        { t: "h", text: "Database choice" },
        { t: "p", text: "The source of truth is a relational database: structured records, owner permissions, constraints, and a tiny write rate ([[sql-vs-nosql]]). Shard it by `place_id` only when size demands ([[sharding-partitioning]]); 200 GB plus indexes is still manageable on a primary with read replicas. Reviews are a much larger append-heavy set and fit a partitioned store keyed by `place_id`. For richer text search (name, cuisine words) use a search engine with geo fields ([[search-engines]]) that is fed from the same pipeline." },
        { t: "h", text: "Sharding the index, if ever" },
        { t: "compare", title: "Ways to distribute the index", items: [
          { name: "Replicate the full index everywhere", pros: ["Every server answers any query alone", "Trivial routing and failover"], cons: ["Each server holds all the data (about 20 GB with overhead)", "Updates must reach all replicas"], useWhen: "While the index fits in memory. Our choice." },
          { name: "Shard by geohash prefix (region)", pros: ["Each shard holds one region; query hits one or two shards"], cons: ["Hotspots: Manhattan and Tokyo dwarf the Sahara; border queries span shards"], useWhen: "When the index exceeds memory or regions need isolation. Split hot prefixes to finer ones ([[resharding-hotspots]])." },
          { name: "Shard by hash of place_id", pros: ["Even load"], cons: ["Every query must scatter to all shards and merge"], useWhen: "Rarely for geo; acceptable for heavy ranking over a small shard count." }
        ] }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1" },
        { t: "p", text: "`SELECT * FROM places WHERE lat BETWEEN a AND b AND lng BETWEEN c AND d` with indexes on each column. The database can use only one of the two range conditions efficiently and then filters a whole latitude strip that circles the planet. It works for thousands of places and fails at hundreds of millions." },
        { t: "h", text: "Version 2: a spatial index" },
        { t: "list", ordered: true, items: [
          "Encode each place into a cell (geohash or S2) and index by cell. A search looks only at cells near the user.",
          "Split reads from writes: a **search service** (stateless, holds the index in memory or reads replicas) and a **place service** that owns edits.",
          "Add a cache of cell contents and place details."
        ] },
        { t: "h", text: "Version 3" },
        { t: "list", ordered: true, items: [
          "An **update pipeline**: place edits flow through change data capture ([[change-data-capture]]) to an index builder that updates replicas.",
          "A **ranking** stage that reorders candidates using rating, popularity and distance.",
          "Multi-region read replicas of the index and places near users; CDN for photos ([[cdn]])."
        ] },
        { t: "diagram", caption: "Read path on top, write path at the bottom. They share only the database and the change stream.", dir: "LR", nodes: [
          { id: "u", label: "Mobile / web", kind: "client" },
          { id: "o", label: "Business owner", kind: "client" },
          { id: "lb", label: "Load balancer", kind: "lb" },
          { id: "s", label: "Search service", kind: "service", sub: "replicated" },
          { id: "idx", label: "Geo index", kind: "cache", sub: "in memory" },
          { id: "c", label: "Place cache", kind: "cache", sub: "Redis" },
          { id: "p", label: "Place service", kind: "service" },
          { id: "db", label: "Places DB", kind: "db", sub: "primary + replicas" },
          { id: "k", label: "Change stream", kind: "stream" },
          { id: "b", label: "Index builder", kind: "worker" },
          { id: "os", label: "Photos", kind: "storage" }
        ], edges: [
          { from: "u", to: "lb" },
          { from: "lb", to: "s", label: "nearby" },
          { from: "s", to: "idx", label: "cells" },
          { from: "s", to: "c", label: "details" },
          { from: "c", to: "db", label: "miss" },
          { from: "o", to: "lb" },
          { from: "lb", to: "p", label: "edits" },
          { from: "p", to: "db", label: "write" },
          { from: "p", to: "os", label: "upload" },
          { from: "db", to: "k", label: "CDC", dashed: true },
          { from: "k", to: "b", dashed: true },
          { from: "b", to: "idx", label: "apply", dashed: true },
          { from: "b", to: "c", label: "invalidate", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: nearby search" },
        { t: "sequence", caption: "Cells, candidates, exact distance, rank, hydrate.", actors: [{ id: "u", label: "Client" }, { id: "s", label: "Search svc" }, { id: "i", label: "Geo index" }, { id: "c", label: "Place cache" }, { id: "d", label: "Places DB" }], steps: [
          { from: "u", to: "s", text: "GET nearby(lat,lng,1km,coffee)" },
          { from: "s", to: "s", text: "pick precision for radius; compute cell + 8 neighbors" },
          { from: "s", to: "i", text: "fetch ids in those cells filtered by category" },
          { from: "i", to: "s", text: "candidates", dashed: true },
          { from: "s", to: "s", text: "haversine filter to radius; rank; take top 20", note: "cells are a square-ish superset of the circle" },
          { from: "s", to: "c", text: "multi-get details for 20 ids" },
          { from: "c", to: "d", text: "fill misses", note: "cache-aside" },
          { from: "s", to: "u", text: "results + next_cursor", dashed: true }
        ] },
        { t: "p", text: "Narration. The service turns the radius into a cell precision, reads nine cells, and gets a superset of the answer. It then computes exact distances (the index carries each place's coordinates) to discard places outside the circle, filters by category, ranks, and only then hydrates details for the shortlist, where closed places are dropped using the stored hours. Fetching full records for every candidate would waste most of the work." },
        { t: "h", text: "Core flow 2: a business update" },
        { t: "sequence", caption: "Updates propagate asynchronously.", actors: [{ id: "o", label: "Owner" }, { id: "p", label: "Place svc" }, { id: "d", label: "DB" }, { id: "k", label: "Change stream" }, { id: "b", label: "Index builder" }, { id: "i", label: "Index replicas" }], steps: [
          { from: "o", to: "p", text: "PATCH place (If-Match version)" },
          { from: "p", to: "d", text: "conditional update; commit" },
          { from: "p", to: "o", text: "200 (visible in search within minutes)", dashed: true },
          { from: "d", to: "k", text: "CDC event", dashed: true },
          { from: "k", to: "b", text: "consume in order per place_id" },
          { from: "b", to: "i", text: "remove old cell entry, add new, invalidate cache", note: "tombstones for deletes" }
        ] },
        { t: "p", text: "Narration. The write returns as soon as the database commits. The change stream keeps derived data consistent without dual writes. An owner reading their own listing should see the new value from the primary, even while search lags ([[replication-lag-patterns]])." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: geohash vs quadtree vs S2",
      blocks: [
        { t: "p", text: "All three turn a two-dimensional problem into something we can index. The background is in [[geospatial-indexing]]; here is the decision for this workload." },
        { t: "compare", title: "Spatial index options", items: [
          { name: "Geohash", pros: ["A short string: works in any database with a B-tree or in a hash map", "Easy to explain, shard and cache by prefix", "Neighbors are computable"], cons: ["Fixed grid regardless of density", "Cells are rectangles that narrow toward the poles; two close points across a boundary can share no prefix, so neighbors must be queried"], useWhen: "Default for static places. Our choice." },
          { name: "Quadtree", pros: ["Adapts to density: split a leaf when it exceeds, say, 100 places", "Nearest-K search is natural"], cons: ["An in-memory structure that must be built for all 200M places and rebuilt or carefully updated", "Harder to store in a database or shard; rebalancing under edits needs care"], useWhen: "When density varies wildly and K-nearest is the main query." },
          { name: "S2 (or H3)", pros: ["Cells on a sphere with roughly uniform area; Hilbert-curve ids give good locality in a 1D key", "A region (circle, polygon) can be covered with a mix of cell sizes"], cons: ["Library dependency and harder mental model", "Covering produces several ranges to query"], useWhen: "Global coverage with polygons (delivery zones, geofences) or when uniformity near poles matters." }
        ] },
        { t: "viz", id: "geohash-quadtree", caption: "Compare the fixed grid with the adaptive tree over a dense city. Watch where a fixed cell holds far too many points and where a tree splits." },
        { t: "h", text: "Which geohash precision for which radius" },
        { t: "p", text: "Approximate cell sizes at the equator: precision 4 is 39 km x 19.5 km, 5 is 4.9 km x 4.9 km, 6 is 1.2 km x 0.61 km, 7 is 153 m x 153 m. If we query the user's cell and its **8 neighbors**, the covered area is guaranteed to contain a circle of radius r only if **each cell side is at least r**. So:" },
        { t: "table", head: ["Radius", "Precision", "Cell size (approx)", "Why"], rows: [
          ["up to 0.6 km", "6", "1.2 x 0.61 km", "Smaller side 0.61 km covers it"],
          ["up to 4.9 km (1 or 2 km queries)", "5", "4.9 x 4.9 km", "Precision 6 would not guarantee coverage"],
          ["up to about 19 km (5 to 19 km)", "4", "39 x 19.5 km", "Precision 5 too small"],
          ["20 km and above", "3", "156 x 156 km", "Or a two-ring search at precision 4"]
        ], caption: "Pick the finest precision whose smaller side is at least the radius. East-west widths shrink as cos(latitude), so use the actual cell size at the user's latitude." },
        { t: "p", text: "Coarser cells contain more candidates than needed (a 1 km search at precision 5 scans an area about 15 km on a side), which is fine when the candidates are filtered in memory. An alternative that scans less is to compute the exact set of precision-6 cells intersecting the circle (about a dozen for a 1 km radius) and query those. Say which trade you make: fewer, larger range scans versus more, tighter ones." },
        { t: "h", text: "Searching with a geohash" },
        { t: "list", ordered: true, items: [
          "Encode the user's point at the chosen precision.",
          "Compute the 8 neighbors (standard library functions; they handle the edge cases, including the wrap-around at the date line).",
          "Range-scan each of the 9 prefixes, filtering category.",
          "Compute haversine distance and drop places beyond the radius.",
          "Rank and paginate."
        ] },
        { t: "h", text: "Expanding the radius" },
        { t: "p", text: "In a rural area a 1 km search returns nothing. Expand by moving to a coarser precision (drop the last character, which makes the cell about 32 times larger in area) or by adding rings of neighbors, until at least N results or a maximum radius. Ring expansion grows candidates more gently. Cache the result of the expansion per cell so repeated searches in the same sparse area do not redo it, and tell the client the effective radius. The reverse, in a dense cell, is to **shrink**: if precision 5 returns tens of thousands of places, use precision 6 around the user and rank. Nine precision-6 cells only guarantee about 600 m, so report that smaller effective radius, or cover the full circle with more precision-6 cells." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: dense cities, hotspots, ranking and caching",
      blocks: [
        { t: "h", text: "Dense areas" },
        { t: "p", text: "Density is wildly skewed. A central-city precision-5 cell may hold tens of thousands of places while most cells on Earth hold none. Problems: scanning and ranking too many candidates, and hot keys." },
        { t: "compare", title: "Handling density", items: [
          { name: "Adaptive precision per area", pros: ["Choose precision from a density table so candidate counts stay bounded"], cons: ["Extra table to maintain; radius coverage rules still apply"], useWhen: "Default for geohash indexes." },
          { name: "Pre-ranked top-K per (cell, category)", pros: ["Dense queries become a merge of nine short lists", "Very low latency"], cons: ["Personalization and open-now need a second pass; list maintenance cost"], useWhen: "Hot categories in big cities." },
          { name: "Cap candidates and early-stop", pros: ["Bounded latency"], cons: ["Possibly misses a better place just past the cap"], useWhen: "Backstop with a quality-ordered index so the cap cuts the weakest." }
        ] },
        { t: "h", text: "Ranking" },
        { t: "p", text: "Distance alone gives poor results. A common two-stage approach: stage one retrieves a few hundred candidates from the index (cheap geo and category filters); stage two scores them by a blend such as `score = w1 * distance_decay + w2 * bayesian_rating + w3 * popularity + w4 * open_now`, with a Bayesian average so that a 5-star place with 2 reviews does not beat a 4.6-star place with 2,000: `(C*m + sum_of_ratings) / (C + n)` where m is the global mean and C a prior weight. Precompute rating summaries asynchronously from review events. Sponsored results are a separate, labeled slot." },
        { t: "h", text: "Caching" },
        { t: "p", text: "User coordinates are all different, so do not cache by exact lat/lng. Cache by **cell and filters**: key `nearby:{cell}:{category}` (the user's geohash at the chosen precision, so its length encodes the precision) holding candidate ids with their coordinates, then apply exact distance and ranking per request. Place details are cached by id and invalidated by the change stream. A TTL of a few minutes is consistent with our freshness requirement. Protect popular cells against stampedes with request coalescing and probabilistic early refresh ([[cache-pitfalls]]). For opening hours, compute open_now at request time from the stored schedule and the place's time zone rather than caching the boolean." },
        { t: "h", text: "Hotspot handling when sharded" },
        { t: "list", ordered: false, items: [
          "If the index is sharded by geohash prefix, assign prefixes by load, not by count; split a hot prefix into its 32 children across shards.",
          "Replicate hot shards more than cold ones.",
          "Route by a small lookup table (prefix to shard) so moving a region does not rehash everything.",
          "A query at a shard border goes to two or more shards; merge results."
        ] },
        { t: "h", text: "The update pipeline and consistency" },
        { t: "p", text: "Edits are applied by an index builder consuming the change stream. Because updates are a tiny 23 per second on average, a replica can apply them incrementally. Moves matter: if the location changes, remove the old `(cell, place)` entry and add the new one, or the place appears twice. Process events in order per place id (stream partition key) and use the record version to ignore stale events. As a safety net, rebuild the whole index from the database nightly and swap it in atomically; a corrupted or missed update heals within a day. During a rebuild, apply the changes that arrived since the snapshot position before switching." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["10x query rate (174k/s)", "Search CPU", "Add replicas, cache cell candidates, regional deployment"],
          ["Dense city spikes (event, holiday)", "Hot cells", "Pre-ranked lists, coalescing, more replicas for the region"],
          ["Index growth (1 billion entries)", "Memory per server", "Shard by prefix, or keep compact ids and filters in memory and details out"],
          ["Review growth", "Review store", "Partition by place_id, paginate by cursor, summarize asynchronously"],
          ["Bulk imports (millions of places)", "Change stream lag, index churn", "Batch path that builds a fresh index and swaps"],
          ["Database primary failure", "Edits fail", "Failover; search continues from the index and cache"],
          ["Region outage", "Users far from another region see latency", "Multi-region index replicas, DNS failover ([[dns]])"]
        ], caption: "Bottlenecks." },
        { t: "h", text: "Availability and failure behavior" },
        { t: "p", text: "Search servers are stateless apart from the index they can rebuild, so losing one is handled by the load balancer ([[load-balancing]]). A new node loads a snapshot and replays the stream from the recorded offset before joining the pool; readiness checks prevent serving a partial index. If the place cache is unavailable, serve ids and minimal fields from the index, or read replicas with a tighter limit and load shedding ([[timeouts-load-shedding]])." },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Search is eventually consistent by design; write paths are strongly consistent in the database; owners read their own writes from the primary. Nothing in this system needs cross-record transactions." },
        { t: "h", text: "Privacy note" },
        { t: "p", text: "User locations are sensitive. Do not log raw coordinates longer than needed, round them in analytics, and require consent for background location ([[security-fundamentals]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Index", "Geohash cells", "Quadtree in memory", "More code to build, update and shard for the same answer quality at this scale"],
          ["Distribution", "Replicate whole index", "Shard by region", "Adds routing and hotspot problems for a 20 GB data set"],
          ["Updates", "Asynchronous via change stream", "Synchronous write to DB and index", "Dual writes can diverge; freshness is not required"],
          ["Ranking", "Two stage", "Sort by distance", "Poor quality"],
          ["Database", "Relational plus separate review store", "One document store", "Constraints and owner updates are relational; volumes differ"],
          ["Managed geo", "Own index for control and cost", "PostGIS or Elasticsearch geo", "Both are perfectly good: PostGIS and Elasticsearch are reasonable first choices; say so"]
        ], caption: "Choices." },
        { t: "h", text: "The honest simple answer" },
        { t: "p", text: "At many companies the right design is a PostgreSQL database with the PostGIS extension and its spatial index, or an Elasticsearch cluster with geo queries, plus a cache. Say that first, then explain what you would build when query rates or ranking needs outgrow it. Interviewers reward starting simple and evolving ([[tradeoff-thinking]])." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "Why query 9 cells instead of 1?" },
        { t: "p", text: "A user near the edge of a cell has places within the radius in adjacent cells. The center plus eight neighbors, at a precision whose side is at least the radius, covers the whole circle wherever the user stands inside the center cell." },
        { t: "h", text: "How would you find the K nearest instead of all within a radius?" },
        { t: "p", text: "Start at a fine precision and expand rings until the Kth best distance found is smaller than the distance to the unexplored boundary; only then can you be sure nothing closer is outside. A quadtree does this naturally with a priority queue over nodes." },
        { t: "h", text: "How do you handle places near the poles or the date line?" },
        { t: "p", text: "Geohash cells distort near the poles and the longitude wraps at 180 degrees. Use neighbor functions that wrap, compute distances with haversine, or use S2 which works on the sphere. Very few places are there, so correctness matters more than speed." },
        { t: "h", text: "What if a business moves or closes?" },
        { t: "p", text: "A move is a delete from the old cell and insert into the new, ordered by version. A closure is a soft delete that emits a tombstone to the index and invalidates caches." },
        { t: "h", text: "How would you support 'places along a route'?" },
        { t: "p", text: "Cover the route polyline with cells (S2 region coverer or buffered geohash cells), fetch candidates, then filter by distance to the line and rank by detour. It is a good case where S2 covering is nicer than geohash." },
        { t: "h", text: "How do you stop fake listings and review spam?" },
        { t: "p", text: "Verification of owners, moderation queue for new places, rate limits on reviews, anomaly detection on bursts of ratings, and a Bayesian average that limits the influence of few reviews." },
        { t: "h", text: "How would the design change if places moved (food trucks)?" },
        { t: "p", text: "Treat moving entities like drivers: in-memory index updated by location pings with TTL, separate from the static index, and merge results at query time." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Framing", "Use lat/lng index", "Explains why two range conditions are inefficient and that data is static and read heavy"],
          ["Index", "Says geohash", "Compares geohash, quadtree, S2 and justifies; handles neighbors and precision versus radius"],
          ["Scale", "Shards by region", "Estimates index size, replicates it, knows when to shard and how to handle hot prefixes"],
          ["Search quality", "Sort by distance", "Two-stage ranking with Bayesian rating; radius expansion"],
          ["Updates", "Write to DB and index", "CDC pipeline, versioned, rebuild safety net, owner read-your-writes"],
          ["Caching", "Cache results", "Cache by cell, not by coordinates; stampede protection"]
        ], caption: "Strong versus adequate." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Computing distance to every place on each query.",
          "Querying only the user's own cell.",
          "Sharding by place id and fanning out every query without noticing.",
          "Treating moving drivers and static shops with the same design.",
          "Caching by exact coordinates.",
          "Ignoring dense-versus-sparse skew."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Places in a relational store; a small geohash index (a few GB) replicated to every search server and kept fresh by change data capture; search computes precision from radius, reads the cell and its 8 neighbors, filters by exact distance and category, ranks in two stages, hydrates from cache, expands when sparse and shrinks when dense." }
      ]
    }
  ],
  takeaways: [
    "Static, read-heavy place data allows a compact, replicated, eventually consistent index.",
    "A geohash lets an ordinary B-tree or hash map answer spatial queries: take the cell plus 8 neighbors, then filter by exact distance.",
    "Choose precision so the smaller cell side is at least the search radius, and account for shrinking width at high latitude.",
    "The index is only about 6 GB raw for 200 million places, so replicate it before thinking of sharding.",
    "Handle skew: expand the radius when sparse, shrink or use pre-ranked lists when dense.",
    "Rank in two stages and use a Bayesian average so a few reviews cannot dominate.",
    "Update the index from a change stream with ordering and versions, and rebuild periodically as a safety net.",
    "Cache by cell and filters, never by exact coordinates."
  ],
  interviewQuestions: [
    { q: "Design a service that returns businesses near a user.", level: "SDE-2", hint: "Static data, read heavy, spatial index.", answer: ["Estimate queries and index size; index fits in memory.", "Geohash (or S2) cells, cell plus neighbors, exact distance filter, ranking.", "Replicated search service, place DB, cache, update pipeline."] },
    { q: "Compare geohash, quadtree and S2.", level: "SDE-2", hint: "Grid vs adaptive vs sphere.", answer: ["Geohash: simple prefix strings, fixed grid, boundary issues.", "Quadtree: adapts to density, in-memory, harder to update and shard.", "S2: spherical cells with Hilbert ordering, region covering, more complex."] },
    { q: "How do you handle a dense city where a cell has 50,000 places?", level: "SDE-2", hint: "Bound the candidates.", answer: ["Finer precision for dense areas.", "Pre-ranked top-K per cell and category.", "Cache and coalesce; cap with quality ordering."] },
    { q: "Search returns too few results in a rural area. What do you do?", level: "SDE-2", hint: "Expand.", answer: ["Grow rings of neighbors or drop precision until N results or max radius.", "Cache the expansion.", "Return the effective radius."] },
    { q: "How does a new or moved business become searchable?", level: "SDE-2", hint: "Change pipeline.", answer: ["DB commit, CDC event, index builder removes old cell entry and adds new, invalidate cache.", "Per-place ordering and versioning.", "Periodic rebuild for drift."] }
  ],
  quiz: [
    { q: "A user at the eastern edge of a geohash cell searches 1 km. You query only that cell at precision 6. What goes wrong?", options: ["Nothing", "The query returns places from other continents", "Places just across the boundary, well within 1 km, are missed", "The database index cannot be used"], answer: 2, explain: "Cell boundaries are arbitrary relative to the user. Query the neighbors and use a precision whose sides are at least the radius (precision 6's 0.61 km side is also too small for 1 km)." },
    { q: "You estimate the geo index at about 6 GB for 200M places. What follows?", options: ["Replicate the whole index to each search server and scale reads with replicas", "Shard by geohash prefix immediately", "Store it only on disk", "Use a graph database"], answer: 0, explain: "It fits in memory, so sharding only adds routing and hotspot problems. Shard when growth or isolation demands it." },
    { q: "Why is `WHERE lat BETWEEN ... AND lng BETWEEN ...` with separate indexes slow at scale?", options: ["SQL cannot compare floats", "The engine can use only one range efficiently and must filter a huge strip of candidates", "Latitude and longitude cannot be indexed", "Indexes do not work with BETWEEN"], answer: 1, explain: "A B-tree orders by one key. Combining two ranges well needs a spatial structure or an encoding like geohash that turns 2D locality into 1D prefixes." },
    { q: "A 5-star place with 2 reviews ranks above a 4.7-star place with 3,000 reviews. Best fix?", options: ["Sort only by distance", "Remove ratings", "Multiply rating by distance", "Use a Bayesian average with a prior so few reviews are pulled toward the global mean"], answer: 3, explain: "Small samples are unreliable; shrinking toward the mean reflects uncertainty." },
    { q: "Why should the search cache key use a geohash cell rather than the user's exact coordinates?", options: ["Coordinates are not strings", "Exact coordinates rarely repeat, so the hit ratio would be near zero; cell keys are shared by nearby users", "Cells are more accurate", "Redis forbids floats"], answer: 1, explain: "Cache candidates per cell, then filter and rank for the individual point." },
    { q: "A business moves, and afterwards search shows it in both places. What bug is likely?", options: ["The index builder added the new cell entry without removing the old one", "The database has two rows", "The cache TTL is too short", "The geohash precision is too high"], answer: 0, explain: "An index entry is keyed by (cell, place); a move is a delete and an insert. A nightly rebuild would heal it, but the incremental path must handle moves." },
    { q: "Which workload would push you from a static geohash index to an in-memory index with TTL updates?", options: ["Many reviews", "Larger photos", "More categories", "Entities whose positions change every few seconds, such as delivery partners"], answer: 3, explain: "High-rate movement makes durable B-tree updates wasteful and needs overwrite semantics with expiry, as in ride hailing." }
  ],
  flashcards: [
    { front: "What makes a proximity service different from ride tracking?", back: "Places barely move and reads dominate, so a replicated, lazily updated index is enough." },
    { front: "Geohash precision 6 cell size?", back: "About 1.2 km by 0.61 km at the equator." },
    { front: "Precision 5 and 4 sizes?", back: "About 4.9 x 4.9 km and 39 x 19.5 km." },
    { front: "How many cells to query for a geohash search?", back: "The user's cell plus 8 neighbors, then filter by exact distance." },
    { front: "Rule for precision versus radius?", back: "The smaller cell side must be at least the radius when using the 9-cell method." },
    { front: "When to choose a quadtree?", back: "When density varies wildly and nearest-K search dominates, at the price of in-memory build and update complexity." },
    { front: "What is a Bayesian rating average?", back: "(C*m + sum of ratings) / (C + n): small samples are pulled toward the global mean m." },
    { front: "How are index updates applied?", back: "Change stream to an index builder: versioned, ordered per place, delete old cell entry then insert new, periodic rebuild." },
    { front: "What should you cache?", back: "Candidate ids per cell and filter, and place details by id; not results per exact coordinate." }
  ],
  resources: [
    { title: "Hello Interview: Design Yelp", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/yelp", type: "article", author: "Hello Interview", why: "A practitioner walkthrough to compare index and search choices.", free: true },
    { title: "Geohash", url: "https://en.wikipedia.org/wiki/Geohash", type: "article", author: "Wikipedia contributors", why: "Encoding, cell size table and the boundary edge cases.", free: true },
    { title: "S2 Geometry", url: "https://s2geometry.io/", type: "docs", author: "Google", why: "Spherical cells and region covering.", free: true },
    { title: "H3 documentation", url: "https://h3geo.org/", type: "docs", author: "Uber / H3 project", why: "Hexagonal hierarchical cells and neighbor lookup.", free: true },
    { title: "Elasticsearch: Geo-distance query", url: "https://www.elastic.co/guide/en/elasticsearch/reference/current/query-dsl-geo-distance-query.html", type: "docs", author: "Elastic", why: "The managed alternative for radius search.", free: true }
  ],
  sources: [
    { title: 'Elasticsearch docs: Geohash grid aggregation', url: 'https://www.elastic.co/guide/en/elasticsearch/reference/current/search-aggregations-bucket-geohashgrid-aggregation.html', supports: 'Geohash cell sizes at the equator: length 3 is 156.5 km x 156 km, 4 is 39.1 km x 19.5 km, 5 is 4.9 km x 4.9 km, 6 is 1.2 km x 609.4 m, 7 is 152.9 m x 152.4 m.' },
    { title: 'S2 Geometry: cell hierarchy', url: 'https://s2geometry.io/devguide/s2cell_hierarchy', supports: 'S2 cells are ordered along a space-filling curve built from six Hilbert curves joined into one loop over the sphere.' },
    { title: 'S2 Geometry: cell statistics', url: 'https://s2geometry.io/resources/s2cell_statistics', supports: 'S2 cell areas at a given level stay within a bounded factor of the average, so cells are roughly uniform in area.' },
    { title: 'H3 documentation: overview', url: 'https://h3geo.org/docs/core-library/overview/', supports: 'H3 is a hierarchical hexagonal tiling of the sphere with operations such as finding neighbors of a cell.' },
    { title: 'PostGIS docs: Spatial indexing and data management', url: 'https://postgis.net/docs/using_postgis_dbmanagement.html', supports: 'PostGIS spatial indexes are created with USING GIST on geometry or geography columns.' },
    { title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110.html', supports: 'A failed conditional request (for example If-Match with a stale version) is answered with 412 Precondition Failed.' }
  ],
  checked: '2026-12-15',
  viz: ["geohash-quadtree", "estimation-calculator"]
});
