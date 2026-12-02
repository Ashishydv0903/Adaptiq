/**
 * @file Expanded DevOps & Cloud Infrastructure Question Bank (50 items)
 * Balances difficulty (28 easy, 17 medium, 5 expert) and spans
 * IRT b uniformly across [-2.5, 2.5] with a in [0.8, 2.0].
 */

const buildMcq = ({ title, prompt, slug, level, a, b, options, idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'devops',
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
  track: 'devops',
  roundType,
  difficultyLevel: level,
  irtParams: { a, b, c: 0.0 },
  skillSlug: slug,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.4, conceptualDepth: 0.3, communication: 0.15, codeEfficiency: 0.05, problemSolving: 0.1 }
});

export const expandedDevopsQuestions = [
  // EASY (28 items covering b in [-2.5, -0.6])
  buildMcq({
    title: 'Linux File Permissions chmod 755 vs 600',
    prompt: 'What access permissions does `chmod 600 ~/.ssh/id_rsa` grant?',
    slug: 'linux-command-line',
    level: 'easy',
    a: 1.6,
    b: -2.5,
    options: [
      { text: 'Read and write strictly for the file owner; zero access for group and others', isCorrect: true, explanation: '6 = rw- (4+2), 0 = ---, 0 = ---.' },
      { text: 'Execute permissions for every user on the server', isCorrect: false, explanation: '755 adds execute and world read access.' },
      { text: 'Read-only access for anonymous network guests', isCorrect: false, explanation: 'SSH refuses private keys readable by group or others.' },
      { text: 'Moves the file directly into /etc/systemd', isCorrect: false, explanation: 'chmod alters POSIX permission bits only.' }
    ],
    idealAnswer: '600 grants rw- to the owner and --- (no read, write, or execute) to group and others, which SSH requires for private keys.',
    concepts: ['POSIX Permissions', 'chmod', 'SSH Keys']
  }),
  buildTech({
    title: 'Linux Process & Port Diagnostics (ps, lsof, ss)',
    prompt: 'Which Linux commands help you inspect a stuck background Node process and find which PID is listening on port 5000?',
    slug: 'linux-command-line',
    level: 'easy',
    a: 1.7,
    b: -2.4,
    idealAnswer: 'Use `ss -tulpn | grep 5000` (or `lsof -i :5000`) to locate the PID listening on TCP port 5000, and `ps aux | grep node` or `top`/`htop` to check CPU/memory consumption.',
    concepts: ['ss', 'lsof', 'Process Inspection']
  }),
  buildMcq({
    title: 'Git Merge vs Git Rebase Basic Behavior',
    prompt: 'How does `git rebase main` differ visually from `git merge main` on your feature branch history?',
    slug: 'git-version-control',
    level: 'easy',
    a: 1.7,
    b: -2.3,
    options: [
      { text: 'Rebase replays your feature commits sequentially onto the tip of main, leaving a clean linear commit history', isCorrect: true, explanation: 'Merge preserves branching history with a merge commit; rebase writes new replayed commit hashes.' },
      { text: 'Rebase permanently deletes the main branch on GitHub', isCorrect: false, explanation: 'Rebase only moves local feature commits onto main.' },
      { text: 'Merge automatically deletes uncommitted working directory files', isCorrect: false, explanation: 'Git refuses conflicting merges with dirty working trees.' },
      { text: 'Rebase works only for binary image files', isCorrect: false, explanation: 'Rebase applies git commits generically.' }
    ],
    idealAnswer: 'git merge joins two histories with a merge commit preserving fork topology; git rebase re-applies your feature commits atop the latest main tip for linear history (never rebase shared public branches).',
    concepts: ['Git Rebase', 'Git Merge', 'Commit History']
  }),
  buildTech({
    title: 'Git Ignore (.gitignore) & Removing Tracked Secrets',
    prompt: 'If someone already committed `.env`, why is simply adding `.env` to `.gitignore` insufficient, and how do you stop tracking it cleanly?',
    slug: 'git-version-control',
    level: 'easy',
    a: 1.8,
    b: -2.2,
    idealAnswer: '.gitignore ignores only untracked files. Already-tracked files keep recording edits unless removed from index (`git rm --cached .env`), plus git history scrubbing (filter-repo) and immediate secret rotation.',
    concepts: ['.gitignore', 'git rm --cached', 'Secret Rotation']
  }),
  buildMcq({
    title: 'DNS A Record vs CNAME Record',
    prompt: 'What is the fundamental difference between a DNS `A` record and a `CNAME` record?',
    slug: 'networking-dns-tcp-http',
    level: 'easy',
    a: 1.7,
    b: -2.1,
    options: [
      { text: 'An A record maps a hostname to an IPv4 address, whereas CNAME aliases one hostname to another hostname', isCorrect: true, explanation: 'Use CNAME for cloud endpoints whose underlying IPs change.' },
      { text: 'A records encrypt passwords using AES-256', isCorrect: false, explanation: 'DNS records map hostnames, not password encryption.' },
      { text: 'CNAME records open SSH port 22 automatically', isCorrect: false, explanation: 'Firewall/security groups control ports.' },
      { text: 'A records work only over localhost without internet', isCorrect: false, explanation: 'A records power public DNS resolution.' }
    ],
    idealAnswer: 'An A record resolves a domain name directly to an IPv4 address (AAAA for IPv6), while a CNAME points an alias domain to a canonical target hostname.',
    concepts: ['DNS Records', 'A Record', 'CNAME']
  }),
  buildTech({
    title: 'TCP Three-Way Handshake Steps',
    prompt: 'Walk through the SYN, SYN-ACK, ACK sequence of establishing a TCP connection.',
    slug: 'networking-dns-tcp-http',
    level: 'easy',
    a: 1.7,
    b: -2.0,
    idealAnswer: '1) Client sends SYN packet with initial sequence number. 2) Server replies SYN-ACK acknowledging client seq and advertising server seq. 3) Client replies ACK before TLS/HTTP payload bytes begin flowing.',
    concepts: ['TCP Handshake', 'SYN/ACK', 'Transport Layer']
  }),
  buildMcq({
    title: 'Docker Image vs Running Container',
    prompt: 'In Docker, what distinguishes an Image from a Container?',
    slug: 'docker-containers',
    level: 'easy',
    a: 1.7,
    b: -1.9,
    options: [
      { text: 'An image is an immutable read-only filesystem template, while a container is a runnable process instance with a thin writable layer', isCorrect: true, explanation: 'Multiple containers can boot cleanly from one read-only image.' },
      { text: 'A container cannot run on Linux kernels', isCorrect: false, explanation: 'Containers use Linux namespaces & cgroups natively.' },
      { text: 'Docker images are deleted automatically when a container exits', isCorrect: false, explanation: 'Images remain cached locally until pruned.' },
      { text: 'Images require VMware ESXi hypervisors per process', isCorrect: false, explanation: 'Containers share the host OS kernel directly.' }
    ],
    idealAnswer: 'A Docker image is an immutable layered build artifact (code, runtime, dependencies). A container is a live isolated execution instance spawned from an image with an ephemeral read-write overlay.',
    concepts: ['Docker Images', 'Containers', 'Union Filesystem']
  }),
  buildTech({
    title: 'Docker Bind Mounts vs Named Volumes for Databases',
    prompt: 'Why should MongoDB or PostgreSQL containers use named Docker volumes instead of container ephemeral storage?',
    slug: 'docker-containers',
    level: 'easy',
    a: 1.7,
    b: -1.8,
    idealAnswer: 'A container writable layer is destroyed when `docker rm` runs. Named volumes persist database files outside the container lifecycle safely across image upgrades and restarts.',
    concepts: ['Docker Volumes', 'Stateful Persistence', 'Container Lifecycle']
  }),
  buildMcq({
    title: 'Dockerfile CMD vs ENTRYPOINT Basics',
    prompt: 'Why use `docker-compose.yml` for local multi-service MERN development?',
    slug: 'docker-multi-stage-compose',
    level: 'easy',
    a: 1.7,
    b: -1.7,
    options: [
      { text: 'To declare API, client, MongoDB, and Redis containers, networks, and volumes reproducibly in one file with `docker compose up`', isCorrect: true, explanation: 'Compose creates an isolated internal bridge network with service-name DNS.' },
      { text: 'To deploy automatically onto 1,000 AWS EKS clusters without IAM', isCorrect: false, explanation: 'Compose targets single-host local/dev/small stacks.' },
      { text: 'To minify client React TypeScript types', isCorrect: false, explanation: 'Vite/esbuild handles minification.' },
      { text: 'To bypass Dockerfile build layers altogether', isCorrect: false, explanation: 'Compose builds/runs Dockerfiles.' }
    ],
    idealAnswer: 'Docker Compose defines multi-container services, shared bridge DNS names (e.g. `mongodb://mongo:27017`), volumes, and healthcheck startup ordering reproducibly with one command.',
    concepts: ['Docker Compose', 'Service Discovery', 'Local Environments']
  }),
  buildTech({
    title: 'Minimal Base Images (alpine vs full debian) in Dockerfile',
    prompt: 'Why choose `node:20-alpine` or `node:20-slim` over the full `node:20` Debian image in CI/CD?',
    slug: 'docker-multi-stage-compose',
    level: 'easy',
    a: 1.7,
    b: -1.6,
    idealAnswer: 'Slim/Alpine images strip compilers, unused OS tools, and docs—shrinking image downloads from ~1 GB to ~130-200 MB, speeding Kubernetes pod pulls, and reducing CVE attack surface.',
    concepts: ['Container Size', 'Alpine', 'CVE Reduction']
  }),
  buildMcq({
    title: 'Kubernetes Pod vs Deployment Role',
    prompt: 'Why should production workloads be managed by a Kubernetes `Deployment` rather than creating bare standalone `Pod` manifests?',
    slug: 'kubernetes-architecture',
    level: 'easy',
    a: 1.7,
    b: -1.5,
    options: [
      { text: 'Deployments manage ReplicaSets for self-healing pod restarts, horizontal scaling, and zero-downtime rolling updates', isCorrect: true, explanation: 'A standalone Pod deleted/evicted on a dead node never recreates itself.' },
      { text: 'Pods cannot open network TCP ports on Linux', isCorrect: false, explanation: 'Pods can open ports, but lack self-healing controllers.' },
      { text: 'Deployments store MongoDB collections inside etcd JSON', isCorrect: false, explanation: 'etcd holds Kubernetes cluster state only.' },
      { text: 'Bare Pods bypass kube-scheduler completely', isCorrect: false, explanation: 'kube-scheduler schedules both unless nodeName is pinned.' }
    ],
    idealAnswer: 'A bare Pod is never rescheduled if a worker node dies. A Deployment reconciles desired replica counts via ReplicaSets, automates rolling updates, and supports instant rollback.',
    concepts: ['Kubernetes Deployment', 'ReplicaSet', 'Self-Healing']
  }),
  buildTech({
    title: 'Kubernetes Liveness Probe vs Readiness Probe',
    prompt: 'Contrast what kubelet does when a `readinessProbe` fails versus when a `livenessProbe` fails.',
    slug: 'kubernetes-architecture',
    level: 'easy',
    a: 1.8,
    b: -1.4,
    idealAnswer: 'When readinessProbe fails (e.g. waiting for DB warmup), kubelet removes the pod IP from Service Endpoints so zero traffic routes to it without restarting. When livenessProbe fails (deadlocked process), kubelet kills and restarts the container.',
    concepts: ['Readiness Probe', 'Liveness Probe', 'Traffic Routing']
  }),
  buildMcq({
    title: 'Kubernetes ClusterIP vs NodePort vs LoadBalancer Service',
    prompt: 'Which Kubernetes Service type exposes an internal backend microservice strictly inside the cluster with zero external public IP?',
    slug: 'kubernetes-ingress-helm',
    level: 'easy',
    a: 1.7,
    b: -1.3,
    options: [
      { text: 'ClusterIP (the default Service type)', isCorrect: true, explanation: 'ClusterIP allocates a virtual IP reachable only inside cluster nodes/pods.' },
      { text: 'LoadBalancer', isCorrect: false, explanation: 'LoadBalancer provisions an external cloud LB.' },
      { text: 'NodePort', isCorrect: false, explanation: 'NodePort opens a static high port across every node.' },
      { text: 'ExternalName Public', isCorrect: false, explanation: 'ExternalName maps DNS CNAME externally.' }
    ],
    idealAnswer: 'ClusterIP exposes a stable internal DNS/virtual IP reachable exclusively inside the cluster, ideal for internal APIs and databases fronted by an Ingress controller.',
    concepts: ['ClusterIP', 'Kubernetes Service', 'Internal Networking']
  }),
  buildTech({
    title: 'GitHub Actions Continuous Integration Core Pipeline Steps',
    prompt: 'Describe the standard CI pipeline stages triggered on every pull request in GitHub Actions.',
    slug: 'cicd-github-actions',
    level: 'easy',
    a: 1.7,
    b: -1.2,
    idealAnswer: 'Checkout repository, restore dependency cache (`actions/setup-node` with npm cache), run static lint (`eslint`), run unit/integration tests (`vitest`/`jest`), build production bundles (`vite build`), and scan containers/dependencies before merge.',
    concepts: ['GitHub Actions', 'CI Gate', 'Artifact Caching']
  }),
  buildTech({
    title: 'Terraform `plan` vs `apply` Safety Workflow',
    prompt: 'Why should teams run `terraform plan` on pull requests before executing `terraform apply` on merge?',
    slug: 'infrastructure-as-code-terraform',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    idealAnswer: '`terraform plan` computes a dry-run diff between current state, live cloud resources, and HCL changes—revealing unintended resource destructions (`-/+` recreate warnings) for peer review before modifying production infrastructure.',
    concepts: ['terraform plan', 'Dry Run', 'Infrastructure Safety']
  }),
  buildMcq({
    title: 'AWS VPC Public Subnet vs Private Subnet Placement',
    prompt: 'Where should production PostgreSQL/MongoDB instances sit inside an AWS VPC network topology?',
    slug: 'cloud-aws-essentials',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    options: [
      { text: 'In a Private Subnet with no public IP, accessible only from app security groups inside the VPC', isCorrect: true, explanation: 'Load balancers sit in public subnets; databases stay isolated in private subnets.' },
      { text: 'In a Public Subnet with `0.0.0.0/0` inbound rules on port 27017', isCorrect: false, explanation: 'Opening DB ports to the public internet invites ransomware.' },
      { text: 'Directly inside client browser Service Workers', isCorrect: false, explanation: 'Databases run server-side inside VPCs.' },
      { text: 'Inside an S3 static website bucket', isCorrect: false, explanation: 'S3 is object storage, not a DB VPC subnet.' }
    ],
    idealAnswer: 'Place databases in isolated Private Subnets without Internet Gateway routes, restricting security group ingress strictly to backend application tier security groups.',
    concepts: ['AWS VPC', 'Private Subnets', 'Security Groups']
  }),
  buildTech({
    title: 'Terraform Declarative State vs Imperative Shell Scripts',
    prompt: 'Why is declarative Infrastructure as Code (Terraform) safer to re-run repeatedly (idempotent) than imperative AWS CLI bash scripts?',
    slug: 'infrastructure-as-code-terraform',
    level: 'easy',
    a: 1.7,
    b: -1.0,
    idealAnswer: 'Imperative scripts fail or create duplicate resources on re-runs unless custom checks exist everywhere. Declarative IaC compares desired HCL target state against `terraform.tfstate` and reconciles only necessary deltas.',
    concepts: ['Declarative IaC', 'State Reconciliation', 'Idempotency']
  }),
  buildTech({
    title: 'Metrics, Logs & Traces: The Three Pillars of Observability',
    prompt: 'Briefly distinguish Metrics (Prometheus), Structured Logs (JSON stdout), and Distributed Traces (OpenTelemetry).',
    slug: 'observability-prometheus-grafana',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Metrics are cheap numeric time-series aggregations (RPS, p95 latency, CPU). Logs record timestamped discrete event context. Traces stitch spans across multiple services to pinpoint where end-to-end latency occurred.',
    concepts: ['Observability', 'Metrics vs Logs vs Traces', 'Prometheus']
  }),
  buildTech({
    title: 'OpenTelemetry Trace Context Propagation Basics',
    prompt: 'How does an HTTP service pass trace correlation IDs when calling a downstream microservice or message consumer?',
    slug: 'distributed-tracing-opentelemetry',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'OpenTelemetry injects W3C `traceparent` headers into outbound HTTP/gRPC/Kafka headers so downstream services extract the same `trace_id`, link child `span_id`s to `parent_span_id`, and assemble a unified flamegraph.',
    concepts: ['traceparent', 'W3C Trace Context', 'Spans']
  }),
  buildTech({
    title: 'Reverse Proxy Benefits (NGINX / Envoy in Front of Node.js)',
    prompt: 'Why place NGINX or an L7 ingress proxy in front of Node.js HTTP servers in production?',
    slug: 'load-balancing-reverse-proxy',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'Reverse proxies terminate TLS centrally, enforce request timeouts/buffer protection against slowloris attacks, compress or serve static assets, and load-balance across multiple Node processes on ports 80/443.',
    concepts: ['Reverse Proxy', 'TLS Termination', 'Slowloris Protection']
  }),
  buildTech({
    title: 'AES-256 Encryption at Rest & KMS Key Management',
    prompt: 'What does "encryption at rest" protect against in cloud EBS/S3/MongoDB storage, and why delegate keys to KMS?',
    slug: 'data-encryption-tls-aes',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'Encryption at rest uses AES-256 so raw disk blocks, stolen snapshots, or retired drives are unreadable without keys. Cloud KMS stores master keys in HSMs, supports IAM audit logs, and automates key rotation.',
    concepts: ['AES-256', 'Encryption at Rest', 'Cloud KMS']
  }),
  buildMcq({
    title: 'Symmetric vs Asymmetric Encryption Usage',
    prompt: 'Why does TLS use asymmetric RSA/ECDSA during the handshake and symmetric AES/ChaCha20 for bulk data transfer?',
    slug: 'data-encryption-tls-aes',
    level: 'easy',
    a: 1.8,
    b: -0.7,
    options: [
      { text: 'Asymmetric cryptography securely exchanges keys without a pre-shared secret, while symmetric AES runs orders of magnitude faster per gigabyte', isCorrect: true, explanation: 'Hybrid encryption combines key-exchange safety with hardware-accelerated symmetric speed.' },
      { text: 'AES cannot encrypt JSON text characters', isCorrect: false, explanation: 'AES encrypts arbitrary bytes rapidly.' },
      { text: 'Asymmetric keys are shorter than 8 bits', isCorrect: false, explanation: 'RSA/ECDSA keys are 256-4096 bits.' },
      { text: 'TLS bans symmetric ciphers since HTTP/2', isCorrect: false, explanation: 'TLS 1.3 mandates fast AEAD symmetric ciphers (AES-GCM/ChaCha20).' }
    ],
    idealAnswer: 'Asymmetric Diffie-Hellman/ECDSA negotiates a shared session key securely over untrusted networks; symmetric AEAD ciphers (AES-GCM) then encrypt traffic at line rate.',
    concepts: ['TLS Handshake', 'Hybrid Encryption', 'AES-GCM']
  }),
  buildTech({
    title: 'Zero-Trust Least-Privilege Principle vs Perimeter Firewalls',
    prompt: 'Why is "trust everything inside the private VPC IP range" dangerous if one pod is compromised?',
    slug: 'zero-trust-architecture',
    level: 'easy',
    a: 1.8,
    b: -0.7,
    idealAnswer: 'Castle-and-moat perimeter trust lets an attacker who exploits one public web container move laterally unchecked across internal databases and admin APIs. Zero-trust requires explicit mTLS identity, RBAC, and NetworkPolicies on every hop.',
    concepts: ['Lateral Movement', 'Zero Trust', 'Microsegmentation']
  }),
  buildTech({
    title: 'IAM Principle of Least Privilege in Cloud Roles',
    prompt: 'Why should an application EC2/EKS pod never be granted `AdministratorAccess` or `s3:*` wildcard IAM permissions?',
    slug: 'cloud-aws-essentials',
    level: 'easy',
    a: 1.7,
    b: -0.6,
    idealAnswer: 'If RCE or SSRF hits the container, attackers query IMDSv2/pod tokens to inherit that role. Scoping IAM strictly to needed actions and specific bucket/prefix ARNs dramatically shrinks blast radius.',
    concepts: ['Least Privilege', 'IAM Scope', 'Blast Radius']
  }),
  buildTech({
    title: 'Systemd Service Management & Journald Logs on Linux',
    prompt: 'How do `systemctl restart app`, `systemctl enable app`, and `journalctl -u app -f` help operate Linux services?',
    slug: 'linux-command-line',
    level: 'easy',
    a: 1.7,
    b: -0.6,
    idealAnswer: '`enable` configures automatic startup after OS reboot; `restart` cycles the daemon cleanly; `journalctl -u app -f` tails live structured stdout/stderr unit logs for debugging.',
    concepts: ['systemd', 'journalctl', 'Linux Daemons']
  }),
  buildTech({
    title: 'TLS Certificate Renewal Automation & Mixed Content Errors',
    prompt: 'What causes expired-cert outages in production, and how do ACME / cert-manager automate renewals in Kubernetes?',
    slug: 'networking-dns-tcp-http',
    level: 'easy',
    a: 1.7,
    b: -1.4,
    idealAnswer: 'Manual annual TLS renewals are forgotten causing instant browser block errors. Let’s Encrypt ACME + Kubernetes cert-manager automatically complete HTTP-01/DNS-01 challenges and rotate Ingress Secrets weeks before expiry.',
    concepts: ['cert-manager', 'Let’s Encrypt', 'TLS Rotation']
  }),
  buildTech({
    title: 'CI/CD Pipeline Secrets Injection Without Hardcoding',
    prompt: 'Compare static encrypted repository secrets against OIDC federated short-lived cloud credentials in GitHub Actions.',
    slug: 'cicd-github-actions',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Static AWS keys live until rotated and can leak if misconfigured. GitHub OIDC issues a workflow-scoped JWT exchanged via AWS STS AssumeRoleWithWebIdentity for temporary (~15m) tokens scoped strictly to branch/environment.',
    concepts: ['GitHub OIDC', 'Short-Lived Tokens', 'CI Security']
  }),
  buildTech({
    title: 'Horizontal Pod Autoscaler (HPA) vs Cluster Autoscaler',
    prompt: 'Contrast what Kubernetes HPA scales versus what Cluster Autoscaler (or Karpenter) scales.',
    slug: 'horizontal-scaling-statelessness',
    level: 'easy',
    a: 1.8,
    b: -0.6,
    idealAnswer: 'HPA adds/removes Pod replicas when CPU, memory, or custom RPS metrics cross thresholds. When pending Pods exceed available node capacity, Cluster Autoscaler/Karpenter provisions additional cloud EC2/GCE worker nodes.',
    concepts: ['HPA', 'Cluster Autoscaler', 'Autoscaling']
  }),

  // MEDIUM (17 items covering b in [-0.5, 0.5])
  buildTech({
    title: 'Prometheus Counter vs Gauge vs Histogram Metric Types',
    prompt: 'Why must API request latency percentiles (p95, p99) be exported as Prometheus `Histogram` buckets instead of client-computed Gauge averages?',
    slug: 'observability-prometheus-grafana',
    level: 'medium',
    a: 1.9,
    b: -0.5,
    idealAnswer: 'Averaging Gauges/Summaries across multiple pods is mathematically invalid (`avg(p95)` != true fleet p95). Histograms count cumulative bucket observations (`le`) across pods so `histogram_quantile(0.95, sum(rate(...)) by (le))` aggregates accurately.',
    concepts: ['Prometheus Histogram', 'histogram_quantile', 'Percentile Math']
  }),
  buildTech({
    title: 'Grafana Alerting: Symptom-Based Burn Rate vs Noisy Thresholds',
    prompt: 'Why should on-call paging trigger on SLO error-budget burn rate and high p95 latency symptoms rather than momentary 80% CPU spikes?',
    slug: 'observability-prometheus-grafana',
    level: 'medium',
    a: 1.8,
    b: -0.4,
    idealAnswer: 'High CPU without user impact is healthy utilization, whereas noisy CPU alerts create alert fatigue. Symptom-based SLO burn-rate alerts wake engineers only when real user error rate or tail latency threatens availability budgets.',
    concepts: ['SLO Burn Rate', 'Alert Fatigue', 'SRE Monitoring']
  }),
  buildTech({
    title: 'OpenTelemetry Tail-Based vs Head-Based Trace Sampling',
    prompt: 'At 20,000 RPS where storing 100% of traces is cost-prohibitive, contrast head-based sampling with tail-based sampling.',
    slug: 'distributed-tracing-opentelemetry',
    level: 'medium',
    a: 1.9,
    b: -0.3,
    idealAnswer: 'Head-based sampling decides upfront (e.g. keep 1%), risking dropping rare 500 errors or slow 3s tails. Tail-based sampling in an OTel Collector buffers spans briefly so 100% of error and high-latency traces are captured alongside 1% normal traffic.',
    concepts: ['Tail Sampling', 'Head Sampling', 'OTel Collector']
  }),
  buildTech({
    title: 'Multi-Stage Dockerfile BuildKit Cache & Non-Root Distroless Hardening',
    prompt: 'How do `COPY package*.json` ordering, non-root `USER`, and `.dockerignore` improve Docker security and CI build speed?',
    slug: 'docker-multi-stage-compose',
    level: 'medium',
    a: 1.8,
    b: -0.2,
    idealAnswer: '.dockerignore skips node_modules/.git from build context. Copying package*.json before `src/` caches `npm ci` layers across code changes. Running as non-root prevents host root privilege escalation on container escape.',
    concepts: ['.dockerignore', 'Layer Cache', 'Non-Root Container']
  }),
  buildTech({
    title: 'GitHub Actions Concurrency Groups, Path Filters & Matrix Efficiency',
    prompt: 'How do `concurrency: cancel-in-progress` and monorepo `paths` filters cut CI minutes without sacrificing safety?',
    slug: 'cicd-github-actions',
    level: 'medium',
    a: 1.7,
    b: -0.1,
    idealAnswer: 'Concurrency groups auto-cancel superseded PR builds when developers push a new commit immediately, while monorepo path filtering skips server Jest runs on CSS-only client edits (keeping full runs mandatory before main release).',
    concepts: ['CI Optimization', 'Concurrency Cancellation', 'Monorepo CI']
  }),
  buildTech({
    title: 'Terraform Drift Detection, Import & Module Versioning',
    prompt: 'When an engineer hotfixes an AWS Security Group manually in the console, how does Terraform detect drift and reconcile safely?',
    slug: 'infrastructure-as-code-terraform',
    level: 'medium',
    a: 1.8,
    b: 0.0,
    idealAnswer: '`terraform plan -refresh-only` refreshes live cloud attributes into state and reports out-of-band console drift. Either revert manual edits cleanly via `terraform apply` or codify the change in HCL and `import` new resources.',
    concepts: ['Drift Detection', 'Terraform Import', 'Remote State']
  }),
  buildTech({
    title: 'Kubernetes StatefulSet vs Deployment for Clustered Databases',
    prompt: 'Why use a `StatefulSet` with headless Services instead of a `Deployment` when running stateful Kafka or MongoDB nodes in Kubernetes?',
    slug: 'kubernetes-architecture',
    level: 'medium',
    a: 1.9,
    b: 0.0,
    idealAnswer: 'StatefulSets guarantee deterministic ordinal pod hostnames (`mongo-0`, `mongo-1`), ordered startup/termination, and sticky persistent volume claim bindings per ordinal, whereas Deployment pods share random hashes and ephemeral PVCs.',
    concepts: ['StatefulSet', 'Sticky PVCs', 'Headless Service']
  }),
  buildTech({
    title: 'Kubernetes Ingress TLS Termination, Rate Limits & Graceful Shutdown (SIGTERM)',
    prompt: 'Trace what happens if a Node pod exits immediately without handling `SIGTERM` + `preStop` during Kubernetes rolling updates.',
    slug: 'kubernetes-ingress-helm',
    level: 'medium',
    a: 1.9,
    b: 0.1,
    idealAnswer: 'kube-proxy/Ingress endpoint removal is asynchronous with SIGTERM delivery. Without a `preStop: sleep 5` and graceful HTTP drain (`server.close()` closing idle keep-alives after draining active requests), in-flight requests get HTTP 502 connection reset errors.',
    concepts: ['Graceful Shutdown', 'SIGTERM', 'Zero-Downtime Rollout']
  }),
  buildTech({
    title: 'Linux ulimits, File Descriptors & Ephemeral Port Exhaustion',
    prompt: 'Why do high-concurrency Node/NGINX containers hit `EMFILE: too many open files`, and what sysctl / ulimit settings fix it?',
    slug: 'linux-command-line',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'Every TCP socket is a Linux file descriptor. Default `nofile` soft limits (1024) starve reverse proxies quickly; raise `ulimit -n` / container `LimitNOFILE` (e.g. 65536+) and reuse HTTP Keep-Alive connection pools downstream.',
    concepts: ['EMFILE', 'File Descriptors', 'ulimit']
  }),
  buildTech({
    title: 'DNS TTL Caching & Zero-Downtime Blue-Green DNS Cutovers',
    prompt: 'Why must DNS TTL be lowered (e.g. from 3600s to 60s) 24 hours before a DNS-based traffic migration?',
    slug: 'networking-dns-tcp-http',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'Recursive ISP/client resolvers cache old A/CNAME answers for up to the previous TTL window. Pre-lowering TTL ahead of cutover drains stale resolver caches so traffic shifts within ~60 seconds cleanly.',
    concepts: ['DNS TTL', 'Cutover Strategy', 'Resolver Caching']
  }),
  buildTech({
    title: 'mTLS Sidecar Certificates & SPIFFE Identity in Zero-Trust Clusters',
    prompt: 'How do SPIFFE/SPIRE IDs inside Istio Envoy sidecars prevent spoofed IP impersonation between internal microservices?',
    slug: 'zero-trust-architecture',
    level: 'medium',
    a: 1.9,
    b: 0.3,
    idealAnswer: 'Each workload receives a short-lived X.509 SVID certificate encoding its Kubernetes ServiceAccount SAN URI. Envoy enforces mutual TLS (mTLS) validating cryptographic caller identity before authorizing L7 HTTP paths.',
    concepts: ['mTLS', 'SPIFFE', 'Zero-Trust Identity']
  }),
  buildTech({
    title: 'AWS CloudWatch + S3 Lifecycle Policies & FinOps Spot Interruptions',
    prompt: 'How do Kubernetes workloads handle 2-minute AWS EC2 Spot termination warnings gracefully without dropping batch jobs?',
    slug: 'cloud-aws-essentials',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'Run AWS Node Termination Handler / Karpenter watching IMDS spot interruption events: cordon the node immediately, drain stateful/critical pods to On-Demand fallback pools, and rely on persistent job queues to resume interrupted work.',
    concepts: ['Spot Instances', 'Graceful Drain', 'FinOps']
  }),
  buildTech({
    title: 'NGINX / HAProxy KeepAlive Upstream Pools & Connection Reuse',
    prompt: 'Why does omitting `proxy_http_version 1.1` and `proxy_set_header Connection ""` in NGINX force fresh TCP connections on every upstream Node call?',
    slug: 'load-balancing-reverse-proxy',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'NGINX defaults upstream proxying to HTTP/1.0 with `Connection: close`. Enabling HTTP/1.1 + clearing Connection preserves persistent keepalive sockets to Node backends, cutting TIME_WAIT churn and tail latency.',
    concepts: ['NGINX Upstream', 'HTTP/1.1 KeepAlive', 'Proxy Tuning']
  }),
  buildTech({
    title: 'Git Bisect & Automated Regression Pinpointing',
    prompt: 'Explain how `git bisect` locates an exact regression commit among 1,000 commits in ~10 steps cleanly.',
    slug: 'git-version-control',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: '`git bisect` performs binary search (log2(1000) ~ 10 steps) between a known good commit and broken HEAD, optionally driven non-interactively via `git bisect run npm test` to isolate the exact offending commit automatically.',
    concepts: ['git bisect', 'Binary Search Debugging', 'CI Hygiene']
  }),
  buildTech({
    title: 'Cross-Region Database Backup Verification & Split-Brain Prevention',
    prompt: 'Why is an untested backup equivalent to no backup, and what automated restore drills validate RPO/RTO claims?',
    slug: 'cap-theorem-consistency',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Silent snapshot corruption, missing KMS cross-region key grants, or slow multi-hour index rebuilds break RTO in real incidents. Scheduled automated staging restores verify backup checksums and measure actual end-to-end recovery time.',
    concepts: ['Backup Drills', 'Recovery Validation', 'Consistency']
  }),
  buildTech({
    title: 'Container Runtime Security: Seccomp, AppArmor & ReadOnlyRootFilesystem',
    prompt: 'How do `readOnlyRootFilesystem: true`, dropping Linux `ALL` capabilities, and Seccomp profiles harden Kubernetes containers?',
    slug: 'docker-containers',
    level: 'medium',
    a: 1.9,
    b: 0.5,
    idealAnswer: 'Dropping root capabilities (`CAP_NET_RAW`, `SYS_ADMIN`) and enabling `RuntimeDefault` Seccomp blocks dangerous kernel syscalls. Making the root container filesystem read-only (with writable `emptyDir` for `/tmp`) prevents malware binary drops.',
    concepts: ['Seccomp', 'Pod Security', 'Least Privilege']
  }),
  buildTech({
    title: 'Envelope Encryption With Data Keys (DEK) and Master Keys (KEK)',
    prompt: 'How does envelope encryption allow fast local AES encryption of 1 GB files while keeping KMS calls tiny?',
    slug: 'data-encryption-tls-aes',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Ask KMS once for a plaintext + KMS-encrypted Data Encryption Key (DEK). Encrypt the 1 GB payload locally at full CPU speed using AES-GCM with the plaintext DEK, store only the encrypted DEK alongside ciphertext, and zero out the plaintext DEK from RAM.',
    concepts: ['Envelope Encryption', 'DEK/KEK', 'KMS']
  }),

  // EXPERT (5 items covering b in [1.7, 2.5])
  buildTech({
    title: 'eBPF XDP/Cilium CNI Packet Processing vs Legacy kube-proxy iptables',
    prompt: 'Why do O(N) iptables chains degrade Kubernetes Service latency at 10,000+ Services, and how does Cilium eBPF replace them in O(1)?',
    slug: 'kubernetes-architecture',
    level: 'expert',
    a: 2.0,
    b: 1.8,
    roundType: 'system_design',
    idealAnswer: 'iptables updates rewrite massive sequential rule lists lock-globally on pod churn and traverse rules linearly per packet. eBPF/Cilium compiles BPF maps (hash lookups) attached at socket/XDP hooks performing O(1) service load balancing inside the kernel directly.',
    concepts: ['eBPF', 'Cilium', 'iptables Bottleneck']
  }),
  buildTech({
    title: 'Distributed Tracing Tail-Sampling Router Architecture Across Collector Tiers',
    prompt: 'Design a two-tier OpenTelemetry Collector deployment ensuring all spans of a trace route to the exact same tail-sampling collector instance.',
    slug: 'distributed-tracing-opentelemetry',
    level: 'expert',
    a: 2.0,
    b: 2.0,
    roundType: 'system_design',
    idealAnswer: 'Tier 1 Gateway Collectors use the `loadbalancing` exporter hashing by `traceID` consistently onto Tier 2 stateful Tail-Sampling Collectors. Thus all spans for trace T land in the same Tier 2 RAM buffer cleanly even when pods autoscale.',
    concepts: ['TraceID Hashing', 'OTel Two-Tier', 'Consistent Routing']
  }),
  buildTech({
    title: 'Zero-Downtime etcd Quorum Compaction, Snapshot Defrag & Control Plane Sizing',
    prompt: 'Diagnose `etcdserver: mvcc: database space exceeded` on a busy Kubernetes control plane and design non-disruptive compaction & defragmentation.',
    slug: 'kubernetes-ingress-helm',
    level: 'expert',
    a: 1.9,
    b: 2.2,
    roundType: 'system_design',
    idealAnswer: 'High pod/config churn fills etcd’s default 2-8 GB quota with historical MVCC revisions, putting etcd in read-only maintenance alarm. Compact old revisions, run `etcdctl defrag` sequentially one member at a time (never whole quorum simultaneously), and tune `--auto-compaction-retention`.',
    concepts: ['etcd Quotas', 'MVCC Compaction', 'Control Plane SRE']
  }),
  buildTech({
    title: 'Kernel TCP BBR vs CUBIC Congestion Control & ECN Tuning Under Packet Loss',
    prompt: 'Why does BBR maintain far higher WAN throughput than loss-based CUBIC across cross-continent links with shallow 1% random loss?',
    slug: 'networking-dns-tcp-http',
    level: 'expert',
    a: 2.0,
    b: 2.4,
    roundType: 'system_design',
    idealAnswer: 'CUBIC mistakes single random packet drops for bufferbloat congestion and halves cwnd aggressively. BBR models bottleneck bandwidth (BtlBw) and minimum RTT (RTprop) pacing packets cleanly at capacity without emptying pipes on minor loss.',
    concepts: ['TCP BBR', 'CUBIC', 'Congestion Control']
  }),
  buildTech({
    title: 'Multi-Account AWS Landing Zone SCPs, VPC Transit Gateway & Blast-Radius Isolation',
    prompt: 'Design a multi-account AWS Organization architecture separating CI/CD deployers, staging, production data, and audit logging with immutable guardrails.',
    slug: 'zero-trust-architecture',
    level: 'expert',
    a: 2.0,
    b: 2.5,
    roundType: 'system_design',
    idealAnswer: 'Enforce AWS Organizations Service Control Policies (SCPs) blocking root access, CloudTrail disabling, and public S3 ACLs; isolate Audit/Log Archive account with write-once S3 Object Lock; peer via Transit Gateway + RAM-shared subnets and strict IAM boundaries.',
    concepts: ['AWS Organizations', 'SCP Guardrails', 'Multi-Account Security']
  })
];

export default expandedDevopsQuestions;
