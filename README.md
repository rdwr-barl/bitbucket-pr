# 🤖 Bitbucket PR Review Automation

AI-powered automated code review for Bitbucket Cloud pull requests using Claude AI.

> **v2.0** - TypeScript, enhanced security, distributed locking

## What It Does

When a pull request is created or updated in Bitbucket, this service automatically:

1. **Receives the webhook** from Bitbucket Cloud
2. **Gathers full context** — diff, files, repo structure, commits
3. **Sends to Claude AI** with your customizable review guidelines
4. **Posts comments** back to Bitbucket — both inline and summary

![Architecture](https://img.shields.io/badge/Architecture-Webhook--Queue--Worker-blue)

```
Bitbucket → Webhook → Redis Queue → Worker → Claude AI → Bitbucket Comments
```

## ✨ Key Features

| Feature | Description |
|---------|-------------|
| 🔄 **Automatic** | Webhook-driven, no polling |
| 💬 **Dual Comments** | Inline on specific lines + summary |
| ⚙️ **Customizable** | Edit review rules without code changes |
| 🔒 **Secure** | Rate limiting, API auth, signature verification |
| 📊 **Observable** | Queue monitoring, structured logs, health checks |
| 🦺 **Type Safe** | Written in TypeScript with strict mode |
| 🚀 **Scalable** | Queue-based with concurrent workers |

## 🛠 Tech Stack

- **Runtime**: Node.js 18+ / TypeScript
- **Server**: Express.js
- **Queue**: Bull + Redis
- **AI**: GitHub Copilot SDK (Claude Sonnet 4)
- **Logging**: Winston
- **Linting**: Biome

## 📦 Quick Start

```bash
# Install
npm install

# Configure
cp .env.example .env
# Edit .env with your credentials

# Start Redis
docker-compose up -d

# Build & Run
npm run build
npm start          # Server
npm run worker     # Worker (in another terminal)
```

→ **Full setup guide**: [SETUP.md](SETUP.md)

## 📁 Project Structure

```
src/
├── index.ts              # Express server
├── constants.ts          # Centralized config
├── types/                # TypeScript definitions
├── services/             # Bitbucket, Claude, Review logic
├── webhooks/             # Webhook handlers
├── utils/                # Logger, queue, retry, lock
└── workers/              # Job processors

config/
├── review-instructions.md    # What AI looks for
├── review-checklist.json     # Review criteria
└── context-settings.json     # What context AI receives
```

## ⚙️ Customization

All review logic is configurable — no code changes needed:

| File | Purpose |
|------|---------|
| `config/review-instructions.md` | Natural language guidelines for AI |
| `config/review-checklist.json` | Structured review criteria |
| `config/context-settings.json` | Control what context AI sees |

## 🔐 Security

- ✅ Webhook signature verification (timing-safe)
- ✅ Rate limiting (100/min webhook, 10/min manual)
- ✅ API key authentication for manual reviews
- ✅ Security headers (Helmet)
- ✅ Distributed locking (prevents race conditions)

## 📚 Documentation

| Document | Contents |
|----------|----------|
| [SETUP.md](SETUP.md) | Step-by-step installation guide |
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | Architecture & design decisions |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Common issues & solutions |
| [CHANGELOG.md](CHANGELOG.md) | Version history |

## 📜 Scripts

```bash
npm run build        # Compile TypeScript
npm run dev          # Dev mode with hot reload
npm run lint         # Run Biome linter
npm run typecheck    # Type-check without building
npm run validate     # Check setup requirements
```

## 📋 Requirements

- Node.js 18+
- Docker (for Redis)
- Bitbucket Cloud account
- GitHub Copilot subscription (Pro or Business)

## 📝 License

MIT

---

**Built with TypeScript, Claude AI, and ❤️**
