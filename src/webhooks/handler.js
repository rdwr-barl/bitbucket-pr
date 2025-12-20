const express = require('express');
const logger = require('../utils/logger');
const { verifyWebhookSignature, extractPRInfo, shouldReview } = require('./validator');

/**
 * Create webhook handler
 */
function createWebhookHandler(queue) {
  const router = express.Router();

  // Raw body parser for signature verification
  router.use(express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString();
    }
  }));

  /**
   * Health check endpoint
   */
  router.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'bitbucket-pr-reviewer' });
  });

  /**
   * Webhook endpoint
   */
  router.post('/webhook', async (req, res) => {
    try {
      const signature = req.headers['x-hub-signature'];
      const eventKey = req.headers['x-event-key'];
      
      logger.info('Received webhook', { 
        event: eventKey,
        hasSignature: !!signature
      });

      // Verify signature
      const secret = process.env.WEBHOOK_SECRET;
      if (secret) {
        const isValid = verifyWebhookSignature(req.rawBody, signature, secret);
        if (!isValid) {
          logger.warn('Invalid webhook signature');
          return res.status(401).json({ error: 'Invalid signature' });
        }
      } else {
        logger.warn('Webhook secret not configured, skipping signature verification');
      }

      // Extract PR information
      const prInfo = extractPRInfo(req.body);
      if (!prInfo) {
        logger.warn('Could not extract PR info from webhook');
        return res.status(400).json({ error: 'Invalid webhook payload' });
      }

      // Check if should review
      if (!shouldReview(eventKey, prInfo.state)) {
        logger.info('Skipping review for event', { 
          event: eventKey, 
          state: prInfo.state 
        });
        return res.status(200).json({ message: 'Event ignored' });
      }

      // Add to queue for async processing
      const job = await queue.add('review-pr', {
        repoSlug: prInfo.repoSlug,
        pullRequestId: prInfo.id,
        event: eventKey,
        prInfo
      }, {
        jobId: `${prInfo.repoSlug}-pr-${prInfo.id}`, // Prevent duplicate jobs
        removeOnComplete: true,
        removeOnFail: false
      });

      logger.info('PR review queued', { 
        jobId: job.id,
        repoSlug: prInfo.repoSlug,
        prId: prInfo.id 
      });

      // Respond immediately
      res.status(200).json({ 
        message: 'Webhook received', 
        jobId: job.id 
      });

    } catch (error) {
      logger.error('Error processing webhook', { error: error.message });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Trigger manual review (for testing)
   */
  router.post('/review/:repoSlug/:prId', async (req, res) => {
    try {
      const { repoSlug, prId } = req.params;

      const job = await queue.add('review-pr', {
        repoSlug,
        pullRequestId: parseInt(prId),
        event: 'manual',
        prInfo: { id: prId, repoSlug }
      }, {
        jobId: `manual-${repoSlug}-pr-${prId}-${Date.now()}`,
        removeOnComplete: true
      });

      logger.info('Manual review triggered', { repoSlug, prId, jobId: job.id });

      res.status(200).json({ 
        message: 'Review triggered', 
        jobId: job.id 
      });
    } catch (error) {
      logger.error('Error triggering manual review', { error: error.message });
      res.status(500).json({ error: error.message });
    }
  });

  /**
   * Queue status endpoint
   */
  router.get('/queue/status', async (req, res) => {
    try {
      const [waiting, active, completed, failed] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount()
      ]);

      res.json({
        waiting,
        active,
        completed,
        failed
      });
    } catch (error) {
      logger.error('Error getting queue status', { error: error.message });
      res.status(500).json({ error: error.message });
    }
  });

  return router;
}

module.exports = createWebhookHandler;
