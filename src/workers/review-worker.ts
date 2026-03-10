import 'dotenv/config';
import { JOB_NAMES, QUEUE_NAMES } from '../constants';
import ReviewService from '../services/review.service';
import type { ReviewJob, ReviewResult } from '../types';
import logger from '../utils/logger';
import { createQueue, getRedisClient } from '../utils/queue';

// Create queue
const reviewQueue = createQueue(QUEUE_NAMES.PR_REVIEWS);

// Create review service
const reviewService = new ReviewService();

// Configure concurrency
const concurrency = Number.parseInt(process.env.QUEUE_CONCURRENCY || '3', 10);

logger.info('Review worker starting', { concurrency });

/**
 * Sanitize error for logging (remove sensitive info in production)
 */
function sanitizeError(error: Error): Record<string, unknown> {
  if (process.env.NODE_ENV === 'production') {
    return {
      message: error.message,
      name: error.name,
    };
  }
  return {
    message: error.message,
    name: error.name,
    stack: error.stack,
  };
}

/**
 * Start the Copilot client and begin processing jobs
 */
async function startWorker(): Promise<void> {
  await reviewService.startAIClient();

  /**
   * Process review jobs
   */
  reviewQueue.process(
    JOB_NAMES.REVIEW_PR,
    concurrency,
    async (job: ReviewJob): Promise<ReviewResult> => {
      const { repoSlug, pullRequestId, event } = job.data;

      logger.info('Processing review job', {
        jobId: job.id,
        repoSlug,
        pullRequestId,
        event,
      });

      try {
        await job.progress(10);

        // Get Redis client for distributed locking
        const redisClient = getRedisClient(reviewQueue);

        // Perform review with distributed locking
        const result = await reviewService.reviewPullRequest(repoSlug, pullRequestId, redisClient);

        await job.progress(100);

        logger.info('Review job completed', {
          jobId: job.id,
          repoSlug,
          pullRequestId,
          result,
        });

        return result;
      } catch (error) {
        logger.error('Review job failed', {
          jobId: job.id,
          repoSlug,
          pullRequestId,
          ...sanitizeError(error as Error),
        });

        throw error;
      }
    },
  );
}

/**
 * Handle worker errors
 */
reviewQueue.on('error', (error: Error) => {
  logger.error('Queue error', sanitizeError(error));
});

reviewQueue.on('failed', (job, error) => {
  logger.error('Job permanently failed', {
    jobId: job.id,
    repoSlug: job.data.repoSlug,
    prId: job.data.pullRequestId,
    attempts: job.attemptsMade,
    ...sanitizeError(error),
  });
});

/**
 * Graceful shutdown
 */
async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal} received, closing worker gracefully`);
  try {
    await reviewQueue.close();
    await reviewService.stopAIClient();
    process.exit(0);
  } catch (error) {
    logger.error('Error during worker shutdown', sanitizeError(error as Error));
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Start the worker
startWorker()
  .then(() => {
    logger.info('Review worker ready and waiting for jobs');
  })
  .catch((error) => {
    logger.error('Failed to start worker', sanitizeError(error as Error));
    process.exit(1);
  });
