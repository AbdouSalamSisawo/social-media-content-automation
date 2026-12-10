# Social Media Content Studio

A private, single-user studio that turns source material (web pages, notes, PDFs and YouTube videos) into social media drafts for LinkedIn and X. Drafts are written only from what the source says. Nothing is posted until you approve it.

The backend runs on [Motia](https://www.npmjs.com/package/motia) 1.0 (on the iii engine), with TypeScript steps for the API and Python steps for ingestion and AI generation. A Next.js app is the studio UI and the API's only client.

> Status: Phase 2 (content ingestion and campaign library) is in progress. See [IMPLEMENTATION_PLAN.md §4](IMPLEMENTATION_PLAN.md#4-progress-and-next-actions-2026-12-10) for what is done and what comes next.

## What works today

- **Sign-in** for the workspace owner. Registration is disabled; the owner is created from the command line.
- **Campaigns**: create, filter, edit, archive and delete campaigns, and file sources and drafts under them.
- **Sources**:
  - Web pages, imported with Firecrawl.
  - Pasted text.
  - PDFs with a text layer, extracted with pypdf. The original file is kept.
  - YouTube videos, from their published captions.
- **Source library**: search and filter every source, move it (with its drafts) between campaigns, and retry a failed import or draft.
- **Media library**: upload JPEG, PNG and WebP images with alt text, file them under campaigns, reorder, archive and delete them. Files are checked by their bytes, not their names, and the same image is never stored twice.
- **Drafts**: one LinkedIn post and/or one X thread per source, generated with OpenAI or a local Ollama model.
- **Review**: edit drafts in place (X threads post by post), then approve, reject or reopen them. Choose the images to post with each draft from the media library. Approval is blocked while a post is over the platform's length limit, and an edit made from an outdated copy is refused rather than overwriting newer text.
- **Typefully**: an approved draft, with its images and alt text, is saved as an unscheduled Typefully draft. Approving it again after an edit updates that same draft. Nothing is scheduled or posted.
- **Overview**: counts, recent sources, workflow activity, and which integrations are configured.

Not built yet: the image and video studio, native publishing to LinkedIn, X, Facebook and Instagram, scheduling, and analytics.

## How it fits together

```
Browser ──► Next.js studio (apps/web, port 3001)
              │  Server Actions; session token kept in an HttpOnly cookie
              ▼
            Motia API on the iii engine (port 3111, loopback only)
              │  TypeScript steps: auth, campaigns, content, system
              │  queues (IDs only) ──► Python steps: import, generate
              ▼
            PostgreSQL (system of record)    Media storage (local disk or R2/S3)
```

- The browser never sees the API or the session token. The Next.js server holds the token and calls the API with `Authorization: Bearer`. The pinned engine cannot set cookies; [ADR-010](TECHNOLOGY_DECISIONS.md) explains why.
- Every domain table carries `workspace_id`, and composite foreign keys stop a row from referencing another workspace's data at the database level.
- Queue messages carry IDs only. Work is claimed in PostgreSQL before it starts, so a message delivered twice does not create a second draft or spend AI credits twice.

## Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.5 or newer | Developed on 24.x |
| Python | 3.10 or newer | Developed on 3.12 |
| PostgreSQL | 15 or newer | `npm run db:local` runs one in `data/postgres/` with nothing to install, or use a free [Neon](https://neon.tech) branch |
| iii engine | 0.9.0 (pinned) | Installed by `npm run setup:iii`; do not upgrade it (see [ADR-009](TECHNOLOGY_DECISIONS.md)) |

Optional, per feature: an OpenAI API key or a local [Ollama](https://ollama.com) (AI drafts), a Firecrawl API key (web pages), a Typefully API key (drafts in Typefully), and Cloudflare R2 or S3 credentials (production media storage).

## Setup

```bash
npm run setup              # npm install, Python venv + requirements, iii engine
npm run db:local           # optional, in its own terminal: local PostgreSQL on port 5433
cp .env.example .env       # then set at least DATABASE_URL and ADMIN_EMAIL
npm run db:test            # checks the database connection and version
npm run db:migrate         # creates the schema
npm run auth:seed          # creates the owner account (prompts for a password)
npm run dev                # engine, workers and studio
```

Open http://127.0.0.1:3001 and sign in. `Ctrl+C` stops everything; if a run was killed abruptly, `npm run stop` cleans up processes that are still running.

On Windows, allow `iii.exe` through the firewall only on private networks: the pinned engine binds its worker port (49134) on all interfaces and has no worker authentication.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the iii engine (which starts the Node and Python workers) and the studio. `-- --api-only` skips the studio |
| `npm run stop` | Stops a dev stack left running |
| `npm test` | TypeScript and Python test suites |
| `npm run test:ts` / `npm run test:py` | One suite. Extra arguments go to vitest / pytest |
| `npm run typecheck` | `tsc` for the backend and the studio |
| `npm run build:web` | Production build of the studio |
| `npm run db:local` | Runs a persistent local PostgreSQL 17 on 127.0.0.1:5433 and prints its `DATABASE_URL` |
| `npm run db:migrate` | Applies new files in `migrations/` |
| `npm run auth:reset-password -- <email>` | Sets a new password and signs out every session |

The tests start a throwaway PostgreSQL ([embedded-postgres](https://www.npmjs.com/package/embedded-postgres)), so they need neither Docker nor a database of your own. Set `TEST_DATABASE_URL` to use an existing server instead.

## Project layout

```
apps/web/            Next.js studio: pages, Server Actions, the API client (BFF)
steps/               Motia steps: thin adapters that call services/
  auth/  campaigns/  content/  drafts/  system/
services/ts/         TypeScript services: auth, campaigns, sources, draft review, storage, Typefully
services/py/         Python services: import (Firecrawl, PDF, YouTube), AI generation
contracts/           Queue topics shared by both languages (tests check both sides)
migrations/          PostgreSQL schema, applied in order
prompts/             Generation prompts
scripts/             Setup, dev stack, migrations and account commands
tests/ts/  tests/py/ Test suites
```

## Configuration

Everything is set in `.env`, which [.env.example](.env.example) documents. Secrets stay on the server, and the studio defines no `NEXT_PUBLIC_` variables. In production, `STORAGE_PROVIDER=local` is refused and `TOKEN_ENCRYPTION_KEY` is required.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): target design, platform constraints, and the defect log from the re-audit.
- [TECHNOLOGY_DECISIONS.md](TECHNOLOGY_DECISIONS.md): ADRs, including the Motia/iii version pin and engine constraints.
- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): phased roadmap, risk register, progress and next actions.

This project started from the Motia content-creation example (Firecrawl → Ollama → Typefully) and has since been rebuilt around a database-backed, multi-source workflow.
