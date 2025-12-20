const crypto = require('crypto');
const logger = require('../utils/logger');

/**
 * Verify webhook signature from Bitbucket
 */
function verifyWebhookSignature(payload, signature, secret) {
  if (!signature || !secret) {
    logger.warn('Missing signature or secret for webhook verification');
    return false;
  }

  try {
    const expectedSignature = 'sha256=' + crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');

    // Use timing-safe comparison to prevent timing attacks
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );
  } catch (error) {
    logger.error('Error verifying webhook signature', { error: error.message });
    return false;
  }
}

/**
 * Extract PR information from webhook payload
 */
function extractPRInfo(payload) {
  try {
    const pr = payload.pullrequest;
    
    return {
      id: pr.id,
      title: pr.title,
      author: pr.author?.display_name || pr.author?.nickname,
      state: pr.state,
      repoSlug: payload.repository?.name,
      workspace: payload.repository?.workspace?.slug,
      sourceBranch: pr.source?.branch?.name,
      targetBranch: pr.destination?.branch?.name
    };
  } catch (error) {
    logger.error('Error extracting PR info from payload', { error: error.message });
    return null;
  }
}

/**
 * Check if event should trigger review
 */
function shouldReview(eventKey, prState) {
  // Review on PR creation and updates
  const reviewEvents = [
    'pullrequest:created',
    'pullrequest:updated'
  ];

  // Don't review merged, declined, or superseded PRs
  const ignoredStates = ['MERGED', 'DECLINED', 'SUPERSEDED'];

  return reviewEvents.includes(eventKey) && !ignoredStates.includes(prState);
}

module.exports = {
  verifyWebhookSignature,
  extractPRInfo,
  shouldReview
};
