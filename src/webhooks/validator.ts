import crypto from 'crypto';
import { IGNORED_PR_STATES, REVIEW_EVENTS } from '../constants';
import type { PRInfo, WebhookPayload } from '../types';
import logger from '../utils/logger';

/**
 * Verify webhook signature from Bitbucket
 */
export function verifyWebhookSignature(
  payload: string,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature || !secret) {
    logger.warn('Missing signature or secret for webhook verification');
    return false;
  }

  try {
    const expectedSignature =
      'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);

    // Buffers must be same length for timing-safe comparison
    if (sigBuffer.length !== expectedBuffer.length) {
      return false;
    }

    // Use timing-safe comparison to prevent timing attacks
    return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
  } catch (error) {
    logger.error('Error verifying webhook signature', { error: (error as Error).message });
    return false;
  }
}

/**
 * Extract PR information from webhook payload
 */
export function extractPRInfo(payload: WebhookPayload): PRInfo | null {
  try {
    const pr = payload.pullrequest;

    return {
      id: pr.id,
      title: pr.title,
      author: pr.author?.display_name || pr.author?.nickname,
      state: pr.state,
      repoSlug: payload.repository?.name || '',
      workspace: payload.repository?.workspace?.slug,
      sourceBranch: pr.source?.branch?.name,
      targetBranch: pr.destination?.branch?.name,
    };
  } catch (error) {
    logger.error('Error extracting PR info from payload', { error: (error as Error).message });
    return null;
  }
}

/**
 * Check if event should trigger review
 */
export function shouldReview(eventKey: string, prState: string): boolean {
  return REVIEW_EVENTS.includes(eventKey) && !IGNORED_PR_STATES.includes(prState);
}
