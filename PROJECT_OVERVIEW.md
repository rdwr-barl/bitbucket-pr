# 🤖 Bitbucket PR Review Automation - Project Overview

## What Was Built

A production-ready, enterprise-grade automated PR review system that integrates Bitbucket Cloud with Claude AI. When pull requests are created or updated, the system automatically:

1. **Receives webhook** from Bitbucket
2. **Queues the review** for async processing
3. **Gathers full context** (diff, files, repo structure, commits)
4. **Sends to Claude AI** with customizable review instructions
5. **Posts comments** back to Bitbucket (both inline and summary)

> **v2.0** - Written in TypeScript with strict mode, enhanced security, and distributed locking.

## 🏆 Key Features

### ✅ What Makes This Production-Ready

- **Webhook-Driven**: Real-time response to PR events (no polling)
- **Queue-Based**: Handles concurrent PRs gracefully with Bull + Redis
- **Resilient**: Exponential backoff, retry logic, error handling
- **Secure**: Webhook signature verification, rate limiting, API key auth
- **Observable**: Structured logging, queue monitoring, health checks
- **Scalable**: Worker concurrency, horizontal scaling ready
- **Customizable**: All review logic configurable without code changes
- **Type Safe**: Written in TypeScript with strict mode

### 🎯 Senior Developer Best Practices

1. **Separation of Concerns**
   - Services layer (Bitbucket, Claude, Review orchestration)
   - Webhooks layer (handlers, validators)
   - Utilities layer (logger, retry, queue, lock)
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
   - Distributed locking prevents race conditions
   - Proper cleanup of completed/failed jobs

5. **Security First**
   - Webhook signature verification with timing-safe comparison
   - Rate limiting on all endpoints
   - API key authentication for manual reviews
   - Scoped access tokens (Repository Access Tokens)
   - No secrets in code or logs
   - Security headers via Helmet
   - Input validation at API boundaries

6. **Developer Experience**
   - Comprehensive documentation (README, SETUP, TROUBLESHOOTING)
   - TypeScript for type safety and IDE support
   - Validation script to check setup
   - Startup/shutdown scripts
   - Clear error messages with hints
   - Example configurations

## 📁 Project Structure

```
bitbucket-pr-reviewer/
├── src/                              # TypeScript source code
│   ├── constants.ts                  # Centralized constants
│   ├── index.ts                      # Main server entry
│   ├── types/
│   │   └── index.ts                  # TypeScript definitions
│   ├── services/                     # Business logic layer
│   │   ├── bitbucket.service.ts      # Bitbucket API wrapper
│   │   ├── claude.service.ts         # Claude AI integration  
│   │   └── review.service.ts         # Review orchestration
│   ├── webhooks/                     # Webhook handling
│   │   ├── handler.ts                # Express routes
│   │   └── validator.ts              # Signature verification
│   ├── utils/                        # Shared utilities
│   │   ├── logger.ts                 # Winston logger
│   │   ├── retry.ts                  # Exponential backoff
│   │   ├── lock.ts                   # Distributed locking
│   │   └── queue.ts                  # Bull queue setup
│   └── workers/                      # Queue processors
│       └── review-worker.ts          # Review job processor
├── dist/                             # Compiled JavaScript
├── config/                           # Configuration files
│   ├── review-instructions.md        # AI review guidelines
│   ├── review-checklist.json         # Review criteria
│   ├── context-settings.json         # Context configuration
│   └── PROJECT_CONTEXT.example.md    # Project context template
├── logs/                             # Log files (gitignored)
├── .env.example                      # Environment template
├── biome.json                        # Linter configuration
├── tsconfig.json                     # TypeScript configuration
├── .gitignore                        # Git ignore rules
├── docker-compose.yml                # Redis container
├── package.json                      # Dependencies
├── start.sh                          # Startup script
├── stop.sh                           # Shutdown script
├── validate-setup.js                 # Setup validation
├── README.md                         # Full documentation
├── SETUP.md                          # Quick start guide
├── TROUBLESHOOTING.md                # Common issues
└── CHANGELOG.md                      # Version history
```

## 🔄 How It Works

### Request Flow

