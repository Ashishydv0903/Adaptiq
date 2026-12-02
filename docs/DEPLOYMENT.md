# AdaptIQ Deployment Guide

AdaptIQ packages its Express + Socket.io API, ML/IRT adaptive engine, and React + Vite SPA into a single production container (`app`) alongside MongoDB (`mongo`) and an optional Redis cache (`redis` profile).

---

## Prerequisites

- Docker Engine `>= 24` and Docker Compose v2 (`docker compose`)
- Strong secrets for JWT signing (`JWT_SECRET` and `JWT_REFRESH_SECRET`, each at least 32 characters)

---

## One-Command Deployment

### Standard Stack (`app` + `mongo`)

Generate/export your environment secrets and start the stack in detached mode:

```bash
JWT_SECRET="$(openssl rand -hex 32)" \
JWT_REFRESH_SECRET="$(openssl rand -hex 32)" \
docker compose up -d --build
```

On Windows PowerShell:

```powershell
$env:JWT_SECRET = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
$env:JWT_REFRESH_SECRET = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
docker compose up -d --build
```

Services started:
- **AdaptIQ App (SPA + REST API + Socket.io)**: `http://localhost:5000`
- **Health Check**: `http://localhost:5000/api/health`
- **Prometheus Metrics**: `http://localhost:5000/metrics`
- **MongoDB 7**: `localhost:27017` (persisted via `adaptiq_mongo_data`)

### With Optional Redis Cache (`app` + `mongo` + `redis`)

Enable the optional Redis profile to share question-pool and taxonomy caches across replicas:

```bash
JWT_SECRET="$(openssl rand -hex 32)" \
JWT_REFRESH_SECRET="$(openssl rand -hex 32)" \
REDIS_URL="redis://redis:6379" \
docker compose --profile redis up -d --build
```

---

## Seeding Data

To populate the skill taxonomy (83 skills), learning resources, 420 calibrated questions, and sample users into the running `mongo` container:

```bash
docker compose exec app npm --prefix server run seed
```

---

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `JWT_SECRET` | Yes | — | Access token signing secret (`>= 32` chars in production) |
| `JWT_REFRESH_SECRET` | Yes | — | Refresh token signing secret (`>= 32` chars in production) |
| `MONGO_URI` | No | `mongodb://mongo:27017/adaptiq` | MongoDB connection URI |
| `REDIS_URL` | No | *(empty)* | Optional Redis URL for distributed `poolCache` |
| `GEMINI_API_KEY` | No | *(empty)* | Gemini LLM API key; falls back to heuristic scorer if unset |
| `JUDGE0_URL` | No | *(empty)* | Optional Judge0 code-execution sandbox endpoint |
| `PORT` | No | `5000` | HTTP port exposed on the host |

---

## Observability (Pino Logs, Prometheus & Grafana)

1. **Structured JSON Logs**: All API requests and scoring queue workers log JSON lines with `requestId` correlation (`X-Request-Id`) and automatic secret redaction (`authorization`, `password`, `refreshToken`, `token`).
2. **Prometheus Scrape Target**: Point Prometheus at `app:5000/metrics` (exposes `adaptiq_http_request_duration_seconds`, `adaptiq_llm_latency_seconds`, `adaptiq_scoring_queue_length`, `adaptiq_mongo_ping_duration_seconds`, and Node.js runtime metrics).
3. **Grafana Dashboard**: Import [grafana-dashboard.json](file:///C:/Users/Ashish%20Yadav/.gemini/antigravity/scratch/adaptiq/docs/grafana-dashboard.json) (`docs/grafana-dashboard.json`) into Grafana.

---

## Teardown

```bash
# Stop containers (preserves database volume)
docker compose --profile redis down

# Stop containers and remove persisted database/cache volumes
docker compose --profile redis down -v
```
