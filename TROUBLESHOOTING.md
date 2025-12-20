# 🔧 Troubleshooting Guide

Common issues and their solutions for the Bitbucket PR Review system.

## Quick Diagnostics

Run these first to check system health:

```bash
# 1. Check health (shows Redis status)
curl http://localhost:3000/health

# 2. Check queue status
curl http://localhost:3000/queue/status

# 3. View logs
tail -f logs/combined.log

# 4. Run validation script
npm run validate
```

---

## 🚫 Common Errors

### "Missing required environment variables"

**Cause**: Required variables not set in `.env`

**Solution**:
```bash
# Check .env exists
ls -la .env

# Copy from example if missing
cp .env.example .env

# Ensure these are set:
# - BITBUCKET_WORKSPACE
# - BITBUCKET_USERNAME  
# - BITBUCKET_TOKEN
# - ANTHROPIC_API_KEY
```

---

### "WEBHOOK_SECRET is required in production"

**Cause**: Running with `NODE_ENV=production` but no webhook secret

**Solution**:
```bash
# Generate a secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Add to .env
echo "WEBHOOK_SECRET=<generated-value>" >> .env
```

---

### "Unauthorized" on manual review endpoint

**Cause**: Missing or invalid API key

**Solution**:
```bash
# Generate an API key
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Add to .env  
echo "MANUAL_REVIEW_API_KEY=<generated-value>" >> .env

# Include in request
curl -X POST http://localhost:3000/review/my-repo/123 \
  -H "X-API-KEY: <your-api-key>"
```

---

### "Redis connection failed" / Health shows "degraded"

**Cause**: Redis not running or unreachable

**Solution**:
```bash
# Start Redis
docker-compose up -d

# Verify it's running
docker-compose ps

# Check Redis logs
docker-compose logs redis

# Test connection
docker exec pr-reviewer-redis redis-cli ping
# Should return: PONG
```

---

### "Invalid webhook signature"

**Cause**: Secret mismatch between Bitbucket and your `.env`

**Solution**:
1. Go to Bitbucket repo → Settings → Webhooks
2. Click your webhook → Edit
3. Copy the Secret value
4. Update `WEBHOOK_SECRET` in `.env` to match exactly
5. Restart the server

---

### "Too many requests" / Rate limited

**Cause**: Hit rate limit (100/min webhooks, 10/min manual)

**Solution**:
- Wait 1 minute for rate limit window to reset
- For development, adjust in `src/constants.ts`:
```typescript
export const RATE_LIMITS = {
  WEBHOOK: { WINDOW_MS: 60000, MAX_REQUESTS: 1000 }, // Higher limit
  // ...
};
```

---

### Worker not processing jobs

**Symptoms**: Queue shows jobs `waiting` but none `active`

**Checks**:
```bash
# 1. Is worker running?
pm2 list  # Should see pr-reviewer-worker

# 2. Check worker logs
pm2 logs pr-reviewer-worker

# 3. Ensure built
npm run build

# 4. Restart worker
pm2 restart pr-reviewer-worker
```

---

### No comments appearing on PR

**Possible causes**:

1. **Worker not running** - Check `pm2 list`
2. **Job failed** - Check `curl http://localhost:3000/queue/status` for `failed > 0`
3. **Already reviewed** - Bot skips if it already commented (look for 🤖 marker)
4. **API error** - Check `logs/error.log`
5. **Bitbucket token issue** - Verify token has `pullrequest:write` scope

**Debug steps**:
```bash
# Check for errors
grep -i error logs/combined.log | tail -20

# Check job status
curl http://localhost:3000/queue/status

# Trigger manually with debug
LOG_LEVEL=debug npm run worker:dev
```

---

### "Cannot read properties of undefined" errors

**Cause**: Usually missing data in webhook payload

**Solution**:
```bash
# Check the full error in logs
tail -100 logs/error.log

# Common fixes:
# - Ensure PR hasn't been deleted
# - Check Bitbucket webhook payload format
# - Verify API token hasn't expired
```

---

### Claude API errors

**"Rate limit exceeded"**:
- Wait and retry (built-in backoff handles this)
- Check token usage at console.anthropic.com
- Consider upgrading API tier

**"Invalid API key"**:
```bash
# Verify key format (should start with sk-ant-)
echo $ANTHROPIC_API_KEY | head -c 10

# Test key directly
curl https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "content-type: application/json" \
  -d '{"model":"claude-sonnet-4-20250514","max_tokens":10,"messages":[{"role":"user","content":"Hi"}]}'
```

---

### TypeScript build errors

```bash
# Clear and rebuild
rm -rf dist/
npm run build

# Check for type errors without building
npm run typecheck

# Fix linting issues
npm run lint:fix
```

---

## 🔍 Debug Mode

Enable verbose logging:

```bash
# In .env
LOG_LEVEL=debug

# Or run directly
LOG_LEVEL=debug npm run dev
```

---

## 📊 Checking Logs

### View all logs
```bash
tail -f logs/combined.log
```

### View errors only
```bash
tail -f logs/error.log
```

### Search for specific PR
```bash
grep "PR.*123" logs/combined.log
```

### Search for errors
```bash
grep -i "error\|fail" logs/combined.log | tail -50
```

---

## 🔄 Restart Procedures

### Full restart
```bash
# Stop everything
pm2 stop all

# Rebuild
npm run build

# Start
pm2 start all
```

### Just the worker
```bash
pm2 restart pr-reviewer-worker
```

### Just the server
```bash
pm2 restart pr-reviewer-server
```

---

## 📞 Still Stuck?

1. **Check this file for more solutions**: [README.md](README.md)
2. **View full logs**: `cat logs/combined.log | less`
3. **Run validation**: `npm run validate`
4. **Check queue status**: `curl http://localhost:3000/queue/status`
5. **Check health**: `curl http://localhost:3000/health`

---

## 📝 Support Checklist

When asking for help, include:

1. Output of `npm run validate`
2. Output of `curl http://localhost:3000/health`
3. Output of `curl http://localhost:3000/queue/status`
4. Last 20 lines of `logs/error.log`
5. Node version: `node --version`
6. npm version: `npm --version`
