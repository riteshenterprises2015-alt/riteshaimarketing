/**
 * Structured Logging Configuration
 * Uses Pino for high-performance JSON logging with secret redaction.
 * In production, logs are shipped to stdout for collection by log aggregators.
 */

import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
      },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'body.password',
      'body.passwordHash',
      'body.refreshToken',
      'body.accessToken',
      'body.clientSecret',
      'body.developerToken',
      'body.apiKey',
      'body.accessTokenEncrypted',
      'body.refreshTokenEncrypted',
    ],
    remove: true,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  base: {
    env: process.env.NODE_ENV,
    service: 'riteshe-ai-marketing-api',
    version: process.env.npm_package_version || '0.1.0',
  },
});

export type Logger = typeof logger;

/**
 * Create a child logger with additional context
 */
export function createLogger(context: Record<string, unknown>) {
  return logger.child(context);
}

/**
 * Log an error with context (does not throw)
 */
export function logError(error: Error, context?: Record<string, unknown>) {
  logger.error({
    err: error,
    message: error.message,
    stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
    ...context,
  });
}

/**
 * Log an audit event (security-relevant actions)
 */
export function logAudit(action: string, details: Record<string, unknown>, userId?: string) {
  logger.info({
    event: 'audit',
    action,
    userId,
    ...details,
  });
}
