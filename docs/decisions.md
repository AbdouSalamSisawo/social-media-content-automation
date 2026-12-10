# Technology Decision Records (ADRs)

> **Document Status:** Approved on 2026-12-09, when Phase 1 began. Individual records below keep the status they were written with; ADR-009 and ADR-010 describe the engine actually in use.

---

## ADR-001: Preserve Motia Polyglot Workflow Engine
- **Status:** Proposed (Required by Project Charter)
- **Context:** The reference repo uses `motia@^0.4.0-beta.90` with Python API/scrape/AI steps and TypeScript scheduling steps.
- **Decision:** Retain Motia as the core event-driven backend and Workbench orchestrator, upgrading only after verifying compatibility on Windows + Node 24 + Python 3.12 during Phase 1 setup. Enforce shared JSON Schema contracts across Python and TypeScript steps.
- **Alternatives Considered:**
  - *Replace Motia with FastAPI + Celery/Redis or BullMQ*: Rejected; violates core architecture preservation and adds redundant infrastructure.
- **Trade-offs:** Beta Motia versions may have quirks on Node 24/Windows; mitigated by validating `motia dev` early in Phase 1 and keeping business logic cleanly isolated in `services/` modules.

---

## ADR-002: Database Engine — Managed PostgreSQL (Neon / Supabase)
- **Status:** Proposed — **Requires Approval**
- **Decision:** Use **PostgreSQL** as the single structured datastore, managed via **Drizzle ORM / SQL migrations** (TypeScript) and **psycopg / SQLAlchemy** (Python), or a unified SQL schema migration pipeline owned by one tool (Drizzle Kit or Alembic — recommended: **Alembic** or **Prisma/SQL migrations**; specifically **raw SQL migrations via Alembic or Drizzle Kit** so both Python and TS stay synchronized).
- **Alternatives Considered:**
  1. *SQLite (local file)*: Simple for single-user dev, but fails under concurrent writes from parallel Python & TypeScript Motia worker processes (`SQLITE_BUSY`) and is unsuitable for always-on cloud containers with ephemeral disks.
  2. *MongoDB*: Poor fit for relational integrity between `campaigns → materials → drafts → claims → scheduled_posts → publish_attempts`, and lacks multi-tenant SQL constraints.
- **Trade-offs:** Requires a Postgres connection string in `.env` (free Neon/Supabase cloud DB works seamlessly from Windows without local Postgres/Docker installation).

---

## ADR-003: Object & Media Storage — Cloudflare R2 (with Local Dev Adapter)
- **Status:** Proposed — **Requires Approval**
- **Decision:** Store all uploaded photos, PDFs, videos, generated visuals, and FFmpeg derivatives in **Cloudflare R2** (via S3-compatible SDK `boto3` / `@aws-sdk/client-s3`) behind a `MediaStorageProvider` interface, with a `local-fs` fallback adapter for offline unit tests.
- **Alternatives Considered:**
  1. *Local filesystem only*: Breaks when deployed to cloud containers and **cannot support Instagram Graph API publishing**, which requires Meta's servers to fetch media over a publicly reachable HTTPS URL.
  2. *AWS S3*: Works identically, but charges per-GB egress fees when serving video previews and Meta media fetches.
  3. *Supabase Storage*: Convenient if using Supabase, but has stricter free-tier egress/file-size caps for video assets.
- **Trade-offs:** Requires an R2 bucket and API token for cloud media features; zero egress fees significantly lower ongoing cost for a video/image studio.

---

## ADR-004: Frontend Stack — Next.js (App Router) + TypeScript + Tailwind CSS
- **Status:** Proposed — **Requires Approval**
- **Decision:** Build the Studio UI in `apps/web` using **Next.js (App Router, TypeScript)**, **Tailwind CSS**, customized headless UI primitives (Radix / shadcn-style components), Recharts/Charting for analytics, and Konva/Fabric.js for the interactive Visual Studio canvas editor.
- **Alternatives Considered:**
  1. *Vite + React SPA*: Lighter build, but lacks a built-in server BFF layer for `HttpOnly` auth cookies, server-side route protection, and clean proxy routing to Motia without exposing backend endpoints directly.
  2. *Motia-served static HTML/React*: Insufficient for a 15-section interactive studio (calendar drag-and-drop, canvas editor, video timeline/clipper).
