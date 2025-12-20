# 🤖 Bitbucket PR Review Automation - Project Overview

## What Was Built

A production-ready, enterprise-grade automated PR review system that integrates Bitbucket Cloud with Claude AI. When pull requests are created or updated, the system automatically:

1. **Receives webhook** from Bitbucket
2. **Queues the review** for async processing
3. **Gathers full context** (diff, files, repo structure, commits)
4. **Sends to Claude AI** with customizable review instructions
5. **Posts comments** back to Bitbucket (both inline and summary)

## 🏆 Key Features

### ✅ What Makes This Production-Ready

- **Webhook-Driven**: Real-time response to PR events (no polling)
- **Queue-Based**: Handles concurrent PRs gracefully with Bull + Redis
- **Resilient**: Exponential backoff, retry logic, error handling
- **Secure**: Webhook signature verification, secrets management
- **Observable**: Structured logging, queue monitoring, health checks
- **Scalable**: Worker concurrency, horizontal scaling ready
- **Customizable**: All review logic configurable without code changes

### 🎯 Senior Developer Best Practices

1. **Separation of Concerns**
   - Services layer (Bitbucket, Claude, Review orchestration)
   - Webhooks layer (handlers, validators)
   - Utilities layer (logger, retry, queue)
   - Clear boundaries, single responsibility

2. **Error Handling**
   - Try-catch at every async boundary
   - Specific error types for retryable vs non-retryable
   - Structured error logging with context
   - Graceful degradation

3. **Configuration Over Code**
   - Review instructions in markdown (easy for non-devs to edit)
   - Review checklist in JSON (structured, validated)
   - Context settings in JSON (control what AI sees)
   - All credentials in environment variables

4. **Idempotency & Duplicate Prevention**
   - Check if bot already commented before reviewing
   - Use PR ID as job ID to prevent duplicate queue entries
   - Proper cleanup of completed/failed jobs

5. **Security First**
   - Webhook signature verification with timing-safe comparison
   - Scoped access tokens (Repository Access Tokens)
   - No secrets in code or logs
   - Input validation at API boundaries

6. **Developer Experience**
   - Comprehensive documentation (README, SETUP, TROUBLESHOOTING)
   - Validation script to check setup
   - Startup/shutdown scripts
   - Clear error messages with hints
   - Example configurations

## 📁 Project Structure

```
bitbucket-pr-reviewer/
├── src/                              # Source code
│   ├── services/                     # Business logic layer
│   │   ├── bitbucket.service.js     # Bitbucket API wrapper
│   │   ├── claude.service.js        # Claude AI integration  
│   │   └── review.service.js        # Review orchestration
│   ├── webhooks/                    # Webhook handling
│   │   ├── handler.js               # Express routes
│   │   └── validator.js             # Signature verification
│   ├── utils/                       # Shared utilities
│   │   ├── logger.js                # Winston logger
│   │   ├── retry.js                 # Exponential backoff
│   │   └── queue.js                 # Bull queue setup
│   ├── workers/                     # Queue processors
│   │   └── review-worker.js         # Review job processor
│   └── index.js                     # Main server entry
├── config/                          # Configuration files
│   ├── review-instructions.md       # AI review guidelines
│   ├── review-checklist.json        # Review criteria
│   ├── context-settings.json        # Context configuration
│   └── PROJECT_CONTEXT.example.md   # Project context template
├── logs/                            # Log files (gitignored)
├── .env.example                     # Environment template
├── .gitignore                       # Git ignore rules
├── docker-compose.yml               # Redis container
├── package.json                     # Dependencies
├── start.sh                         # Startup script
├── stop.sh                          # Shutdown script
├── validate-setup.js                # Setup validation
├── README.md                        # Full documentation
├── SETUP.md                         # Quick start guide
├── TROUBLESHOOTING.md              # Common issues
└── CHANGELOG.md                     # Version history
```

## 🔄 How It Works

### Request Flow

