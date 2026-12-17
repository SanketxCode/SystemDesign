SDH.addTopic({
  id: 'cs-instagram',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Instagram',
  subtitle: 'A photo-sharing network: presigned uploads, an async media pipeline, CDN delivery, sharded metadata, hot like counters, stories with TTL and explore.',
  level: 2,
  minutes: 55,
  importance: 2,
  tags: ['instagram', 'media-pipeline', 'cdn', 'sharding', 'counters', 'stories', 'explore'],
  prereqs: ['cs-news-feed', 'object-storage', 'cdn'],
  related: ['cs-twitter', 'cs-youtube-netflix', 'id-generation', 'sharding-partitioning', 'resharding-hotspots', 'cs-typeahead', 'search-engines', 'task-scheduling-workflows', 'cache-pitfalls'],
  summary: 'Instagram is a media-heavy read system on top of a feed. You will design the upload path (presigned URL straight to object storage, then an asynchronous processing DAG producing thumbnails and variants), deliver through a CDN, store metadata in sharded databases with time-sortable ids that embed the shard, absorb hot like counts with sharded counters, expire stories with TTLs, and sketch hashtag search and explore.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a photo and short-video sharing service. People upload media with captions, follow others, scroll a feed, like and comment, post 24-hour stories, search for people and hashtags, and discover new content on an explore page. The system is dominated by **bytes**: the metadata for a post is a kilobyte, the media behind it is megabytes and is read hundreds of times more often than it is written." },
        { t: 'p', text: "Three ideas carry the whole design. First, **media never flows through application servers**: uploads go straight to object storage and downloads come from a CDN. Second, **processing is asynchronous**: the upload API returns quickly, and a pipeline produces the thumbnails and sizes later. Third, **the feed is a derived view of metadata** exactly as in [[cs-news-feed]], so we reuse that design and spend our depth on the media path, counters, ids and stories." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Client asks for an upload ticket, PUTs the original to object storage via a presigned URL, then calls create-post with the upload id. A workflow of workers validates, strips EXIF, makes 4 resolutions and a blur placeholder, runs moderation, then flips the post to published and fans it out to feeds. Metadata lives in logical shards of a relational or wide-column store with 64-bit ids that embed time and shard. Images are served from a CDN with long-lived immutable URLs. Likes are unique rows plus sharded counters; stories are TTL rows with a 24-hour hot window; explore is a candidate and ranking funnel." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Consequence'], rows: [
          ['Functional', 'Upload a photo or short video with caption, tags and location.', 'Upload ticket, async pipeline.'],
          ['Functional', 'Follow users; home feed of followed users posts.', 'Reuse [[cs-news-feed]].'],
          ['Functional', 'Like, unlike and comment on a post; show counts.', 'Counter design; hot posts.'],
          ['Functional', 'Stories: media that expires after 24 hours; viewer list.', 'TTL storage and a tray ordering.'],
          ['Functional', 'Search users and hashtags; browse a hashtag.', 'Search index and tag index.'],
          ['Functional', 'Explore: recommended posts from accounts I do not follow.', 'Retrieval plus ranking, high level.'],
          ['Non-functional', 'Feed and image load fast worldwide (image p95 under 200 ms from the edge).', 'CDN and multiple resolutions.'],
          ['Non-functional', 'Uploaded media is never lost; processing may take seconds.', 'Durable object store before acknowledging.'],
          ['Non-functional', 'Read-heavy: 50 to 100 views per upload or more.', 'Optimise reads, cache aggressively.'],
          ['Non-functional', 'Highly available; eventual consistency acceptable for counts and feeds.', 'AP-leaning; counters approximate.']
        ], caption: 'Requirements.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Direct messages ([[cs-chat-system]]), ads, shopping, live streaming.',
          'Full video streaming pipeline with adaptive bitrate (short videos use a simplified version of [[cs-youtube-netflix]]).',
          'Machine-learning model internals for ranking and moderation; we describe where they plug in.',
          'Account management and privacy settings, except to note that visibility is enforced at read time.'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'Max media size and formats? (Assume photos up to 10 MB, short videos up to 100 MB and 60 seconds.)',
          'Should an uploaded post be visible instantly, or can it appear after processing? (After processing; the author sees a local preview at once.)',
          'Do we keep originals? (Yes: for re-encoding when formats change.)',
          'Is explore personalised? (Yes, but we give the high-level funnel only.)',
          'Do stories need a permanent archive? (Optional per user; the archive goes to cold storage.)'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: Instagram', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '500M = 5e8' },
          { label: 'Uploads per day (10% of DAU upload one post)', expr: '5e8 x 0.10', result: '5e7 /day' },
          { label: 'Average upload QPS', expr: '5e7 / 86,400', result: '~579 /s' },
          { label: 'Peak upload QPS (3x)', expr: '579 x 3', result: '~1,740 /s' },
          { label: 'Image fetches per DAU per day', expr: 'assumption', result: '100' },
          { label: 'Image fetches per day', expr: '5e8 x 100', result: '5e10 /day' },
          { label: 'Average image read QPS (CDN edge)', expr: '5e10 / 86,400', result: '~578,700 /s' },
          { label: 'Peak image read QPS (3x)', expr: '578.7k x 3', result: '~1.74M /s' },
          { label: 'Read : write ratio (image fetches to uploads)', expr: '5e10 / 5e7', result: '1,000 : 1' },
          { label: 'Original photo size', expr: 'assumption', result: '3 MB' },
          { label: 'Stored variants: 1080w 300 KB + 640w 120 KB + 320w 40 KB + thumb 10 KB', expr: '300 + 120 + 40 + 10', result: '470 KB' },
          { label: 'Storage per photo (original + variants)', expr: '3 MB + 0.47 MB', result: '~3.5 MB' },
          { label: 'New media storage per day', expr: '5e7 x 3.5 MB', result: '175 TB /day' },
          { label: 'Per year', expr: '175 TB x 365', result: '63,875 TB = ~63.9 PB' },
          { label: 'Five years, with erasure coding overhead 1.5x', expr: '63.9 PB x 5 x 1.5', result: '~479 PB' },
          { label: 'Average delivered bytes per image fetch', expr: 'mix of variants', result: '100 KB' },
          { label: 'Average egress', expr: '578.7k x 100 KB', result: '~57.9 GB/s = ~463 Gbps' },
          { label: 'Peak egress (3x)', expr: '463 Gbps x 3', result: '~1.39 Tbps' },
          { label: 'Origin egress with 95% CDN hit ratio (average)', expr: '463 Gbps x 5%', result: '~23 Gbps' },
          { label: 'Likes per day (10 per DAU)', expr: '5e8 x 10', result: '5e9 /day' },
          { label: 'Like write QPS average / peak', expr: '5e9 / 86,400; x3', result: '~57,900 /s; ~174,000 /s' },
          { label: 'Metadata: 1 KB per post, 5 years, 3x', expr: '5e7 x 1 KB x 365 x 5 x 3', result: '~274 TB' },
          { label: 'Stories: 20% of DAU post one, 1.5 MB each', expr: '1e8 x 1.5 MB', result: '150 TB /day (24 h hot window)' },
          { label: 'Story views per day (40 per DAU)', expr: '5e8 x 40', result: '2e10 /day = ~231,500 /s' }
        ], note: "Consequences: (1) The write path is tiny (579 per second) but each write is heavy (3.5 MB), so the upload path is about bandwidth and background compute, not QPS. (2) The read side is 1,000:1 and measured in terabits: the CDN is the system. At 95% hit ratio origin serves about 23 Gbps on average, so the origin object store plus a regional shield cache must be sized for that, and the hit ratio is the most valuable metric to protect. (3) Petabytes per year force object storage with erasure coding and lifecycle tiering; originals older than a month move to colder storage. (4) 174k likes per second at peak says counts cannot be a row update on the post. (5) Stories add 150 TB of short-lived data per day, an argument for TTL-based deletion and a separate hot tier." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Adjust uploads per user and average image size to see how storage and CDN egress scale; note that egress, not storage, is the first bill to explode.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "Standard REST or GraphQL over HTTPS with bearer tokens, rate limits per user, and idempotency on writes. The distinctive part is the two-phase upload, which keeps large bytes away from API servers. See [[rest-api-design]], [[api-design-best-practices]] and [[graphql]] if the interviewer mentions mobile over-fetching." },
        { t: 'code', lang: 'text', code: "POST /v1/media/uploads\nAuthorization: Bearer <token>\n{ \"content_type\": \"image/jpeg\", \"size_bytes\": 3145728, \"sha256\": \"c3ab...\" }\n\n201 Created\n{ \"upload_id\": \"up_7f3a\", \"method\": \"PUT\", \"url\": \"https://media-ingest.example/raw/up_7f3a?X-Sig=...&exp=1792056000\",\n  \"expires_in\": 900, \"chunk_size\": 4194304 }\n\n// client PUTs the bytes directly to the object store, no app server in the path\n\nPOST /v1/posts\nIdempotency-Key: 0c2e8b4a-...\n{ \"upload_ids\": [\"up_7f3a\"], \"caption\": \"Sunset #goa\", \"location_id\": \"loc_55\", \"tags\": [\"goa\"] }\n\n202 Accepted\n{ \"post_id\": \"2791002345562185728\", \"status\": \"processing\" }", caption: 'Two-step upload. 202 Accepted because publishing completes asynchronously.' },
        { t: 'code', lang: 'text', code: "GET /v1/posts/2791002345562185728\n200 { \"id\": \"2791002345562185728\", \"status\": \"published\", \"author\": { \"id\": \"u_9\", \"name\": \"asha\" },\n       \"media\": [ { \"type\": \"image\", \"blurhash\": \"LEHV6nWB2yk8\", \"variants\": [\n          { \"w\": 1080, \"url\": \"https://cdn.example/i/9f/2791002345562185728_1080.webp\" },\n          { \"w\": 640,  \"url\": \"https://cdn.example/i/9f/2791002345562185728_640.webp\" } ] } ],\n       \"caption\": \"Sunset #goa\", \"like_count\": 1423, \"comment_count\": 31, \"viewer_has_liked\": false }\n\nPUT    /v1/posts/{id}/like      -> 204   (idempotent)    DELETE /v1/posts/{id}/like -> 204\nPOST   /v1/posts/{id}/comments  { \"text\": \"Nice\" }  -> 201 { \"comment_id\": \"...\" }\nGET    /v1/posts/{id}/comments?limit=20&after=<comment_id>\nGET    /v1/feed?limit=12&cursor=...           GET /v1/explore?cursor=...\nPOST   /v1/stories (same upload flow)         GET /v1/stories/tray                 GET /v1/stories/{user}/items", caption: 'Core read and write endpoints.' },
        { t: 'h', text: 'Design notes' },
        { t: 'list', ordered: false, items: [
          '**Presigned URLs** give the client a short-lived, scoped permission to write exactly one object key; the app server never sees bytes, and a malicious client cannot overwrite other objects. Use chunked or resumable uploads for video so a dropped connection does not restart a 50 MB file.',
          '**Idempotency**: create-post carries an idempotency key, and like and unlike are naturally idempotent set operations on (post, user).',
          '**Pagination** is cursor-based for feeds and comments (id of the last item); ids are time-sortable so the cursor is stable. See [[cs-news-feed]].',
          '**Media URLs are content-addressed or id-based and immutable** (the id and variant name are in the path), so the CDN can cache them for a year; edits create new variants and new URLs rather than invalidating.',
          '**Errors**: 413 for oversize, 415 for an unsupported type, 422 if the upload is not complete, 409 for a duplicate idempotency key with a different body, 429 for rate limits.'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Entity', 'Keys and columns', 'Store and sharding'], rows: [
          ['media object', 'raw/up_id (original), derived/{post_id}/{variant}.webp', 'Object store; prefix with a hash to spread partitions; lifecycle rules.'],
          ['posts', 'post_id (time-sortable, embeds shard), author_id, caption, media[], location_id, created_at, status', 'Logical shard of the author; secondary index author_id + created_at.'],
          ['users', 'user_id, handle, profile, follower_count, private flag', 'Sharded by user_id; heavily cached.'],
          ['follows', 'follower_id, followee_id (and reverse copy)', 'As in [[cs-news-feed]].'],
          ['likes', '(post_id, user_id) unique; reverse index (user_id, post_id)', 'Shard follows the post (shard id inside post_id).'],
          ['like counters', 'post_id -> N sub-counters', 'Cache plus durable counter store; reconciled from likes.'],
          ['comments', 'post_id (partition), comment_id (clustering, time-sortable), author_id, text', 'Co-located with the post shard; paginate by comment_id.'],
          ['hashtag index', '(tag, day bucket) -> post_ids newest first', 'Wide-column or search index.'],
          ['story items', 'author_id, story_id, media_ref, expires_at', 'TTL column; separate hot store; 24 h plus archive option.'],
          ['story views', '(story_id, viewer_id), viewed_at', 'TTL 24-48 h.'],
          ['feed cache', 'feed:{user} sorted set of post ids', 'Redis, see [[cs-news-feed]].']
        ], caption: 'Entities and where they live.' },
        { t: 'h', text: 'Why these stores' },
        { t: 'p', text: "Media bytes belong in an **object store** ([[object-storage]]): effectively unlimited, cheap per GB, 11-nines durability through replication or erasure coding, with HTTP access that CDNs understand. Metadata is small, relational in flavour (post, author, comments) and needs secondary access paths (by author, by time) and transactional integrity inside one entity. A sharded relational store is a legitimate answer when the access paths are known. We offer both: sharded relational as the default (strong per-shard transactions, easy secondary indexes), wide-column for append-only data (comments at huge scale, activity, hashtag index, story items with TTL). See [[sql-vs-nosql]] and [[db-selection-guide]]." },
        { t: 'h', text: 'Logical shards and ids that embed the shard' },
        { t: 'p', text: "Resharding a live database is painful ([[resharding-hotspots]]). The trick that makes it routine is to separate **logical shards** from **physical servers**: create many more logical shards (for example 8,192) than you need servers, map each logical shard to a physical database host in a small routing table, and when a host gets hot, move whole logical shards to a new host. No rows are re-hashed and ids never change." },
        { t: 'p', text: "The id of each post then carries its own location: 41 bits of milliseconds since a custom epoch, 13 bits of logical shard id (up to 8,192 logical shards), and 10 bits of per-shard sequence (1,024 ids per millisecond per shard). The id is generated inside the shard (a database function with a sequence) or by a service holding the shard map, and everything about a post (likes, comments) is stored on the same logical shard as the post. Given a post id you know the shard without any lookup, ids sort by time, and 8,192 shards times 1,024 ids per millisecond is over 8 million ids per millisecond, so id generation never limits throughput. Compare with [[id-generation]] and the Snowflake layout in [[cs-twitter]]." },
        { t: 'compare', title: 'Which shard key for posts?', items: [
          { name: 'Author (user_id) to logical shard', pros: ['Profile page (all posts by one user) is a single-shard query', 'Post, likes and comments for the same post colocate if shard id is embedded in the post id'], cons: ['A celebrity makes one logical shard hot (mitigate: cache, and a hot logical shard can be moved to a dedicated host)'], useWhen: 'Our choice.' },
          { name: 'Post id hash', pros: ['Even distribution'], cons: ['Profile page becomes scatter-gather over all shards', 'Needs a separate by-author index table'], useWhen: 'Write distribution matters more than profile reads.' },
          { name: 'Time range', pros: ['Archival is easy'], cons: ['All writes hit the newest shard, which is a permanent hot spot'], useWhen: 'Never for the primary store.' }
        ] },
        { t: 'callout', kind: 'tip', text: "State the invariant that makes this clean: post id decides the shard, and likes, comments and counters for the post always follow it. Cross-shard queries (a user's liked posts, a hashtag) use separate denormalised index tables rather than joins." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: naive upload through the app server' },
        { t: 'p', text: "The simplest design is for the client to POST the photo to an API server, which saves the file to local disk or a database BLOB and creates a row. It fails quickly. A 3 MB upload ties up a request thread for seconds on a slow mobile link; disks fill; a thumbnail must be generated inside the request; serving the images consumes the same servers' bandwidth; and a server crash loses files. Fix: take bytes off the application tier completely." },
        { t: 'h', text: 'Step 2: presigned uploads, an async pipeline and a CDN' },
        { t: 'diagram', caption: 'Upload, processing and delivery paths. Bytes touch only the object store and the CDN.', dir: 'LR',
          nodes: [
            { id: 'c', label: 'Mobile client', kind: 'client' },
            { id: 'api', label: 'API gateway + post svc', kind: 'gateway' },
            { id: 'raw', label: 'Object store: raw', kind: 'storage' },
            { id: 'ev', label: 'Upload event', kind: 'queue' },
            { id: 'wf', label: 'Media workers', kind: 'worker', sub: 'resize, EXIF, moderation' },
            { id: 'pub', label: 'Object store: derived', kind: 'storage' },
            { id: 'meta', label: 'Metadata shards', kind: 'db' },
            { id: 'fo', label: 'Feed fan-out', kind: 'worker' },
            { id: 'cdn', label: 'CDN edge', kind: 'cdn' },
            { id: 'feed', label: 'Feed service', kind: 'service' }
          ],
          edges: [
            { from: 'c', to: 'api', label: 'ticket, create post' },
            { from: 'c', to: 'raw', label: 'PUT (presigned)' },
            { from: 'api', to: 'ev', label: 'post created' },
            { from: 'ev', to: 'wf' },
            { from: 'wf', to: 'pub', label: 'variants' },
            { from: 'wf', to: 'meta', label: 'status=published' },
            { from: 'meta', to: 'fo', label: 'PostPublished' },
            { from: 'c', to: 'cdn', label: 'GET images' },
            { from: 'cdn', to: 'pub', label: 'miss (shield)', dashed: true },
            { from: 'c', to: 'feed', label: 'GET feed' },
            { from: 'api', to: 'meta' }
          ] },
        { t: 'sequence', caption: 'Publish a photo.', actors: [
          { id: 'c', label: 'Client' }, { id: 'api', label: 'Post service' }, { id: 'os', label: 'Object store' }, { id: 'wf', label: 'Media workflow' }, { id: 'db', label: 'Metadata shard' }, { id: 'fo', label: 'Feed fan-out' }
        ], steps: [
          { from: 'c', to: 'api', text: 'POST /media/uploads (type, size, sha256)' },
          { from: 'api', to: 'c', text: 'upload_id + presigned URL (15 min)', dashed: true },
          { from: 'c', to: 'os', text: 'PUT original bytes (resumable chunks)' },
          { from: 'c', to: 'api', text: 'POST /posts (upload_ids, caption) + Idempotency-Key' },
          { from: 'api', to: 'db', text: 'INSERT post status=processing (id with embedded shard)' },
          { from: 'api', to: 'c', text: '202 Accepted, post_id (client shows local preview)', dashed: true },
          { from: 'api', to: 'wf', text: 'process-post job (outbox), after verifying the object is complete' },
          { from: 'wf', to: 'os', text: 'write variants: 1080, 640, 320, thumb + blurhash' },
          { from: 'wf', to: 'db', text: 'UPDATE post status=published, media variants' },
          { from: 'db', to: 'fo', text: 'PostPublished event (outbox)', note: 'followers feeds updated as in the news-feed design' }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Ticket and direct upload', text: 'The API validates type and size, creates an upload record and returns a presigned URL. The client uploads straight to the raw bucket. The API tier handles only small JSON.' },
          { title: 'Create the post early', text: 'Posting is a metadata write with status=processing. The client already has the image locally, so it renders instantly; other users do not see it until published.' },
          { title: 'Asynchronous processing', text: 'A workflow engine or queue-driven worker pool performs the steps in deep dive 1 and finally flips status to published. Trigger it from create-post (through the outbox), not from the storage ObjectCreated event: the PUT finishes before the post row exists, so workers could finish first, find nothing to update and leave the post stuck in processing. The PostPublished event also goes out through an outbox ([[outbox-pattern]]).' },
          { title: 'Fan-out to feeds', text: 'The PostPublished event drives the hybrid fan-out from [[cs-news-feed]]: push ids into follower feed lists for normal authors, pull for large accounts. We also write to the hashtag index and the notification pipeline ([[cs-notification-system]]).' },
          { title: 'Delivery', text: 'Clients fetch images from the CDN by immutable URL. On a CDN miss, a regional shield cache fetches from the derived-object store, so the origin sees roughly one request per object per region rather than one per edge.' }
        ] },
        { t: 'h', text: 'Feed and explore at a high level' },
        { t: 'p', text: "The home feed is the hybrid fan-out feed in [[cs-news-feed]]: Redis sorted sets of post ids, celebrity pull, ranking funnel, cursor pagination. We hydrate each id with post metadata, author profile, counters and the CDN URLs of the right variant for the device width." },
        { t: 'p', text: "**Explore** answers: show me posts from accounts I do not follow that I will like. It is a retrieval-and-ranking pipeline, not a fan-out. Candidate sources include posts liked by people similar to me, posts popular in my interest clusters (embedding-based nearest-neighbour search), trending hashtags and locations, and posts from accounts followed by people I follow. A cheap model scores several thousand candidates, a heavier model re-ranks a few hundred, and a policy layer applies diversity, safety and an integrity filter. Pre-compute candidate pools offline per interest cluster, and per-user personalisation is only the final scoring step. For cold-start users, serve globally trending content." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: the upload and media-processing pipeline',
      blocks: [
        { t: 'h', text: 'Upload options compared' },
        { t: 'compare', title: 'How does the file get to storage?', items: [
          { name: 'Through the API server', pros: ['Simple, server can validate content as it streams'], cons: ['Ties up threads for slow clients, the API tier carries all the bytes', 'Scales with bandwidth rather than QPS'], useWhen: 'Prototype only.' },
          { name: 'Presigned URL to object store (single PUT)', pros: ['API stays tiny; storage absorbs bandwidth', 'Object store gives durability immediately'], cons: ['Must validate after the fact (size, type, malware)', 'A large file on a bad link restarts from zero'], useWhen: 'Photos.' },
          { name: 'Presigned multipart or resumable (chunked)', pros: ['Resume after failure, parallel chunks', 'Per-chunk checksums'], cons: ['More client logic; incomplete uploads need cleanup'], useWhen: 'Video and large files. Add a lifecycle rule to delete abandoned multipart uploads. The tus protocol (see resources) is a concrete open design.' }
        ] },
        { t: 'h', text: 'Processing as a DAG' },
        { t: 'p', text: "After the bytes land, a set of steps turns an untrusted blob into safe, fast-to-serve assets. Some steps are independent (so run in parallel), some depend on earlier ones. Model it as a directed acyclic graph run by a workflow engine ([[task-scheduling-workflows]]) so each step is retried independently, and the whole thing is observable." },
        { t: 'steps', items: [
          { title: '1. Validate', text: 'Check size, magic bytes (not just the file extension), and decode successfully with a hardened image library (decoders are a classic attack surface; run workers in a sandbox with no network). Reject and mark the upload failed otherwise.' },
          { title: '2. Sanitise', text: 'Strip EXIF metadata that leaks location or device unless the user opted in; apply orientation; normalise colour profile.' },
          { title: '3a. Resize (parallel)', text: 'Generate the width ladder (1080, 640, 320, 150 thumb) in WebP or AVIF with JPEG fallback. Different devices and densities pick the right rung from a srcset, saving bytes at the edge.' },
          { title: '3b. Placeholder', text: 'Compute a blurhash or tiny inline preview (about 30 bytes) that the client renders while the real image loads.' },
          { title: '3c. Moderation and fingerprints', text: 'Run classifiers for policy violations and a perceptual hash against known-bad databases. The post stays hidden until this returns; for low-risk accounts you can publish first and take down later, a product decision with a legal flavour.' },
          { title: '4. Publish', text: 'When all parallel branches succeed, write variants into the derived bucket, update the post row to published, and emit PostPublished. If moderation flags it, route to review instead.' }
        ] },
        { t: 'p', text: "Failure handling: each step is idempotent, because it writes to a deterministic key such as derived/{post_id}/1080.webp, so a retry overwrites the same object. A step that fails permanently sends the post to a failed state and notifies the author. Workers scale on queue depth. Because resize is CPU-heavy but short (hundreds of milliseconds), a modest fleet handles 1,740 uploads per second at peak: 1,740 x 4 variants x 0.3 CPU-second is about 2,100 core-seconds per second, so roughly 2,100 cores at 100% busy or about 3,000 with headroom. Videos cost one to two orders of magnitude more and follow the DAG in [[cs-youtube-netflix]]." },
        { t: 'h', text: 'Delivery: CDN and cache hierarchy' },
        { t: 'list', ordered: false, items: [
          '**Edge cache** (hundreds of points of presence) holds the hot set. Long TTL (a year) plus immutable URLs mean we never purge.',
          '**Regional shield / mid-tier cache** collapses misses from many edges into one fetch per object per region, protecting the origin. Request coalescing ensures one origin fetch for simultaneous misses ([[cache-pitfalls]]).',
          '**Origin**: the derived object store. Key prefixes are hashed so no single prefix becomes a hot partition.',
          '**Variants selected by the client** based on screen width and network speed, so a phone on a slow link downloads 40 KB instead of 300 KB.',
          '**Tail hit ratio**: older posts have low hit ratios and cost origin reads; tier cold originals to cheaper storage and accept slower first loads. See [[cdn]].'
        ] },
        { t: 'callout', kind: 'sde2', text: "A strong answer quantifies CDN effect: 463 Gbps average egress at the edge versus about 23 Gbps at origin with a 95% hit ratio. Improving the hit ratio from 95% to 97% removes 40% of origin traffic, which is why immutable URLs and cache-key discipline (no per-user query parameters on image URLs) matter." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: likes, comments and hot counters',
      blocks: [
        { t: 'p', text: "Showing '1.4M likes' under a post sounds trivial. At 174,000 like writes per second at peak, with a viral post taking tens of thousands per second by itself, it is a famous trap. There are two separate things: the **set of likes** (who liked, needed for 'did I like this' and the liked-by list) and the **count** (a number shown to everyone). Treat them separately." },
        { t: 'h', text: 'The like set' },
        { t: 'p', text: "A like is an idempotent edge (post_id, user_id). Store it in the post's shard with a unique key so double taps are no-ops. Keep a reverse index (user_id, post_id) for 'posts I liked'. The viewer_has_liked flag on a feed item is a batched point lookup into a cache of the viewer's recent likes or a Bloom filter in front of the table ([[probabilistic-structures]]); we never scan the set." },
        { t: 'h', text: 'The count: options' },
        { t: 'compare', title: 'Counting likes', items: [
          { name: 'SELECT COUNT(*) on read', pros: ['Always exact'], cons: ['O(likes) per read; unusable for posts with millions'], useWhen: 'Tiny systems.' },
          { name: 'UPDATE posts SET like_count = like_count + 1', pros: ['Simple and transactional'], cons: ['One hot row: lock contention serialises writers; a viral post caps at a few thousand writes per second', 'Replication lag and write amplification on the post row'], useWhen: 'Posts with modest traffic.' },
          { name: 'Sharded counters', pros: ['N sub-counters per post; a like increments one chosen by hash of user id; contention drops N-fold', 'Reads sum N values or read a cached total'], cons: ['Reads cost N lookups unless cached; more keys'], useWhen: 'Hot posts. Create shards lazily: start at 1, and raise N when write rate crosses a threshold.' },
          { name: 'Event stream with batched aggregation', pros: ['Like events go to a log; an aggregator sums per post per second and applies one increment', 'Writes to the store drop by the batch factor'], cons: ['Count lags by the window (seconds); needs reconciliation against the like set'], useWhen: 'Default at our scale, combined with sharded counters for the hottest posts.' }
        ] },
        { t: 'p', text: "Our design: like writes insert the edge and publish a LikeAdded event only when a row was actually inserted (LikeRemoved, only when one was deleted), so a double tap cannot inflate the count. An aggregator consuming the log keeps an in-memory map post_id to delta and flushes every second, applying one INCRBY per post to a counter in the cache tier and persisting periodically to the durable counter. Reads of a post's count hit the cache. A nightly job reconciles counters from the likes table for posts whose counter diverged, which repairs lost events. The count shown can therefore be a few seconds stale and slightly wrong, and nobody can tell; exact counts of who liked are still available." },
        { t: 'code', lang: 'text', code: "# hot post, 64 sub-counters in Redis\nINCR  likes:2791002345562185728:{hash(user_id) mod 64}\n# read: sum 64 keys (MGET; pipelined GETs on Redis Cluster, where they sit in different slots)\n# or read the aggregated key refreshed every second\nMGET  likes:2791002345562185728:0 ... likes:2791002345562185728:63", caption: 'Sharded counter sketch. Only posts above a write-rate threshold use the 64-way layout.' },
        { t: 'h', text: 'Comments' },
        { t: 'p', text: "Comments are append-heavy and read newest-first or top-first. Partition by post id (same logical shard as the post), cluster by comment_id (time-sortable), and paginate with a cursor on comment_id. Threads are one level deep: a reply stores parent_id and is fetched lazily per parent. A viral post's comment partition can become huge, so bucket it by comment_id range or time, as in the message-store design in [[cs-chat-system]]. Spam and abuse run through the same async moderation path as posts, and a muted or blocked author is filtered at read time." },
        { t: 'h', text: 'Hot post reads' },
        { t: 'p', text: "A viral post is read millions of times: cache its metadata under replicated keys with a short TTL, serve counters from the aggregated cache key, and let the CDN take the image. The mitigation list is the same as for a hot tweet in [[cs-twitter]]." }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: stories, hashtags and search',
      blocks: [
        { t: 'h', text: 'Stories with a 24-hour TTL' },
        { t: 'p', text: "A story is a media item with expires_at = created_at + 24 h. The access pattern is different from posts: read volume is huge in the first hours, then zero, and everything must disappear for viewers at exactly the 24-hour mark." },
        { t: 'list', ordered: false, items: [
          '**Storage**: story metadata in a wide-column store using native row TTL, partitioned by author_id (a user has a handful of active stories). Expiry needs no delete job: Cassandra tombstones a row when its TTL passes and compaction drops it after the grace period. Media goes to a separate bucket with a lifecycle rule (delete after 2 days), or to the archive bucket if the user enabled archiving.',
          '**Visibility is enforced at read time** by checking expires_at, not by waiting for deletion jobs; deletion is garbage collection, correctness comes from the timestamp check.',
          '**The story tray** (the row of circles) is a read-time computation: for the user, take the people they follow with an active story, order by affinity and unseen-first. Maintain a small per-user set of authors who have active stories (updated on story create and expiry). At 231k story views per second, cache each author story list for seconds.',
          '**Seen state**: a per-(viewer, author) watermark of the last story seen, so the tray can sort unseen first. Per-story viewer lists are written as (story_id, viewer_id) rows with TTL and are shown only to the author, paged.',
          '**Pre-fetching**: clients prefetch the next few stories to make taps instant, trading bandwidth for latency; the CDN absorbs it because story media is also immutable by URL.',
          '**View counts** use the same batched-counter pattern as likes.'
        ] },
        { t: 'h', text: 'Hashtags' },
        { t: 'p', text: "On post publish, the pipeline extracts tags and writes entries into a hashtag index keyed by (tag, day bucket) with post ids newest first, in a wide-column store. A hashtag page shows 'top' and 'recent': recent is a range scan of newest buckets; top is a periodically recomputed list (engagement over the last N hours) stored per tag. Very popular tags would create hot partitions, so spread them with additional buckets and replicate hot tag pages in cache. Counting posts per tag uses the same batched counters." },
        { t: 'h', text: 'Search' },
        { t: 'p', text: "Search covers accounts, hashtags and places, and its inputs are small strings, so an inverted index in Elasticsearch or a custom service fits ([[search-engines]]). Index documents are fed by change events from the user and tag tables, so search is eventually consistent by seconds. Typing suggestions use prefix structures (tries or n-gram indexes) with popularity-weighted ranking; see [[cs-typeahead]] for the design. Rank accounts by a mix of text match, follow-graph proximity (accounts followed by people I follow rank higher) and popularity. Private accounts and blocked users are filtered at query time." },
        { t: 'callout', kind: 'note', text: "Interviewers often probe 'how do you delete a photo everywhere?' Answer: soft-delete the post row, emit PostDeleted, purge hashtag and search entries, invalidate caches, and let hydration drop it from feeds. CDN copies expire by TTL or are purged by key for legal removals; because URLs are immutable, a purge API on the object key is the one place we actively invalidate." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['10x traffic', 'CDN egress cost and origin bandwidth', 'Raise hit ratio (immutable URLs, longer TTL, shield tier), serve AVIF/WebP, lower-resolution variants on slow networks, peer with ISPs or place cache boxes inside ISP networks.'],
          ['10x uploads', 'Media worker backlog; moderation latency', 'Autoscale worker pools on queue age; priority lanes (new users and reported content first); defer low-value variants.'],
          ['100x data', 'Object store cost; metadata shards', 'Tier cold originals, drop unused variants and regenerate on demand, add logical shards by moving shards between hosts, never re-hash.'],
          ['Viral post', 'Hot metadata and counter keys, hot comment partition', 'Replicated keys, local caches, sharded counters, partition buckets.'],
          ['Celebrity posts', 'Fan-out explosion', 'Hybrid fan-out from [[cs-news-feed]].'],
          ['Region outage', 'Metadata shards or object store unavailable', 'Cross-region replication; read-only mode (feeds and images still served from CDN and replicas); queue uploads for later.']
        ], caption: 'Scaling.' },
        { t: 'h', text: 'Failure handling' },
        { t: 'list', ordered: false, items: [
          'Upload succeeded but create-post never arrived: the raw object has no post. A lifecycle job deletes orphans after 24 hours.',
          'Create-post arrived but the upload is incomplete: return 422 and let the client resume the upload. The pipeline never triggers until the object is complete.',
          'Processing worker crash mid-way: the workflow engine retries the step; writes are idempotent by deterministic key.',
          'Metadata shard failover: promote a replica; logical shard mapping means clients and other services keep using the same ids. In-flight writes may retry under the idempotency key.',
          'CDN or edge failure: DNS or anycast steers to other POPs; clients retry images with backoff; blurhash placeholders keep the UI usable. See [[retries-backoff-jitter]].',
          'Degraded mode: if ranking or explore is down, fall back to the chronological feed; if counters are down, hide counts; images and posts keep working.'
        ] },
        { t: 'h', text: 'Consistency choices' },
        { t: 'p', text: "Post metadata within a shard is transactional and the strong path for creating, deleting and changing visibility. Feeds, counters, tag indexes and search are eventual. Read-your-writes applies to the author: after posting, the post appears in their own profile and feed immediately via a direct read from the primary shard. Privacy changes (going private, blocking) must take effect at read time everywhere, not only after derived data converges. See [[consistency-models]] and [[replication-lag-patterns]]." },
        { t: 'h', text: 'Multi-region' },
        { t: 'p', text: "Users are homed to a region for writes; metadata replicates asynchronously to other regions for read availability and disaster recovery; media is replicated cross-region by the object store, and the CDN serves users from their nearest edge regardless. Fan-out is regional. See [[multi-region-architecture]] and [[disaster-recovery]]." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Upload', 'Presigned direct-to-store', 'Through API servers', 'Offloads bandwidth but needs post-hoc validation and orphan cleanup.'],
          ['Processing', 'Async DAG on a queue or workflow engine', 'Synchronous in request', 'Fast API and elastic compute vs. the post is not visible for a few seconds.'],
          ['Variants', 'Pre-generate a ladder', 'On-the-fly resize at the CDN or origin', 'Pre-generation costs storage and compute upfront. On-demand resizing (image proxy) saves storage but adds origin CPU and cold-start latency; many systems mix them: pre-generate the common sizes, resize rare ones on demand.'],
          ['Metadata DB', 'Sharded relational with logical shards', 'Cassandra / DynamoDB for everything', 'Relational gives secondary indexes and per-shard transactions; wide-column has easier horizontal scale. Mix by workload.'],
          ['Shard routing', 'Id embeds shard', 'Central lookup service', 'Embedding avoids a lookup hop but ties ids to the shard map; moving data between logical shards is impossible without changing ids, which is why moves are at logical-shard granularity.'],
          ['Counters', 'Sharded + batched, approximate', 'Exact synchronous counts', 'Exactness is paid for with a hot row; users cannot see the difference.'],
          ['Story expiry', 'TTL plus read-time check', 'Cron job deleting rows', 'TTL is cheaper and correct even when the sweeper is late.'],
          ['Feed', 'Hybrid fan-out', 'Pull-only', 'See [[cs-news-feed]].']
        ], caption: 'Alternatives.' },
        { t: 'p', text: "A note on **originals**: keeping the original and a ladder doubles storage but lets us re-encode into new formats (AVIF, then whatever follows) without asking users to re-upload. Whether to keep originals forever is a cost question. Many services keep them and tier them cold after a period, since only rare operations (re-encoding, legal export) read them." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. How do you prevent users uploading malicious files?' },
        { t: 'p', text: "Upload URLs are scoped to one key and expire quickly, and size and content-type limits are enforced with signed headers or a POST policy where the store supports them and re-checked after upload; the object lands in a quarantine bucket. The pipeline validates magic bytes, decodes with a hardened library in a sandbox, re-encodes (the output is a fresh file, so embedded payloads do not survive), strips metadata and only then publishes. Served images come from a different domain than the app, so a stored-XSS style attack cannot reach the main origin." },
        { t: 'h', text: '2. A photo of a celebrity gets 5 million likes in an hour. What happens to the system?' },
        { t: 'p', text: "That is 1,400 likes per second on one post. Likes append to the edge table, events aggregate per second, counters are sharded, and reads come from cache and the CDN. The only hot object is the post metadata key, which is replicated and cached locally. The fan-out of that post is a pull for followers of the celebrity (hybrid fan-out)." },
        { t: 'h', text: '3. How do you generate unique ids across shards without a central service?' },
        { t: 'p', text: "Each logical shard owns a sequence; the id is time bits, shard bits and the sequence, so uniqueness holds by construction and the id reveals its shard. The generator lives in the shard (a database function) or in a service instance that holds a lease on a set of shard ids." },
        { t: 'h', text: '4. How would you add a new image format, like AVIF, to existing posts?' },
        { t: 'p', text: "Because we kept originals, run a backfill job: iterate over posts by popularity, generate the new variant under a new key suffix, and update the post's variant list. Clients that support the format request it first; others keep using WebP and JPEG. New uploads get it from the pipeline. Hot content is converted first so the saved bandwidth arrives early." },
        { t: 'h', text: '5. How do you handle uploads from a user with a very bad connection?' },
        { t: 'p', text: "Resumable chunked uploads with per-chunk retry and checksums; the client keeps the upload id and the list of chunks confirmed. Background upload with a queue on device. The post appears locally at once as 'posting', and failure surfaces a retry button rather than losing the draft." },
        { t: 'h', text: '6. How do you keep a private account\'s content private?' },
        { t: 'p', text: "Visibility is checked at read time on every path: feeds filter by the viewer's approved-follow set, hashtag and search indexes mark private authors and filter, and media URLs for private accounts can be signed with short expiry so a leaked URL stops working. Going private triggers an async cleanup of derived data, but correctness never depends on it." },
        { t: 'h', text: '7. How do you handle a region where uploads suddenly spike 10x (a big event)?' },
        { t: 'p', text: "Object storage scales; the pipeline queue buffers. Autoscale workers, prioritise the cheap variants first (thumb and 640) so the post can publish with fewer variants and fill in the rest, and degrade moderation to async post-publish review for established accounts. The queue age metric drives scaling and alerting." },
        { t: 'h', text: '8. How would you design view counts for photos or videos?' },
        { t: 'p', text: "Client or CDN-log based events into a stream, deduplicated per user per window, aggregated in stream processing ([[stream-processing]]) into per-post counters with the same batched increments. Counts are approximate and displayed rounded. Exact analytics go to the warehouse." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Upload', 'Upload to an API server, store in S3.', 'Presigned/resumable direct upload, 202 with async processing, orphan cleanup, validation in a sandbox, idempotent create.'],
          ['Media', 'Generate a thumbnail.', 'Width ladder, modern formats, blurhash, EXIF strip, a DAG with retries, deterministic output keys, original retention policy.'],
          ['Delivery', 'Put a CDN in front.', 'Immutable URLs, shield tier, hit ratio math (463 Gbps edge vs 23 Gbps origin), variant selection by device and network.'],
          ['Metadata', 'One SQL database.', 'Logical shards on physical hosts, ids that embed time and shard, co-location of post, likes and comments, denormalised indexes for cross-shard queries.'],
          ['Counters', 'A like_count column.', 'Separate like set from count, sharded counters, batched aggregation, reconciliation, cached reads.'],
          ['Stories', 'Cron job deletes after a day.', 'Native TTL, read-time expiry check, tray as a computation, separate hot tier and archive.'],
          ['Scope', 'Tries to cover everything evenly.', 'Reuses the feed design from [[cs-news-feed]] and spends time on media, ids and counters; says what explore adds without pretending to design the model.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Images stored in the database, or served by application servers.',
          'Synchronous thumbnailing inside the upload request.',
          'A single SQL row counter updated per like with no mention of contention.',
          'Hash-mod-N sharding with no plan for resharding; ids that cannot locate their shard.',
          'Stories deleted by a nightly scan with no expiry check on read.',
          'No mention of how hot posts or celebrities are handled.',
          'No orphan cleanup or abandoned-upload story.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Mention cost explicitly. At petabytes per year and terabits of egress, the design's main levers are the CDN hit ratio, image format efficiency, tiering old originals and the number of variants. Treating cost as a design input is a strong SDE-2 signal." }
      ]
    }
  ],
  takeaways: [
    'Take bytes off the application tier: presigned, ideally resumable uploads go straight to object storage, and images are served from a CDN with immutable URLs.',
    'Return 202 and process asynchronously: validate in a sandbox, strip EXIF, generate a width ladder and blurhash, moderate, then publish via an outbox event; every step is idempotent by deterministic output keys.',
    'The read side is about 1,000 times the write side, so the CDN hit ratio is the primary lever: 95% hit means origin sees about 5% of the edge bytes.',
    'Use many logical shards mapped to fewer physical hosts, and 64-bit ids embedding time, shard and sequence, so resharding moves whole logical shards and ids locate their data without a lookup.',
    'Separate the like set (idempotent edge rows) from the like count (sharded, batched, approximate, reconciled).',
    'Stories use native TTL for cheap expiry but enforce the 24-hour rule at read time; the tray is a computed view.',
    'The home feed is the hybrid fan-out feed; explore is retrieval plus ranking over candidate pools, not fan-out.',
    'Plan for orphans and failure: abandoned uploads, upload without post, post without upload, and partial processing all need cleanup and retries.'
  ],
  interviewQuestions: [
    { q: 'Walk through uploading a photo in Instagram, from tap to appearing in followers feeds.', level: 'SDE-2', hint: 'Bytes bypass the app server; processing is async.', answer: [
      'Client requests a presigned URL and uploads the original directly to object storage (resumable for large files).',
      'Client creates the post (idempotent) and gets 202; status=processing.',
      'A workflow validates, sanitises, generates variants and blurhash, moderates, and writes derived objects.',
      'Status flips to published and an outbox event triggers hybrid feed fan-out and tag indexing; images are served from a CDN.'
    ] },
    { q: 'How do you count likes for a post receiving 50,000 likes per second?', level: 'SDE-2', hint: 'Separate the set from the count.', answer: [
      'Likes are idempotent (post, user) rows; the count is derived.',
      'Publish like events, aggregate per post per second in memory and apply batched increments.',
      'Use sharded sub-counters for posts above a write threshold and cache the summed total.',
      'Reconcile from the like set periodically; display approximate numbers.'
    ] },
    { q: 'Why embed the shard id in the post id?', level: 'SDE-2', hint: 'Routing without lookup, and resharding.', answer: [
      'Any service can route a post, its likes and comments to the right logical shard without a directory lookup.',
      'Ids stay time-sortable (timestamp in the high bits) and unique by construction (shard + sequence).',
      'Logical shards are much more numerous than physical hosts; rebalancing moves a logical shard to a new host and ids never change.',
      'Cross-shard queries need denormalised indexes.'
    ] },
    { q: 'How would you implement stories that expire after 24 hours?', level: 'SDE-2', hint: 'TTL plus read-time check.', answer: [
      'Store story rows with expires_at and a native TTL in a wide-column store, partitioned by author.',
      'Reads filter on expires_at so correctness does not depend on deletion timing.',
      'Media bucket has a lifecycle rule; optional archive for authors who opt in.',
      'The tray is computed from followed authors with active stories, unseen first, cached for seconds.'
    ] },
    { q: 'Your CDN hit ratio drops from 95% to 85% after a release. What is the impact and what do you check?', level: 'SDE-3', hint: 'Origin traffic triples.', answer: [
      'Origin traffic goes from 5% to 15% of edge bytes: a 3x increase, about 23 Gbps to 69 Gbps in our numbers.',
      'Check cache-key changes (new query parameter, per-user token in URL), TTL or Vary header changes, and variant URL changes.',
      'Roll back or fix the cache key; enable request coalescing and a shield tier; pre-warm popular objects.',
      'Add an alert on hit ratio and origin egress so regressions are caught in canary.'
    ] }
  ],
  quiz: [
    { q: 'Why does the API return 202 Accepted when creating a post with a photo?', options: ['The database write is slow', 'Idempotency requires it', 'The CDN has not warmed the image yet', 'Publishing depends on asynchronous processing (variants, moderation) that completes later'], answer: 3, explain: 'The post row exists but is not visible until the pipeline finishes. 202 tells the client that the request was accepted for processing, and the client keeps showing a local preview meanwhile.' },
    { q: 'A client has a presigned URL and uploads 3 MB successfully, but then the app crashes before calling create-post. What should the system do?', options: ['Leave the orphaned raw object until a lifecycle rule removes it after a retention window', 'Publish the photo anyway', 'Charge the user storage', 'Keep it forever in case the user returns'], answer: 0, explain: 'An upload without a post is garbage. Lifecycle rules on the raw bucket (for example delete after 24 hours) bound the cost and need no coordination.' },
    { q: 'Posts are stored on 8,192 logical shards across 64 hosts. A host is overloaded. What is the cheapest correct remedy?', options: ['Rehash all posts with a new modulus', 'Change every post id', 'Move some of its logical shards to a new host and update the routing table', 'Add a cache and ignore the shard'], answer: 2, explain: 'Logical shards are the unit of movement, so ids remain valid and no row is re-hashed. Rehashing or changing ids would invalidate references everywhere.' },
    { q: 'A viral post gets 40,000 likes per second. The like_count column on the post row stalls. Why, and what fixes it?', options: ['Disk is full; add disks', 'All increments serialise on one row lock; use sharded counters and batched aggregation', 'The CDN is slow; add more edges', 'The query planner chose a bad index'], answer: 1, explain: 'Each increment needs an exclusive lock on the same row, so throughput caps at a few thousand per second at best. Splitting into sub-counters or batching removes the contention.' },
    { q: 'Image URLs include a per-user session token as a query parameter. What is the most likely effect?', options: ['Better security with no cost', 'The CDN treats each URL as unique, collapsing hit ratio and sending far more traffic to origin', 'Larger images', 'Slower uploads'], answer: 1, explain: 'When the query string is part of the cache key (a common CDN setting), per-user parameters make every request a miss. Use immutable, user-independent URLs and authorise via other means (signed URLs only for private content).' },
    { q: 'A story is 24 hours and 1 minute old, but the TTL sweeper has not run. Should a viewer be able to see it?', options: ['Yes, deletion is eventually consistent', 'No; every read checks expires_at, and TTL deletion is just garbage collection', 'Only if they follow the author', 'Yes if cached on the CDN'], answer: 1, explain: 'Correctness comes from the timestamp check at read time. Background deletion only reclaims space and may lag.' }
  ],
  flashcards: [
    { front: 'Presigned URL upload', back: 'A short-lived, scoped URL letting the client PUT one object directly to storage, so the app tier never handles the bytes.' },
    { front: 'Why return 202 on post creation?', back: 'Publishing needs async processing (resize, moderation); the post is accepted but not visible until status becomes published.' },
    { front: 'Media ladder', back: 'Pre-generated resolutions (for example 1080/640/320/thumb) in modern formats, chosen per device width and network, plus a blurhash placeholder.' },
    { front: 'CDN shield (mid-tier) cache', back: 'A regional cache between edges and origin that collapses misses, so origin sees about one fetch per object per region.' },
    { front: 'Immutable media URLs', back: 'Id and variant in the path, never changed; the CDN can cache for a year without purges. Edits create new URLs.' },
    { front: 'Logical vs physical shards', back: 'Many logical shards mapped to fewer hosts. Rebalance by moving a logical shard, so no rehashing and stable ids.' },
    { front: 'Shard-embedded id layout', back: '41 bits ms timestamp, 13 bits logical shard id, 10 bits per-shard sequence: sortable, unique, and locates its shard.' },
    { front: 'Sharded counter', back: 'N sub-counters per hot object; write to one by hash, read the sum. Removes single-row contention.' },
    { front: 'Like set vs like count', back: 'Set: idempotent (post, user) rows for did-I-like. Count: derived, batched, approximate, reconciled periodically.' },
    { front: 'Story expiry', back: 'Native row TTL plus an expires_at check at read time; deletion jobs only reclaim space.' }
  ],
  resources: [
    { title: 'Snowflake (time-ordered 64-bit ids)', url: 'https://github.com/twitter-archive/snowflake', type: 'repo', author: 'Twitter (archived)', why: 'The reference for the timestamp, worker and sequence id layout that the shard-embedding scheme here adapts.', free: true },
    { title: 'TAO: Facebook distributed data store for the social graph', url: 'https://www.usenix.org/system/files/conference/atc13/atc13-bronson.pdf', type: 'paper', author: 'Bronson et al.', why: 'How a large photo and social product serves metadata and associations through a sharded store with a cache tier.', free: true },
    { title: 'Content Delivery Networks, primer', url: 'https://en.wikipedia.org/wiki/Content_delivery_network', type: 'article', author: 'Wikipedia', why: 'Terminology for edge, shield and origin tiers and cache-key behavior; a gentle starting point.', free: true },
    { title: 'tus: resumable file uploads protocol', url: 'https://tus.io/protocols/resumable-upload', type: 'docs', author: 'tus.io', why: 'A concrete open protocol for resumable, chunked uploads, useful for the video path.', free: true },
    { title: 'High Scalability', url: 'https://highscalability.com/', type: 'article', author: 'Todd Hoff', why: 'Archive of architecture write-ups on large-scale systems, including media-heavy platforms.', free: true }
  ],
  sources: [
    { title: 'Twitter Snowflake README', url: 'https://github.com/twitter-archive/snowflake', supports: 'Snowflake ids are 64-bit: 41 bits of millisecond time with a custom epoch, 10 bits machine id and 12 bits sequence, so ids sort roughly by time. The shard-embedded layout on this page is an adaptation of that idea, not a claim about Instagram.' },
    { title: 'Amazon S3 docs: Sharing objects with presigned URLs', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html', supports: 'A presigned URL gives time-limited access to a specific object, including uploading one, without the uploader holding credentials; it is a bearer token limited by its signer\'s permissions.' },
    { title: 'Amazon S3 storage classes', url: 'https://aws.amazon.com/s3/storage-classes/', supports: 'S3 is designed for 99.999999999% (11 nines) durability across at least 3 Availability Zones by default.' },
    { title: 'Amazon S3 docs: Lifecycle rule to delete incomplete multipart uploads', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html', supports: 'A bucket lifecycle configuration can delete incomplete multipart uploads.' },
    { title: 'BlurHash README (Wolt)', url: 'https://github.com/woltapp/blurhash', supports: 'A BlurHash is a short string of only about 20-30 characters representing an image placeholder, computed on the backend and stored with the image.' },
    { title: 'Redis docs: Cluster specification', url: 'https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/', supports: 'Redis Cluster multi-key operations work only when all keys hash to the same slot (hash tags force this), so MGET over keys in different slots does not work.' },
    { title: 'Apache Cassandra docs: Compaction overview', url: 'https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/overview.html', supports: 'When a TTL elapses Cassandra marks the data with a tombstone, and tombstones are removed by normal compaction after the grace period.' }
  ],
  checked: '2026-12-15',
  viz: ['estimation-calculator']
});