- **Trade-offs:** Two dev servers locally (`motia dev` + `next dev`, coordinated via a single root script), cleanly decoupled in production.

---

## ADR-005: AI Orchestration — OpenAI Primary + Optional Ollama Local
- **Status:** Proposed — **Requires Approval**
- **Decision:** Implement a unified Python AI Orchestration layer (`services/ai/`) supporting **OpenAI** (primary cloud provider for text, reasoning, vision, Whisper transcription, and `gpt-image-1` visual generation) and **Ollama** (optional local text/reasoning provider for lightweight models).
- **Alternatives Considered:**
  1. *Ollama-only (DeepSeek-R1 local)*: Unviable on the target dev machine (8 GB RAM, Intel i5 8th Gen, UHD 620) for vision, audio transcription, image generation, or even 7B+ reasoning models, and unavailable when the laptop is off in cloud production.
  2. *OpenAI-only*: Breaks alignment with the reference repo's Ollama capability and removes local/privacy flexibility.
- **Trade-offs:** Cloud OpenAI usage incurs token/image/audio API costs; mitigated via budget caps, per-task model tiering (`gpt-4o-mini` vs `gpt-4o`), and usage tracking.

---

## ADR-006: Social Publishing Architecture — Hybrid Provider Engine (Typefully v2 + Native Connectors)
- **Status:** Proposed — **Requires Approval**
- **Decision:** Upgrade Typefully integration to **API v2** (`/v2/drafts` with `social_set_id`) AND build modular native connectors for **LinkedIn**, **X API v2**, **Instagram Graph API**, and **Facebook Pages Graph API**, coordinated by a capability-aware Publishing Router with idempotency keys and manual fallback.
- **Alternatives Considered:**
  1. *Typefully-only*: Does not support Instagram or Facebook Pages, cannot fetch native post analytics, and lacks fine-grained media/carousel publishing control.
  2. *Native APIs only*: Loses Typefully's draft workspace UX requested by the architecture and makes X publishing blocked for users without X API pay-per-use credits.
- **Trade-offs:** Higher integration surface area; mitigated by a unified `PlatformPublisher` interface and strict capability flags per connected account.

---

## ADR-007: Media & Video Processing — FFmpeg + Python Async Pipeline
- **Status:** Proposed — **Requires Approval**
- **Decision:** Use **FFmpeg / ffprobe** (invoked asynchronously by Python Motia workers) for video metadata extraction, thumbnail generation, aspect-ratio conversion (16:9, 9:16, 1:1, 4:5), trimming, subtitle burn-in/SRT export, and **Pillow + cairosvg / Playwright** or canvas export for image optimization, paired with OpenAI Whisper for transcription and LLM highlight detection.
- **Alternatives Considered:**
  1. *Third-party video SaaS (Mux / Cloudinary / Creatomate)*: Adds recurring paid SaaS dependencies early; can be added later behind the `VideoProcessor` adapter if scale demands.
  2. *Browser-only FFmpeg.wasm*: Too memory-intensive for an 8 GB RAM Windows laptop and cannot execute scheduled/autopilot video prep in the background.
- **Trade-offs:** Requires `ffmpeg` binary installed locally on Windows (`winget install Gyan.FFmpeg`) and included in the cloud container image.

---

## ADR-008: Cloud Hosting — Persistent Container Backend + Managed DB/R2 + Vercel/Container Web
- **Status:** Proposed — **Requires Approval**
- **Decision:** Deploy the Motia backend (Node + Python + FFmpeg) as an always-on container on **Railway** (or **Render** / **Fly.io**), paired with **Neon/Supabase** (PostgreSQL), **Cloudflare R2** (object storage), and **Vercel** (Next.js frontend).
- **Alternatives Considered:**
  1. *Serverless Functions (Vercel/Lambda)*: Incompatible with persistent Motia event loops, polyglot Python+Node subprocesses, cron schedules, and FFmpeg video jobs.
  2. *Self-hosted on user's Windows laptop*: Fails the hard requirement that scheduled publishing continues when the laptop is switched off.
