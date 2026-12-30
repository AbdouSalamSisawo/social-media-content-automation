# Implementation Plan & Risk Register

> **Document Status:** In progress. Phase 1 began after the ADR-009 approval on 2026-12-09. Progress and next actions are in [§4](#4-progress-and-next-actions-2026-12-10).

---

## 1. Phased Implementation Roadmap

Each phase is structured around discrete, testable engineering milestones with dedicated Git commits.

### Phase 0: Source Inspection & Architecture *(Current Phase)*
- Inspect existing repository and reference `motia-content-creation` source code.
- Audit discrepancies, local Windows toolchain, and external API requirements.
- Deliver the architecture, technology decisions and implementation plan (now `docs/architecture.md`, `docs/decisions.md` and `docs/roadmap.md`).
- **Gate:** User review and approval of major technology & integration decisions.

### Phase 1: Core Foundation & Bug Fixes
1. Fix existing repository defects (Windows scripts in `package.json`, `openai` in `requirements.txt`, lazy config validation, shared Python/TS event schemas, remove `@akshay_pachaar` prompt leakage).
2. Establish monorepo/workspace structure (`apps/web`, `steps/`, `services/`, `contracts/`, `db/migrations/`, `tests/`).
3. Configure PostgreSQL schema + migrations (users, workspaces, sessions, audit logs, campaigns, materials, media assets, drafts, schedules, social accounts, analytics, AI usage).
4. Implement `MediaStorageProvider` (Cloudflare R2 + local dev adapter) and `AuthService` (single-user login, Argon2id/bcrypt, HttpOnly session cookies, registration disabled by default, backend route guards).
5. Bootstrap Next.js App Router Studio shell with custom design system tokens, responsive navigation, and health/workflow status dashboard.
6. Set up structured logging, error taxonomy, and initial unit/smoke test suite (`pytest` + `vitest`).

### Phase 2: Content Ingestion & Campaign Library
1. Build Campaign & Standalone Content CRUD APIs and UI (search, filter, status, category, dates).
2. Upgrade Firecrawl URL ingestion step with retries, metadata extraction, image extraction, and error diagnostics.
3. Implement Text / Notes ingestion and PDF ingestion (`pypdf` / `pdfplumber` + OCR fallback for scanned PDFs).
4. Implement YouTube URL ingestion (legitimate metadata + transcript retrieval with graceful unavailable-transcript fallback).
5. Implement Image upload pipeline (JPEG/PNG/WebP magic-byte validation, R2 upload, immutable originals, Media Library UI with reorder/replace/delete).

### Phase 3: AI Orchestration, Brand Voice & Grounded Generation
1. Build Model Capability Registry & Task-Based AI Router (OpenAI + optional Ollama with privacy-safe fallback rules).
2. Implement AI Usage & Cost tracker (actual OpenAI token usage vs estimated cost, Ollama activity, configurable budget alerts).
3. Build Brand Voice Profile CRUD + approved-post learning curation (explicit user approval required before adding to few-shot style bank).
4. Implement Factual Grounding & Claim Verification layer (links claims to source materials, flags unsupported assertions, prompts user for missing facts).
5. Implement Modes A (Single Post), B (Multiple Variations), and C (Full Multi-Day Campaign) across LinkedIn, X, Facebook, and Instagram, plus Context-Preserving Multilingual Localization.

### Phase 4: Visual & Video Content Studio
1. Integrate Vision AI image understanding (scene/object/OCR extraction, caption suggestions, carousel ordering, user correction controls).
2. Build image optimization pipeline (crop, resize, compress, platform aspect ratios, thumbnails) preserving originals.
3. Integrate AI visual generation (`gpt-image-1`) with explicit `is_ai_generated` provenance labeling.
4. Build interactive Visual Editor (canvas layers, text positioning, brand templates, reusable styles, multi-slide Carousel Builder & exporter).
5. Build Video Studio (upload, metadata via `ffprobe`, Whisper transcription, subtitle `.srt`/editor, AI highlight detection, async FFmpeg trimming, clipping, aspect-ratio conversion, and thumbnail export with live progress in UI).

### Phase 5: Publishing Engine, OAuth & Scheduling Calendar
1. Upgrade Typefully connector to API v2 (`/v2/drafts`, `social_set_id`, status sync).
2. Implement OAuth 2.0 encrypted token storage (AES-256-GCM) and modular native connectors for **LinkedIn**, **X API v2**, **Instagram Graph API**, and **Facebook Pages Graph API**.
3. Build Account Capability Detection engine (distinguishing supported direct publish, required account upgrade, missing scope, expired token, and manual fallback).
4. Implement Hybrid Approval (`Generate → Review → Edit → Approve → Schedule → Publish`) and explicit Rule-Based Autopilot with global emergency pause.
5. Build Scheduling Calendar (`Asia/Kuala_Lumpur` default), drag-and-drop rescheduling, hybrid min/max weekly frequency planner, AI schedule recommendations, Motia cron dispatcher, idempotency keys, and retry/dead-letter handling.

### Phase 6: Analytics & AI Insights
1. Implement periodic platform metrics sync honoring per-platform API permissions and explicitly distinguishing `0`, `unavailable`, `pending`, `failed`, and `unsupported`.
2. Build Analytics Dashboard (overview, platform comparisons, campaign & post drill-downs, engagement trends).
3. Build AI Performance Insights generator clearly separating measured data from non-deterministic recommendations.

### Phase 7: Hardening, Testing & Cloud Deployment
1. Complete unit, integration (mocked + sandbox APIs), end-to-end Motia workflow tests, and Playwright UI tests.
2. Security audit (OWASP checks, upload fuzzing, token encryption verification, rate limiting, webhook HMAC verification).
3. Accessibility & responsive UI audit.
4. Containerize Motia + Python + FFmpeg (`Dockerfile`), configure cloud deployment + DB backup/restore runbook, and finalize all 13 documentation files in Section 29.

---

## 2. Risk Register & External API Dependencies

| Risk | Severity | Impact | Mitigation |
| --- | --- | --- | --- |
| **X (Twitter) API Pay-Per-Use Costs** | High | Free write tier phased out; direct X API requires funded developer credits ($0.015/post, $0.20/link post). | Support Typefully v2 as primary/low-friction path for X drafts & scheduling, alongside optional native X API v2 connector and manual fallback. |
| **LinkedIn `w_member_social` Limitations** | High | Self-serve scope is **write-only** (no personal post analytics) and tokens expire every **60 days**; Company Pages require restricted Community Management API review. | Capability detector surfaces token expiry countdown & reconnect prompts; clearly mark personal LinkedIn analytics as `unsupported_by_api` unless Community Management access is approved. |
| **Meta App Review & PPA / Public Media URLs** | High | External SaaS users require Meta Business Verification + App Review; Instagram requires Business/Creator account and **publicly reachable media URLs**; Page Publishing Authorization (PPA) can block posting silently. | Operate in Meta Development Mode for single-user initial launch; host media via Cloudflare R2 signed/public URLs; guide users through IG Professional switch and preemptive PPA checks. |
| **Local Hardware Limits (8 GB RAM, i5 8th Gen)** | Medium | Running large Ollama models (`deepseek-r1:7b+`) locally causes swapping/OOMs or timeouts. | Default to OpenAI cloud routing; restrict optional local Ollama models to small quantizations (`1.5B–3B`) with pre-flight memory/health checks. |
| **Windows Dev Environment Differences** | Medium | Reference repo uses Unix shell syntax (`python3`, `source`, `rm -rf`) and lacks `ffmpeg` locally. | Replace with cross-platform Node/PowerShell scripts, document `winget` installation for `ffmpeg`, and test all Motia Python/TS flows directly on Windows. |
| **Firecrawl / YouTube Rate Limits & Blocks** | Medium | Paywalled articles, bot-protected sites, or videos without transcripts fail extraction. | Graceful error taxonomy, retries with backoff, and seamless fallback to user-pasted text/PDFs without breaking campaign workflows. |
| **Long-Running Video / FFmpeg Jobs** | Medium | Video transcoding and Whisper transcription exceed HTTP request timeouts. | Execute strictly inside asynchronous Motia event steps with persistent job progress persisted to DB and streamed to the UI. |

---

## 3. Re-Audit Additions (2026-12-09)

### New Phase 1 entry criteria
1. Install the toolchain on this machine: Node.js 22 LTS, Python 3.12, and later FFmpeg. None of them is installed.
2. Resolve ADR-009 (Motia version) and the ADR-002 addendum (one SQL dialect).
3. Run a Motia spike: one Python step and one TypeScript step, connected by a queue, running on Windows.
4. Get `npm run typecheck`, `npm test` and `npm run test:py` passing on the existing code before adding features. They have never run.

### Additional risks

| Risk | Severity | Impact | Mitigation |
| --- | --- | --- | --- |
| **Motia upstream moved to iii; npm package quiet since 2026-03** | High | The framework the charter requires may change again or stop receiving fixes. | Keep steps as thin adapters over `services/`, run the spike before committing to a version, and record the fallback rule in ADR-009. |
| **Earlier Phase 1 code was never executed** | High | More defects like `acec401` are likely. | Make tests and a type-check pass on the existing code the first Phase 1 milestone. |
| **Typefully v2 contract mismatch** | Medium | Every Typefully draft request would fail. | Rewrite against `/v2/social-sets/{id}/drafts` with `platforms`, with tests against recorded fixtures. |

---

## 4. Progress and Next Actions (2026-12-10)

### Where each phase stands

| Phase | Item | Status |
| --- | --- | --- |
| 1 | 1.1 Repository defects | Done. See the defect log in ARCHITECTURE §10.3 |
| 1 | 1.2 Workspace structure | Done |
| 1 | 1.3 PostgreSQL schema and migrations | Done. Tenant isolation is enforced by composite foreign keys |
| 1 | 1.4 Storage provider and auth | Done. Local and R2/S3 storage with byte-level type checks and write-once originals; owner sign-in with bearer sessions held by the BFF |
| 1 | 1.5 Studio shell | Done |
| 1 | 1.6 Logging, errors, tests | Mostly done: safe 500s with error ids, an import failure taxonomy, and 147 TS and 51 Python tests. Structured log levels are not wired to `LOG_LEVEL` yet |
| 2 | 2.1 Campaign and content library | Done: campaigns, and a source library with search, filters, pages, moves between campaigns and retry |
| 2 | 2.2 URL ingestion | Done: Firecrawl v2 with retryable and permanent errors, kept metadata. Image extraction is not done |
| 2 | 2.3 Text and PDF ingestion | Done for text and PDFs with a text layer. OCR for scanned PDFs is open |
| 2 | 2.4 YouTube ingestion | Done from published captions. Videos without captions fail clearly; transcribing their audio (Whisper) is open |
| 2 | 2.5 Image uploads and media library | Done: JPEG/PNG/WebP uploads checked by their bytes, dimensions read from the headers, duplicates found by SHA-256, write-once originals, and a Media page with alt text, campaigns, reorder, archive and delete. Replacing an image in place is not done; upload a new one instead |
| 5 | 5.4 Hybrid approval (review half) | Done early: edit, approve, reject and reopen drafts with revision checks, and choose each draft's images. Approval sends the draft and its images to Typefully as an unscheduled draft, updating the same one on later approvals. Autopilot is not started |
| 7 | 7.4 Containers, deployment and backups | Done early (2026-12-31): one Docker image (pinned engine, both workers, the built studio), `compose.yaml` with PostgreSQL and Caddy for HTTPS, a systemd unit, `npm start` with a preflight check and a health watchdog, backup and restore scripts, a runbook in [deployment.md](deployment.md), and a CI job that smoke-tests the production stack. FFmpeg is left out until video features exist |
| 3–7 | | Otherwise not started, apart from the AI usage log and idempotent draft generation already in place |

### Next actions, in order

Done today from the earlier list: draft review (was 1), the source library (was 2), retrying a failed import or draft (was 4), image uploads with the media library (2.5), attaching images to drafts, and sending drafts to Typefully on approval.

1. **A "Send to Typefully again" button** for a failed sync. Today the way to retry is to withdraw the approval and approve again. Check against a real Typefully account too: the media upload flow is built from the v2 docs and tested against a fake.
2. **OCR fallback for scanned PDFs (rest of 2.3)** and **Whisper for videos without captions (rest of 2.4)**. Both are slow and cost money, so both need the AI usage log and an explicit opt-in.
3. **Phase 3 start: Brand Voice profiles** (CRUD plus "use this approved post as a style example"), fed into the generation prompts.
4. **Wire `LOG_LEVEL`** into a small structured logger shared by the scripts and services (rest of 1.6).

### Verified on 2026-12-10

- `npm run typecheck` and `npm run build:web` pass.
- `npm test`: 147 TypeScript and 51 Python tests pass.
- End to end on the pinned engine (iii 0.9.0, Motia 1.0.4-rc.1, PostgreSQL 17): sign-in; campaign create, list with filters, update, delete; a 24 MB PDF accepted as base64 JSON and imported by the Python worker; a YouTube playlist link refused; the source list with filters, moving a source between campaigns, draft edit and approval (including a stale-revision 409), and a retry that queued only the missing LinkedIn draft, which the Python worker then picked up; image upload (PNG, WebP, JPEG with EXIF), duplicate detection, a non-image refused, reorder, archive and delete, and the studio's image route returning the exact bytes with a CSP, a 304 on its ETag and a 404 once deleted; images attached to drafts (platform limits, stale revisions, the delete guard, archived images kept) and shown on the source page; and approval queuing the Typefully sync through the engine. AI generation itself was not part of these runs because no AI provider was configured; the worker reported that clearly.

