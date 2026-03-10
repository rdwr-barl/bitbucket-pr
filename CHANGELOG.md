# Changelog

All notable changes to this project will be documented in this file.

## [2.1.0] - 2026-03-10

### AI Provider Migration: Anthropic SDK → GitHub Copilot SDK

#### Changes
- Replaced `@anthropic-ai/sdk` with `@github/copilot-sdk`
- AI access now provided through GitHub Copilot subscription instead of direct Anthropic API key
- ClaudeService now manages CopilotClient lifecycle (`start()`/`stop()`)
- Worker startup/shutdown handles Copilot client lifecycle
- Added prompt-level instructions for determinism and conciseness (replacing SDK-level `temperature`/`max_tokens`)

#### Environment Variable Changes
- `ANTHROPIC_API_KEY` → `COPILOT_GITHUB_TOKEN` (GitHub fine-grained PAT with Copilot permission)
- `ANTHROPIC_MODEL` → `COPILOT_MODEL` (default: `claude-sonnet-4-20250514`)

#### Breaking Changes
- ⚠️ `ANTHROPIC_API_KEY` no longer used — set `COPILOT_GITHUB_TOKEN` instead
- ⚠️ Requires active GitHub Copilot Pro/Business/Enterprise subscription
- ⚠️ Token usage metrics no longer available (response length logged instead)
- ⚠️ `temperature` and `max_tokens` no longer configurable via SDK

---

## [2.0.0] - 2024-12-20

### Major Changes - TypeScript Migration & Security Enhancements

#### TypeScript Migration
- ✅ Migrated entire codebase to TypeScript
- ✅ Added strict type checking with `tsconfig.json`
- ✅ Created comprehensive type definitions (`src/types/index.ts`)
- ✅ Switched to ES module syntax

#### Security Enhancements
- ✅ **Rate Limiting**: Added `express-rate-limit` (100/min webhook, 10/min manual)
- ✅ **API Key Authentication**: Manual review endpoint now requires `X-API-KEY` header
- ✅ **Webhook Secret Enforcement**: Required in production mode
- ✅ **Security Headers**: Added Helmet middleware
- ✅ **Log Sanitization**: Stack traces stripped in production logs
- ✅ **Timing Attack Fix**: Fixed buffer length check in signature verification

#### Bug Fixes
- ✅ Fixed `isRetryableError()` not being used in retry logic
- ✅ Fixed bot username comparison (was comparing email instead of username)
- ✅ Added distributed locking to prevent race conditions
- ✅ Fixed uncaught promise rejections in shutdown handlers
- ✅ Added 30s request timeouts to Axios client

#### Code Quality
- ✅ Created centralized constants file (`src/constants.ts`)
- ✅ Implemented singleton pattern for services
- ✅ Standardized error handling patterns
- ✅ Removed all `console.log` usage (logger only)
- ✅ Replaced ESLint with Biome for linting/formatting

#### New Features
- ✅ Enhanced health check (shows Redis connection status)
- ✅ Distributed locking utility (`src/utils/lock.ts`)
- ✅ Development mode with hot reload (`npm run dev`)

#### Dependency Changes
- ➕ Added: `typescript`, `@types/node`, `@types/express`, `ts-node`
- ➕ Added: `helmet`, `express-rate-limit`
- ➕ Added: `@biomejs/biome`
- ➖ Removed: `eslint`, `joi`, `redis` (unused)

#### New Scripts
- `npm run build` - Compile TypeScript
- `npm run dev` - Development mode with hot reload
- `npm run worker:dev` - Worker in development mode
- `npm run lint` - Biome linting
- `npm run lint:fix` - Auto-fix linting issues
- `npm run typecheck` - Type-check without building

#### Breaking Changes
- ⚠️ Manual review endpoint now requires `X-API-KEY` header in production
- ⚠️ `WEBHOOK_SECRET` is now required when `NODE_ENV=production`
- ⚠️ PM2 start commands now use `dist/` instead of `src/`

---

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

### Notes
- Requires Bitbucket Cloud (not self-hosted)
- Requires Anthropic API key
- Requires Redis for queue
- Supports Repository Access Tokens
- Claude Sonnet 4 recommended for best results
