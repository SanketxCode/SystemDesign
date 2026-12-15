SDH.addTopic({
  id: "cs-search-engine",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Search Engine",
  subtitle: "Turn ten billion web pages into an index that answers any query in a couple of hundred milliseconds, by precomputing almost everything and fanning out the rest.",
  level: 3,
  minutes: 55,
  importance: 1,
  tags: ["inverted-index", "search", "bm25", "pagerank", "scatter-gather", "sharding", "tail-latency", "indexing-pipeline"],
  prereqs: ["search-engines", "sharding-partitioning", "batch-processing"],
  related: ["cs-web-crawler", "cs-typeahead", "consistent-hashing", "cache-strategies", "caching-fundamentals", "probabilistic-structures", "b-tree-vs-lsm", "distributed-file-systems", "resharding-hotspots", "timeouts-load-shedding", "stream-processing", "object-storage", "cdn"],
  summary: "A web search engine crawls pages, extracts text and links, builds an inverted index, and serves queries by scatter-gather over many index shards, ranking results with text relevance (BM25) plus link-based and other signals. The key trade-offs are document versus term sharding, tiering, tail latency, caching of popular queries, and the cost of keeping the index fresh.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "A person types three words and expects, within a fraction of a second, the ten most useful pages out of billions, despite typos, ambiguity and spam. No request can read billions of pages at query time, so the system does nearly all its work **offline**: it crawls the web, processes each page once, and builds a data structure (the **inverted index**) that turns 'which pages contain these words?' into a fast list intersection." },
        { t: "p", text: "We are designing the indexing pipeline and the query serving system for a general web search of about 10 billion documents. Crawling has its own case study ([[cs-web-crawler]]) and suggestions as you type are covered in [[cs-typeahead]]; here we treat both as inputs and neighbours and focus on the index, the query path and ranking. The same structure powers log search, product search and the Elasticsearch cluster behind your company's search box ([[search-engines]])." },
        { t: "callout", kind: "analogy", title: "The index at the back of a book", text: "To find 'consensus' in a textbook you do not read every page; you look in the index, which lists the page numbers per word. A search engine builds the same thing for billions of pages, splits it over thousands of machines because it does not fit on one, and ranks the matching pages so the best ones come first." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Query by keywords; return the top 10 results with title, URL and a snippet", "The product"],
          ["Functional", "Support AND semantics with ranking, phrase queries and basic filters (site, language, date)", "Needs positions and metadata in the index"],
          ["Functional", "Spelling correction and query suggestions", "A large share of queries are misspelled or partial"],
          ["Functional", "Index new and changed pages; remove deleted or blocked pages", "Freshness and legal compliance"],
          ["Non-functional", "Corpus: 10 billion documents", "Sizing"],
          ["Non-functional", "Load: 1 billion queries/day, peak ~35k queries/s", "Sizing"],
          ["Non-functional", "Query latency p50 under 200 ms, p99 under 500 ms", "Users abandon slow search"],
          ["Non-functional", "High availability; degraded results are better than errors", "Losing one shard should not fail the query"],
          ["Non-functional", "Freshness: popular and news pages indexed in minutes; long tail within weeks", "Cost versus value trade-off"]
        ], caption: "Requirements for web-scale search." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Crawler politeness, frontier and deduplication details ([[cs-web-crawler]]).",
          "Advertising auction, personalisation and user accounts.",
          "Image, video and map search; knowledge panels and answer generation.",
          "Detailed machine learning model training (we show where learned ranking plugs in)."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Web search or search over a product catalogue or documents? (Ranking signals and freshness differ completely.)",
          "Do we need phrase queries and boolean operators, or just keywords? (Decides whether to store positions.)",
          "How fresh must news be: seconds, minutes, or a day? (Decides whether a real-time index path exists.)",
          "Is it acceptable to return results from most, not all, of the index under load? (It is the single biggest availability lever.)",
          "Multiple languages? (Tokenisation differs for languages without spaces.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10 billion documents**; average raw page **100 KB**, compressing about **4x**; about **1,000 words** and **500 distinct terms** per page after processing; a compressed posting (document id gap plus term frequency) costs about **2 bytes**; positions cost about **1 byte per word occurrence**; documents are recrawled on average every **30 days**; **1 billion queries/day** with a **3x** peak; the result cache answers **50%** of queries; each shard holds **25 million** documents; one index server sustains about **500 shard queries/s**; the top **1 billion** documents (tier 1) satisfy **80%** of cache-miss queries." },
        { t: "calc", title: "Search: storage, crawl rate, query fan-out, fleet", lines: [
          { label: "Raw HTML", expr: "1e10 x 100 KB", result: "1 PB (250 TB compressed 4x)" },
          { label: "Postings (distinct term per doc)", expr: "1e10 x 500", result: "5e12 postings x 2 B = ~10 TB" },
          { label: "Positions", expr: "1e10 x 1,000 occurrences x 1 B", result: "~10 TB" },
          { label: "Inverted index, one copy", expr: "10 TB + 10 TB", result: "~20 TB (about 2 KB per document)" },
          { label: "Document shards", expr: "1e10 / 2.5e7 per shard", result: "400 shards, ~50 GB index each" },
          { label: "Recrawl rate", expr: "1e10 / (30 x 86,400 s)", result: "~3,860 pages/s" },
          { label: "Crawl bandwidth", expr: "3,860 x 100 KB", result: "~386 MB/s (~3 Gbps)" },
          { label: "Average and peak QPS", expr: "1e9 / 86,400, then x 3", result: "~11,600 average, ~35,000 peak" },
          { label: "Peak cache misses", expr: "35,000 x 50%", result: "17,500 /s reach the index" },
          { label: "Shard queries if every miss hits all shards", expr: "17,500 x 400", result: "7e6 shard queries/s" },
          { label: "Servers needed, no tiering", expr: "7e6 / 500", result: "14,000 index servers" },
          { label: "With tiering: tier 1 (40 shards) for all misses", expr: "17,500 x 40", result: "7e5 shard queries/s" },
          { label: "Plus 20% of misses fall to tier 2 (360 shards)", expr: "3,500 x 360", result: "1.26e6 shard queries/s" },
          { label: "Servers with tiering", expr: "(7e5 + 1.26e6) / 500", result: "~3,900 index servers, about 3.6x fewer" }
        ], note: "Query fan-out, not storage, drives the fleet: 20 TB of index fits on a few hundred machines, but each query touching all 400 shards multiplies load 400-fold. Caching and tiering are not optimisations, they are the design. Numbers per server are planning assumptions to be benchmarked." },
        { t: "viz", id: "estimation-calculator", caption: "Change corpus size, peak QPS and shard size to see fan-out load grow linearly with shard count." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Partition by document**, so each shard is an independent mini search engine ([[sharding-partitioning]]).",
          "**Tier the index**: a small high-quality tier answers most queries; the long tail is consulted only when needed.",
          "**Cache at every level**: whole result pages, postings lists, and intersections.",
          "**Tail latency is the enemy** because a query waits for the slowest of hundreds of shards.",
          "**Indexing is a batch computation** over petabytes, with a separate fast path for fresh documents."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "code", lang: "text", code: `GET /v1/search?q=distributed+consensus&lang=en&country=IN&page_size=10&page_token=...&safe=on

200 OK
{
  "query": "distributed consensus",
  "corrected_query": null,
  "total_estimate": 4180000,
  "results": [
    { "doc_id": "d_8831", "url": "https://example.org/raft", "title": "In Search of an Understandable Consensus Algorithm",
      "snippet": "... <em>consensus</em> allows a collection of machines to work as a coherent group ...", "score": 14.7 }
  ],
  "next_page_token": "eyJvZmZzZXQiOjEwLCJxIjoiLi4uIn0",
  "partial": false,
  "took_ms": 143
}

GET /v1/suggest?q=distrib          -> ["distributed systems", "distributed consensus", ...]
POST /v1/urls/{url}/remove         -> takedown/removal (admin, authenticated)
POST /v1/urls  {"url": "..."}      -> submit a URL for priority crawl (rate limited)` },
        { t: "list", ordered: false, items: [
          "**Pagination**: cap depth (nobody needs page 500). Deep offsets are expensive with scatter-gather because every shard must return `offset + size` candidates. Use an opaque page token and limit to a few hundred results.",
          "**total_estimate** is approximate on purpose: an exact count would require visiting all matches on every shard.",
          "**partial: true** tells the client some shards timed out and results are from a subset; prefer that to a 500.",
          "**Rate limiting and abuse protection** at the gateway ([[rate-limiting-algorithms]]); queries are GET and cacheable at the edge only for non-personalised requests."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "table", head: ["Store", "Contents", "Technology", "Access pattern"], rows: [
          ["Raw page repository", "Fetched HTML, headers, fetch time", "Blob/distributed file system, compressed, append-only", "Batch reads by indexing jobs ([[distributed-file-systems]], [[object-storage]])"],
          ["Document store", "doc_id to URL, title, extracted text, language, quality scores", "Wide-column/KV store sharded by doc_id", "Point lookups for snippets (10 per query)"],
          ["Link graph", "(source doc, target doc, anchor text)", "Distributed files, processed in batch", "Iterative graph computation"],
          ["Inverted index", "term to postings lists, plus doc lengths and per-doc scores", "Custom immutable segment files on local SSD and RAM, per shard", "Sequential and skipping reads at query time"],
          ["Term dictionary", "term to (document frequency, postings offset)", "In memory per shard (FST or sorted blocks)", "Lookup per query term"],
          ["Result cache", "normalised query plus locale to result page", "Distributed cache ([[distributed-cache]])", "Read-through, short TTL"]
        ], caption: "Stores and their access patterns." },
        { t: "h", text: "The inverted index" },
        { t: "p", text: "For each term, a **postings list** of the documents that contain it, **sorted by document id**, with the term frequency and positions. The sorting is what allows fast intersection of two lists." },
        { t: "code", lang: "text", code: `doc1: "the cat sat on the mat"
doc2: "the dog sat"
doc3: "cat and dog play"

term    -> df : postings (doc_id, tf, [positions])
cat     -> 2  : (1,1,[1]) (3,1,[0])
dog     -> 2  : (2,1,[1]) (3,1,[2])
sat     -> 2  : (1,1,[2]) (2,1,[2])
mat     -> 1  : (1,1,[5])

Query "cat dog" (AND): intersect cat=[1,3] and dog=[2,3] -> [3]
Phrase "cat sat": docs with both, then check positions differ by 1: doc1 (cat@1, sat@2) matches.` },
        { t: "h", text: "Compressing postings" },
        { t: "list", ordered: false, items: [
          "**Delta (gap) encoding**: store differences between consecutive ids (`[105, 107, 112]` becomes `105, 2, 5`). Gaps are small for common terms, and reassigning ids so similar documents are adjacent shrinks them further.",
          "**Variable-byte or bit-packing blocks**: store each block of 128 gaps with the minimum bits needed (FOR or PFor style). Fast to decode with SIMD.",
          "**Skip pointers per block** record the last id in each block so an intersection can jump over whole blocks without decoding them.",
          "**Impact metadata** (maximum score per block) lets the scorer skip blocks that cannot beat the current tenth-best result (WAND and Block-Max WAND)."
        ] },
        { t: "h", text: "Document ids and partitioning" },
        { t: "p", text: "Each shard uses local, dense integer doc ids so postings stay compact; a global id is `(shard, local_id)`. A URL maps to a shard by hashing its document id ([[consistent-hashing]] if shards are added incrementally; in practice the number of logical shards is fixed and large, then mapped to servers). Indexes are **immutable segments**: new data creates new segments, deletes set bits in a deletion bitmap, and background merges compact them, the same idea as an LSM tree ([[b-tree-vs-lsm]])." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: grep", text: "Scan every document for each query. Correct and useless beyond thousands of documents." },
          { title: "Version 1: one inverted index", text: "Build the index once, look up and intersect. Great for millions of documents on one machine." },
          { title: "Version 2: split by document and scatter-gather", text: "The index no longer fits; shard by document. A root server sends the query to every shard and merges top results. Replicate shards for throughput and availability." },
          { title: "Version 3: caches and tiers", text: "Head queries repeat constantly, so cache results; most queries are satisfied by the best documents, so consult a small tier first." },
          { title: "Version 4: two-stage ranking", text: "A cheap scorer on each leaf picks a few hundred candidates; an expensive model reranks only those." },
          { title: "Version 5: fresh path", text: "Batch-built base indexes are complemented by a small near-real-time index for new pages, merged at query time." }
        ] },
        { t: "diagram", dir: "LR", caption: "Serving path: cache, then root, then a tree of shards across tiers, then ranking and snippets.", nodes: [
          { id: "u", label: "User", kind: "user" },
          { id: "fe", label: "Frontend / gateway", kind: "gateway", sub: "spelling, tokenise" },
          { id: "rc", label: "Result cache", kind: "cache", sub: "head queries" },
          { id: "root", label: "Query root", kind: "service", sub: "scatter, merge" },
          { id: "t1", label: "Tier 1 leaf shards", kind: "search", sub: "best 1B docs" },
          { id: "t2", label: "Tier 2 leaf shards", kind: "search", sub: "long tail" },
          { id: "nrt", label: "Fresh index", kind: "search", sub: "last hours" },
          { id: "rr", label: "Reranker", kind: "service", sub: "ML, many features" },
          { id: "ds", label: "Document store", kind: "db", sub: "titles, text" }
        ], edges: [
          { from: "u", to: "fe", label: "query" },
          { from: "fe", to: "rc", label: "lookup" },
          { from: "fe", to: "root", label: "on miss" },
          { from: "root", to: "t1", label: "fan out" },
          { from: "root", to: "t2", label: "if needed", dashed: true },
          { from: "root", to: "nrt", label: "fan out" },
          { from: "root", to: "rr", label: "top candidates" },
          { from: "rr", to: "ds", label: "features, snippets" }
        ] },
        { t: "diagram", dir: "LR", caption: "Offline pipeline: crawl, process, compute link signals, build and publish index segments.", nodes: [
          { id: "cr", label: "Crawler", kind: "worker", sub: "frontier, politeness" },
          { id: "raw", label: "Raw page store", kind: "storage" },
          { id: "par", label: "Parser / processor", kind: "worker", sub: "text, links, dedup" },
          { id: "lg", label: "Link graph", kind: "storage" },
          { id: "pr", label: "PageRank job", kind: "cron", sub: "batch, iterative" },
          { id: "idx", label: "Batch indexer", kind: "worker", sub: "MapReduce/Spark" },
          { id: "seg", label: "Segment repository", kind: "storage" },
          { id: "leaf", label: "Index servers", kind: "search", sub: "load new generation" },
          { id: "rt", label: "Real-time indexer", kind: "worker", sub: "stream of changes" }
        ], edges: [
          { from: "cr", to: "raw", label: "pages" },
          { from: "raw", to: "par", label: "batch or stream" },
          { from: "par", to: "lg", label: "links, anchors" },
          { from: "lg", to: "pr", label: "graph" },
          { from: "pr", to: "idx", label: "doc scores" },
          { from: "par", to: "idx", label: "tokens" },
          { from: "idx", to: "seg", label: "segments" },
          { from: "seg", to: "leaf", label: "pull" },
          { from: "par", to: "rt", label: "fresh docs" },
          { from: "rt", to: "leaf", label: "add segments" }
        ] },
        { t: "h", text: "Core flow 1: a query" },
        { t: "sequence", caption: "Scatter-gather with a result cache and two-stage ranking.", actors: [{ id: "u", label: "User" }, { id: "f", label: "Frontend" }, { id: "c", label: "Cache" }, { id: "r", label: "Root" }, { id: "l", label: "Leaf shards" }, { id: "m", label: "Reranker" }], steps: [
          { from: "u", to: "f", text: "GET /search?q=distributed consensus" },
          { from: "f", to: "f", text: "Normalise, tokenise, spell-check, expand synonyms" },
          { from: "f", to: "c", text: "Lookup (query, locale)", note: "Hit: return in a few ms" },
          { from: "f", to: "r", text: "Miss: search" },
          { from: "r", to: "l", text: "Fan out to tier 1 and fresh index", note: "One replica of each shard, chosen by load" },
          { from: "l", to: "l", text: "Intersect postings, score with BM25 plus static rank, keep local top 100" },
          { from: "l", to: "r", text: "Local top candidates (doc id, score)", dashed: true },
          { from: "r", to: "r", text: "Merge; if too few good results, query tier 2; give up on stragglers at deadline" },
          { from: "r", to: "m", text: "Rerank top ~500 with richer features" },
          { from: "m", to: "f", text: "Top 10 with snippets", dashed: true },
          { from: "f", to: "c", text: "Store result page with short TTL" }
        ] },
        { t: "h", text: "Core flow 2: a new page becomes searchable" },
        { t: "sequence", caption: "The fresh path bypasses the slow batch build.", actors: [{ id: "c", label: "Crawler" }, { id: "p", label: "Processor" }, { id: "q", label: "Change stream" }, { id: "i", label: "RT indexer" }, { id: "s", label: "Index server" }], steps: [
          { from: "c", to: "p", text: "Fetched page" },
          { from: "p", to: "p", text: "Extract text and links, canonicalise, near-duplicate check, spam score" },
          { from: "p", to: "q", text: "Publish document event (keyed by doc id)" },
          { from: "q", to: "i", text: "Consume in batches" },
          { from: "i", to: "i", text: "Build a small in-memory segment, flush every few seconds to minutes" },
          { from: "i", to: "s", text: "Open new segment; mark older versions deleted", note: "Query now sees the new version" },
          { from: "i", to: "s", text: "Later: merge small segments; the next base build absorbs them", dashed: true }
        ] },
        { t: "p", text: "**Narrative.** Offline, pages flow from the crawler through processing into index segments; static signals such as PageRank are computed in batch and written alongside. Online, a query is answered from cache or fanned out to shards, merged, reranked and decorated with snippets. The two halves meet only through immutable segment files, so indexing can fail or be redeployed without affecting serving." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: partitioning and serving the index",
      blocks: [
        { t: "h", text: "Document partitioning versus term partitioning" },
        { t: "p", text: "The index is too big for one machine, and there are exactly two natural cuts: give each machine **some of the documents**, or **some of the terms**. This is the central design decision." },
        { t: "compare", title: "Two ways to shard an inverted index", items: [
          { name: "Document-partitioned (local index)", pros: ["Each shard evaluates the whole query on its own documents: intersections are local, no network transfer of postings", "Adding documents touches one shard; rebuilding and failure affect a slice of results, not a term entirely", "Load is naturally balanced because every shard processes every query"], cons: ["Every query hits all shards: fan-out grows with corpus size", "Ranking statistics (IDF) are per shard unless precomputed globally"], useWhen: "Web search and Elasticsearch: the default, and our choice." },
          { name: "Term-partitioned (global index)", pros: ["A query touches only the shards owning its terms: little fan-out for short queries", "Global term statistics are trivially correct"], cons: ["Multi-term queries must ship long postings lists between machines to intersect them", "Hot terms make hot shards; a popular term's list is huge and cannot be split easily", "Indexing one document updates many shards; hard to rebuild"], useWhen: "Small queries over small postings; rarely used at web scale." }
        ] },
        { t: "p", text: "Term partitioning fails on a concrete example: for 'new york weather', the list for 'new' may hold billions of entries, and intersecting it with the other two across the network would move gigabytes per query. Document partitioning moves only a few kilobytes of top candidates per shard. We accept the fan-out and fight it with caching, tiering and replication." },
        { t: "h", text: "Two-level merging" },
        { t: "p", text: "With 400 shards one root merging 400 responses per query becomes a CPU and network bottleneck. Arrange servers in a tree: root, then about 20 intermediate mergers, each over about 20 leaf shards. Each level merges sorted top-k lists, which is cheap. Each leaf returns its top k (say 100); the root keeps the global top (say 500) for reranking. Because results are partitioned by document, the global top-k is a simple merge of local top-ks." },
        { t: "h", text: "The tail latency problem" },
        { t: "p", text: "A query waits for its slowest shard. If each leaf is slow (beyond 100 ms) just 1% of the time, then across 400 shards the chance that a query meets at least one slow leaf is `1 - 0.99^400`, about **98%**. Averages are irrelevant; the tail is the typical experience." },
        { t: "compare", title: "Taming the tail", items: [
          { name: "Deadlines and partial results", pros: ["Bounded latency; drop the slow leaf and return results from 99% of shards"], cons: ["A few relevant documents may be missing; mark partial and monitor"], useWhen: "Always; the first line of defence ([[timeouts-load-shedding]])." },
          { name: "Hedged requests", pros: ["Send a duplicate to another replica if the first is slower than the 95th percentile; take the first answer; cuts the tail sharply for about 5% extra load"], cons: ["Needs replicas and cancellation; harmful if the system is overloaded (disable when it is)"], useWhen: "Read-only idempotent leaf queries, which search queries are." },
          { name: "More, smaller shards per machine", pros: ["Recovery and load balancing are finer grained; a slow server affects a smaller slice"], cons: ["More fan-out messages and per-shard overhead"], useWhen: "Balanced against the fan-out cost." },
          { name: "Replica selection by load", pros: ["Route to the least loaded replica (power of two choices), avoiding the busy one"], cons: ["Needs load feedback"], useWhen: "Always worth doing ([[load-balancing]])." }
        ] },
        { t: "h", text: "Tiering" },
        { t: "p", text: "Documents are not equal: popular, high-quality pages win most queries. **Tier 1** holds the best 1 billion documents in 40 shards on fast servers with more replicas and more of the index in RAM. **Tier 2** holds the other 9 billion in 360 shards with fewer replicas on SSD. The root queries tier 1 first and consults tier 2 only if tier 1 returns too few or too weak results (a score threshold), or for specific query classes such as quoted rare phrases. From the estimate this cut the fleet by about 3.6x. The trade-off: a relevant page sitting in tier 2 may be missed when tier 1 appears good enough, so tier assignment quality matters." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: query processing and ranking",
      blocks: [
        { t: "h", text: "The query pipeline" },
        { t: "list", ordered: true, items: [
          "**Normalise**: case-fold, strip punctuation, detect language, tokenise (languages without spaces need a segmenter).",
          "**Correct spelling**: generate candidates within a small edit distance from a vocabulary built from query logs, pick by language-model probability ('speling' to 'spelling'); offer 'showing results for'.",
          "**Expand**: synonyms and stemming, with lower weight than the exact term; detect intent (navigational such as a brand name, versus informational).",
          "**Retrieve**: intersect postings per shard, scoring as we go; optionally use WAND to skip documents that cannot make the top k.",
          "**Merge, rerank, dedupe, diversify** (limit results per site), then build snippets from stored text."
        ] },
        { t: "h", text: "BM25: the text relevance baseline" },
        { t: "p", text: "BM25 scores a document for a query by summing, over query terms, an **inverse document frequency** (rare terms say more) times a **saturating term frequency** normalised by document length:" },
        { t: "code", lang: "text", code: `score(D, Q) = sum over q in Q of
    IDF(q) * ( f(q,D) * (k1 + 1) ) / ( f(q,D) + k1 * (1 - b + b * |D| / avgdl) )

IDF(q) = ln( (N - n(q) + 0.5) / (n(q) + 0.5) + 1 )

f(q,D)  = occurrences of q in D          |D| = document length
avgdl   = average document length         N = documents, n(q) = docs containing q
k1 ~ 1.2 (term-frequency saturation)      b ~ 0.75 (length normalisation)`, caption: "Doubling a term's count does not double the score (saturation), and a long page is not rewarded just for being long (length normalisation)." },
        { t: "h", text: "PageRank and other static signals" },
        { t: "p", text: "Text relevance alone is trivially gamed by stuffing keywords. **PageRank** scores a page by how much the link graph points to it: a page is important if important pages link to it." },
        { t: "code", lang: "text", code: `PR(p) = (1 - d) / N  +  d * sum over q linking to p of  PR(q) / outlinks(q)       d ~ 0.85

Computed iteratively: start equal and repeat until the change between rounds is tiny.
It is a batch job over billions of edges, run periodically, not per query.`, caption: "The damping factor models a surfer who sometimes jumps to a random page, which also keeps the computation well defined." },
        { t: "p", text: "Real rankers combine many signals: anchor text, title and URL matches, proximity of query terms, freshness, page quality and spam scores, mobile-friendliness, locale, and behaviour signals such as clicks (with care about position bias and manipulation). The usual architecture is **multi-stage**." },
        { t: "table", head: ["Stage", "Where", "Candidates", "Cost per doc", "Model"], rows: [
          ["Retrieval", "Each leaf shard", "Millions matching to local top 100", "Nanoseconds to microseconds", "BM25 plus static rank, WAND"],
          ["Coarse ranking", "Intermediate / root", "Few thousand to 500", "Microseconds", "Linear or small tree model"],
          ["Reranking", "Reranker service", "500 to 10", "Milliseconds in batch", "Gradient-boosted trees or neural ranker with many features"]
        ], caption: "Spend expensive computation on few candidates. This funnel is the same shape used in recommender systems." },
        { t: "p", text: "**Conjunctive or ranked retrieval?** Requiring every term (AND) is fast and precise, but returns nothing for long or unusual queries. A common strategy is AND first and, if results are too few, relax to a weighted OR ('soft AND') and let the ranker sort." },
        { t: "h", text: "Snippets" },
        { t: "p", text: "For the 10 winners only, fetch the stored text from the document store (or a compressed position-aware copy), find the window containing the most query terms, and highlight them. Snippet generation is a per-result cost, so it runs after ranking, in parallel, with a timeout falling back to the page's meta description." },
        { t: "h", text: "Caching" },
        { t: "compare", title: "What to cache", items: [
          { name: "Result page cache", pros: ["Query popularity is heavily skewed: a small set of queries accounts for much traffic; a hit costs one lookup"], cons: ["Invalidated by index updates; personalisation reduces hit rate"], useWhen: "Short TTL (minutes), longer for stable queries; this is our 50% hit assumption." },
          { name: "Postings list cache", pros: ["Frequent terms' lists stay in RAM, avoiding SSD reads; segments are immutable so invalidation is trivial"], cons: ["Uses memory per server"], useWhen: "Always, via the OS page cache plus explicit caches." },
          { name: "Intersection cache", pros: ["Reuse the intersection of frequent term pairs"], cons: ["Combinatorial keys; hit rate uncertain"], useWhen: "Selected hot pairs." }
        ] },
        { t: "viz", id: "cache-eviction", caption: "Compare LRU and LFU on a skewed query stream: a few head queries deserve to stay regardless of a burst of one-off long-tail queries." },
        { t: "p", text: "Long-tail queries (many never seen before) miss by nature; caching helps the head, tiering and fast retrieval help the tail ([[caching-fundamentals]])." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: building the index and keeping it fresh",
      blocks: [
        { t: "h", text: "Batch index construction" },
        { t: "p", text: "Building an inverted index is the textbook MapReduce job ([[batch-processing]])." },
        { t: "steps", items: [
          { title: "Map", text: "For each document, emit `(term, (doc_id, tf, positions))`." },
          { title: "Partition and shuffle", text: "Partition by target **document shard** (not by term), so each reducer builds one complete shard." },
          { title: "Sort", text: "Sort by term, then by doc_id." },
          { title: "Reduce", text: "Delta-encode and write postings, the term dictionary, per-document lengths and static scores as an immutable segment set." },
          { title: "Publish", text: "Index servers download the new generation, warm caches, and atomically switch; the previous generation remains for rollback." }
        ] },
        { t: "p", text: "**Freshness versus cost** is the core tension: rebuilding all 10 billion documents costs a large cluster and hours, so doing it continuously is wasteful when most pages do not change. Recrawl frequency should follow change rate and importance." },
        { t: "h", text: "Near-real-time segments" },
        { t: "compare", title: "How to make new content searchable quickly", items: [
          { name: "Full rebuild on a schedule", pros: ["Simple and consistent; optimal compression"], cons: ["Freshness of hours to days; heavy compute"], useWhen: "Static corpora." },
          { name: "Incremental segments plus background merge (Lucene style)", pros: ["New documents become visible in seconds: buffer, flush a small immutable segment, search all segments; deletes via bitmap", "Merges keep segment count bounded"], cons: ["Query must search several segments; merges consume I/O and CPU (write amplification); global statistics drift"], useWhen: "Most production search; our fresh path." },
          { name: "Separate fresh index plus base index", pros: ["Small fresh index stays in RAM and rebuilds cheaply; base index is batch optimised; merge at query time"], cons: ["Two code paths and deduplication by doc id at query time"], useWhen: "Web scale: the arrangement in the diagram." }
        ] },
        { t: "p", text: "**Updates and deletes** in an immutable world: an update is add-new plus delete-old. The deletion bitmap hides the old version immediately; space is reclaimed at merge. For legal removals there is a separate blocklist checked at serving time so a takedown takes effect in seconds rather than waiting for a rebuild." },
        { t: "h", text: "Duplicates and spam" },
        { t: "p", text: "Near-duplicate pages (mirrors, scraped copies) waste index space and crowd results. Compute a similarity fingerprint such as SimHash (similar pages get fingerprints with small Hamming distance) and keep the canonical version. Spam signals (link farms, keyword stuffing, cloaking) feed the quality score used for tiering and ranking; [[probabilistic-structures]] are useful for 'have we seen this URL' checks in the crawler." },
        { t: "h", text: "Global statistics" },
        { t: "p", text: "IDF depends on corpus-wide counts. With random document partitioning and large shards, local statistics are close to global and often good enough. If not, the batch build computes global document frequencies and ships them into every segment's dictionary, so scores from different shards are comparable when merged." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Bottleneck", "Trigger", "Mitigation"], rows: [
          ["Fan-out load", "Corpus growth adds shards", "Tiering, result cache, early termination, two-level merging; bigger shards with faster hardware"],
          ["Hot queries", "News event, one query 1000x more common", "Result cache with request coalescing so one miss computes while others wait ([[cache-pitfalls]]); serve slightly stale"],
          ["Expensive queries", "Very common terms (stop words), long OR queries", "Stop-word handling, WAND, per-query CPU budget, truncated lists"],
          ["Tail latency", "Shard GC, disk stalls, compaction", "Hedged requests, deadlines, merge throttling"],
          ["Index build time", "More documents", "Parallel MapReduce, incremental segments, update only changed shards"],
          ["Index rollout", "Loading 20 TB into thousands of servers", "Stagger replicas, peer-to-peer distribution, keep old generation until healthy ([[deployment-strategies]])"],
          ["Replica or region loss", "Hardware or AZ failure", "Replicas across racks and zones; each region has a full index; reroute queries"],
          ["Query of death", "A query that crashes leaves", "Canary it on one or two leaf servers before fanning out (a technique Google has described), and blocklist it"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x corpus (100B docs):** 4,000 shards without tiering; deeper tiering (three tiers), smarter shard selection (route a query only to shards whose documents match its topic or site cluster, trading recall for cost), and more aggressive early termination. **10x QPS:** more replicas, better caching, smaller candidate sets. Serving is read-only, so it scales by adding replicas with no coordination." },
        { t: "h", text: "Failure handling and consistency" },
        { t: "p", text: "Search is **eventually consistent by nature**: the index always lags the web. The important consistency is within a single response: during a rollout, avoid mixing index generations in one merge (route all leaf calls of a query to one generation). When a shard is unreachable, answer with the rest and report `partial`. When the reranker is down, serve first-stage ranking. Degrade quality, not availability ([[failure-modes-spof]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why"], rows: [
          ["Index sharding", "By document", "By term", "Keeps intersections local; term sharding ships huge postings"],
          ["Index updates", "Immutable segments with merge", "In-place updates", "Immutability gives compression, lock-free reads and safe caching"],
          ["Fresh content", "Base plus fresh index", "Rebuild only", "Minutes of freshness for a small part of the corpus without recomputing 10B docs"],
          ["Ranking", "Cascade: cheap to expensive", "Single model over all matches", "Cannot afford expensive scoring of millions of matches"],
          ["Serving storage", "SSD with RAM-cached hot data", "Entire index in RAM", "20 TB per copy in RAM times replicas is expensive; keep tier 1 in RAM"],
          ["Partial results", "Allowed", "Wait for every shard", "Tail latency would dominate"],
          ["Build versus buy", "Custom for web scale", "Elasticsearch / OpenSearch / Solr", "For up to billions of documents of your own data, use Elasticsearch: it already implements sharding, segments, BM25 and scatter-gather ([[search-engines]])"]
        ] },
        { t: "p", text: "**Vector and hybrid search.** Embedding-based retrieval finds semantically related pages that share no words. It adds an approximate nearest neighbour index alongside the inverted index, with its own sharding and memory cost, and the results are fused with keyword retrieval before reranking. Keyword retrieval remains essential for exact terms, names and codes. Mention it as an extension rather than replacing the inverted index." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. How do you make a phrase query work?" },
        { t: "p", text: "Positions are stored in postings. Intersect documents containing all terms, then verify that positions are consecutive (position of term two equals term one plus 1). For very common phrases ('to be or not to be') you can index selected bigrams as terms to avoid huge intersections, at the cost of index size." },
        { t: "h", text: "2. How would you return the newest results for a breaking event?" },
        { t: "p", text: "Fast-crawl important news sources on a short interval (or accept push notifications), route them through the fresh indexing path (seconds to minutes), and have the query understanding detect spiking queries (compare current rate with baseline) so freshness signals get more weight and the result cache TTL drops." },
        { t: "h", text: "3. How do you implement pagination, say page 5?" },
        { t: "p", text: "Each leaf returns `page*size` candidates and the root merges, then slices; cost grows with depth. Cache the merged candidate list for the query for a short period so page 2 to 5 reuse it, and cap depth. A token encoding the query and the last score avoids inconsistencies when the index changes between pages (exact stability is not promised)." },
        { t: "h", text: "4. One shard is much larger or hotter than others. What do you do?" },
        { t: "p", text: "Document sharding by a hash of doc id balances size well. If popularity skews, add replicas for that shard only, or split it. Use many more logical shards than servers so a shard can move without rehashing ([[resharding-hotspots]])." },
        { t: "h", text: "5. Why does document-partitioned search have different IDF per shard, and does it matter?" },
        { t: "p", text: "Each shard computes IDF from its own documents unless told otherwise. With large random shards the differences are small. With skewed shards (for example time-based indexes) a term common in one shard scores differently; precompute global statistics or do a two-phase query that first collects term stats." },
        { t: "h", text: "6. How do you handle a shard replica that is behind (stale)?" },
        { t: "p", text: "Segments are versioned by generation; a router only sends a query to replicas at or above the required generation. A lagging replica is removed from rotation until it catches up. The result cache key includes the generation to avoid serving results from an older index." },
        { t: "h", text: "7. How would you do spelling correction?" },
        { t: "p", text: "Build a vocabulary with frequencies from the corpus and, better, from query logs. For a term, generate candidates within edit distance 1-2 (a symmetric-delete or k-gram index makes this fast), rank by the probability of the candidate times the likelihood of the typo (noisy channel), and only correct when the original is rare and the candidate is much more common." },
        { t: "h", text: "8. How do you know a ranking change is good?" },
        { t: "p", text: "Offline metrics on human-judged query sets (NDCG, precision at 10), then online A/B tests watching click-through, reformulation rate and time-to-success, with guardrail latency metrics. Clicks alone are biased by position, so use interleaving or debiasing." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Crawler, indexer, inverted index, query service", "Knows BM25 or TF-IDF and mentions PageRank", "Shards the index and caches results"], cons: ["Does not choose between document and term sharding or justify it", "Ignores fan-out and tail latency", "Single-stage ranking over everything", "Index updates hand-waved"], useWhen: "Passing for most roles." },
          { name: "Strong answer", pros: ["Numbers: 20 TB index, 400 shards, fan-out of 7 million shard queries/s (already halved by the result cache) cut a further 3.6x with tiering", "Explains posting compression, skips and intersection", "Chooses document partitioning and shows why term partitioning fails", "Handles the tail: deadlines, hedging, partial results", "Cascade ranking, BM25 plus link signals, and separate offline computation", "Freshness via segments and merge, deletion bitmaps, base plus fresh index", "Knows when to just use Elasticsearch"], cons: [], useWhen: "Strong hire signal." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Using a relational `LIKE '%word%'` for search.",
          "Scoring every matching document with a heavy model.",
          "Term-partitioned index with no discussion of cross-shard intersections.",
          "No caching or tiering at web scale.",
          "Failing the whole query because one shard is down."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Offline: crawl, parse, dedupe, compute link scores, and build an inverted index with compressed postings, partitioned by document into 400 shards, published as immutable generations with a small fresh index on top. Online: normalise and spell-correct, check a result cache, else fan out through a merge tree to tier 1 and only if needed tier 2, each leaf scoring BM25 plus static rank and returning a local top list; rerank a few hundred with a richer model and build snippets. Keep latency with deadlines, hedged requests and partial results. 20 TB of index is not the problem, the 400x fan-out is, so caching and tiering are the design.'" }
      ]
    }
  ],
  takeaways: [
    "Search is precomputation: an inverted index turns a scan of billions of pages into intersecting a few sorted lists.",
    "Partition by document: every shard searches its slice and returns a local top-k; term partitioning would ship giant postings across the network.",
    "Fan-out drives cost: 20 TB of index is small, but 400 shards per query is large, so use result caching and a high-quality first tier.",
    "With hundreds of shards, tail latency dominates: deadlines, hedged requests, partial results and replica selection.",
    "Ranking is a cascade: cheap BM25 plus static signals on the leaves, expensive models on a few hundred candidates.",
    "Static signals like PageRank are computed offline; BM25 rewards rare terms, saturates term frequency and normalises length.",
    "Freshness comes from immutable segments, deletion bitmaps and merges, plus a small fresh index merged with the batch-built base.",
    "Degrade quality rather than availability, and use Elasticsearch unless you truly are at web scale."
  ],
  interviewQuestions: [
    { q: "Should the inverted index be sharded by document or by term? Defend your answer.", level: "SDE-2", hint: "Where does the intersection happen?", answer: ["By document: intersection and scoring happen locally, only top candidates cross the network, load balances naturally and failures degrade gracefully.", "Term partitioning reduces fan-out but must move huge postings lists for multi-term queries and creates hot shards on popular terms.", "Accept fan-out with document partitioning and reduce it via caching, tiering and a merge tree."] },
    { q: "Your p99 latency is far above p50 although each shard is usually fast. Why, and what do you do?", level: "SDE-2", hint: "Probability that any of N calls is slow.", answer: ["The query waits for the slowest of hundreds of leaf calls; with 1% slow per leaf and 400 leaves, about 98% of queries see a slow one.", "Set deadlines and return partial results, send hedged requests to another replica after a high percentile, balance by load and reduce causes (GC, merges).", "Reduce fan-out with tiering."] },
    { q: "How do you keep the index fresh without rebuilding it all?", level: "SDE-2", hint: "Immutable segments.", answer: ["Buffer new documents and flush small immutable segments that are searched alongside the base.", "Mark updated or deleted documents in a bitmap; merge segments in the background to reclaim space.", "Recrawl by change rate and importance; batch rebuild periodically and keep a small fresh index for recent changes."] },
    { q: "Why is ranking done in multiple stages?", level: "SDE-2", hint: "Cost per candidate.", answer: ["Matching documents number in millions; an expensive model cannot score them all within the latency budget.", "Cheap retrieval with BM25 and static scores narrows to a few hundred; a learned model with many features reranks them.", "This trades a little recall at stage one for large latency and cost savings."] }
  ],
  quiz: [
    { q: "Each of 200 leaf shards responds slowly 0.5% of the time, independently. Roughly what fraction of queries are slow if every query waits for all shards?", options: ["0.5%", "About 63%", "About 5%", "100%"], answer: 1, explain: "The chance that none of 200 is slow is 0.995^200, about 0.37, so about 63% of queries meet at least one slow leaf. Treating the per-shard rate as the query rate (0.5%) ignores fan-out." },
    { q: "Why are postings lists stored sorted by document id?", options: ["So the newest documents appear first", "It removes the need for a term dictionary", "It allows delta compression and linear-time intersection with skipping", "It makes PageRank unnecessary"], answer: 2, explain: "Sorted ids give small gaps (compressible) and let two lists be merged like a merge sort, skipping blocks using skip pointers. Freshness ordering is handled separately." },
    { q: "A query for a very common word and two rare words is slow. Which technique helps most in retrieval?", options: ["Add more replicas of the document store", "Sort postings by term frequency only", "Increase the result cache TTL to a week", "Start from the rarest list and skip blocks in the common list (with block-max skipping for top-k)"], answer: 3, explain: "Driving the intersection from the rarest term visits very few documents of the common term, using skips. Block-max scoring skips blocks that cannot enter the top k. Replicas and TTL do not reduce the work of this query." },
    { q: "A page must be removed for legal reasons immediately. The base index is rebuilt weekly. What is the best approach?", options: ["Check a serving-time blocklist (and mark the doc deleted) so it disappears within seconds", "Wait for the next rebuild", "Lower its PageRank in the batch job", "Delete it from the raw page store only"], answer: 0, explain: "Serving-time filtering acts immediately without rebuilding; the deletion bitmap or next build finishes the job. Changing PageRank does not remove it, and deleting the raw copy does not affect already built segments." },
    { q: "What does BM25 length normalisation prevent?", options: ["Very long documents winning merely because they contain more words", "Short documents being indexed", "Rare words from scoring higher than common ones", "PageRank from affecting the order"], answer: 0, explain: "Without normalisation a long page has higher term counts by chance. BM25 scales the frequency by the document length relative to average. Rare words are intentionally scored higher by IDF." },
    { q: "Why does caching the full result page work well even though many queries are unique?", options: ["All queries are identical", "Query frequency is heavily skewed, so a small set of head queries accounts for much of the traffic", "Caching reduces index size", "Unique queries are cached anyway and reused later"], answer: 1, explain: "A head of popular queries repeats constantly and gives high hit rates, while the long tail mostly misses and relies on fast retrieval. Caching unique one-off queries gives almost no reuse." }
  ],
  flashcards: [
    { front: "Inverted index", back: "Map from term to a sorted list of documents containing it (with frequencies and positions), plus a term dictionary." },
    { front: "Document vs term partitioning", back: "Document: each shard indexes a subset of documents and all shards are queried. Term: each shard owns terms; intersections cross the network. Web search uses document partitioning." },
    { front: "BM25", back: "Text relevance score: sum over query terms of IDF times saturating, length-normalised term frequency." },
    { front: "PageRank", back: "Iterative link-based importance: a page matters if important pages link to it; damping factor about 0.85; computed offline." },
    { front: "Tiered index", back: "A small high-quality tier is queried first; larger lower tiers only if results are insufficient, saving fan-out." },
    { front: "Hedged request", back: "After a delay (around p95), send the same read to another replica and use whichever answers first; trims tail latency." },
    { front: "Why immutable segments?", back: "Lock-free reads, good compression, easy caching; updates are new segments plus deletion bitmaps and periodic merges." },
    { front: "Cascade ranking", back: "Cheap scoring over many candidates, expensive models over few; keeps latency and cost bounded." },
    { front: "Partial results", back: "If a shard misses the deadline, return results from the others and flag it rather than failing the query." },
    { front: "SimHash", back: "Fingerprint where similar documents have similar bits, used for near-duplicate detection." }
  ],
  resources: [
    { title: "The Anatomy of a Large-Scale Hypertextual Web Search Engine", url: "https://research.google/pubs/the-anatomy-of-a-large-scale-hypertextual-web-search-engine/", type: "paper", author: "Brin and Page", why: "The original description of crawling, indexing and PageRank; read for the overall architecture.", free: true },
    { title: "Web Search for a Planet: The Google Cluster Architecture", url: "https://research.google/pubs/web-search-for-a-planet-the-google-cluster-architecture/", type: "paper", author: "Barroso, Dean, Holzle", why: "How query serving is partitioned and replicated over commodity machines.", free: true },
    { title: "Challenges in Building Large-Scale Information Retrieval Systems (WSDM 2009 keynote)", url: "https://static.googleusercontent.com/media/research.google.com/en//people/jeff/WSDM09-keynote.pdf", type: "paper", author: "Jeff Dean", why: "Slides on index partitioning, compression, caching and serving evolution with real trade-offs.", free: true },
    { title: "Apache Lucene", url: "https://lucene.apache.org/core/", type: "docs", author: "Apache", why: "The segment-based index library under Elasticsearch and Solr; a concrete implementation of these ideas.", free: true },
    { title: "Elasticsearch in production environments", url: "https://www.elastic.co/docs/deploy-manage/production-guidance/elasticsearch-in-production-environments", type: "docs", author: "Elastic", why: "Shards, replicas and how a packaged search engine scales, useful for the build-versus-buy answer.", free: true }
  ],
  viz: ["estimation-calculator", "cache-eviction"],
  checked: '2026-12-13',
  sources: [
    { title: "The Tail at Scale (Dean and Barroso, CACM 2013)", url: "https://www.barroso.org/publications/TheTailAtScale.pdf", supports: "Hedged requests after the 95th percentile with about 5% extra load, many small partitions per machine, good-enough partial results, canary requests" },
    { title: "Web Search for a Planet: The Google Cluster Architecture", url: "https://storage.googleapis.com/gweb-research2023-media/pubtools/4448.pdf", supports: "Index split into shards by document, replicated pool per shard, separate document servers for titles and snippets" },
    { title: "Challenges in Building Large-Scale Information Retrieval Systems (Jeff Dean, WSDM 2009)", url: "https://static.googleusercontent.com/media/research.google.com/en//people/jeff/WSDM09-keynote.pdf", supports: "Trade-offs of partitioning by document versus by word, and caching in front of index servers" },
    { title: "The Anatomy of a Large-Scale Hypertextual Web Search Engine", url: "https://snap.stanford.edu/class/cs224w-readings/Brin98Anatomy.pdf", supports: "PageRank definition, the random surfer model and a damping factor of 0.85" },
    { title: "Lucene BM25Similarity", url: "https://lucene.apache.org/core/9_12_0/core/org/apache/lucene/search/similarities/BM25Similarity.html", supports: "BM25 defaults k1 = 1.2 and b = 0.75 and the IDF formula" },
    { title: "Lucene 9.12 postings format", url: "https://lucene.apache.org/core/9_12_0/core/org/apache/lucene/codecs/lucene912/Lucene912PostingsFormat.html", supports: "Postings packed in blocks of 128 with skip data and per-block impacts" },
    { title: "Elastic: How shards affect relevance scoring", url: "https://www.elastic.co/blog/practical-bm25-part-1-how-shards-affect-relevance-scoring-in-elasticsearch", supports: "Term statistics are per shard by default, dfs_query_then_fetch gathers global ones, differences shrink with more data" },
    { title: "Detecting Near-Duplicates for Web Crawling (Manku, Jain, Das Sarma)", url: "https://research.google.com/pubs/archive/33026.pdf", supports: "SimHash fingerprints of near-duplicate pages differ in few bits" }
  ]
});
