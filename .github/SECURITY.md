# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub's private vulnerability reporting](https://github.com/AbdouSalamSisawo/social-media-content-automation/security/advisories/new), not in a public issue. Include the steps to reproduce and the version or commit you tested. You can expect a first reply within a week.

Only the latest commit on `main` is supported.

## Security model

The studio is built for one owner running it on their own machine or server.

- **The API listens on loopback only** (`127.0.0.1:3111`). The Next.js studio is its only client and the only part meant to face a network.
- **Sessions.** The studio keeps the session token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` and `__Host-` prefixed in production) and sends it to the API as a bearer token. The browser's JavaScript never sees it. The database stores only a SHA-256 hash of each token, and sessions expire and can be revoked.
- **Passwords** are hashed with scrypt and a per-user salt. Sign-in compares in constant time and does the same work for unknown accounts.
- **Requests that change data** must be `application/json` from the studio's own origin, which blocks cross-site form posts.
- **Stored secrets** such as third-party tokens are encrypted with AES-256-GCM under `TOKEN_ENCRYPTION_KEY`, which production requires.
- **Uploads** are identified by their bytes, not by their names or declared types. Originals are write-once, and the studio serves images with `nosniff` and a sandboxing Content Security Policy.
- **Workspaces** are isolated in the schema itself: composite foreign keys stop a row from pointing at another workspace's data.

## Known limitation: the engine's worker port

The pinned iii engine (0.9.0) binds its worker port, **49134**, on all interfaces, and has no worker authentication. Anyone who can reach that port can register a worker.

- On Windows, allow `iii.exe` through the firewall on **private networks only**.
- On a server or in a container, never publish port 49134. Keep it behind a host firewall.
- `compose.yaml` publishes only Caddy's ports 80 and 443; the database and the engine stay on private container networks. With systemd, the firewall in [docs/deployment.md](../docs/deployment.md) does the same job.

This is tracked in [docs/decisions.md](../docs/decisions.md) (ADR-009) and goes away when the engine can be upgraded.

## Secrets in the repository

`.env` is ignored by git. `.env.example` documents every variable without real values. If a secret is committed by mistake, rotate it first, then remove it from history.