- **Trade-offs:** Requires a small monthly cloud container budget for always-on execution; completely free or near-free tiers cover initial single-user usage on Neon, R2, and Vercel.

---

## ADR-002 Addendum: One SQL Dialect (2026-12-09)
- **Status:** Proposed — **Requires Approval**
- **Context:** ADR-002 rejects SQLite, but the Phase 1 code runs on both SQLite and PostgreSQL and uses SQLite by default. The publishing queue relies on `SELECT … FOR UPDATE SKIP LOCKED` so that only one worker can claim a due post. SQLite does not support it. Supporting both dialects would also mean testing every query twice.
- **Recommendation:** Use **PostgreSQL only**, in development and in production. On Windows without Docker, use either a free **Neon** dev branch (nothing to install) or the native PostgreSQL installer (`winget install PostgreSQL.PostgreSQL.17`). Remove the SQLite code paths.
- **Alternative:** Keep SQLite for zero-setup local development and PostgreSQL in production. This costs two dialects, a weaker local queue lock, and differences that would only show up after deployment.

---

## ADR-009: Motia Version Path (2026-12-09)
- **Status:** Proposed — **Requires Approval** (this blocks Phase 1)
- **Context:** The repository pins `motia@^0.4.0-beta.90`. Upstream has since changed course (see ARCHITECTURE §10.2). `motia@1.0.x` runs on the **iii engine**, a separate binary that has a Windows PowerShell installer and is licensed under Elastic License 2.0. 1.0 renames the core concepts (`triggers`, `enqueues`, `enqueue()`), and its Python SDK is the PyPI package `motia`. The npm `latest` tag is still an RC, and the package has had no release since 2026-03-18. The 0.x line stopped at `0.17.14-beta.196`.
- **Options:**
  1. **Motia 1.0 on iii (recommended).** This is the maintained direction. Its trigger and queue model fits the planned flows (HTTP, queues, cron for the publishing dispatcher), and it supports both Python and TypeScript steps, as the charter requires. Risks: the npm package is still tagged RC and has been quiet for nine months, which means a new external runtime binary, and examples cover TypeScript more than Python. Mitigation: business logic already lives in `services/`, so the steps stay thin adapters. The first Phase 1 task is a spike that runs one Python step and one TypeScript step on Windows before anything else is built on 1.0.
  2. **Motia 0.17.x (last of the 0.x line).** This keeps the reference repository's `emits`/`subscribes` model and Workbench. Risks: it is frozen and will receive no fixes, and a forced migration later would touch every step.
  3. **Stay on 0.4.0-beta.90.** Rejected: it is an early beta, about 100 releases behind even the 0.x line, and has known Windows Python issues.
- **Decision rule if the spike fails:** if Motia 1.0 cannot run a Python step on Windows, fall back to option 2 and record the reason here. Motia stays the orchestration framework either way, as the charter requires.

### ADR-009 Spike Results (2026-12-09): PASSED, with pinned versions

- **Status:** Approved by the user (Motia 1.0 on iii). The spike passed, so the project proceeds on Motia 1.0.
- **What ran:** a TS `http` step enqueued to a Python `queue` step, which enqueued to a TS `queue` step, on this Windows laptop (Node 26.15.0, Python 3.12.10). `POST /spike` → `{"upper":"HELLO FROM WINDOWS","pyVersion":"3.12.10"}`. An execution counter confirmed that each step ran **exactly once**. Lines appear twice in the iii log only because the engine echoes worker output through its OTel passthrough.
- **Pinned versions that work together:**

  | Component | Version | Note |
  | --- | --- | --- |
  | `motia` (npm) | `1.0.4-rc.1` | Pins `iii-sdk@0.9.0` exactly |
  | `motia` (PyPI) | `1.0.4rc1` | Needs `iii-sdk==0.9.0` pinned explicitly; unpinned, it resolves to 0.27.x |
  | iii engine | `0.9.0` | From the GitHub release `iii/v0.9.0`, SHA-256 checked against the release digest |

