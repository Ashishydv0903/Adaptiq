/**
 * @file Expanded Backend Question Bank (46 items)
 * Balances difficulty (24 easy, 18 medium, 4 expert) and spans
 * IRT b uniformly across [-2.5, 2.5] with a in [0.8, 2.0].
 */

const buildMcq = ({ title, prompt, slug, level, a, b, options, idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'backend',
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
  track: 'backend',
  roundType,
  difficultyLevel: level,
  irtParams: { a, b, c: 0.0 },
  skillSlug: slug,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.4, conceptualDepth: 0.3, communication: 0.2, codeEfficiency: 0.05, problemSolving: 0.05 }
});

export const expandedBackendQuestions = [
  // EASY (24 items covering b in [-2.5, -0.6])
  buildMcq({
    title: 'HTTP Status Codes: 201 Created vs 200 OK vs 404 Not Found',
    prompt: 'Which HTTP status code best indicates that a POST request successfully created a new database resource?',
    slug: 'rest-api-design',
    level: 'easy',
    a: 1.6,
    b: -2.5,
    options: [
      { text: '201 Created', isCorrect: true, explanation: '201 signals successful resource creation, typically paired with a Location header.' },
      { text: '204 No Content', isCorrect: false, explanation: '204 is used when returning no response body (such as DELETE updates).' },
      { text: '304 Not Modified', isCorrect: false, explanation: '304 signals conditional cache hits.' },
      { text: '409 Conflict', isCorrect: false, explanation: '409 denotes state conflicts like duplicate emails.' }
    ],
    idealAnswer: 'Return 201 Created when a new entity is persisted, along with the newly created representation or Location URI.',
    concepts: ['HTTP Status Codes', 'REST Semantics', '201 Created']
  }),
  buildTech({
    title: 'HTTP GET vs POST vs PUT vs DELETE Idempotency',
    prompt: 'Explain which standard HTTP verbs are safe and which are idempotent in REST APIs.',
    slug: 'rest-api-design',
    level: 'easy',
    a: 1.7,
    b: -2.4,
    idealAnswer: 'GET and HEAD are both safe (read-only) and idempotent. PUT and DELETE are idempotent (repeating the exact request produces the same final server state). POST is neither safe nor guaranteed idempotent without an Idempotency-Key.',
    concepts: ['HTTP Verbs', 'Idempotency', 'REST Architecture']
  }),
  buildMcq({
    title: 'Express.js Middleware Next Function Purpose',
    prompt: 'What happens if an Express middleware fails to either send a response or call next()?',
    slug: 'express-framework',
    level: 'easy',
    a: 1.7,
    b: -2.3,
    options: [
      { text: 'The HTTP request hangs indefinitely until client/socket timeout', isCorrect: true, explanation: 'Without res.send/json/end or next(), the middleware chain stalls.' },
      { text: 'Express automatically advances to the next route handler', isCorrect: false, explanation: 'Express requires explicit next() invocation.' },
      { text: 'Node throws an unhandled promise rejection immediately', isCorrect: false, explanation: 'The socket stays open cleanly without an exception.' },
      { text: 'The request retries automatically 3 times', isCorrect: false, explanation: 'Express does not retry stalled requests.' }
    ],
    idealAnswer: 'Every Express middleware must either terminate the request-response cycle (res.json, res.status().send) or pass control onward by calling next(). Otherwise the client hangs.',
    concepts: ['Express Middleware', 'next()', 'Request Lifecycle']
  }),
  buildTech({
    title: 'Express req.params vs req.query vs req.body',
    prompt: 'Distinguish how URL path parameters, query strings, and JSON request bodies are parsed and accessed in Express.js.',
    slug: 'express-framework',
    level: 'easy',
    a: 1.7,
    b: -2.2,
    idealAnswer: 'req.params reads named route segments (/users/:id). req.query parses URL search parameters (?limit=20). req.body holds parsed payload JSON when express.json() middleware is mounted.',
    concepts: ['Express Routing', 'req.params', 'express.json()']
  }),
  buildMcq({
    title: 'Single-Threaded Non-Blocking Event Loop Principle',
    prompt: 'Why can a single Node.js process handle thousands of concurrent database or HTTP I/O connections?',
    slug: 'nodejs-event-loop',
    level: 'easy',
    a: 1.8,
    b: -2.1,
    options: [
      { text: 'Slow network and disk operations are offloaded asynchronously to OS kernels/libuv while callbacks run cleanly on the event loop', isCorrect: true, explanation: 'Non-blocking I/O frees the JS thread between I/O completions.' },
      { text: 'Node spawns a dedicated OS thread per incoming HTTP request', isCorrect: false, explanation: 'That describes thread-per-request servers like traditional Apache MPM.' },
      { text: 'V8 compiles all SQL queries directly to GPU shaders', isCorrect: false, explanation: 'Node runs I/O via epoll/kqueue/IOCP and libuv.' },
      { text: 'HTTP sockets bypass TCP completely in Node.js', isCorrect: false, explanation: 'Node uses standard TCP sockets asynchronously.' }
    ],
    idealAnswer: 'Node.js registers asynchronous I/O handles with the OS (epoll/kqueue/IOCP via libuv) instead of blocking a thread, executing callbacks when data arrives.',
    concepts: ['Non-Blocking I/O', 'Event Loop', 'libuv']
  }),
  buildTech({
    title: 'Relational SQL Tables vs Document NoSQL Collections',
    prompt: 'Explain the foundational differences between Relational (SQL) and Document (NoSQL) data models.',
    slug: 'nosql-concepts',
    level: 'easy',
    a: 1.7,
    b: -2.0,
    idealAnswer: 'Relational databases store normalized rows across strict schema tables joined by foreign keys with strong ACID guarantees. NoSQL document stores (like MongoDB) store self-contained JSON/BSON documents supporting flexible schemas and embedded subdocuments.',
    concepts: ['SQL vs NoSQL', 'Schema Flexibility', 'Data Modeling']
  }),
  buildMcq({
    title: 'NoSQL Key-Value, Document, Wide-Column & Graph Categories',
    prompt: 'Which NoSQL database category is Redis primarily classified under?',
    slug: 'nosql-concepts',
    level: 'easy',
    a: 1.6,
    b: -1.9,
    options: [
      { text: 'Key-Value (in-memory data structure store)', isCorrect: true, explanation: 'Redis stores keys mapped to strings, hashes, lists, sets, and sorted sets.' },
      { text: 'Graph Database', isCorrect: false, explanation: 'Neo4j is a graph database.' },
      { text: 'Relational Columnar SQL Warehouse', isCorrect: false, explanation: 'ClickHouse/Snowflake are analytical SQL warehouses.' },
      { text: 'Full XML Hierarchical File System', isCorrect: false, explanation: 'Redis uses binary-safe keys and in-memory structures.' }
    ],
    idealAnswer: 'Redis is an in-memory Key-Value data structure store, whereas MongoDB is a Document DB, Cassandra is Wide-Column, and Neo4j is a Graph DB.',
    concepts: ['NoSQL Paradigms', 'Redis', 'Key-Value Store']
  }),
  buildTech({
    title: 'Primary Keys & Foreign Keys in Relational Schema Design',
    prompt: 'What roles do Primary Keys and Foreign Keys play in maintaining referential integrity?',
    slug: 'relational-db-modeling',
    level: 'easy',
    a: 1.7,
    b: -1.8,
    idealAnswer: 'A Primary Key uniquely identifies each non-null row in a table. A Foreign Key references the Primary Key of a parent table, preventing orphaned child records and enforcing cascading or restricted deletes.',
    concepts: ['Primary Key', 'Foreign Key', 'Referential Integrity']
  }),
  buildMcq({
    title: 'SQL INNER JOIN vs LEFT JOIN',
    prompt: 'What does a SQL LEFT JOIN return compared to an INNER JOIN?',
    slug: 'sql-joins-indexing',
    level: 'easy',
    a: 1.7,
    b: -1.7,
    options: [
      { text: 'All rows from the left table plus matching right-table rows (with NULLs where no right match exists)', isCorrect: true, explanation: 'LEFT JOIN preserves unmatched left rows; INNER JOIN keeps only matched pairs.' },
      { text: 'Only rows that exist in both tables', isCorrect: false, explanation: 'That is INNER JOIN.' },
      { text: 'Every Cartesian pair across both tables automatically', isCorrect: false, explanation: 'That is CROSS JOIN.' },
      { text: 'Only unmatched rows from the right table', isCorrect: false, explanation: 'Use RIGHT JOIN with NULL check for that.' }
    ],
    idealAnswer: 'INNER JOIN returns only rows satisfying join conditions in both tables, while LEFT JOIN retains every row from the left table and fills unmatched right columns with NULL.',
    concepts: ['SQL Joins', 'LEFT JOIN', 'INNER JOIN']
  }),
  buildTech({
    title: 'Why Database Indexes Speed Up Read Queries',
    prompt: 'How does adding a B-Tree index on a column reduce query latency, and what write trade-off does it introduce?',
    slug: 'sql-joins-indexing',
    level: 'easy',
    a: 1.8,
    b: -1.6,
    idealAnswer: 'Indexes organize column values in sorted B-Tree structures enabling O(log N) lookups instead of O(N) full collection/table scans. The trade-off is extra RAM/disk storage and slightly slower INSERT/UPDATE/DELETE operations since indexes must also update.',
    concepts: ['B-Tree Index', 'Read vs Write Trade-off', 'IXSCAN']
  }),
  buildMcq({
    title: 'MongoDB Document Embedding vs Referencing',
    prompt: 'When is embedding subdocuments inside a MongoDB parent document preferred over referencing separate collections?',
    slug: 'mongodb-modeling',
    level: 'easy',
    a: 1.7,
    b: -1.5,
    options: [
      { text: 'When related data has a bounded one-to-few relationship frequently read together', isCorrect: true, explanation: 'Embedding retrieves parent + children in a single atomic document read.' },
      { text: 'When child logs grow unbounded to millions of rows per user', isCorrect: false, explanation: 'Unbounded growth hits the 16 MB BSON limit; reference instead.' },
      { text: 'When many-to-many items update independently in hundreds of places', isCorrect: false, explanation: 'Normalized references prevent widespread duplication updates.' },
      { text: 'MongoDB cannot query fields inside embedded arrays', isCorrect: false, explanation: 'MongoDB supports multikey indexes on embedded arrays.' }
    ],
    idealAnswer: 'Embed bounded one-to-few subdocuments accessed together with the parent (e.g. shipping addresses); reference unbounded one-to-many or many-to-many relationships to avoid exceeding the 16 MB BSON limit.',
    concepts: ['MongoDB Modeling', 'Embedding vs Referencing', '16MB BSON Limit']
  }),
  buildTech({
    title: 'MongoDB Aggregation $match and $group Stages',
    prompt: 'Write a simple MongoDB aggregation pipeline idea using $match followed by $group to sum revenue per track.',
    slug: 'mongodb-aggregation-pipeline',
    level: 'easy',
    a: 1.8,
    b: -1.4,
    idealAnswer: 'Place $match first (e.g. { $match: { status: "completed" } }) so MongoDB filters via indexes early, then { $group: { _id: "$track", total: { $sum: "$amount" } } } to compute per-track sums.',
    concepts: ['Aggregation Pipeline', '$match', '$group']
  }),
  buildMcq({
    title: 'GraphQL Single Endpoint Query Selection',
    prompt: 'What problem does GraphQL solve compared to rigid REST endpoints?',
    slug: 'graphql-api-design',
    level: 'easy',
    a: 1.7,
    b: -1.3,
    options: [
      { text: 'Over-fetching unused fields and under-fetching across multiple round trips by letting clients request exact fields', isCorrect: true, explanation: 'Clients specify precise typed field graphs against a single schema.' },
      { text: 'Eliminates backend authorization checks completely', isCorrect: false, explanation: 'GraphQL resolvers still require RBAC/auth checks.' },
      { text: 'Replaces TCP sockets with UDP multicast', isCorrect: false, explanation: 'GraphQL runs over standard HTTP.' },
      { text: 'Stores database rows directly inside HTML cookies', isCorrect: false, explanation: 'GraphQL is an API query language, not storage.' }
    ],
    idealAnswer: 'GraphQL lets clients declare the exact nested fields they need in one typed query, avoiding REST over-fetching and multiple roundtrips (under-fetching).',
    concepts: ['GraphQL', 'Over-Fetching', 'Under-Fetching']
  }),
  buildTech({
    title: 'Java ArrayList vs LinkedList & HashMap Lookup Time',
    prompt: 'In Java Collections, compare average lookup/access complexity of ArrayList.get(i), HashMap.get(key), and LinkedList.get(i).',
    slug: 'java-core',
    level: 'easy',
    a: 1.7,
    b: -1.2,
    idealAnswer: 'ArrayList.get(i) is O(1) via contiguous array indexing. HashMap.get(key) is O(1) amortized (degrading to O(log N) in Java 8+ treeified buckets on heavy collisions). LinkedList.get(i) is O(N) due to pointer traversal.',
    concepts: ['Java Collections', 'HashMap', 'Time Complexity']
  }),
  buildTech({
    title: 'C++ std::vector vs References and RAII Basics',
    prompt: 'What is RAII (Resource Acquisition Is Initialization) in C++, and why do smart pointers like std::unique_ptr rely on it?',
    slug: 'cpp-core',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    idealAnswer: 'RAII binds resource lifetimes (heap memory, file handles, mutex locks) to stack object lifetimes: acquired in constructors, released automatically in destructors when leaving scope—preventing leaks even on exceptions.',
    concepts: ['RAII', 'Smart Pointers', 'unique_ptr']
  }),
  buildMcq({
    title: 'JSON Web Token (JWT) Structure Components',
    prompt: 'What are the three Base64Url-encoded sections of a signed JWT (Header.Payload.Signature)?',
    slug: 'authentication-jwt-oauth2',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    options: [
      { text: 'Header (algorithm & type), Payload (claims), Signature (integrity verification)', isCorrect: true, explanation: 'Notice the payload is signed, not encrypted (unless JWE is used).' },
      { text: 'Username, Plaintext Password, AES Salt', isCorrect: false, explanation: 'Passwords must never be stored in JWTs.' },
      { text: 'DNS Record, TLS Certificate, Database URI', isCorrect: false, explanation: 'Those are infrastructure configurations.' },
      { text: 'Schema, Mutation, Subscription', isCorrect: false, explanation: 'Those are GraphQL operations.' }
    ],
    idealAnswer: 'A JWT consists of Header (typ/alg metadata), Payload (claims like sub, role, exp), and Signature verifying integrity via HMAC/RSA.',
    concepts: ['JWT', 'Claims', 'Cryptographic Signing']
  }),
  buildTech({
    title: 'Node.js Streams vs Loading Entire Files Into RAM',
    prompt: 'Why is fs.createReadStream(path).pipe(res) safer than fs.readFileSync(path) for serving large 500 MB downloads?',
    slug: 'nodejs-streams-buffers',
    level: 'easy',
    a: 1.8,
    b: -1.0,
    idealAnswer: 'readFileSync blocks the event loop and buffers the entire 500 MB in memory (crashing V8 heap under concurrency). Streaming pipes small chunks (~64 KB) cleanly with O(1) memory footprint and backpressure.',
    concepts: ['Node.js Streams', 'Memory Efficiency', 'Non-Blocking I/O']
  }),
  buildTech({
    title: 'Monolith vs Microservices Initial Trade-Offs',
    prompt: 'Why should small early-stage teams often start with a modular monolith rather than microservices?',
    slug: 'microservices-architecture',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Microservices introduce distributed network latency, partial failure handling, cross-service debugging, CI/CD sprawl, and eventual consistency complexity. A modular monolith iterates faster with ACID transactions until clear scaling boundaries emerge.',
    concepts: ['Modular Monolith', 'Microservices', 'Operational Complexity']
  }),
  buildMcq({
    title: 'Redis TTL Eviction Basic Behavior',
    prompt: 'What happens when a Redis key stored with SET session:123 data EX 300 reaches 300 seconds?',
    slug: 'distributed-caching-redis',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    options: [
      { text: 'Redis expires and invalidates the key automatically after 300 seconds', isCorrect: true, explanation: 'EX sets a Time-To-Live expiration in seconds.' },
      { text: 'Redis flushes the entire cluster memory immediately', isCorrect: false, explanation: 'Only the single expired key is removed.' },
      { text: 'The key is archived permanently to S3', isCorrect: false, explanation: 'Expired keys are deleted from RAM.' },
      { text: 'Redis pauses all client reads for 300 seconds', isCorrect: false, explanation: 'EX does not block clients.' }
    ],
    idealAnswer: 'EX 300 attaches a 300-second Time-To-Live to the key, after which Redis lazily or periodically removes it.',
    concepts: ['Redis TTL', 'Cache Expiration', 'Key-Value Caching']
  }),
  buildTech({
    title: 'API Gateway Core Responsibilities',
    prompt: 'List four cross-cutting concerns typically centralized in an API Gateway.',
    slug: 'api-gateway-pattern',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: '1) SSL/TLS termination and routing/reverse proxying, 2) JWT authentication & verification, 3) Rate limiting and IP throttling, 4) Request logging, metrics collection, and response aggregation.',
    concepts: ['API Gateway', 'Rate Limiting', 'Routing']
  }),
  buildTech({
    title: 'Message Queues: Producer, Queue, Consumer Basics',
    prompt: 'Why use an asynchronous message queue (RabbitMQ/BullMQ) instead of processing heavy PDF exports or emails inside the HTTP request handler?',
    slug: 'message-queues-rabbitmq',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'Offloading slow jobs to a queue returns an immediate 202 response (<50ms), protects HTTP worker threads from timeouts, smooths traffic bursts, and allows automatic retries on worker failure.',
    concepts: ['Message Queues', 'Async Workers', 'Latency Offloading']
  }),
  buildTech({
    title: 'Role-Based Access Control (RBAC) Route Enforcement',
    prompt: 'Explain how Express route middleware enforces RBAC (e.g. authorize("recruiter", "admin")) after JWT authentication.',
    slug: 'role-based-access-control',
    level: 'easy',
    a: 1.7,
    b: -0.7,
    idealAnswer: 'First, protect() verifies the JWT signature and attaches req.user. Next, authorize(...roles) checks roles.includes(req.user.role) and returns HTTP 403 Forbidden if unauthorized, preventing privilege escalation.',
    concepts: ['RBAC', '403 Forbidden', 'Authorization Middleware']
  }),
  buildTech({
    title: 'ACID Properties Definition (Atomicity, Consistency, Isolation, Durability)',
    prompt: 'Briefly define each letter of ACID in database transactions using a bank transfer example.',
    slug: 'acid-transactions',
    level: 'easy',
    a: 1.8,
    b: -0.7,
    idealAnswer: 'Atomicity: debit and credit both succeed or both roll back. Consistency: total balance invariant holds cleanly. Isolation: concurrent transfers do not read uncommitted intermediate values. Durability: once committed, changes survive server power loss.',
    concepts: ['ACID', 'Transactions', 'Rollback']
  }),
  buildTech({
    title: 'Database Read Replicas Basic Scaling Role',
    prompt: 'Why do read-heavy applications add database read replicas alongside a single writable primary node?',
    slug: 'database-replication-failover',
    level: 'easy',
    a: 1.7,
    b: -0.6,
    idealAnswer: 'Read replicas asynchronously replicate changes from the primary so analytical dashboards and list queries can spread across replicas without saturating primary CPU/locks needed for writes.',
    concepts: ['Read Replicas', 'Primary-Replica', 'Read Scaling']
  }),

  // MEDIUM (18 items covering b in [-0.5, 0.5])
  buildTech({
    title: 'Node.js process.nextTick vs setImmediate Ordering',
    prompt: 'Within the Node.js event loop, when does process.nextTick execute relative to setImmediate and Promise microtasks?',
    slug: 'nodejs-event-loop',
    level: 'medium',
    a: 1.9,
    b: -0.5,
    idealAnswer: 'process.nextTick drains its queue immediately after the current JS call stack completes (even before Promise microtasks) at every event-loop phase boundary, whereas setImmediate fires later during the Check phase after Poll I/O.',
    concepts: ['process.nextTick', 'setImmediate', 'Microtasks']
  }),
  buildTech({
    title: 'Preventing Event Loop Blocking From Synchronous JSON/Crypto Work',
    prompt: 'Why can synchronous bcrypt hashing or large JSON parsing starve Node.js throughput, and what fixes exist?',
    slug: 'nodejs-event-loop',
    level: 'medium',
    a: 1.8,
    b: -0.4,
    idealAnswer: 'Heavy CPU work locks the single main JS thread, delaying all incoming requests and timers. Use async libuv-backed APIs (bcrypt.hash async), worker_threads for CPU tasks, compression streaming, or bounded Express JSON body limits.',
    concepts: ['Event Loop Starvation', 'Worker Threads', 'Async Hashing']
  }),
  buildTech({
    title: 'Express Error-Handling Middleware Signature & Async Error Propagation',
    prompt: 'Why does Express identify error middleware strictly by 4 parameters (err, req, res, next), and how do Express 4 apps catch rejected async handlers?',
    slug: 'express-framework',
    level: 'medium',
    a: 1.8,
    b: -0.3,
    idealAnswer: 'Express inspects Function.length === 4 to route errors passed to next(err). In Express 4, async route rejections do not invoke next automatically unless wrapped in try/catch calling next(err) or an asyncHandler wrapper.',
    concepts: ['Error Middleware', 'Async Error Handling', 'Express 4']
  }),
  buildTech({
    title: 'MongoDB Aggregation $lookup vs $facet for Dashboard Analytics',
    prompt: 'When combining collections in an analytics dashboard, compare $lookup joins with $facet multi-branch pipelines.',
    slug: 'mongodb-aggregation-pipeline',
    level: 'medium',
    a: 1.8,
    b: -0.2,
    idealAnswer: '$lookup performs left outer joins across collections (optimally indexed on foreignField, or replace N+1 loops with batched $in queries). $facet executes parallel sub-pipelines (e.g. total count + paginated rows + KPI averages) over one $match pass.',
    concepts: ['$lookup', '$facet', 'Aggregation Optimization']
  }),
  buildTech({
    title: 'N+1 Query Elimination Using Batched $in & Map Lookup',
    prompt: 'How do you eliminate N+1 database roundtrips inside an admin recruiter list endpoint rendering 100 sessions with user metadata?',
    slug: 'mongodb-aggregation-pipeline',
    level: 'medium',
    a: 1.9,
    b: -0.1,
    idealAnswer: 'Collect distinct IDs from the initial .lean().select(...) page, execute a single User.find({ _id: { $in: ids } }).select("name email").lean() (or $lookup), index them into a Map, and hydrate O(N) in memory.',
    concepts: ['N+1 Elimination', '$in Batching', '.lean()']
  }),
  buildTech({
    title: 'Database Horizontal Sharding Keys & Hot-Shard Avoidance',
    prompt: 'Why is a monotonically increasing timestamp a poor MongoDB/SQL shard key compared to hashed or compound tenant+id shard keys?',
    slug: 'database-sharding-partitioning',
    level: 'medium',
    a: 1.8,
    b: 0.0,
    idealAnswer: 'Monotonically increasing keys route 100% of new inserts to the highest-range single shard (write hotspot). A high-cardinality hashed key or compound { tenantId, _id } spreads writes evenly while keeping tenant queries targeted.',
    concepts: ['Shard Key Selection', 'Hot Shards', 'Horizontal Partitioning']
  }),
  buildTech({
    title: 'PostgreSQL JSONB & GIN Indexing Use Cases',
    prompt: 'When should PostgreSQL JSONB columns indexed with GIN be used alongside relational tables?',
    slug: 'postgresql-advanced',
    level: 'medium',
    a: 1.8,
    b: 0.0,
    idealAnswer: 'Use JSONB when rows hold semi-structured metadata (such as flexible proctor metadata or custom attributes) that still needs fast containment queries (@>) accelerated by Generalized Inverted Indexes (GIN) inside ACID tables.',
    concepts: ['JSONB', 'GIN Index', 'PostgreSQL']
  }),
  buildTech({
    title: 'Event-Driven Architecture: Dead-Letter Queues (DLQ) & Poison Messages',
    prompt: 'How do Dead-Letter Queues prevent a single malformed "poison pill" message from crashing or stalling consumers forever?',
    slug: 'event-driven-architecture',
    level: 'medium',
    a: 1.8,
    b: 0.1,
    idealAnswer: 'Configure max retry counts on the main queue/exchange. Once retries exhaust, route the failing payload with error headers to a Dead-Letter Queue (DLQ) so healthy messages proceed while operators inspect/replay failed events.',
    concepts: ['Dead-Letter Queue', 'Poison Messages', 'Resilience']
  }),
  buildTech({
    title: 'RabbitMQ Topic vs Fanout Exchanges Routing Patterns',
    prompt: 'Contrast how RabbitMQ Fanout and Topic exchanges route published messages to bound worker queues.',
    slug: 'message-queues-rabbitmq',
    level: 'medium',
    a: 1.7,
    b: 0.1,
    idealAnswer: 'Fanout broadcasts copies to every bound queue indiscriminately (great for pub/sub notifications). Topic matches dot-delimited routing keys with wildcards (* single word, # zero+ words) like proctor.alert.red.',
    concepts: ['RabbitMQ Exchanges', 'Fanout', 'Topic Routing']
  }),
  buildTech({
    title: 'GraphQL Security: Query Depth Limiting & Complexity Analysis',
    prompt: 'How can malicious nested GraphQL queries cause DoS outages, and how do depth limits and cost analyzers protect the API?',
    slug: 'graphql-api-design',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'Circular relations (user -> friends -> friends...) allow exponential DB expansion per request. Reject queries exceeding max nesting depth (e.g. 5), enforce pagination caps, and compute query complexity budgets before execution.',
    concepts: ['Query Complexity', 'Depth Limiting', 'GraphQL Security']
  }),
  buildTech({
    title: 'gRPC Unary vs Server-Streaming vs Bidirectional Streaming',
    prompt: 'Describe the four gRPC communication modes over HTTP/2 and give an example use case for bidirectional streaming.',
    slug: 'grpc-protocol-buffers',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'gRPC supports Unary (1 req/1 res), Server-Streaming (live stock/log feed), Client-Streaming (telemetry chunks upload), and Bidirectional Streaming (real-time ASR audio transcription sending PCM chunks while receiving incremental text).',
    concepts: ['gRPC Streaming', 'HTTP/2 Multiplexing', 'Protobuf']
  }),
  buildTech({
    title: 'Single-Flight Cache Pattern Against Thundering Herds',
    prompt: 'When an in-memory or Redis question-pool cache key expires under 50 concurrent requests, how does single-flight coalescing protect MongoDB?',
    slug: 'distributed-caching-redis',
    level: 'medium',
    a: 1.9,
    b: 0.3,
    idealAnswer: 'Maintain an inflight Map<track, Promise>. On cache miss, the first request stores its DB fetch promise in inflight; the other 49 concurrent callers await that exact same Promise rather than firing 50 duplicate DB queries.',
    concepts: ['Single-Flight', 'Cache Stampede', 'Request Coalescing']
  }),
  buildTech({
    title: 'Microservice Timeout Budgets & Retry With Exponential Backoff + Jitter',
    prompt: 'Why must microservice retries include random jitter and honor strict per-hop timeout budgets?',
    slug: 'circuit-breaker-resilience',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'Synchronized fixed retries create retry storms (thundering herds) keeping degraded downstream services down. Adding full/decorrelated jitter spreads load, while cascading deadline propagation aborts stale retries cleanly.',
    concepts: ['Exponential Backoff', 'Jitter', 'Timeout Budgets']
  }),
  buildTech({
    title: 'API Gateway BFF Aggregation & Response Compression',
    prompt: 'How do compression thresholds (e.g. gzip >= 1 KB) and strict express.json body limits harden a Node.js API?',
    slug: 'api-gateway-pattern',
    level: 'medium',
    a: 1.7,
    b: 0.4,
    idealAnswer: 'Compression middleware above 1 KB cuts JSON wire payloads 60-80% without wasting CPU on tiny pings. Tightening default express.json({ limit: "256kb" }) and raising limits only on binary/snapshot routes mitigates JSON parser memory DoS.',
    concepts: ['Compression Threshold', 'Body Limits', 'API Hardening']
  }),
  buildTech({
    title: 'Elasticsearch Inverted Index vs SQL LIKE "%term%" Scans',
    prompt: 'Why does an inverted index enable millisecond full-text relevance search (BM25) where SQL LIKE "%foo%" triggers full table scans?',
    slug: 'elasticsearch-search',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'Leading-wildcard LIKE patterns cannot use left-anchored B-Tree prefixes. An inverted index maps normalized tokens/stems directly to posting lists of document IDs with term frequencies, supporting fast BM25 ranking.',
    concepts: ['Inverted Index', 'BM25', 'Tokenization']
  }),
  buildTech({
    title: 'Distributed Cursor Pagination vs Offset Skip Latency',
    prompt: 'Why does keyset/cursor pagination (?limit=20&cursor=...) outperform skip(10000).limit(20) on large MongoDB/SQL collections?',
    slug: 'relational-db-modeling',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'OFFSET/skip still scans and discards the first 10,000 index keys, degrading linearly with page depth and shifting under live writes. Cursor pagination queries { _id: { $lt: lastId } } in O(log N + limit) constant index time.',
    concepts: ['Cursor Pagination', 'Keyset Seeking', 'Index Scan']
  }),
  buildTech({
    title: 'NoSQL Polyglot Persistence & Eventual Consistency Trade-Offs',
    prompt: 'When storing session audit events in MongoDB alongside hot rate-limit counters in Redis, how do you handle eventual consistency between stores?',
    slug: 'nosql-concepts',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Designate one system of record per entity (MongoDB for durable audit records, Redis as ephemeral fast cache/counter), write idempotently via outbox/background workers, and expose reconciled state without assuming dual-store atomicity.',
    concepts: ['Polyglot Persistence', 'System of Record', 'Eventual Consistency']
  }),
  buildTech({
    title: 'Java ConcurrentHashMap & Virtual Threads vs Traditional Thread Pools',
    prompt: 'How does Java Virtual Threads (Project Loom) reduce memory overhead for I/O-bound microservices compared to platform threads?',
    slug: 'java-core',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Platform OS threads reserve ~1 MB stacks and trigger expensive kernel context switches. Virtual threads mount/unmount lightweight user-mode continuations onto carrier threads upon blocking I/O, scaling to hundreds of thousands concurrently.',
    concepts: ['Virtual Threads', 'Concurrency', 'JVM Scalability']
  }),

  // EXPERT (4 items covering b in [1.7, 2.5])
  buildTech({
    title: 'Transactional Outbox Pattern + CDC (Debezium) vs Two-Phase Commit',
    prompt: 'Why is 2PC avoided across microservices + Kafka, and how does the Transactional Outbox with CDC guarantee reliable event publishing?',
    slug: 'distributed-transactions-saga',
    level: 'expert',
    a: 2.0,
    b: 1.8,
    roundType: 'system_design',
    idealAnswer: '2PC holds blocking locks across coordinators and kills availability on network partitions. The Outbox writes business state and an outbox row inside one local DB ACID transaction, then Debezium/poller streams outbox commits to Kafka at-least-once.',
    concepts: ['Transactional Outbox', 'CDC Debezium', '2PC Limitations']
  }),
  buildTech({
    title: 'Lock-Free Memory Ordering, Move Semantics & Cache Locality in C++ Servers',
    prompt: 'How do false sharing across CPU L1 cache lines, std::move rvalue transfers, and std::atomic memory orders affect ultra-low-latency C++ engines?',
    slug: 'cpp-core',
    level: 'expert',
    a: 2.0,
    b: 2.1,
    roundType: 'system_design',
    idealAnswer: 'Threads mutating adjacent atomics inside the same 64-byte cache line cause cache-coherency ping-pong (fixed via alignas(64)). std::move transfers heap ownership in O(1), while acquire/release atomics avoid heavy full sequential-consistency fences.',
    concepts: ['Cache Line Alignment', 'False Sharing', 'Move Semantics']
  }),
  buildTech({
    title: 'Consistent Hashing With Virtual Nodes During Database Shard Rebalancing',
    prompt: 'Explain how consistent hashing with virtual nodes minimizes key movement when adding a 5th shard to a 4-shard cache or DB ring.',
    slug: 'database-sharding-partitioning',
    level: 'expert',
    a: 1.9,
    b: 2.3,
    roundType: 'system_design',
    idealAnswer: 'Naive mod(N) remaps ~(N-1)/N keys on resize. Consistent hashing maps nodes onto a hash ring so adding a node moves only ~1/N keys from immediate neighbors, while virtual nodes smooth key distribution across uneven hardware.',
    concepts: ['Consistent Hashing', 'Virtual Nodes', 'Minimal Rebalancing']
  }),
  buildTech({
    title: 'Backpressure Propagation Across Multi-Stage Transform Pipelines in Node.js',
    prompt: 'Trace what breaks when custom Transform streams ignore push() return false, and how stream.pipeline enforces end-to-end backpressure.',
    slug: 'nodejs-streams-buffers',
    level: 'expert',
    a: 2.0,
    b: 2.5,
    roundType: 'system_design',
    idealAnswer: 'Ignoring writable.write() or transform.push() returning false disables pause/drain signals, buffering unbounded chunks until V8 OOM. stream.pipeline links highWaterMark feedback upstream and guarantees error cleanup/destroy across all stages.',
    concepts: ['HighWaterMark', 'stream.pipeline', 'Backpressure Propagation']
  })
];

export default expandedBackendQuestions;
