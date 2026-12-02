/**
 * @file Structured Request Logging & Prometheus HTTP Latency Middleware
 * Assigns a correlation X-Request-Id header, attaches req.log (pino child),
 * logs JSON request completion, and observes adaptiq_http_request_duration_seconds.
 */

import crypto from 'crypto';
import { createRequestLogger } from '../config/logger.js';
import { recordHttpRequestDuration } from '../services/metrics.js';

function normalizeRouteLabel(req) {
  if (req.route?.path) {
    const base = req.baseUrl || '';
    return `${base}${req.route.path}`;
  }
  const cleanUrl = (req.originalUrl || req.url || '/').split('?')[0];
  // Collapse 24-char ObjectIds to :id to avoid high-cardinality Prometheus series
  return cleanUrl.replace(/\/[a-f0-9]{24}\b/gi, '/:id');
}

export const requestLogger = (req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0
      ? incomingId.trim().slice(0, 128)
      : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  req.log = createRequestLogger(requestId);

  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationSec = Number(process.hrtime.bigint() - startNs) / 1e9;
    const durationMs = Number((durationSec * 1000).toFixed(2));
    const routeLabel = normalizeRouteLabel(req);

    recordHttpRequestDuration({
      method: req.method,
      route: routeLabel,
      statusCode: res.statusCode,
      durationSeconds: durationSec
    });

    if (process.env.NODE_ENV !== 'test') {
      req.log.info('http_request', {
        method: req.method,
        path: (req.originalUrl || req.url || '/').split('?')[0],
        route: routeLabel,
        statusCode: res.statusCode,
        durationMs
      });
    }
  });

  next();
};

export default requestLogger;
