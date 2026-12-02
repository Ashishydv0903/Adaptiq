/**
 * @file Prometheus Observability Metrics (`prom-client`)
 * Exposes:
 *  - adaptiq_http_request_duration_seconds (Histogram)
 *  - adaptiq_llm_latency_seconds (Histogram)
 *  - adaptiq_scoring_queue_length (Gauge)
 *  - adaptiq_mongo_ping_duration_seconds (Gauge + Histogram)
 *  - Standard Node.js runtime default metrics
 */

import client from 'prom-client';
import mongoose from 'mongoose';

export const metricsRegistry = new client.Registry();

client.collectDefaultMetrics({
  register: metricsRegistry,
  prefix: 'adaptiq_nodejs_'
});

export const httpRequestDurationSeconds = new client.Histogram({
  name: 'adaptiq_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry]
});

export const llmLatencySeconds = new client.Histogram({
  name: 'adaptiq_llm_latency_seconds',
  help: 'LLM completion latency in seconds',
  labelNames: ['model', 'status'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 12],
  registers: [metricsRegistry]
});

export const scoringQueueLengthGauge = new client.Gauge({
  name: 'adaptiq_scoring_queue_length',
  help: 'Current ScoringQueue backlog and active jobs',
  labelNames: ['state'],
  registers: [metricsRegistry]
});

export const mongoPingDurationSeconds = new client.Gauge({
  name: 'adaptiq_mongo_ping_duration_seconds',
  help: 'Latest MongoDB admin ping latency in seconds',
  registers: [metricsRegistry]
});

export const mongoPingHistogram = new client.Histogram({
  name: 'adaptiq_mongo_ping_latency_seconds',
  help: 'MongoDB admin ping latency histogram in seconds',
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [metricsRegistry]
});

export const mongoConnectedGauge = new client.Gauge({
  name: 'adaptiq_mongo_connected',
  help: '1 if MongoDB is connected (readyState === 1), 0 otherwise',
  registers: [metricsRegistry]
});

export function recordHttpRequestDuration({ method, route, statusCode, durationSeconds }) {
  try {
    httpRequestDurationSeconds.observe(
      { method: method || 'GET', route: route || 'unknown', status_code: String(statusCode || 200) },
      Math.max(0, durationSeconds)
    );
  } catch {
    // Do not fail HTTP traffic on metric label edge cases
  }
}

export function recordLlmLatency({ model = 'gemini', status = 'ok', durationSeconds }) {
  try {
    llmLatencySeconds.observe({ model, status }, Math.max(0, durationSeconds));
  } catch {
    // Non-blocking telemetry
  }
}

export function updateScoringQueueMetrics({ pending = 0, active = 0 } = {}) {
  try {
    scoringQueueLengthGauge.set({ state: 'pending' }, Math.max(0, pending));
    scoringQueueLengthGauge.set({ state: 'active' }, Math.max(0, active));
    scoringQueueLengthGauge.set({ state: 'total' }, Math.max(0, pending + active));
  } catch {
    // Non-blocking telemetry
  }
}

export async function probeMongoPing() {
  const connected = mongoose.connection?.readyState === 1;
  mongoConnectedGauge.set(connected ? 1 : 0);

  if (!connected || !mongoose.connection?.db) {
    mongoPingDurationSeconds.set(-1);
    return -1;
  }

  const start = process.hrtime.bigint();
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
    mongoPingDurationSeconds.set(durationSec);
    mongoPingHistogram.observe(durationSec);
    return durationSec;
  } catch {
    mongoConnectedGauge.set(0);
    mongoPingDurationSeconds.set(-1);
    return -1;
  }
}

export function createMetricsHandler(getQueueStats = () => ({ pending: 0, active: 0 })) {
  return async (req, res) => {
    try {
      const configuredToken = process.env.METRICS_TOKEN;
      if (configuredToken) {
        const auth = req.headers.authorization || '';
        if (auth !== `Bearer ${configuredToken}`) {
          return res.status(401).json({ success: false, message: 'Unauthorized metrics scrape' });
        }
      }

      const qStats = getQueueStats();
      updateScoringQueueMetrics(qStats);
      await probeMongoPing();

      res.set('Content-Type', metricsRegistry.contentType);
      res.status(200).send(await metricsRegistry.metrics());
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  };
}

export default {
  metricsRegistry,
  httpRequestDurationSeconds,
  llmLatencySeconds,
  scoringQueueLengthGauge,
  mongoPingDurationSeconds,
  mongoPingHistogram,
  mongoConnectedGauge,
  recordHttpRequestDuration,
  recordLlmLatency,
  updateScoringQueueMetrics,
  probeMongoPing,
  createMetricsHandler
};
