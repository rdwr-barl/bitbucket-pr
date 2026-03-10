import 'dotenv/config';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { QUEUE_NAMES } from './constants';
import type { ReviewQueue } from './types';
import logger from './utils/logger';
import { closeQueue, createQueue } from './utils/queue';
import { createWebhookHandler } from './webhooks/handler';

// Validate required environment variables
const requiredEnvVars = [
  'BITBUCKET_WORKSPACE',
  'BITBUCKET_USERNAME',
  'BITBUCKET_TOKEN',
  'COPILOT_GITHUB_TOKEN',
];

const missing = requiredEnvVars.filter((varName) => !process.env[varName]);
if (missing.length > 0) {
  logger.error('Missing required environment variables', { missing });
  process.exit(1);
}

// Warn about missing optional security variables in production
if (process.env.NODE_ENV === 'production') {
  if (!process.env.WEBHOOK_SECRET) {
    logger.error('WEBHOOK_SECRET is required in production');
    process.exit(1);
  }
  if (!process.env.MANUAL_REVIEW_API_KEY) {
    logger.warn('MANUAL_REVIEW_API_KEY not set - manual review endpoint will be inaccessible');
  }
}

// Create Express app
const app: Express = express();
const port = Number.parseInt(process.env.PORT || '3000', 10);

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
      },
    },
    hsts: process.env.NODE_ENV === 'production',
  }),
);

// Trust proxy if behind reverse proxy
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', 1);
}

// Create review queue
const reviewQueue: ReviewQueue = createQueue(QUEUE_NAMES.PR_REVIEWS);

// Apply webhook routes
app.use('/', createWebhookHandler(reviewQueue));

// Error handling middleware
app.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
  logger.error('Unhandled error', {
    error: err.message,
    stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined,
  });
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
const server = app.listen(port, () => {
  logger.info('PR Review Service started', {
    port,
    nodeEnv: process.env.NODE_ENV,
    workspace: process.env.BITBUCKET_WORKSPACE,
  });
});

// Graceful shutdown
const shutdown = async (signal: string): Promise<void> => {
  logger.info(`${signal} received, shutting down gracefully`);

  server.close(() => {
    logger.info('HTTP server closed');
  });

  await closeQueue(reviewQueue);

  process.exit(0);
};

process.on('SIGTERM', () =>
  shutdown('SIGTERM').catch((err) => {
    logger.error('Error during shutdown', { error: (err as Error).message });
    process.exit(1);
  }),
);

process.on('SIGINT', () =>
  shutdown('SIGINT').catch((err) => {
    logger.error('Error during shutdown', { error: (err as Error).message });
    process.exit(1);
  }),
);

// Handle unhandled rejections
process.on('unhandledRejection', (reason: unknown) => {
  logger.error('Unhandled Rejection', { reason: String(reason) });
});

export default app;
