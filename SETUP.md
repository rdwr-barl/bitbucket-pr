# 🚀 Quick Setup Guide

Follow these steps to get your PR review system running in 5 minutes.

## Prerequisites

- **Node.js 18+** installed
- **Docker** & Docker Compose (for Redis)
- **npm** or **yarn**

## Step 1: Get Your Credentials

### Bitbucket Repository Access Token

1. Go to your repo: `https://bitbucket.org/your-workspace/your-repo`
2. Click **Repository Settings** (gear icon)
3. Under **Security**, click **Access tokens**
4. Click **Create Repository Access Token**
5. Settings:
   - **Name**: `pr-reviewer-bot`
   - **Scopes**: 
     - ✅ `pullrequest:read`
     - ✅ `pullrequest:write`
     - ✅ `repository:read`
6. **Copy the token** - you won't see it again!

### GitHub Copilot Token

You need a GitHub account with an active **Copilot Pro** (or Business/Enterprise) subscription.

1. Go to: https://github.com/settings/tokens?type=beta
2. Click **Generate new token** (Fine-grained)
3. Settings:
   - **Name**: `pr-reviewer-copilot`
   - **Expiration**: Choose an appropriate duration
   - **Repository access**: Public repositories (or your preference)
   - **Permissions**: Under **Account permissions**, set **GitHub Copilot** to **Read**
4. Click **Generate token**
5. **Copy the token** (starts with `github_pat_` or `ghp_`)

## Step 2: Configure Environment

```bash
# Copy example config
cp .env.example .env

# Generate secrets
node -e "console.log('WEBHOOK_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('MANUAL_REVIEW_API_KEY=' + require('crypto').randomBytes(32).toString('hex'))"

# Edit .env and paste your credentials
nano .env  # or use your favorite editor
```

Your `.env` should look like:

```env
BITBUCKET_WORKSPACE=my-company
BITBUCKET_USERNAME=user@company.com
BITBUCKET_TOKEN=ATBB...your-token

WEBHOOK_SECRET=abc123...your-generated-secret
MANUAL_REVIEW_API_KEY=def456...another-secret

COPILOT_GITHUB_TOKEN=github_pat_...your-token
COPILOT_MODEL=claude-sonnet-4-20250514

PORT=3000
NODE_ENV=production

REDIS_HOST=localhost
REDIS_PORT=6379
```

## Step 3: Install & Build

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Start Redis
docker-compose up -d

# Verify Redis is running
docker-compose ps
```

## Step 4: Start Services

Choose one method:

### Option A: Development Mode (with hot reload)

```bash
# Terminal 1: Start server
npm run dev

# Terminal 2: Start worker
npm run worker:dev
```

### Option B: Production Mode (with PM2)

```bash
# Build first
npm run build

# Install PM2 if not installed
npm install -g pm2

# Start services
pm2 start dist/index.js --name pr-reviewer-server
pm2 start dist/workers/review-worker.js --name pr-reviewer-worker
pm2 save
pm2 logs
```

### Option C: Simple Production

```bash
# Terminal 1:
npm start

# Terminal 2:
npm run worker
```

## Step 5: Configure Webhook

### For Production

1. Go to your repo → **Settings** → **Webhooks**
2. Click **Add webhook**
3. Fill in:
   - **Title**: `PR Review Bot`
   - **URL**: `https://your-server.com:3000/webhook`
   - **Secret**: Same as `WEBHOOK_SECRET` in `.env`
   - **Triggers**: Select:
     - ✅ Pull Request → Created
     - ✅ Pull Request → Updated
   - **Status**: ✅ Active
4. **Save**

### For Local Testing (ngrok)

```bash
# Install ngrok
npm install -g ngrok

# Expose local server
ngrok http 3000

# Copy the https URL (e.g., https://abc123.ngrok.io)
```

Then configure webhook with ngrok URL:
- **URL**: `https://abc123.ngrok.io/webhook`

## Step 6: Test It!

### Option 1: Create a test PR

1. Make a small code change
2. Create a pull request
3. Watch the logs: `pm2 logs` or `tail -f logs/combined.log`
4. Check PR - AI comments should appear within 1-2 minutes

### Option 2: Manual trigger (requires API key)

```bash
# Replace with your repo name, PR ID, and API key
curl -X POST http://localhost:3000/review/my-repo/123 \
  -H "X-API-KEY: your-manual-review-api-key"
```

### Check Status

```bash
# Health check (shows Redis connection status)
curl http://localhost:3000/health

# Queue status
curl http://localhost:3000/queue/status
```

## 🎯 You're Done!

Your PR review bot is now running! Every new or updated PR will be automatically reviewed.

## 🔧 Customize (Optional)

- **Review criteria**: Edit `config/review-checklist.json`
- **AI instructions**: Edit `config/review-instructions.md`
- **Context settings**: Edit `config/context-settings.json`

## 📦 Available Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Build and start server |
| `npm run dev` | Start server in dev mode (hot reload) |
| `npm run worker` | Build and start worker |
| `npm run worker:dev` | Start worker in dev mode |
| `npm run lint` | Run Biome linter |
| `npm run typecheck` | Type-check without building |

## ❓ Troubleshooting

### "Missing required environment variables"
→ Make sure `.env` exists and has all values from `.env.example`

### "Redis connection failed"
→ `docker-compose up -d`

### "WEBHOOK_SECRET is required in production"
→ Set `WEBHOOK_SECRET` in `.env` when `NODE_ENV=production`

### "Unauthorized" on manual review
→ Add `X-API-KEY` header with your `MANUAL_REVIEW_API_KEY`

### Worker not processing
→ Check worker is running: `pm2 list`

### No comments on PR
→ Check logs: `tail -f logs/combined.log`
→ Check queue: `curl http://localhost:3000/queue/status`

## 📚 Next Steps

- Read full docs: [README.md](README.md)
- Customize reviews: See "Customization" section in README
- Deploy to production: See "Production Deployment" section

---

Need help? Check the logs first: `tail -f logs/combined.log`
