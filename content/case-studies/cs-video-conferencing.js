SDH.addTopic({
  id: "cs-video-conferencing",
  track: "case-studies",
  kind: "case-study",
  title: "Design Zoom / Video Conferencing",
  subtitle: "Carry live audio and video between people on unreliable networks with under 200 ms of delay, for calls of two or ten thousand, without melting anyone's uplink or your servers.",
  level: 3,
  minutes: 55,
  importance: 1,
  tags: ["webrtc", "sfu", "stun-turn-ice", "simulcast", "real-time-media", "udp", "jitter-buffer", "geo-routing"],
  prereqs: ["realtime-comms", "tcp-udp", "load-balancing"],
  related: ["cdn", "multi-region-architecture", "timeouts-load-shedding", "stateless-vs-stateful", "dns", "cs-youtube-netflix", "cs-chat-system", "object-storage", "task-scheduling-workflows", "message-queues", "failure-detection", "security-fundamentals", "cs-metrics-monitoring", "capacity-planning"],
  summary: "A video conferencing system separates a signaling plane (who is in the room, how to connect) from a media plane (encrypted audio and video over UDP). Selective forwarding units relay streams without decoding them, clients adapt with simulcast and congestion control, losses are handled with NACK, FEC and jitter buffers, and large or geographically spread meetings cascade SFUs.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "You click a link and within a couple of seconds you can see and hear colleagues on three continents, someone on hotel Wi-Fi, and a 5,000 person all-hands. Conversation needs **low latency**: beyond roughly 150 ms of one-way delay people start talking over each other (the ITU-T G.114 guideline). That single constraint rules out most of what makes ordinary web systems easy: retrying over TCP, buffering seconds of data, processing in batches." },
        { t: "p", text: "We are designing the service behind Zoom, Google Meet or Microsoft Teams: joining a meeting, sending and receiving audio and video, screen sharing, chat, recording, and webinars with a small number of speakers and a huge audience. It is unlike [[cs-youtube-netflix]], which can buffer tens of seconds and cache at the edge; here media is live, per-recipient and latency-bound." },
        { t: "callout", kind: "interview", title: "Open with the two planes", text: "Say: 'I will split the system into a **signaling plane** that is ordinary web services (auth, rooms, who is here, exchanging connection details) and a **media plane** that is stateful, UDP based and latency sensitive. Almost all the interesting design is in the media plane.'" }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Create and join meetings by link; participant roster with mute and video state", "Signaling"],
          ["Functional", "Real-time audio, video and screen share for 1:1 up to about 100 interactive participants", "Core media"],
          ["Functional", "Webinar mode: a few presenters, up to 10,000 viewers", "Different fan-out regime"],
          ["Functional", "In-meeting chat and reactions", "Low-rate data, can use the signaling channel"],
          ["Functional", "Cloud recording", "Post-processing pipeline"],
          ["Non-functional", "End-to-end media latency under 200 ms within a region, under 300 ms across continents", "Conversational quality"],
          ["Non-functional", "Works behind NATs and corporate firewalls", "Otherwise calls fail to connect"],
          ["Non-functional", "Adapts to varying bandwidth and packet loss per participant", "One weak link must not ruin others"],
          ["Non-functional", "5 million concurrent participants at peak", "Sizing"],
          ["Non-functional", "Encrypted media in transit; high availability with fast reconnect", "Trust"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Codec internals (we pick Opus for audio and VP8/VP9/H.264/AV1 for video).",
          "Virtual backgrounds and other on-device media effects.",
          "Telephone dial-in gateways and calendar integration.",
          "End-to-end encryption design beyond a short note."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "How large can an interactive meeting be, and do we need everyone visible at once?",
          "Are webinars truly live interactive, or is a few seconds of delay acceptable for viewers? (Changes the whole delivery path.)",
          "Is recording a single composite video or separate tracks?",
          "Do we need end-to-end encryption? (Conflicts with server-side recording and transcription.)",
          "Which clients: browsers (WebRTC), native apps, rooms hardware?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: peak **5 million concurrent participants**, average meeting size **5**; each participant sends three simulcast video layers (720p at **1.5 Mbps**, 360p at **500 kbps**, 180p at **150 kbps**) plus **50 kbps** of audio; each receives one active speaker at 720p, three thumbnails at 180p and up to three audio streams; an SFU server sustains **10 Gbps** of egress; about **15%** of connections need a TURN relay; **10%** of meetings are recorded at **1.5 Mbps** composite; a signaling server holds **100,000** WebSocket connections." },
        { t: "calc", title: "Conferencing: bandwidth, servers, relay, recording", lines: [
          { label: "Concurrent meetings", expr: "5e6 / 5", result: "1 million" },
          { label: "Uplink per participant (simulcast plus audio)", expr: "1.5 + 0.5 + 0.15 + 0.05", result: "2.2 Mbps" },
          { label: "Downlink per participant", expr: "1.5 + 3 x 0.15 + 3 x 0.05", result: "2.1 Mbps" },
          { label: "SFU ingress total", expr: "5e6 x 2.2 Mbps", result: "11 Tbps" },
          { label: "SFU egress total", expr: "5e6 x 2.1 Mbps", result: "10.5 Tbps" },
          { label: "SFU servers by egress", expr: "10.5 Tbps / 10 Gbps", result: "1,050 servers; with 2x headroom about 2,100" },
          { label: "Same meeting as full mesh (5 people) uplink", expr: "4 peers x 1.5 Mbps", result: "6 Mbps per person, against 2.2 with an SFU" },
          { label: "Full mesh at 25 people", expr: "24 peers x 1.5 Mbps", result: "36 Mbps uplink, unusable" },
          { label: "Gallery of 49 tiles at 180p", expr: "49 x 0.15 Mbps", result: "7.4 Mbps downlink, so cap tiles and use smaller layers" },
          { label: "TURN relayed traffic (egress share)", expr: "15% x 10.5 Tbps", result: "~1.6 Tbps relayed" },
          { label: "Concurrent recordings", expr: "1e6 meetings x 10%", result: "100,000" },
          { label: "Recording write rate", expr: "1e5 x 1.5 Mbps", result: "150 Gbps = 18.75 GB/s" },
          { label: "Storage per recorded meeting hour", expr: "1.5 Mbps x 3,600 s / 8", result: "675 MB" },
          { label: "Signaling servers", expr: "5e6 / 1e5", result: "50 (deploy more for redundancy and regions)" }
        ], note: "Bandwidth dominates everything: about 21 Tbps in and out of the SFU fleet. Signaling is tiny in comparison. These are planning assumptions; real clients send fewer layers when bandwidth or the layout does not need them, which cuts egress a lot." },
        { t: "viz", id: "estimation-calculator", caption: "Change meeting size and layer bitrates to see egress scale." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**The server must not transcode every stream**: forwarding costs little CPU; decoding and encoding 5 million streams would cost millions of cores.",
          "**Uplink is precious on the client**, so each client sends once to a server, not once per peer.",
          "**Egress depends on what each receiver displays**, so the server must choose layers per receiver.",
          "**Media servers are stateful and regional**, placed near users; signaling is stateless-ish web infrastructure.",
          "**Bandwidth is the bill**, so efficient codecs and dropping unseen video matter commercially."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "h", text: "Meeting management (HTTPS)" },
        { t: "code", lang: "json", code: `POST /v1/meetings        { "title": "standup", "scheduled_at": "...", "settings": {"waiting_room": true, "record": false} }
201 { "meeting_id": "m_83k1", "join_url": "https://meet.example/j/83k1", "passcode": "4821" }

POST /v1/meetings/m_83k1/join     Authorization: Bearer <user or guest token>
200 {
  "signaling_url": "wss://sig-ap-south.example/ws",
  "join_token": "eyJ...",                    // short lived, scoped to this meeting and role
  "sfu": "sfu-blr-14.example",               // chosen by geo and load
  "ice_servers": [
    { "urls": "stun:stun.example:3478" },
    { "urls": ["turn:turn.example:3478?transport=udp", "turns:turn.example:443?transport=tcp"],
      "username": "1760000600:u123", "credential": "hmac..." }   // time-limited
  ]
}`, caption: "Join returns everything needed to connect: where to signal, which media server, and temporary TURN credentials." },
        { t: "h", text: "Signaling (WebSocket messages)" },
        { t: "code", lang: "json", code: `// client -> server
{ "type": "join", "token": "eyJ..." }
{ "type": "offer", "sdp": "v=0..." }             // media capabilities (codecs, simulcast layers, DTLS fingerprint)
{ "type": "ice", "candidate": "candidate:... udp ... typ srflx" }
{ "type": "mute", "audio": true }
{ "type": "layout", "visible": ["p7","p9","p12"], "pinned": "p7" }   // drives which layers to forward
// server -> client
{ "type": "answer", "sdp": "v=0..." }
{ "type": "participant", "event": "joined", "id": "p13", "name": "Asha" }
{ "type": "active_speaker", "id": "p7" }
{ "type": "migrate", "sfu": "sfu-blr-02" }        // drain or failover: reconnect media` },
        { t: "list", ordered: false, items: [
          "**Signaling is transport for metadata only.** The media goes over separate UDP flows (RTP inside SRTP); WebRTC deliberately does not define signaling, so we design it ([[realtime-comms]]).",
          "**Idempotency and reconnect**: join tokens are reusable for a short window; a reconnecting client resumes with the same participant id so others do not see a leave and join.",
          "**Auth**: host controls (mute others, remove, lock meeting) are role claims checked on the server, never trusted from the client."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "Durable data is small. Live session state is larger, short-lived, and must be fast." },
        { t: "table", head: ["Data", "Store", "Keys", "Notes"], rows: [
          ["Users, meetings, schedules, settings", "Relational DB", "`meeting_id`, `host_id`", "Low volume, transactional"],
          ["Live room state: participants, roles, mute, chosen SFU", "In-memory store (Redis) with TTL", "`room:{id}`", "Rebuildable from client reconnects"],
          ["Room to SFU assignment and server load", "Coordination store", "`room:{id}:sfu`", "Sticky for the meeting; changed on failover"],
          ["Chat messages", "Append-only store", "`(meeting_id, seq)`", "Kept if recording or policy requires"],
          ["Recordings and transcripts", "Object storage plus metadata row", "`recording_id`", "Large, immutable ([[object-storage]])"],
          ["Quality telemetry (RTT, loss, jitter, bitrate)", "Time-series DB", "`(meeting, participant, ts)`", "Debug and capacity planning ([[cs-metrics-monitoring]])"]
        ], caption: "State placement by volatility." },
        { t: "p", text: "**The media server keeps the hot state in memory**: for every participant, the transport (ICE and DTLS context), the incoming streams and their layers, subscriptions, and per-receiver bandwidth estimates. It is soft state: if the SFU dies, clients reconnect and rebuild it, which is why we do not replicate media state." },
        { t: "p", text: "**Partitioning** is by `meeting_id`: a meeting lives on one SFU (or a small cascade), and the assignment is recorded so all participants find the same one. Unlike a database shard you cannot move a meeting invisibly; you move it by asking clients to reconnect." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: peer to peer for two", text: "Two browsers exchange offers via a signaling server and send media directly. Free for us, fine for one-to-one." },
          { title: "Version 1: add NAT traversal", text: "Many peers are behind NATs, so add STUN to discover public addresses and TURN to relay when direct paths fail." },
          { title: "Version 2: an SFU for groups", text: "Each client sends one (simulcast) stream to a server that forwards it to the others, fixing the mesh uplink problem." },
          { title: "Version 3: adaptation", text: "Simulcast layers, bandwidth estimation and loss recovery so every receiver gets what their network can carry." },
          { title: "Version 4: many regions", text: "Place SFUs near users and cascade them for global meetings." },
          { title: "Version 5: webinars and recording", text: "Distribute to large audiences via a relay tree or CDN, and record via a bot participant feeding a transcoding pipeline." }
        ] },
        { t: "diagram", dir: "LR", caption: "Signaling and media planes are separate. Media flows over UDP to the SFU nearest each participant.", nodes: [
          { id: "c", label: "Clients", kind: "client", sub: "WebRTC" },
          { id: "api", label: "Meeting API", kind: "service", sub: "auth, create, join" },
          { id: "sig", label: "Signaling servers", kind: "gateway", sub: "WebSocket" },
          { id: "rs", label: "Room state", kind: "cache", sub: "Redis" },
          { id: "al", label: "Media allocator", kind: "service", sub: "geo plus load" },
          { id: "stun", label: "STUN / TURN", kind: "external", sub: "NAT traversal" },
          { id: "sfu1", label: "SFU (region A)", kind: "worker", sub: "forwards packets" },
          { id: "sfu2", label: "SFU (region B)", kind: "worker", sub: "cascaded" },
          { id: "rec", label: "Recorder", kind: "worker", sub: "joins as a receiver" },
          { id: "os", label: "Object storage", kind: "storage" }
        ], edges: [
          { from: "c", to: "api", label: "join (HTTPS)" },
          { from: "c", to: "sig", label: "signaling (WSS)", bidir: true },
          { from: "sig", to: "rs", label: "roster" },
          { from: "api", to: "al", label: "pick SFU" },
          { from: "c", to: "stun", label: "ICE checks, relay" },
          { from: "c", to: "sfu1", label: "SRTP over UDP", bidir: true },
          { from: "sfu1", to: "sfu2", label: "forward across regions", bidir: true },
          { from: "sig", to: "sfu1", label: "control", dashed: true },
          { from: "sfu1", to: "rec", label: "streams" },
          { from: "rec", to: "os", label: "upload" }
        ] },
        { t: "h", text: "Core flow 1: joining a meeting" },
        { t: "sequence", caption: "Signaling, ICE, then encrypted media.", actors: [{ id: "c", label: "Client" }, { id: "a", label: "API" }, { id: "s", label: "Signaling" }, { id: "t", label: "STUN/TURN" }, { id: "f", label: "SFU" }], steps: [
          { from: "c", to: "a", text: "POST /join" },
          { from: "a", to: "c", text: "join token, signaling URL, SFU, ICE servers", dashed: true },
          { from: "c", to: "s", text: "WebSocket connect, join" },
          { from: "c", to: "t", text: "STUN binding request", note: "Learns its public IP:port (server-reflexive candidate)" },
          { from: "c", to: "s", text: "SDP offer and ICE candidates" },
          { from: "s", to: "f", text: "Allocate transport for participant" },
          { from: "f", to: "c", text: "SDP answer and SFU candidates (via signaling)", dashed: true },
          { from: "c", to: "f", text: "ICE connectivity checks; choose best pair", note: "Direct UDP first; TURN relay (UDP, then TCP/TLS 443) if blocked" },
          { from: "c", to: "f", text: "DTLS handshake, derive SRTP keys" },
          { from: "c", to: "f", text: "Send audio and video (RTP)", note: "First frames within a couple of seconds" },
          { from: "f", to: "c", text: "Forward other participants' streams", dashed: true }
        ] },
        { t: "h", text: "Core flow 2: one participant's network degrades" },
        { t: "sequence", caption: "The SFU adapts per receiver; senders and other receivers are unaffected.", actors: [{ id: "a", label: "Sender A" }, { id: "f", label: "SFU" }, { id: "b", label: "Receiver B" }, { id: "c", label: "Receiver C" }], steps: [
          { from: "a", to: "f", text: "Simulcast: 720p, 360p, 180p" },
          { from: "f", to: "b", text: "Forward 720p" },
          { from: "f", to: "c", text: "Forward 720p" },
          { from: "c", to: "f", text: "Feedback: loss rising, delay growing", note: "RTCP reports and transport-wide congestion control" },
          { from: "f", to: "c", text: "Switch to 180p at the next keyframe", dashed: true },
          { from: "f", to: "a", text: "Request keyframe (PLI/FIR) for the 180p layer", note: "Switching layers needs a decodable starting point" },
          { from: "f", to: "b", text: "Keep forwarding 720p", note: "B is unaffected" }
        ] },
        { t: "p", text: "**Narrative.** The API authenticates and chooses infrastructure; signaling negotiates the session; ICE finds a path through NATs; the media plane then flows continuously and independently of signaling. If signaling blips, media keeps playing. The SFU never decodes video: it reads packet headers, decides which packets each receiver needs, and re-encrypts and forwards them." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: topology and NAT traversal (P2P, SFU, MCU)",
      blocks: [
        { t: "h", text: "Mesh, SFU or MCU" },
        { t: "compare", title: "The three architectures", items: [
          { name: "P2P mesh", pros: ["No media servers or server bandwidth; lowest latency for two; end-to-end encryption is natural"], cons: ["Each client sends N-1 copies: uplink and CPU grow with N (36 Mbps at 25 people)", "No central place to record or adapt"], useWhen: "1:1 calls, maybe 3-4 people." },
          { name: "SFU (selective forwarding unit)", pros: ["Client sends once; server forwards packets without transcoding, so cheap CPU (a core can forward hundreds to thousands of streams, depending on bitrate and encryption)", "Per-receiver quality choice through simulcast or SVC", "Low added latency (a few ms)"], cons: ["Downlink grows with the number of streams shown", "Server sees packets; end-to-end encryption needs extra frame-level encryption", "Requires clients to send layers"], useWhen: "Group meetings. Our choice." },
          { name: "MCU (multipoint control unit)", pros: ["Each client receives one composed stream: tiny downlink and client CPU", "Works with weak or legacy devices"], cons: ["Server decodes, composes and re-encodes: about a core per stream, hugely more expensive", "Adds latency (decode plus encode, hundreds of ms in the worst case)", "Everyone gets the same layout"], useWhen: "Legacy endpoints, telephony interop, or composite recording." }
        ] },
        { t: "p", text: "**Why the SFU wins for groups.** It puts the expensive work where it is cheap (each client encodes once, at its own capability) and keeps the server's job to copying packets. The numbers: our 5 million participants need on the order of 2,000 SFU servers, while an MCU would need compositing and encoding for millions of streams. The one cost, more downlink than an MCU, is managed by sending small layers for thumbnails and only forwarding what is on screen." },
        { t: "p", text: "A good hybrid: start P2P for a 1:1 call and **promote to the SFU** when a third person joins (or keep 1:1 on the SFU for recording and consistency)." },
        { t: "h", text: "NAT traversal: STUN, TURN, ICE" },
        { t: "list", ordered: false, items: [
          "**NAT** hides many devices behind one public address, so a peer does not know its reachable address and unsolicited packets are dropped.",
          "**STUN** (RFC 8489): a client asks a public server 'what address do you see me as?'. Cheap: one tiny request. Works for many NAT types.",
          "**TURN** (RFC 8656): when direct traffic is impossible (symmetric NATs, UDP blocked), a relay forwards all media. It costs real bandwidth, so it is the fallback, ideally with `turns` over TCP/TLS 443 to get through strict firewalls, at higher latency.",
          "**ICE** (RFC 8445): gathers candidates (host, server-reflexive from STUN, relayed from TURN), pairs them with the remote's, tests each with connectivity checks, and picks the best working pair. It also supports restarts when a device switches from Wi-Fi to mobile data."
        ] },
        { t: "p", text: "With an SFU there is a shortcut: the SFU has a public address, so clients usually connect directly without TURN; TURN is needed only where UDP or the SFU ports are blocked. Credentials for TURN are short-lived HMAC tokens, or the relay becomes a free open proxy ([[security-fundamentals]])." },
        { t: "h", text: "Why UDP and not TCP" },
        { t: "p", text: "TCP guarantees order by retransmitting, which means a lost packet stalls everything behind it (head-of-line blocking) and congestion control cuts the rate sharply. For live media, a packet that arrives 500 ms late is worthless: better to conceal it and move on. RTP over UDP lets the application decide what to retransmit ([[tcp-udp]])." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: adapting to bad networks",
      blocks: [
        { t: "h", text: "Simulcast and SVC" },
        { t: "compare", title: "Giving receivers different quality", items: [
          { name: "Simulcast", pros: ["Sender encodes 2-3 independent versions (180p, 360p, 720p); SFU picks one per receiver", "Widely supported (VP8, H.264)"], cons: ["Uplink is the sum of layers (2.15 Mbps video in our numbers); switching needs a keyframe"], useWhen: "Default." },
          { name: "SVC (scalable video coding)", pros: ["One layered stream: base plus enhancement layers; SFU drops layers without a keyframe", "Better efficiency than simulcast, smoother switching"], cons: ["Needs codec support (VP9, AV1) and more encode complexity"], useWhen: "Modern clients." },
          { name: "Server-side transcoding", pros: ["Any quality for any receiver"], cons: ["CPU cost and delay"], useWhen: "Rarely; only for special outputs such as recording or legacy devices." }
        ] },
        { t: "p", text: "The server also uses the **layout**: a participant not on screen gets no video at all, thumbnails get the smallest layer, the pinned or active speaker gets the highest. Audio is forwarded for the loudest few speakers (selected from audio-level header extensions), which caps fan-out in large rooms." },
        { t: "h", text: "Bandwidth estimation and congestion control" },
        { t: "p", text: "Each receiver's link to the SFU has its own capacity. The SFU (or the receiver) estimates it from **one-way delay trends and loss**: if packets start queuing (delay grows) before loss appears, the estimator backs off early. WebRTC's Google Congestion Control, using transport-wide sequence numbers and feedback (transport-cc), is the standard example. The SFU allocates the estimate across streams: audio first, screen share and the active speaker next, then thumbnails. The sender is also told its own uplink estimate so it drops high layers before the network drops them randomly." },
        { t: "h", text: "Loss recovery" },
        { t: "compare", title: "NACK, FEC and concealment", items: [
          { name: "NACK plus retransmission (RTCP feedback, RFC 4585)", pros: ["Spends bandwidth only when loss occurs; the SFU keeps a short packet cache and answers itself"], cons: ["Costs a round trip: useless if RTT approaches the jitter buffer delay"], useWhen: "Low-RTT links." },
          { name: "FEC (forward error correction)", pros: ["Redundancy recovers loss with no round trip; good on high-RTT links"], cons: ["Constant overhead even when the link is clean; burst loss can defeat it"], useWhen: "Audio (Opus has in-band FEC) and lossy paths, with adaptive strength." },
          { name: "Concealment (PLC) and keyframe requests", pros: ["Audio concealment hides short gaps; a PLI asks for a fresh video keyframe when the picture is corrupt"], cons: ["Keyframes are large and can worsen congestion"], useWhen: "Last resort." }
        ] },
        { t: "h", text: "Jitter buffer" },
        { t: "p", text: "Packets arrive with uneven spacing (jitter). The receiver holds them briefly and plays them at a steady pace. A **bigger buffer** hides more jitter but adds delay; so it is adaptive, growing when arrivals get erratic and shrinking when calm. It also reorders packets and decides when to give up on a missing one. Audio and video buffers are aligned to keep lips in sync using RTP timestamps and RTCP sender reports." },
        { t: "code", lang: "text", code: `Latency budget, one direction (illustrative, same region):
capture and encode    ~ 20-30 ms
send pacing + uplink  ~ 15 ms
to SFU                ~ 10 ms
SFU forwarding        ~ 1-5 ms
to receiver           ~ 20 ms
jitter buffer         ~ 30-60 ms
decode and render     ~ 15 ms
total                 ~ 110-160 ms     (cross-continent: add 70-150 ms of propagation)`, caption: "The jitter buffer and encode pipeline are the big tunables; physics sets the floor across continents." },
        { t: "callout", kind: "tip", title: "Audio is sacred", text: "Users tolerate frozen video far better than broken audio. Under pressure, drop video layers, then video entirely, and protect audio with FEC and priority. State this priority order explicitly." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: regions, big rooms, webinars and recording",
      blocks: [
        { t: "h", text: "Picking and scaling SFUs" },
        { t: "p", text: "The allocator chooses an SFU by **proximity and load**: geo-DNS or anycast gets the client to a region, then the allocator picks a server with spare egress and CPU ([[load-balancing]], [[dns]]). A room is pinned to it; load balancing happens when rooms are created, not per packet. To drain a server for deployment, new rooms go elsewhere and existing rooms get a migrate message and reconnect." },
        { t: "h", text: "Cascaded SFUs" },
        { t: "p", text: "A meeting with people in India, Germany and the US on one SFU in the US forces Indian users to send packets across the ocean twice. **Cascading** gives each region its own SFU: participants connect locally, and each SFU forwards one copy of each needed stream to the others over the provider's backbone." },
        { t: "compare", title: "Single SFU versus cascade", items: [
          { name: "Single SFU for the whole room", pros: ["Simple; no inter-server protocol"], cons: ["Long last mile for distant users, poorer loss recovery, one server limits size"], useWhen: "Small local meetings (most of them)." },
          { name: "Cascade (mesh or tree of SFUs)", pros: ["Short client-to-server paths; inter-region traffic sent once per stream; scales room size across servers"], cons: ["Extra hop and latency between SFUs; subscription state must be propagated; more failure modes"], useWhen: "Large or geographically spread meetings." }
        ] },
        { t: "h", text: "Webinars: 10,000 viewers" },
        { t: "p", text: "A presenter's 2 Mbps to 10,000 viewers is 20 Gbps: more than one server comfortably serves. Two options." },
        { t: "compare", title: "Delivering to a big audience", items: [
          { name: "Relay tree of SFUs (WebRTC all the way)", pros: ["Sub-second latency; viewers can be promoted to speak instantly"], cons: ["Many servers holding stateful connections; higher cost per viewer"], useWhen: "Interactive town halls, Q&A, auctions." },
          { name: "Transcode to HLS/DASH and serve through a [[cdn]]", pros: ["Very cheap fan-out, cacheable segments, unlimited scale"], cons: ["Seconds of delay (low-latency HLS still a few seconds); viewers cannot talk without switching transports"], useWhen: "Broadcast-like webinars where delay is fine." }
        ] },
        { t: "p", text: "Say the trade plainly: **interactivity costs money**. A common design is SFU for the panel and the promoted speakers, plus CDN delivery for the passive audience." },
        { t: "h", text: "Recording" },
        { t: "p", text: "A **recorder** joins the room as a hidden receiver (or the SFU copies the RTP streams to it). Options: record separate tracks (cheap, high quality, compose later) or compose live into one video (one file immediately, CPU heavy)." },
        { t: "steps", items: [
          { title: "Capture", text: "Recorder writes encoded tracks with timestamps to local disk in small chunks, uploading chunks to object storage as it goes so a crash loses seconds." },
          { title: "Finalise", text: "When the meeting ends, a queue triggers a processing job ([[task-scheduling-workflows]], [[message-queues]])." },
          { title: "Compose and transcode", text: "Align tracks using timestamps, render the layout, encode to MP4 and adaptive renditions; generate transcripts." },
          { title: "Publish", text: "Store output, write metadata, notify the host, apply retention and access controls." }
        ] },
        { t: "p", text: "**End-to-end encryption.** WebRTC media is encrypted hop by hop (DTLS-SRTP): each hop terminates at the SFU, which holds the keys and so can read the media payload as well as the RTP headers (plain SRTP leaves headers unencrypted anyway). True E2EE encrypts the media frames with a key the server never has (frame-level encryption through insertable streams or SFrame), leaving headers readable for routing. The price: no server-side recording, transcription or MCU composition, and key distribution when people join and leave." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Bottleneck", "Cause", "Mitigation"], rows: [
          ["SFU egress", "Big rooms, high layers", "Layout-aware subscription, cap visible video, simulcast/SVC, last-N speakers, cascade"],
          ["SFU CPU", "Packet rate and encryption per receiver", "Scale out; hardware crypto; limit streams per server"],
          ["TURN bandwidth", "Firewalled enterprise users", "Regional relays, prefer UDP, TCP/443 fallback only when needed, capacity alarms"],
          ["Signaling connections", "Mass joins at the top of the hour", "Stateless gateways, horizontal scale, jittered reconnect"],
          ["Room state store", "Large rooms, frequent mute and hand-raise updates", "Batch and coalesce updates, send diffs, paginate rosters for big webinars"],
          ["Join storms", "A 10,000 person event starting at 10:00", "Admission control, waiting room, pre-provision SFUs from the schedule, ramp joins over seconds"],
          ["Recording compute", "Many meetings ending together", "Queue with priorities, autoscale transcoders, spot capacity"],
          ["SFU server failure", "Hardware or process crash", "Clients detect silence, get a new SFU from signaling, ICE restart within seconds; media state is soft"],
          ["Region outage", "Data centre loss", "Anycast and allocator route to the next region; meetings reconnect"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (50M concurrent):** bandwidth cost dominates: peer with ISPs, deploy SFUs in many more points of presence, use more efficient codecs (AV1) where devices allow, and keep cascading over your own backbone. **100x** would mean media edge at ISP scale, like a [[cdn]] footprint for real-time traffic. Signaling and state scale horizontally by meeting id without new ideas." },
        { t: "h", text: "Quality monitoring" },
        { t: "p", text: "Collect per-participant RTT, loss, jitter, freeze count, bitrate and join success time from clients and SFUs. Alert on join failure rate (the most user-visible failure), ICE failure rate by network type, and a rising fraction of relayed or TCP connections, which signals a broken UDP path ([[observability]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why"], rows: [
          ["Media topology", "SFU (P2P for 1:1)", "Mesh or MCU", "Mesh uplink grows with N; MCU CPU and latency"],
          ["Transport", "UDP with SRTP, TCP/443 relay as fallback", "TCP or WebSocket media", "Head-of-line blocking and congestion behaviour hurt live media"],
          ["Quality adaptation", "Simulcast, SVC where supported", "Transcoding per receiver", "Cost and delay"],
          ["Meeting placement", "Pinned SFU per room, cascade when wide", "Any SFU per packet", "Media is stateful; per-packet balancing is impossible"],
          ["Webinar delivery", "SFU tree for interactive, CDN HLS for passive", "Everything over WebRTC", "Cost versus latency"],
          ["Signaling", "WebSocket", "Polling or SIP", "Bidirectional, simple, firewall friendly; SIP for telephony interop"],
          ["Recording", "Server-side track capture plus post-compose", "Client-side recording", "Reliable regardless of client; needs server access to media"],
          ["Build vs buy", "Open SFUs (mediasoup, Janus, LiveKit, Jitsi) or a CPaaS", "Write an SFU from scratch", "Real-time media engineering is subtle; buy first"]
        ] },
        { t: "p", text: "Commercial products broadly follow the same idea: server-side media routers that forward layered streams without recomposing them. In an interview, describe the SFU, adaptive layers and geographic placement; the brand-specific protocol details are not the point." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. Why can't we just use HLS like YouTube Live?" },
        { t: "p", text: "Segmented HTTP streaming buffers seconds of video for smoothness, which is incompatible with conversation. It is fine for passive audiences where delay does not matter. For interactive meetings you need RTP-style delivery with tiny buffers." },
        { t: "h", text: "2. A user's video freezes but audio is fine. What happens?" },
        { t: "p", text: "Likely their downlink or the sender's uplink for video is constrained. The congestion controller lowers video layers and bitrate, keeps audio; if keyframes are lost, the receiver sends a PLI and the SFU asks the sender for a new one (or answers from its packet cache with NACK). Surface 'poor network' in the UI." },
        { t: "h", text: "3. How do you handle 1,000 participants who all want to see each other?" },
        { t: "p", text: "Nobody can display 1,000 videos. Paginate the gallery (25-49 tiles), subscribe only to visible streams at tiny resolution, forward audio for the loudest three or so, and cascade SFUs. Server cost is proportional to subscribed streams, not participants squared." },
        { t: "h", text: "4. What happens if the SFU crashes mid-meeting?" },
        { t: "p", text: "Clients detect missing media and ICE connectivity, the signaling server (which tracks SFU health) assigns a new SFU and sends the new details, clients perform ICE restart and resubscribe. Expect a few seconds of interruption; the meeting id and roster survive because signaling state is separate." },
        { t: "h", text: "5. How would screen sharing differ from camera video?" },
        { t: "p", text: "Screen content is mostly static text with sharp edges: favour resolution and legibility over frame rate (for example 5-15 fps, higher resolution, content-tuned encoder settings), give it priority over camera layers, and request keyframes sparingly since frames are large." },
        { t: "h", text: "6. How do you secure meetings against uninvited joiners?" },
        { t: "p", text: "Unguessable ids plus passcodes, short-lived scoped join tokens, waiting rooms, host lock and remove, rate limiting on join attempts, and authenticated users where the tenant requires it. Verify roles on the server for every privileged action ([[authn-authz]])." },
        { t: "h", text: "7. How do you keep audio and video in sync?" },
        { t: "p", text: "RTP timestamps plus RTCP sender reports map each stream's clock to wall-clock time; the receiver delays whichever stream is ahead by adjusting its jitter buffer so lips match. Keep the SFU from reordering the relationship between a participant's streams." },
        { t: "h", text: "8. How do you decide where to place media servers?" },
        { t: "p", text: "Where users are and where bandwidth is cheap: measure RTT from client populations (probes at join time), put SFUs in major regions first, and add points of presence where p95 RTT exceeds your budget. Let the allocator use measured latency, not just geography ([[multi-region-architecture]])." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["WebSocket for signaling, WebRTC for media", "Mentions STUN and TURN", "Says 'use an SFU'"], cons: ["Cannot say why SFU over MCU or mesh with numbers", "No adaptation story for bad networks", "Webinar treated the same as a meeting", "Recording ignored"], useWhen: "Pass for a generalist." },
          { name: "Strong answer", pros: ["Splits signaling and media planes clearly", "Quantifies bandwidth: about 2 Mbps up and down per participant, 10 Tbps egress, and mesh explosion", "ICE with STUN/TURN and why UDP", "SFU with simulcast or SVC, per-receiver estimation, NACK and FEC, jitter buffer", "Geo placement and cascading, webinar via CDN or relay tree, recording pipeline", "Audio-first degradation, failure and reconnect behaviour, E2EE trade-off"], cons: [], useWhen: "Strong hire." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Sending media over HTTP or TCP by default.",
          "Mesh for large meetings, or MCU with no cost awareness.",
          "Load-balancing individual packets across media servers.",
          "No plan for NAT or firewall traversal.",
          "Ignoring bandwidth as the dominant cost."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Signaling over WebSocket handles rooms, roster and SDP/ICE exchange; media goes over UDP SRTP to a selective forwarding unit, with STUN and TURN for NAT traversal. Each client sends simulcast layers once; the SFU forwards per receiver based on layout and estimated bandwidth, with NACK, FEC and adaptive jitter buffers handling loss, audio first. Rooms are pinned to a regional SFU chosen by latency and load, cascading across regions for global meetings. Webinars use an SFU for speakers and CDN delivery for the passive audience, and a recorder pulls streams into object storage for offline composition. Sizing: 5M concurrent is about 10 Tbps egress, so bandwidth, not CPU, is the design driver.'" }
      ]
    }
  ],
  takeaways: [
    "Separate the signaling plane (ordinary stateless web services) from the media plane (stateful, UDP, latency bound).",
    "Full mesh uplink grows with the number of peers; MCUs cost decode and encode per stream; SFUs forward packets and are the default for groups.",
    "ICE with STUN discovers paths and TURN relays when direct connectivity fails.",
    "Simulcast or SVC lets one sender serve receivers with very different bandwidth, and layout decides which streams to forward at all.",
    "Loss handling combines NACK retransmission, FEC, concealment and an adaptive jitter buffer; audio is protected first.",
    "Pin rooms to regional SFUs and cascade across regions; serve huge passive audiences via CDN, interactive ones via relay trees.",
    "Bandwidth is the cost driver (about 10 Tbps egress at 5M concurrent), so never send what the receiver will not display.",
    "Media state is soft: on SFU failure, reassign and reconnect instead of replicating."
  ],
  interviewQuestions: [
    { q: "Compare mesh, SFU and MCU for a 10-person meeting.", level: "SDE-2", hint: "Uplink, server CPU, latency.", answer: ["Mesh: each sends 9 copies (13.5 Mbps at 1.5 Mbps), no server cost, poor on weak uplinks.", "MCU: one stream each way for clients but server decodes and encodes all, expensive and adds delay.", "SFU: each sends once (with simulcast), server forwards; downlink is managed with small layers; the usual choice."] },
    { q: "How does a call connect when both users are behind NATs?", level: "SDE-2", hint: "ICE candidates.", answer: ["Gather host, STUN-reflexive and TURN relay candidates and exchange them via signaling.", "ICE runs connectivity checks on candidate pairs and picks the best working one, preferring direct.", "If UDP is blocked, relay through TURN over TCP/TLS on 443."] },
    { q: "A receiver on a weak link drags down the meeting. How do you prevent that?", level: "SDE-2", hint: "Per-receiver adaptation at the SFU.", answer: ["Senders provide simulcast or SVC layers, so the SFU forwards a lower layer just to that receiver.", "Congestion control estimates each downlink; the SFU allocates audio first, then video.", "The sender does not reduce quality for everyone; only its own uplink limits do."] },
    { q: "How would you record a meeting reliably?", level: "SDE-2", hint: "Separate recorder, chunked upload, async compose.", answer: ["A recorder receives the streams from the SFU and writes timestamped tracks, uploading chunks as it goes.", "After the meeting a queued job composes and transcodes, writes to object storage with metadata.", "E2EE would prevent this, so recording requires server access to keys or client-side recording."] }
  ],
  quiz: [
    { q: "A 20-person meeting uses full mesh at 1.5 Mbps per video stream. What is each participant's upload?", options: ["1.5 Mbps", "28.5 Mbps", "30 Mbps", "570 Mbps"], answer: 1, explain: "Each sends to the other 19 peers: 19 x 1.5 = 28.5 Mbps, beyond most home uplinks. 30 Mbps would count sending to yourself, and 570 Mbps is the aggregate over everyone." },
    { q: "Why does an SFU use far less CPU than an MCU?", options: ["It compresses video better", "It uses TCP", "It only supports audio", "It forwards encrypted RTP packets based on headers and does not decode and re-encode video"], answer: 3, explain: "An SFU's work is packet routing and re-encryption, while an MCU must decode every input, compose a frame and encode outputs, which is extremely CPU heavy and adds delay." },
    { q: "Why is media sent over UDP rather than TCP?", options: ["TCP retransmissions block later data, adding delay that makes late packets useless for live media", "UDP is encrypted by default", "UDP guarantees delivery order", "TCP cannot traverse NAT"], answer: 0, explain: "Live media prefers losing a packet to waiting for it. TCP's ordering and retransmission create head-of-line blocking. UDP gives no guarantees and no built-in encryption; SRTP adds security." },
    { q: "The SFU must switch a receiver from 720p to 180p under simulcast. Why might it send a keyframe request to the sender?", options: ["To renegotiate SDP", "To increase the frame rate", "Because the decoder can only start decoding the new layer at a keyframe", "To refresh the TURN credential"], answer: 2, explain: "Video frames depend on earlier ones. Without a keyframe on the new layer the receiver cannot decode it. SVC layer drops avoid most of this need." },
    { q: "A 10,000-viewer webinar has one presenter and no audience interaction; a 10 second delay is acceptable. Which design is cheapest?", options: ["10,000 WebRTC connections to one SFU", "Transcode to HLS/DASH and serve through a CDN", "P2P mesh among viewers", "An MCU for each viewer"], answer: 1, explain: "Cacheable segments on a CDN scale almost freely when seconds of delay are fine. One SFU cannot serve 20 Gbps comfortably, and mesh or per-viewer MCUs are impractical." },
    { q: "Which should degrade last when a participant's bandwidth collapses?", options: ["Gallery thumbnails", "High-resolution camera layer", "Audio", "Screen share at full frame rate"], answer: 2, explain: "Speech intelligibility is the core of a meeting; users tolerate frozen or low video. Thumbnails and high layers are dropped first, then camera video entirely." }
  ],
  flashcards: [
    { front: "Signaling vs media plane", back: "Signaling exchanges session metadata (roster, SDP, ICE) over reliable channels; media carries audio and video over UDP (RTP/SRTP)." },
    { front: "STUN", back: "Lets a client learn the public address and port that a NAT presents, for candidate gathering." },
    { front: "TURN", back: "A relay server used when direct connectivity fails; costs bandwidth, needs time-limited credentials." },
    { front: "ICE", back: "Gathers candidate addresses, checks pairs for connectivity and selects the best working path." },
    { front: "SFU", back: "Server that forwards selected streams to each participant without transcoding." },
    { front: "MCU", back: "Server that decodes all streams and composes one per receiver; low client load, expensive server." },
    { front: "Simulcast vs SVC", back: "Simulcast sends independent versions at several qualities; SVC sends one layered stream that can be trimmed without keyframes." },
    { front: "Jitter buffer", back: "Short adaptive playout delay that smooths uneven packet arrival and reorders packets." },
    { front: "NACK vs FEC", back: "NACK asks for retransmission (costs a round trip); FEC sends redundancy that repairs loss without one (costs constant bandwidth)." },
    { front: "Cascaded SFU", back: "Regional SFUs linked so participants connect nearby and each stream crosses between regions once." }
  ],
  resources: [
    { title: "WebRTC for the Curious", url: "https://webrtcforthecurious.com/", type: "book", author: "Sean DuBois and contributors", why: "Free, clear explanation of ICE, DTLS, SRTP, congestion control and SFUs from first principles.", free: true },
    { title: "WebRTC: getting started overview", url: "https://webrtc.org/getting-started/overview", type: "docs", author: "WebRTC project", why: "The browser API and connection model used by clients.", free: true },
    { title: "Different multiparty video conferencing architectures", url: "https://bloggeek.me/webrtc-multiparty-video-alternatives/", type: "article", author: "Tsahi Levent-Levi", why: "Mesh versus MCU versus SFU with their cost trade-offs.", free: true },
    { title: "RFC 8445: Interactive Connectivity Establishment (ICE)", url: "https://datatracker.ietf.org/doc/html/rfc8445", type: "docs", author: "IETF", why: "The authoritative definition of candidate gathering and checks; skim sections 2 and 5-7.", free: true },
    { title: "LiveKit documentation", url: "https://docs.livekit.io/", type: "docs", author: "LiveKit", why: "A modern open-source SFU with simulcast, dynacast and recording you can read about concretely.", free: true }
  ],
  viz: ["estimation-calculator"]
});
