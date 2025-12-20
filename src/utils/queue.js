const Queue = require('bull');
const logger = require('./logger');

const REDIS_CONFIG = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  enableReadyCheck: false
};

/**
 * Create a Bull queue with standard configuration
 */
function createQueue(name, options = {}) {
  const queue = new Queue(name, {
    redis: REDIS_CONFIG,
    defaultJobOptions: {
      attempts: parseInt(process.env.QUEUE_MAX_RETRIES || '3'),
      backoff: {
        type: 'exponential',
        delay: 2000
      },
      removeOnComplete: 100, // Keep last 100 completed jobs
      removeOnFail: 200      // Keep last 200 failed jobs
    },
    ...options
  });

  // Queue event handlers
  queue.on('error', (error) => {
    logger.error('Queue error', { queue: name, error: error.message });
  });

  queue.on('failed', (job, error) => {
    logger.error('Job failed', { 
      queue: name,
      jobId: job.id, 
      error: error.message,
      attempts: job.attemptsMade
    });
  });

  queue.on('stalled', (job) => {
    logger.warn('Job stalled', { 
      queue: name, 
      jobId: job.id 
    });
  });

  queue.on('completed', (job) => {
    logger.info('Job completed', { 
      queue: name, 
      jobId: job.id,
      duration: Date.now() - job.timestamp
    });
  });

  logger.info('Queue created', { name });
  
  return queue;
}

/**
 * Gracefully close all queues
 */
async function closeQueue(queue) {
  try {
    await queue.close();
    logger.info('Queue closed', { name: queue.name });
  } catch (error) {
    logger.error('Error closing queue', { error: error.message });
  }
}

module.exports = {
  createQueue,
  closeQueue
};
