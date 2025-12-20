# 🤖 Bitbucket PR Review Automation

AI-powered automated pull request review system for Bitbucket Cloud using Claude AI. This service automatically reviews PRs when they're created or updated, providing inline comments and comprehensive summaries.

## ✨ Features

- **🔄 Automatic Reviews**: Webhook-driven, reviews PRs as soon as they're created or updated
- **💬 Dual Commenting**: Both inline comments on specific lines AND summary comment
- **⚙️ Fully Customizable**: Edit review instructions, checklists, and context settings without touching code
- **🔒 Production Ready**: Retry logic, queue-based processing, signature verification, structured logging
- **📊 Observable**: Job tracking, queue monitoring, detailed logs
- **🎯 Smart Context**: AI sees full repository structure, commit history, and file contents

## 🏗️ Architecture

```
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│  Bitbucket  │─────▶│  Webhook     │─────▶│   Queue     │
│   Cloud     │      │  Handler     │      │   (Redis)   │
└─────────────┘      └──────────────┘      └─────────────┘
                                                    │
                                                    ▼
                                            ┌─────────────┐
                                            │   Worker    │
                                            │  (Reviews)  │
                                            └─────────────┘
                                                    │
                                    ┌───────────────┴───────────────┐
                                    ▼                               ▼
                            ┌──────────────┐              ┌──────────────┐
                            │  Bitbucket   │              │   Claude AI  │
                            │     API      │              │     API      │
                            └──────────────┘              └──────────────┘
```

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ installed
- Docker & Docker Compose (for Redis)
- Bitbucket Cloud account with repository access
- Anthropic API key

### 1. Clone & Install

```bash
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
# Bitbucket Configuration
BITBUCKET_WORKSPACE=your-workspace-name
BITBUCKET_USERNAME=your-email@company.com
BITBUCKET_TOKEN=your-repository-access-token

# Webhook Security
WEBHOOK_SECRET=generate-a-random-secret-string

# Anthropic API Configuration
ANTHROPIC_API_KEY=sk-ant-your-api-key-here
ANTHROPIC_MODEL=claude-sonnet-4-20250514

# Server Configuration
PORT=3000
NODE_ENV=production

# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
```

#### How to Get Credentials

**Bitbucket Repository Access Token:**
1. Go to your repository → Settings → Security → Access tokens
2. Click "Create Repository Access Token"
3. Name: `pr-reviewer-bot`
4. Scopes: `pullrequest:read`, `pullrequest:write`, `repository:read`
5. Copy the token to `BITBUCKET_TOKEN`

**Anthropic API Key:**
1. Go to https://console.anthropic.com/
2. Create an API key
3. Copy to `ANTHROPIC_API_KEY`

**Webhook Secret:**
```bash
# Generate a random secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Start Redis

```bash
docker-compose up -d
```

Verify Redis is running:
```bash
docker-compose ps
```

### 4. Start the Service

**Terminal 1 - Start webhook server:**
```bash
npm start
```

**Terminal 2 - Start worker:**
```bash
npm run worker
```

Or use a process manager like PM2:
```bash
npm install -g pm2
pm2 start src/index.js --name pr-reviewer-server
pm2 start src/workers/review-worker.js --name pr-reviewer-worker
pm2 save
```

### 5. Configure Bitbucket Webhook

1. Go to your repository → Settings → Webhooks
2. Click "Add webhook"
3. **URL**: `http://your-server:3000/webhook` (or use ngrok for local testing)
4. **Secret**: Use the same value as `WEBHOOK_SECRET` in `.env`
5. **Triggers**: Select:
   - ✅ Pull request created
   - ✅ Pull request updated
6. **Status**: Active
7. Click "Save"

#### Local Development with ngrok

For local testing, use ngrok to expose your local server:

```bash
# Install ngrok
npm install -g ngrok

# Start ngrok
ngrok http 3000

# Use the ngrok URL in Bitbucket webhook settings
# Example: https://abc123.ngrok.io/webhook
```

## 📋 Customization

### Review Instructions

Edit `config/review-instructions.md` to customize what the AI looks for:

```markdown
## Custom Review Criteria
- [ ] Follows company coding standards
- [ ] Uses approved libraries only
- [ ] Includes performance benchmarks
```

### Review Checklist

Edit `config/review-checklist.json` to enable/disable checks:

```json
{
  "name": "Security",
  "enabled": true,
  "checks": [
    {
      "id": "input-validation",
      "enabled": true,
      "severity": "critical"
    }
  ]
}
```

### Context Settings

Edit `config/context-settings.json` to control what context AI receives:

```json
{
  "repository": {
    "enabled": true,  // Set false to reduce API costs
    "maxFilesToFetch": 50
  },
  "pullRequest": {
    "includeFullFileContent": true,  // Full files vs just diff
    "includeCommitMessages": true
  }
}
```

