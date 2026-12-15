SDH.addTopic({
  id: 'cs-chat-system',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design a Chat System (WhatsApp)',
  subtitle: 'Persistent connections, per-conversation ordering, delivery receipts, offline queues, groups, presence and end-to-end encryption.',
  level: 2,
  minutes: 60,
  importance: 3,
  tags: ['chat', 'websocket', 'ordering', 'receipts', 'presence', 'e2ee', 'cassandra', 'multi-device'],
  prereqs: ['realtime-comms', 'stateless-vs-stateful', 'sharding-partitioning'],
  related: ['cs-notification-system', 'cs-news-feed', 'cs-instagram', 'consistent-hashing', 'kafka-deep-dive', 'failure-detection', 'object-storage', 'cdn', 'time-and-clocks'],
  summary: 'A chat system is a stateful, connection-heavy real-time design. You will build a WebSocket gateway fleet with a connection registry, assign per-conversation sequence numbers for ordering, model delivery and read receipts as watermarks, queue messages for offline devices with push fallback, store history in a partitioned wide-column store, and handle groups, media, presence, multi-device sync and E2EE at the conceptual level.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a WhatsApp-style messenger: people exchange text and media in one-to-one chats and groups, see when messages are delivered and read, see whether friends are online, and can use the app on several devices. Messages must arrive quickly (a few hundred milliseconds when both people are online), must never be lost or silently reordered, and must be held for people who are offline." },
        { t: 'p', text: "Unlike a feed, this system is dominated by **state**: hundreds of millions of long-lived connections, each pinned to a specific server. That is the first interesting constraint, because everything we learned about stateless horizontal scaling ([[stateless-vs-stateful]]) needs a second look: to deliver a message to Bob, you must find the one server holding Bob's socket. The second constraint is **ordering and exactly the right delivery semantics** inside a conversation, and the third is the unusually strict privacy model: the server relays ciphertext it cannot read." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Clients keep a WebSocket to a gateway. A connection registry maps user and device to gateway. Sending a message goes gateway to a chat service that assigns a per-conversation sequence number, persists to a partitioned store (partition = conversation), appends a pointer to each recipient device mailbox, acks the sender, then pushes to the recipient's gateway if online or sends a push notification if not. Receipts are watermarks (delivered up to N, read up to N). Groups fan out on the server up to a size cap; media goes through object storage and CDN, and only a reference and key travel in the message." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Design consequence'], rows: [
          ['Functional', '1:1 messaging with text and media (image, video, voice note, document).', 'Message store plus object store.'],
          ['Functional', 'Group chats up to about 1,000 members.', 'Fan-out limit and group membership service.'],
          ['Functional', 'Message status: sent, delivered, read (ticks).', 'Receipt state machine, watermarks.'],
          ['Functional', 'Offline delivery: messages wait for the recipient and arrive in order.', 'Mailbox per user and sync protocol.'],
          ['Functional', 'Presence: online / last seen; typing indicators.', 'Ephemeral, lossy channel separate from messages.'],
          ['Functional', 'Multi-device: phone plus linked devices see the same history.', 'Per-device sync cursors, per-device encryption.'],
          ['Functional', 'Push notifications when the app is not connected.', 'Integration with APNs/FCM.'],
          ['Non-functional', 'Delivery latency p99 under 500 ms between online users in the same region.', 'Persistent connections, no polling.'],
          ['Non-functional', 'No message loss; at-least-once delivery with client dedupe, appearing exactly once to the user.', 'Acks, idempotent message ids, persistence before ack.'],
          ['Non-functional', 'Strict order within a conversation; no global order needed.', 'Per-conversation sequencing; partition by conversation.'],
          ['Non-functional', 'End-to-end encryption by default; server cannot read content.', 'Server stores and routes opaque blobs.'],
          ['Non-functional', 'High availability; degrade presence and receipts before messages.', 'Priority tiers.']
        ], caption: 'Requirements and what each forces.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Voice and video calls (a real-time media system, see [[cs-video-conferencing]]).',
          'Status/stories, payments, businesses and bots.',
          'Spam and abuse detection that needs plaintext (we discuss what E2EE costs us).',
          'Contact discovery details (hashed phone number matching).'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'How big can a group be and how many groups does a user join? (Assume 1,000 members, with most groups under 50.)',
          'How long does the server keep a message after delivery? (WhatsApp-style: delete after delivery. Telegram cloud-chat style: keep history on the server. We keep ciphertext history so that existing devices can fill gaps; the estimate assumes it is retained. The WhatsApp privacy policy says delivered messages are deleted from its servers and undelivered ones are held for up to 30 days.)',
          'Is E2EE required? Does it change multi-device and backup? (Yes, it forces per-device ciphertexts.)',
          'Are read receipts and last-seen optional per user? (Yes.)',
          'Latency target and geographic distribution of users?'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: chat at WhatsApp-like scale', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '500M = 5e8' },
          { label: 'Messages sent per DAU per day', expr: 'assumption', result: '40' },
          { label: 'Messages per day', expr: '5e8 x 40', result: '2e10 /day' },
          { label: 'Average send rate', expr: '2e10 / 86,400', result: '~231,500 /s' },
          { label: 'Peak send rate (3x)', expr: '231.5k x 3', result: '~694,000 /s' },
          { label: 'Average recipients per message (1:1 plus groups)', expr: 'assumption', result: '3' },
          { label: 'Deliveries per day', expr: '2e10 x 3', result: '6e10 /day' },
          { label: 'Average / peak delivery rate', expr: '6e10 / 86,400; x3', result: '~694,000 /s avg; ~2.08M /s peak' },
          { label: 'Message record: 100 B payload + 100 B metadata', expr: 'assumption', result: '200 B' },
          { label: 'Storage per day', expr: '2e10 x 200 B', result: '4e12 B = 4 TB /day' },
          { label: 'Storage per year', expr: '4 TB x 365', result: '1,460 TB = ~1.46 PB' },
          { label: 'Per year with 3x replication', expr: '1.46 PB x 3', result: '~4.4 PB' },
          { label: 'Peak concurrent connections (40% of DAU)', expr: '5e8 x 0.4', result: '2e8' },
          { label: 'Connections per gateway (70% of 100k)', expr: '100,000 x 0.7', result: '70,000' },
          { label: 'Gateway servers', expr: '2e8 / 70,000', result: '~2,858 (about 3,000 with spares)' },
          { label: 'Per-gateway delivery rate at peak', expr: '2.08M / 2,858', result: '~730 msgs/s each' },
          { label: 'Gateway memory for sockets (10 KB each)', expr: '70,000 x 10 KB', result: '~0.7 GB per gateway' },
          { label: 'Heartbeats every 30 s', expr: '2e8 / 30', result: '~6.7M /s' },
          { label: 'Registry refreshes if renewed every 5 min', expr: '2e8 / 300', result: '~667,000 /s' },
          { label: 'Media: 10% of messages, 200 KB average', expr: '2e9 x 200 KB', result: '4e14 B = 400 TB /day' },
          { label: 'Average media upload bandwidth', expr: '400 TB / 86,400 s', result: '~4.6 GB/s = ~37 Gbps' }
        ], note: "Consequences: (1) the number that sizes the fleet is connections, not QPS: about 2,900 gateways because each holds 70k sockets, while per-gateway message rate (730/s) is trivial. (2) 6.7M heartbeats per second cannot be written to a database, so liveness is detected by the gateway from TCP/WebSocket pings and only connect, disconnect and rare lease renewals touch the registry. (3) Text is only 4 TB per day, but media is 100 times larger: media must bypass the chat servers and go to an object store and CDN. (4) 2 million deliveries per second at peak means the router must be a horizontally partitioned service with no central bottleneck. (5) A WhatsApp-style delete-after-delivery policy would shrink long-term storage by orders of magnitude, since only undelivered messages persist." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change DAU and messages per user to see how connection counts and storage react; notice that connections scale with DAU but message rate scales with activity.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "The main interface is a WebSocket protocol (see [[realtime-comms]]), because both sides initiate messages: the server pushes incoming messages, receipts and presence, and the client sends messages and acknowledgements. A thin REST API handles things that are not latency critical: registration, media upload tickets, history pagination, group management. Authentication is a device-bound token ([[authn-authz]]) presented at connect time over TLS ([[https-tls]]); a per-device identity key is used for E2EE." },
        { t: 'code', lang: 'json', code: "// client -> server over WebSocket (frames are binary protobuf in production; JSON shown for readability)\n{ \"op\": \"send\", \"client_msg_id\": \"d3b0c0ab-71f4-4c1e-9a2d-5b1f3f3a1a10\", \"conv_id\": \"c_8841\",\n  \"to_devices\": [ { \"device_id\": \"d_77a\", \"ciphertext\": \"BASE64...\" }, { \"device_id\": \"d_77b\", \"ciphertext\": \"BASE64...\" } ],\n  \"type\": \"text\", \"ts_client\": 1792055642000 }\n\n// server -> sender\n{ \"op\": \"ack\", \"client_msg_id\": \"d3b0c0ab-...\", \"msg_id\": \"m_1823001\", \"conv_id\": \"c_8841\", \"seq\": 1042, \"status\": \"sent\" }\n\n// server -> recipient device\n{ \"op\": \"msg\", \"msg_id\": \"m_1823001\", \"conv_id\": \"c_8841\", \"seq\": 1042, \"from\": \"u_12\", \"ciphertext\": \"BASE64...\", \"type\": \"text\" }\n\n// recipient -> server\n{ \"op\": \"ack_delivered\", \"conv_id\": \"c_8841\", \"up_to_seq\": 1042 }\n{ \"op\": \"ack_read\",      \"conv_id\": \"c_8841\", \"up_to_seq\": 1042 }", caption: 'Core WebSocket operations. client_msg_id makes sends idempotent; seq orders messages inside a conversation.' },
        { t: 'code', lang: 'text', code: "POST /v1/media/upload-url        { \"size\": 2411724, \"mime\": \"image/jpeg\", \"sha256\": \"9f2c...\" }\n  -> 200 { \"upload_url\": \"https://blob.example/u/abc?sig=...\", \"media_id\": \"med_5531\", \"expires_in\": 600 }\n\nGET  /v1/conversations/c_8841/messages?before_seq=1042&limit=50     (history page)\n  -> 200 { \"messages\": [ ... ], \"next_before_seq\": 992 }\n\nPOST /v1/groups                  { \"name\": \"Trip\", \"members\": [\"u_1\", \"u_2\"] }  -> 201 { \"conv_id\": \"c_9001\" }\nPOST /v1/groups/c_9001/members   { \"add\": [\"u_9\"] }                                 -> 200\nGET  /v1/sync?since=mailbox_seq:88123                                               (catch-up after reconnect)", caption: 'REST endpoints around the socket.' },
        { t: 'h', text: 'Idempotency, ordering and acks' },
        { t: 'list', ordered: false, items: [
          '**client_msg_id** is generated on the device. If the connection drops after the client sent a message but before the ack, the client resends with the same id and the server returns the original acknowledgement; no duplicate is stored. See [[idempotency-exactly-once]].',
          '**seq** is assigned by the server per conversation and is the authoritative order. Clients render by seq, with a pending local bubble (grey clock) until the ack arrives.',
          '**Acks are cumulative**: ack_delivered and ack_read carry up_to_seq. This keeps receipt traffic proportional to bursts, not to individual messages.',
          '**Pagination of history** is by seq (before_seq), a stable cursor; offsets would shift as new messages arrive.',
          'Errors: 4xx close codes for bad auth; rate-limit frames for spammy senders ([[rate-limiting-algorithms]]); a retriable error frame if the sequencer shard is failing over.'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Table / structure', 'Key and columns', 'Notes'], rows: [
          ['messages', 'PRIMARY KEY ((conv_id, bucket), seq), bucket = seq / 10,000: msg_id, client_msg_id, sender_id, type,ciphertext/payload, media_ref, created_at', 'Partition = conversation (plus a sequence-range bucket to bound size). Clustering by seq gives ordered range scans.'],
          ['conversations', 'conv_id -> type (dm|group), created_at, last_seq, last_msg_preview_ref', 'last_seq is owned by the conversation sequencer.'],
          ['send dedupe', 'PRIMARY KEY ((conv_id, sender_device_id), client_msg_id): msg_id, seq; TTL about 30 days', 'Lets a retried send get the original ack even after the owning shard changes. It is a separate write from the message, so a new owner also checks client_msg_id on the newest messages.'],
          ['members', 'PRIMARY KEY (conv_id, user_id): role, joined_at, muted; reverse table (user_id, conv_id)', 'Group membership both ways: fan-out and "my chats list".'],
          ['mailbox (per device)', 'PRIMARY KEY (device_id, mailbox_seq): conv_id, seq, msg_id', 'Undelivered pointers to messages; TTL about 30 days; drained as the device acks.'],
          ['receipts', 'PRIMARY KEY (conv_id, user_id): delivered_up_to, read_up_to', 'Watermarks, not per-message rows.'],
          ['device keys', 'user_id, device_id -> identity key, signed prekey, one-time prekeys', 'Public keys only, for E2EE session setup.'],
          ['connection registry (Redis)', 'device_id -> {gateway_id, conn_id, since}, TTL 10 min', 'Where is this device connected right now.'],
          ['presence (Redis)', 'user_id -> last_seen_ts (and online flag by registry)', 'Ephemeral; losing it is harmless.']
        ], caption: 'Storage layout.' },
        { t: 'h', text: 'Why a wide-column store for messages' },
        { t: 'p', text: "The message workload is an append-heavy time series per conversation: write one record, read the newest N, page backwards. There are no joins or multi-row transactions on the hot path. That is exactly the shape of Cassandra, HBase or ScyllaDB: an LSM-tree store ([[b-tree-vs-lsm]]) where writes are sequential and cheap, data for one partition is stored contiguously and sorted by the clustering key, and replication and scaling are built in. Discord has publicly described moving its message store to Cassandra and then a Cassandra-compatible engine using a similar (channel, bucket) partitioning with time-based buckets; the exact products matter less than the access pattern." },
        { t: 'compare', title: 'Message store options', items: [
          { name: 'Wide-column (Cassandra, ScyllaDB, HBase)', pros: ['Write throughput and linear scale-out', 'Contiguous sorted partitions: latest-N is one sequential read', 'Multi-region replication and tunable consistency ([[quorums]])'], cons: ['Cross-partition transactions and secondary-index queries are limited or costly (search needs a separate system)', 'Hot partitions for very active conversations; compaction tuning'], useWhen: 'Our default for message history.' },
          { name: 'Sharded relational (MySQL, Postgres)', pros: ['Familiar, transactions, rich queries'], cons: ['Manual sharding and resharding; write amplification of B-trees at 700k writes/s', 'Operational burden at petabyte scale'], useWhen: 'Smaller products.' },
          { name: 'Key-value (DynamoDB, Redis)', pros: ['DynamoDB gives managed partitioned storage'], cons: ['Redis is memory-priced and not meant for multi-year history', 'Item size and hot partition throttling in DynamoDB need design'], useWhen: 'Mailbox and registry in Redis; history in a durable store.' }
        ] },
        { t: 'h', text: 'Partitioning: conversation as the unit' },
        { t: 'p', text: "All the messages of a conversation share a partition key, so a read of recent history hits one partition and a write goes to one place, which is also where ordering is enforced. The risk is unbounded partitions: a chat with 10 years of history, or a 1,000-member group at high activity, would create a huge partition. The fix is **bucketing**: partition key (conv_id, bucket) where bucket = floor(seq / 10,000). Deriving the bucket from seq matters: any writer that claims the same seq lands in the same partition, so a conditional insert can detect the clash. A time-based bucket would not give that guarantee. Readers walk buckets backwards from the newest. Choosing the bucket size is a trade-off between partition size (aim for tens of MB) and the number of partitions a history scroll must touch. See [[sharding-partitioning]] and [[resharding-hotspots]]." },
        { t: 'callout', kind: 'tip', text: "Do not shard by user. A 1:1 message belongs to two users and a group message to a thousand; sharding by user forces you to copy it into each user's partition and to keep the copies consistent. Shard by conversation and keep user-centric pointers (mailbox, chat list) separately and small." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: the naive version and why it fails' },
        { t: 'p', text: "Naive: clients poll an HTTP endpoint every few seconds for new messages. With 200M concurrent users polling every 5 seconds that is 40 million requests per second, nearly all returning nothing, and latency averages 2.5 seconds. Long polling reduces empty responses but still creates a new request per message. We want the server to push, which needs a persistent connection (WebSocket, or a compact protocol such as MQTT, which Facebook described using for its Messenger mobile app in 2011). See [[realtime-comms]]." },
        { t: 'h', text: 'Step 2: gateways, a registry and a chat service' },
        { t: 'p', text: "Split the system into a **stateful edge** and a **stateless core**. Gateway servers do nothing but terminate TLS, authenticate, hold the socket, frame and unframe messages, and forward to and from internal services. The chat service holds business logic (sequencing, persistence, routing, group fan-out) and can scale horizontally behind internal load balancing. A connection registry answers: which gateway holds device D right now?" },
        { t: 'diagram', caption: 'Chat architecture: stateful gateways at the edge, a sequencing chat service in the core, a mailbox and push path for offline devices.', dir: 'LR',
          nodes: [
            { id: 'a', label: 'Alice device', kind: 'client' },
            { id: 'b', label: 'Bob device', kind: 'client' },
            { id: 'lb', label: 'L4 load balancer', kind: 'lb' },
            { id: 'g1', label: 'Gateway A', kind: 'service', sub: 'WebSocket, 70k conns' },
            { id: 'g2', label: 'Gateway B', kind: 'service', sub: 'WebSocket, 70k conns' },
            { id: 'chat', label: 'Chat service', kind: 'service', sub: 'sequence, persist, route' },
            { id: 'reg', label: 'Connection registry', kind: 'cache', sub: 'Redis' },
            { id: 'msg', label: 'Message store', kind: 'db', sub: 'Cassandra-style' },
            { id: 'mb', label: 'Mailbox', kind: 'db', sub: 'per device' },
            { id: 'push', label: 'Push service', kind: 'external', sub: 'APNs / FCM' },
            { id: 'obj', label: 'Object store + CDN', kind: 'storage' }
          ],
          edges: [
            { from: 'a', to: 'lb' },
            { from: 'lb', to: 'g1' },
            { from: 'g1', to: 'chat', label: 'send' },
            { from: 'chat', to: 'msg', label: 'persist' },
            { from: 'chat', to: 'reg', label: 'lookup' },
            { from: 'chat', to: 'g2', label: 'deliver' },
            { from: 'g2', to: 'b', label: 'WebSocket' },
            { from: 'chat', to: 'mb', label: 'append' },
            { from: 'chat', to: 'push', label: 'wake', dashed: true },
            { from: 'a', to: 'obj', label: 'media (presigned)', dashed: true },
            { from: 'g1', to: 'reg', label: 'register on connect' }
          ] },
        { t: 'h', text: 'Flow 1: sending a message to an online user' },
        { t: 'sequence', caption: '1:1 message, recipient online.', actors: [
          { id: 'a', label: 'Alice' }, { id: 'ga', label: 'Gateway A' }, { id: 'cs', label: 'Chat service' }, { id: 'db', label: 'Message store' }, { id: 'r', label: 'Registry' }, { id: 'gb', label: 'Gateway B' }, { id: 'b', label: 'Bob' }
        ], steps: [
          { from: 'a', to: 'ga', text: 'send(client_msg_id, conv, ciphertext)' },
          { from: 'ga', to: 'cs', text: 'forward (route by conv_id to the owning shard)' },
          { from: 'cs', to: 'cs', text: 'dedupe client_msg_id; assign seq = last_seq + 1', note: 'single writer per conversation' },
          { from: 'cs', to: 'db', text: 'INSERT message (conv, seq) with quorum write' },
          { from: 'cs', to: 'db', text: 'append pointer to each recipient device mailbox', note: 'before any delivery attempt' },
          { from: 'cs', to: 'a', text: 'ack(seq, status=sent): one tick', dashed: true },
          { from: 'cs', to: 'r', text: 'lookup Bob devices' },
          { from: 'r', to: 'cs', text: 'device d_77a at Gateway B', dashed: true },
          { from: 'cs', to: 'gb', text: 'deliver(msg, seq)' },
          { from: 'gb', to: 'b', text: 'push over WebSocket' },
          { from: 'b', to: 'cs', text: 'ack_delivered(up_to=seq)', note: 'via gateway B' },
          { from: 'cs', to: 'a', text: 'status delivered: two ticks', dashed: true }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Persist before acknowledging', text: 'The first tick means the server has durably accepted the message. The chat service writes the message at quorum and records a pointer in each recipient device mailbox before acking, so a crash of any server cannot lose an acknowledged message. These are separate writes: if the shard dies between them, the sender retries, and the retry must redo the mailbox appends (duplicates are harmless because devices dedupe by conversation and seq) before returning the ack, not just answer from the dedupe record. For large groups the pointer writes can be handed to a durable fan-out queue before the ack, so they are retried until done.' },
          { title: 'One writer per conversation', text: 'Requests are routed by conversation id (consistent hashing, see [[consistent-hashing]]) to the chat shard that owns the conversation. That shard assigns seq numbers in memory, which gives a strict order with no distributed lock. If the owning shard dies, another takes over by reading last_seq from the store (see deep dive 1).' },
          { title: 'Lookup and route', text: 'The chat service asks the registry for each recipient device and sends the message to the right gateway over an internal RPC or a pub/sub channel. The gateway writes to the socket. If the registry is stale (the device just disconnected), nothing is lost: the pointer is already in the mailbox, so we send a push and the device picks the message up when it reconnects.' },
          { title: 'Delivery receipt', text: 'When the device persists the message locally it acks with the highest contiguous seq. We trim the mailbox, update the delivered watermark and tell the sender, who shows two ticks.' }
        ] },
        { t: 'h', text: 'Flow 2: recipient offline' },
        { t: 'sequence', caption: 'Offline delivery with push fallback and sync on reconnect.', actors: [
          { id: 'cs', label: 'Chat service' }, { id: 'r', label: 'Registry' }, { id: 'mb', label: 'Mailbox' }, { id: 'p', label: 'Push service' }, { id: 'b', label: 'Bob device' }, { id: 'g', label: 'Gateway' }
        ], steps: [
          { from: 'cs', to: 'mb', text: 'append pointer (conv, seq) to each device mailbox, mailbox_seq++' },
          { from: 'cs', to: 'r', text: 'lookup Bob devices' },
          { from: 'r', to: 'cs', text: 'none connected', dashed: true },
          { from: 'cs', to: 'p', text: 'send push: new message (no content, E2EE)' },
          { from: 'p', to: 'b', text: 'APNs/FCM wakes the app', dashed: true },
          { from: 'b', to: 'g', text: 'connect + auth; hello(last_mailbox_seq=88123)' },
          { from: 'g', to: 'mb', text: 'read entries after 88123' },
          { from: 'mb', to: 'b', text: 'stream messages in order', dashed: true },
          { from: 'b', to: 'cs', text: 'ack_delivered; mailbox entries trimmed' }
        ] },
        { t: 'p', text: "The mailbox is a per-device log with its own monotonically increasing mailbox_seq. Every message goes into it, online or not; an online device just acks within a second and the entry is removed. It contains pointers (conversation and seq) rather than copies of the payload (end-to-end encryption adds a wrinkle, covered in deep dive 2). One owner per device assigns mailbox_seq and commits entries in order; if several conversation shards numbered entries independently, a device could advance its cursor past an entry that had not yet appeared. The cost is real: about 2 million short-lived pointer writes per second at peak, so use a store built for high write and delete rates and watch tombstone compaction. Order matters on both sides: the sender path appends to the mailbox before looking up the registry, and a connecting gateway registers before reading the mailbox, so a message racing with a reconnect is seen by at least one of the two. On reconnect the device says 'my last mailbox_seq is N' and the server streams everything after it, resuming exactly where it left off even after a crash mid-sync. Multi-device falls out for free: each device has its own mailbox and cursor. Messages are removed from a mailbox on cumulative ack and by a 30-day TTL, after which the user must re-sync history from another device." },
        { t: 'callout', kind: 'note', title: 'Why the push has no content', text: "With end-to-end encryption the server cannot render a notification body, and sending plaintext through APNs/FCM would break the privacy model. Many apps send a generic 'new message' wake-up and let a notification service extension on the device fetch, decrypt and render the real text locally." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: ordering, receipts and the connection fleet',
      blocks: [
        { t: 'h', text: 'Message ordering inside a conversation' },
        { t: 'p', text: "Users expect to see the same order of messages as everyone else in the conversation. They do not expect a global order across conversations. This makes the problem tractable: order only has to be agreed per conversation, so we can serialise per conversation and parallelise across them. Compare approaches:" },
        { t: 'compare', title: 'Ordering strategies', items: [
          { name: 'Client timestamps', pros: ['Zero server coordination'], cons: ['Device clocks are wrong and can be set by the user; two people can see different orders'], useWhen: 'Never as the authority; fine for display of "sent at".' },
          { name: 'Server timestamp + message id (Snowflake-like)', pros: ['No central counter, simple', 'Roughly ordered'], cons: ['Two servers handling the same conversation can assign inverted or tied order within skew; gaps are undetectable', 'Receiver cannot tell if it missed a message'], useWhen: 'Casual chat that tolerates occasional swaps; see [[id-generation]], [[time-and-clocks]].' },
          { name: 'Per-conversation sequence from a single owner', pros: ['Strict, gap-free order: seq 1,2,3...', 'Clients detect missing messages (gap in seq) and request them', 'Cumulative acks and watermarks become trivial'], cons: ['Needs single-writer routing and failover handling', 'A very hot conversation is limited by one shard (not an issue at human speeds)'], useWhen: 'Our choice.' },
          { name: 'Consensus per conversation (Raft group)', pros: ['No single point of failure for ordering'], cons: ['Heavy for millions of tiny groups, high latency'], useWhen: 'Overkill; use for the metadata plane, not per chat.' }
        ] },
        { t: 'p', text: "Implementation: conversations are assigned to chat shards by a consistent hash of conv_id. The owning shard keeps a counter per active conversation in memory, initialised from the highest seq actually stored in messages when the conversation is first touched (conversations.last_seq is updated separately and may lag, so use it only as a hint for which bucket to read), and persists each message with its seq as the clustering key. The write uses a lightweight conditional insert (IF NOT EXISTS on (conv_id, seq)) as a safety net so that if two shards ever briefly both think they own a conversation (a membership change, a network partition), only one write for a given seq succeeds and the loser retries with a higher number. That makes the ordering correct even when ownership is briefly ambiguous. A conditional write in Cassandra-style stores runs a consensus round and costs several round trips, so at hundreds of thousands of messages per second many designs instead fence by ownership epoch (the store or a replicated log rejects writes from an old owner). Say which you choose and what it costs; leader changes are driven by the membership layer ([[leader-election]], [[service-discovery]]). One subtlety for the gap-free claim: a write that times out may or may not have been applied, so the owner retries that same seq (or writes a no-op marker there) instead of moving on and leaving a hole that clients would chase forever." },
        { t: 'p', text: "Clients keep a local ordered list. If they receive seq 1042 and the next is 1044, they know 1043 is missing and fetch it with GET /messages. This gap detection is why sequence numbers beat timestamps: the protocol is self-healing." },
        { t: 'h', text: 'Delivery and read receipts' },
        { t: 'p', text: "A message has a lifecycle from the sender's point of view. The states are monotonic: a message never goes back." },
        { t: 'table', head: ['State', 'Meaning', 'Trigger', 'Ticks'], rows: [
          ['PENDING', 'Created on the device, not acknowledged by the server', 'User taps send', 'Clock'],
          ['SENT', 'Server persisted the message', 'ack from chat service', 'One grey tick'],
          ['DELIVERED', 'Recipient device persisted it', 'ack_delivered from device (for groups: all members, or per-member detail on demand)', 'Two grey ticks'],
          ['READ', 'Recipient opened the conversation past this message', 'ack_read', 'Two blue ticks'],
          ['FAILED', 'Never accepted (rate limit, blocked, expired)', 'Error ack or timeout then retry exhausted', 'Red exclamation']
        ], caption: 'Delivery state machine.' },
        { t: 'p', text: "We do not store a row per (message, recipient, state). Because order is strict, a receipt is a watermark: user U has delivered up to seq 1042 and read up to seq 1040 in conversation C. A single row per (conversation, user) is updated, and the state of any message for U is derived by comparing its seq to U's watermarks. For a group, a message is 'delivered to all' when the minimum delivered watermark across members is at least its seq. Updates are monotonic (take the max, enforced by a conditional update or, in Cassandra, by using the seq as the cell write timestamp, since a plain upsert is last-write-wins), so duplicated or reordered receipts are harmless, which is why we can send them over a best-effort path. Receipts are also low priority: under load we batch them and send them less often before we ever delay a message." },
        { t: 'h', text: 'The gateway fleet and the connection registry' },
        { t: 'steps', items: [
          { title: 'Load balancing', text: 'Use L4 (TCP) load balancing in front of gateways: a WebSocket is a long-lived TCP connection and the balancer should not inspect it. Balance by least connections at connect time. Draining for deploys: tell gateways to send a reconnect hint and stagger client reconnects with jitter so a restart does not create a thundering herd ([[load-balancing]], [[retries-backoff-jitter]]).' },
          { title: 'Register on connect', text: 'After authentication the gateway writes device_id to {gateway_id, conn_id} in the registry (Redis or a consistent-hash partitioned in-memory table) with a TTL of 10 minutes, and renews it every 5 while the connection lives. On clean disconnect it deletes the entry, but only if the stored conn_id is still its own (compare-and-delete), otherwise a late cleanup of an old socket would erase the registration of a device that has already reconnected.' },
          { title: 'Detect dead connections', text: 'Mobile networks drop silently. Gateways send application pings every 30 seconds and expect a pong; two misses close the socket. The registry TTL is the backstop if a whole gateway dies, so stale entries disappear in at most TTL, and messages sent in that gap fall back to the offline path and are re-delivered on reconnect. See [[failure-detection]].' },
          { title: 'Routing a message to a gateway', text: 'Either the chat service calls the gateway directly by address from the registry (simple, point-to-point RPC), or each gateway subscribes to a pub/sub channel keyed by its own id and the chat service publishes to it ([[pub-sub]]). Direct RPC with a connection pool is typical; pub/sub is useful when many gateways need the same event (presence).' }
        ] },
        { t: 'callout', kind: 'warn', title: 'The reconnect storm', text: "If a gateway or region fails, 70,000 clients reconnect at once and each runs a handshake plus a sync. Use exponential backoff with jitter on clients, cap the sync work per connection, and keep connection-state restore cheap (mailbox cursor, not full history). Without this, recovery causes the next outage." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: groups, media, presence and multi-device',
      blocks: [
        { t: 'h', text: 'Group chat fan-out' },
        { t: 'p', text: "A group is a conversation with a member list. A message is stored once, in the conversation partition. Delivery fans out to the members: for each member device, route to its gateway if connected, otherwise append a pointer to its mailbox and push. This is the same fan-out-on-write trade-off as in [[cs-news-feed]], with the difference that here the audience is small and bounded (cap about 1,000) and delivery must be reliable, not best-effort." },
        { t: 'compare', title: 'Group delivery', items: [
          { name: 'Server fan-out (write to each member)', pros: ['Client sends once; server is the reliable relay', 'Mailbox pointers make offline members correct', 'Fan-out is bounded by group cap'], cons: ['A 1,000-member group at 5 messages per second is 5,000 deliveries per second for one conversation', 'Large groups concentrate load on one conversation shard'], useWhen: 'Default for groups up to about 1,000.' },
          { name: 'Client fan-out (client sends to each member)', pros: ['Server is simpler'], cons: ['Mobile upload bandwidth multiplies; retries by the client; hard to guarantee order'], useWhen: 'Never for groups; E2EE implementations still send per-device ciphertexts, but through the server.' },
          { name: 'Pull-based channel (Slack, Discord style)', pros: ['One stored message, members read the channel log; fits very large rooms'], cons: ['Needs per-member read cursors and a push for the live subset; less suited to 1,000-member E2EE groups'], useWhen: 'Communities with tens of thousands of members.' }
        ] },
        { t: 'p', text: "Group limits are a product decision driven by the arithmetic: the cap bounds the per-message fan-out cost and the E2EE key management cost. Membership changes are written to the members table and broadcast as system messages inside the conversation so that every device applies them at the same seq point in the order, which keeps 'who was in the group when this was sent' consistent for each member." },
        { t: 'h', text: 'Media' },
        { t: 'steps', items: [
          { title: 'Upload out of band', text: 'The client asks for an upload URL, then PUTs the bytes directly to the object store with a presigned URL ([[object-storage]]), in resumable chunks so a flaky network does not restart a 50 MB video. The chat servers never touch the bytes.' },
          { title: 'Encrypt on the client', text: 'The client encrypts the file with a random one-time key and uploads ciphertext. The object store holds blobs it cannot interpret.' },
          { title: 'Send a reference', text: 'The message carries media_id, the content hash, a tiny inline blurred thumbnail and the decryption key (itself inside the E2EE message). Recipients download through the [[cdn]] and decrypt locally.' },
          { title: 'Forwarding and dedupe', text: 'Forwarding a video is free: the new message references the same blob (same key), so the server stores one copy however often it is forwarded. Blobs are garbage collected by reference count or a retention policy.' }
        ] },
        { t: 'h', text: 'Presence and typing indicators' },
        { t: 'p', text: "Presence is the classic place to over-engineer. It is **ephemeral, lossy and only needs to be roughly right**. Do not push every transition to every contact: a user with 500 contacts going online would trigger 500 notifications. Instead:" },
        { t: 'list', ordered: false, items: [
          'Online is derived from the connection registry (device connected = online). Last-seen is written to a presence store only on disconnect, not on every heartbeat.',
          'A client fetches presence for the contacts visible on screen (pull on open, with a short cache), and subscribes to a small set (the open chat) for live updates. The subscription set is bounded by what the screen shows, which turns an N-times-N fan-out into a manageable pull-plus-narrow-push.',
          'Typing indicators are sent over the socket to the other participants of the open conversation, never stored, dropped if the recipient is offline, and expire on the client after about 5 seconds if not refreshed.',
          'Heartbeats are absorbed by the gateway (6.7M per second fleet-wide never leaves gateway memory). A user is considered offline after a grace period (for example 30-60 seconds) so flaky radios do not flap the status.'
        ] },
        { t: 'h', text: 'Multi-device' },
        { t: 'p', text: "Each device has its own identity key, its own connection, its own mailbox and its own sync cursor. When Alice sends a message, the server delivers it to all of Bob's devices and also to Alice's other devices, so her laptop shows what she typed on her phone. Under E2EE this means the sender encrypts a separate ciphertext for each recipient device (the 'to_devices' array in the API above); the server routes each. A new linked device has no history: it is bootstrapped either by an encrypted history transfer from the primary device, or starts empty and sees only new messages, which is what privacy-focused messengers do. Server-side history without E2EE (Telegram cloud chats, for example) makes sync trivial: the device just reads the conversation log. Note what pairwise encryption does to storage: a direct message has a different ciphertext for every device, so either the message row holds a small map from device_id to ciphertext or each mailbox entry carries its own ciphertext instead of a bare pointer. Sender keys give groups a single ciphertext. The 200 B per message in the estimate is per stored copy, so budget a few times that for direct messages, and remember that a newly linked device cannot decrypt ciphertext that was never encrypted to it." },
        { t: 'h', text: 'End-to-end encryption, conceptually' },
        { t: 'p', text: "Each device generates a long-term identity key pair, a signed prekey and a batch of one-time prekeys and uploads the public halves to a key server. To message someone for the first time, Alice fetches Bob's prekey bundle and runs an authenticated key agreement (X3DH in the Signal protocol, since extended as PQXDH to add post-quantum protection) to derive a shared secret without Bob being online. From then on a 'double ratchet' derives a fresh key for every message, giving forward secrecy (a stolen key does not decrypt past messages) and post-compromise recovery. Groups use sender keys: each member distributes a symmetric chain key to others once and encrypts each group message once, instead of once per recipient. Users verify each other by comparing safety numbers or QR codes, which defends against a malicious key server." },
        { t: 'list', ordered: false, items: [
          'What the server sees: sender, recipient, size, timing and (in some designs) a sealed-sender envelope hiding the sender. What it cannot see: content, media, and group message text.',
          'Costs: no server-side search of content, no server-side spam classification of text, history on a lost phone requires encrypted backup, and abuse reporting must be client-driven (the reporter forwards the evidence).',
          'Interview framing: you are not expected to derive the protocol. Show that you know the server becomes a store-and-forward of opaque blobs, that multi-device means per-device ciphertexts, and where the product trade-offs land. See [[security-fundamentals]].'
        ] }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['10x connections (2B concurrent)', 'Gateway count (about 29,000), registry write rate, per-region limits (file descriptors, ports)', 'Tune kernel limits and memory per socket, shard the registry by hash of device id, regionalise gateways, use multiplexed protocols to lower per-connection cost.'],
          ['10x messages', 'Conversation shard CPU, message store write rate', 'More chat shards on a consistent hash ring; the store scales by partition count; batch writes per shard.'],
          ['Hot group (1,000 members, bursty)', 'One conversation shard serialises 5,000 deliveries per second', 'Split delivery from sequencing: the shard assigns seq and persists, then publishes to a fan-out pool that performs per-device routing in parallel.'],
          ['Gateway crash', '70k clients reconnect', 'Backoff with jitter, registry TTL, messages stay in the store and mailbox, clients resume from mailbox_seq.'],
          ['Region loss', 'All users in that region disconnected', 'Home-region replication of the message store, client failover to another region (DNS or anycast), receive messages from replicated store. Asynchronous replication can lose the last moments of acknowledged messages on a true region loss; avoiding that needs cross-region quorum writes at the cost of send latency. See [[multi-region-architecture]].'],
          ['Push provider throttling', 'Offline users not woken', 'Batch pushes, collapse keys (replace older push for the same chat), and rely on pull-on-open for correctness.']
        ], caption: 'Scaling table.' },
        { t: 'h', text: 'Degradation order' },
        { t: 'p', text: "Decide in advance what to shed first so that a bad day does not break the core. From least to most important: typing indicators, presence updates, receipts (batch and delay), media thumbnails and previews, message delivery to online users, message acceptance and persistence. A good interview answer states this ordering and how it is enforced (separate priority queues or separate connections for control and data; see [[timeouts-load-shedding]] and [[circuit-breaker-bulkhead]])." },
        { t: 'h', text: 'Consistency choices' },
        { t: 'list', ordered: false, items: [
          'Message acceptance: write at LOCAL_QUORUM in the home region before acking, so an acknowledged message survives the loss of a replica or zone. Reads for recent history also use LOCAL_QUORUM, so they overlap the write; see [[quorums]].',
          'Sequence assignment: strongly consistent per conversation (single owner plus conditional insert), eventual across conversations.',
          'Receipts and presence: eventual, monotonic, lossy-tolerant.',
          'Group membership: strongly consistent reads when checking permissions to send (a removed member must not post), eventual for the chat-list UI.'
        ] },
        { t: 'h', text: 'Caching and retention' },
        { t: 'p', text: "Most reads are the newest page of the conversations a user has open or is about to open. Keep a recent-messages cache per active conversation (last 50 messages, Redis list keyed by conv_id) updated on write. Older pages go to the store. Retention is a product policy: delete after delivery (the store holds only undelivered messages, tiny), 30-day server retention, or infinite history. The earlier 1.46 PB per year figure applies to the infinite case." },
        { t: 'h', text: 'Poison and abuse' },
        { t: 'p', text: "Rate-limit per sender and per conversation, cap message size, and enforce group creation limits to block spam floods ([[rate-limiting-algorithms]]). Malformed frames close the connection; a message that repeatedly fails routing goes to a dead letter queue ([[dead-letter-backpressure]]) rather than blocking its conversation." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Transport', 'WebSocket (or MQTT on mobile) over TLS', 'Long polling, SSE, HTTP/2 push', 'Sockets give lowest latency and bidirectional flow, at the cost of stateful servers and heavier reconnect handling. Long polling is simpler to operate for small scale.'],
          ['Ordering', 'Server sequence per conversation', 'Timestamps, vector clocks, CRDT sequence', 'Sequence numbers give gap detection and cheap receipts; timestamps are simpler but cannot detect loss.'],
          ['Message storage', 'Wide-column partitioned by conversation', 'Sharded SQL; per-user copies', 'Per-user copies make reads simple but multiply writes and storage by the number of participants.'],
          ['Offline delivery', 'Per-device mailbox of pointers', 'Re-query each conversation for new seq on connect', 'Mailbox gives O(new messages) sync; scanning every conversation is O(chats) per connect.'],
          ['Receipts', 'Cumulative watermarks', 'Per-message per-recipient rows', 'Watermarks cut writes by orders of magnitude; you lose exact per-message timestamps of read events for old messages.'],
          ['Group delivery', 'Server fan-out with a member cap', 'Client fan-out, or pull channels', 'Reliability and ordering vs per-message load on the shard.'],
          ['Encryption', 'E2EE with per-device ciphertexts', 'TLS only (server-side encryption at rest)', 'E2EE removes server-side content features and complicates multi-device and backups, but is the privacy promise.'],
          ['Registry', 'Redis with TTL', 'Gossip membership, or consistent hash by device to gateway', 'Hashing connection to gateway removes the registry but makes load balancing and failover inflexible.']
        ], caption: 'Alternatives and reasons.' },
        { t: 'p', text: "One architecture worth mentioning is the **actor model** (Erlang/OTP, as in WhatsApp's original stack, or Akka): each connection and each conversation is a lightweight process with a mailbox. Millions of such processes per machine map neatly onto this problem, and supervision trees handle failure. We describe the same ideas in conventional services; the point to make is that the per-connection and per-conversation state machines are small, isolated and message-driven." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. How do you guarantee a message is never lost?' },
        { t: 'p', text: "Acknowledge only after a quorum write. The client retains unacknowledged messages and resends them with the same client_msg_id (the server dedupes). The recipient side is protected by the mailbox: a message stays pending until the device acks it. Loss would require losing a quorum of replicas at once, which is mitigated by multi-AZ placement and backups." },
        { t: 'h', text: '2. Can two users see messages in a different order?' },
        { t: 'p', text: "Not in the same conversation: seq is the authoritative order, assigned by one owner and persisted with a conditional write. Optimistic local bubbles are reordered when acks arrive. Across conversations there is no promised order." },
        { t: 'h', text: '3. What happens if the recipient gateway crashes after receiving the message but before the device processes it?' },
        { t: 'p', text: "The gateway writes to the socket, but delivery is only complete when the device sends ack_delivered. Without the ack, the chat service (or the mailbox watermark) keeps the message pending; on reconnect the device resyncs from its cursor and receives the message again; the device dedupes by (conv, seq)." },
        { t: 'h', text: '4. How do you show last seen without writing every heartbeat?' },
        { t: 'p', text: "Heartbeats terminate in the gateway. Only a disconnect (or a coarse refresh every few minutes) writes last_seen to the presence store. Online status is whether the registry has a live entry. Readers fetch presence on demand and cache it for tens of seconds." },
        { t: 'h', text: '5. How would you add message search?' },
        { t: 'p', text: "With E2EE, search is client-side over the local database, as the server only has ciphertext. Without E2EE you would index messages asynchronously from the log into a search cluster partitioned by user or conversation ([[search-engines]]), filtering by membership at query time. Say which model you assume." },
        { t: 'h', text: '6. A user is in 3,000 groups. Anything break?' },
        { t: 'p', text: "The chat list and the mailbox grow, and a reconnect after a long offline period can mean a large sync. The mailbox cursor keeps sync proportional to missed messages, we paginate and prioritise recently active conversations, and we lazily load older ones. Muted groups can skip push but still use the mailbox." },
        { t: 'h', text: '7. How do you deploy a new gateway version without dropping 70,000 connections each?' },
        { t: 'p', text: "Drain: mark the gateway as not accepting new connections, send each client a goodbye frame with a jittered reconnect delay, wait for connections to move, then terminate. Roll through the fleet in small batches so capacity never dips by more than a few percent. See [[deployment-strategies]]." },
        { t: 'h', text: '8. How would you support channels with 1M subscribers (broadcast)?' },
        { t: 'p', text: "Switch to a pull-or-hybrid model: one stored message in a channel log, subscribers hold a read cursor, and live subscribers get a push through a hierarchical fan-out tree (gateway-level pub/sub subscriptions) rather than a per-member mailbox write. Offline subscribers fetch on open. It is the feed problem again ([[cs-news-feed]])." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Transport', 'Says WebSockets.', 'Explains why polling fails with numbers, models connection count as the sizing driver, handles reconnect storms and graceful deploys.'],
          ['Routing', 'Chat server sends to the other user.', 'Stateful gateways plus a registry with TTL, failure of stale entries, and the offline fallback.'],
          ['Ordering', 'Sort by timestamp.', 'Per-conversation sequence with a single owner, conditional writes for safety, gap detection and why global order is unnecessary.'],
          ['Receipts', 'Three states.', 'Watermarks, monotonic merges, group receipts as a min over members, receipts as the first thing to degrade.'],
          ['Storage', 'A messages table.', 'Partition by conversation with sequence-range buckets, clustering by seq, LSM write path, TTL for mailboxes, retention policy.'],
          ['Offline', 'Store and push.', 'Mailbox cursor and resumable sync, per-device state, push without content under E2EE.'],
          ['Privacy', 'Says use encryption.', 'Per-device ciphertexts, sender keys for groups, what features E2EE costs, and the server as opaque relay.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Polling for new messages, or a single chat server that "knows" all connections.',
          'Using timestamps as the message order, or a global sequence generator for all chats.',
          'Writing a heartbeat to the database every 30 seconds for 200M users.',
          'One row per message per recipient per status, with no watermarks.',
          'Routing media bytes through chat servers.',
          'No answer for a recipient who is offline, or for the sender retrying after a timeout.',
          'Ignoring that the server cannot read the content when E2EE is a stated requirement.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Strong answers keep returning to two ideas: the stateful edge is thin and disposable (gateways hold sockets, nothing else), and everything correctness-critical is persisted and cursor-based so any server can fail without losing a message." }
      ]
    }
  ],
  takeaways: [
    'Chat is sized by concurrent connections, not QPS: about 70,000 sockets per gateway means thousands of gateways for 200M concurrent users, so keep gateways thin and stateless apart from their sockets.',
    'A connection registry maps device to gateway with a TTL; routing a message is registry lookup plus an RPC to the owning gateway, with the offline path as the fallback for stale entries.',
    'Order only needs to hold per conversation: a single-owner shard assigns gap-free sequence numbers, a conditional write protects against split ownership, and clients detect gaps.',
    'Persist at quorum before acknowledging; clients retry with a client message id so delivery is at-least-once on the wire and exactly-once to the user.',
    'Receipts are cumulative monotonic watermarks per (conversation, user), not per-message rows; they are low priority and the first thing to batch or shed.',
    'Offline delivery uses a per-device mailbox of pointers with its own sequence, enabling resumable sync, multi-device, and push wake-ups that carry no content.',
    'Store messages in a wide-column store partitioned by (conversation, sequence-range bucket) and clustered by sequence; send media through presigned uploads to object storage and a CDN, with only a reference and key in the message.',
    'Presence is ephemeral: heartbeats end at the gateway, last-seen is written on disconnect, and clients pull or subscribe only for contacts on screen.'
  ],
  interviewQuestions: [
    { q: 'How do you route a message to a recipient who is connected to a different server?', level: 'SDE-2', hint: 'Stateful sockets need a lookup.', answer: [
      'Gateways register device to gateway in a registry with a TTL when a connection is established.',
      'The chat service looks up the registry and forwards over an internal RPC (or pub/sub channel) to that gateway, which writes to the socket.',
      'If no entry or delivery fails, the message goes to the device mailbox and a push wakes the app.',
      'Stale entries expire by TTL; the offline path covers the gap.'
    ] },
    { q: 'How do you guarantee order of messages in a conversation, including a group with several concurrent senders?', level: 'SDE-2', hint: 'Per-conversation, not global.', answer: [
      'Route all sends of a conversation to one owner shard by consistent hashing on conv_id.',
      'The owner assigns a monotonically increasing seq, persisted as the clustering key with a conditional insert.',
      'Clients sort by seq and detect gaps; timestamps are display-only.',
      'On owner failover, the new owner starts from the highest seq persisted in the message store.'
    ] },
    { q: 'Design delivery and read receipts for groups of 500 people without writing millions of rows.', level: 'SDE-2', hint: 'Watermarks are monotonic.', answer: [
      'Store per (conversation, user) delivered_up_to and read_up_to seq, updated with max().',
      'Message state for a member derived by comparing seq to watermarks.',
      'Group delivered = min of member watermarks; show per-member details on demand.',
      'Batch receipts and treat them as lowest priority traffic.'
    ] },
    { q: 'Describe what happens when a user opens the app after being offline for a day.', level: 'SDE-2', hint: 'Cursor-based sync.', answer: [
      'Device connects, authenticates, sends its last mailbox_seq.',
      'Gateway streams mailbox entries after that cursor; the device fetches message bodies by (conv, seq) and acks cumulatively.',
      'Gap detection per conversation fills holes, and ack trims the mailbox.',
      'Reconnect uses jittered backoff and bounded sync work to avoid storms.'
    ] },
    { q: 'How does multi-device interact with end-to-end encryption?', level: 'SDE-3', hint: 'Each device has its own keys.', answer: [
      'Each device has its own identity key and prekeys; the server stores the public bundle per device.',
      'The sender encrypts one ciphertext per recipient device (and per own other devices) and the server routes each.',
      'A new device gets no history from the server; transfer is client-side encrypted or the device starts fresh.',
      'Groups use sender keys to avoid per-recipient encryption per message; keys must be rotated when a member is removed, or the removed member could still decrypt new messages.'
    ] }
  ],
  quiz: [
    { q: 'Your fleet has 200M concurrent sockets. What most directly determines the number of gateway servers?', options: ['Peak messages per second', 'Sockets per server given memory, file descriptors and CPU', 'Database write throughput', 'CDN bandwidth'], answer: 1, explain: 'A gateway only relays small frames, so message rate per server (a few hundred per second) is low. The binding limit is how many idle-ish long-lived connections one machine can hold, around 70,000 in our sizing.' },
    { q: 'Two users send messages to the same conversation at the same millisecond via different gateways. How do we get a single agreed order?', options: ['Compare the clients wall-clock timestamps', 'Let each recipient pick its own order', 'Use random UUIDs and sort alphabetically', 'Route both to the shard owning the conversation, which assigns increasing sequence numbers'], answer: 3, explain: 'Funnelling sends for one conversation through one owner gives a strict order with no distributed lock. Client clocks are unreliable and UUID order is meaningless.' },
    { q: 'The sender retries a send after a timeout, but the first attempt had actually succeeded. How do we avoid a duplicate message?', options: ['The server dedupes on the client-generated client_msg_id and returns the original ack', 'We cannot avoid it', 'The recipient deletes the older copy', 'Disable retries on the client'], answer: 0, explain: 'At-least-once on the wire becomes exactly-once to the user when the server treats client_msg_id as an idempotency key. Disabling retries loses messages on flaky networks.' },
    { q: 'Presence heartbeats arrive every 30 seconds from 200M clients. Where should they be handled?', options: ['Written to the primary database', 'Written to a Redis key per heartbeat', 'Absorbed by the gateway, writing only on connect, disconnect and rare lease renewals', 'Broadcast to every contact of the user'], answer: 2, explain: 'That is 6.7M events per second. The gateway already knows if the socket is alive. Writing every heartbeat anywhere central is both wasteful and unnecessary.' },
    { q: 'Why store receipts as per-conversation watermarks instead of a row per message and recipient?', options: ['Watermarks give exact timestamps for each read', 'Rows cannot be stored in Cassandra', 'Order is strictly sequential so a monotonic max-seq captures all messages, with far fewer writes and idempotent updates', 'It is required for end-to-end encryption'], answer: 2, explain: 'With gap-free per-conversation sequence numbers, "read up to 1040" implies every earlier message is read. That cuts write volume massively and tolerates duplicate or reordered receipts, since max is idempotent.' },
    { q: 'A 1,000-member group message arrives. What is the correct handling of members who are offline?', options: ['Drop it; they can fetch history later', 'Store once in the conversation partition and append a pointer to each offline device mailbox plus a push wake-up', 'Copy the full message into each offline member database partition', 'Retry the websocket send in a loop until they come online'], answer: 1, explain: 'One stored copy plus per-device pointers keeps storage proportional to messages, not to messages times members, and gives resumable sync. Busy retries waste gateway resources, and dropping breaks the delivery guarantee.' }
  ],
  flashcards: [
    { front: 'Why WebSockets (or MQTT) for chat?', back: 'Server push with low latency and no polling overhead; polling 200M clients every 5 s would cost 40M requests per second, nearly all empty.' },
    { front: 'Connection registry', back: 'Maps device_id to gateway_id and connection id with a TTL. Used to route a message to the gateway holding the recipient socket; stale entries fall back to the offline path.' },
    { front: 'Per-conversation sequence number', back: 'Server-assigned monotonically increasing seq owned by one shard per conversation; gives strict order, gap detection and cumulative acks.' },
    { front: 'Why not shard messages by user?', back: 'A message belongs to several users; sharding by user forces copies. Partition by conversation and keep small per-user pointers (mailbox, chat list).' },
    { front: 'Message partition key', back: '(conv_id, seq-range bucket) with clustering key seq. The bucket bounds partition size while keeping latest-N reads cheap.' },
    { front: 'Receipt watermark', back: 'delivered_up_to and read_up_to seq per (conversation, user), updated with max. Group delivered = minimum across members.' },
    { front: 'Mailbox', back: 'Per-device log of pointers to undelivered messages with its own sequence. Device sends its last cursor on reconnect and gets everything after it.' },
    { front: 'Why push notifications carry no content', back: 'Under E2EE the server cannot read messages and should not send plaintext via APNs/FCM; the device fetches and decrypts locally.' },
    { front: 'Sender keys in groups', back: 'Each member shares a symmetric chain key with the group once, so a group message is encrypted once instead of once per recipient.' },
    { front: 'Reconnect storm', back: 'Mass simultaneous reconnects after a gateway or region failure. Prevent with exponential backoff plus jitter, cheap cursor-based resume, and staggered drains for deploys.' }
  ],
  resources: [
    { title: '1 million is so 2011 (WhatsApp engineering)', url: 'https://blog.whatsapp.com/1-million-is-so-2011', type: 'article', author: 'WhatsApp', why: 'How many connections per server an Erlang stack handled, and what tuning mattered.', free: true },
    { title: 'How Discord Stores Trillions of Messages', url: 'https://discord.com/blog/how-discord-stores-trillions-of-messages', type: 'article', author: 'Discord engineering', why: 'Partitioning messages by channel and time bucket, hot partitions, and moving the store to a faster Cassandra-compatible engine.', free: true },
    { title: 'WhatsApp Encryption Overview (security whitepaper)', url: 'https://www.whatsapp.com/security/WhatsApp-Security-Whitepaper.pdf', type: 'paper', author: 'WhatsApp', why: 'How the Signal protocol is applied to 1:1 chats, groups, media and multi-device.', free: true },
    { title: 'The Double Ratchet Algorithm', url: 'https://signal.org/docs/specifications/doubleratchet/', type: 'docs', author: 'Signal', why: 'The specification behind forward secrecy and post-compromise security in E2EE messengers.', free: true },
    { title: 'The WebSocket Protocol (RFC 6455)', url: 'https://www.rfc-editor.org/rfc/rfc6455', type: 'docs', author: 'IETF', why: 'Handshake, framing, ping/pong and close semantics you rely on for gateways.', free: true }
  ],
  viz: ['estimation-calculator'],
  checked: "2026-12-13",
  sources: [
    { title: "WhatsApp Privacy Policy", url: "https://www.whatsapp.com/legal/privacy-policy", supports: "Delivered messages are deleted from servers; undelivered ones kept up to 30 days" },
    { title: "Meta Engineering: How WhatsApp enables multi-device capability", url: "https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/", supports: "Per-device identity keys, client fan-out, Sender Keys for groups, history transfer to new devices" },
    { title: "How Discord Stores Trillions of Messages", url: "https://discord.com/blog/how-discord-stores-trillions-of-messages", supports: "Move from Cassandra to ScyllaDB; partitioning by channel and time bucket" },
    { title: "WhatsApp blog: 1 million is so 2011", url: "https://blog.whatsapp.com/1-million-is-so-2011", supports: "Erlang on FreeBSD with over 2 million TCP connections on one server" },
    { title: "Facebook Engineering: Building Facebook Messenger", url: "https://engineering.fb.com/2011/08/12/android/building-facebook-messenger/", supports: "Messenger used MQTT for its mobile connection" },
    { title: "Apache Cassandra: CQL data manipulation", url: "https://cassandra.apache.org/doc/latest/cassandra/developing/cql/dml.html", supports: "IF NOT EXISTS uses Paxos at a real cost; per-write timestamps" },
    { title: "Signal: The Double Ratchet Algorithm", url: "https://signal.org/docs/specifications/doubleratchet/", supports: "Per-message keys, forward secrecy and break-in recovery" },
    { title: "Signal: The PQXDH Key Agreement Protocol", url: "https://signal.org/docs/specifications/pqxdh/", supports: "PQXDH extends X3DH with a post-quantum step" },
    { title: "Telegram FAQ", url: "https://telegram.org/faq", supports: "Cloud chats keep server-side history synced across devices and are not end-to-end encrypted" }
  ]
});
