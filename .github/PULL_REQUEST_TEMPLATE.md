## What and why

<!-- What this changes, and the problem it solves. Link the issue or roadmap step. -->

## How it was verified

- [ ] `npm run typecheck`
- [ ] `npm test` (TypeScript and Python suites)
- [ ] `npm run build:web`, if the studio changed
- [ ] Run end to end with `npm run dev`, if a step, queue or page changed

## Checklist

- [ ] Database changes are a new file in `db/migrations/`; applied migrations are never edited
- [ ] Queue topics changed in `contracts/topics.json` and in both languages
- [ ] No secrets, `.env` files or personal data in the diff
- [ ] Docs updated (`README.md`, `docs/`) where behaviour changed
