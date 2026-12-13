SDH.addTopic({
  id: 'https-tls',
  track: 'networking',
  kind: 'concept',
  title: 'HTTPS & TLS',
  subtitle: 'How strangers on a hostile network agree on a secret, prove who they are, and talk privately, in one round trip.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['tls', 'https', 'certificates', 'mtls', 'tls-termination', 'pki', 'forward-secrecy', 'security'],
  prereqs: ['tcp-udp', 'client-server-model'],
  related: ['http-evolution', 'proxies', 'load-balancing', 'api-gateway', 'authn-authz', 'security-fundamentals', 'service-mesh', 'dns'],
  summary: "TLS gives a connection confidentiality, integrity and server authentication using certificates, a key exchange that yields forward secrecy and fast symmetric encryption. Know the 1.2 versus 1.3 handshake, how a certificate chain is validated, where load balancers terminate TLS and what mutual TLS adds for service-to-service trust.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: shouting a secret across a crowded room',
      blocks: [
        { t: 'p', text: "Every packet you send crosses machines you do not control: the coffee-shop Wi-Fi, your ISP, a dozen transit networks, the data centre's switches. Plain HTTP is a postcard: anyone on the path can **read** your password, **modify** the page (inject ads or malware), or **impersonate** the server entirely. Encrypting is only half the answer. If you encrypt to an attacker who is pretending to be your bank, you have kept the secret perfectly from everyone except the one person you wanted to keep it from." },
        { t: 'p', text: "TLS (Transport Layer Security, the successor to SSL) provides three guarantees at once. **Confidentiality**: eavesdroppers see only ciphertext. **Integrity**: any tampering is detected. **Authentication**: the client can be sure it is talking to the real owner of `shop.example.com` (and optionally, with mutual TLS, the server can be sure who the client is). HTTPS is simply HTTP running inside a TLS connection, on port 443 by default." },
        { t: 'callout', kind: 'analogy', title: 'The padlocked box and the notary', text: "Imagine two people who have never met want to exchange a secret key. They cannot meet, and a nosy courier carries everything. The server publishes a padlock (public key) that anyone can snap shut but only the server can open. But how do you know the padlock is the bank's and not an impostor's? A notary (a certificate authority) you already trust stamps the padlock with 'this belongs to example.com'. Your browser ships with a list of notaries it trusts, so it can verify the stamp without having met the bank." },
        { t: 'h', text: 'The three crypto tools TLS combines' },
        { t: 'table', head: ['Tool', 'Speed', 'Used for', 'Examples'], rows: [
          ['Asymmetric key agreement (key exchange)', 'Slow (microseconds to a millisecond)', 'Two parties derive a shared secret without ever sending it', 'ECDHE with X25519 or P-256'],
          ['Digital signatures', 'Slow', 'Prove the server owns the certificate\'s private key; CAs sign certificates', 'RSA, ECDSA, Ed25519'],
          ['Symmetric AEAD encryption', 'Very fast (GB/s with hardware support)', 'Encrypt and authenticate all the actual traffic', 'AES-128/256-GCM, ChaCha20-Poly1305'],
          ['Hash and HMAC / KDF', 'Very fast', 'Derive keys, verify the handshake transcript', 'SHA-256, HKDF']
        ], caption: 'The design pattern: use slow asymmetric cryptography only for a short handshake, then switch to fast symmetric keys for the bulk of the data.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How the handshake works',
      blocks: [
        { t: 'p', text: "The handshake runs on top of an established TCP connection (or inside QUIC; see [[http-evolution]]). Its job: agree on cipher and parameters, authenticate the server, derive shared symmetric keys that nobody on the path can compute. Everything after it is encrypted records." },
        { t: 'viz', id: 'tls-handshake', caption: 'Step through TLS 1.2 and TLS 1.3 side by side. Notice the round-trip counts, which messages are already encrypted in 1.3, and what session resumption and 0-RTT skip.' },
        { t: 'h', text: 'TLS 1.3 (RFC 8446): one round trip' },
        { t: 'p', text: "In 1.3 the client guesses a key-exchange group (almost always X25519) and sends its **key share** in the very first message, so the server can compute the shared secret immediately." },
        { t: 'sequence', caption: 'TLS 1.3 full handshake. Everything after ServerHello is encrypted, including the certificate.',
          actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }],
          steps: [
            { from: 'c', to: 's', text: 'ClientHello: versions, cipher suites, SNI, ALPN (h2, http/1.1), key_share (X25519 public value)' },
            { from: 's', to: 'c', text: 'ServerHello: chosen suite, server key_share', note: 'Both sides can now derive handshake keys using ECDHE; the rest is encrypted' },
            { from: 's', to: 'c', text: '{EncryptedExtensions} {Certificate} {CertificateVerify} {Finished}', note: 'CertificateVerify is a signature over the handshake transcript with the certificate\'s private key' },
            { from: 'c', to: 's', text: '{Finished} + first application data (HTTP request)', note: 'Client verified chain and name; application data flows after 1 RTT' },
            { from: 's', to: 'c', text: '{NewSessionTicket} + HTTP response', note: 'Ticket enables resumption and optional 0-RTT next time' }
          ] },
        { t: 'h', text: 'TLS 1.2 (RFC 5246): two round trips' },
        { t: 'sequence', caption: 'TLS 1.2 handshake with ECDHE. The certificate and key exchange travel in the clear; the client cannot send application data until the second round trip completes.',
          actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }],
          steps: [
            { from: 'c', to: 's', text: 'ClientHello: versions, cipher suites, random, SNI' },
            { from: 's', to: 'c', text: 'ServerHello + Certificate + ServerKeyExchange (signed ECDHE value) + ServerHelloDone', note: 'Round trip 1 done; the certificate is visible to eavesdroppers' },
            { from: 'c', to: 's', text: 'ClientKeyExchange (ECDHE value) + ChangeCipherSpec + Finished' },
            { from: 's', to: 'c', text: 'ChangeCipherSpec + Finished', note: 'Round trip 2 done; now application data may flow' },
            { from: 'c', to: 's', text: 'HTTP request (encrypted)' }
          ] },
        { t: 'table', head: ['', 'TLS 1.2', 'TLS 1.3'], rows: [
          ['Round trips before app data (new connection)', '2 (plus TCP\'s 1)', '1 (plus TCP\'s 1); 0 on resumption with 0-RTT'],
          ['Key exchange', 'RSA key transport or (EC)DHE, negotiable', 'Ephemeral (EC)DHE only, so forward secrecy is mandatory'],
          ['Cipher suites', 'Dozens, including weak legacy ones', 'A handful of AEAD suites only (AES-GCM, ChaCha20-Poly1305)'],
          ['Certificate visibility', 'Sent in the clear', 'Encrypted'],
          ['Known-broken features', 'CBC modes, RC4, compression, renegotiation exist in the spec', 'Removed'],
          ['Resumption', 'Session IDs or tickets', 'Pre-shared key tickets; optional 0-RTT early data']
        ] },
        { t: 'h', text: 'Forward secrecy, in one paragraph' },
        { t: 'p', text: "In the old RSA key-transport mode the client encrypted the session secret with the server's long-term public key. If an attacker recorded traffic today and stole the server's private key a year later, they could decrypt everything they had recorded. With **ephemeral Diffie-Hellman (ECDHE)** each connection uses a fresh throwaway key pair; the long-term key only *signs* the handshake to prove identity and never protects the session key. Stealing it later reveals nothing about past sessions. That property is **forward secrecy**, and TLS 1.3 makes it non-optional." },
        { t: 'h', text: 'Session resumption and 0-RTT' },
        { t: 'p', text: "After a full handshake the server sends a **session ticket** (an encrypted blob holding the session state). On the next connection the client presents it, and both sides derive new keys from the stored secret without repeating certificate validation and signatures, making the handshake cheaper (and in 1.3 still one round trip unless early data is used). **0-RTT early data** lets the client send an HTTP request in its very first flight, encrypted with a key derived from the ticket. The cost: early data is **replayable**. An attacker can capture it and resend it to the server (or another server in the same cluster). Therefore only safe, idempotent requests (a `GET` for a public page) should be accepted as early data; never a payment ([[api-design-best-practices]] on idempotency keys)." },
        { t: 'code', lang: 'text', caption: 'openssl s_client -connect shop.example.com:443 -servername shop.example.com (abbreviated, illustrative)', code: `CONNECTED(00000003)
depth=2 C = US, O = Example Root CA, CN = Example Root X1
verify return:1
depth=1 C = US, O = Example CA, CN = Example Issuing CA R3
verify return:1
depth=0 CN = shop.example.com
verify return:1
---
Certificate chain
 0 s:CN = shop.example.com
   i:C = US, O = Example CA, CN = Example Issuing CA R3
   a:PKEY: id-ecPublicKey, 256 (bit); sigalg: ecdsa-with-SHA256
   v:NotBefore: Nov  1 00:00:00 2024 GMT; NotAfter: Jan 30 00:00:00 2025 GMT
 1 s:C = US, O = Example CA, CN = Example Issuing CA R3
   i:C = US, O = Example Root CA, CN = Example Root X1
---
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
Server public key is 256 bit
Verification: OK` }
      ]
    },
    {
      id: 'certificates',
      title: 'Certificates and the chain of trust',
      blocks: [
        { t: 'p', text: "A **certificate** is a signed statement: \"the public key K belongs to the names in this certificate (`shop.example.com`, `*.example.com`), valid between these dates, issued by this CA.\" The names live in the Subject Alternative Name (SAN) field; the legacy Common Name is ignored by modern clients. The matching private key never leaves your server (or its HSM or key store)." },
        { t: 'p', text: "Browsers and operating systems ship with a **trust store** of a few hundred root CA certificates. Roots are too valuable to use day to day (they live offline), so they sign **intermediate** CAs, and intermediates sign the **leaf** (your server's certificate). The server must send the leaf plus the intermediate(s); the client already has the root." },
        { t: 'diagram', caption: 'Chain of trust. The client validates signatures from the leaf upward until it reaches a root it already trusts. If the server forgets to send the intermediate, some clients fail with an incomplete chain error.', dir: 'LR',
          nodes: [
            { id: 'root', label: 'Root CA', kind: 'external', sub: 'in the client trust store' },
            { id: 'int', label: 'Intermediate CA', kind: 'external', sub: 'signed by root' },
            { id: 'leaf', label: 'Leaf certificate', kind: 'service', sub: 'shop.example.com' },
            { id: 'srv', label: 'Server', kind: 'gateway', sub: 'holds the private key' },
            { id: 'cli', label: 'Client', kind: 'client', sub: 'validates the chain' }
          ],
          edges: [
            { from: 'root', to: 'int', label: 'signs' }, { from: 'int', to: 'leaf', label: 'signs' },
            { from: 'srv', to: 'leaf', label: 'presents leaf + intermediate' }, { from: 'srv', to: 'cli', label: 'handshake' }, { from: 'cli', to: 'root', label: 'trusts', dashed: true }
          ] },
        { t: 'h', text: 'What the client checks' },
        { t: 'list', ordered: true, items: [
          "**Signature chain**: each certificate is signed by the next one up, ending at a trusted root.",
          "**Validity period**: today's date is within NotBefore and NotAfter for every certificate in the chain.",
          "**Name match**: the hostname the user typed is covered by a SAN entry (wildcard `*.example.com` covers one label, so `a.example.com` but not `a.b.example.com` and not the apex).",
          "**Key usage and constraints**: the leaf may be used for server authentication; intermediates are allowed to be CAs.",
          "**Revocation status**: has the CA withdrawn it? Checked via CRLs or OCSP; servers can staple a fresh signed OCSP response to the handshake (**OCSP stapling**) so the client need not contact the CA. Revocation is the weakest part of the web PKI: checks are often soft-fail, so short certificate lifetimes do more in practice.",
          "**Transparency**: browsers require evidence the certificate was logged in public **Certificate Transparency** logs, so mis-issued certificates can be detected."
        ] },
        { t: 'h', text: 'Lifetime and automation' },
        { t: 'p', text: "Free CAs such as Let's Encrypt popularised automated issuance with the ACME protocol and 90-day certificates; the industry has agreed to keep reducing the maximum lifetime of public certificates (the CA/Browser Forum has approved a schedule that steps it down toward 47 days by 2029). The practical conclusion: **certificate renewal must be automated and monitored**, not a calendar reminder. Expired certificates are among the most common causes of outages, because they fail suddenly and completely for every client at the same moment." },
        { t: 'callout', kind: 'tip', title: 'One IP, many certificates: SNI', text: "A server may host thousands of domains on one IP. The client therefore includes the hostname it wants in the ClientHello (**Server Name Indication, SNI**), in plain text in TLS 1.2 and 1.3 unless Encrypted Client Hello is deployed. The server uses it to choose which certificate to present. Without SNI support, a multi-tenant edge could not serve different certificates per tenant on a shared IP." }
      ]
    },
    {
      id: 'termination',
      title: 'Where TLS ends: termination at the load balancer',
      blocks: [
        { t: 'p', text: "TLS is CPU-light on modern hardware, but managing certificates and keys on every application server is an operational burden, and a load balancer that cannot read the request cannot route by path, host or cookie. So most architectures **terminate TLS at the edge**: the load balancer, CDN or gateway holds the certificates, decrypts, and forwards the request inward. There are three patterns." },
        { t: 'compare', title: 'TLS termination patterns', items: [
          { name: 'Terminate at the LB, plain HTTP inside', pros: ['One place for certificates, renewal, cipher policy and OCSP stapling', 'Backends do no crypto; the LB can inspect, route, cache, compress and add headers', 'Simplest and the common default'], cons: ['Traffic inside the network is unencrypted: anyone on the internal network or a compromised host can sniff it', 'Fails compliance regimes that require encryption in transit everywhere', 'Backends must trust X-Forwarded-Proto and X-Forwarded-For headers from the LB'], useWhen: 'A trusted private network (a VPC with strict boundaries) and low sensitivity, or as a first step.' },
          { name: 'Re-encrypt (TLS to the backend)', pros: ['Encrypted end to end on the wire, but the LB can still read and route (L7)', 'Meets most compliance requirements; backend certificates can be internal CA issued'], cons: ['Two handshakes and two sets of certificates to manage', 'Slightly more CPU and latency; need internal PKI'], useWhen: 'Regulated data (payments, health), zero-trust internal networks, multi-tenant clusters.' },
          { name: 'TLS passthrough (L4)', pros: ['The load balancer never sees plaintext or the private key; backends terminate', 'Works for any TLS-wrapped protocol'], cons: ['The LB cannot route by path or header, only by SNI or IP/port', 'No WAF, caching or HTTP-aware features at the edge', 'Each backend needs certificates'], useWhen: 'End-to-end encryption mandates, non-HTTP protocols over TLS, mTLS terminated by the application.' }
        ] },
        { t: 'diagram', caption: 'Termination and re-encryption. A load balancer with the public certificate speaks HTTP/2 and HTTP/3 to browsers; internally it can use plain HTTP or an internal-CA TLS or mTLS connection to services.', dir: 'LR',
          nodes: [
            { id: 'b', label: 'Browser', kind: 'client' },
            { id: 'lb', label: 'L7 LB / CDN edge', kind: 'lb', sub: 'public cert, terminates TLS' },
            { id: 'a', label: 'App server A', kind: 'service' },
            { id: 'bb', label: 'App server B', kind: 'service' },
            { id: 'ca', label: 'Internal CA', kind: 'external', sub: 'issues service certs' }
          ],
          edges: [
            { from: 'b', to: 'lb', label: 'TLS 1.3, public cert' }, { from: 'lb', to: 'a', label: 're-encrypted (internal cert)' }, { from: 'lb', to: 'bb', label: 're-encrypted (internal cert)' },
            { from: 'ca', to: 'a', label: 'issues', dashed: true }, { from: 'ca', to: 'bb', label: 'issues', dashed: true }
          ] },
        { t: 'p', text: "When TLS is terminated at a proxy, the application loses the original client address and scheme. The proxy passes them as headers (`X-Forwarded-For`, `X-Forwarded-Proto`, or the standard `Forwarded`), or, for non-HTTP traffic, the **PROXY protocol**. Applications that generate absolute URLs or redirects must read `X-Forwarded-Proto`, otherwise a site served over HTTPS redirects users to `http://` and creates redirect loops. The proxy must also overwrite, not append blindly to, incoming forwarded headers from outside, or a client can spoof its IP ([[proxies]])." },
        { t: 'h', text: 'HSTS and redirects' },
        { t: 'p', text: "`http://example.com` must redirect to HTTPS, but that first plaintext request can be intercepted. The `Strict-Transport-Security: max-age=31536000; includeSubDomains` header tells the browser to use HTTPS only for that host from then on, upgrading even typed `http://` URLs locally. A preload list ships this protection in the browser itself so even the very first visit is covered." }
      ]
    },
    {
      id: 'mtls',
      title: 'Mutual TLS (mTLS)',
      blocks: [
        { t: 'p', text: "In ordinary TLS only the server proves its identity; the client stays anonymous at the TLS layer and authenticates later with a password or token. In **mutual TLS** the server also sends a `CertificateRequest`, and the client presents its own certificate and proves possession of its private key. Both ends are authenticated cryptographically before any application data flows." },
        { t: 'sequence', caption: 'mTLS additions in the handshake (1.3 view). The server requires a client certificate, validates it against its trusted CA, and can read the verified identity for authorisation.',
          actors: [{ id: 'c', label: 'Service A (client)' }, { id: 's', label: 'Service B (server)' }],
          steps: [
            { from: 'c', to: 's', text: 'ClientHello (key_share, SNI)' },
            { from: 's', to: 'c', text: 'ServerHello, {Certificate (B), CertificateRequest, CertificateVerify, Finished}', note: 'Server asks the client to present a certificate' },
            { from: 'c', to: 's', text: '{Certificate (A), CertificateVerify, Finished}', note: 'A proves it holds its private key' },
            { from: 's', to: 'c', text: 'Both authenticated; encrypted request and response flow', note: 'B extracts identity (for example SPIFFE ID spiffe://prod/ns/payments/sa/api) for authorisation' }
          ] },
        { t: 'list', ordered: false, items: [
          "**Service-to-service zero trust.** Rather than trusting the network, each service has a short-lived certificate identifying it. Service meshes (Istio, Linkerd) and sidecars such as Envoy issue and rotate these automatically, often following the SPIFFE identity standard, and enforce policies like \"only the checkout service may call payments\" ([[service-mesh]]).",
          "**B2B APIs and regulated industries.** Banks and payment networks commonly require client certificates from partners.",
          "**Devices and IoT.** Each device ships with a unique certificate; no shared API key to leak.",
          "**Operational cost.** You need an internal CA, issuance, rotation, revocation and a way to bootstrap trust. This is why meshes and cloud services (AWS ACM Private CA, Vault PKI, cert-manager) exist; doing it by hand does not scale."
        ] },
        { t: 'callout', kind: 'note', title: 'mTLS proves who, not what they may do', text: "mTLS gives strong authentication of the peer. Authorisation (which operations this identity may perform) still needs policy: mesh authorisation rules, application checks or tokens ([[authn-authz]]). Browser users rarely use client certificates because of the poor user experience; they use cookies, OAuth tokens or passkeys at the application layer." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Topic', 'Cost or risk', 'Mitigation'], rows: [
          ['Handshake latency', '1-2 extra round trips on new connections; the first byte of a mobile page load is often dominated by them', 'Connection reuse, TLS 1.3, session tickets, CDN edge close to users, HTTP/3'],
          ['CPU', 'Asymmetric operations in the handshake (ECDHE and signature) are the costly part; bulk encryption is nearly free with AES hardware acceleration', 'Terminate at the edge, session resumption, ECDSA certificates, hardware acceleration'],
          ['Certificate expiry', 'Sudden total outage when a cert lapses, including for internal mTLS identities', 'Automate with ACME or an internal CA, alert at 30 / 14 / 7 days, test the renewal path'],
          ['Private key compromise', 'Impersonation; with forward secrecy past traffic stays safe', 'Keys in HSM or managed KMS, short-lived certs, rotation procedures, revocation plan'],
          ['0-RTT replay', 'Early data can be replayed', 'Allow only idempotent requests, or disable 0-RTT; idempotency keys for writes'],
          ['TLS inspection middleboxes', 'Corporate proxies that terminate TLS break pinning and mTLS and can introduce weak crypto', 'Avoid pinning in browsers; for mTLS use a path without inspection'],
          ['Debuggability', 'You cannot read traffic with tcpdump', 'Use `openssl s_client`, `curl -v`, server-side logs, and (only in test) exported session keys with Wireshark']
        ] },
        { t: 'h', text: 'What HTTPS does not protect' },
        { t: 'list', ordered: false, items: [
          "It does not hide **who you talk to**: the IP address, and the hostname via SNI and DNS queries (see [[dns]] for DoH, and ECH for SNI), are visible to the network.",
          "It does not hide **traffic patterns**: request sizes and timing leak information.",
          "It does not protect you from a **malicious or compromised server**, or from application bugs (XSS, SQL injection) ([[security-fundamentals]]).",
          "A padlock means the connection is encrypted to the owner of that domain; it does not mean the site is trustworthy. Phishing sites have valid certificates too."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Let's Encrypt** issues free, automated certificates and secures a very large fraction of the web; tools such as Certbot, Caddy (automatic HTTPS) and cert-manager in Kubernetes run ACME for you.",
          "**Cloud load balancers** (AWS ALB/NLB with ACM certificates, Google Cloud Load Balancing, Azure Front Door) terminate TLS with managed, auto-renewing certificates. An NLB can also run in passthrough mode.",
          "**CDNs** (Cloudflare, Fastly, CloudFront, Akamai) terminate TLS on edge servers near users, then maintain separate (often long-lived, pooled) connections to your origin, with options for full strict validation of the origin certificate ([[cdn]]).",
          "**Service meshes**: Istio and Linkerd enable mTLS between pods with automatically rotated certificates, typically valid for hours to a day.",
          "**Google's BeyondCorp** and similar zero-trust approaches authenticate devices with certificates and do not treat the internal network as trusted.",
          "**Payment systems**: PCI DSS requires strong cryptography for cardholder data sent over open, public networks, and many teams go further with re-encryption and mTLS inside the cardholder environment ([[cs-payment-system]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: what happens in a TLS handshake?', text: "\"The client says hello with the TLS versions and cipher suites it supports, the server name it wants and a key share for ephemeral Diffie-Hellman. The server replies with its own key share and its certificate chain, plus a signature proving it owns the private key; both sides now derive the same session keys from the Diffie-Hellman exchange. The client validates the chain up to a trusted root, checks the name and validity, then both switch to fast symmetric encryption like AES-GCM. TLS 1.3 does it in one round trip with forward secrecy mandatory; 1.2 needs two. Resumption tickets and 0-RTT shave further, with replay caveats.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: where would you terminate TLS?', text: "\"At the edge load balancer or CDN, so certificates and cipher policy live in one place and the edge can route and cache at layer 7. For sensitive data I would re-encrypt to the backends, ideally with mTLS from the mesh so services authenticate each other with short-lived certificates. I would use passthrough only if the backend must see the raw TLS session. Whatever I choose, I automate certificate renewal and alert on expiry.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"What is forward secrecy and which suites give it?\"** Ephemeral DH per session so a later key theft cannot decrypt recorded traffic; all TLS 1.3 suites, and ECDHE suites in 1.2.",
          "**\"How does a client know the certificate is valid?\"** Chain to a trusted root, signatures, dates, SAN name match, revocation and CT.",
          "**\"Why not use asymmetric crypto for everything?\"** It is orders of magnitude slower; use it only to authenticate and agree on keys.",
          "**\"What would mTLS give you in a microservice system and what does it cost?\"** Strong peer identity and encryption without shared secrets; needs issuance, rotation and a mesh or PKI.",
          "**\"How do you handle certificate rotation without downtime?\"** Overlapping validity, hot reload of certs in the proxy, automated renewal, monitoring of expiry from outside.",
          "**\"The site works for most users but fails for some old devices or API clients.\"** Missing intermediate certificate in the served chain, or lack of SNI or TLS 1.2+ support, or an expired root on old trust stores."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Give the round-trip arithmetic (TCP 1 + TLS 1.3 1 = 2 RTT before the request vs 3 for TLS 1.2), explain why termination location changes what the application sees (client IP, scheme) and where plaintext exists on your network, and mention operational realities: automated renewal, monitoring from outside, and replay safety for 0-RTT." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Letting a certificate expire.** Monitor expiry from outside (a probe that connects like a client), not only inside the renewal job; verify that automation actually reloads the new certificate.",
          "**Serving an incomplete chain.** It works in your browser (which cached or fetched the intermediate) and fails in curl, mobile apps and Java clients. Always serve leaf plus intermediates and test with `openssl s_client`.",
          "**Disabling certificate verification** (`curl -k`, `verify=False`, `InsecureSkipVerify`) \"temporarily\" in code and shipping it. This removes the authentication that makes TLS worth having.",
          "**Plain HTTP inside, trusted headers outside.** If the backend trusts `X-Forwarded-*` from anyone, clients can forge them; strip and set them at the edge.",
          "**Redirect loops and mixed content** after terminating at the LB, when the app thinks the request was HTTP. Read `X-Forwarded-Proto`.",
          "**Wildcard certificate sprawl.** One wildcard key copied to many servers widens the blast radius of a compromise; prefer per-service certificates or a mesh.",
          "**Pinning certificates in mobile apps without a rotation plan,** which bricks the app when the pinned cert changes.",
          "**Accepting 0-RTT for unsafe operations.** Treat early data as replayable.",
          "**Thinking HTTPS equals secure.** It protects the channel, not the application; authentication, authorisation, input validation and secret handling still apply."
        ] }
      ]
    }
  ],
  takeaways: [
    "TLS provides confidentiality, integrity and server authentication by combining ephemeral key exchange (to agree a secret), signatures and certificates (to prove identity) and fast symmetric AEAD encryption (for the data).",
    "TLS 1.3 needs one round trip (TLS 1.2 needs two), mandates forward secrecy via ephemeral Diffie-Hellman, drops legacy ciphers and encrypts the certificate.",
    "Clients validate a certificate chain up to a trusted root, check validity dates, the SAN name match and revocation or transparency evidence; servers must send the intermediates.",
    "Session tickets speed up reconnection; 0-RTT early data is replayable, so accept it only for idempotent requests.",
    "Terminate TLS at the edge load balancer or CDN for centralised certificates and L7 routing; re-encrypt or use mTLS inside for sensitive data; use passthrough only when the backend must hold the session.",
    "mTLS authenticates both peers with certificates and underpins zero-trust service meshes; it needs an internal CA and automatic rotation, and still requires separate authorisation.",
    "Automate certificate renewal and monitor expiry externally; expired certificates and incomplete chains are classic outages.",
    "HTTPS hides content but not the destination IP, SNI or traffic patterns, and does not make the application secure."
  ],
  interviewQuestions: [
    { q: 'Explain the TLS 1.3 handshake and how it differs from TLS 1.2.', level: 'SDE-2', hint: 'Count the round trips; key share in the first message.',
      answer: ["1.3: ClientHello carries a key share; ServerHello returns its key share, so both derive keys immediately; certificate, CertificateVerify and Finished are already encrypted; client Finished and app data follow, so 1 RTT.", "1.2: negotiation first, then key exchange in a second round trip, so 2 RTT; certificate is visible; legacy and RSA key transport possible.", "1.3 mandates ephemeral (EC)DHE for forward secrecy, removes weak ciphers, supports PSK tickets and 0-RTT.", "Total before the HTTP request: TCP 1 RTT plus TLS; QUIC merges them."] },
    { q: 'How does a browser decide that a server\'s certificate can be trusted?', level: 'SDE-2', hint: 'Chain, dates, name, revocation, CT.',
      answer: ["Builds a chain from the leaf through intermediates to a root in the trust store and verifies each signature.", "Checks validity dates, that a SAN entry matches the requested hostname, key usage constraints.", "Checks revocation (CRL, OCSP, stapled response) and Certificate Transparency SCTs.", "The server proves possession of the private key by signing the handshake transcript (CertificateVerify)."] },
    { q: 'Where would you terminate TLS in a microservice architecture handling payments, and why?', level: 'SDE-2', hint: 'Edge termination plus encryption inside.',
      answer: ["Terminate at the edge (CDN or L7 load balancer) to centralise public certificates and enable routing, WAF and caching.", "Because of sensitivity and compliance, re-encrypt to services and use mTLS inside the mesh with short-lived certificates from an internal CA, for service identity and encryption.", "Preserve client IP and scheme via forwarded headers or PROXY protocol, and strip spoofed headers at the edge.", "Automate rotation and monitor expiry; consider passthrough only for the card-data path if required."] },
    { q: 'What is forward secrecy and why does it matter if a server\'s private key leaks next year?', level: 'SDE-2', hint: 'Which key protects the session key?',
      answer: ["Session keys come from ephemeral Diffie-Hellman values that are discarded; the long-term certificate key only signs the handshake.", "An attacker who recorded traffic and later steals the long-term key cannot recompute past session keys.", "With RSA key transport, the session secret was encrypted to the long-term key, so a later leak exposes all recorded sessions.", "TLS 1.3 only allows ephemeral key exchange."] },
    { q: 'What is mTLS, and when would you choose it over API keys or JWTs between services?', level: 'SDE-2', hint: 'Identity by certificate, rotation.',
      answer: ["Both peers present certificates and prove key possession during the handshake, giving cryptographic identity and encryption without shared secrets sent over the wire.", "Good for service-to-service zero trust, B2B integrations and devices; certificates are short-lived and automatically rotated by a mesh.", "Costs: PKI, issuance, rotation, debugging; does not replace authorisation.", "Tokens (JWT) carry user or claim context; mTLS authenticates the workload. They are often combined."] }
  ],
  quiz: [
    { q: 'Your site is reachable in Chrome but fails in curl and in your Java API client with "unable to get local issuer certificate". What is the most probable cause?', options: ['TLS 1.3 is not supported by curl', 'The server does not send the intermediate certificate, and Chrome fetched or cached it while the others cannot', 'The private key does not match the certificate', 'The DNS record points to the wrong IP'], answer: 1, explain: "An incomplete chain is the classic cause: browsers can fetch missing intermediates (AIA) or reuse cached ones, while curl and Java do not. A key mismatch would fail in every client, and a wrong IP would not produce this error." },
    { q: 'An attacker records a year of encrypted traffic to your site, then steals the server\'s long-term private key. Which configuration keeps the recorded sessions safe?', options: ['RSA key transport with a 4096-bit key', 'Using HTTP/2 instead of HTTP/1.1', 'A wildcard certificate', 'Ephemeral ECDHE key exchange (all of TLS 1.3)'], answer: 3, explain: "With ephemeral DH the session keys are never derivable from the long-term key, so a later theft does not expose past sessions. RSA key transport encrypts the session secret to the long-term key, so recorded sessions become decryptable. Key length and HTTP version are irrelevant." },
    { q: 'You terminate TLS at your load balancer, and after that your login page redirects users to http:// URLs, causing loops. What should the app do?', options: ['Disable HTTPS', 'Re-issue the certificate', 'Honour X-Forwarded-Proto (or Forwarded) set by the trusted proxy when building URLs', 'Use TLS 1.2'], answer: 2, explain: "The backend sees plain HTTP from the LB and assumes the scheme is http. The proxy conveys the original scheme in X-Forwarded-Proto; the app must trust it only from the proxy. Certificates and TLS version are not involved." },
    { q: 'Which request is the safest to accept as TLS 1.3 0-RTT early data?', options: ['GET /static/catalog.json for a public resource', 'POST /payments to charge a card', 'DELETE /accounts/42', 'POST /orders with no idempotency key'], answer: 0, explain: "Early data can be replayed by an attacker, so only safe, idempotent, side-effect-free requests belong there. Payments, deletes and unkeyed creates would execute again on replay." },
    { q: 'Two services in your mesh use mTLS. A compromised pod in another namespace has network access to service B. What does mTLS give you?', options: ['Nothing, because the network is still open', 'B rejects connections that do not present a certificate issued by the mesh CA and can authorise by the caller\'s identity', 'Automatic protection against SQL injection', 'The pod cannot read any traffic ever'], answer: 1, explain: "mTLS lets B demand a valid client identity, so reachability alone is not enough; authorisation policies then restrict which identities may call. It does not prevent application-level bugs, and a compromised pod that has a legitimate identity can still use it within its allowed policies." },
    { q: 'A production outage occurs at exactly midnight UTC. All clients fail with "certificate has expired" even though auto-renewal was configured. What most likely happened?', options: ['The CA revoked the certificate', 'TLS 1.3 disables expired certificates automatically', 'The renewal succeeded on disk but the proxy never reloaded the new certificate, or renewal silently failed', 'Clients cached the old DNS record'], answer: 2, explain: "A common failure is renewal that did not run or a process that keeps the old certificate in memory until reload. Monitor the certificate actually being served from the outside. Revocation would show a different error, and DNS does not affect certificate validity." }
  ],
  flashcards: [
    { front: 'What three guarantees does TLS give?', back: 'Confidentiality (encryption), integrity (tamper detection) and authentication (the server, and optionally the client, proves its identity).' },
    { front: 'TLS 1.3 vs 1.2 round trips', back: 'TLS 1.3: 1 RTT for a new connection (0-RTT on resumption). TLS 1.2: 2 RTT. Both come on top of the TCP handshake (QUIC merges them).' },
    { front: 'Forward secrecy', back: 'Session keys come from ephemeral Diffie-Hellman, so later compromise of the long-term private key cannot decrypt recorded sessions. Mandatory in TLS 1.3.' },
    { front: 'Why asymmetric then symmetric crypto?', back: 'Asymmetric operations are slow but allow key agreement and signatures between strangers; symmetric AEAD (AES-GCM, ChaCha20-Poly1305) is fast for bulk data.' },
    { front: 'What is SNI?', back: 'Server Name Indication: the hostname the client wants, sent in the ClientHello so a server on one IP can choose the right certificate.' },
    { front: 'Certificate chain', back: 'Leaf (your server) signed by an intermediate CA signed by a root in the client trust store. The server sends leaf plus intermediates; a missing intermediate causes errors in some clients.' },
    { front: 'TLS termination vs passthrough', back: 'Termination: the LB decrypts, can route at L7. Passthrough: the LB forwards encrypted bytes at L4 and the backend terminates. Re-encrypt: terminate then open a new TLS connection to the backend.' },
    { front: 'mTLS', back: 'Mutual TLS: server and client both present certificates, giving cryptographic identity for both ends. Used for service meshes, B2B and devices; needs PKI and rotation.' },
    { front: '0-RTT early data risk', back: 'It can be replayed by an attacker, so accept only idempotent, side-effect-free requests or require idempotency keys.' },
    { front: 'OCSP stapling', back: 'The server attaches a fresh, CA-signed revocation status response to the handshake so clients need not contact the CA.' },
    { front: 'HSTS', back: 'Header telling browsers to always use HTTPS for a host for max-age seconds, preventing downgrade and sslstrip attacks after the first visit (or from the preload list).' },
    { front: 'What does HTTPS not hide?', back: 'Destination IP and (via SNI and DNS) hostname, traffic timing and sizes. It also does not protect against compromised servers or application bugs.' }
  ],
  resources: [
    { title: 'The Illustrated TLS 1.3 Connection', url: 'https://tls13.xargs.org', type: 'article', author: 'Michael Driscoll', why: 'Every byte of a real TLS 1.3 handshake annotated; the best way to make the abstract messages concrete.', free: true },
    { title: 'The Illustrated TLS 1.2 Connection', url: 'https://tls12.xargs.org', type: 'article', author: 'Michael Driscoll', why: 'Same treatment for 1.2 so you can compare the two handshakes message by message.', free: true },
    { title: 'RFC 8446: TLS 1.3', url: 'https://www.rfc-editor.org/rfc/rfc8446', type: 'docs', author: 'IETF', why: 'Authoritative specification; section 2 is a readable overview of the protocol.', free: true },
    { title: 'High Performance Browser Networking: TLS', url: 'https://hpbn.co/transport-layer-security-tls/', type: 'book', author: 'Ilya Grigorik', why: 'Performance-oriented view: handshake cost, session resumption, certificate chain length.', free: true },
    { title: 'MDN: Transport Layer Security', url: 'https://developer.mozilla.org/en-US/docs/Web/Security/Transport_Layer_Security', type: 'docs', author: 'MDN', why: 'Beginner-friendly summary of what TLS does and how browsers use it.', free: true }
  ],
  viz: ['tls-handshake']
});
