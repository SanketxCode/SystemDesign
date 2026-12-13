SDH.addTopic({
  id: 'cs-youtube-netflix',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design YouTube / Netflix',
  subtitle: 'Resumable upload, a parallel transcoding DAG, adaptive bitrate streaming from a CDN, popularity-based edge placement and view counting at scale.',
  level: 3,
  minutes: 60,
  importance: 3,
  tags: ['video', 'transcoding', 'abr', 'hls', 'dash', 'cdn', 'open-connect', 'view-counting'],
  prereqs: ['cdn', 'object-storage', 'task-scheduling-workflows'],
  related: ['cs-instagram', 'cs-twitter', 'kafka-deep-dive', 'stream-processing', 'probabilistic-structures', 'caching-fundamentals', 'cs-video-conferencing', 'multi-region-architecture', 'batch-processing'],
  summary: 'Video streaming is a bandwidth and compute problem with a small metadata problem on the side. This walkthrough covers resumable uploads, a chunked parallel transcoding DAG that produces a bitrate ladder in several codecs, HLS/DASH adaptive streaming, CDN and ISP-embedded caches with popularity-based pre-positioning, view counting at hundreds of thousands of events per second, and the cost levers that dominate the bill.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a video platform in the YouTube mould (anyone uploads, huge long-tail catalogue) with Netflix-style playback quality (smooth, adaptive, global). Creators upload videos of any size and format; viewers press play and expect the video to start in a second or two and keep playing without buffering on a phone in a train or a 4K television, in any country." },
        { t: 'p', text: "Two facts shape everything. First, **video is large**: one hour is gigabytes in each of many renditions, so storage is petabytes per day and delivery is tens of terabits per second. Second, **the workloads are different in kind**: upload and transcoding is a compute-bound batch pipeline that can take minutes and tolerate retries; playback is a latency- and bandwidth-bound delivery problem that must never stall. We separate them completely and connect them only through storage and a small metadata store." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Upload in resumable chunks to object storage. A workflow splits the video into short GOP-aligned chunks, transcodes them in parallel into a ladder of resolutions and bitrates in several codecs, packages them as HLS/DASH segments with a manifest, and publishes. Playback: the player fetches a manifest, then requests 2 to 6 second segments from a CDN edge, switching bitrate based on measured throughput and buffer. Hot content is pre-positioned on edge or ISP-embedded caches by popularity, long-tail content is pulled through on demand. Views are counted from beacons through a stream pipeline, deduplicated and approximate on screen." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Consequence'], rows: [
          ['Functional', 'Upload videos up to several GB; resume after failure.', 'Chunked, resumable upload.'],
          ['Functional', 'Videos become watchable in several resolutions, on web, mobile and TV.', 'Transcoding ladder and multiple codecs.'],
          ['Functional', 'Stream with adaptive quality; seek anywhere quickly.', 'Segmented streaming (HLS/DASH).'],
          ['Functional', 'Search, browse and recommendations; watch history and resume position.', 'Metadata and reco services, high level.'],
          ['Functional', 'View counts, likes, comments (counts only here).', 'Event pipeline.'],
          ['Non-functional', 'Start-up under 2 s at p95; rebuffering under 0.5% of watch time.', 'CDN proximity, short segments, ABR.'],
          ['Non-functional', 'Availability of playback above 99.99%; upload may be less strict.', 'Playback path decoupled from upload and metadata.'],
          ['Non-functional', 'Processing latency: video playable within minutes for typical uploads.', 'Parallel transcoding.'],
          ['Non-functional', 'Cost-aware: storage and egress dominate the bill.', 'Tiering, codec choice, lazy encodes.'],
          ['Non-functional', 'Content protection for licensed content.', 'DRM, signed URLs, token auth on segments.']
        ], caption: 'Requirements.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Live streaming (a different pipeline with low-latency packaging; see [[cs-video-conferencing]] for real-time media).',
          'The recommendation model itself, ads insertion, content ID and copyright matching internals.',
          'Comments and community features, creator studio analytics.',
          'Payments and subscriptions (see [[cs-payment-system]]).'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'User-generated (huge long tail, unpredictable popularity: YouTube) or licensed catalogue (small, predictable, premium: Netflix)? The placement strategy differs radically.',
          'Maximum resolution and device range? (Assume up to 4K, phones to TVs.)',
          'Is DRM required? (Yes for premium; optional for UGC.)',
          'Expected upload volume and average duration?',
          'Do we need global consistency of counts? (No: approximate and delayed is fine.)'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: video platform', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '500M = 5e8' },
          { label: 'Videos started per DAU per day', expr: 'assumption', result: '5' },
          { label: 'Playback starts per day', expr: '5e8 x 5', result: '2.5e9 /day' },
          { label: 'Average / peak playback starts per second', expr: '2.5e9 / 86,400; x3', result: '~28,900 /s; ~86,800 /s' },
          { label: 'Watch time per DAU per day', expr: 'assumption', result: '40 min = 2,400 s' },
          { label: 'Total watch seconds per day', expr: '5e8 x 2,400', result: '1.2e12 s' },
          { label: 'Average concurrent viewers', expr: '1.2e12 / 86,400', result: '~13.9M' },
          { label: 'Average delivered bitrate (blended devices and ABR)', expr: 'assumption', result: '3 Mbps' },
          { label: 'Average egress', expr: '13.9M x 3 Mbps', result: '~41.7 Tbps' },
          { label: 'Peak egress (2x)', expr: '41.7 Tbps x 2', result: '~83 Tbps' },
          { label: 'Segment requests per second (4 s segments)', expr: '13.9M / 4', result: '~3.47M /s' },
          { label: 'Hours of video uploaded per day (500 h per minute, assumption)', expr: '500 x 60 x 24', result: '720,000 h /day' },
          { label: 'Average video length', expr: 'assumption', result: '7 min' },
          { label: 'Videos uploaded per day / per second', expr: '720,000 x 60 / 7; / 86,400', result: '~6.17M /day; ~71 /s' },
          { label: 'Original size per hour (8 Mbps)', expr: '8 Mbps x 3,600 s / 8', result: '3.6 GB' },
          { label: 'Ladder, H.264 240p-1080p: 0.3+0.7+1.2+2.5+4.5 Mbps', expr: '9.2 Mbps x 3,600 / 8', result: '~4.14 GB per hour' },
          { label: 'Second codec subset (VP9/AV1)', expr: 'assumption', result: '~1.26 GB per hour' },
          { label: 'Stored per hour: original + ladder + second codec', expr: '3.6 + 4.14 + 1.26', result: '~9 GB per hour' },
          { label: 'New storage per day', expr: '720,000 x 9 GB', result: '6.48 PB /day' },
          { label: 'Per year', expr: '6.48 PB x 365', result: '~2,365 PB = ~2.4 EB' },
          { label: 'Transcode CPU: 4 CPU-hours per video hour', expr: '720,000 x 4', result: '2.88M CPU-hours /day' },
          { label: 'Average cores busy', expr: '2.88M / 24', result: '~120,000 cores' },
          { label: 'Heartbeat beacons every 30 s of watching', expr: '1.2e12 / 30 / 86,400', result: '~463,000 /s' },
          { label: 'Metadata per video 2 KB, per year', expr: '6.17M x 365 x 2 KB', result: '~4.5 TB' }
        ], note: "Consequences: (1) 41.7 Tbps average egress cannot come from a single origin or even a few data centers: it must be served from caches inside or next to ISPs, which is why Netflix built Open Connect and why YouTube relies on Google's edge network. (2) 3.5M segment requests per second means the manifest and segment path has to be pure static file serving from cache with no per-request database calls. (3) 2.4 EB per year of new storage makes cost the headline: store every rendition for popular videos, but encode fewer or cheaper variants for the long tail, and tier cold data. (4) 120,000 cores of continuous transcoding means a fleet of elastic, preemptible workers and a chunked, parallel pipeline, since a 1-hour video must not occupy one machine for 4 hours. (5) 463k beacons per second is a stream-processing problem, not a database one. (6) Metadata is tiny (4.5 TB per year): the data-model challenge is trivial next to the byte path." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Vary DAU, minutes watched and bitrate to see why egress, not storage or QPS, is the first number to break your intuition.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "Three groups of APIs with very different traffic profiles: the **upload API** (rare, large, stateful), the **control API** (metadata, search, browse; ordinary REST/GraphQL at tens of thousands of QPS) and the **data plane** (manifests and segments, millions of requests per second, served by CDN with no application logic). Keep them on separate hostnames so each can scale, cache and fail independently." },
        { t: 'code', lang: 'text', code: "POST /v1/uploads\nAuthorization: Bearer <token>\n{ \"filename\": \"trip.mp4\", \"size_bytes\": 2147483648, \"content_type\": \"video/mp4\", \"title\": \"Trip\", \"visibility\": \"public\" }\n\n201 Created\n{ \"upload_id\": \"u_9d1c\", \"video_id\": \"v_Ab3xK9\", \"chunk_size\": 8388608,\n  \"upload_url\": \"https://upload.example/u_9d1c\" }\n\nPUT /u_9d1c   Content-Range: bytes 0-8388607/2147483648     (each chunk; idempotent by range)\n  -> 308 Resume Incomplete   Range: bytes=0-8388607\nHEAD /u_9d1c  -> returns how many bytes the server has, so the client resumes from there\nPUT final chunk -> 200 { \"video_id\": \"v_Ab3xK9\", \"status\": \"processing\" }", caption: 'Resumable upload in the style of the tus and Google resumable upload protocols.' },
        { t: 'code', lang: 'text', code: "GET /v1/videos/v_Ab3xK9\n200 { \"id\": \"v_Ab3xK9\", \"title\": \"Trip\", \"status\": \"ready\", \"duration_s\": 612,\n       \"manifest\": { \"hls\": \"https://cdn.example/v/Ab3xK9/master.m3u8\", \"dash\": \"https://cdn.example/v/Ab3xK9/manifest.mpd\" },\n       \"view_count\": 1829334, \"thumbnails\": [\"https://cdn.example/v/Ab3xK9/thumb_0.jpg\"] }\n\n# master.m3u8 (HLS multivariant playlist)\n#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS=\"avc1.4d401e,mp4a.40.2\"\n360p/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS=\"avc1.4d401f,mp4a.40.2\"\n720p/index.m3u8\n\n# 720p/index.m3u8: list of 4-second segments\n#EXTINF:4.000,\nseg_00001.m4s ...", caption: 'Metadata response and HLS playlists. Manifests are static files.' },
        { t: 'code', lang: 'text', code: "POST /v1/playback/events   (batched beacon from the player)\n{ \"video_id\": \"v_Ab3xK9\", \"session_id\": \"s_77\", \"events\": [\n   { \"t\": \"start\", \"ts\": 1792056000 }, { \"t\": \"heartbeat\", \"pos\": 30, \"bitrate\": 2800000, \"buffer_s\": 14.2 },\n   { \"t\": \"rebuffer\", \"ms\": 800 } ] }\n-> 204 No Content\n\nGET /v1/search?q=trip&cursor=...        GET /v1/home?cursor=...   (recommendations)\nPUT /v1/videos/v_Ab3xK9/progress  { \"pos\": 204 }   (resume position)", caption: 'Telemetry and control APIs.' },
        { t: 'h', text: 'Design notes' },
        { t: 'list', ordered: false, items: [
          '**Resumable upload**: the server stores received ranges; HEAD or a 308 response tells the client where to resume. Chunks are idempotent by byte range, so retries are safe. See [[idempotency-exactly-once]] and the tus protocol in resources.',
          '**Auth on the data plane**: public videos use plain CDN URLs; premium and private content use short-lived signed URLs or tokens validated at the edge, plus DRM licences for decryption keys ([[authn-authz]]).',
          '**Pagination**: cursors for lists; segment access is positional by URL and needs none.',
          '**Telemetry is batched and fire-and-forget**: 204 with no body, sent with sendBeacon on unload, never blocks playback, and may be sampled.',
          '**Idempotency**: the upload session and range semantics provide it; processing triggers are keyed by (video_id, input checksum).'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Entity', 'Fields', 'Store'], rows: [
          ['videos', 'video_id, owner_id, title, description, duration, status (uploading/processing/ready/failed), visibility, created_at, tags', 'Sharded relational or document DB, partition by video_id; cached heavily.'],
          ['renditions', 'video_id, rendition_id (codec, width, bitrate), segment_duration, storage_prefix, size, drm_key_id', 'Same shard as video; small rows.'],
          ['segments and manifests', 'Objects: v/{id}/{rendition}/seg_{n}.m4s, master.m3u8, manifest.mpd', 'Object store (blob), immutable, behind CDN.'],
          ['raw upload', 'raw/{upload_id}', 'Object store with lifecycle rule; deleted after processing and retention.'],
          ['upload sessions', 'upload_id, video_id, received ranges, checksum, expires_at', 'Key-value store (Redis or DynamoDB) with TTL.'],
          ['watch history', 'user_id, video_id, last_position, updated_at', 'Wide-column, partition by user_id, append-heavy.'],
          ['view counters', 'video_id -> approximate counts at several granularities', 'Counter store plus stream aggregates; see deep dive 3.'],
          ['search index', 'inverted index over title, description, captions, tags', 'Search cluster ([[search-engines]]) fed from change events.'],
          ['recommendations', 'user_id -> candidate ids; item embeddings', 'Feature store and ANN index, precomputed per user in batch plus online re-rank.']
        ], caption: 'Storage layout.' },
        { t: 'h', text: 'Blob versus metadata' },
        { t: 'p', text: "The byte store is an object store ([[object-storage]]): flat keyspace, high durability, cheap per GB, HTTP range reads that CDNs understand. Every segment is a separate immutable object, so cache entries never need invalidation and a partial failure can be repaired by rewriting one object. Videos are not stored as one big file because seek, adaptive switching and CDN caching all work at segment granularity." },
        { t: 'p', text: "Metadata is relational in shape (video, owner, renditions) but small. Any sharded store works; the decision that matters is **partition by video_id** because playback and processing are per-video. Owner listings use a secondary index or a separate table keyed by owner_id. At a 4.5 TB per year growth rate, a few dozen shards are sufficient, so do not spend interview time on it. See [[sharding-partitioning]], [[db-selection-guide]]." },
        { t: 'callout', kind: 'tip', text: "State plainly that the metadata path and the data path are separated: the player makes one metadata call (or reads it from the page), obtains a manifest URL, and from then on talks only to the CDN. A metadata outage should not stop videos already playing, and a segment-serving problem should not take down browse." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: naive single-server design' },
        { t: 'p', text: "Upload the file to a web server, store it on disk, serve it with a static file handler, and let the browser use a progressive download. It works for a demo. At scale: a single 2 GB upload on a mobile link takes minutes and cannot resume; the original format may not play on a given device; a 4K file is too large to stream over 3 Mbps; one popular video saturates the server's network card; and a viewer in another continent suffers high latency. Each failure suggests a component: resumable upload to durable storage, transcoding into a ladder, segmenting for adaptive streaming, a CDN for distance and bandwidth." },
        { t: 'h', text: 'Step 2: the full pipeline' },
        { t: 'diagram', caption: 'Upload and processing path (left) and playback path (right) share only the object store and metadata.', dir: 'LR',
          nodes: [
            { id: 'cr', label: 'Creator client', kind: 'client' },
            { id: 'up', label: 'Upload service', kind: 'service', sub: 'resumable' },
            { id: 'raw', label: 'Raw object store', kind: 'storage' },
            { id: 'wf', label: 'Workflow engine', kind: 'service', sub: 'DAG orchestrator' },
            { id: 'tc', label: 'Transcode workers', kind: 'worker', sub: 'preemptible fleet' },
            { id: 'seg', label: 'Segment store', kind: 'storage', sub: 'HLS/DASH objects' },
            { id: 'meta', label: 'Metadata DB', kind: 'db' },
            { id: 'cdn', label: 'CDN + edge caches', kind: 'cdn' },
            { id: 'pl', label: 'Player', kind: 'client' },
            { id: 'api', label: 'Playback API', kind: 'service' },
            { id: 'ev', label: 'Event stream', kind: 'stream', sub: 'beacons' },
            { id: 'agg', label: 'Aggregators', kind: 'worker', sub: 'views, QoE' }
          ],
          edges: [
            { from: 'cr', to: 'up', label: 'chunks' },
            { from: 'up', to: 'raw' },
            { from: 'raw', to: 'wf', label: 'UploadComplete' },
            { from: 'wf', to: 'tc', label: 'tasks' },
            { from: 'tc', to: 'seg', label: 'segments' },
            { from: 'wf', to: 'meta', label: 'ready' },
            { from: 'pl', to: 'api', label: 'metadata' },
            { from: 'api', to: 'meta' },
            { from: 'pl', to: 'cdn', label: 'manifest, segments' },
            { from: 'cdn', to: 'seg', label: 'fill', dashed: true },
            { from: 'pl', to: 'ev', label: 'beacons', dashed: true },
            { from: 'ev', to: 'agg' }
          ] },
        { t: 'h', text: 'Flow 1: upload and publish' },
        { t: 'sequence', caption: 'From first byte to playable.', actors: [
          { id: 'c', label: 'Creator' }, { id: 'u', label: 'Upload service' }, { id: 'o', label: 'Raw store' }, { id: 'w', label: 'Workflow' }, { id: 't', label: 'Transcoders' }, { id: 's', label: 'Segment store' }, { id: 'm', label: 'Metadata' }
        ], steps: [
          { from: 'c', to: 'u', text: 'POST /uploads (metadata) -> upload_id' },
          { from: 'c', to: 'u', text: 'PUT chunks with Content-Range (resume on failure)' },
          { from: 'u', to: 'o', text: 'stream received ranges into the raw object' },
          { from: 'o', to: 'w', text: 'UploadComplete(video_id, checksum)' },
          { from: 'w', to: 't', text: 'probe + split into GOP-aligned chunks (about 10 s)' },
          { from: 't', to: 't', text: 'transcode chunks x renditions in parallel', note: 'thousands of independent tasks' },
          { from: 't', to: 's', text: 'write encoded chunks' },
          { from: 'w', to: 's', text: 'package: segments, init data, manifests, thumbnails' },
          { from: 'w', to: 'm', text: 'status=ready, renditions registered' },
          { from: 'm', to: 'c', text: 'notify creator (push or email)', dashed: true }
        ] },
        { t: 'h', text: 'Flow 2: playback' },
        { t: 'sequence', caption: 'Pressing play: one metadata call, then only the CDN.', actors: [
          { id: 'p', label: 'Player' }, { id: 'a', label: 'Playback API' }, { id: 'e', label: 'CDN edge' }, { id: 'sh', label: 'Shield / origin' }, { id: 'ev', label: 'Event stream' }
        ], steps: [
          { from: 'p', to: 'a', text: 'GET /videos/v_Ab3xK9 (auth, region, device)' },
          { from: 'a', to: 'p', text: 'manifest URL (signed if needed), DRM licence URL', dashed: true },
          { from: 'p', to: 'e', text: 'GET master.m3u8, then 720p/index.m3u8' },
          { from: 'p', to: 'e', text: 'GET seg_00001.m4s ... start at a safe low-mid bitrate' },
          { from: 'e', to: 'sh', text: 'on miss: fetch from regional cache or origin (coalesced)', dashed: true },
          { from: 'p', to: 'p', text: 'measure throughput and buffer; pick next rung' },
          { from: 'p', to: 'e', text: 'GET next segments at chosen bitrate' },
          { from: 'p', to: 'ev', text: 'batched beacons: start, heartbeat, rebuffer', dashed: true }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Playback is almost entirely static', text: 'After one authenticated metadata call, everything is HTTP GET of immutable files from a CDN. That is what lets 3.5M segment requests per second be served without application servers.' },
          { title: 'Start fast, then adapt', text: 'The player starts with a conservative rung (low or mid bitrate) so the first frame arrives quickly, then ramps up as it measures throughput and buffer level. The first segments of popular videos are small and pinned in cache.' },
          { title: 'Misses collapse', text: 'An edge miss goes to a regional shield cache which fetches from the segment store once and serves all edges. Request coalescing ensures a thundering herd for a newly viral video produces one origin read. See [[cache-pitfalls]] and [[cdn]].' },
          { title: 'Telemetry closes the loop', text: 'Beacons feed view counts and quality-of-experience analytics (rebuffer rate, start-up time, bitrate distribution per ISP). Those metrics drive CDN steering and encoding decisions.' }
        ] }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: the transcoding pipeline as a DAG',
      blocks: [
        { t: 'p', text: "Transcoding converts one uploaded file into every rendition that any device might need. It is the dominant compute cost (about 120,000 cores in our estimate) and the main latency between upload and availability, so how we parallelise it matters." },
        { t: 'h', text: 'What a rendition is' },
        { t: 'p', text: "A **bitrate ladder** is the set of (resolution, bitrate, codec) rungs. A typical H.264 ladder runs from 240p (a few hundred kbps) to 1080p (several Mbps), with 1440p and 4K rungs for capable content. Newer codecs (VP9, HEVC, AV1) reach the same quality at roughly 30-50% lower bitrate at a much higher encode cost, so they pay off only for videos watched many times. Audio is a separate set of tracks (several languages, stereo and surround) so the player can mix audio and video rungs independently. Per-title or per-shot encoding (a technique Netflix has described) tunes the ladder to each video's complexity: a cartoon needs far fewer bits than a football match for the same perceived quality." },
        { t: 'compare', title: 'How to parallelise', items: [
          { name: 'One machine per video, all renditions sequentially', pros: ['Trivial'], cons: ['A 2-hour 4K film takes many hours; a failure restarts everything; no elasticity'], useWhen: 'Never at this scale.' },
          { name: 'One task per rendition', pros: ['Parallel across rungs (about 8-20 tasks)'], cons: ['Latency bounded by the slowest, longest rendition (the 4K one)', 'Still restarts a full rendition on failure'], useWhen: 'Short videos.' },
          { name: 'Chunk the video (GOP-aligned), one task per (chunk, rendition)', pros: ['Thousands of small tasks: low latency, fine-grained retry, uses preemptible machines well', 'A 1-hour video at 10 s chunks and 8 renditions is 2,880 tasks'], cons: ['Chunk boundaries must align with keyframes (GOPs) so chunks decode independently and stitch cleanly', 'Rate control across chunks needs care to avoid quality jumps', 'Orchestration complexity'], useWhen: 'Our choice for anything longer than about a minute.' }
        ] },
        { t: 'steps', title: 'The DAG', items: [
          { title: 'Probe and validate', text: 'Inspect container and streams (codec, resolution, frame rate, audio layout, colour space). Reject corrupt files early; choose the ladder from source resolution (never upscale).' },
          { title: 'Split', text: 'Cut the source at keyframe boundaries into chunks of about 5-10 seconds. Write chunk files to scratch storage and register tasks.' },
          { title: 'Encode (fan-out)', text: 'For each chunk and each rendition, run an encode task (stateless, idempotent, writes to a deterministic output key). Run on a large pool of cheap preemptible or spot machines; when one is reclaimed the task simply reruns.' },
          { title: 'Audio and extras (parallel branches)', text: 'Encode audio tracks, extract captions or run speech-to-text, create thumbnails and preview sprites, compute content-ID fingerprints and moderation signals.' },
          { title: 'Package (fan-in)', text: 'When all chunks of a rendition exist, write init segments and playlists, align segment boundaries, apply DRM encryption (CENC with the keys from a key service), and produce the master manifest per protocol (HLS and DASH can share the same fragmented MP4 media).' },
          { title: 'Publish', text: 'Verify (spot decode, duration check against source), update metadata to ready, warm the first segments into the CDN for expected-popular titles, and notify.' }
        ] },
        { t: 'p', text: "The orchestrator is a durable workflow engine ([[task-scheduling-workflows]]): each task has retries with backoff, a heartbeat or timeout, and idempotent outputs, and the workflow state survives restarts. Queue depth and age drive autoscaling of the worker fleet ([[auto-scaling]]). Prioritise: short videos and new creators' first uploads first, low-resolution rungs first so a video is watchable at 360p within a minute while 4K continues encoding (progressive availability). Poison files (decoders that crash) are isolated in sandboxes and routed to a dead-letter queue ([[dead-letter-backpressure]])." },
        { t: 'h', text: 'Cost levers in encoding' },
        { t: 'list', ordered: false, items: [
          '**Lazy and popularity-driven encoding**: encode H.264 up to 1080p for everyone; add AV1 or 4K only when views cross a threshold, since expensive encodes only pay back with many plays. Most UGC videos get few views, so this saves the majority of compute.',
          '**Per-title ladders** reduce bits on easy content, cutting storage and egress at equal quality.',
          '**Preemptible capacity** at a fraction of on-demand price, enabled by small, idempotent tasks.',
          '**Hardware encoders** (GPU and custom ASIC) for the highest-volume codecs; trade flexibility for throughput per watt.',
          '**Delete dominated renditions** and re-encode on demand for videos that fall out of use; tier old segments to colder storage.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Name the invariant that makes chunking safe: each chunk starts on a keyframe (closed GOP), so it can be decoded and encoded independently, and its output segments concatenate cleanly. Mention that the ladder is chosen per video and that expensive codecs are applied by popularity." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: adaptive streaming, CDN and popularity-based placement',
      blocks: [
        { t: 'h', text: 'Streaming protocol: why segments' },
        { t: 'compare', title: 'Delivery options', items: [
          { name: 'Progressive download (one MP4)', pros: ['Trivial'], cons: ['No adaptation: stalls if bandwidth drops; seeking needs range requests and moov atom luck'], useWhen: 'Short clips.' },
          { name: 'Adaptive HTTP streaming (HLS, MPEG-DASH)', pros: ['Video split into 2-6 s segments at each bitrate; player switches rung per segment', 'Plain HTTP: works through CDNs, caches and firewalls', 'Seek = fetch the segment containing the time'], cons: ['Manifest and many small files; start-up and latency are bounded by segment length', 'Two protocols to support (shared CMAF media can reduce duplicate storage)'], useWhen: 'Default for VOD. HLS (RFC 8216) is what Apple devices support natively; DASH is the open ISO standard.' },
          { name: 'Custom UDP or WebRTC streaming', pros: ['Very low latency'], cons: ['Does not cache in CDNs; far more complex to scale'], useWhen: 'Live interaction and conferencing, not VOD.' }
        ] },
        { t: 'p', text: "**Segment length** is a trade-off. Short segments (2 s) react faster to bandwidth changes and give faster start, but multiply request counts, manifest size and per-request overhead; long segments (6-10 s) are efficient but adapt slowly. 4 seconds is a typical VOD compromise, giving the 3.5M segment requests per second in our estimate." },
        { t: 'h', text: 'Adaptive bitrate algorithms' },
        { t: 'p', text: "The player decides which rung to fetch next, entirely client-side, so servers stay stateless. Three families: **throughput-based** (estimate bandwidth from recent segment downloads, choose the highest rung below a safety fraction of it; simple, but noisy estimates cause oscillation); **buffer-based** (choose by how many seconds are buffered: low buffer picks low rung, high buffer picks high; robust and used in published research from Netflix); and **hybrid / model-predictive** control that combines both with a lookahead. Rules of thumb that all of them follow: start low and ramp up, switch down eagerly and up reluctantly (the cost of a stall is far higher than the benefit of one extra rung), avoid frequent switches which users notice, and never request a segment that cannot finish before the buffer drains." },
        { t: 'h', text: 'CDN architecture and Open Connect-style edges' },
        { t: 'p', text: "At 41.7 Tbps you cannot rely on a few big data centers; the traffic must be cached close to viewers, ideally inside the ISP's own network so that bytes never cross the ISP's expensive peering links. Netflix's Open Connect is the best-documented design: purpose-built storage appliances donated to ISPs or placed at internet exchange points. The control plane tells each appliance which files it should hold; a **fill** process downloads them during off-peak hours; when a client plays a title, the steering service returns URLs of nearby appliances that hold it, ranked by health, proximity and load. The appliance serves files directly over HTTPS. YouTube gets the same effect from Google's global edge network and caching nodes inside ISPs." },
        { t: 'diagram', caption: 'Tiered delivery: ISP-embedded edge, regional shield, origin.', dir: 'LR',
          nodes: [
            { id: 'v', label: 'Viewer', kind: 'client' },
            { id: 'st', label: 'Steering service', kind: 'service', sub: 'pick best cache' },
            { id: 'e1', label: 'ISP edge cache', kind: 'cdn', sub: 'hot titles' },
            { id: 'e2', label: 'IXP / regional cache', kind: 'cdn', sub: 'warm titles' },
            { id: 'or', label: 'Origin object store', kind: 'storage', sub: 'all titles' },
            { id: 'pop', label: 'Popularity model', kind: 'worker', sub: 'predict demand' },
            { id: 'fill', label: 'Fill scheduler', kind: 'cron', sub: 'off-peak' }
          ],
          edges: [
            { from: 'v', to: 'st', label: 'play request' },
            { from: 'st', to: 'v', label: 'cache URLs', dashed: true },
            { from: 'v', to: 'e1', label: 'segments' },
            { from: 'e1', to: 'e2', label: 'miss', dashed: true },
            { from: 'e2', to: 'or', label: 'miss', dashed: true },
            { from: 'pop', to: 'fill', label: 'placement plan' },
            { from: 'fill', to: 'e1', label: 'pre-position', dashed: true },
            { from: 'fill', to: 'e2', dashed: true },
            { from: 'or', to: 'fill', label: 'content', dashed: true, bidir: false }
          ] },
        { t: 'h', text: 'Popularity-based placement' },
        { t: 'p', text: "Whether to pre-position or to pull through depends on how predictable demand is." },
        { t: 'table', head: ['Catalogue', 'Strategy', 'Why'], rows: [
          ['Licensed (Netflix-like): tens of thousands of titles, release dates known, demand highly skewed and predictable', 'Push: a placement model predicts regional demand and pre-fills edge caches overnight with the most popular files, with extra copies for popular titles and fewer for the tail; new releases are pre-positioned before launch', 'Cache hit ratios near 100% on the hot set; fill traffic moves to off-peak when links are idle and cheap.'],
          ['User-generated (YouTube-like): hundreds of millions of videos, most never watched twice, a few viral', 'Pull: edge caches fill on first request (with shield coalescing). Admission control keeps one-hit wonders out of expensive cache tiers; popular videos naturally stay under LRU/LFU. Pre-warm for trending predictions.', 'You cannot predict the long tail; pre-positioning everything is impossible.'],
          ['Both', 'Tiering: hot set on SSD at the edge, warm on HDD at regional sites, cold in origin. First segments of a video are cached more aggressively because start-up latency matters most.', 'Cost per GB versus latency.']
        ], caption: 'Placement strategies.' },
        { t: 'p', text: "Cache replacement for video favours frequency over pure recency (LFU variants, or segmented LRU with admission filters), because a one-time view of an unpopular video should not evict a title that will be watched a thousand more times today. See [[cache-eviction]] and [[caching-fundamentals]]. A **hot-key problem** appears for a sudden viral video: the first minute produces a flood of misses to the same objects. Defences: request coalescing at each tier, replicated placement across several caches in a region (so load spreads), and origin shield." },
        { t: 'callout', kind: 'note', text: "Quantify the economics. Pre-positioning moves most bytes onto links that are idle at night, avoids peak-hour transit charges, and gives viewers 99%+ edge hit ratios. Those savings are why a streaming company gives cache boxes to ISPs for free: the ISP saves on transit and the streamer saves on delivery." }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: view counting, metadata and recommendations at a high level',
      blocks: [
        { t: 'h', text: 'View counting at 463,000 events per second' },
        { t: 'p', text: "A view count looks like a counter. At scale it is a stream-processing and fraud problem. Requirements: approximately right, delayed by minutes is fine, resilient to bots and replays, and cheap." },
        { t: 'compare', title: 'Counting views', items: [
          { name: 'Increment a row on each play start', pros: ['Simple'], cons: ['Hot rows for viral videos (tens of thousands of increments per second on one key)', 'No fraud filtering, double-counts retries and refreshes'], useWhen: 'Small sites.' },
          { name: 'Beacons to a log, stream aggregation, batched counter writes', pros: ['Log absorbs bursts', 'Windowed aggregation writes one increment per video per interval', 'Dedupe and filtering are possible in the stream'], cons: ['Counts lag by the aggregation window', 'More infrastructure'], useWhen: 'Our choice. See [[kafka-deep-dive]] and [[stream-processing]].' },
          { name: 'Sampled counting', pros: ['Cheapest: count 1 in N and scale up'], cons: ['Noisy for small videos, which is exactly where creators care'], useWhen: 'Analytics for very popular content only.' }
        ] },
        { t: 'steps', items: [
          { title: 'Define a qualified view', text: 'A view counts after the player has actually played for a threshold (for example 30 seconds, or the whole video if shorter). That one rule removes most refresh spam. Heartbeats carry position so the server can verify real playback progress.' },
          { title: 'Ingest', text: 'Beacons are batched on the client, sent to a lightweight ingest tier, and appended to a partitioned log keyed by session_id. That keeps one session together for deduplication and spreads a viral video across all partitions; keying by video_id would pile it onto one.' },
          { title: 'Deduplicate and filter', text: 'Stream workers drop duplicates per (session_id, video_id) with a small windowed state or a Bloom filter ([[probabilistic-structures]]), drop traffic from known bot ranges, and apply abuse scores. Suspicious views are held in a pending bucket for offline review.' },
          { title: 'Aggregate', text: 'Tumbling windows (one minute) sum counts per video. For viral videos, a map-side combiner reduces events before the keyed shuffle, so one hot key does not overload one worker.' },
          { title: 'Write', text: 'One increment per video per window goes to the counter store and a time-series table for analytics. A bare increment replayed after a worker crash counts twice, so make the sink transactional or upsert totals keyed by (video_id, window).The displayed count is read from cache with a short TTL; it may lag by minutes and may be frozen briefly for validation during very fast growth.' },
          { title: 'Reconcile', text: 'A batch job recomputes exact counts from the raw log nightly and corrects drift ([[lambda-kappa]] style).' }
        ] },
        { t: 'h', text: 'Metadata and search' },
        { t: 'p', text: "The metadata service is a conventional cached read path: video row, owner, renditions, counts. The page response caches in Redis with a short TTL, and popular video pages are partially cached at the CDN. Search indexes title, description, tags and auto-generated captions into an inverted index; ranking mixes text relevance with popularity and freshness. Autocomplete uses the prefix structures from [[cs-typeahead]]." },
        { t: 'h', text: 'Recommendations at a high level' },
        { t: 'p', text: "Recommendation is a two-stage funnel: **candidate generation** narrows hundreds of millions of videos to a few hundred using collaborative signals (people who watched X also watched Y), content embeddings with approximate nearest-neighbour search, and the user's recent history; **ranking** scores those candidates with a model predicting watch time and satisfaction, then applies diversity and policy rules. Candidate lists are precomputed in batch ([[batch-processing]]) per user or cohort and refreshed continuously from the event stream; the online path only does the cheap final scoring. Netflix-style systems also personalise artwork and row ordering. Do not go deeper than the funnel unless asked; the interview is about the video pipeline." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['10x viewers', 'Egress and edge capacity; ISP link saturation', 'More edge capacity inside ISPs, multi-CDN with steering by measured QoE, lower default bitrates on congested links, AV1 to cut bytes by 30%.'],
          ['10x uploads', 'Transcode queue age, raw storage', 'Elastic preemptible fleets, priority lanes, lazy high-rung encodes, ingest rate limits per creator.'],
          ['Viral video', 'Edge miss storm, hot metadata key', 'Request coalescing, shield, replicated placement, long TTL metadata cache, pre-warm after early signals.'],
          ['Big release (premium)', 'Synchronised demand spike at launch', 'Pre-position before launch, ramp traffic by region, rehearse capacity, reserve headroom at ISP edges.'],
          ['Storage growth (2.4 EB per year)', 'Cost', 'Tiering, drop unused renditions, lazy encodes, erasure coding (about 1.5x vs 3x).'],
          ['Region outage', 'Origin or metadata unavailable', 'Replicated origin buckets, multi-region metadata read replicas, edge caches keep serving what they hold; see [[multi-region-architecture]].']
        ], caption: 'Scaling table.' },
        { t: 'h', text: 'Failure handling and graceful degradation' },
        { t: 'list', ordered: false, items: [
          '**Playback is protected above all.** Edge caches continue serving cached segments if the control plane or origin fails; manifests are static and cached; the player tolerates failed metadata refreshes.',
          'A bad edge or ISP cache: the steering service removes it from rotation using health signals and the player retries the next URL in its list, so a segment failure becomes a short stall, not an error. See [[retries-backoff-jitter]].',
          'Transcoding failures: idempotent tasks retry; poison files go to review. The video stays in processing and the creator is notified. Playback of other videos is unaffected because pipelines are isolated.',
          'Metadata DB trouble: serve video pages from cache; reject new uploads (degrade the write path first).',
          'Telemetry overload: shed beacons (sample) before touching playback; counts get slightly less accurate.',
          'Under extreme load, reduce quality centrally (cap the top rung in manifests for a region) to protect the network, a measure Netflix and YouTube have both used in crises.'
        ] },
        { t: 'h', text: 'Consistency' },
        { t: 'p', text: "Almost nothing here needs strong consistency. Segments are immutable once published, and manifests change only while rungs are still being added. Video status changes (processing to ready) are a single-row transition. View counts are eventually consistent by design. The one place to be careful is **permissions and deletion**: unlisting or deleting a video must stop new playback quickly, which is handled by the metadata check, plus signed URLs with short expiry for private content; public videos use plain URLs, so deletions and legal takedowns also purge by key at the CDN. See [[consistency-models]]." },
        { t: 'h', text: 'Security and content protection' },
        { t: 'p', text: "Signed, expiring URLs or cookies for private content; token checks at the edge; DRM (Widevine, FairPlay, PlayReady) with encrypted segments and licence servers for premium titles; watermarking for leak tracing. Upload scanning and content ID matching run in the workflow. See [[security-fundamentals]]." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Streaming protocol', 'HLS/DASH segments over HTTP', 'Progressive MP4, RTMP/WebRTC', 'Segments give adaptation and cacheability at the cost of start-up and latency; WebRTC only for live and low latency.'],
          ['Transcoding granularity', 'Chunk x rendition tasks', 'Per-video or per-rendition', 'More orchestration for much lower latency, better spot usage, and finer retries.'],
          ['Codec policy', 'H.264 for all, AV1/VP9 by popularity', 'Everything in every codec', 'Encode cost versus egress savings; popularity decides the break-even.'],
          ['Placement', 'Push for predictable catalogues, pull for the long tail', 'Pull everywhere', 'Pull is simple but suffers cold misses at launches and peak-hour fills.'],
          ['ABR', 'Client-side, hybrid buffer and throughput', 'Server-driven', 'Client-side keeps servers stateless and reacts instantly to local conditions.'],
          ['View counts', 'Stream aggregation, approximate', 'Row increments or exact real-time', 'Exactness is expensive and meaningless to users; fraud filtering is easier on a stream.'],
          ['Storage', 'Immutable segments in object storage', 'Distributed file system with large files', 'Per-segment objects match CDN caching and parallel repair; file systems add operational weight ([[distributed-file-systems]]).'],
          ['Multi-CDN', 'Own edge plus third-party CDNs steered by QoE', 'Single CDN', 'Redundancy and price leverage versus operational complexity.']
        ], caption: 'Alternatives.' }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. How do you make a video playable within a minute of upload?' },
        { t: 'p', text: "Process low rungs first. The workflow encodes the lowest-resolution rendition for all chunks first (fast), packages a manifest containing just those rungs and marks the video ready for playback, while higher rungs and extra codecs continue and are added to the manifest later. Give that master manifest a short TTL while encoding is still running. New playback sessions pick up the added rungs; a session already playing a VOD manifest does not normally reload it, so it keeps the rungs it started with." },
        { t: 'h', text: '2. How does seeking work?' },
        { t: 'p', text: "Time maps to a segment index (segment duration is fixed or listed in the playlist). The player fetches the segment containing the target time, decodes from its leading keyframe, and discards frames before the target. Thumbnail preview sprites let the scrubber show frames without downloading video." },
        { t: 'h', text: '3. How do you handle a user whose bandwidth is 400 kbps and fluctuating?' },
        { t: 'p', text: "Provide a low rung (240p at about 300 kbps or an audio-only rendition), start there, keep a larger buffer target on unstable networks, and use hysteresis in the ABR logic so it does not oscillate. Prefetch less aggressively on metered connections." },
        { t: 'h', text: '4. A new episode of a hit series releases at 9 PM. What do you do beforehand?' },
        { t: 'p', text: "Pre-position the full set of files on every ISP edge ahead of time during off-peak hours (the placement model knows launch dates), verify fills, and warm the first segments. Capacity-plan the regional peak, and have the steering service ready to spill to neighbouring caches. The launch causes no origin surge because the data is already near the viewers." },
        { t: 'h', text: '5. How do you prevent unauthorised downloads of premium content?' },
        { t: 'p', text: "Encrypt segments (CENC), serve decryption keys only via a licence server that checks entitlement and device security level, use short-lived signed URLs, bind sessions to devices, and watermark streams per session for leak tracing. Absolute prevention is impossible against a determined attacker, so the aim is raising cost and enabling traceability." },
        { t: 'h', text: '6. How would you estimate how many encoders you need?' },
        { t: 'p', text: "From uploaded hours per day times CPU-hours per video hour, divided by hours in a day, then multiplied by a peak factor: 720,000 x 4 / 24 = 120,000 cores average, about 240,000 at 2x peak, mostly preemptible. Pick the CPU-hours per video hour from benchmarks per codec; AV1 is an order of magnitude higher than H.264 per rendition, which is why it is applied selectively." },
        { t: 'h', text: '7. What happens to a video that was just deleted but is cached on 5,000 edges?' },
        { t: 'p', text: "The metadata check stops the app handing out the manifest at once, and for private or premium content signed URLs expire within minutes. A public video has plain CDN URLs that anyone holding them can still fetch, so also remove the objects at the origin and issue purge-by-key to the CDN, which propagates in seconds to minutes. Because segment URLs are immutable, a purge is a normal, precise operation." },
        { t: 'h', text: '8. Why not store videos in a database?' },
        { t: 'p', text: "Databases are built for small rows and queries, not multi-gigabyte blobs and range streaming: they would waste IOPS and memory on big values, replicate poorly and cost far more per GB than object storage, which is designed for exactly this. Keep a pointer to the object in the database." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Estimation', 'Computes storage per day.', 'Derives egress in Tbps from watch time, segment requests per second, transcode cores, and states that bandwidth and compute, not QPS, are the constraints.'],
          ['Upload', 'Upload to S3.', 'Resumable chunked protocol, byte-range idempotency, session store with TTL, orphan cleanup.'],
          ['Transcoding', 'A worker encodes the video into multiple resolutions.', 'Chunked DAG, GOP alignment, fan-out/fan-in, spot capacity, progressive availability, selective codecs, DLQ for poison files.'],
          ['Streaming', 'Stream the file via CDN.', 'Segments, manifests, ABR logic (start low, up slowly, down fast), segment-length trade-off, DRM.'],
          ['CDN', 'Use a CDN.', 'Tiered edges including ISP-embedded caches, steering, popularity-based pre-positioning for predictable catalogues vs pull for the long tail, LFU-style admission, coalescing.'],
          ['Counting', 'Increment a counter.', 'Qualified view definition, stream aggregation, dedupe/fraud filtering, approximate display, reconciliation.'],
          ['Cost', 'Not mentioned.', 'Explicit levers: codec policy by popularity, tiering, per-title ladders, erasure coding, preemptible compute.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Storing video blobs in a relational database or serving them from application servers.',
          'One server transcoding an entire 2-hour video sequentially.',
          'Streaming one fixed-bitrate file with no adaptation.',
          'Calling a CDN a solution without discussing hit ratio, origin shield or what happens on a miss storm.',
          'A single global counter row for views.',
          'Putting the metadata database in the segment request path.',
          'Ignoring cost when the numbers are exabytes and terabits.'
        ] },
        { t: 'callout', kind: 'sde2', text: "In 45 minutes, spend roughly 10 on estimation and architecture, 12 on the transcoding DAG, 12 on adaptive streaming and CDN placement, 6 on counting, and keep recommendation to two sentences unless asked." }
      ]
    }
  ],
  takeaways: [
    'The numbers decide the design: tens of Tbps of egress and millions of segment requests per second force edge caches inside or beside ISPs, while metadata is tiny and uninteresting.',
    'Separate the upload and processing pipeline from playback, joined only by immutable objects in storage and a small metadata row; protect playback above everything.',
    'Upload with a resumable, chunked protocol; each chunk is idempotent by byte range, and the session is a TTL record.',
    'Transcode as a DAG: probe, split at keyframes, encode chunk x rendition in parallel on preemptible machines, package and publish; publish low rungs first.',
    'Stream with segmented HTTP (HLS/DASH, 2 to 6 s segments); the player adapts per segment using buffer and throughput, starting low, stepping up slowly and down quickly.',
    'Place content by predictability: pre-position popular licensed titles overnight on edge caches, pull-through with admission control for the long tail, shield tiers and coalescing for misses.',
    'Count views from beacons through a log and stream aggregation: qualified-view rule, dedupe, fraud filtering, batched increments, approximate display, nightly reconciliation.',
    'Treat cost as a design input: codec and ladder policy by popularity, tiering, erasure coding and cheap preemptible compute.'
  ],
  interviewQuestions: [
    { q: 'Design the pipeline that turns an uploaded video into something playable on any device.', level: 'SDE-2', hint: 'Chunk and parallelise; produce a ladder.', answer: [
      'Resumable upload to raw object storage, then an UploadComplete event triggers a workflow.',
      'Probe, split at keyframes into 5-10 s chunks, encode chunk x rendition tasks in parallel on preemptible workers.',
      'Package into HLS/DASH segments plus manifests, apply DRM if needed, update metadata to ready.',
      'Publish low-resolution rungs first for fast availability; dead-letter poison files; scale workers on queue age.'
    ] },
    { q: 'Explain adaptive bitrate streaming and how the player picks quality.', level: 'SDE-2', hint: 'Segments and client-side decisions.', answer: [
      'Each rendition is cut into short segments listed in a manifest; the player requests one segment at a time.',
      'The player measures download throughput and buffer level, picks the highest sustainable rung, starts low and ramps up.',
      'Switch down quickly to avoid stalls, up cautiously to avoid oscillation; hybrid algorithms use both signals.',
      'Because it is plain HTTP and client-driven, CDNs cache the segments and servers remain stateless.'
    ] },
    { q: 'How do you deliver 40 Tbps of video, and how does the placement strategy differ for a YouTube-like versus a Netflix-like catalogue?', level: 'SDE-3', hint: 'Predictable vs unpredictable demand.', answer: [
      'Serve from caches inside or adjacent to ISPs, with regional shield tiers and origin storage behind them.',
      'Netflix-like: a small catalogue with predictable demand, so pre-position files overnight by regional popularity and launch calendar.',
      'YouTube-like: a huge long tail, so pull on demand with admission control, coalescing and LFU-style eviction; pre-warm only trending content.',
      'A steering service picks caches by health, proximity and load; clients retry alternatives on failure.'
    ] },
    { q: 'Design view counting for videos receiving hundreds of thousands of beacons per second.', level: 'SDE-2', hint: 'Do not increment a row per view.', answer: [
      'Define a qualified view by watch progress; batch beacons client-side and append to a partitioned log keyed by session id (a video-id key would make viral videos hot partitions).',
      'Stream workers dedupe by session, filter bots, aggregate per minute with combiners to handle viral keys.',
      'Write one increment per video per window to the counter store; cache displayed values; reconcile nightly from raw logs.',
      'Accept lag and approximation; keep exact analytics in the warehouse.'
    ] },
    { q: 'Cut the platform storage and encoding cost by 30% without hurting viewers. What levers do you pull?', level: 'SDE-3', hint: 'Most videos are rarely watched.', answer: [
      'Encode expensive codecs and top rungs only when views cross a threshold (lazy encoding); long-tail videos get a basic ladder.',
      'Per-title ladders, tighter bitrate caps for easy content, and moving to AV1 for the most-watched content to cut egress.',
      'Tier or delete unused renditions and originals; use erasure coding rather than triple replication.',
      'Use preemptible compute and hardware encoders; improve CDN hit ratio to cut origin and transit cost.'
    ] }
  ],
  quiz: [
    { q: 'Why must video chunks for parallel transcoding start on keyframes (closed GOP boundaries)?', options: ['It reduces file size', 'Each chunk must be decodable and encodable independently and concatenate cleanly', 'CDNs only cache keyframes', 'DRM requires it'], answer: 1, explain: 'A non-keyframe depends on earlier frames, so a chunk cut mid-GOP cannot be decoded on its own. Aligning to keyframes makes chunks independent tasks whose outputs join without artifacts.' },
    { q: 'A player has a 3 Mbps connection and the buffer is 2 seconds. Which choice is best according to buffer-based and hybrid ABR logic?', options: ['Request the 4.5 Mbps rung because the average bandwidth looks high', 'Always pick the lowest rung', 'Pause playback until the buffer reaches 60 seconds', 'Pick a rung well below measured throughput while the buffer is low, and step up as the buffer grows'], answer: 3, explain: 'With a thin buffer, a stall is imminent if a segment arrives late, so stay conservative. Always choosing the lowest rung wastes quality; waiting for a huge buffer ruins start-up time.' },
    { q: 'A catalogue has 15,000 titles with predictable regional demand. Which caching strategy gives the best hit ratio at peak?', options: ['Pure pull-through with LRU at the edge', 'Pre-position the popular files on edge caches during off-peak hours using a demand model', 'Serve everything from the origin region', 'Cache only manifests'], answer: 1, explain: 'Demand is predictable, so fill overnight when links are cheap and idle and the edge holds the hot set before the peak. Pull-through gives cold misses precisely when the load is highest.' },
    { q: 'Which statement about 4-second versus 10-second segments is true?', options: ['Longer segments adapt faster to bandwidth changes', 'Segment length does not affect start-up', 'Shorter segments react faster and start sooner but increase request count and overhead', 'Shorter segments reduce CDN request volume'], answer: 2, explain: 'Short segments let the player switch rungs and begin playback sooner, at the price of more requests, larger manifests and more per-request overhead.' },
    { q: 'You count a view whenever the play endpoint is called and see viral videos stalling the database. What is the best redesign?', options: ['Send beacons to a partitioned log, aggregate per window in a stream job, and apply one increment per video per window', 'Add a bigger database', 'Use sticky sessions on the play endpoint', 'Cache the play endpoint response in the CDN'], answer: 0, explain: 'One hot row per viral video cannot absorb tens of thousands of increments per second. A log plus batched aggregation turns many increments into one, and allows dedupe and fraud filtering.' },
    { q: 'A transcoding worker on a preemptible instance is terminated mid-task. What property makes this a non-event?', options: ['The task writes to a deterministic output key and is idempotent, so another worker simply reruns it', 'Preemptible instances are never terminated', 'The video is deleted and re-uploaded', 'The CDN holds the partial output'], answer: 0, explain: 'Small stateless tasks with idempotent outputs make failure cheap: the orchestrator notices the missed heartbeat and reschedules it, and partial results are overwritten.' }
  ],
  flashcards: [
    { front: 'Bitrate ladder', back: 'The set of (resolution, bitrate, codec) renditions produced for a video so players can pick one that fits the bandwidth and screen.' },
    { front: 'Why segment video?', back: 'Short independent files allow per-segment bitrate switching, CDN caching, fast seeking and plain HTTP delivery.' },
    { front: 'HLS vs DASH', back: 'Two adaptive HTTP streaming protocols with manifests listing segments per rendition. HLS (RFC 8216) is supported natively on Apple devices; DASH is the open ISO standard. CMAF fragmented MP4 can serve both.' },
    { front: 'GOP-aligned chunking', back: 'Cutting a source at keyframes so chunks encode and decode independently, enabling thousands of parallel tasks and clean concatenation.' },
    { front: 'ABR rules of thumb', back: 'Start low and ramp up, switch down fast and up slowly, avoid oscillation, never request what cannot finish before the buffer drains.' },
    { front: 'Open Connect-style edge', back: 'Cache appliances placed inside ISPs and exchanges, filled off-peak with predicted-popular titles and chosen per viewer by a steering service.' },
    { front: 'Push vs pull content placement', back: 'Push (pre-position) for predictable catalogues and launches; pull-through with admission control for unpredictable long-tail UGC.' },
    { front: 'Lazy encoding', back: 'Encode expensive codecs and top rungs only after a video proves popular, since most uploads are rarely watched.' },
    { front: 'Qualified view', back: 'A view counted only after meaningful playback (for example 30 s), which filters refresh spam and bots.' },
    { front: 'Shield cache', back: 'A mid-tier cache that collapses misses from many edges into one origin fetch, protecting the origin during viral spikes.' }
  ],
  resources: [
    { title: 'HTTP Live Streaming (RFC 8216)', url: 'https://datatracker.ietf.org/doc/html/rfc8216', type: 'docs', author: 'IETF / Apple', why: 'The authoritative description of playlists, segments and variant streams for adaptive streaming.', free: true },
    { title: 'Netflix Open Connect', url: 'https://openconnect.netflix.com/en/', type: 'docs', author: 'Netflix', why: 'How embedded cache appliances, fill and steering work in a real streaming CDN.', free: true },
    { title: 'Adaptive bitrate streaming', url: 'https://en.wikipedia.org/wiki/Adaptive_bitrate_streaming', type: 'article', author: 'Wikipedia', why: 'A readable overview of ABR concepts, protocols and algorithms to start from.', free: true },
    { title: 'DASH Industry Forum', url: 'https://dashif.org/', type: 'docs', author: 'DASH-IF', why: 'Guidelines and reference players for MPEG-DASH interoperability.', free: true },
    { title: 'tus: resumable upload protocol', url: 'https://tus.io/protocols/resumable-upload', type: 'docs', author: 'tus.io', why: 'An open protocol for chunked, resumable uploads like the one used here.', free: true }
  ],
  viz: ['estimation-calculator']
});
