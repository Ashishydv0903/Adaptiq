import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const shouldSkipRateLimit = () =>
  process.env.BENCHMARK === 'true' ||
  (process.env.NODE_ENV === 'test' && process.env.FORCE_RATE_LIMIT !== 'true');

/**
 * Standard API rate limiter
 */
export const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  message: {
    success: false,
    status: 'fail',
    message: 'Too many requests from this IP, please try again after 15 minutes.'
  }
});

/**
 * Strict limiter for authentication routes (login, register)
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 20), // max 20 attempts per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  message: {
    success: false,
    status: 'fail',
    message: 'Too many authentication attempts. Please try again after 15 minutes.'
  }
});

/**
 * Answer submission & code execution limiter per candidate/IP
 */
export const answerLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.ANSWER_RATE_LIMIT_MAX || 30), // max 30 answer submissions per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.id || req.user?._id || req.ip),
  skip: shouldSkipRateLimit,
  message: {
    success: false,
    status: 'fail',
    message: 'Answer submission rate limit exceeded. Please wait before submitting another response.'
  }
});

/**
 * LLM generation limiter to prevent API budget exhaustion
 */
export const llmLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30, // max 30 LLM requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  message: {
    success: false,
    status: 'fail',
    message: 'AI evaluation rate limit reached. Please wait a moment before sending more responses.'
  }
});
