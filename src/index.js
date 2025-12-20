require('dotenv').config();
const express = require('express');
const logger = require('./utils/logger');
const { createQueue, closeQueue } = require('./utils/queue');
const createWebhookHandler = require('./webhooks/handler');

// Validate required environment variables
const requiredEnvVars = [
  'BITBUCKET_WORKSPACE',
  'BITBUCKET_USERNAME',
  'BITBUCKET_TOKEN',
  'ANTHROPIC_API_KEY'
];

const missing = requiredEnvVars.filter(varName => !process.env[varName]);
if (missing.length > 0) {
  logger.error('Missing required environment variables', { missing });
  console.error(`\n❌ Missing required environment variables: ${missing.join(', ')}`);
  console.error('Please copy .env.example to .env and fill in the values\n');
  process.exit(1);
}

// Create Express app
const app = express();
const port = process.env.PORT || 3000;

// Create review queue
const reviewQueue = createQueue('pr-reviews');

// Apply webhook routes
app.use('/', createWebhookHandler(reviewQueue));

// Error handling middleware
app.use((err, req, res, next) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
const server = app.listen(port, () => {
  logger.info('PR Review Service started', { 
    port,
    nodeEnv: process.env.NODE_ENV,
    workspace: process.env.BITBUCKET_WORKSPACE
  });
  console.log(`\n✅ Bitbucket PR Review Service running on port ${port}`);
  console.log(`📊 Queue dashboard: http://localhost:${port}/queue/status`);
  console.log(`🏥 Health check: http://localhost:${port}/health`);
  console.log(`\n🔗 Configure webhook at:`);
  console.log(`   URL: http://your-server:${port}/webhook`);
  console.log(`   Events: pullrequest:created, pullrequest:updated\n`);
});

// Graceful shutdown
const shutdown = async (signal) => {
  logger.info(`${signal} received, shutting down gracefully`);
  console.log(`\n${signal} received, shutting down...`);

  // Stop accepting new connections
  server.close(() => {
    logger.info('HTTP server closed');
  });

  // Close queue
  await closeQueue(reviewQueue);

  // Exit
  process.exit(0);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Handle unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection', { reason, promise });
});

module.exports = app;