## 🧪 Testing

### Manual Review Trigger

Test the system without creating a PR:

```bash
curl -X POST http://localhost:3000/review/my-repo/123
```

### Check Queue Status

```bash
curl http://localhost:3000/queue/status
```

Response:
```json
{
  "waiting": 2,
  "active": 1,
  "completed": 15,
  "failed": 0
}
```

### Health Check

```bash
curl http://localhost:3000/health
```

## 📊 Monitoring

### Logs

Logs are stored in:
- `logs/combined.log` - All logs
- `logs/error.log` - Errors only

View live logs:
```bash
tail -f logs/combined.log
```

### Queue Dashboard

Check queue status:
```bash
curl http://localhost:3000/queue/status
```

### PM2 Dashboard

If using PM2:
```bash
pm2 monit
pm2 logs
```

## 🔧 Troubleshooting

### "Missing required environment variables"

Make sure you've created `.env` and filled in all values from `.env.example`.

### "Redis connection failed"

Start Redis:
```bash
docker-compose up -d
```

### "Invalid webhook signature"

Make sure `WEBHOOK_SECRET` in `.env` matches the secret in Bitbucket webhook settings.

### Worker not processing jobs

1. Check worker is running: `pm2 list` or check second terminal
2. Check Redis is running: `docker-compose ps`
3. Check logs: `tail -f logs/combined.log`

### Rate limiting errors

Adjust context settings to fetch less data:
```json
{
  "repository": { "enabled": false },
  "pullRequest": { "includeFullFileContent": false }
}
```

## 🏭 Production Deployment

### Recommended Setup

1. **Use a process manager**: PM2, systemd, or Docker
2. **Set NODE_ENV**: `NODE_ENV=production`
3. **Use persistent Redis**: Configure Redis with AOF persistence
4. **Enable HTTPS**: Use nginx or Caddy as reverse proxy
5. **Monitor**: Set up error alerting (e.g., Sentry)
6. **Scale workers**: Increase `QUEUE_CONCURRENCY` for faster reviews

### Docker Deployment

Build and run with Docker:

```dockerfile
# Add to project root as Dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["node", "src/index.js"]
```

```bash
docker build -t pr-reviewer .
docker run -d --env-file .env -p 3000:3000 pr-reviewer
```

### Environment Variables for Production

```env
NODE_ENV=production
LOG_LEVEL=info
QUEUE_CONCURRENCY=5
QUEUE_MAX_RETRIES=3
```

## 📁 Project Structure

```
bitbucket-pr-reviewer/
├── src/
│   ├── services/
│   │   ├── bitbucket.service.js    # Bitbucket API wrapper
│   │   ├── claude.service.js       # Claude AI integration
│   │   └── review.service.js       # Core review logic
│   ├── webhooks/
│   │   ├── handler.js              # Webhook endpoints
│   │   └── validator.js            # Signature verification
│   ├── utils/
│   │   ├── logger.js               # Winston logging
│   │   ├── retry.js                # Exponential backoff
│   │   └── queue.js                # Bull queue setup
│   ├── workers/
│   │   └── review-worker.js        # Queue processor
│   └── index.js                    # Main server
├── config/
│   ├── review-instructions.md      # AI review guidelines
│   ├── review-checklist.json       # Review criteria
│   └── context-settings.json       # Context configuration
├── logs/                           # Log files
├── .env                            # Environment variables
├── docker-compose.yml              # Redis setup
└── package.json
```

## 🎯 How It Works

1. **Webhook receives PR event** from Bitbucket
2. **Validator checks signature** and extracts PR info
3. **Job queued** in Redis for async processing
4. **Worker picks up job** and gathers context:
   - PR diff
   - Full file contents
   - Repository structure
   - Commit messages
5. **Claude AI analyzes** code against review checklist
6. **Comments posted** back to Bitbucket:
   - Inline comments on specific issues
   - Summary comment with overall assessment

## 🔐 Security Best Practices

- ✅ Webhook signature verification enabled
- ✅ Secrets in environment variables (never in code)
- ✅ Repository Access Tokens (scoped permissions)
- ✅ Rate limiting and retry logic
- ✅ Sanitized logging (no sensitive data)

## 🤝 Contributing

Feel free to customize this for your team's needs. Key extension points:

- Add custom checks to `review-checklist.json`
- Modify `review-instructions.md` for your coding standards
- Extend services in `src/services/` for additional integrations
- Add more webhook events in `src/webhooks/handler.js`

## 📝 License

MIT

## 🙋 Support

For issues or questions:
1. Check logs: `tail -f logs/combined.log`
2. Verify configuration: `curl http://localhost:3000/health`
3. Check queue: `curl http://localhost:3000/queue/status`

---

**Built with ❤️ using Claude AI**
