# 🔧 Troubleshooting Guide

Common issues and their solutions.

## 🚨 Startup Issues

### "Missing required environment variables"

**Problem**: Service won't start, shows missing env vars.

**Solution**:
```bash
# 1. Make sure .env exists
ls -la .env

# 2. If not, copy from example
cp .env.example .env

# 3. Edit and fill in all values
nano .env

# 4. Verify all required vars are set
cat .env | grep -E "BITBUCKET_|ANTHROPIC_|WEBHOOK_"
```

**Required variables**:
- `BITBUCKET_WORKSPACE`
- `BITBUCKET_USERNAME`
- `BITBUCKET_TOKEN`
- `ANTHROPIC_API_KEY`
- `WEBHOOK_SECRET`

---

### "Redis connection failed" / "ECONNREFUSED"

**Problem**: Can't connect to Redis.

**Solution**:
```bash
# 1. Check if Redis is running
docker-compose ps

# 2. If not running, start it
docker-compose up -d

# 3. Verify it started
docker-compose logs redis

# 4. Test connection
redis-cli ping
# Should return: PONG
```

**Alternative**: Check if Redis is running on different port
```bash
# Check what's running on 6379
lsof -i :6379
```

---

### "Port 3000 already in use"

**Problem**: Another service is using port 3000.

**Solution 1** - Change port:
```bash
# Edit .env
PORT=3001

# Restart service
pm2 restart all
```

**Solution 2** - Find and kill conflicting process:
```bash
# Find process using port 3000
lsof -i :3000

# Kill it (replace PID with actual process ID)
kill -9 PID
```

---

## 💬 Webhook Issues

### Webhook returns 401 "Invalid signature"

**Problem**: Bitbucket webhook failing with 401.

**Solution**:
```bash
# 1. Verify WEBHOOK_SECRET in .env matches Bitbucket
cat .env | grep WEBHOOK_SECRET

# 2. Go to Bitbucket webhook settings
# 3. Update secret to match .env value

# 4. Test webhook manually
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

**Pro tip**: Temporarily disable signature verification for testing:
```javascript
// In src/webhooks/handler.js
const secret = null; // process.env.WEBHOOK_SECRET;
```
(Remember to re-enable!)

---

### No comments appearing on PRs

**Problem**: Service running but no AI comments on PRs.

**Diagnosis checklist**:
```bash
# 1. Check webhook was received
tail -f logs/combined.log | grep "webhook"

# 2. Check job was queued
curl http://localhost:3000/queue/status

# 3. Check worker is running
pm2 list
# Should show pr-reviewer-worker as "online"

# 4. Check worker logs
pm2 logs pr-reviewer-worker

# 5. Check for errors
tail -f logs/error.log
```

**Common causes**:
- Worker not running → `pm2 start src/workers/review-worker.js`
- Wrong credentials → Check Bitbucket token has correct scopes
- Rate limiting → Check logs for 429 errors

---

### Webhook not triggering

**Problem**: PRs created but webhook never fires.

**Solution**:
```bash
# 1. Check webhook is active in Bitbucket
# Repo → Settings → Webhooks → Should show green checkmark

# 2. Check webhook URL is correct
# Should be: http://your-server:3000/webhook

# 3. Test webhook manually from Bitbucket
# Click "View requests" in webhook settings
# Click "Send test request"

# 4. For local testing, use ngrok
ngrok http 3000
# Use ngrok URL in Bitbucket webhook
```

---

## 🤖 AI Review Issues

### Reviews are too slow

**Problem**: Taking 5+ minutes to review PRs.

**Solutions**:

**1. Reduce context** (fastest):
```json
// config/context-settings.json
{
  "repository": {
    "enabled": false  // Don't fetch repo structure
  },
  "pullRequest": {
    "includeFullFileContent": false  // Only send diff
  }
}
```

**2. Increase worker concurrency**:
```bash
# .env
QUEUE_CONCURRENCY=5  # Process 5 PRs at once
```

**3. Use faster model**:
```bash
# .env
ANTHROPIC_MODEL=claude-haiku-4-5-20251001  # Faster, cheaper
```

---

### Reviews are incomplete or missing issues

**Problem**: AI not finding obvious bugs.

**Solutions**:

**1. Check context is being sent**:
```javascript
// Add logging in src/services/claude.service.js
console.log('Context size:', prompt.length);
console.log('Files included:', context.filesChanged?.length);
```

**2. Increase context**:
```json
// config/context-settings.json
{
  "repository": { "enabled": true },
  "pullRequest": { "includeFullFileContent": true }
}
```

**3. Update review instructions**:
```markdown
// config/review-instructions.md
Add specific checks for your codebase
```

---

### "Failed to parse review response"

**Problem**: AI response can't be parsed.

**Diagnosis**:
```bash
# Check logs for full AI response
tail -f logs/combined.log | grep -A 50 "parse"
```

**Common causes**:
- AI returned markdown instead of JSON
- Response was truncated (too long)

**Solutions**:

**1. Increase max_tokens**:
```javascript
// src/services/claude.service.js
max_tokens: 16000  // Instead of 8000
```

**2. Check prompt clarity**:
```javascript
// src/services/claude.service.js
// Make sure prompt clearly asks for JSON format
```

---

## 🔐 Authentication Issues

### "401 Unauthorized" from Bitbucket

**Problem**: Bitbucket API calls failing.

**Solution**:
```bash
# 1. Verify token is correct
echo $BITBUCKET_TOKEN