```
1. Developer creates/updates PR in Bitbucket
                    ↓
2. Bitbucket sends webhook to our service
                    ↓
3. Webhook handler validates signature & rate limits
                    ↓
4. Job added to Redis queue (returns 200 immediately)
                    ↓
5. Worker picks up job from queue
                    ↓
6. Distributed lock acquired (prevents race conditions)
                    ↓
7. Review Service gathers context:
   - PR details (title, description, author)
   - Full diff of changes
   - Changed files list
   - Commit messages
   - Full file contents (optional)
   - Repository structure (optional)
                    ↓
8. Claude Service sends to AI with:
   - Review instructions (from config)
   - Review checklist (from config)
   - All gathered context
                    ↓
9. AI analyzes code and returns:
   - Summary (overview, critical issues, suggestions, positives)
   - Inline comments (file, line, severity, comment)
                    ↓
10. Review Service posts to Bitbucket:
    - Inline comments on specific lines
    - Summary comment on PR
                    ↓
11. Lock released, job marked complete, logs written
```

### Service Architecture

```
┌─────────────────┐
│   Express App   │ ← Webhook endpoint (rate limited)
│   (Port 3000)   │ ← Health checks (dependency status)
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
│  (Concurrent)  │ ← Distributed locking
└────────┬───────┘ ← Error handling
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

### 2. Review Checklist (`config/review-checklist.json`)

Structured list of what to check. Enable/disable entire categories or individual checks.

### 3. Context Settings (`config/context-settings.json`)

Control what information the AI receives. More context = better reviews but higher API costs.

## 🔧 Configuration Reference

### Required Environment Variables

```env
BITBUCKET_WORKSPACE=your-workspace      # Bitbucket workspace slug
BITBUCKET_USERNAME=user@company.com     # Your email
BITBUCKET_TOKEN=ATBB...                 # Repository Access Token
COPILOT_GITHUB_TOKEN=github_pat_...     # GitHub Copilot token
```

### Production-Required Variables

```env
WEBHOOK_SECRET=random-secret            # Webhook signature secret
MANUAL_REVIEW_API_KEY=another-secret    # API key for manual reviews
```

### Optional Environment Variables

```env
PORT=3000                               # Server port
NODE_ENV=production                     # Environment
COPILOT_MODEL=claude-sonnet-4-20250514
REDIS_HOST=localhost                    # Redis host
REDIS_PORT=6379                         # Redis port
QUEUE_CONCURRENCY=3                     # Concurrent reviews
QUEUE_MAX_RETRIES=3                     # Max retry attempts
LOG_LEVEL=info                          # Logging verbosity
TRUST_PROXY=true                        # Set if behind proxy
```

## 📊 Monitoring & Observability

### Logs

- `logs/combined.log` - All events
- `logs/error.log` - Errors only

### Endpoints

- `GET /health` - Service health check (includes Redis status)
- `GET /queue/status` - Queue metrics (waiting, active, completed, failed)
- `POST /review/:repo/:prId` - Manual review trigger (requires API key)

### PM2 Commands

```bash
pm2 list           # List processes
pm2 logs           # View logs
pm2 monit          # Resource monitor
pm2 restart all    # Restart services
pm2 stop all       # Stop services
```

## 🔐 Security Considerations

### ✅ What's Implemented

- Webhook signature verification (timing-safe comparison)
- Rate limiting (100/min webhooks, 10/min manual)
- API key authentication for manual reviews
- Repository Access Tokens (scoped permissions)
- Environment-based secrets
- No sensitive data in logs
- Input validation
- Security headers (Helmet)
- Request timeouts (30s)
- Distributed locking

### 📋 Additional Recommendations

- Use HTTPS in production (nginx/Caddy reverse proxy)
- Firewall webhook endpoint (whitelist Bitbucket IPs)
- Rotate tokens regularly
- Monitor for suspicious activity
- Set up error alerting
- Use managed Redis (AWS ElastiCache, Redis Cloud)

## 🎉 What You Get

A complete, production-ready system that:
- ✅ Works out of the box (just add credentials)
- ✅ Handles errors gracefully
- ✅ Scales with your team
- ✅ Customizable without coding
- ✅ Well-documented
- ✅ Type-safe (TypeScript)
- ✅ Battle-tested patterns
- ✅ Security-conscious
- ✅ Observable and debuggable

---

**Built with senior developer best practices, TypeScript, and production readiness in mind.**
