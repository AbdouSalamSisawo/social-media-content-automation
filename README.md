<div align="center">

<img src="docs/images/banner.svg" alt="Social Media Content Studio: sources in, grounded LinkedIn and X drafts out, nothing posts until you approve it" width="100%">

<br>

[![CI](https://github.com/AbdouSalamSisawo/social-media-content-automation/actions/workflows/ci.yml/badge.svg)](https://github.com/AbdouSalamSisawo/social-media-content-automation/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-339933?logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![Motia](https://img.shields.io/badge/Motia-1.0%20on%20iii-4F46E5)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-4169E1?logo=postgresql&logoColor=white)
[![Conventional Commits](https://img.shields.io/badge/commits-conventional-FE5196?logo=conventionalcommits&logoColor=white)](https://www.conventionalcommits.org)

**A review-first studio that turns web pages, notes, PDFs and YouTube videos into LinkedIn posts and X threads.**<br>
Drafts are written only from what the source says, and nothing leaves the studio until you approve it.

[Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Quick start](#quick-start) · [Deploy](#deployment) · [API](#api-reference) · [Docs](#documentation)

</div>

---

## Why this exists

Most AI posting tools write something plausible and publish it. This studio takes the opposite position:

- **Grounded.** Each draft is generated from one source you chose, and the prompts forbid statistics, quotes or claims that the source does not contain.
- **Review-first.** Every draft waits for you. You edit it, attach images and approve it. Only then is it sent to Typefully, as an unscheduled draft.
- **Safe to run twice.** Queue messages carry ids only, and every job claims its row in PostgreSQL first, so a redelivered message never writes a second draft or spends AI credits twice.

## Features

| Area | What you can do |
| --- | --- |
| **Sources** | Import a web page (Firecrawl), paste text, upload a PDF with a text layer (pypdf, original kept), or link a YouTube video (published captions). |
| **Campaigns** | Group sources and drafts around a launch, event or theme, with dates, objectives, target platforms and a status. |
| **Source library** | Search and filter every source, move one with its drafts to another campaign, and retry a failed import or draft. |
| **Drafts** | One LinkedIn post and one X thread per source, written by OpenAI or a local Ollama model. |
| **Review** | Edit in place (X threads post by post), approve, reject or reopen. Approval is blocked while a post is over the platform's length limit, and an edit made from an outdated copy is refused instead of overwriting newer text. |
| **Media library** | Upload JPEG, PNG and WebP images with alt text. Type and size are read from the bytes, and the same image is never stored twice. Reorder, archive and delete them. |
| **Images on posts** | Choose up to 4 images for an X thread or 20 for a LinkedIn post. Images without alt text are flagged. |
| **Typefully** | An approved draft, with its images and alt text, becomes an unscheduled Typefully draft. Approving it again after an edit updates the same draft. |
| **Overview** | Counts, recent sources, workflow activity, and which integrations are configured. |
| **Landing page** | A public page at `/` that explains the studio with real screenshots, and sends visitors to sign-in. Signed-in owners go straight to `/overview`. |

## Screenshots

<img src="docs/images/screenshots/landing.webp" alt="The public landing page: the headline, Get started and See how it works, and the studio overview in a browser frame">

<sub>The public landing page at <code>/</code>. The workspace lives at <code>/overview</code> and behind sign-in.</sub>

<table>
  <tr>
    <td width="50%"><img src="docs/images/screenshots/overview.webp" alt="Overview: KPI cards, the review queue, recent sources and studio setup"></td>
    <td width="50%"><img src="docs/images/screenshots/create.webp" alt="Create: start from a link, pasted text, a PDF or a YouTube video"></td>
  </tr>
  <tr>
    <td align="center"><b>Overview</b>: what is waiting and what the studio has done</td>
    <td align="center"><b>Create</b>: four kinds of source, two platforms</td>
  </tr>
  <tr>
    <td><img src="docs/images/screenshots/campaigns.webp" alt="Campaigns list with status, dates, platforms and counts"></td>
    <td><img src="docs/images/screenshots/media.webp" alt="Media library with alt text, campaigns and the upload form"></td>
  </tr>
  <tr>
    <td align="center"><b>Campaigns</b>: status, dates, platforms and counts</td>
    <td align="center"><b>Media library</b>: alt text travels with each image</td>
  </tr>
</table>

<details>
<summary><b>Draft review</b>: a full source page with a LinkedIn post and an X thread</summary>
<br>
<img src="docs/images/screenshots/review.webp" alt="Draft review: an approved LinkedIn draft synced to Typefully and an X thread shown as post cards with length counters">
</details>

<details>
<summary>More screens: sources, a campaign, sign-in</summary>
<br>
<img src="docs/images/screenshots/sources.webp" alt="Source library with filters">
<img src="docs/images/screenshots/campaign.webp" alt="Campaign detail with its sources and drafts">
<img src="docs/images/screenshots/login.webp" alt="Sign-in page">
</details>

<sub>Screenshots show sample data from a demo database.</sub>

## Architecture

<img src="docs/images/architecture.svg" alt="System architecture: browser, Next.js studio, Motia API on the iii engine, queues, Python and TypeScript workers, PostgreSQL, media storage and external services" width="100%">

- **The browser talks only to the Next.js server.** That server keeps the session token in an `HttpOnly` cookie and calls the API with `Authorization: Bearer`. The pinned engine cannot set cookies or send binary responses, so the studio also serves stored images itself after checking the session ([ADR-010](docs/decisions.md)).
- **The API is a set of thin Motia steps** on the iii engine, listening on loopback only. Each step checks the session and CSRF rules, calls one service function, and returns its result.
- **Slow work runs on queues.** Python workers import sources and write drafts. A TypeScript worker sends approved drafts to Typefully. Each platform has its own topic, because iii delivers a message to exactly one consumer.
- **PostgreSQL is the system of record.** Every domain table carries `workspace_id`, and composite `(workspace_id, id)` foreign keys stop a row from referencing another workspace's data.

### How a source becomes a post

```mermaid
sequenceDiagram
    autonumber
    actor Owner
    participant Studio as Studio (Next.js)
    participant API as API (Motia steps)
    participant DB as PostgreSQL
    participant Q as Queues
    participant Py as Python workers
    participant Sync as TypefullyDraftSync
    participant TF as Typefully

    Owner->>Studio: Add a link, text, PDF or video
    Studio->>API: POST /api/content/generate
    API->>DB: Save the material (pending)
    API->>Q: content.material.ingest
    Q->>Py: ImportMaterial
    Py->>DB: Save the extracted text (ready)
    Py->>Q: content.generate.linkedin and .x
    Q->>Py: Write drafts from the source text only
    Py->>DB: Save drafts (awaiting approval)
    Owner->>Studio: Edit, attach images, approve
    Studio->>API: PATCH /api/drafts/:id
    API->>DB: Approve at revision n
    API->>Q: content.draft.approved
    Q->>Sync: Claim the draft at revision n
    Sync->>TF: Upload images, create or update the draft
    Sync->>DB: Record the Typefully draft id
```

Pasted text skips the import step and goes straight to generation.

### Draft review states

```mermaid
stateDiagram-v2
    direction LR
    [*] --> AwaitingApproval: generated
    AwaitingApproval --> AwaitingApproval: edit text or images
    AwaitingApproval --> Approved: approve (no length warnings)
    AwaitingApproval --> Rejected: reject
    Approved --> AwaitingApproval: edit, or withdraw approval
    Rejected --> AwaitingApproval: reopen
    Approved --> Typefully: on approval
    Typefully: Unscheduled Typefully draft
```

Every action names the revision the reviewer was looking at. If the draft has changed since, the action is refused with `409 Conflict`.

### Data model (core tables)

```mermaid
erDiagram
    WORKSPACES ||--o{ CAMPAIGNS : has
    WORKSPACES ||--o{ MATERIALS : has
    WORKSPACES ||--o{ MEDIA_ASSETS : has
    CAMPAIGNS |o--o{ MATERIALS : groups
    CAMPAIGNS |o--o{ DRAFTS : groups
    MATERIALS |o--o{ DRAFTS : "is the source of"
    DRAFTS }o--o{ MEDIA_ASSETS : "posts with"

    MATERIALS {
        text id PK
        text source_type "url, text, pdf, youtube"
        text status "pending, processing, ready, failed"
        text extracted_text
    }
    DRAFTS {
        text id PK
        text platform "linkedin, x"
        text approval_status
        int revision
        jsonb thread
        jsonb media_asset_ids
        jsonb provider_refs "Typefully state"
    }
    MEDIA_ASSETS {
        text id PK
        text sha256
        text alt_text
        text storage_key
    }
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Studio | [Next.js](https://nextjs.org) 16 (App Router, Server Actions), React 19, Tailwind CSS 4 |
| API and workflows | [Motia](https://www.npmjs.com/package/motia) 1.0 on the [iii engine](https://github.com/iii-hq/iii) 0.9, TypeScript, [Zod](https://zod.dev) 4 |
| Workers | Python 3.12, Pydantic 2, psycopg 3, pypdf, youtube-transcript-api |
| AI | OpenAI, or a local [Ollama](https://ollama.com) model |
| Data | PostgreSQL 15+ (local, [Neon](https://neon.tech) or any managed server) |
| Storage | Local disk, Cloudflare R2 or S3 (AWS SDK v3) |
| Integrations | [Firecrawl](https://firecrawl.dev), YouTube captions, [Typefully](https://typefully.com) API v2 |
| Quality | Vitest, pytest, `tsc`, GitHub Actions, embedded-postgres for throwaway test databases |

## Quick start

### Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.5 or newer | Developed on 24 (see `.nvmrc`) |
| Python | 3.10 or newer | Developed on 3.12 (see `.python-version`) |
| PostgreSQL | 15 or newer, UTF-8 | Optional: `npm run db:local` runs one with nothing to install |
| iii engine | 0.9.0, pinned | Installed by `npm run setup`. Do not upgrade it ([ADR-009](docs/decisions.md)) |

### Install and run

```bash
git clone https://github.com/AbdouSalamSisawo/social-media-content-automation.git
cd social-media-content-automation

npm run setup              # Node packages, Python virtualenv, the pinned iii engine
npm run db:local           # in its own terminal: PostgreSQL on 127.0.0.1:5433
cp .env.example .env       # set DATABASE_URL and ADMIN_EMAIL at least
npm run db:test            # checks the connection, version and encoding
npm run db:migrate         # creates the schema
npm run auth:seed          # creates the owner account (prompts for a password)
npm run dev                # engine, workers and studio
```

Open **<http://127.0.0.1:3001>** for the landing page, then **Sign in** to reach the workspace at `/overview`. `Ctrl+C` stops everything; `npm run stop` cleans up after an interrupted run.

> [!IMPORTANT]
> On Windows, allow `iii.exe` through the firewall on **private networks only**. The pinned engine binds its worker port (49134) on all interfaces and has no worker authentication. See [SECURITY.md](.github/SECURITY.md).

### Configuration

Everything is set in `.env`; [`.env.example`](.env.example) documents every variable. Secrets stay on the server, and the studio defines no `NEXT_PUBLIC_` variables.

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL`, `ADMIN_EMAIL` | Always |
| `OPENAI_API_KEY`, or `OLLAMA_BASE_URL` and `OLLAMA_MODEL` | Writing drafts |
| `FIRECRAWL_API_KEY` | Importing web pages |
| `TYPEFULLY_API_KEY`, `TYPEFULLY_SOCIAL_SET_ID` | Sending approved drafts to Typefully |
| `STORAGE_PROVIDER` with the `R2_*` or `S3_*` settings | Media storage other than local disk |
| `TOKEN_ENCRYPTION_KEY` | Production (required there) |

In production, `STORAGE_PROVIDER=local` is refused.

## Deployment

The studio runs on one Linux server behind HTTPS. `docker compose up -d --build` starts PostgreSQL, the studio and Caddy, which gets the certificate for your domain. Only ports 80 and 443 are published.

```bash
cp .env.production.example .env   # domain, database password, keys, R2/S3 bucket
docker compose up -d --build
docker compose exec app npm run auth:seed
```

Before anything listens, a preflight check refuses to start with an unsafe or incomplete configuration, and pending migrations are applied on start. A watchdog restarts the stack if the API stops answering. To host it for free, see [docs/deploy-free.md](docs/deploy-free.md). [docs/deployment.md](docs/deployment.md) covers Compose and systemd, updates, backups and restore, monitoring and common problems.

## API reference

The iii engine serves every endpoint on `127.0.0.1:3111`. The studio's server calls them with a bearer token. Requests that change data must be `application/json` from the studio's origin.

<details>
<summary><b>All 22 endpoints</b></summary>

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Sign in; returns a session token for the studio's server to keep |
| `POST` | `/api/auth/logout` | Revoke the current session |
| `GET` | `/api/auth/session` | The signed-in user, or `401` |
| `GET` | `/api/campaigns` | List campaigns with counts; filter by status, category and text |
| `POST` | `/api/campaigns` | Create a campaign |
| `GET` | `/api/campaigns/:id` | One campaign with its sources and drafts |
| `PATCH` | `/api/campaigns/:id` | Change fields or status (archive, complete, reactivate) |
| `DELETE` | `/api/campaigns/:id` | Delete a campaign; its sources and drafts are kept, unassigned |
| `POST` | `/api/content/generate` | Start from a link, text, a PDF or a YouTube video |
| `GET` | `/api/materials` | List sources, 25 per page, with filters |
| `GET` | `/api/materials/:id` | A source's progress, drafts and workflow runs |
| `PATCH` | `/api/materials/:id` | Rename a source or move it, with its drafts, to another campaign |
| `POST` | `/api/materials/:id/retry` | Queue a failed import, or the drafts that failed or never arrived |
| `PATCH` | `/api/drafts/:id` | Edit, approve, reject, reopen, or set images, at a named revision |
| `GET` | `/api/media` | List images, filtered by campaign, status and text |
| `POST` | `/api/media` | Upload an image (type and size read from the bytes) |
| `POST` | `/api/media/reorder` | Set the library order |
| `PATCH` | `/api/media/:id` | Change alt text, campaign or archive status |
| `DELETE` | `/api/media/:id` | Delete an image that no draft uses |
| `GET` | `/api/media/:id/content` | A signed URL, or the bytes for local storage |
| `GET` | `/api/dashboard/overview` | Counts, recent items and workflow activity |
| `GET` | `/api/health` | Database connectivity and which integrations are configured |

</details>

## Project structure

```text
.
├── apps/web/              Next.js studio: pages, Server Actions, the API client (BFF), the image route
├── steps/                 Motia steps, thin adapters over services/
│   └── auth/  campaigns/  content/  drafts/  media/  system/
├── services/
│   ├── ts/                TypeScript services: auth, content, storage, integrations, database access
│   └── py/                Python services: import (Firecrawl, PDF, YouTube), generation, prompts/
├── contracts/             Queue topics shared by both languages (both test suites check them)
├── db/migrations/         PostgreSQL schema, applied in order
├── scripts/               Setup, the dev stack, local PostgreSQL, migrations and account commands
├── tests/
│   ├── ts/                Vitest suites: services, steps, contracts, schema
│   └── py/                pytest suites: import, generation, storage, contracts
├── docs/                  Architecture, decisions (ADRs), roadmap, design system, images
├── .github/               CI, Dependabot, issue and PR templates, CONTRIBUTING, SECURITY
└── iii-config.yaml        Engine modules and workers (also marks the repository root)
```

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Engine, Node and Python workers, and the studio. `-- --api-only` skips the studio |
| `npm test` | TypeScript and Python suites, each against a throwaway PostgreSQL |
| `npm run test:ts` / `npm run test:py` | One suite; extra arguments go to Vitest or pytest |
| `npm run typecheck` | `tsc` for the backend and the studio |
| `npm run build:web` | Production build of the studio |
| `npm run build:all` | The API bundle and the studio, for `npm start` |
| `npm start` | The production stack: preflight, engine, workers and the built studio. `-- --migrate` applies migrations first |
| `npm run preflight` | Check the configuration, database encoding and schema before starting |
| `npm run db:local` | A persistent local PostgreSQL 17 on `127.0.0.1:5433` |
| `npm run db:migrate` | Apply new files in `db/migrations/` |
| `npm run auth:reset-password -- <email>` | Set a new password and sign out every session |
| `npm run stop` | Stop a dev stack left running |

The test suites need neither Docker nor a database of your own: they start PostgreSQL with [embedded-postgres](https://www.npmjs.com/package/embedded-postgres). Set `TEST_DATABASE_URL` to use an existing server instead. [CI](.github/workflows/ci.yml) runs the build, the typecheck and both suites on every push and pull request, then builds the Docker image and smoke-tests the production stack through Caddy.

See [CONTRIBUTING.md](.github/CONTRIBUTING.md) for where code goes and the rules it relies on.

## Roadmap

Phases 1 and 2 (the foundation, ingestion and the content library) are done, along with the review half of hybrid approval. Next:

- [ ] A "Send to Typefully again" action for a failed sync
- [ ] OCR for scanned PDFs, and Whisper for videos without captions
- [ ] Brand Voice profiles fed into generation
- [ ] Native publishing, scheduling and analytics

The full plan, with progress and the risk register, is in [docs/roadmap.md](docs/roadmap.md).

## Documentation

| Document | Contents |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | Target design, platform constraints, and the defect log from the re-audit |
| [docs/decisions.md](docs/decisions.md) | Architecture decision records, including the Motia/iii pin and engine constraints |
| [docs/roadmap.md](docs/roadmap.md) | Phased plan, risk register, progress and next actions |
| [docs/deployment.md](docs/deployment.md) | Running it in production: Compose or systemd, HTTPS, backups, updates and monitoring |
| [docs/deploy-free.md](docs/deploy-free.md) | Hosting it for free: Oracle Always Free, a DuckDNS address, Oracle Object Storage and Ollama |
| [docs/design-system.md](docs/design-system.md) | The studio's Lime design system: colour, type, components and the rules behind them |
| [.github/SECURITY.md](.github/SECURITY.md) | Security model and how to report a vulnerability |
| [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) | Local setup, code layout and conventions |

## Acknowledgements

This project began from the [`motia-content-creation`](https://github.com/patchy631/ai-engineering-hub/tree/main/motia-content-creation) example in [patchy631/ai-engineering-hub](https://github.com/patchy631/ai-engineering-hub), a Motia workflow that turned an article into a Twitter thread and a LinkedIn post with Firecrawl, an LLM and Typefully. It has since been rebuilt around a database-backed, review-first workflow with more source types, campaigns, a media library and approval-time publishing.

## License

No license has been chosen yet, so all rights are reserved by the author.
