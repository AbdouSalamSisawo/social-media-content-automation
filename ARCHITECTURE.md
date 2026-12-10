# Architecture Assessment & Target Design

> **Document Status:** Phase 0 — Source Inspection & Architecture Proposal (**Pending User Approval**)
> **Project:** `social-media-content-automation` (AI-Powered Social Media Content Automation & Publishing Studio)
> **Foundation Reference:** [`motia-content-creation`](https://github.com/patchy631/ai-engineering-hub/tree/main/motia-content-creation)

---

## 1. Phase 0 Source Inspection: What Already Exists

A direct inspection of the original 15 files (performed on an earlier machine; see Section 10 for the 2026-12-09 re-audit) shows a minimal 4-stage Motia prototype (`API → Scrape → Generate → Schedule`):

| File | Role | Current Behavior |
| --- | --- | --- |
| [`steps/api.step.py`](steps/api.step.py) | HTTP API Step (`ContentGenerationAPI`) | Exposes `POST /generate-content` accepting `{ url: HttpUrl }` and emits `scrape-article` with `requestId`, `url`, `timestamp`. |
| [`steps/scrape.step.py`](steps/scrape.step.py) | Event Step (`ScrapeArticle`) | Subscribes to `scrape-article`, invokes `FirecrawlApp.scrape_url`, and emits `generate-content` with `title` and `content` (markdown). |
| [`steps/generate-linkedin.step.py`](steps/generate-linkedin.step.py) | Event Step (`LinkedinGenerate`) | Subscribes to `generate-content`, reads `prompts/linkedin-prompt.txt`, calls OpenAI `gpt-4o`, emits `linkedin-schedule`. |
| [`steps/generate-twitter.step.py`](steps/generate-twitter.step.py) | Event Step (`TwitterGenerate`) | Subscribes to `generate-content`, reads `prompts/twitter-prompt.txt`, calls OpenAI `gpt-4o`, emits `twitter-schedule`. |
| [`steps/schedule-linkedin.step.ts`](steps/schedule-linkedin.step.ts) | Event Step (`ScheduleLinkedin`) | Subscribes to `linkedin-schedule`, calls `POST https://api.typefully.com/v1/drafts/` with `{ content, schedule_date: null }`. |
| [`steps/schedule-twitter.step.ts`](steps/schedule-twitter.step.ts) | Event Step (`ScheduleTwitter`) | Subscribes to `twitter-schedule`, joins `thread[].content` with `\n\n\n\n`, calls `POST https://api.typefully.com/v1/drafts/`. |
| [`config/index.js`](config/index.js) | Node Config Loader | Loads `.env` via `dotenv` and validates `FIRECRAWL_API_KEY` and `TYPEFULLY_API_KEY` eagerly at module import time. |
| [`prompts/linkedin-prompt.txt`](prompts/linkedin-prompt.txt) | Prompt Template | Few-shot LinkedIn prompt using `{{title}}` and `{{content}}`, returning JSON `{ post, characterCount }`. |
| [`prompts/twitter-prompt.txt`](prompts/twitter-prompt.txt) | Prompt Template | Few-shot X thread prompt using `{{title}}` and `{{content}}`, returning JSON `{ thread, totalTweets }`. |
| [`motia-workbench.json`](motia-workbench.json) | Workbench Layout | Node graph coordinates for the 6 steps inside the `content-generation` flow. |
| [`package.json`](package.json) | Node Manifest | `motia@^0.4.0-beta.90`, `@mendable/firecrawl-js`, `openai`, `dotenv`, `zod`, `axios`, TypeScript devDependencies, Unix-only npm scripts. |
| [`requirements.txt`](requirements.txt) | Python Manifest | `pydantic>=2.11.7`, `firecrawl>=2.15.0`, `python-dotenv>=1.1.1`, `requests>=2.32.3`, `ollama>=0.5.0`. |
| [`.env.example`](.env.example) | Env Template | Lists `FIRECRAWL_API_KEY`, `TYPEFULLY_API_KEY`, `OLLAMA_MODEL="deepseek-r1"`, `MOTIA_PORT=3000`. |
| [`.gitignore`](.gitignore) | Git Ignore | Standard Node/Python/Next.js/IDE ignore rules. |
| [`README.md`](README.md) | Documentation | Describes Ollama + DeepSeek-R1 setup and `API → Scrape → Generate → Schedule` flow. |

---

## 2. Critical Discrepancies & Defects Identified

1. **AI Provider Contradiction:** `README.md`, `.env.example`, and `requirements.txt` specify Ollama (`deepseek-r1` via `ollama>=0.5.0`), whereas `steps/generate-linkedin.step.py` and `steps/generate-twitter.step.py` actually instantiate `AsyncOpenAI` (`gpt-4o`) and read `OPENAI_API_KEY`. Meanwhile, `openai` is listed in `package.json` instead of `requirements.txt`, and `OPENAI_API_KEY` is missing from both `.env.example` and `config/index.js`.
2. **Python → TypeScript Event Contract Mismatch:** Both Python generation steps emit `{ requestId, url, title, content, generatedAt, originalUrl }`, while both TypeScript scheduling steps declare Zod schemas expecting `{ requestId, url, title, content, metadata }`. Furthermore, if OpenAI output fails JSON parsing, Python emits `{'text': ...}`, causing `input.content.post` to be `undefined` and `input.content.thread.map(...)` to throw a `TypeError` at runtime.
3. **Typefully API v1 Misuse:** `schedule-linkedin.step.ts` and `schedule-twitter.step.ts` both POST identical payloads to `https://api.typefully.com/v1/drafts/` without a `social_set_id` or platform routing. Typefully v1 was X-centric; cross-platform draft creation (X, LinkedIn, Threads) requires **Typefully API v2** (`/v2/drafts` with `social_set_id`).
4. **Eager Config Validation Crash:** `config/index.js` runs `config.validate()` on `require()`, throwing an unhandled exception during Motia step discovery or CLI inspection if `.env` keys are absent.
5. **Scraper Edge Cases:** `steps/scrape.step.py` uses `FirecrawlApp.scrape_url` without handling empty markdown (`None` fails `GenerateInput.content: str`), rate limits, retries, or Firecrawl SDK v2 response attribute differences.
6. **Prompt Brand Leakage & No Grounding:** `prompts/twitter-prompt.txt` embeds an external author handle (`@akshay_pachaar`) in its example and performs raw `.replace()` substitution with no factual-grounding guardrails or Brand Voice profile injection.
7. **Windows Incompatibility:** `package.json` scripts use `python3`, `source python_modules/bin/activate`, and `rm -rf`. On this Windows machine (Node `v24.12.0`, Python `3.12.6`), `python3` does not exist and bash commands fail in PowerShell.

---

## 3. What Should Be Reused, Corrected, and Built

| Category | Items |
| --- | --- |
| **Reuse (Preserve Core)** | Motia step-based polyglot orchestration (`Python` + `TypeScript`), `content-generation` event-driven pattern, Firecrawl + Typefully integrations, `motia-workbench.json` visual flow tracking, Zod/Pydantic boundary validation approach. |
| **Correct Immediately** | Unify Python/TypeScript event contracts (shared JSON schemas); fix `requirements.txt` & `package.json` dependencies; add Windows-compatible scripts (`python -m venv`, cross-platform Node runners); replace eager `config/index.js` crash with lazy/scoped startup validation; remove hardcoded `@akshay_pachaar` prompt leakage; upgrade Typefully client to API v2; implement unified OpenAI + Ollama AI orchestration layer. |
| **Build from Scratch** | PostgreSQL database + tenant-isolated schema; S3/R2 object storage layer; Authentication & RBAC; Next.js App Router Studio UI; Multi-modal Ingestion (PDF + OCR, YouTube transcripts, Vision-analyzed Image Uploads, Video Upload + FFmpeg + Transcription); Brand Voice & Factual Claim Verification engine; Visual Studio (Fabric/Konva editor, AI image generation, Carousels); Video Studio (clipping, subtitles, aspect ratio export); Hybrid Approval + Autopilot engine; Native Connectors (LinkedIn, X, Instagram, Facebook) with capability detection & idempotency; Scheduling Calendar (`Asia/Kuala_Lumpur`); Analytics & AI Usage/Cost tracker; Automated test suite. |

---

## 4. Target System Architecture

```mermaid
flowchart LR
    UI["Next.js Studio UI<br/>(App Router + Tailwind)"] -->|HTTPS / REST + Streams| BFF["Auth & API Gateway<br/>(Motia API Steps + Session Guard)"]

    subgraph Motia["Motia Polyglot Workflow Engine"]
        direction TB
        ING["Ingestion Steps (Python)<br/>URL / PDF / YouTube / Image / Video"]
        AI["AI Orchestration Steps (Python)<br/>Router + OpenAI + Ollama + Grounding"]
        MEDIA["Media & Video Steps (Python + FFmpeg)<br/>Resize / Crop / Transcribe / Clip"]
        SCHED["Scheduling & Autopilot (TypeScript)<br/>Cron + Frequency Rules + Queue"]
        PUB["Publishing Engine (TypeScript)<br/>Provider Router + Idempotency + Retries"]
        ANA["Analytics Collector (TypeScript)<br/>Metrics Sync + AI Insights"]
    end

    BFF --> ING
    ING --> AI
    AI --> MEDIA
    MEDIA --> SCHED
    SCHED --> PUB
    PUB --> ANA

    Motia <--> DB[("PostgreSQL<br/>Users, Campaigns, Posts,<br/>Schedules, Tokens, Metrics")]
    Motia <--> OBJ[("Cloudflare R2 / S3<br/>Original Media, Clips,<br/>Generated Visuals")]

    PUB --> TF["Typefully API v2"]
    PUB --> LI["LinkedIn API"]
    PUB --> XAPI["X API v2"]
    PUB --> META["Meta Graph API<br/>(FB Page + IG Pro)"]
```

### Architectural Principles
1. **Strict Separation of Concerns:**
   - **Frontend (`apps/web`)**: Never holds third-party API keys or OAuth tokens. Communicates exclusively with Motia API Steps using authenticated sessions.
   - **Motia Backend (`steps/` + `services/`)**: Python handles ingestion, PDF/YouTube/FFmpeg processing, Vision analysis, and LLM orchestration; TypeScript handles OAuth connectors, Typefully v2, scheduling crons, idempotent publishing, and analytics sync.
   - **Shared Contracts (`contracts/`)**: Canonical JSON Schema / Pydantic / Zod event contracts so Python and TypeScript steps never drift.
2. **Multi-Tenant Ready from Day 1:** Every domain table (`campaigns`, `materials`, `media_assets`, `drafts`, `social_accounts`, `scheduled_posts`, `analytics_snapshots`, `ai_usage_logs`) carries `workspace_id` and `owner_user_id`. Registration is disabled by default for private single-user mode, with backend authorization enforced on every endpoint.
3. **Preservation of Original Media:** Uploaded photos and videos are stored immutably in Object Storage (`originals/`). Crops, aspect-ratio exports, subtitles, and AI-generated graphics are written to `derivatives/` with clear provenance flags (`is_ai_generated`, `source_asset_id`).

---

## 5. Proposed Motia Workflow Topology

Instead of a single 4-step pipeline, workflows are organized into modular Motia flows visible in Motia Workbench:

1. **`ingestion` flow (Python):**
   - `POST /api/materials/ingest` → dispatches by source type (`ingest.url`, `ingest.pdf`, `ingest.youtube`, `ingest.text`, `ingest.image`, `ingest.video`) → extracts content/metadata/transcript/OCR/vision context → updates material status & emits `material.ready`.
2. **`content-generation` flow (Python, evolved from original):**
   - `POST /api/generations` → loads Brand Voice Profile + verified material claims + mode (`single`, `variations`, `campaign`) → routes to capable AI provider (OpenAI / Ollama) → runs factual-grounding & claim-check pass → persists `drafts` + `claim_links` + `ai_usage_logs` → emits `draft.generated` (if Autopilot rules match, emits `autopilot.evaluate`).
3. **`media-processing` flow (Python + FFmpeg):**
   - Image optimization (`media.image.optimize`), AI artwork generation (`media.image.generate`), carousel export (`media.carousel.render`), video metadata + Whisper transcription + highlight detection (`media.video.analyze`), and async FFmpeg clip/subtitle/aspect-ratio export (`media.video.export`).
4. **`publishing` flow (TypeScript):**
   - `Cron: queue-dispatcher` (every minute) → claims due `scheduled_posts` using DB `FOR UPDATE SKIP LOCKED` + idempotency key → selects provider (`Typefully v2` vs native `LinkedIn` / `X` / `Instagram` / `Facebook`) based on `AccountCapabilities` → executes publish with exponential backoff on transient 429/5xx errors → transitions to `published` or `failed` (with manual fallback instructions when API is restricted).
5. **`analytics` flow (TypeScript + Python):**
   - `Cron: analytics-sync` (periodic) → fetches permitted metrics from connected platforms, explicitly distinguishing `0` vs `unavailable` vs `unsupported` vs `failed` → triggers Python AI Insights generator (`analytics.insights.generate`) strictly grounded in measured metrics.

---

## 6. AI Provider & Model Routing Design

Given the development hardware (**Windows HP EliteBook, Intel i5 8th Gen, 8 GB RAM, Intel UHD 620**), local LLMs cannot serve heavy vision, reasoning, or long-context campaign workflows reliably.

- **Model Capability Registry (`config/models.json` + DB overrides):** Each registered model declares `provider` (`openai` | `ollama`), `capabilities` (`text`, `reasoning`, `vision`, `json_schema`, `transcription`, `image_gen`), `context_window`, `vram_ram_estimate_gb`, `privacy_tier`, and `cost_per_1m_tokens`.
- **Automatic Task-Based Router:**
  - *Vision analysis / OCR / Image understanding* → OpenAI Vision (`gpt-4o` / `gpt-4.1`); **never** falls back to a text-only model.
  - *Video transcription* → OpenAI Whisper (`whisper-1` / `gpt-4o-transcribe`).
  - *Image generation* → OpenAI Image (`gpt-image-1`).
  - *Text generation / Variations / Campaign series / Translation* → OpenAI primary (`gpt-4o` / `gpt-4.1-mini`), with optional Ollama (`deepseek-r1:1.5b` or `qwen2.5:3b`) when user enables Local/Privacy mode or local Ollama healthcheck passes within 8 GB RAM limits.
- **Privacy-Safe Fallback:** If a task is marked `local_only`, it will **not** silently fall back to OpenAI; instead it marks the task paused/failed with an actionable message.

---

## 7. Social Publishing & Capability Detection Design

Every connected `SocialAccount` stores an evaluated `capabilities` JSON document refreshed on OAuth connect/reconnect:

| Platform | Integration Options | Verified Constraints (Phase 0 Research) |
| --- | --- | --- |
| **LinkedIn** | Native OAuth 2.0 (`w_member_social`, OpenID Connect) + Typefully v2 | Personal posting (`w_member_social`) is self-serve and **write-only**; tokens expire in **60 days**. Company Page (`w_organization_social`) & analytics require restricted Community Management API approval. Must pass `LinkedIn-Version: YYYYMM`. |
| **X (Twitter)** | Typefully v2 + Native X API v2 (OAuth 2.0 PKCE + Media Chunked Upload) | Legacy Free write tier has been phased out toward **pay-per-use credits** (~$0.015/post, ~$0.20/link post). Media caps: 5 MB image, 15 MB GIF, 4 MB upload chunks. |
| **Instagram** | Native Meta Graph API (Facebook Login for Business or Instagram Business Login) | **Business or Creator account required** (personal accounts unsupported). Requires two-step `/media` container + `/media_publish`. **Media must be hosted at a publicly accessible URL** (R2 signed/public URL). Cap: 100 API posts / 24h. |
| **Facebook** | Native Meta Graph API (`pages_manage_posts`, `pages_read_engagement`, `pages_show_list`) | Page Posting only (no personal profile API). Development Mode works for app admins/testers; external users require Meta App Review + Business Verification + Page Publishing Authorization (PPA). |

**Publishing Router & Fallback:**
- Evaluates: `account.status === 'active'` → `account.capabilities[contentType]` → user's preferred provider (`native` vs `typefully`) → idempotency check (`publish_attempts` table).
- If direct publishing is unavailable (e.g., missing X API credits, expired 60-day LinkedIn token, missing Meta PPA), the system transitions the post to `manual_action_required` and provides one-click copy + media download fallback without ever faking success.

---

## 8. Security Architecture

- **Authentication:** Private single-user deployment with registration disabled by default (`ALLOW_REGISTRATION=false`). Password hashing via Argon2id / bcrypt, `HttpOnly` + `Secure` + `SameSite=Lax` encrypted session cookies, CSRF protection, and time-limited password recovery tokens.
- **Token & Secret Encryption:** OAuth access/refresh tokens encrypted at rest in PostgreSQL using **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY` from environment/secret manager). Secrets never leave the backend or enter logs.
- **Upload Safety:** Strict allowlist MIME validation via magic bytes (not file extension alone), size limits (e.g., 25 MB images/PDFs, 500 MB videos), randomized object keys, and access-controlled media proxy/signed URLs.
- **Webhook & Rate-Limit Protection:** HMAC signature verification on incoming webhooks, per-IP/per-user rate limiting on auth & AI endpoints, and immutable `audit_logs` for auth, OAuth changes, autopilot toggles, and publishing events.

---

## 9. Deployment Architecture (Always-On Cloud + Windows Local Dev)

Because scheduled posts, OAuth token refreshes, webhooks, and FFmpeg video jobs must continue running when the user's Windows laptop is powered off:

- **Cloud Production Topology:**
  - **Web Frontend (`apps/web`)**: Vercel or containerized Next.js service.
  - **Motia Backend + Workers**: Persistent container service (Railway / Render / Fly.io) bundling Node.js + Python 3.12 + FFmpeg + Motia runtime.
  - **PostgreSQL**: Managed Postgres (Neon or Supabase).
  - **Object Storage**: Cloudflare R2 (S3-compatible, zero egress).
- **Windows Local Development Topology:**
  - PowerShell-first scripts (`npm run setup:win`, `.venv\Scripts\python.exe`, `npx motia dev`) with zero Unix-only shell assumptions and no hard requirement for Docker or local Ollama.

---

## 10. Phase 0 Re-Audit (2026-12-09)

Sections 1–9 were written on a different machine (`d:\social-media-content-automation`). Two commits after them (`e2711e6`, `ad2bfde`) began Phase 1 work before the Phase 0 decisions were approved. This re-audit checks the whole repository again against this machine and against the current upstream APIs.

### 10.1 Development machine state

| Tool | Status on this machine | Note |
| --- | --- | --- |
| Node.js / npm | **Not installed** | Section 2 item 7 says Node `v24.12.0`. That was the other machine. |
| Python | **Not installed** (only the Microsoft Store `python.exe` stub) | Section 2 item 7 says Python `3.12.6`. That was the other machine. |

**Update 2026-12-10:** the development laptop now has Node.js `24.12.0`, Python `3.12.6` with the project `.venv`, and the pinned iii engine `0.9.0` in `.tools/iii/`. The full stack (engine, both workers, PostgreSQL 17 via embedded-postgres) ran end to end: sign-in, the campaign endpoints including `PATCH` and `DELETE`, and a 24 MB PDF sent as base64 JSON through the engine and imported by the Python worker.
| Git, winget | Installed | |
| FFmpeg, Ollama, Docker, PostgreSQL | Not installed | Expected; all are optional or arrive in later phases. |
| `node_modules/`, `.venv/` | Absent | No code after `7a17c9e` has ever been installed, type-checked, tested or run on this machine. |

### 10.2 Upstream changes since the reference repository

1. **Motia has moved to a new runtime.** The `MotiaDev/motia` GitHub repository now redirects to `iii-hq/iii`. On npm, `motia@1.0.0` (2026-02-11) has a new API that runs on the **iii engine**: the old step types become `triggers` (`http`, `queue`, `cron`), `emits`/`subscribes` become `enqueues` and queue triggers, and `emit()` becomes `enqueue()`. The npm `latest` tag points to `1.0.4-rc.1`, and the package has had no new release since **2026-03-18**. The Python `motia` package on PyPI (`1.0.4rc1`, requires Python ≥ 3.10 and `iii-sdk`) is also still an RC. The last release of the old 0.x API is `0.17.14-beta.196`. This repository pins `motia@^0.4.0-beta.90`, an early 2025 beta. ADR-009 in `TECHNOLOGY_DECISIONS.md` covers this decision.
2. **The Typefully v2 calls in the code are wrong.** The real endpoint is `POST /v2/social-sets/{social_set_id}/drafts`, with a `platforms` object keyed by `x`, `linkedin`, `threads`, `bluesky`, `mastodon` and so on. `publish_at` accepts `now`, `next-free-slot` or an ISO 8601 time; leaving it out saves a draft. `steps/schedule-*.step.ts` instead post `{ social_set_id, content }` to `/v2/drafts`, which does not exist. Typefully does **not** support Facebook or Instagram, which confirms that ADR-006's native Meta connectors are required.

### 10.3 Defects found in the Phase 1 code (`e2711e6`, `ad2bfde`)

| # | Defect | Status |
| --- | --- | --- |
| 1 | `services/py/db.py` annotated a parameter as `string`. Importing the module raised `NameError`. | **Fixed** (`acec401`) |
| 2 | `POST /api/auth/login` returned the raw session token in the JSON body as well as the HttpOnly cookie. | **Fixed** (`126e711`) |
| 3 | Typefully v2 endpoint and payload shape were invalid (see 10.2). | **Fixed**: `services/ts/integrations/typefully.ts` calls `/v2/social-sets/{id}/drafts` with `platforms`, tested against recorded shapes |
| 4 | ADR-002 **rejects** SQLite, but `.env.example`, `services/ts/db/client.ts` and `services/py/db.py` all default to SQLite. Running two SQL dialects blocks `FOR UPDATE SKIP LOCKED`, which the publishing queue design in Section 5 depends on. | **Fixed**: PostgreSQL only (`037db64`) |
| 5 | `contracts/events.schema.json` is described as the shared contract, but nothing validates against it. The Pydantic models and Zod schemas are maintained separately and can drift apart. `jsonschema` is installed but never used. | Resolved: replaced by `contracts/topics.json`, which TS and Python tests both check against |
| 6 | `config/index.js` is dead code that nothing imports. It duplicates `services/ts/config.ts` and `services/py/config.py`. | Resolved: removed |
| 7 | `scripts/migrate.mjs` and `scripts/seed-admin.mjs` run `tsx -e` with top-level `await`, but `tsconfig.json` targets CommonJS. This is likely to fail; it has never been run. | **Fixed**: replaced by ESM TypeScript scripts (`scripts/migrate.ts`, `scripts/seed-admin.ts`) |
| 8 | Password reset generates a token but cannot deliver it: there is no email provider and the token is only returned when `NODE_ENV=test`. Password recovery does not yet work for a real user. | **Partly fixed**: `npm run auth:reset-password` works for the owner. Email delivery (SMTP) is still open |
| 9 | `checkRateLimit` keeps an in-memory map that is never pruned, and it is per-process, so separate Motia workers do not share limits. | **Partly fixed**: `RateLimiter` prunes and caps its keys. Still per process; acceptable for single-user, revisit in hardening |
| 10 | The generation steps do not save drafts to the database, do not apply grounding or Brand Voice, and do not log AI usage. Generated content exists only in Typefully, or nowhere when Typefully is not configured. | **Partly fixed**: drafts are saved idempotently and AI usage is logged. Grounding and Brand Voice remain for Phase 3 |
| 11 | No `tests/` directory exists, although `vitest.config.ts` and `scripts/run-python-tests.mjs` point at one. **There are no automated tests.** | **Fixed**: 121 TypeScript and 51 Python tests on 2026-12-10, against a throwaway PostgreSQL |
| 12 | `README.md` is still the original tutorial README. It describes Ollama/DeepSeek-R1 generation that the code does not perform and a Unix-only setup. | **Fixed**: rewritten on 2026-12-10 after an end-to-end run on this machine |
| 13 | Python and TypeScript both open SQLite (`sqlite3` and `node:sqlite`). WAL mode makes this workable for development, but `node:sqlite` needs Node ≥ 22.5. | **Fixed** with defect 4 |
| 14 | `.gitignore` matched `storage/` and `public` anywhere, so `services/ts/storage/` was never committed and `apps/web/public` would have been ignored. | **Fixed** (`b569b0c`) |
| 15 | The Python storage reader checked paths with a string prefix, so a key resolving to a sibling such as `storage-evil/` passed. | **Fixed** (`d7596d4`) |
| 16 | `node-postgres` parsed `DATE` columns as local midnight, which serialised as the previous day in UTC+8. Campaign dates would have shifted by one day. | **Fixed** (`e0fb8e4`) |
| 17 | `npm run setup:iii` failed under Git Bash: the `tar` on PATH is GNU tar, which treats `C:` as a remote host. | **Fixed** (`911073d`) |
| 18 | `iii-config.yaml` refers to a `SECURITY.md` that does not exist. | Open: write it in Phase 7, or sooner if the repo is shared |

### 10.4 What still holds

These parts of Sections 1–9 remain valid: the reuse and correction analysis, the multi-tenant schema direction (every domain table carries `workspace_id`), AES-256-GCM token encryption, scrypt password hashing with hashed session tokens, the platform constraints table in Section 7, and the cloud and local deployment split in Section 9.
