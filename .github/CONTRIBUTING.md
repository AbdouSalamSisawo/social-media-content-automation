# Contributing

Thanks for taking the time to improve the studio. This guide covers the local setup, how the code is laid out, and what a change needs before it is merged.

## Local setup

You need Node.js 22.5 or newer and Python 3.10 or newer. PostgreSQL is optional: `npm run db:local` runs one for you.

```bash
npm run setup              # Node packages, the Python virtualenv and the pinned iii engine
npm run db:local           # in its own terminal: PostgreSQL on 127.0.0.1:5433
cp .env.example .env       # set DATABASE_URL and ADMIN_EMAIL
npm run db:migrate
npm run auth:seed
npm run dev                # http://127.0.0.1:3001
```

## Where code goes

| Change | Location |
| --- | --- |
| A page, form or Server Action in the studio | `apps/web/` |
| An HTTP endpoint or a queue consumer | a thin step in `steps/<area>/` that calls a service |
| Business rules, validation, database access | `services/ts/` or `services/py/` |
| A queue topic or its message shape | `contracts/topics.json`, `services/ts/contracts.ts` and `services/py/contracts.py` together |
| A schema change | a new numbered file in `db/migrations/` |
| A decision with lasting consequences | a new ADR in `docs/decisions.md` |

Steps stay thin: they check the session and CSRF, call one service function, and return its result. Services return `{ status, body }` and are tested directly against PostgreSQL.

## Rules the code relies on

- **Tenant isolation.** Every query is scoped by `workspace_id`, and new tables reference other tables through composite `(workspace_id, id)` foreign keys.
- **Queue messages carry ids only.** Content is read from PostgreSQL, and a consumer claims its row before doing work, so a message delivered twice does nothing the second time.
- **Nothing is published without approval.** Code that sends content to an external service runs after an explicit approval, never on generation.
- **The engine is pinned.** Motia `1.0.4-rc.1` with iii `0.9.0` (ADR-009). Do not upgrade either without repeating the checks in that ADR.

## Before opening a pull request

```bash
npm run typecheck
npm test                   # TypeScript and Python suites, each with a throwaway PostgreSQL
npm run build:web          # when the studio changed
```

CI runs the same commands on every pull request.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `feat(web): ...`, `fix(api): ...`, `docs: ...`, `test: ...`, `chore: ...`, `refactor: ...`. Keep each commit to one logical change, with a body that says why.