# 2. Test token manually
curl -u username:token \
  https://api.bitbucket.org/2.0/user

# 3. Check token scopes in Bitbucket
# Repo → Settings → Access Tokens
# Should have: pullrequest:read, pullrequest:write, repository:read

# 4. Token might be expired - create new one
```

---

### "403 Forbidden" from Anthropic

**Problem**: Anthropic API calls failing.

**Solutions**:
```bash
# 1. Verify API key
echo $ANTHROPIC_API_KEY
# Should start with sk-ant-

# 2. Check API key is valid
curl https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-20250514", "max_tokens": 1024, "messages": [{"role": "user", "content": "test"}]}'

# 3. Check you have API credits
# Go to console.anthropic.com → Settings → Plans & Billing
```

---

## 📊 Queue Issues

### Jobs stuck in "waiting" state

**Problem**: Jobs not being processed.

**Solution**:
```bash
# 1. Check worker is running
pm2 list
pm2 logs pr-reviewer-worker

# 2. Restart worker
pm2 restart pr-reviewer-worker

# 3. Clear stuck jobs
npm run clear-queue  # (need to add this script)
```

---

### Too many failed jobs

**Problem**: Queue shows many failed jobs.

**Diagnosis**:
```bash
# Check failed job details
curl http://localhost:3000/queue/status

# View error logs
tail -f logs/error.log
```

**Common causes**:
- Rate limiting from Bitbucket/Anthropic
- Invalid PR IDs
- Network issues

**Solutions**:
```bash
# 1. Increase retry count
# .env
QUEUE_MAX_RETRIES=5

# 2. Add exponential backoff (already implemented)

# 3. Check rate limits
tail -f logs/combined.log | grep "429"
```

---

## 🐳 Docker Issues

### Redis container won't start

**Problem**: `docker-compose up` fails.

**Solutions**:
```bash
# 1. Check logs
docker-compose logs redis

# 2. Remove and recreate
docker-compose down
docker-compose up -d

# 3. Check port conflict
lsof -i :6379

# 4. Clean everything
docker-compose down -v
docker-compose up -d
```

---

## 📝 Logging Issues

### No logs appearing

**Problem**: `logs/` directory empty.

**Solution**:
```bash
# 1. Create logs directory
mkdir -p logs

# 2. Check file permissions
ls -la logs/

# 3. Test logging
node -e "require('./src/utils/logger').info('test')"
cat logs/combined.log
```

---

### Logs too verbose / too quiet

**Solution**:
```bash
# Adjust log level in .env
LOG_LEVEL=debug  # For more detail
LOG_LEVEL=warn   # For less detail
LOG_LEVEL=info   # Default (recommended)

# Restart
pm2 restart all
```

---

## 🎯 Performance Issues

### High memory usage

**Problem**: Node process using too much RAM.

**Solutions**:
```bash
# 1. Reduce concurrency
# .env
QUEUE_CONCURRENCY=1

# 2. Reduce context
# config/context-settings.json
{
  "repository": { "enabled": false },
  "pullRequest": { "includeFullFileContent": false }
}

# 3. Monitor with PM2
pm2 monit
```

---

### High CPU usage

**Problem**: CPU constantly at 100%.

**Solutions**:
```bash
# 1. Check what's using CPU
pm2 monit

# 2. Reduce worker concurrency
# .env
QUEUE_CONCURRENCY=1

# 3. Check for infinite loops in logs
tail -f logs/combined.log
```

---

## 🔍 Debugging Tips

### Enable debug logging

```bash
# .env
LOG_LEVEL=debug
NODE_ENV=development

# Restart
pm2 restart all

# Watch logs in real-time
pm2 logs --lines 100
```

---

### Test individual components

**Test Bitbucket connection**:
```bash
node -e "
const BitbucketService = require('./src/services/bitbucket.service');
const bb = new BitbucketService();
bb.getPullRequest('repo-slug', 123)
  .then(pr => console.log('✅ Success:', pr.title))
  .catch(err => console.error('❌ Error:', err.message));
"
```

**Test Claude AI**:
```bash
node -e "
const ClaudeService = require('./src/services/claude.service');
const claude = new ClaudeService();
claude.reviewCode({
  prTitle: 'Test PR',
  diff: 'test diff',
  filesChanged: []
}).then(r => console.log('✅ Success'))
  .catch(err => console.error('❌ Error:', err.message));
"
```

---

## 🆘 Still Having Issues?

1. **Check logs**: `tail -f logs/combined.log`
2. **Check queue**: `curl http://localhost:3000/queue/status`
3. **Check processes**: `pm2 list`
4. **Check Redis**: `docker-compose ps`
5. **Restart everything**:
   ```bash
   ./stop.sh
   ./start.sh
   ```

---

## 📚 Quick Reference

```bash
# Service management
./start.sh              # Start everything
./stop.sh               # Stop everything
pm2 restart all         # Restart services
pm2 logs                # View logs
pm2 monit               # Monitor resources

# Health checks
curl http://localhost:3000/health
curl http://localhost:3000/queue/status

# Manual review trigger
curl -X POST http://localhost:3000/review/repo-name/pr-id

# View logs
tail -f logs/combined.log
tail -f logs/error.log

# Redis
docker-compose up -d    # Start
docker-compose down     # Stop
docker-compose logs     # View logs
```