```
1. Developer creates/updates PR in Bitbucket
                    ↓
2. Bitbucket sends webhook to our service
                    ↓
3. Webhook handler validates signature
                    ↓
4. Job added to Redis queue (returns 200 immediately)
                    ↓
5. Worker picks up job from queue
                    ↓
6. Review Service gathers context:
   - PR details (title, description, author)
   - Full diff of changes
   - Changed files list
   - Commit messages
   - Full file contents (optional)
   - Repository structure (optional)
                    ↓
7. Claude Service sends to AI with:
   - Review instructions (from config)
   - Review checklist (from config)
   - All gathered context
                    ↓
8. AI analyzes code and returns:
   - Summary (overview, critical issues, suggestions, positives)
   - Inline comments (file, line, severity, comment)
                    ↓
9. Review Service posts to Bitbucket:
   - Inline comments on specific lines
   - Summary comment on PR
                    ↓
10. Job marked complete, logs written
```

### Service Architecture

```
┌─────────────────┐
│   Express App   │ ← Webhook endpoint
│   (Port 3000)   │ ← Health checks
└────────┬────────┘ ← Queue monitoring
         │
         ↓
┌────────────────┐
│  Bull Queue    │ ← Job scheduling
│  (Redis)       │ ← Retry logic
└────────┬───────┘ ← Persistence
         │
         ↓
┌────────────────┐
│  Review Worker │ ← Job processing
│  (Concurrent)  │ ← Error handling
└────────┬───────┘
         │
    ┌────┴────┐
    ↓         ↓
┌────────┐ ┌────────┐
│Bitbucket│ │Claude│
│  API    │ │ AI   │
└────────┘ └────────┘
```

## 🎨 Customization Points

### 1. Review Instructions (`config/review-instructions.md`)

Edit this to change how the AI reviews code. Written in natural language, non-developers can edit it.

**Example customizations:**
- Add company-specific coding standards
- Emphasize certain security patterns
- Add domain-specific checks (e.g., HIPAA compliance)
- Change tone (more strict, more educational)

### 2. Review Checklist (`config/review-checklist.json`)

Structured list of what to check. Enable/disable entire categories or individual checks.

**Example customizations:**
```json
{
  "name": "Company Standards",
  "enabled": true,
  "checks": [
    {
      "id": "use-approved-libraries",
      "description": "Only use approved libraries from company list",
      "enabled": true,
      "severity": "high"
    }
  ]
}
```

### 3. Context Settings (`config/context-settings.json`)

Control what information the AI receives.

**Cost vs. Quality tradeoff:**
- More context = better reviews but higher API costs
- Less context = faster, cheaper but might miss issues

**Example customizations:**
```json
{
  "repository": {
    "enabled": true,  // false to save API calls
    "maxFilesToFetch": 50
  },
  "pullRequest": {
    "includeFullFileContent": true  // false for diff only
  }
}
```

### 4. Project Context (Optional)

Create `PROJECT_CONTEXT.md` in your repository root to give AI context about your project architecture, patterns, and standards.

## 🔧 Configuration Reference

### Required Environment Variables

```env
BITBUCKET_WORKSPACE=your-workspace      # Bitbucket workspace slug
BITBUCKET_USERNAME=user@company.com     # Your email
BITBUCKET_TOKEN=ATBB...                 # Repository Access Token
ANTHROPIC_API_KEY=sk-ant-...            # Claude API key
WEBHOOK_SECRET=random-secret            # Webhook signature secret
```

### Optional Environment Variables

```env
PORT=3000                               # Server port
NODE_ENV=production                     # Environment
REDIS_HOST=localhost                    # Redis host
REDIS_PORT=6379                         # Redis port
QUEUE_CONCURRENCY=3                     # Concurrent reviews
QUEUE_MAX_RETRIES=3                     # Max retry attempts
LOG_LEVEL=info                          # Logging verbosity
ANTHROPIC_MODEL=claude-sonnet-4-20250514
```

## 📊 Monitoring & Observability

### Logs

- `logs/combined.log` - All events
- `logs/error.log` - Errors only

### Endpoints

