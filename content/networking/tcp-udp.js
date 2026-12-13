SDH.addTopic({
  id: 'tcp-udp',
  track: 'networking',
  kind: 'concept',
  title: 'IP, TCP & UDP',
  subtitle: 'How unreliable packets become reliable streams, what that costs, and when to skip the guarantees entirely.',
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ['tcp', 'udp', 'ip', 'congestion-control', 'flow-control', 'quic', 'time-wait', 'transport'],
  prereqs: ['client-server-model'],
  related: ['http-evolution', 'https-tls', 'dns', 'realtime-comms', 'load-balancing', 'numbers-every-engineer-knows'],
  summary: "IP delivers packets on a best-effort basis; TCP builds a reliable, ordered, congestion-aware byte stream on top, at the price of handshakes and head-of-line blocking; UDP adds almost nothing and lets applications (games, video, DNS, QUIC) choose their own trade-offs.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: postcards versus a phone call',
      blocks: [
        { t: 'p', text: "The internet's core service, IP (Internet Protocol), is a postal system that makes no promises. You hand it a packet with a destination address, and it will try. Routers along the way may drop it when they are overloaded, deliver two copies, send them along different routes so they arrive out of order, or corrupt a bit. There is no receipt and no retry. This is deliberate: a dumb, simple core is what let the internet scale to billions of devices." },
        { t: 'p', text: "Applications almost never want that. A web page needs every byte, in order, exactly once. So the endpoints add intelligence on top. **TCP** (Transmission Control Protocol) is that intelligence: it numbers every byte, acknowledges what arrived, resends what did not, slows down when the network is congested and speeds up when it is not. To the application it looks like a phone call: a clean, ordered stream of bytes in each direction, which is what an HTTP request, a database query or an SSH session expects." },
        { t: 'p', text: "**UDP** (User Datagram Protocol) is the opposite choice: a postcard. Each message (a *datagram*) is sent independently with no setup, no ordering, no retransmission and no congestion control. The application gets raw access to IP's behaviour, and either does not care about loss (live video, a game's player position that is stale in 50 ms anyway) or implements its own reliability tuned to its needs (DNS retries, QUIC)." },
        { t: 'callout', kind: 'analogy', title: 'Parcels and conveyor belts', text: "Think of a book sent as 1,000 numbered pages in separate envelopes. TCP is the courier service that tracks every envelope, asks the receiver to confirm, re-sends missing page 437, and refuses to hand over page 438 until 437 has arrived, so the book is read in order. UDP just posts the envelopes and moves on. If you are streaming a live concert, you do not want the whole audience to wait for a lost 20 ms of audio." },
        { t: 'h', text: 'The layers you must name' },
        { t: 'table', head: ['Layer', 'Unit', 'Job', 'Examples'], rows: [
          ['Application', 'message', 'What the programs say to each other', 'HTTP, DNS, gRPC, SMTP'],
          ['Transport', 'segment (TCP) / datagram (UDP)', 'Process-to-process delivery, ports, reliability options', 'TCP, UDP, QUIC (over UDP)'],
          ['Network', 'packet', 'Host-to-host delivery across networks, routing, addressing', 'IPv4, IPv6'],
          ['Link', 'frame', 'Delivery across one hop', 'Ethernet, Wi-Fi']
        ], caption: 'System design interviews live on the top three rows. An IP address picks the machine, a port picks the process, and the (source IP, source port, destination IP, destination port, protocol) tuple identifies one connection.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How TCP works',
      blocks: [
        { t: 'h', text: 'Connection setup: the three-way handshake' },
        { t: 'p', text: "Before any data flows, both sides must agree they are alive and agree on the starting sequence numbers (each side's ISN, a random 32-bit value, which also makes spoofing harder). The client sends **SYN**, the server replies **SYN-ACK**, the client sends **ACK**. The client can send data in or right after that final ACK, so the handshake costs **one round trip** before the first request byte is on its way." },
        { t: 'viz', id: 'tcp-handshake', caption: 'Step through the handshake, data transfer, loss and teardown. Change the loss rate and window size and watch retransmissions and the congestion window react.' },
        { t: 'code', lang: 'text', caption: 'tcpdump of a handshake plus the first request (simplified; Flags S=SYN, .=ACK, P=PSH, F=FIN)', code: `10:00:00.000000 IP 10.0.0.5.52144 > 203.0.113.10.443: Flags [S],  seq 1000, win 64240, options [mss 1460,sackOK,wscale 7], length 0
10:00:00.030012 IP 203.0.113.10.443 > 10.0.0.5.52144: Flags [S.], seq 7000, ack 1001, win 65535, options [mss 1440,sackOK,wscale 8], length 0
10:00:00.030050 IP 10.0.0.5.52144 > 203.0.113.10.443: Flags [.],  ack 7001, win 502, length 0
10:00:00.031200 IP 10.0.0.5.52144 > 203.0.113.10.443: Flags [P.], seq 1001:1518, ack 7001, length 517` },
        { t: 'p', text: "Read it like this. The client picks sequence number 1000 and advertises a receive window and the options it supports (MSS, the largest segment it will accept; SACK, selective acknowledgements; window scaling). The server answers with its own ISN 7000 and `ack 1001`, meaning \"I have everything up to 1000, send 1001 next.\" The 30 ms gap between the first and second line is one round trip. The client's final ACK is 7001, and its first data segment carries 517 bytes (the start of a TLS ClientHello, in this example)." },
        { t: 'h', text: 'Reliability: sequence numbers, ACKs, retransmission' },
        { t: 'p', text: "Every byte has a sequence number. The receiver replies with a cumulative ACK saying \"I have everything below N.\" If the sender does not see the ACK within a retransmission timeout (RTO, estimated from measured round-trip times and doubled on each failure), it resends. A faster path exists: if the receiver gets segments 5, 7, 8 and 9 but not 6, it keeps ACKing 6 (duplicate ACKs). After **three duplicate ACKs** the sender resends 6 immediately, without waiting for the timer (*fast retransmit*). With **SACK** the receiver also tells the sender exactly which ranges it has, so only the hole is resent." },
        { t: 'h', text: 'Flow control: do not drown the receiver' },
        { t: 'p', text: "The receiver has a finite buffer. In every ACK it advertises a **receive window** (`rwnd`): how many more bytes it can accept. The sender never has more than `rwnd` unacknowledged bytes in flight. If the application reads slowly and the buffer fills, the window shrinks to zero and the sender pauses (it then probes periodically). This is end-to-end back-pressure between two machines. The 16-bit window field tops out at 64 KB, so the **window scale** option (negotiated in the SYN) multiplies it, which is the `wscale 7` above." },
        { t: 'h', text: 'Congestion control: do not drown the network' },
        { t: 'p', text: "Flow control protects the receiver; **congestion control** protects the shared network in between, which neither side can see directly. The sender keeps a second limit, the **congestion window** (`cwnd`), and may have at most `min(cwnd, rwnd)` bytes in flight. It cannot measure the network, so it infers congestion from packet loss (classic algorithms) or from rising delay (BBR) and probes for capacity continuously." },
        { t: 'list', ordered: false, items: [
          "**Slow start.** `cwnd` begins small (10 segments on modern stacks, about 14 KB) and roughly doubles every round trip until it hits a threshold (`ssthresh`) or loss. \"Slow\" is ironic: it is exponential growth.",
          "**Congestion avoidance.** Past the threshold, grow linearly: about one segment per round trip.",
          "**Reaction to loss.** Classic Reno halves `cwnd` on loss detected by duplicate ACKs (multiplicative decrease) and then grows linearly again. This additive-increase, multiplicative-decrease (AIMD) sawtooth is what lets many flows share a link fairly. A timeout is treated as severe and resets `cwnd` to the initial value.",
          "**Modern algorithms.** Linux defaults to **CUBIC**, which grows `cwnd` along a cubic curve and handles high-bandwidth, high-latency paths better than Reno. Google's **BBR** instead estimates bottleneck bandwidth and minimum round-trip time and paces sending to match, so it does not need loss as the signal. BBR can keep throughput high on lossy links where loss-based algorithms collapse."
        ] },
        { t: 'calc', title: 'Why a short transfer is dominated by round trips, not bandwidth', lines: [
          { label: 'File size', expr: '1 MB / 1460 B per segment', result: '~685 segments' },
          { label: 'Initial cwnd', expr: '10 segments', result: '14.6 KB in the first flight' },
          { label: 'Segments sent per RTT in slow start', expr: '10, 20, 40, 80, 160, 320, then the remaining ~55', result: '7 round trips' },
          { label: 'RTT', expr: 'assume', result: '50 ms' },
          { label: 'Transfer time (excluding handshakes)', expr: '7 x 50 ms', result: '~350 ms' },
          { label: 'Plus TCP and TLS handshakes', expr: '2 x 50 ms', result: '+100 ms' },
          { label: 'Bandwidth-delay product of a 100 Mbit/s, 50 ms path', expr: '12.5 MB/s x 0.05 s', result: '~625 KB in flight to fill the pipe' }
        ], note: "A 100 Mbit/s link could move 1 MB in 80 ms, but slow start makes it take about 450 ms including setup. This is why latency, not bandwidth, usually limits web performance; why connection reuse matters (a warm connection already has a large `cwnd`); and why CDNs that shorten the RTT help more than fatter pipes." },
        { t: 'callout', kind: 'tip', title: 'Flow control vs congestion control in one line', text: "Flow control asks \"can the receiver keep up?\" and is advertised by the receiver (`rwnd`). Congestion control asks \"can the network keep up?\" and is inferred by the sender (`cwnd`). The sender obeys the smaller. Mixing these two up is the most common TCP interview mistake." },
        { t: 'h', text: 'Closing: FIN, RST and TIME_WAIT' },
        { t: 'p', text: "A graceful close uses **FIN** in each direction (each side closes its half independently). A **RST** aborts immediately and is what you get when you connect to a port nobody listens on or when an application crashes mid-conversation. The side that closes first (the *active closer*) ends up in **TIME_WAIT** for twice the maximum segment lifetime (Linux uses a fixed 60 seconds)." },
        { t: 'sequence', caption: 'A connection from open to close. The active closer keeps the socket in TIME_WAIT so late packets cannot be mistaken for a new connection.',
          actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }],
          steps: [
            { from: 'c', to: 's', text: 'SYN seq=1000', note: 'Client in SYN_SENT' },
            { from: 's', to: 'c', text: 'SYN-ACK seq=7000 ack=1001', note: 'Server in SYN_RECEIVED' },
            { from: 'c', to: 's', text: 'ACK ack=7001', note: 'Both ESTABLISHED after one RTT' },
            { from: 'c', to: 's', text: 'DATA seq=1001 len=500' },
            { from: 's', to: 'c', text: 'ACK ack=1501 + DATA seq=7001 len=2000' },
            { from: 'c', to: 's', text: 'ACK ack=9001' },
            { from: 'c', to: 's', text: 'FIN', note: 'Client is the active closer, FIN_WAIT_1' },
            { from: 's', to: 'c', text: 'ACK', note: 'Server CLOSE_WAIT until its app calls close()' },
            { from: 's', to: 'c', text: 'FIN' },
            { from: 'c', to: 's', text: 'ACK', note: 'Client waits in TIME_WAIT for 2 x MSL (60 s on Linux)' }
          ] }
      ]
    },
    {
      id: 'hol',
      title: 'Head-of-line blocking',
      blocks: [
        { t: 'p', text: "TCP promises the application an **ordered** byte stream. Suppose the network delivers segments 1, 2, 4, 5 but segment 3 was dropped. Segments 4 and 5 are sitting in the kernel's receive buffer, perfectly intact, but TCP will not release them to the application until 3 has been retransmitted and arrived. That stall, a retransmission timeout or at least one extra round trip, is **head-of-line (HOL) blocking**." },
        { t: 'diagram', caption: 'One lost segment holds back everything behind it, even data belonging to unrelated requests multiplexed on the same connection.', dir: 'LR',
          nodes: [
            { id: 's', label: 'Sender', kind: 'service', sub: 'sends 1 2 3 4 5 6' },
            { id: 'n', label: 'Network', kind: 'external', sub: 'drops segment 3' },
            { id: 'k', label: 'Receiver kernel buffer', kind: 'cache', sub: 'has 1 2 _ 4 5 6' },
            { id: 'a', label: 'Application', kind: 'client', sub: 'reads 1 2 then waits' }
          ],
          edges: [{ from: 's', to: 'n', label: 'segments' }, { from: 'n', to: 'k', label: '1 2 4 5 6 arrive' }, { from: 'k', to: 'a', label: 'only 1 2 delivered' }, { from: 'k', to: 's', label: 'dup ACK 3 x3 = fast retransmit', dashed: true }] },
        { t: 'p', text: "For one HTTP/1.1 request on one connection this is acceptable: the response is a single ordered object anyway. It becomes a problem when many independent things share one TCP connection, which is exactly what HTTP/2 does by multiplexing dozens of streams over it. A single lost packet then stalls every stream, even though stream 7's bytes had nothing to do with the missing segment. On lossy mobile networks this can make HTTP/2 slower than several HTTP/1.1 connections. **QUIC** (HTTP/3) fixes it by moving to UDP and giving each stream its own ordering, so loss on one stream does not block others. See [[http-evolution]]." }
      ]
    },
    {
      id: 'udp',
      title: 'UDP and when to choose it',
      blocks: [
        { t: 'p', text: "A UDP header is 8 bytes: source port, destination port, length and checksum. That is the entire protocol. No handshake, no connection state on the server, no acknowledgements, no retransmission, no ordering, no flow or congestion control. Message boundaries are preserved (one `send` becomes one datagram), unlike TCP's boundary-free byte stream. The datagram must fit in a single IP packet: with a typical 1500-byte link MTU, about 1472 bytes of payload over IPv4 before fragmentation, and DNS and QUIC stay well below that to avoid it." },
        { t: 'compare', title: 'TCP vs UDP', items: [
          { name: 'TCP', pros: ['Reliable, ordered, exactly-once byte stream', 'Flow control and congestion control built in, so well-behaved by default', 'Universally supported, firewalls and load balancers understand it'], cons: ['Handshake latency (1 RTT, plus TLS on top)', 'Head-of-line blocking after loss', 'Per-connection state in the kernel and on every middlebox', 'Connection tied to the 4-tuple, so a phone switching from Wi-Fi to cellular must reconnect'], useWhen: 'Anything where correctness and completeness matter and a few extra milliseconds are fine: web, APIs, databases, file transfer, email.' },
          { name: 'UDP', pros: ['No setup cost; first packet carries data', 'No HOL blocking; each datagram stands alone', 'Supports multicast and broadcast', 'Application controls retransmission, pacing and what to do about loss'], cons: ['Loss, duplication and reordering are the application\'s problem', 'No congestion control: a careless sender can flood the network and harm other traffic', 'Often blocked or rate limited by firewalls; open to reflection and amplification attacks'], useWhen: 'Latency beats completeness (real-time media, games), messages are tiny and independent (DNS), or you are building your own transport (QUIC).' }
        ] },
        { t: 'table', head: ['Use case', 'Why UDP fits', 'What the app does about loss'], rows: [
          ['Live video and voice calls (RTP, WebRTC)', 'A late frame is worthless; retransmitting it delays the frames behind it', 'Conceal, interpolate, or request a new keyframe; adapt bitrate'],
          ['Online games', 'Player positions are overwritten 20-60 times a second', 'Send state snapshots; reliable channel only for critical events (a layered design)'],
          ['DNS', 'One small question, one small answer; a handshake would triple the cost', 'Client times out and retries, may fall back to TCP for large answers; see [[dns]]'],
          ['QUIC / HTTP/3', 'Needs per-stream ordering and a combined crypto+transport handshake that TCP cannot offer', 'QUIC implements its own ACKs, retransmission and congestion control in user space'],
          ['Metrics and logs (StatsD, syslog)', 'Fire and forget; losing 0.1% of samples is acceptable and the sender must never block', 'None; sometimes aggregate and resend'],
          ['NTP, DHCP, service discovery multicast', 'Tiny stateless exchanges, broadcast needed', 'Retry on timeout']
        ] },
        { t: 'callout', kind: 'note', title: 'UDP is not "unreliable and therefore bad"', text: "It is a building block that lets you choose. QUIC is the proof: the newest, fastest, most reliable web transport is built on UDP precisely because it needed freedom from TCP's rules and because UDP traverses the existing internet's middleboxes. Most of the internet's deployed routers and firewalls understand only TCP and UDP, so inventing a new IP-level protocol was never an option." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs, tuning and failure modes',
      blocks: [
        { t: 'h', text: 'TIME_WAIT and ephemeral port exhaustion' },
        { t: 'p', text: "TIME_WAIT exists for two reasons. First, if the final ACK is lost, the peer will retransmit its FIN and the closer must still be around to re-ACK it. Second, delayed duplicate segments from the old connection must die out before the same 4-tuple is reused, otherwise they could be accepted as data of a new connection. The cost is one socket entry per recently closed connection, which is cheap on its own." },
        { t: 'p', text: "It bites when a client opens a huge number of short connections to the **same destination IP and port**. Each connection needs a local ephemeral port; Linux's default range is roughly 28,000 ports (32768 to 60999). With a 60-second TIME_WAIT, a process that opens and closes more than about 28,000 / 60 = ~470 new connections per second to one backend runs out of ports and sees `EADDRNOTAVAIL` or mysterious connect timeouts. A common victim is a service calling one load balancer VIP without keep-alive, or a proxy fronting one upstream." },
        { t: 'list', ordered: false, items: [
          "**Right fix: reuse connections.** HTTP keep-alive, connection pools for databases and HTTP clients, HTTP/2 multiplexing. Fewer connections means fewer TIME_WAITs.",
          "**Let the server be the active closer** only if it can afford it; the TIME_WAIT lands on whoever calls close first.",
          "**Widen the port range or add source IPs / destination IPs** so the tuple space grows.",
          "**`net.ipv4.tcp_tw_reuse`** lets a client safely reuse a TIME_WAIT socket for new outgoing connections when timestamps make it unambiguous. The old `tcp_tw_recycle` was dangerous behind NAT and was removed from Linux in 4.12; never recommend it.",
          "A server restart that fails with \"address already in use\" is the same mechanism; servers set `SO_REUSEADDR` to bind while old connections linger."
        ] },
        { t: 'h', text: 'Latency-sensitive small writes: Nagle and delayed ACK' },
        { t: 'p', text: "**Nagle's algorithm** holds back small writes until the previous data is acknowledged, to avoid sending many tiny packets. The receiver's **delayed ACK** waits up to tens of milliseconds hoping to piggyback the ACK on data. Together they can stall a write-write-read pattern for 40 ms or more. Latency-sensitive RPC and database drivers set `TCP_NODELAY` to disable Nagle. If you see a consistent 40 ms floor in request latency, suspect this interaction." },
        { t: 'h', text: 'Other things that go wrong' },
        { t: 'list', ordered: false, items: [
          "**SYN flood.** An attacker sends SYNs and never completes the handshake, filling the server's half-open queue. SYN cookies encode state in the sequence number so the server can stay stateless until the final ACK arrives.",
          "**Listen backlog overflow.** If the application accepts connections slower than they arrive, the accept queue (`somaxconn`, application `backlog`) fills and the kernel drops SYNs; clients see slow connects with 1 s, 3 s retry steps (initial SYN retransmit timers).",
          "**Half-open connections.** If one peer vanishes without FIN (power loss, NAT table expiry), the other can sit in ESTABLISHED indefinitely. TCP keepalive (default idle 2 hours on Linux) or application heartbeats detect it; see [[realtime-comms]]. NAT and cloud load balancers often drop idle flows after a few minutes, so long-lived connections need heartbeats shorter than that idle timeout.",
          "**Long fat networks.** High bandwidth times high latency needs large windows; if `rwnd` or socket buffers are too small, the pipe is never full.",
          "**Bufferbloat.** Large buffers in routers delay loss signals, so loss-based congestion control fills them and latency balloons. BBR and active queue management mitigate it."
        ] },
        { t: 'callout', kind: 'warn', title: 'Retransmits cost more than bandwidth', text: "The default minimum RTO on Linux is 200 ms and doubles per failure. A single tail packet lost at the end of a response can add hundreds of milliseconds to that request's latency, which is why p99 latency is so sensitive to even 0.1% packet loss. This is network-layer tail latency, a cousin of the application-layer effects covered in [[timeouts-load-shedding]]." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**HTTP/1.1 and HTTP/2** run over TCP (with TLS on top); **HTTP/3** runs over QUIC over UDP. All major browsers and CDNs speak it, and a client that cannot use it falls back to TCP. See [[http-evolution]].",
          "**Databases and caches** (PostgreSQL, MySQL, Redis) speak their own protocols over long-lived TCP connections, pooled by the client. Opening a connection per query would burn round trips and ephemeral ports.",
          "**DNS** uses UDP port 53 by default, with TCP for large answers, zone transfers and, increasingly, DNS over TLS/HTTPS. See [[dns]].",
          "**Kafka** and most brokers use TCP with their own framing; their throughput depends on large socket buffers and batching rather than clever transport.",
          "**WebRTC and video conferencing** (Zoom, Meet) use UDP for media (SRTP) and fall back to TCP/TLS relays only when networks block UDP. See [[realtime-comms]].",
          "**Cloud load balancers** come in L4 flavours (they forward TCP/UDP flows by 4-tuple without understanding HTTP) and L7 flavours (they terminate TCP, parse HTTP and open separate upstream connections). Knowing which layer terminates the TCP connection tells you where the client IP is lost and where idle timeouts apply; see [[load-balancing]] and [[proxies]].",
          "**Games and streaming**: custom reliable-over-UDP layers (ENet, QUIC-like stacks) giving selectable reliability per message."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: TCP vs UDP', text: "\"IP is best-effort, so transport protocols decide the guarantees. TCP gives a reliable, ordered byte stream: a three-way handshake, sequence numbers and ACKs with retransmission, flow control through the receiver's window, and congestion control through a congestion window that starts small and grows. The costs are handshake latency and head-of-line blocking after loss. UDP is connectionless datagrams with none of that, so I choose it when freshness beats completeness, like live video, voice, games, or when I want my own transport like QUIC does. DNS also uses UDP because a query and answer fit in one packet each and a handshake would triple the cost.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: flow control vs congestion control', text: "\"Flow control stops a fast sender from overwhelming a slow receiver; the receiver advertises its window and the sender never exceeds it. Congestion control stops senders from overwhelming the network between them; the sender keeps a congestion window, grows it exponentially in slow start, then linearly, and cuts it on loss. Effective in-flight data is the minimum of the two.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**\"Why does HTTP/2 over TCP still suffer head-of-line blocking?\"** Because ordering is enforced per connection, not per stream. HTTP/3 fixes it with per-stream ordering in QUIC.",
          "**\"What is TIME_WAIT and why would a service run out of ports?\"** Active closer holds the 4-tuple for 60 s; many short connections to one destination exhaust ~28k ephemeral ports. Fix with pooling and keep-alive.",
          "**\"How would you build a reliable protocol over UDP?\"** Sequence numbers, ACKs, timers and retransmission, congestion control so you do not harm the network, and maybe per-stream ordering. This is what QUIC is.",
          "**\"Why is the first request on a fresh connection slow even with high bandwidth?\"** Handshakes plus slow start: `cwnd` starts at about 10 segments, so many round trips are needed to fill the pipe.",
          "**\"Design a multiplayer game's networking.\"** UDP, server-authoritative state snapshots at a fixed tick rate, client prediction and reconciliation, a reliable channel for chat and purchases.",
          "**\"Your connections to the DB drop after 5 idle minutes.\"** A NAT or load balancer idle timeout; use TCP keepalive or a pool validation query shorter than that."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Tie transport behaviour to an architectural decision: connection pooling because of handshakes and TIME_WAIT, heartbeats because of NAT idle timeouts, HTTP/3 for mobile users because of HOL blocking and connection migration, and L4 vs L7 load balancing because of where TCP terminates. Naming the mechanism (not just \"TCP is slow\") is what gets credit." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**\"TCP is reliable, so my message was delivered.\"** TCP delivers bytes to the peer's kernel and acknowledges them; it says nothing about the application having processed them. A crash after the ACK loses the request. Application-level acknowledgements and idempotency still matter ([[idempotency-exactly-once]]).",
          "**Assuming message boundaries.** TCP is a stream; one `send` of 100 bytes may arrive as two `recv` calls of 60 and 40. Protocols need framing (length prefix, delimiters). UDP preserves boundaries but may lose, duplicate or reorder them.",
          "**Opening a connection per request.** Pays handshake latency, TLS cost, slow start from scratch and TIME_WAIT. Pool and reuse.",
          "**Retrying without limits on loss.** Naive aggressive retries over UDP make congestion worse; apply backoff ([[retries-backoff-jitter]]).",
          "**Confusing rwnd with cwnd** or saying the receiver controls congestion. Receiver controls flow; sender infers congestion.",
          "**Sending large UDP datagrams.** Anything over the path MTU is fragmented at the IP layer; losing one fragment loses the whole datagram and many networks drop fragments. Keep payloads near 1200 bytes (QUIC's rule of thumb).",
          "**Tuning kernel knobs first.** Fix connection reuse and timeouts before touching `tcp_tw_*`, buffer sizes or congestion algorithms. Most real incidents are pooling or timeout bugs.",
          "**UDP for \"speed\" without a reason.** If you end up re-implementing ordering and reliability badly, you reinvent a worse TCP. Choose UDP when you can name what you gain, like dropping stale data or per-stream independence."
        ] }
      ]
    }
  ],
  takeaways: [
    "IP is best-effort (loss, duplication, reordering). Transport protocols decide what the application gets: TCP a reliable ordered byte stream, UDP independent best-effort datagrams.",
    "The TCP handshake costs one round trip; slow start then needs several more to fill the pipe, so short transfers are latency-bound and warm, reused connections are dramatically faster.",
    "Flow control (receiver's rwnd) protects the receiver; congestion control (sender's cwnd, via Reno/CUBIC/BBR) protects the network; in-flight data is bounded by the smaller.",
    "Head-of-line blocking: one lost segment stalls all later bytes on a TCP connection, which hurts HTTP/2 multiplexing and motivated QUIC's per-stream ordering over UDP.",
    "TIME_WAIT lasts 60 s on Linux and sits on the active closer; many short connections to one destination exhaust ephemeral ports. Pool connections rather than tuning kernels.",
    "Choose UDP when stale data is useless (live media, games), messages are tiny and independent (DNS), or you are building your own transport (QUIC); otherwise default to TCP.",
    "Idle NAT and load-balancer timeouts silently kill long-lived connections; use application heartbeats or TCP keepalive set below the shortest timeout on the path.",
    "TCP acknowledges bytes to the peer's kernel, not processing by the peer's application, so correctness still needs application-level acks and idempotency."
  ],
  interviewQuestions: [
    { q: 'Walk through how TCP establishes a connection and why it uses three steps.', level: 'SDE-2', hint: 'Both sides must confirm they can send and receive, and agree on initial sequence numbers.',
      answer: ["Client SYN with its ISN, server SYN-ACK acknowledging it and sending its own ISN, client ACK.", "Three messages are the minimum for both directions to be confirmed alive and both ISNs acknowledged; random ISNs defend against stale or spoofed packets.", "Costs one RTT before the client can send; data can ride on the third packet.", "Mention SYN cookies and the accept queue as failure modes, and TLS adding another RTT on top."] },
    { q: 'Explain flow control versus congestion control.', level: 'SDE-2', hint: 'Who is being protected, and who measures what?',
      answer: ["Flow control protects the receiver's buffer; the receiver advertises rwnd in each ACK.", "Congestion control protects the shared network; the sender maintains cwnd and infers congestion from loss (Reno/CUBIC) or delay and bandwidth estimates (BBR).", "Slow start (exponential), congestion avoidance (linear), multiplicative decrease on loss.", "Sender may have min(rwnd, cwnd) bytes in flight."] },
    { q: 'Your service makes thousands of short HTTP calls per second to one internal load balancer and intermittently fails to connect. Diagnose it.', level: 'SDE-2', hint: 'Count sockets by state.',
      answer: ["Suspect ephemeral port exhaustion from TIME_WAIT: ~28k ports / 60 s = ~470 new connections per second per (dst IP, port) before trouble.", "Confirm with `ss -s` or `ss -tan state time-wait | wc -l` and connect errors.", "Fix: HTTP keep-alive and a connection pool, HTTP/2, more destination IPs or a wider port range, tcp_tw_reuse for outgoing connections as a secondary measure.", "Never recommend tcp_tw_recycle; it breaks clients behind NAT and no longer exists."] },
    { q: 'When would you choose UDP over TCP for a new system?', level: 'SDE-2', hint: 'Stale data is useless, or you need independence between messages.',
      answer: ["Real-time media and games: late data is worthless and retransmission adds delay behind it.", "Small request/response exchanges where handshakes dominate (DNS, service discovery).", "Building a custom transport with per-stream ordering and faster setup (QUIC).", "Caveat: you must handle loss, congestion friendliness and NAT keepalives yourself, and some networks block UDP, so keep a TCP fallback."] },
    { q: 'Why does HTTP/2 over TCP still have head-of-line blocking and how does HTTP/3 address it?', level: 'SDE-2', hint: 'Ordering is enforced where?',
      answer: ["HTTP/2 multiplexes many streams onto one TCP connection, but TCP delivers one ordered byte stream, so one lost segment blocks every stream behind it.", "HTTP/3 runs on QUIC over UDP, where streams are independently ordered; loss only stalls the stream that lost data.", "QUIC also merges transport and TLS handshakes and supports connection migration with connection IDs."] }
  ],
  quiz: [
    { q: 'A receiver\'s application is slow, its socket buffer is nearly full, and it advertises a receive window of 0. What does a TCP sender do?', options: ['Keeps sending at the congestion window rate and lets the network drop excess', 'Pauses sending and periodically probes until the window reopens', 'Closes the connection with a RST', 'Halves its congestion window and continues'], answer: 1, explain: "A zero window is flow control back-pressure: the sender must stop and probe. It is not a congestion signal, so cwnd handling is not the issue, and nothing is reset or dropped on purpose." },
    { q: 'A service opens a new TCP connection to the same backend for every request and starts reporting "cannot assign requested address" at about 500 requests per second. What is the most likely cause?', options: ['The backend is out of memory', 'DNS caching is broken', 'Ephemeral ports are exhausted by sockets in TIME_WAIT', 'The TCP congestion window is too small'], answer: 2, explain: "About 28,000 ephemeral ports divided by a 60 s TIME_WAIT is roughly 470 new connections per second to one destination. Pooling connections removes the problem; DNS or cwnd issues would not produce this specific error." },
    { q: 'A video call application sends audio over UDP. A packet carrying 20 ms of audio is lost. What should the application do?', options: ['Wait for a retransmission before playing later audio', 'Conceal the gap (for example interpolate) and keep playing', 'Switch the call to TCP', 'Ask the sender to restart the call'], answer: 1, explain: "A retransmission would arrive too late to be useful and would delay everything behind it, which is the TCP behaviour real-time media avoids. Concealment is cheap and nearly inaudible for a 20 ms gap." },
    { q: 'Your HTTP/2 site loads slower than expected on a lossy mobile network, even though all assets travel on one multiplexed connection. Which is the best explanation?', options: ['HTTP/2 headers are uncompressed', 'HTTP/2 forces a new TCP handshake per request', 'The TLS certificate chain is re-sent for each stream', 'Loss of one TCP segment blocks delivery of every stream on that connection'], answer: 3, explain: "TCP's in-order delivery makes one retransmission stall all multiplexed streams. HTTP/2 compresses headers (HPACK), uses one handshake for many streams and does not resend certificates per stream. HTTP/3 over QUIC isolates streams." },
    { q: 'A client calls write() once with a 100-byte message, and the server\'s single read() returns only 60 bytes. What does this demonstrate?', options: ['TCP is a byte stream and does not preserve message boundaries, so the app needs framing', 'TCP lost 40 bytes', 'The server\'s receive window was zero', 'This only happens when the network is congested'], answer: 0, explain: "TCP guarantees ordered bytes, not message boundaries; reads can return any prefix of what is available. Applications add length prefixes or delimiters. Nothing was lost, and this can occur on a healthy network." },
    { q: 'A long-lived idle connection from your app to a database works for a few minutes, then the next query hangs and eventually errors. A firewall sits between them. What is the likely cause and fix?', options: ['TCP congestion control collapsed; switch to BBR', 'The database closes connections after SYN cookies activate', 'The firewall expired the idle flow; enable keepalive or pool validation with an interval shorter than its timeout', 'MTU mismatch; lower the MSS'], answer: 2, explain: "Stateful firewalls and NATs drop idle flows silently without sending a RST, leaving a half-open connection. Keepalives or heartbeats shorter than the idle timeout refresh the entry. Congestion algorithm and MTU problems do not depend on idle time." }
  ],
  flashcards: [
    { front: 'TCP three-way handshake', back: 'SYN (client ISN), SYN-ACK (server ISN, ack client+1), ACK. One RTT before the client can send data; establishes sequence numbers and options like MSS, SACK, window scale.' },
    { front: 'Flow control vs congestion control', back: 'Flow control: receiver advertises rwnd so the sender will not overflow its buffer. Congestion control: sender maintains cwnd to avoid overloading the network. In flight <= min(rwnd, cwnd).' },
    { front: 'TCP slow start', back: 'cwnd starts at about 10 segments and roughly doubles each RTT until ssthresh or loss, then grows linearly (congestion avoidance). Makes short transfers latency-bound.' },
    { front: 'Fast retransmit', back: 'After three duplicate ACKs the sender resends the missing segment immediately instead of waiting for the retransmission timeout.' },
    { front: 'CUBIC vs BBR', back: 'CUBIC (Linux default) is loss-based with cubic window growth. BBR models bottleneck bandwidth and min RTT and paces sending, so it tolerates random loss better.' },
    { front: 'TIME_WAIT', back: 'State held by the side that closes first for 2 x MSL (60 s on Linux) so late packets are not mixed into a new connection and the last ACK can be resent. Many short connections to one destination can exhaust ephemeral ports.' },
    { front: 'Head-of-line blocking in TCP', back: 'A lost segment blocks delivery of all later bytes until it is retransmitted, stalling every multiplexed stream on that connection. QUIC avoids this with per-stream ordering.' },
    { front: 'UDP header size and properties', back: '8 bytes: ports, length, checksum. Connectionless, unordered, no retransmission or congestion control, preserves message boundaries.' },
    { front: 'When to use UDP', back: 'Real-time media and games (stale data is useless), tiny independent exchanges (DNS, NTP), and building custom transports (QUIC).' },
    { front: 'Bandwidth-delay product', back: 'Bandwidth x RTT = bytes in flight needed to fill the pipe. 100 Mbit/s at 50 ms is about 625 KB; windows smaller than that cap throughput.' },
    { front: 'TCP_NODELAY', back: 'Disables Nagle batching of small writes. Used by latency-sensitive RPC to avoid the ~40 ms Nagle plus delayed-ACK stall.' },
    { front: 'Why does a SYN flood work and what defends against it?', back: 'Each SYN consumes half-open state; floods fill the queue. SYN cookies encode state in the SYN-ACK sequence number so no state is kept until a valid ACK returns.' }
  ],
  resources: [
    { title: 'High Performance Browser Networking: Building Blocks of TCP', url: 'https://hpbn.co/building-blocks-of-tcp/', type: 'book', author: 'Ilya Grigorik', why: 'The best free explanation of handshakes, flow control, slow start, and why latency dominates web performance.', free: true },
    { title: 'RFC 9293: Transmission Control Protocol (TCP)', url: 'https://www.rfc-editor.org/rfc/rfc9293', type: 'docs', author: 'IETF', why: 'The current consolidated TCP specification; read the state diagram and the connection-establishment sections.', free: true },
    { title: "Beej's Guide to Network Programming", url: 'https://beej.us/guide/bgnet/', type: 'book', author: 'Brian Hall', why: 'Beginner-friendly tour of sockets, TCP vs UDP semantics and the stream-framing gotcha with real code.', free: true },
    { title: 'RFC 5681: TCP Congestion Control', url: 'https://www.rfc-editor.org/rfc/rfc5681', type: 'docs', author: 'IETF', why: 'Canonical definition of slow start, congestion avoidance, fast retransmit and fast recovery.', free: true },
    { title: 'RFC 9000: QUIC, a UDP-Based Multiplexed and Secure Transport', url: 'https://www.rfc-editor.org/rfc/rfc9000', type: 'docs', author: 'IETF', why: 'Shows how a modern transport reimplements reliability, streams and congestion control on top of UDP.', free: true }
  ],
  viz: ['tcp-handshake']
});
