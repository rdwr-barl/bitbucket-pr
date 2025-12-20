import Queue from 'bull';
import type { RedisClient, ReviewJobData, ReviewQueue } from '../types';
import logger from './logger';

interface RedisConfig {
  host: string;
  port: number;
  password: string | undefined;
  maxRetriesPerRequest: null;
  enableReadyCheck: boolean;
}

export const REDIS_CONFIG: RedisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: Number.parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

/**
 * Create a Bull queue with standard configuration
 */
export function createQueue(name: string, options: Queue.QueueOptions = {}): ReviewQueue {
  const queue = new Queue<ReviewJobData>(name, {
    redis: REDIS_CONFIG,
    defaultJobOptions: {
      attempts: Number.parseInt(process.env.QUEUE_MAX_RETRIES || '3', 10),
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
    ...options,
  });

  // Queue event handlers
  queue.on('error', (error: Error) => {
    logger.error('Queue error', { queue: name, error: error.message });
  });

  queue.on('failed', (job, error) => {
    logger.error('Job failed', {
      queue: name,
      jobId: job.id,
      error: error.message,
      attempts: job.attemptsMade,
    });
  });

  queue.on('stalled', (job) => {
    logger.warn('Job stalled', {
      queue: name,
      jobId: job.id,
    });
  });

  queue.on('completed', (job) => {
    logger.info('Job completed', {
      queue: name,
      jobId: job.id,
      duration: Date.now() - job.timestamp,
    });
  });

  logger.info('Queue created', { name });

  return queue;
}

/**
 * Gracefully close a queue
 */
export async function closeQueue(queue: ReviewQueue): Promise<void> {
  try {
    await queue.close();
    logger.info('Queue closed', { name: queue.name });
  } catch (error) {
    logger.error('Error closing queue', { error: (error as Error).message });
  }
}

/**
 * Get Redis client from queue (for distributed locking)
 */
export function getRedisClient(queue: ReviewQueue): RedisClient {
  return queue.client as unknown as RedisClient;
}
