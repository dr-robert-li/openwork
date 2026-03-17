# External Integrations

**Analysis Date:** 2026-03-17

## APIs & External Services

**OpenCode Integration:**
- OpenCode SDK - Centralized client for OpenCode runtime
  - SDK: `@opencode-ai/sdk` v1.1.31
  - Used in: `packages/app`, `packages/orchestrator`, `packages/opencode-router`
  - Types: `Session`, `Message`, `Part`, `Agent`, `Provider`, `QuestionInfo`, `ProviderAuthAuthorization`
  - Auth: Built into SDK via provider configuration

**Communication & Messaging:**
- Slack - Chat integration and messaging bridge
  - SDK: `@slack/web-api` v7.13.0, `@slack/socket-mode` v2.0.5
  - Location: `packages/opencode-router/src/slack.ts`
  - Auth: `SLACK_*` environment variables (configured in opencode-router)
  - Purpose: Receive messages from Slack, route to OpenCode, send responses back

- Telegram - Messaging platform integration
  - SDK: `grammy` v1.39.3
  - Location: `packages/opencode-router/src/telegram.ts`
  - Auth: Telegram bot token (env var configuration)
  - Purpose: Receive messages from Telegram, route to OpenCode, send responses back

**AI Model Providers:**
- Anthropic Claude - AI model provider
  - Model: `claude-opus-4-5-20251101` (referenced in `packages/opencode-router/src/bridge.ts`)
  - Configured through OpenCode SDK provider system
  - Provider ID: `anthropic`

**Git & Repository:**
- GitHub API - Repository and release information
  - Endpoint: `https://api.github.com`
  - Usage: Fetch skill packages from `github:different-ai/openwork-hub`
  - Location: `packages/app/src/app/context/extensions.ts`
  - Authentication: Optional (rate-limited without token)

**Cloud Deployment:**
- Render.com - Worker provisioning and deployment
  - API Base: `https://api.render.com/v1` (configurable)
  - Auth: `RENDER_API_KEY` (from env)
  - Location: `services/den` provisioner
  - Configuration env vars:
    - `RENDER_API_KEY` - API authentication
    - `RENDER_OWNER_ID` - Account owner
    - `RENDER_WORKER_REPO` - GitHub repo for worker deployment
    - `RENDER_WORKER_BRANCH` - Git branch (default: `dev`)
    - `RENDER_WORKER_ROOT_DIR` - Service root directory
    - `RENDER_WORKER_PLAN` - Instance plan type
    - `RENDER_WORKER_REGION` - Deployment region
    - `RENDER_WORKER_NAME_PREFIX` - Naming convention

- Vercel - Frontend and service deployment
  - API Base: `https://api.vercel.com` (configurable)
  - Auth: `VERCEL_TOKEN` (from env)
  - Location: `services/den`
  - Configuration env vars:
    - `VERCEL_TOKEN` - API authentication
    - `VERCEL_TEAM_ID` - Team identifier
    - `VERCEL_TEAM_SLUG` - Team slug
    - `VERCEL_DNS_DOMAIN` - Custom DNS domain

**File Storage:**
- Vercel Blob - File storage for openwork-share service
  - SDK: `@vercel/blob` v0.27.0
  - Location: `services/openwork-share`
  - Purpose: Store bundle uploads and rendered content

## Data Storage

**Databases:**
- MySQL
  - Provider: `mysql2` v3.11.3 (connector)
  - ORM: `drizzle-orm` v0.45.1
  - Location: `services/den`
  - Connection: `DATABASE_URL` env var (required)
  - Schema: `services/den/src/db/schema.js`
  - Features: Automatic retry logic for transient connection errors
  - Used by: Authentication (better-auth), provisioning state, worker management

**File Storage:**
- Local filesystem - Project and workspace files
  - Used by: `packages/app`, `packages/server`
  - Directories: `.openwork/`, `.opencode/`, `.claude/skills`

**Caching:**
- None detected - No Redis/Memcached integration
- Session state stored in browser localStorage (SolidJS primitives)

## Authentication & Identity

**Auth Provider:**
- Better Auth - Custom authentication framework
  - Framework: `better-auth` v1.4.18 (`services/den`)
  - Location: `services/den/src/auth.ts`
  - Database Adapter: Drizzle ORM with MySQL
  - Auth Methods:
    - Email/Password login (enabled)
    - Social OAuth providers (conditional on env vars):
      - GitHub: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
      - Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - Configuration:
    - `BETTER_AUTH_SECRET` - Cryptographic secret (required, min 32 chars)
    - `BETTER_AUTH_URL` - Auth service base URL
    - `CORS_ORIGINS` - Allowed origins (comma-separated)

**OpenCode Provider Auth:**
- Location: `packages/app/src/app/components/provider-auth-modal.tsx`
- Supported Providers: Anthropic, and other OpenCode SDK providers
- Implementation: Modal-based OAuth/credential flow

