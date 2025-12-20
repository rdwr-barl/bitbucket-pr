# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2024-12-20

### Initial Release

#### Features
- ✅ Automated PR review via webhooks
- ✅ Dual commenting system (inline + summary)
- ✅ Fully customizable review instructions
- ✅ Configurable review checklist
- ✅ Flexible context settings
- ✅ Queue-based processing with Bull
- ✅ Exponential backoff retry logic
- ✅ Webhook signature verification
- ✅ Structured logging with Winston
- ✅ Production-ready error handling
- ✅ Manual review trigger endpoint
- ✅ Queue monitoring endpoints
- ✅ Graceful shutdown handling

#### Configuration Files
- `config/review-instructions.md` - AI review guidelines
- `config/review-checklist.json` - Review criteria
- `config/context-settings.json` - Context configuration
- `config/PROJECT_CONTEXT.example.md` - Project context template

#### Services
- Bitbucket API integration
- Anthropic Claude AI integration
- Review orchestration service

#### Utilities
- Winston logger with file rotation
- Exponential backoff retry
- Bull queue management
- Webhook signature validation

#### Scripts
- `start.sh` - Automated startup
- `stop.sh` - Graceful shutdown
- `npm start` - Start webhook server
- `npm run worker` - Start review worker

#### Documentation
- Comprehensive README.md
- Quick setup guide (SETUP.md)
- Troubleshooting guide (TROUBLESHOOTING.md)
- Example project context

#### Tech Stack
- Node.js 18+
- Express.js
- Bull (queue)
- Redis
- Anthropic SDK
- Axios
- Winston (logging)
- Joi (validation)

### Notes
- Requires Bitbucket Cloud (not self-hosted)
- Requires Anthropic API key
- Requires Redis for queue
- Supports Repository Access Tokens
- Claude Sonnet 4 recommended for best results