- **Findings that shape the implementation:**
  1. **The current iii (0.27.x) is not compatible.** It replaced the `modules::…` engine config with `worker-compose.yaml` and packaged workers, and rejects Motia's config (`missing field 'name'`). The iii install registry no longer serves 0.9.0, so `scripts/` must download the pinned GitHub release and check its digest.
  2. **The Motia README is out of date even for its own release.** In `1.0.4-rc.1`, `logger`, `enqueue` and the state manager are **module-level imports from `motia`**, not handler-context fields, and HTTP handlers receive `{ request, response }`. Python works the same way.
  3. **Python `enqueue` is synchronous** and raises if called on the SDK event-loop thread. Async handlers must call it through `asyncio.to_thread`. A helper in `services/py` will wrap this so steps never call it directly.
  4. **Windows process handling:** `ExecModule` passes quoted `cmd /c "…"` strings literally, so workers start from `.cmd` launchers with absolute paths. When the engine stops, its `node`/`motia` grandchildren survive and keep its listening sockets (ports 3111 and 49134), so the dev scripts need an explicit stop and cleanup command.
  5. **Security defaults to override:** the engine's worker port binds `0.0.0.0:49134`, and anonymous telemetry is on unless `III_TELEMETRY_ENABLED=false`. Bind to loopback locally and disable telemetry.
  6. **Durability:** queues use `BuiltinQueueAdapter` and state uses a file-backed KV store. Neither is the system of record. Publishing state, idempotency keys and schedules live in PostgreSQL. Motia queues only carry work signals, and the cron dispatcher re-derives due work from the database, so a lost queue message delays a post but never loses or duplicates one.
- **Accepted risk:** this combination has been frozen since March 2026, and iii has since moved to a different architecture. Steps stay thin adapters over `services/`, so a later move (to a newer Motia, or to iii workers directly) only touches `steps/`.

---

## ADR-010: Engine Constraints Found End-to-End, and How the Design Absorbs Them (2026-12-09)

Running the full stack (iii 0.9.0, Motia 1.0.4-rc.1, both workers, PostgreSQL) end to end showed two behaviours that unit tests cannot see.

1. **Steps cannot set response headers.** The engine silently drops the `headers` a step returns, whether as an object or as `"Name: value"` strings. The SDK's streaming `response.headers()` path fails with a WebSocket 404 and crashes the Node worker. A `Set-Cookie` from the API therefore never reaches a browser.
   - **Decision:** the API authenticates with `Authorization: Bearer <session token>`. Login returns the token in the response body. The Next.js server (the BFF from ADR-004) is the only API client. It keeps the token in its own `HttpOnly; Secure; SameSite=Lax` cookie and forwards it on each call, so browser JavaScript never sees it. The API ignores cookies entirely.
   - **Consequences:** CSRF protection moves to the BFF, where cookies live. The API keeps its JSON and `Origin` checks as defence in depth. The API should stay on loopback or a private network, as `API_HOST` already defaults.
   - **Supersedes:** this replaces the API-set cookie introduced with the auth endpoints. Tokens are still stored only as SHA-256 hashes, and logout still revokes the session server-side.
2. **Queues are competing consumers.** When several steps subscribe to one topic, each message goes to only one of them. Two generation steps on `content.generate` produced only one draft.
   - **Decision:** work that must happen once per platform uses one topic per platform (`content.generate.linkedin`, `content.generate.x`). `contracts/topics.json` records the topics and states the rule, and tests in both languages check against it.
   - **Side benefit:** each platform retries independently.

Both constraints belong to the pinned engine. If a later engine upgrade lifts them (see the ADR-009 accepted risk), only `services/ts/http` and the topic map change.
