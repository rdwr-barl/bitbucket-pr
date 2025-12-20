# 🚀 Quick Setup Guide

Follow these steps to get your PR review system running in 5 minutes.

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

### Anthropic API Key

1. Go to: https://console.anthropic.com/
2. Sign in or create account
3. Click **Get API Keys** or go to Settings → API Keys
4. Click **Create Key**
5. **Copy the API key** (starts with `sk-ant-`)

## Step 2: Configure Environment

```bash
# Copy example config
cp .env.example .env

# Generate webhook secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Copy the output

# Edit .env and paste your credentials
nano .env  # or use your favorite editor
```

Your `.env` should look like:

```env
BITBUCKET_WORKSPACE=my-company
BITBUCKET_USERNAME=user@company.com
BITBUCKET_TOKEN=ATBB...your-token

WEBHOOK_SECRET=abc123...your-generated-secret

ANTHROPIC_API_KEY=sk-ant-...your-key
ANTHROPIC_MODEL=claude-sonnet-4-20250514

PORT=3000
NODE_ENV=production

REDIS_HOST=localhost
REDIS_PORT=6379
```

## Step 3: Install & Start

```bash
# Install dependencies
npm install

# Start Redis
docker-compose up -d

# Verify Redis is running
docker-compose ps

# Start services (choose one method)

# Option A: Two terminals
# Terminal 1:
npm start

# Terminal 2:
npm run worker

# Option B: PM2 (recommended)
npm install -g pm2
pm2 start src/index.js --name pr-reviewer-server
pm2 start src/workers/review-worker.js --name pr-reviewer-worker
pm2 save
pm2 logs
```

## Step 4: Configure Webhook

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

## Step 5: Test It!

### Option 1: Create a test PR

1. Make a small code change
2. Create a pull request
3. Watch the logs: `pm2 logs` or `tail -f logs/combined.log`
4. Check PR - AI comments should appear within 1-2 minutes

### Option 2: Manual trigger

```bash
# Replace with your repo name and PR ID
curl -X POST http://localhost:3000/review/my-repo/123
```

### Check Status

```bash
# Health check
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

## ❓ Troubleshooting

### "Missing required environment variables"
→ Make sure `.env` exists and has all values from `.env.example`

### "Redis connection failed"
→ `docker-compose up -d`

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
