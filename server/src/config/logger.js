/**
 * @file Structured Pino JSON Logger for AdaptIQ
 * Outputs structured JSON logs with ISO timestamps, redaction, and requestId child loggers.
 */

import pino from 'pino';

export function createPinoLogger(options = {}) {
  const isTest = process.env.NODE_ENV === 'test';
  return pino(
    {
      level: options.level || process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
      base: {
        service: 'adaptiq-server',
        env: process.env.NODE_ENV || 'development',
        ...(options.base || {})
      },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: ['req.headers.authorization', 'password', 'refreshToken', 'token'],
        censor: '[REDACTED]'
      },
      ...options.pinoOptions
    },
    options.destination
  );
}

export const pinoInstance = createPinoLogger();

function logWithLevel(instance, level, message, meta) {
  if (meta && typeof meta === 'object') {
    instance[level](meta, String(message));
  } else if (meta !== undefined && meta !== '') {
    instance[level]({ detail: meta }, String(message));
  } else {
    instance[level](String(message));
  }
}

export function createRequestLogger(requestId, extra = {}) {
  const child = pinoInstance.child({ requestId, ...extra });
  return {
    child,
    info: (message, meta) => logWithLevel(child, 'info', message, meta),
    warn: (message, meta) => logWithLevel(child, 'warn', message, meta),
    error: (message, meta) => logWithLevel(child, 'error', message, meta),
    debug: (message, meta) => logWithLevel(child, 'debug', message, meta)
  };
}

export const logger = {
  info: (message, meta) => logWithLevel(pinoInstance, 'info', message, meta),
  warn: (message, meta) => logWithLevel(pinoInstance, 'warn', message, meta),
  error: (message, meta) => logWithLevel(pinoInstance, 'error', message, meta),
  debug: (message, meta) => logWithLevel(pinoInstance, 'debug', message, meta),
  child: (bindings) => createRequestLogger(bindings?.requestId, bindings)
};

export default logger;
