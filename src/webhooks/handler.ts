import express, { type Router, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { JOB_NAMES, RATE_LIMITS } from '../constants';
import type {
  HealthCheckResponse,
  QueueStatusResponse,
  ReviewQueue,
  WebhookRequest,
} from '../types';
import logger from '../utils/logger';
import { extractPRInfo, shouldReview, verifyWebhookSignature } from './validator';

/**
 * Validate API key for protected endpoints
 */
function validateApiKey(req: Request, res: Response, next: NextFunction): void {
  const apiKey = req.headers['x-api-key'] as string | undefined;
  const expectedKey = process.env.MANUAL_REVIEW_API_KEY;

  // In development, allow requests without API key if not configured
  if (!expectedKey && process.env.NODE_ENV !== 'production') {
    logger.warn('MANUAL_REVIEW_API_KEY not configured, allowing request in development');
    next();
    return;
  }

  if (!expectedKey) {
    logger.error('MANUAL_REVIEW_API_KEY not configured in production');
    res.status(500).json({ error: 'Server misconfigured' });
    return;
  }

  if (!apiKey || apiKey !== expectedKey) {
    logger.warn('Invalid or missing API key for manual review');
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  next();
}

/**
 * Create webhook handler
 */
export function createWebhookHandler(queue: ReviewQueue): Router {
  const router = express.Router();

  // Rate limiters
  const webhookLimiter = rateLimit({
    windowMs: RATE_LIMITS.WEBHOOK.WINDOW_MS,
    max: RATE_LIMITS.WEBHOOK.MAX_REQUESTS,
    message: { error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  const manualReviewLimiter = rateLimit({
    windowMs: RATE_LIMITS.MANUAL_REVIEW.WINDOW_MS,
    max: RATE_LIMITS.MANUAL_REVIEW.MAX_REQUESTS,
    message: { error: 'Too many manual review requests' },
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Raw body parser for signature verification
  router.use(
    express.json({
      verify: (req: WebhookRequest, _res: Response, buf: Buffer) => {
        req.rawBody = buf.toString();
      },
    }),
  );

  /**
   * Health check endpoint
   */
  router.get('/health', async (_req: Request, res: Response): Promise<void> => {
    try {
      const client = queue.client as { status?: string } | undefined;
      const isReady = client?.status === 'ready';

      const response: HealthCheckResponse = {
        status: isReady ? 'ok' : 'degraded',
        service: 'bitbucket-pr-reviewer',
        redis: isReady ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
      };

      res.json(response);
    } catch (error) {
      logger.error('Health check failed', { error: (error as Error).message });
      res.status(503).json({
        status: 'unhealthy',
        service: 'bitbucket-pr-reviewer',
        error: (error as Error).message,
      });
    }
  });

  /**
   * Webhook endpoint with rate limiting
   */
  router.post(
    '/webhook',
    webhookLimiter,
    async (req: WebhookRequest, res: Response): Promise<void> => {
      try {
        const signature = req.headers['x-hub-signature'] as string | undefined;
        const eventKey = req.headers['x-event-key'] as string | undefined;

        logger.info('Received webhook', {
          event: eventKey,
          hasSignature: !!signature,
        });

        // Verify signature - REQUIRED in production
        const secret = process.env.WEBHOOK_SECRET;
        if (!secret && process.env.NODE_ENV === 'production') {
          logger.error('WEBHOOK_SECRET is required in production');
          res.status(500).json({ error: 'Server misconfigured' });
          return;
        }

        if (secret) {
          const isValid = verifyWebhookSignature(req.rawBody || '', signature, secret);
          if (!isValid) {
            logger.warn('Invalid webhook signature');
            res.status(401).json({ error: 'Invalid signature' });
            return;
          }
        } else {
          logger.warn('Webhook secret not configured, skipping signature verification (dev only)');
        }

        // Extract PR information
        const prInfo = extractPRInfo(req.body);
        if (!prInfo) {
          logger.warn('Could not extract PR info from webhook');
          res.status(400).json({ error: 'Invalid webhook payload' });
          return;
        }

        // Check if should review
        if (!shouldReview(eventKey || '', prInfo.state)) {
          logger.info('Skipping review for event', {
            event: eventKey,
            state: prInfo.state,
          });
          res.status(200).json({ message: 'Event ignored' });
          return;
        }

        // Add to queue for async processing
        const job = await queue.add(
          JOB_NAMES.REVIEW_PR,
          {
            repoSlug: prInfo.repoSlug,
            pullRequestId: prInfo.id,
            event: eventKey || 'unknown',
            prInfo,
          },
          {
            jobId: `${prInfo.repoSlug}-pr-${prInfo.id}`,
            removeOnComplete: true,
            removeOnFail: false,
          },
        );

        logger.info('PR review queued', {
          jobId: job.id,
          repoSlug: prInfo.repoSlug,
          prId: prInfo.id,
        });

        res.status(200).json({
          message: 'Webhook received',
          jobId: job.id,
        });
      } catch (error) {
        logger.error('Error processing webhook', { error: (error as Error).message });
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  /**
   * Trigger manual review (for testing) - Protected endpoint
   */
  router.post(
    '/review/:repoSlug/:prId',
    manualReviewLimiter,
    validateApiKey,
    async (req: Request, res: Response): Promise<void> => {
      try {
        const { repoSlug, prId } = req.params;

        const prIdNum = Number.parseInt(prId, 10);
        if (isNaN(prIdNum) || prIdNum <= 0) {
          res.status(400).json({ error: 'Invalid PR ID' });
          return;
        }

        const job = await queue.add(
          JOB_NAMES.REVIEW_PR,
          {
            repoSlug,
            pullRequestId: prIdNum,
            event: 'manual',
            prInfo: { id: prIdNum, repoSlug, title: '', state: 'OPEN' },
          },
          {
            jobId: `manual-${repoSlug}-pr-${prIdNum}-${Date.now()}`,
            removeOnComplete: true,
          },
        );

        logger.info('Manual review triggered', { repoSlug, prId: prIdNum, jobId: job.id });

        res.status(200).json({
          message: 'Review triggered',
          jobId: job.id,
        });
      } catch (error) {
        logger.error('Error triggering manual review', { error: (error as Error).message });
        res.status(500).json({ error: (error as Error).message });
      }
    },
  );

  /**
   * Queue status endpoint
   */
  router.get('/queue/status', async (_req: Request, res: Response): Promise<void> => {
    try {
      const [waiting, active, completed, failed] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
      ]);

      const response: QueueStatusResponse = {
        waiting,
        active,
        completed,
        failed,
      };

      res.json(response);
    } catch (error) {
      logger.error('Error getting queue status', { error: (error as Error).message });
      res.status(500).json({ error: (error as Error).message });
    }
  });

  return router;
}

export default createWebhookHandler;
