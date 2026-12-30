# Deploying the studio

This guide puts the studio on one Linux server with HTTPS. It is written for
the owner, who runs it for themselves. The studio is single-tenant: one
owner account, one server, one instance.

To host it for free on Oracle Cloud's Always Free tier, with a DuckDNS
address and AI writing by Ollama, follow [deploy-free.md](deploy-free.md).

There are two ways to run it:

- **[Docker Compose](#option-a-docker-compose)** (recommended): PostgreSQL, the
  studio and Caddy in containers. Caddy gets and renews the certificate.
- **[systemd](#option-b-systemd-without-docker)**: the same processes installed
  directly on the server.

Either way, the browser only reaches the studio (Next.js) through the reverse
proxy. The API and the iii engine stay private.

```mermaid
flowchart LR
  B[Browser] -- HTTPS 443 --> C[Caddy]
  C -- HTTP 3001 --> W[Studio<br/>Next.js]
  W -- 127.0.0.1:3111 --> E[iii engine<br/>API]
  E --- N[Node worker]
  E --- P[Python worker]
  N & P --> DB[(PostgreSQL)]
  N & P --> S[(R2 / S3 bucket)]
```

## Before you start

| You need | Notes |
| --- | --- |
| A Linux server | 2 vCPU and 2 GB RAM is enough. x86-64 or ARM64 (the engine is pinned for both). Ubuntu 24.04 is assumed below |
| A domain name | An A (and AAAA, if you have IPv6) record for `studio.example.com` pointing at the server |
| An R2 or S3 bucket | Production refuses local disk storage. Cloudflare R2: create a bucket, then an API token with **Object Read & Write** on it |
| API keys | OpenAI, or Ollama (`docker compose --profile ollama`, free), for drafts; Firecrawl for web pages; Typefully for sending drafts. Each is optional; the studio says what is missing |

Open only ports 22, 80 and 443:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw enable
```

> [!IMPORTANT]
> The pinned iii engine (0.9.0) listens on port **49134** on every interface,
> with no authentication ([SECURITY.md](../.github/SECURITY.md)). Compose never
> publishes it. With systemd, the firewall above is what keeps it private, so
> do not skip it.

## Option A: Docker Compose

Install Docker Engine with the Compose plugin
([docs.docker.com/engine/install](https://docs.docker.com/engine/install/)), then:

```bash
sudo mkdir -p /opt/content-studio && sudo chown "$USER" /opt/content-studio
git clone https://github.com/AbdouSalamSisawo/social-media-content-automation.git /opt/content-studio
cd /opt/content-studio

cp .env.production.example .env
chmod 600 .env
nano .env        # fill in every [required] value
```

Generate the two secrets with `openssl rand -hex 24` (database password) and
`openssl rand -hex 32` (`TOKEN_ENCRYPTION_KEY`). Keep a copy of the encryption
key outside the server: without it, stored tokens cannot be read.

Build and start everything, then create the owner account:

```bash
docker compose up -d --build
docker compose exec app npm run auth:seed     # prompts for the password
```

Open `https://studio.example.com` and sign in. The first start takes a minute
or two. Caddy requests the certificate as soon as DNS resolves to the server.

What happens on start:

1. The database is created as UTF-8 on the first run.
2. The studio runs a **preflight** check: production config, an `https://`
   `APP_URL`, the database encoding and the schema. If something is wrong,
   it exits with a list of what to fix (`docker compose logs app`).
3. Pending migrations are applied.
4. The engine, both workers and the studio start.
5. A watchdog restarts the stack if the API stops answering.

## Option B: systemd (without Docker)

Install Node.js 24, Python 3.12 (with `venv`), PostgreSQL 15+ and Caddy. Then:

```bash
sudo useradd --system --home /opt/content-studio --shell /usr/sbin/nologin studio
sudo git clone https://github.com/AbdouSalamSisawo/social-media-content-automation.git /opt/content-studio
sudo chown -R studio:studio /opt/content-studio
cd /opt/content-studio

# A UTF-8 database and its user
sudo -u postgres psql -c "CREATE USER studio PASSWORD 'change-me'"
sudo -u postgres psql -c "CREATE DATABASE studio OWNER studio ENCODING 'UTF8' TEMPLATE template0"

sudo -u studio cp .env.example .env && sudo chmod 600 .env
sudo -u studio nano .env   # NODE_ENV=production, APP_URL=https://studio.example.com,
                           # DATABASE_URL, storage, TOKEN_ENCRYPTION_KEY, ADMIN_EMAIL, keys

sudo -u studio npm ci
sudo -u studio npm run setup:py
sudo -u studio npm run setup:iii
sudo -u studio npm run build:all
sudo -u studio npm run db:migrate
sudo -u studio npm run auth:seed
sudo -u studio npm run preflight
sudo -u studio mkdir -p data apps/web/.next/cache   # the only folders the service may write

sudo cp deploy/content-studio.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now content-studio
```

For Caddy, copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`. Then set its
variables in `/etc/default/caddy` (or a systemd override):

```ini
STUDIO_DOMAIN=studio.example.com
ACME_EMAIL=you@example.com
STUDIO_UPSTREAM=127.0.0.1:3001
```

Restart Caddy after that.

## Updating

```bash
cd /opt/content-studio
deploy/backup.sh                 # Compose: a backup first
git pull
docker compose up -d --build     # Compose
# or: sudo -u studio npm ci && sudo -u studio npm run build:all && sudo systemctl restart content-studio
```

Migrations run on start. Check the result with `docker compose ps`, where the
app should be `healthy`, or with `systemctl status content-studio`.

## Backups and restore

The database holds everything except the image files, which live in your
bucket.

- **Database:** `deploy/backup.sh` writes a compressed `pg_dump` to `./backups`
  and keeps 14 days (`KEEP_DAYS` changes that). Run it daily from cron:

  ```cron
  15 3 * * * cd /opt/content-studio && deploy/backup.sh >> backups/backup.log 2>&1
  ```

  Copy `./backups` off the server as well, for example with `rclone` to another bucket.
- **Media:** turn on versioning or replication for the R2/S3 bucket. Originals
  are write-once, so nothing is overwritten in place.
- **Secrets:** keep `.env`, or at least `TOKEN_ENCRYPTION_KEY`, in a password manager.

To restore, run `deploy/restore.sh backups/studio-<time>.dump`. It asks for
confirmation, stops the studio, replaces the database and starts the studio
again. Try a restore once on a spare server, so you know it works before you
need it.

With systemd, use `pg_dump --format=custom` and `pg_restore --clean` directly
against your database. The scripts show the flags.

## Checking on it

| Check | How |
| --- | --- |
| Is it up? | `docker compose ps` (the `app` health) or `systemctl status content-studio` |
| What is wrong? | `docker compose logs -f app` or `journalctl -u content-studio -f` |
| Health in detail | `docker compose exec app node -e "fetch('http://127.0.0.1:3111/api/health').then(r=>r.text()).then(console.log)"` shows the database state, config errors and which integrations are set. It never shows secret values |
| Configuration | `docker compose exec app npm run preflight` |

For outside monitoring, point an uptime checker at `https://studio.example.com/login`.

## Common problems

| Symptom | Cause and fix |
| --- | --- |
| `app` keeps restarting, and the logs say "Not ready to start" | The preflight listed what to fix: usually a missing `TOKEN_ENCRYPTION_KEY`, storage settings or `STUDIO_DOMAIN`. Edit `.env`, then run `docker compose up -d` |
| No certificate, or browser warnings | DNS does not point at the server yet, or port 80 or 443 is closed. `docker compose logs caddy` says which |
| "Cross-origin request rejected" | `APP_URL` does not match the address in the browser. Compose sets it from `STUDIO_DOMAIN` |
| Uploads fail | Check the bucket name and the token's permissions. Uploads larger than 30 MB need a higher `max_size` in `deploy/Caddyfile` and higher `MAX_*_UPLOAD_MB` values |
| Sign-in says "Too many sign-in attempts" | 10 tries per email every 15 minutes. Wait, or restart the app to clear the limiter |

## Limits to know

- **One instance.** Sessions are in the database, but the sign-in rate limiter
  and the engine's queues are in memory or on the engine's volume. Do not run
  two copies against one database.
- **Pinned framework.** The engine and Motia are pinned pre-releases (iii 0.9.0,
  Motia 1.0.4-rc.1, [ADR-009](decisions.md)). Do not upgrade them independently.
- **Vercel and other serverless hosts** can only run the studio part, not the
  engine and workers, so they are not a supported target.
