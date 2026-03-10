# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

AI-powered automated PR review system for Bitbucket Cloud. Receives webhooks when PRs are created/updated, queues review jobs via Redis/Bull, processes them with Claude AI, and posts inline + summary comments back to Bitbucket.

**Flow**: `Bitbucket Webhook → Express server → Bull/Redis queue → Worker → Claude AI → Bitbucket comments`

## Commands

```bash
# Build
npm run build              # Compile TypeScript (tsc → dist/)

# Run (requires Redis running)
npm start                  # Build + run Express server
npm run worker             # Build + run queue worker (separate terminal)

# Development
npm run dev                # Server with nodemon hot-reload
npm run worker:dev         # Worker with ts-node (no build needed)
docker-compose up -d       # Start Redis

# Code quality
npm run lint               # Biome linter
npm run lint:fix           # Biome lint with auto-fix
npm run format             # Biome formatter
npm run check              # Biome lint + format combined
npm run typecheck          # tsc --noEmit

# Setup validation
npm run validate           # Check env vars, Redis, API keys
```

## Architecture

### Two-process model
The server and worker run as **separate processes**. The server receives webhooks and enqueues jobs; the worker dequeues and processes them. Both connect to the same Redis instance.

### Key services (`src/services/`)
- **ReviewService** — Orchestrator. Gathers PR context (diff, files, commits, repo structure), calls Claude, posts comments. Uses distributed locking to prevent duplicate reviews. Singleton instances of other services.
- **BitbucketService** — Bitbucket Cloud REST API client. All calls wrapped with `retryWithBackoff()`. Caches bot username for deduplication.
- **ClaudeService** — GitHub Copilot SDK integration. Builds prompt from `config/review-instructions.md` + `config/review-checklist.json`, parses structured JSON response. Requires `start()`/`stop()` lifecycle management.

### Utilities (`src/utils/`)
- **queue.ts** — Bull queue setup. Job IDs prevent duplicates (`${repoSlug}-pr-${prId}`).
- **lock.ts** — Redis-based distributed lock with Lua atomic release. TTL 120s. Prevents race conditions on concurrent webhook events for the same PR.
- **retry.ts** — Exponential backoff with jitter. Respects `Retry-After` headers. Non-retryable: 400/401/403/404.

### Webhook handling (`src/webhooks/`)
- **handler.ts** — Express routes (`POST /webhook`, `POST /review`, `GET /health`, `GET /queue/status`)
- **validator.ts** — HMAC SHA256 signature verification (timing-safe), PR event extraction

### Configuration (`config/`)
All review behavior is configurable without code changes:
- **review-instructions.md** — Natural language guidelines sent to Claude
- **review-checklist.json** — Structured review criteria with categories, severity, weights
- **context-settings.json** — Controls what context is gathered (diff, full files, repo structure, metadata)

## Environment

Configured via `.env` (see `.env.example`). Key variables:
- `BITBUCKET_WORKSPACE`, `BITBUCKET_USERNAME`, `BITBUCKET_TOKEN` — Bitbucket API access
- `COPILOT_GITHUB_TOKEN`, `COPILOT_MODEL` — GitHub Copilot config
- `WEBHOOK_SECRET` — HMAC signature verification
- `REDIS_HOST`, `REDIS_PORT` — Queue backend
- `QUEUE_CONCURRENCY` — Worker parallelism (default 3)

## Code Style

- **Biome** for linting and formatting (not ESLint/Prettier)
- Single quotes, semicolons, 2-space indent, 100 char line width
- TypeScript strict mode with all strict checks enabled
- `noExplicitAny` is warn (not error)
- `noForEach` is disabled — forEach is allowed

## Constants

All configuration constants are centralized in `src/constants.ts` — rate limits, queue settings, lock TTL, retry params. Change behavior there, not scattered through code.
