# Hosting the studio for free

This walks through running the studio at no cost:

| Piece | Free service |
| --- | --- |
| Server | Oracle Cloud **Always Free** Ampere A1 (ARM): up to 4 cores and 24 GB of RAM |
| Address and HTTPS | A **DuckDNS** subdomain such as `yourstudio.duckdns.org`, with a Let's Encrypt certificate from Caddy |
| Media storage | Oracle **Object Storage**, through its S3-compatible API |
| AI writing | **Ollama** on the same server, with a small open model |

It takes about an hour, most of it waiting for the server and the model download.
The general guide, [deployment.md](deployment.md), covers updates, backups and
troubleshooting. Everything there applies here too.

> [!NOTE]
> Free tiers change. Check Oracle's current Always Free terms when you sign up.
> At the time of writing:
> - Oracle asks for a credit or debit card to verify your identity, but does not
>   charge for Always Free resources.
> - The home region you choose is permanent.
> - Oracle may reclaim Always Free servers that sit almost idle for a long time.

## 1. Create the Oracle Cloud account

1. Sign up at [cloud.oracle.com](https://cloud.oracle.com) for the Free Tier.
2. Pick a **home region** near you. Free ARM capacity runs out in busy
   regions, so if step 2 keeps failing, a quieter region helps. You cannot
   change the home region later.
3. Only create resources labelled **Always Free eligible**.

## 2. Create the server

In the console, open **Compute → Instances → Create instance**:

| Setting | Value |
| --- | --- |
| Image | **Canonical Ubuntu 24.04** |
| Shape | **Ampere → VM.Standard.A1.Flex**, 4 OCPUs and 24 GB memory |
| Networking | Create a new virtual cloud network with a **public subnet**, and assign a **public IPv4 address** |
| SSH keys | **Generate a key pair** and download the private key. You need it to sign in |
| Boot volume | 100 GB is plenty (the free allowance is shared across volumes) |

If you see **"Out of capacity for shape"**, try another availability domain,
try again later, or start with 2 OCPUs and 12 GB and resize later.

When it is running, note the **public IP address** on the instance page.

## 3. Open ports 80 and 443

Oracle blocks incoming traffic in two places. Open both.

**In the cloud network.** On the instance page, open the subnet, then its
**Security List**, and **Add ingress rules** with source `0.0.0.0/0` for:

- TCP, destination port **80**
- TCP, destination port **443**
- UDP, destination port **443** (HTTP/3)

**On the server.** Oracle's Ubuntu images ship with `iptables` rules that
reject everything else. Sign in with your key:

```bash
ssh -i path/to/your-private-key ubuntu@<public IP>
```

Then allow the two ports and save the rules:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

Do not enable `ufw` on these images; it conflicts with Oracle's rules. Never
open port 49134 (the engine's worker port). Compose does not publish it.

## 4. Get a free address from DuckDNS

1. Sign in at [duckdns.org](https://www.duckdns.org) with GitHub or Google.
2. Add a subdomain, for example `yourstudio`, which gives `yourstudio.duckdns.org`.
3. Set its **current ip** to the server's public IP and press **update ip**.

Check it from your computer: `nslookup yourstudio.duckdns.org` should show the
server's IP. The IP stays the same while the instance exists. Making it a
**reserved public IP** in Oracle keeps it even if you recreate the server.

## 5. Create the storage bucket

1. Open **Storage → Buckets** and choose the **root compartment** (the S3
   compatibility API uses it by default). **Create bucket**: Standard tier,
   private, named for example `studio-media`.
2. Note your **namespace**. It is on the bucket's details page and under
   **Tenancy details**.
3. Create an S3 key pair: open your **profile** (top right), then **Customer
   secret keys**, then **Generate secret key**. Copy the **secret** right away,
   because it is only shown once. The **access key** appears in the list
   afterwards.
4. Note your **region identifier**, such as `us-ashburn-1` or
   `eu-frankfurt-1` (under **Regions** in the console).

The S3 endpoint is `https://<namespace>.compat.objectstorage.<region>.oci.customer-oci.com`.

## 6. Install Docker and the studio

On the server:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && newgrp docker

sudo mkdir -p /opt/content-studio && sudo chown ubuntu /opt/content-studio
git clone https://github.com/AbdouSalamSisawo/social-media-content-automation.git /opt/content-studio
cd /opt/content-studio
cp .env.production.example .env && chmod 600 .env
nano .env
```

Fill in `.env`:

```ini
STUDIO_DOMAIN=yourstudio.duckdns.org
ACME_EMAIL=you@example.com

POSTGRES_PASSWORD=<output of: openssl rand -hex 24>
TOKEN_ENCRYPTION_KEY=<output of: openssl rand -hex 32>
ADMIN_EMAIL=you@example.com

STORAGE_PROVIDER=s3
S3_ENDPOINT=https://<namespace>.compat.objectstorage.<region>.oci.customer-oci.com
S3_REGION=<region, e.g. us-ashburn-1>
R2_ACCESS_KEY_ID=<access key from step 5>
R2_SECRET_ACCESS_KEY=<secret key from step 5>
R2_BUCKET_NAME=studio-media

COMPOSE_PROFILES=ollama
OLLAMA_BASE_URL=http://ollama:11434
OLLAMA_MODEL=qwen2.5:3b
```

`COMPOSE_PROFILES=ollama` makes every `docker compose` command include
Ollama, so updates need no extra flags. The `R2_*` names are used for any
S3-compatible service. Leave
`OPENAI_API_KEY` empty to keep AI writing free and on your server.

## 7. Start it

```bash
docker compose up -d --build
docker compose logs -f ollama-pull      # the model download, about 2 GB; Ctrl+C when it finishes
docker compose exec app npm run auth:seed
```

The first build takes several minutes. Then open
`https://yourstudio.duckdns.org` and sign in. Caddy gets the certificate
on the first visit, once DNS points at the server and ports 80 and 443 are open.

`docker compose ps` should show `app` as **healthy**. If it keeps restarting,
`docker compose logs app` starts with the preflight's list of what to fix.

## What works for free, and what does not

| Feature | Free? |
| --- | --- |
| Pasted text, PDFs (with a text layer), YouTube captions | Yes |
| AI drafts with Ollama | Yes. A post takes roughly a minute on 4 ARM cores. `qwen2.5:3b` needs about 4 GB of RAM, and larger models are slower but write better |
| Media library, review, approval | Yes |
| Importing web pages | Needs a Firecrawl key; its free plan has a limited number of credits. Paste the text instead |
| Sending drafts to Typefully | Needs a Typefully API key; check whether your plan includes API access. Otherwise copy approved drafts by hand |
| OpenAI | Paid. Set `OPENAI_API_KEY` to use it instead of Ollama |

## Staying within the free tier

- Keep to one A1 instance, and keep block volumes within the free total.
- Object Storage is free up to Oracle's Always Free limit. Images and PDFs
  are small, but archive or delete media you no longer need.
- Run `deploy/backup.sh` from cron (see [deployment.md](deployment.md#backups-and-restore)),
  and copy the backups off the server. A free tier is not a guarantee.
