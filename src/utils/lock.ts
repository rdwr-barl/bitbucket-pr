import type { LockOptions, RedisClient } from '../types';
import logger from './logger';

/**
 * Redis-based distributed lock implementation using Bull queue's Redis connection
 * Prevents race conditions when checking/posting comments across workers
 */
export class DistributedLock {
  private redis: RedisClient;
  private locks: Map<string, string>;

  constructor(redisClient: RedisClient) {
    this.redis = redisClient;
    this.locks = new Map();
  }

  /**
   * Acquire a lock with optional timeout
   */
  async acquire(key: string, ttlMs = 30000, waitMs = 5000): Promise<boolean> {
    const lockKey = `lock:${key}`;
    const lockValue = `${process.pid}-${Date.now()}`;
    const startTime = Date.now();

    while (Date.now() - startTime < waitMs) {
      try {
        // Try to set lock with NX (only if not exists) and PX (expiry in ms)
        const result = await this.redis.set(lockKey, lockValue, 'PX', ttlMs, 'NX');

        if (result === 'OK') {
          this.locks.set(key, lockValue);
          logger.debug('Lock acquired', { key, ttlMs });
          return true;
        }

        // Wait a bit before retrying
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch (error) {
        logger.error('Error acquiring lock', { key, error: (error as Error).message });
        return false;
      }
    }

    logger.warn('Failed to acquire lock within timeout', { key, waitMs });
    return false;
  }

  /**
   * Release a lock
   */
  async release(key: string): Promise<boolean> {
    const lockKey = `lock:${key}`;
    const lockValue = this.locks.get(key);

    if (!lockValue) {
      logger.warn('Attempted to release lock not owned by this process', { key });
      return false;
    }

    try {
      // Only delete if we own the lock (Lua script for atomicity)
      const script = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;

      const result = await this.redis.eval(script, 1, lockKey, lockValue);
      this.locks.delete(key);

      if (result === 1) {
        logger.debug('Lock released', { key });
        return true;
      } else {
        logger.warn('Lock was not owned or already expired', { key });
        return false;
      }
    } catch (error) {
      logger.error('Error releasing lock', { key, error: (error as Error).message });
      return false;
    }
  }

  /**
   * Execute a function while holding a lock
   */
  async withLock<T>(key: string, fn: () => Promise<T>, options: LockOptions = {}): Promise<T> {
    const { ttlMs = 30000, waitMs = 5000 } = options;

    const acquired = await this.acquire(key, ttlMs, waitMs);
    if (!acquired) {
      throw new Error(`Could not acquire lock: ${key}`);
    }

    try {
      return await fn();
    } finally {
      await this.release(key);
    }
  }
}

// Singleton instance
let lockInstance: DistributedLock | null = null;

/**
 * Get or create the distributed lock instance
 */
export function getLock(redisClient?: RedisClient): DistributedLock | null {
  if (!lockInstance && redisClient) {
    lockInstance = new DistributedLock(redisClient);
  }
  return lockInstance;
}
