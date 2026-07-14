# Deploying to CapRover

The monorepo deploys as two CapRover apps, both built from the repo root:

| App | Dockerfile            | captain-definition       | Container HTTP port |
| --- | --------------------- | ------------------------ | ------------------- |
| api | `apps/api/Dockerfile` | `captain-definition-api` | 3001                |
| web | `apps/web/Dockerfile` | `captain-definition-web` | 3000                |

The captain-definition files live at the repo root because CapRover uses the
directory containing the file as the docker build context, and both images
need the full monorepo (root lockfile, workspaces, `drizzle/`).

## One-time setup

1. Deploy a PostgreSQL one-click app (or use an external instance).
2. Create two apps (e.g. `dial-api` and `dial-web`) and enable HTTPS on both.
3. In each app's **Deployment** tab, set _captain-definition Relative Path_ to
   `./captain-definition-api` / `./captain-definition-web`.
4. In **HTTP Settings**, set _Container HTTP Port_ to 3001 (api) / 3000 (web).

## Environment variables

**api** — everything from `.env.example` except `PORT` (fixed in the image):

- `DATABASE_URL` — e.g. `postgresql://user:pass@srv-captain--postgres:5432/dial`
- `BASE_URL` — the api app's public URL (e.g. `https://api.dial.md`)
- `WEB_URL` — the web app's public URL
- Stripe, Resend, ElevenLabs, xAI and Twilio keys as documented in `.env.example`

**web** — only `BASE_URL`, set to the api app's public URL. It is inlined into
the client bundle at build time (CapRover forwards env vars as build args), so
set it before the first deploy and redeploy the app whenever it changes.

## Deploy

From the repo root:

```sh
caprover deploy -a dial-api
caprover deploy -a dial-web
```

Or connect the repository through CapRover's git integration; both apps build
from the same repo-root context.

Database migrations run automatically when the api container starts
(`apps/api/src/db/migrate.ts`), before the server binds.

Point the production Stripe webhook at `https://<api-domain>/webhooks/stripe`
and copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
