const logger = require('./logger');

/**
 * Sleep for specified milliseconds
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Retry a function with exponential backoff
 * @param {Function} fn - Async function to retry
 * @param {Object} options - Retry options
 * @param {number} options.maxRetries - Maximum number of retries (default: 3)
 * @param {number} options.initialDelay - Initial delay in ms (default: 1000)
 * @param {number} options.maxDelay - Maximum delay in ms (default: 30000)
 * @param {number} options.factor - Backoff factor (default: 2)
 * @param {Function} options.onRetry - Callback on retry
 * @returns {Promise} Result of the function
 */
async function retryWithBackoff(fn, options = {}) {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 30000,
    factor = 2,
    onRetry = null
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // Don't retry on certain errors
      if (error.response?.status === 401 || error.response?.status === 403) {
        logger.error('Authentication error, not retrying', { error: error.message });
        throw error;
      }

      if (attempt === maxRetries) {
        logger.error('Max retries reached', { 
          attempts: attempt + 1, 
          error: error.message 
        });
        throw error;
      }

      // Calculate delay with jitter
      const baseDelay = Math.min(initialDelay * Math.pow(factor, attempt), maxDelay);
      const jitter = Math.random() * 1000;
      const delay = baseDelay + jitter;

      // Check for Retry-After header (from rate limiting)
      let retryAfter = delay;
      if (error.response?.headers?.['retry-after']) {
        retryAfter = parseInt(error.response.headers['retry-after']) * 1000;
      }

      logger.warn('Retrying after error', { 
        attempt: attempt + 1, 
        maxRetries,
        delayMs: Math.round(retryAfter),
        error: error.message 
      });

      if (onRetry) {
        await onRetry(attempt, error);
      }

      await sleep(retryAfter);
    }
  }

  throw lastError;
}

/**
 * Check if error is retryable
 */
function isRetryableError(error) {
  // Network errors
  if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
    return true;
  }

  // Rate limiting
  if (error.response?.status === 429) {
    return true;
  }

  // Server errors (5xx)
  if (error.response?.status >= 500) {
    return true;
  }

  return false;
}

module.exports = {
  retryWithBackoff,
  isRetryableError,
  sleep
};
