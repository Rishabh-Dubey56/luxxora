# Configuration

Every setting is an environment variable. During development they come from `.env` in the root, which `pnpm env:init` writes. In production they come from the host. The API checks all of them when it starts, lists every problem at once and stops.

**Bold** names are required in production.

## API

### Basics

| Variable | Default | Meaning |
|---|---|---|
| **`NODE_ENV`** | `development` | `production` turns on Secure cookies and the strict checks below. The Docker image sets it |
| `PORT` | `4000` | |
| `LOG_LEVEL` | `info` | `debug` also lists every route at the start |
| **`DATABASE_URL`** | | PostgreSQL. Add `?sslmode=require` for a managed database |
| `DATABASE_POOL_MAX` | `10` | Connections per instance |
| **`REDIS_URL`** | | `rediss://` for a managed Redis |
| **`WEB_URL`** | `http://localhost:3000` | The address people open. Must be https in production |
| `CORS_ORIGINS` | empty | Other sites that may call the API from a browser, separated by commas |
| **`TRUST_PROXY_HOPS`** | `0` | How many proxies before the shop write down the visitor's address. See [deployment.md](deployment.md#checking-the-client-address) |
| `STOREFRONT_SECRET` | empty | Needed when the storefront runs on another host. The same value on both sides, from `openssl rand -hex 32` |
| `JOBS_ENABLED` | `true` | `false` on instances that should only answer requests |
| `SWAGGER_ENABLED` | off in production | Shows `/api/docs` |
| `METRICS_TOKEN` | empty | Turns on `/api/v1/metrics` for whoever sends it as a bearer token |
| `RATE_LIMIT_SCALE` | `1` | Multiplies all limits. Tests raise it, production must not |

### Secrets

| Variable | Meaning |
|---|---|
| **`JWT_ACCESS_SECRET`** | Signs access tokens. At least 32 characters: `openssl rand -base64 48` |
| **`CSRF_SECRET`** | Signs CSRF tokens and links in emails. Must differ from the one above |
| **`DATA_ENCRYPTION_KEY`** | 32 bytes in base64: `openssl rand -base64 32`. Encrypts two-step secrets and queued emails. Keep a copy |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | `15` and `30` by default |

### Payments

| Variable | Default | Meaning |
|---|---|---|
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | empty | All three, or none for cash on delivery only |
| `RAZORPAY_API_URL`, `RAZORPAY_SCRIPT_URL` | Razorpay | Point at the sandbox during development. Production refuses anything but Razorpay |
| `PAYMENT_WINDOW_MINUTES` | `30` | How long an unpaid order holds its stock |
| `COD_ENABLED` | `true` | Cash on delivery |
| `COD_MAX_AMOUNT` | `50000` | Highest order total for it |
| `COD_CONFIRM_HOURS` | `48` | How long a customer has to confirm |

### Email

| Variable | Default | Meaning |
|---|---|---|
| **`MAIL_DRIVER`** | `file` | `smtp` or `resend`. `file` writes to `MAIL_FILE_DIR` and is refused in production |
| `SMTP_URL` | | With `smtp`, for example `smtps://user:password@smtp.example.com:465` |
| `RESEND_API_KEY` | | With `resend` |
| **`MAIL_FROM`** | | Sender, for example `LUXORA <no-reply@example.com>` |
| **`SUPPORT_EMAIL`** | | Shown in emails and on the support page |

### Uploads

| Variable | Default | Meaning |
|---|---|---|
| **`MEDIA_DRIVER`** | `local` | `s3` for any S3-compatible bucket. `local` writes to `MEDIA_LOCAL_DIR` and is refused in production |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | | With `s3` |
| `S3_ENDPOINT` | empty for AWS | For other providers, such as `https://<account>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` | The region on AWS |
| `S3_FORCE_PATH_STYLE` | `false` | `true` for servers that need `/bucket/file` addresses |
| `S3_PUBLIC_URL` | | Where browsers read the files. The storefront needs the same value as `MEDIA_ORIGIN` |

### Sign-in and invoices

| Variable | Default | Meaning |
|---|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty | Google sign-in. Redirect address: `WEB_URL` + `/api/v1/auth/google/callback` |
| `SELLER_NAME` | `LUXORA` | Printed on invoices |
| **`SELLER_ADDRESS`** | | Registered address, printed on invoices |
| `SELLER_GSTIN` | empty | GST number, printed on invoices |

Five more exist for automated tests only: `RESEND_API_URL`, `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL`, `GOOGLE_JWKS_URL` and `GOOGLE_ISSUER`.

## Storefront

| Variable | Default | Meaning |
|---|---|---|
| **`API_ORIGIN`** | `http://localhost:4000` | Where the storefront's server reaches the API. Browsers never see it |
| **`WEB_URL`** | `http://localhost:3000` | Public address, for links, the sitemap and previews |
| `MEDIA_ORIGIN` | empty | Public address of uploads in a bucket |
| `STOREFRONT_SECRET` | empty | The same value as in the API, when the API has a public address |
| `PAYMENT_SANDBOX_ORIGIN` | empty | Allows the payment sandbox in the security policy. Leave it empty in production |

All but the last become part of the build. Build the storefront again after changing one.

## Tools

| Variable | Used by |
|---|---|
| `TEST_DATABASE_URL`, `TEST_REDIS_URL` | API tests. The database name must contain `test`, because it is erased |
| `E2E_DATABASE_URL`, `E2E_REDIS_URL`, `E2E_REUSE` | Browser tests. The database name must contain `e2e` |
| `SEED_DEMO`, `SEED_CATALOG`, `SEED_PASSWORD` | `pnpm db:seed` |
| `ADMIN_PASSWORD` | `pnpm admin:create` |
| `SANDBOX_PORT`, `SANDBOX_WEBHOOK_URL` | `pnpm sandbox` |
| `WEB_PORT`, `API_PORT`, `POSTGRES_PORT`, `REDIS_PORT`, `MAIL_PORT` | `docker compose`, to use other ports |
| `SHOP_DOMAIN`, `POSTGRES_PASSWORD`, `BACKUP_PATH` | `compose.production.yml` |
| `BACKUP_DIR`, `KEEP_DAYS` | `backup.sh` |
