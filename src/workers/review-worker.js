require('dotenv').config();
const logger = require('../utils/logger');
const { createQueue } = require('../utils/queue');
const ReviewService = require('../services/review.service');

// Create queue
const reviewQueue = createQueue('pr-reviews');

// Create review service
const reviewService = new ReviewService();

// Configure concurrency
const concurrency = parseInt(process.env.QUEUE_CONCURRENCY || '3');

logger.info('Review worker starting', { concurrency });

/**
 * Process review jobs
 */
reviewQueue.process('review-pr', concurrency, async (job) => {
  const { repoSlug, pullRequestId, event, prInfo } = job.data;

  logger.info('Processing review job', { 
    jobId: job.id,
    repoSlug, 
    pullRequestId,
    event
  });

  try {
    // Update job progress
    await job.progress(10);

    // Perform review
    const result = await reviewService.reviewPullRequest(repoSlug, pullRequestId);

    await job.progress(100);

    logger.info('Review job completed', { 
      jobId: job.id,
      repoSlug,
      pullRequestId,
      result
    });

    return result;

  } catch (error) {
    logger.error('Review job failed', { 
      jobId: job.id,
      repoSlug,
      pullRequestId,
      error: error.message,
      stack: error.stack
    });
    
    throw error; // Re-throw to trigger retry
  }
});

/**
 * Handle worker errors
 */
reviewQueue.on('error', (error) => {
  logger.error('Queue error', { error: error.message });
});

reviewQueue.on('failed', (job, error) => {
  logger.error('Job permanently failed', { 
    jobId: job.id,
    repoSlug: job.data.repoSlug,
    prId: job.data.pullRequestId,
    attempts: job.attemptsMade,
    error: error.message
  });
});

/**
 * Graceful shutdown
 */
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, closing worker gracefully');
  await reviewQueue.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, closing worker gracefully');
  await reviewQueue.close();
  process.exit(0);
});

logger.info('Review worker ready and waiting for jobs');