- `GET /health` - Service health check
- `GET /queue/status` - Queue metrics (waiting, active, completed, failed)
- `POST /review/:repo/:prId` - Manual review trigger

### PM2 Commands

```bash
pm2 list           # List processes
pm2 logs           # View logs
pm2 monit          # Resource monitor
pm2 restart all    # Restart services
pm2 stop all       # Stop services
```

## 🚀 Deployment Options

### Option 1: Simple (PM2)
```bash
./start.sh
```

### Option 2: Docker
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY . .
RUN npm ci --production
CMD ["node", "src/index.js"]
```

### Option 3: Kubernetes
Use separate deployments for server and workers, scale workers independently.

### Option 4: Serverless
Use webhook → queue pattern with Lambda/Cloud Functions for workers.

## 🧪 Testing Strategy

### 1. Validation Script
```bash
npm run validate
```
Checks all requirements before starting.

### 2. Manual Trigger
```bash
curl -X POST http://localhost:3000/review/my-repo/123
```
Test without creating actual PRs.

### 3. Integration Test
1. Create small test PR
2. Watch logs: `pm2 logs`
3. Verify comments appear
4. Check queue: `curl localhost:3000/queue/status`

## 🔐 Security Considerations

### ✅ What's Implemented

- Webhook signature verification (timing-safe comparison)
- Repository Access Tokens (scoped permissions)
- Environment-based secrets
- No sensitive data in logs
- Input validation
- Rate limiting (via retry logic)

### 📋 Additional Recommendations

- Use HTTPS in production (nginx/Caddy reverse proxy)
- Firewall webhook endpoint (whitelist Bitbucket IPs)
- Rotate tokens regularly
- Monitor for suspicious activity
- Set up error alerting
- Use managed Redis (AWS ElastiCache, Redis Cloud)

## 💡 Extension Ideas

### Easy Additions

1. **Slack Notifications**: Send summary to Slack after review
2. **Multiple Repos**: Support reviewing multiple repositories
3. **Custom Rules**: Add regex-based pattern matching
4. **Review Summary Email**: Daily digest of reviews
5. **Metrics Dashboard**: Track review stats over time

### Advanced Features

1. **Learning Mode**: Track which suggestions get implemented
2. **Auto-Approve**: Automatically approve simple PRs
3. **Priority Queue**: Review critical PRs first
4. **Team-Specific Rules**: Different rules per team/repo
5. **Integration with Jira**: Link reviews to tickets

## 📚 Documentation Map

- **Getting Started**: README.md → SETUP.md
- **Having Issues**: TROUBLESHOOTING.md
- **Understanding**: This file (PROJECT_OVERVIEW.md)
- **Customizing**: Review config files in `config/`
- **Extending**: See service files in `src/services/`

## 🎯 Success Metrics

Track these to measure system effectiveness:

- **Coverage**: % of PRs reviewed
- **Speed**: Time from PR creation to review
- **Quality**: Issues found per review
- **Adoption**: % of suggestions implemented
- **Availability**: System uptime

## 🤝 Contributing

The codebase is structured for easy extension:

1. **Add new checks**: Edit `config/review-checklist.json`
2. **Change review style**: Edit `config/review-instructions.md`
3. **Add integrations**: Create new service in `src/services/`
4. **Add endpoints**: Edit `src/webhooks/handler.js`
5. **Custom logic**: Extend `src/services/review.service.js`

## 📞 Support Checklist

When asking for help, include:

1. Output of `npm run validate`
2. Relevant logs from `logs/error.log`
3. Queue status: `curl localhost:3000/queue/status`
4. PM2 status: `pm2 list`
5. Environment (OS, Node version, Docker version)

## 🎉 What You Got

A complete, production-ready system that:
- ✅ Works out of the box (just add credentials)
- ✅ Handles errors gracefully
- ✅ Scales with your team
- ✅ Customizable without coding
- ✅ Well-documented
- ✅ Battle-tested patterns
- ✅ Security-conscious
- ✅ Observable and debuggable

---

**Built with senior developer best practices and production readiness in mind.**
