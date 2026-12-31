# Deployment

- [Before you start](#before-you-start)
- [A server of your own](#a-server-of-your-own)
- [Vercel and Render](#vercel-and-render)
- [Other hosts](#other-hosts)
- [Services](#services)
- [After the first deploy](#after-the-first-deploy)
- [Checking the client address](#checking-the-client-address)
- [Launch checklist](#launch-checklist)
- [Backups](#backups)
- [Monitoring](#monitoring)
- [Updates and going back](#updates-and-going-back)
- [What has been tried](#what-has-been-tried)

## Before you start

You need a domain, and accounts for the [services](#services) you want to use. Every setting is explained in [configuration.md](configuration.md).

Make new secrets for production and keep a copy in a password manager:

```bash
openssl rand -base64 48   # JWT_ACCESS_SECRET, and once more for CSRF_SECRET
openssl rand -base64 32   # DATA_ENCRYPTION_KEY
```

The API refuses to start with example secrets, plain http, the payment sandbox, mail or uploads written to disk, or a missing seller address. It names everything that is wrong at once.

## A server of your own

One Linux server with Docker runs the storefront, the API and Caddy, which fetches and renews the HTTPS certificate. Point the domain at the server and open ports 80 and 443. Only Caddy is reachable from outside.

```bash
git clone <your repository> luxora && cd luxora/infrastructure/deployment
cp production.env.example production.env      # fill it in

export COMPOSE_FILE=compose.production.yml COMPOSE_ENV_FILES=production.env
docker compose up -d --build --wait
docker compose run --rm api admin you@example.com "Your Name"
```

The last command creates the first Super Admin and asks for a password. Migrations run by themselves before the API starts. All commands below expect this folder and the `export` line.

PostgreSQL and Redis are normally managed services. To run them on the same server, also `export COMPOSE_PROFILES=databases`, set `POSTGRES_PASSWORD`, and use the two addresses shown in `production.env.example`. Then [backups](#backups) are up to you.

## Vercel and Render

The storefront runs on Vercel. The API, PostgreSQL and Redis run on Render. Both read the repository from GitHub.

First make one more secret with `openssl rand -hex 32`. It is `STOREFRONT_SECRET`, and both hosts get the same value. The API has a public address on Render, so it needs a way to tell the storefront from everyone else.

**Render**

1. Choose **New → Blueprint**, connect the repository and set the Blueprint Path to `infrastructure/deployment/render.yaml`.
2. Render asks for the values it cannot make itself: the shop's address, `STOREFRONT_SECRET`, Razorpay, email, storage and seller details.
3. When the service is running, open its **Shell** page and create the first Super Admin:

   ```bash
   sh /app/api.sh admin you@example.com "Your Name"
   ```

**Vercel**

1. Import the repository and set the Root Directory to `apps/web`. The build command and region come from `apps/web/vercel.json`.
2. Add these variables for Production:

   | Variable | Value |
   |---|---|
   | `API_ORIGIN` | The address of the API on Render, such as `https://luxora-api.onrender.com` |
   | `STOREFRONT_SECRET` | The same as on Render |
   | `WEB_URL` | `https://www.example.com` |
   | `MEDIA_ORIGIN` | The public address of your bucket, the same as `S3_PUBLIC_URL` |

3. Deploy, and add your domain.
4. Under **Settings → Build and Deployment → [Deployment Checks](https://vercel.com/docs/deployment-checks)**, add the GitHub jobs of `ci.yml`. Vercel then waits for the tests before it switches the domain to a new version. Render already waits.

## Other hosts

Both images run anywhere that runs containers, for example AWS ECS or Railway.

| | API | Storefront |
|---|---|---|
| Dockerfile | `infrastructure/docker/api.Dockerfile` | `infrastructure/docker/web.Dockerfile` |
| Build context | The root of the repository | The root of the repository |
| Build arguments | None | `API_ORIGIN`, `WEB_URL`, `MEDIA_ORIGIN` |
| Port | `PORT`, 4000 by default | `PORT`, 3000 by default |
| Before each release | `sh /app/api.sh migrate` | Nothing |
| Health check | `/api/v1/health/ready` | `/icon.png` |
| Time to finish when stopped | 30 seconds | The default |

- Keep the API private when the storefront runs on the same network. When it has to be public, set `STOREFRONT_SECRET` on both sides.
- Set `TRUST_PROXY_HOPS` to 1 for one load balancer, and [check it](#checking-the-client-address).
- Several API instances can run side by side. They share limits, caches and job locks through Redis.
- **Railway:** one service per image. Set [`RAILWAY_DOCKERFILE_PATH`](https://docs.railway.com/builds/dockerfiles) to the Dockerfile, and enter the pre-deploy command and health check in the service's settings.
- **AWS:** ECS behind a load balancer, RDS for PostgreSQL 16, ElastiCache, S3, and SES through `SMTP_URL`.

## Services

| Service | What to set up |
|---|---|
| **PostgreSQL 16** | One database. Allow connections only from the API |
| **Redis 7** | Memory policy `volatile-lru`. Nothing in it has to survive a restart |
| **Storage** | An S3-compatible bucket, such as AWS S3 or Cloudflare R2, that anyone can read and only the API's key can write. Allow `GET` from your shop's address under CORS, because 3D models are loaded by script. On R2, connect [your own domain](https://developers.cloudflare.com/r2/buckets/public-buckets/): the `r2.dev` address is limited |
| **Email** | Resend, or any SMTP server. [Verify your domain](https://resend.com/docs/add-a-domain) with the SPF and DKIM records it gives you, and add DMARC. This can take up to 72 hours |
| **Razorpay** | [payments.md](payments.md#going-live) |
| **Google sign-in** | An [OAuth client](https://support.google.com/cloud/answer/15544987) of type "Web application" with the redirect address `https://www.example.com/api/v1/auth/google/callback` |

The CORS rule for the bucket:

```json
[{ "AllowedOrigins": ["https://www.example.com"], "AllowedMethods": ["GET"] }]
```

## After the first deploy

From your own computer:

```bash
pnpm smoke https://www.example.com
```

This opens the shop from the outside and checks pages, security headers, the API, pictures, closed doors and cookies. It changes nothing and needs no account. Run it after every deploy.

A new shop is empty. Sign in as the Super Admin and add brands, categories and products. To look around with the demo catalogue first, run `docker compose run --rm api seed`, or `sh /app/api.sh seed` in Render's Shell. It adds 35 fictional products, coupons and banners, but no people, orders or reviews.

## Checking the client address

Limits for sign-in, email and orders count per visitor. For that the API has to see each visitor's own address, and not the address of a proxy in between. `TRUST_PROXY_HOPS` is the number of proxies before the shop that write this address into `X-Forwarded-For`: Caddy or a load balancer is one, a CDN in front of it a second. The storefront only hands the header on, so it does not count.

| Setup | `TRUST_PROXY_HOPS` | `STOREFRONT_SECRET` |
|---|---|---|
| `compose.production.yml` | 1, set by the file | Not needed |
| Storefront on Vercel, API on another host | 1 | Needed on both |
| `pnpm dev` and `docker compose up` | 0, the default. There is no proxy, so the header is not believed | Not needed |

Check it once on the live shop:

1. Sign in and open **Account → Security**. The address next to "This device" must be your own. If it is not, all visitors share one limit, and a few busy ones could lock out the rest. Raise `TRUST_PROXY_HOPS`, or check the secret.
2. Run `pnpm smoke`. "Visitors cannot make up their address" must pass. If it fails, lower `TRUST_PROXY_HOPS`.

If you put a CDN in front of Caddy, list its addresses under [`trusted_proxies`](https://caddyserver.com/docs/caddyfile/options#trusted-proxies) in the `Caddyfile` and set `TRUST_PROXY_HOPS=2` in `production.env`.

## Launch checklist

**The business**

- [ ] The original logo file is in place, and its spelling is decided: see [brand.md](brand.md#replacing-the-logo)
- [ ] Privacy, terms, shipping and returns pages were reviewed for your business
- [ ] `SELLER_NAME`, `SELLER_ADDRESS` and `SELLER_GSTIN` are right on a test invoice
- [ ] Delivery options and prices are right (dashboard → Delivery)
- [ ] The catalogue holds real products. No demo products, coupons or banners are left

**Payments**

- [ ] Test mode worked from checkout to refund
- [ ] Live keys and the live webhook are set, and one real payment was made and refunded

**Technology**

- [ ] `pnpm smoke` passes on the public address
- [ ] The shop was tried on a real iPhone and a real Android phone
- [ ] The [client address](#checking-the-client-address) is right
- [ ] A new customer can register, and the emails arrive and do not land in spam
- [ ] An uploaded picture and an uploaded 3D model show up on a product page
- [ ] Every staff account has two-step sign-in and the smallest role that works
- [ ] A backup was restored once into another database
- [ ] An alert reaches a person

## Backups

Everything that must not be lost is in three places:

| What | How |
|---|---|
| PostgreSQL | Turn on your provider's automatic backups, and keep your own copy somewhere else with `backup.sh` |
| The bucket | Turn on versioning, so that deleted files can be brought back |
| `DATA_ENCRYPTION_KEY` | Keep it in a password manager. Without it, two-step sign-in has to be set up again |

Redis needs no backup.

**Every night, on your own server** (`crontab -e`):

```cron
30 2 * * * cd /srv/luxora/infrastructure/deployment && docker compose -f compose.production.yml --env-file production.env run --rm backup >> /var/log/luxora-backup.log 2>&1
```

Files go to `backups` in the same folder, or to `BACKUP_PATH`. Those older than 14 days are deleted. They hold names and addresses of customers, so copy them to private storage at another provider, for example with `rclone`.

**From any other machine** with PostgreSQL tools of the same version or newer:

```bash
DATABASE_URL="postgresql://…" BACKUP_DIR=./backups sh infrastructure/scripts/backup.sh
```

**Restoring** never touches the live database. The script refuses a database that already holds tables:

```bash
createdb -h <host> -U <user> luxora_restored
DATABASE_URL="postgresql://<user>:<password>@<host>/luxora_restored" sh infrastructure/scripts/restore.sh backups/luxora-….dump
```

It prints how many accounts, orders and payments came back. Compare them with the dashboard, point `DATABASE_URL` at the restored database and restart. Payments made after the backup are still known to Razorpay, so compare with its dashboard too. Practise this before launch and every few months.

## Monitoring

| Address | Says |
|---|---|
| `/api/v1/health` | The process runs |
| `/api/v1/health/ready` | PostgreSQL and Redis answer as well. Let an uptime service watch this one |
| `/api/v1/metrics` | Prometheus metrics, for whoever sends `METRICS_TOKEN` as a bearer token |

Logs are JSON, one line per request, with a request id. The API's error answers carry the same id as `requestId`. Logs hold no passwords, cookies or query strings.

[`infrastructure/deployment/monitoring`](../infrastructure/deployment/monitoring) has settings and alerts for Prometheus. "Page" means now, "ticket" means today.

| Alert | Urgency | What to do |
|---|---|---|
| `ApiDown` | Page | Read the last log lines. A wrong setting is listed there by name. Then check PostgreSQL and Redis |
| `ApiErrors` | Page | Search the log for `"level":50`. If it began with a release, [go back](#updates-and-going-back) |
| `ApiSlow` | Ticket | Look at the load of the database, then at the slowest routes in `http_request_duration_seconds` |
| `WebhooksRejected` | Page | `RAZORPAY_WEBHOOK_SECRET` probably differs from the one in Razorpay. Until then orders are confirmed by the browser and by the regular check, and open refunds are looked up once an hour |
| `PaymentSignaturesRejected` | Ticket | Someone tries made-up payment results, or `RAZORPAY_KEY_SECRET` is wrong. If real customers are affected, treat it as urgent |
| `RefundsFailing` | Ticket | Open the order in the dashboard, read the reason and try again. Usually the Razorpay balance is too low |
| `EmailsFailing` | Ticket | Check the key and the domain at your email provider. After six attempts an email is marked as failed |

## Updates and going back

```bash
git pull
sh ../scripts/update.sh
```

Run it in `infrastructure/deployment`, with `COMPOSE_FILE` and `COMPOSE_ENV_FILES` exported as before. The shop stays online: the script builds the images, makes a backup and changes the database while the old version still serves customers. Then it starts the new API and the new storefront beside the old ones, and stops the old ones once the new ones answer. If a step fails, it stops there and the old version keeps running. Finish with `pnpm smoke`.

On Render and Vercel, a push to `main` does all this after the tests have passed.

To go back, check out the previous version and run the script again, or choose the previous deployment in Render and Vercel. Migrations are not undone. That is why a release should add columns and never remove them in the same step: see [database.md](database.md#changing-the-schema).

## What has been tried

**Tried** on a development machine: both images built from an empty cache, the whole of `compose.production.yml` with HTTPS from Caddy's own test certificate, uploads to an S3-compatible bucket, email through SMTP, migrations on an empty database, backup and restore, an update to a new version and back while requests kept coming in, all alerts against Prometheus, the smoke test, and the way through `STOREFRONT_SECRET` with stand-ins for the proxies of Vercel and Render.

**Not tried**, because it needs your accounts: a public domain with a real certificate, Vercel, Render, Railway and AWS, a managed PostgreSQL and Redis, real buckets at AWS or Cloudflare, Resend, Google sign-in with Google, and Razorpay. `render.yaml` and `vercel.json` follow the documentation of both hosts. Expect to adjust a setting or two on the first deploy.
