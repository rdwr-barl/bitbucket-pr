import type { RetryOptions, RetryableError } from '../types';
import logger from './logger';

/**
 * Sleep for specified milliseconds
 */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Check if error is retryable
 */
export function isRetryableError(error: RetryableError): boolean {
  // Network errors
  if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT' || error.code === 'ECONNRESET') {
    return true;
  }

  // Rate limiting
  if (error.response?.status === 429) {
    return true;
  }

  // Server errors (5xx)
  if (error.response?.status && error.response.status >= 500) {
    return true;
  }

  // Timeout errors
  if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
    return true;
  }

  return false;
}

/**
 * Check if error should not be retried (auth errors, bad requests)
 */
export function isNonRetryableError(error: RetryableError): boolean {
  const status = error.response?.status;

  // Auth errors - token is bad, don't waste retries
  if (status === 401 || status === 403) {
    return true;
  }

  // Bad request - our fault, retrying won't help
  if (status === 400 || status === 404) {
    return true;
  }

  return false;
}

/**
 * Retry a function with exponential backoff
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 30000,
    factor = 2,
    onRetry = undefined,
  } = options;

  let lastError: RetryableError | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as RetryableError;

      // Don't retry on non-retryable errors
      if (isNonRetryableError(lastError)) {
        logger.error('Non-retryable error, failing immediately', {
          error: lastError.message,
          status: lastError.response?.status,
        });
        throw lastError;
      }

      // Check if retryable before attempting retry
      if (!isRetryableError(lastError) && attempt < maxRetries) {
        logger.warn('Error may not be retryable, attempting anyway', {
          error: lastError.message,
          attempt: attempt + 1,
        });
      }

      if (attempt === maxRetries) {
        logger.error('Max retries reached', {
          attempts: attempt + 1,
          error: lastError.message,
        });
        throw lastError;
      }

      // Calculate delay with jitter
      const baseDelay = Math.min(initialDelay * Math.pow(factor, attempt), maxDelay);
      const jitter = Math.random() * 1000;
      let delay = baseDelay + jitter;

      // Check for Retry-After header (from rate limiting)
      if (lastError.response?.headers?.['retry-after']) {
        const retryAfter = Number.parseInt(lastError.response.headers['retry-after'], 10);
        if (!isNaN(retryAfter)) {
          delay = retryAfter * 1000;
        }
      }

      logger.warn('Retrying after error', {
        attempt: attempt + 1,
        maxRetries,
        delayMs: Math.round(delay),
        error: lastError.message,
        retryable: isRetryableError(lastError),
      });

      if (onRetry) {
        await onRetry(attempt, lastError);
      }

      await sleep(delay);
    }
  }

  throw lastError;
}