## Monitoring & Observability

**Error Tracking:**
- Not detected - No Sentry, Rollbar, or similar integration

**Logs:**
- Pino - Structured logging framework
  - Package: `pino` v9.6.0 (opencode-router)
  - Output: Console/stdout by default
  - Used for bridge message logging and delivery tracking

- Health Endpoints:
  - OpenWork server: `http://localhost:8787/health`
  - OpenCode router: HTTP health endpoint (monitored via fetch)
  - Den service: `GET /health` → `{ ok: true }`

## CI/CD & Deployment

**Hosting:**
- Render.com - Primary deployment platform for worker services
- Vercel - Frontend and service deployments
- Desktop Distribution - Tauri for cross-platform desktop apps
- npm Registry - Public package distribution for opencode-router, openwork-server

**CI Pipeline:**
- GitHub Actions (likely, based on `.github/` directory presence)
- Scripts: `scripts/release/`, `scripts/build/`
- Not fully visible in this analysis (configuration in `.github/workflows/`)

## Environment Configuration

**Required env vars (den service):**
```
DATABASE_URL          # MySQL connection string (required)
BETTER_AUTH_SECRET    # Auth secret, min 32 chars (required)
BETTER_AUTH_URL       # Auth base URL (required)
```

**Optional social auth (den service):**
```
GITHUB_CLIENT_ID
GITHUB_CLIENT_SECRET
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
```

**Optional provisioning (den service):**
```
PROVISIONER_MODE           # stub | render
RENDER_API_KEY
RENDER_API_BASE            # Default: https://api.render.com/v1
RENDER_OWNER_ID
RENDER_WORKER_REPO
RENDER_WORKER_BRANCH
RENDER_WORKER_ROOT_DIR
RENDER_WORKER_PLAN
RENDER_WORKER_REGION
RENDER_WORKER_NAME_PREFIX
RENDER_CUSTOM_DOMAIN_READY_TIMEOUT_MS
RENDER_PROVISION_TIMEOUT_MS
RENDER_HEALTHCHECK_TIMEOUT_MS
RENDER_POLL_INTERVAL_MS
```

**Optional Vercel integration (den service):**
```
VERCEL_TOKEN
VERCEL_TEAM_ID
VERCEL_TEAM_SLUG
VERCEL_DNS_DOMAIN
VERCEL_API_BASE        # Default: https://api.vercel.com
```

**Optional subscription (den service):**
```
POLAR_FEATURE_GATE_ENABLED      # true | false
POLAR_API_BASE                  # Default: https://api.polar.sh
POLAR_ACCESS_TOKEN
POLAR_PRODUCT_ID
POLAR_BENEFIT_ID
POLAR_SUCCESS_URL
POLAR_RETURN_URL
```

**Frontend env vars (Vite):**
```
VITE_OPENWORK_URL                   # OpenWork server URL
VITE_OPENCODE_URL                   # OpenCode server URL
VITE_OPENWORK_WORKSPACE_ID          # Optional workspace ID
VITE_OPENWORK_PUBLISHER_BASE_URL    # Default: https://share.openwork.software
```

**Secrets location:**
- `.env` files (not committed, listed in `.gitignore`)
- Environment variables in deployment platforms (Render, Vercel)
- Kubernetes secrets or container orchestration in production

## Webhooks & Callbacks

**Incoming Webhooks:**
- Slack Socket Mode connection (real-time messages via WebSocket)
  - Location: `packages/opencode-router/src/slack.ts`
  - Purpose: Receive Slack messages and route to OpenCode

- Telegram Bot Polling/Webhooks
  - Location: `packages/opencode-router/src/telegram.ts`
  - Method: Long polling (via grammy)

**Outgoing Webhooks:**
- Slack message delivery (HTTP POST)
  - Location: `packages/opencode-router/src/slack.ts`
  - Via: Slack Web API

- Telegram message delivery (HTTP POST)
  - Location: `packages/opencode-router/src/telegram.ts`
  - Via: grammy Telegram API client

- OpenCode events (if applicable)
  - Routed through OpenCode SDK event system
  - Event handling in bridge: `packages/opencode-router/src/bridge.ts`

## Integration Patterns

**OpenCode Router Bridge:**
- Multi-channel message broker
- Location: `packages/opencode-router/src/bridge.ts`
- Adapters: Slack, Telegram
- Flow: External channel → normalize → OpenCode client → response → send back

**Database Retry Logic:**
- Automatic retry for transient MySQL errors
- Location: `services/den/src/db/index.ts`
- Retryable errors: Connection loss, protocol errors, timeout
- Retryable queries: SELECT, SHOW, DESCRIBE, EXPLAIN only

---

*Integration audit: 2026-03-17*
