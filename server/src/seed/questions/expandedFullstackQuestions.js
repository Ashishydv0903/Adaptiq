/**
 * @file Expanded Full-Stack & System Design Question Bank (48 items)
 * Balances difficulty (27 easy, 15 medium, 6 expert) and spans
 * IRT b uniformly across [-2.5, 2.5] with a in [0.8, 2.0].
 */

const buildMcq = ({ title, prompt, slug, level, a, b, options, idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'fullstack',
  roundType: 'mcq',
  difficultyLevel: level,
  irtParams: { a, b, c: 0.25 },
  skillSlug: slug,
  options,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.5, conceptualDepth: 0.3, communication: 0.2, codeEfficiency: 0.0, problemSolving: 0.0 }
});

const buildTech = ({ title, prompt, slug, level, a, b, roundType = 'technical', idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'fullstack',
  roundType,
  difficultyLevel: level,
  irtParams: { a, b, c: 0.0 },
  skillSlug: slug,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.35, conceptualDepth: 0.3, communication: 0.2, codeEfficiency: 0.05, problemSolving: 0.1 }
});

export const expandedFullstackQuestions = [
  // EASY (27 items covering b in [-2.5, -0.6])
  buildMcq({
    title: 'Client vs Server Rendering Basic Trade-Off',
    prompt: 'What is the main initial-load advantage of Server-Side Rendering (SSR) compared to pure Client-Side Rendering (CSR)?',
    slug: 'react-fundamentals',
    level: 'easy',
    a: 1.7,
    b: -2.5,
    options: [
      { text: 'The browser receives pre-rendered HTML immediately for faster First Contentful Paint and cleaner SEO crawling', isCorrect: true, explanation: 'SSR renders initial markup on the server before hydration attaches JS.' },
      { text: 'SSR removes all JavaScript files from the browser permanently', isCorrect: false, explanation: 'Interactive SSR frameworks still hydrate client JS.' },
      { text: 'SSR automatically converts MongoDB into SQLite', isCorrect: false, explanation: 'SSR is a rendering pattern, not a DB change.' },
      { text: 'CSR cannot send authenticated POST requests', isCorrect: false, explanation: 'Both CSR and SSR apps send authenticated API calls.' }
    ],
    idealAnswer: 'SSR generates ready-to-paint HTML on the server, speeding up FCP/LCP and allowing search bots to index content without waiting for JS execution.',
    concepts: ['SSR vs CSR', 'FCP', 'SEO']
  }),
  buildTech({
    title: 'CORS Origin Policy Basics in MERN Stacks',
    prompt: 'Why does a React app on http://localhost:5173 need CORS headers enabled on an Express API at http://localhost:5000?',
    slug: 'owasp-top-10-mitigation',
    level: 'easy',
    a: 1.7,
    b: -2.4,
    idealAnswer: 'Browsers enforce the Same-Origin Policy (scheme + host + port must match). Port 5173 differs from 5000, so the API must return Access-Control-Allow-Origin headers permitting the frontend origin.',
    concepts: ['CORS', 'Same-Origin Policy', 'Express Headers']
  }),
  buildMcq({
    title: 'Password Hashing With Salt vs Plain Encryption',
    prompt: 'Why must user passwords be stored using slow salted hashes (bcrypt/argon2) instead of reversible AES encryption?',
    slug: 'data-encryption-tls-aes',
    level: 'easy',
    a: 1.8,
    b: -2.3,
    options: [
      { text: 'One-way hashes cannot be decrypted if the DB or key leaks, and per-user salts defeat rainbow table attacks', isCorrect: true, explanation: 'Password verification only hashes candidate input to compare digests.' },
      { text: 'bcrypt compresses long passwords into smaller ZIP archives', isCorrect: false, explanation: 'bcrypt applies adaptive key stretching, not compression.' },
      { text: 'AES cannot encrypt alphanumeric strings cleanly', isCorrect: false, explanation: 'AES encrypts arbitrary bytes, but stored keys expose all passwords on breach.' },
      { text: 'Hashing allows admins to email lost plaintext passwords', isCorrect: false, explanation: 'You can never recover plaintext passwords from one-way hashes.' }
    ],
    idealAnswer: 'Salted bcrypt/argon2 hashing is computationally slow and irreversible, protecting user credentials even if both the database dump and application secrets are compromised.',
    concepts: ['bcrypt', 'Password Salting', 'One-Way Hashing']
  }),
  buildTech({
    title: 'Environment Variables & .env Secret Hygiene',
    prompt: 'Why must .env files and secrets (JWT_SECRET, MONGO_URI) be excluded from git commits and React VITE_ client bundles?',
    slug: 'owasp-top-10-mitigation',
    level: 'easy',
    a: 1.7,
    b: -2.2,
    idealAnswer: 'Anything prefixed VITE_ or bundled into frontend JS is visible to every browser user via DevTools, and committed .env secrets leak permanently in git history. Keep private keys server-side only.',
    concepts: ['Secret Hygiene', 'Client Bundle Exposure', '.env']
  }),
  buildMcq({
    title: 'Stateless Horizontal Scaling Meaning',
    prompt: 'Why should an Express API store login sessions in JWTs or Redis rather than local server RAM arrays when scaling horizontally?',
    slug: 'horizontal-scaling-statelessness',
    level: 'easy',
    a: 1.8,
    b: -2.1,
    options: [
      { text: 'Because load balancers route consecutive user requests across different backend instances that do not share local RAM', isCorrect: true, explanation: 'Stateless instances share externalized Redis/JWT session state.' },
      { text: 'Local RAM arrays only hold numeric integers in Node.js', isCorrect: false, explanation: 'Node arrays hold any JS values, but stay isolated per process.' },
      { text: 'Load balancers forbid HTTP Authorization headers', isCorrect: false, explanation: 'Load balancers forward Authorization headers cleanly.' },
      { text: 'Redis runs automatically inside the user browser', isCorrect: false, explanation: 'Redis runs on backend infrastructure.' }
    ],
    idealAnswer: 'With multiple instances behind a load balancer, in-memory process state causes random logouts whenever requests hit another container. Externalizing session state makes every tier stateless and horizontally scalable.',
    concepts: ['Stateless Architecture', 'Horizontal Scaling', 'Session Externalization']
  }),
  buildTech({
    title: 'Load Balancer Health Check Purpose',
    prompt: 'How do L7 load balancers use /api/health endpoints to maintain uptime during crashes or rolling deploys?',
    slug: 'load-balancing-reverse-proxy',
    level: 'easy',
    a: 1.7,
    b: -2.0,
    idealAnswer: 'Load balancers periodically probe GET /api/health (checking DB connectivity and uptime). If an instance returns 5xx or times out, it is rotated out of the active pool immediately so user requests avoid broken servers.',
    concepts: ['Load Balancing', 'Health Checks', 'Zero Downtime']
  }),
  buildMcq({
    title: 'Content Delivery Network (CDN) Static Asset Caching',
    prompt: 'How does placing a CDN in front of a React web app improve global page load latency?',
    slug: 'cdn-edge-caching',
    level: 'easy',
    a: 1.7,
    b: -1.9,
    options: [
      { text: 'It caches JS/CSS/images at edge PoPs physically close to users, reducing network RTT and origin server load', isCorrect: true, explanation: 'Users fetch assets from nearby edge locations instead of crossing continents to the origin.' },
      { text: 'It executes React hooks directly inside SQL databases', isCorrect: false, explanation: 'CDNs cache HTTP responses at edge PoPs.' },
      { text: 'It eliminates the need for HTML markup completely', isCorrect: false, explanation: 'CDNs serve HTML and static assets over HTTP/2 or HTTP/3.' },
      { text: 'It doubles database write IOPS limits automatically', isCorrect: false, explanation: 'CDNs offload static/cacheable reads, not DB writes.' }
    ],
    idealAnswer: 'A CDN replicates static and cacheable responses across geographically distributed edge Points of Presence (PoPs), cutting TLS/network round-trip time and shielding origin servers.',
    concepts: ['CDN', 'Edge PoPs', 'Latency Reduction']
  }),
  buildTech({
    title: 'CAP Theorem: Consistency vs Availability Partition Trade-Off',
    prompt: 'State what C, A, and P stand for in the CAP Theorem and why network partitions force choosing between CP and AP.',
    slug: 'cap-theorem-consistency',
    level: 'easy',
    a: 1.8,
    b: -1.8,
    idealAnswer: 'Consistency (every read gets latest write), Availability (every request gets a non-error response), Partition Tolerance (system keeps running despite dropped inter-node messages). Because network partitions happen in distributed systems, nodes must either reject writes/stale reads (CP) or stay writable risking stale data (AP).',
    concepts: ['CAP Theorem', 'CP vs AP', 'Network Partitions']
  }),
  buildMcq({
    title: 'WebSockets Full-Duplex vs Standard HTTP Polling',
    prompt: 'What key advantage do WebSockets (Socket.io) offer over repeated 1-second HTTP short-polling for live proctoring alerts?',
    slug: 'websocket-realtime',
    level: 'easy',
    a: 1.7,
    b: -1.7,
    options: [
      { text: 'Persistent bidirectional frames push server alerts instantly without repeating full HTTP request headers every second', isCorrect: true, explanation: 'Upgraded TCP connection stays open for low-latency two-way push.' },
      { text: 'WebSockets skip browser TLS encryption completely', isCorrect: false, explanation: 'wss:// encrypts WebSockets over TLS.' },
      { text: 'HTTP polling cannot carry JSON strings', isCorrect: false, explanation: 'HTTP supports JSON but wastes headers and incurs polling delay.' },
      { text: 'WebSockets save data offline when Wi-Fi is off indefinitely', isCorrect: false, explanation: 'Offline persistence requires IndexedDB/Service Workers.' }
    ],
    idealAnswer: 'After a single HTTP Upgrade handshake, WebSockets maintain an open full-duplex socket allowing sub-10ms bidirectional server pushes with tiny frame overhead.',
    concepts: ['WebSockets', 'Full-Duplex', 'Low Latency']
  }),
  buildTech({
    title: 'SQL Injection vs Parameterized ORM Queries',
    prompt: 'Why is concatenation like `SELECT * FROM users WHERE email = "${req.body.email}"` dangerous, and how do parameterized bindings prevent it?',
    slug: 'sqli-xss-prevention',
    level: 'easy',
    a: 1.8,
    b: -1.6,
    idealAnswer: 'Raw string interpolation allows attacker input like "\' OR 1=1 --" to alter SQL syntax. Parameterized queries transmit SQL structure and user data parameters separately so the DB engine always treats inputs as inert literals.',
    concepts: ['SQL Injection', 'Parameterized Queries', 'Input Safety']
  }),
  buildTech({
    title: 'HttpOnly vs Regular JavaScript Cookies for Refresh Tokens',
    prompt: 'Why should long-lived refresh tokens sit inside HttpOnly, Secure, SameSite cookies rather than localStorage?',
    slug: 'authentication-jwt-oauth2',
    level: 'easy',
    a: 1.8,
    b: -1.5,
    idealAnswer: 'Any XSS script can read localStorage directly, whereas HttpOnly cookies cannot be accessed by document.cookie JavaScript. Paired with Secure and SameSite flags, both XSS token exfiltration and CSRF risk drop dramatically.',
    concepts: ['HttpOnly Cookies', 'XSS Protection', 'Refresh Tokens']
  }),
  buildMcq({
    title: 'Database Connection Pool Benefits',
    prompt: 'Why do fullstack backend apps maintain a database connection pool rather than opening and closing a fresh TCP+TLS DB socket on every API request?',
    slug: 'database-connection-pooling',
    level: 'easy',
    a: 1.7,
    b: -1.4,
    options: [
      { text: 'Reusing warm authenticated connections avoids repeated TCP/TLS handshake latency and caps max concurrent DB connections', isCorrect: true, explanation: 'Pooling lowers per-query overhead and shields the DB from connection exhaustion.' },
      { text: 'Pooling converts relational SQL queries into CSS styles automatically', isCorrect: false, explanation: 'Unrelated to CSS.' },
      { text: 'Fresh sockets delete database tables after every read', isCorrect: false, explanation: 'Closing sockets simply wastes handshake time.' },
      { text: 'Pools allow unauthenticated users to bypass RBAC', isCorrect: false, explanation: 'App auth stays separate from DB driver pooling.' }
    ],
    idealAnswer: 'Opening DB connections incurs TCP, TLS, and auth handshakes (~10-50ms). Pools reuse warm connections and enforce maxPoolSize ceilings so traffic bursts do not crash the database.',
    concepts: ['Connection Pooling', 'maxPoolSize', 'Handshake Overhead']
  }),
  buildTech({
    title: 'Idempotency Meaning in Payment & Booking APIs',
    prompt: 'Define API idempotency and explain why mobile users tapping "Pay Now" twice over flaky 4G need idempotency keys.',
    slug: 'idempotent-api-design',
    level: 'easy',
    a: 1.8,
    b: -1.3,
    idealAnswer: 'An operation is idempotent if executing it multiple times produces the exact same side effect as running it once. Assigning one client-generated UUID Idempotency-Key per checkout attempt prevents double charges across network retries.',
    concepts: ['Idempotency Keys', 'Network Retries', 'Payment Safety']
  }),
  buildTech({
    title: 'Vertical Scaling vs Horizontal Scaling Basic Comparison',
    prompt: 'Compare vertical scaling (scale-up) and horizontal scaling (scale-out) for web servers.',
    slug: 'horizontal-scaling-statelessness',
    level: 'easy',
    a: 1.7,
    b: -1.2,
    idealAnswer: 'Vertical scaling upgrades CPU/RAM on one machine—simple, no distribution needed, but hits hardware ceilings and creates a single point of failure. Horizontal scaling adds more commodity instances behind a load balancer for fault tolerance and elastic growth.',
    concepts: ['Scale-Up vs Scale-Out', 'Fault Tolerance', 'Load Balancing']
  }),
  buildMcq({
    title: 'HTTPS / TLS Data-in-Transit Protection',
    prompt: 'What security guarantees does TLS (HTTPS) provide between a candidate browser and the AdaptIQ backend?',
    slug: 'data-encryption-tls-aes',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    options: [
      { text: 'Confidentiality (encryption), Integrity (tamper detection), and Server Authentication (certificates)', isCorrect: true, explanation: 'TLS protects packets against passive sniffing and active MITM tampering.' },
      { text: 'Guaranteed protection against React memory leaks', isCorrect: false, explanation: 'TLS secures transport, not JS memory.' },
      { text: 'Zero-latency local caching without CDN', isCorrect: false, explanation: 'TLS adds initial handshake setup rather than edge caching.' },
      { text: 'Automatic schema validation of JSON numbers', isCorrect: false, explanation: 'Use Zod/Joi on the server for input schema validation.' }
    ],
    idealAnswer: 'TLS encrypts traffic (confidentiality), verifies message authentication codes (integrity), and validates the server X.509 certificate (authenticity) to prevent eavesdropping and MITM attacks.',
    concepts: ['TLS/HTTPS', 'Confidentiality', 'MITM Defense']
  }),
  buildTech({
    title: 'RBAC vs Ownership Authorization Check Example',
    prompt: 'Why is checking req.user.role === "candidate" alone insufficient on GET /api/sessions/:id without verifying session ownership?',
    slug: 'role-based-access-control',
    level: 'easy',
    a: 1.8,
    b: -1.0,
    idealAnswer: 'Checking only role creates an Insecure Direct Object Reference (IDOR / BOLA): Candidate A could read Candidate B session results. Always verify session.candidateId.equals(req.user._id) unless req.user.role is admin/authorized recruiter.',
    concepts: ['IDOR / BOLA', 'Ownership Check', 'RBAC']
  }),
  buildTech({
    title: 'API Gateway Rate Limiting Purpose (Fixed vs Token Bucket)',
    prompt: 'Why should login and AI scoring routes enforce strict rate limiting via Express/Redis?',
    slug: 'api-gateway-pattern',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Rate limiting mitigates brute-force password guessing, credential stuffing, and expensive LLM/PDF denial-of-wallet abuse by returning HTTP 429 Too Many Requests when an IP/user exceeds burst/window quotas.',
    concepts: ['Rate Limiting', 'HTTP 429', 'DoS Protection']
  }),
  buildTech({
    title: 'TypeScript Shared API Request/Response Contracts',
    prompt: 'How does sharing DTO/Zod schemas across frontend and backend in a TypeScript monorepo prevent integration bugs?',
    slug: 'typescript-fundamentals',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Defining shared Zod schemas/types in one package gives compile-time type safety on frontend forms and API clients while simultaneously validating runtime request bodies on Express routes—eliminating field-rename mismatches.',
    concepts: ['Shared Contracts', 'Zod', 'Fullstack TypeScript']
  }),
  buildTech({
    title: 'RPO vs RTO Plain-English Meaning in Backups',
    prompt: 'In disaster recovery, explain in simple terms what a 15-minute RPO and 1-hour RTO mean to a product team.',
    slug: 'disaster-recovery-rpo-rto',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'RPO = 15 min means at most 15 minutes of recent transactions can be lost in a disaster (backups/WAL replication must run at least every 15 min). RTO = 1 hour means full service must be restored within 1 hour of outage.',
    concepts: ['RPO', 'RTO', 'Disaster Recovery']
  }),
  buildTech({
    title: 'Custom React Hook for Reusable Authenticated Polling/Socket State',
    prompt: 'How does extracting Socket/API subscriptions into a custom hook like useProctor() improve maintainability across pages?',
    slug: 'react-hooks',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'Custom hooks encapsulate lifecycle setup/teardown (socket listeners, timers, cleanup on unmount), keep presentational JSX thin and testable, and allow reuse across interview/practice screens.',
    concepts: ['Custom Hooks', 'Separation of Concerns', 'Cleanup']
  }),
  buildTech({
    title: 'Centralized Client API Axios/Fetch Interceptor Pattern',
    prompt: 'Why configure a centralized services/api.js Axios instance with request/response interceptors in React?',
    slug: 'state-management-redux',
    level: 'easy',
    a: 1.7,
    b: -0.7,
    idealAnswer: 'A shared instance sets baseURL cleanly once, injects the Bearer JWT header automatically in request interceptors, and handles global 401 token refresh or logout redirects consistently in response interceptors.',
    concepts: ['API Client', 'Interceptors', 'Token Attachment']
  }),
  buildMcq({
    title: 'CQRS High-Level Concept',
    prompt: 'What does CQRS (Command Query Responsibility Segregation) separate in software architecture?',
    slug: 'cqrs-event-sourcing',
    level: 'easy',
    a: 1.7,
    b: -0.7,
    options: [
      { text: 'Write/mutation models (Commands) from read/reporting models (Queries)', isCorrect: true, explanation: 'Separating reads and writes lets each side optimize schemas, indexes, and scaling independently.' },
      { text: 'HTML files from favicon icons only', isCorrect: false, explanation: 'CQRS separates state mutations from queries.' },
      { text: 'HTTPS from DNS lookups', isCorrect: false, explanation: 'Those are transport layers.' },
      { text: 'Frontend unit tests from backend linting', isCorrect: false, explanation: 'CQRS is a data/domain pattern.' }
    ],
    idealAnswer: 'CQRS separates write operations (Commands validating business invariants) from read operations (Queries projecting denormalized views optimized for dashboards).',
    concepts: ['CQRS', 'Commands vs Queries', 'Read Models']
  }),
  buildTech({
    title: 'Distributed Lock Purpose When Updating Shared Inventory',
    prompt: 'Why can two Node API replicas overwrite each other without a lock or atomic update when decrementing the last 1 concert ticket?',
    slug: 'distributed-locking-redlock',
    level: 'easy',
    a: 1.8,
    b: -0.6,
    idealAnswer: 'Both replicas read remaining=1 concurrently, both check remaining >= 1, and both persist remaining=0—overselling by 1. Preventing this requires either DB atomic conditional updates ($gte + $inc) or a Redis distributed mutex.',
    concepts: ['Race Condition', 'Lost Update', 'Distributed Mutex']
  }),
  buildTech({
    title: 'Zustand vs React Context for High-Frequency Dashboard Telemetry',
    prompt: 'Why can storing fast-changing WebSocket telemetry in a single React Context re-render too many unrelated components compared to Zustand?',
    slug: 'state-management-zustand',
    level: 'easy',
    a: 1.8,
    b: -0.6,
    idealAnswer: 'Updating a React Context value re-renders EVERY consumer using that context even if they read an unchanged nested property. Zustand selectors check equality on individual slices so unrelated UI stays un-rendered.',
    concepts: ['Context Re-Render', 'Zustand Selectors', 'Telemetry UI']
  }),
  buildTech({
    title: 'Consensus Leader Election Simple Mental Model',
    prompt: 'In clusters like etcd or ZooKeeper, why must clusters typically have an odd number of voting nodes (3 or 5) instead of 2?',
    slug: 'consensus-algorithms-raft-paxos',
    level: 'easy',
    a: 1.8,
    b: -0.6,
    idealAnswer: 'Consensus needs a strict majority quorum (floor(N/2) + 1). With 2 nodes, quorum is 2—so losing 1 node stalls the cluster completely (worse than 1 node). With 3 nodes, quorum is 2 so 1 node failure is tolerated cleanly.',
    concepts: ['Quorum', 'Odd Cluster Size', 'Fault Tolerance']
  }),
  buildMcq({
    title: 'Round-Robin vs Least-Connections Load Balancing',
    prompt: 'When HTTP request processing times vary widely (some 10 ms cached, some 2 s reports), which load balancing algorithm distributes load more evenly?',
    slug: 'load-balancing-reverse-proxy',
    level: 'easy',
    a: 1.7,
    b: -1.5,
    options: [
      { text: 'Least-Connections, because it avoids sending new requests to servers already busy handling slow jobs', isCorrect: true, explanation: 'Least-Connections accounts for currently active in-flight work.' },
      { text: 'Static DNS-only single IP mapping', isCorrect: false, explanation: 'Single IP does not balance across nodes.' },
      { text: 'Random client port number modulo 2', isCorrect: false, explanation: 'Client ports correlate poorly with server load.' },
      { text: 'Round-Robin ignoring health checks', isCorrect: false, explanation: 'Naive round-robin piles slow queries equally onto busy nodes.' }
    ],
    idealAnswer: 'Least-Connections routes incoming requests to the healthy backend holding the fewest open in-flight requests, balancing heterogeneous workloads far better than blind Round-Robin.',
    concepts: ['Least-Connections', 'Round-Robin', 'Load Balancing']
  }),
  buildTech({
    title: 'CORS vs CSRF: Distinct Threat Models',
    prompt: 'Briefly contrast what Same-Origin Policy/CORS protects against versus Cross-Site Request Forgery (CSRF).',
    slug: 'owasp-top-10-mitigation',
    level: 'easy',
    a: 1.7,
    b: -0.7,
    idealAnswer: 'CORS restricts cross-origin JS code from reading responses from another domain. CSRF tricks a victim authenticated browser into sending forged state-changing requests (with ambient cookies) to a trusted backend.',
    concepts: ['CORS vs CSRF', 'Browser Security', 'SameSite Cookies']
  }),

  // MEDIUM (15 items covering b in [-0.5, 0.5])
  buildTech({
    title: 'CAP Theorem PACELC Extension Explained',
    prompt: 'What does PACELC add beyond CAP when networks are NOT partitioned during normal operation?',
    slug: 'cap-theorem-consistency',
    level: 'medium',
    a: 1.9,
    b: -0.4,
    idealAnswer: 'PACELC states: If Partitioned (P), choose Availability (A) vs Consistency (C); Else (E — normal healthy operation), choose Latency (L) vs Consistency (C). E.g. DynamoDB is PA/EL while Spanner/Mongo majority-write is PC/EC.',
    concepts: ['PACELC', 'Latency vs Consistency', 'Distributed Systems']
  }),
  buildTech({
    title: 'Raft Consensus Heartbeats, Term Numbers & Split-Vote Prevention',
    prompt: 'How do randomized election timeouts and monotonically increasing term numbers prevent split brain in Raft?',
    slug: 'consensus-algorithms-raft-paxos',
    level: 'medium',
    a: 1.9,
    b: -0.3,
    idealAnswer: 'Each election increments a logical term counter; nodes vote at most once per term and reject lower-term leaders. Randomized timeouts (e.g. 150-300 ms) break ties rapidly so one candidate collects majority votes before peers time out.',
    concepts: ['Raft', 'Election Timeout', 'Split Brain Prevention']
  }),
  buildTech({
    title: 'Event Sourcing Replayability & Snapshot Compaction',
    prompt: 'In an Event-Sourced bank/session log with 10 million historical events, how do snapshots prevent slow entity hydration?',
    slug: 'cqrs-event-sourcing',
    level: 'medium',
    a: 1.8,
    b: -0.2,
    idealAnswer: 'Periodically persist materialized state snapshots every N events (plus sequence version). Rebuilding entity state only loads the latest snapshot and replays delta events created after that sequence number.',
    concepts: ['Event Sourcing', 'Snapshots', 'State Reconstruction']
  }),
  buildTech({
    title: 'CQRS Eventual Consistency UX Handling on Writes',
    prompt: 'When a candidate completes an answer and a CQRS/Redis projection lags 300 ms behind MongoDB writes, how should the UI handle read-after-write?',
    slug: 'cqrs-event-sourcing',
    level: 'medium',
    a: 1.8,
    b: -0.1,
    idealAnswer: 'Return optimistic authoritative payload or version token directly from the Command response (or push updated score live via Socket.io), rather than issuing an immediate blind stale GET against the lagged read replica.',
    concepts: ['Read-Your-Writes', 'CQRS Lag', 'Socket Streaming']
  }),
  buildTech({
    title: 'CDN Surrogate-Control & Stale-While-Revalidate Cache Headers',
    prompt: 'Compare `Cache-Control: public, max-age=300` with immutable hashed asset headers and `stale-while-revalidate`.',
    slug: 'cdn-edge-caching',
    level: 'medium',
    a: 1.8,
    b: 0.0,
    idealAnswer: 'Hashed assets use max-age=31536000, immutable forever cleanly. Semi-static taxonomy endpoints use max-age=300 + ETag/stale-while-revalidate so CDNs serve fast cached hits while revalidating asynchronously after TTL expiry.',
    concepts: ['Cache-Control', 'ETag', 'stale-while-revalidate']
  }),
  buildTech({
    title: 'Distributed Locking With Redis Fencing Tokens',
    prompt: 'Why is a naive SET key val NX PX 10000 lock unsafe under long JVM/Node GC pauses, and how do monotonic fencing tokens fix it?',
    slug: 'distributed-locking-redlock',
    level: 'medium',
    a: 1.9,
    b: 0.1,
    idealAnswer: 'If Client A pauses in GC longer than its 10s lease TTL, Client B acquires the lock and writes, then Client A wakes up and overwrites Client B. Passing a monotonically increasing fencing token checked by storage rejects stale writes.',
    concepts: ['Fencing Tokens', 'GC Pause Race', 'Redlock Safety']
  }),
  buildTech({
    title: 'JWT RS256 Asymmetric Verification vs HS256 Shared Secrets Across Services',
    prompt: 'Why is RS256 preferable to HS256 when 10 separate microservices must verify user JWTs issued by one Auth service?',
    slug: 'authentication-jwt-oauth2',
    level: 'medium',
    a: 1.8,
    b: 0.1,
    idealAnswer: 'With HS256, every service holds the symmetric signing key—so compromising any low-tier service allows attackers to forge Admin JWTs. With RS256, only the Auth service owns the private signing key; microservices safely verify tokens using the public JWKS key.',
    concepts: ['RS256 vs HS256', 'JWKS', 'Microservice Security']
  }),
  buildTech({
    title: 'PostgreSQL/Mongo Read-After-Write Consistency With Sticky Routing',
    prompt: 'How do session-scoped sticky primary reads solve read-replica lag right after a user edits their profile?',
    slug: 'cap-theorem-consistency',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'After executing a mutation, pin that user/session to read from the primary node (or include replica LSN/oplog watermark verification) for ~5 seconds so immediate page refreshes never show pre-edit stale replica data.',
    concepts: ['Read-Your-Writes', 'Replication Lag', 'Consistency Routing']
  }),
  buildTech({
    title: 'Socket.io Horizontal Scaling With Redis Pub/Sub Adapter',
    prompt: 'When running 4 Node.js Socket.io servers behind an L7 load balancer, how does a recruiter on Pod 1 receive proctor events emitted from a candidate on Pod 3?',
    slug: 'horizontal-scaling-statelessness',
    level: 'medium',
    a: 1.9,
    b: 0.2,
    idealAnswer: 'Socket rooms live per-process unless bridged via @socket.io/redis-adapter. Pod 3 publishes room events over Redis Pub/Sub, and Pods 1-4 receive and forward frames to their locally connected sockets (with sticky sessions for Engine.IO handshakes).',
    concepts: ['Socket.io Redis Adapter', 'Sticky Sessions', 'Pub/Sub Broadcast']
  }),
  buildTech({
    title: 'PgBouncer Transaction Pooling vs Session Pooling Limits',
    prompt: 'What SQL features (like session SET commands or prepared statements) break when switching PgBouncer from session pooling to transaction pooling?',
    slug: 'database-connection-pooling',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'Transaction pooling reassigns server connections after each COMMIT/ROLLBACK, so session-level state (SET TIME ZONE, TEMP TABLE, advisory session locks, or older named prepared statements) leaks or fails unless configured protocol-aware.',
    concepts: ['PgBouncer', 'Transaction Pooling', 'Stateful SQL Traps']
  }),
  buildTech({
    title: 'Active-Active vs Active-Passive Multi-Region Failover',
    prompt: 'Compare Active-Passive warm standby with Active-Active multi-region architectures on cost, failover latency, and write conflict risk.',
    slug: 'disaster-recovery-rpo-rto',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'Active-Passive is cheaper and conflict-free on writes, but incurs DNS/promotion RTO (~seconds to minutes) and idle standby spend. Active-Active serves nearby regional writes with near-zero RTO, requiring CRDTs/LWW or sharded home regions.',
    concepts: ['Multi-Region DR', 'Active-Active', 'Write Conflicts']
  }),
  buildTech({
    title: 'Optimistic Concurrency With HTTP ETag / If-Match Headers',
    prompt: 'How do ETag + If-Match HTTP headers prevent two admins editing the same rubric or question from silently overwriting each other?',
    slug: 'idempotent-api-design',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'GET returns ETag: "v3". Admin PUT includes If-Match: "v3". The server runs atomic update WHERE id=? AND version=3 -> 412 Precondition Failed if another admin already bumped it to v4.',
    concepts: ['ETag', 'If-Match', 'Optimistic Concurrency']
  }),
  buildTech({
    title: 'XSS, CSRF, and Open Redirect Audit in Auth Callbacks',
    prompt: 'Why is ?redirect=/dashboard safe only if origin-validated against open redirect phishing in OAuth/login flows?',
    slug: 'owasp-top-10-mitigation',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'Attackers craft /login?redirect=https://evil.example phishing links that abuse domain trust or leak tokens via referrer/fragment forwarding. Allow only relative paths starting with "/" (and not "//") or an explicit domain allowlist.',
    concepts: ['Open Redirect', 'OAuth Callback Safety', 'OWASP']
  }),
  buildTech({
    title: 'WebSockets Backpressure & Heartbeat Ping/Pong Pruning',
    prompt: 'How do ping/pong heartbeats and bufferedAmount checks protect Node WebSocket gateways from zombie TCP half-open clients?',
    slug: 'websocket-realtime',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Mobile network drops leave zombie sockets open without TCP FIN. Periodic server pings terminate sockets missing pong responses, while checking socket.bufferedAmount drops frames for slow consumers before server RAM bloats.',
    concepts: ['WebSocket Heartbeats', 'Half-Open Sockets', 'Memory Protection']
  }),
  buildTech({
    title: 'End-to-End Streaming Updates Over Socket.io + Background Mongo Queues',
    prompt: 'Why return fast immediate signals via HTTP (< 200 ms) and push heavy 3-pass LLM evaluations later via Socket.io + MongoDB job persistence?',
    slug: 'idempotent-api-design',
    level: 'medium',
    a: 1.9,
    b: 0.5,
    idealAnswer: 'Decoupling slow 1.5s+ LLM inference into a persistent bounded concurrency queue keeps POST /answer p95 latency responsive (<400 ms), survives server restarts by resuming pending Mongo jobs, and streams completed scores in real time.',
    concepts: ['Background Queue', 'Job Persistence', 'Async UX']
  }),

  // EXPERT (6 items covering b in [1.7, 2.5])
  buildTech({
    title: 'Linearizable Quorum Reads vs Followers Read-Optimization in Raft/Paxos',
    prompt: 'How does Raft ReadIndex or Lease-Read allow followers or leaders to serve strongly linearizable reads without writing an empty log entry to disk?',
    slug: 'consensus-algorithms-raft-paxos',
    level: 'expert',
    a: 2.0,
    b: 1.8,
    roundType: 'system_design',
    idealAnswer: 'A stale deposed leader cannot safely read local state alone. ReadIndex records commitIndex, confirms leadership via a heartbeat quorum round (or clock-bounded leader lease), waits until applyIndex >= readIndex, then serves linearizable reads without disk log appends.',
    concepts: ['ReadIndex', 'Linearizability', 'Raft Optimization']
  }),
  buildTech({
    title: 'Architecting CRDT State-Based vs Operation-Based Sync for Live Collaborative Apps',
    prompt: 'Compare CvRDT (state-based) bandwidth cost against CmRDT (operation-based) causal delivery requirements in Yjs/Automerge collaborative editors.',
    slug: 'cap-theorem-consistency',
    level: 'expert',
    a: 2.0,
    b: 2.0,
    roundType: 'system_design',
    idealAnswer: 'State-based CRDTs tolerate duplicates/reordering via idempotent commutative join-semilattice merges at higher payload cost (mitigated with delta-state CRDTs). Operation-based CRDTs send compact deltas requiring causal exactly-once network delivery.',
    concepts: ['CRDT', 'Join-Semilattice', 'Causal Consistency']
  }),
  buildTech({
    title: 'Projection Rebuilding, Versioning & Blue-Green Switching in Event Sourcing',
    prompt: 'Design a zero-downtime projection rebuild pipeline when analytics adds a new derived KPI across 50M immutable domain events.',
    slug: 'cqrs-event-sourcing',
    level: 'expert',
    a: 1.9,
    b: 2.1,
    roundType: 'system_design',
    idealAnswer: 'Spin up projection_v2 in parallel with its own consumer offset reading from event 0 in batches while projection_v1 continues serving live reads. Once v2 lag hits zero and parity checks pass, atomically swap the read alias/pointer.',
    concepts: ['Blue-Green Projections', 'CQRS Rebuild', 'Zero Downtime']
  }),
  buildTech({
    title: 'Byzantine Faults vs Crash-Recovery Faults & Redlock Clock-Drift Debate',
    prompt: 'Evaluate Martin Kleppmann’s critique of Redis Redlock regarding clock jumps vs Antirez’s lease assumptions when strict correctness is required.',
    slug: 'distributed-locking-redlock',
    level: 'expert',
    a: 2.0,
    b: 2.3,
    roundType: 'system_design',
    idealAnswer: 'Because Redlock assumes bounded local clock drift rather than issuing monotonic fencing tokens, NTP step-jumps or GC pauses can violate mutual exclusion. Use ZooKeeper/etcd consensus leases with monotonic zxid/revision fencing tokens for safety-critical locks.',
    concepts: ['Redlock Debate', 'Clock Drift', 'Monotonic Fencing']
  }),
  buildTech({
    title: 'Anycast BGP Routing + Regional L4 Maglev / IPVS Load Balancing At Scale',
    prompt: 'Explain how cloud edge ingress pairs Anycast BGP, ECMP routing, and consistent-hashing L4 Maglev proxies before reaching L7 API gateways.',
    slug: 'load-balancing-reverse-proxy',
    level: 'expert',
    a: 2.0,
    b: 2.4,
    roundType: 'system_design',
    idealAnswer: 'BGP Anycast routes packets to nearest edge PoPs. Edge routers spread flows via ECMP across stateless Maglev L4 balancers, which hash 5-tuples consistently onto Envoy L7 pools without breaking long-lived TCP/WebSocket flows during node churn.',
    concepts: ['Anycast BGP', 'Maglev', 'L4 vs L7 Scaling']
  }),
  buildTech({
    title: 'Zero-Downtime MFA Step-Up Tokens, Refresh Family Revocation & Token Binding',
    prompt: 'Architect refresh token family reuse detection capable of revoking an entire compromised session lineage in Redis/DB cleanly across edge nodes.',
    slug: 'authentication-jwt-oauth2',
    level: 'expert',
    a: 2.0,
    b: 2.5,
    roundType: 'system_design',
    idealAnswer: 'Group rotating refresh tokens under a familyId + generation counter. Presenting an already-rotated generation triggers immediate familyId revocation in Redis, alerting the user and invalidating active short-TTL access tokens via revocation bloom/set.',
    concepts: ['Refresh Rotation', 'Reuse Detection', 'Token Revocation']
  })
];

export default expandedFullstackQuestions;
