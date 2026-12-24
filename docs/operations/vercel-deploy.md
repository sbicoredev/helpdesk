# Vercel deploys with GitHub Actions

A push to `main` runs CI. When typecheck, lint, tests, build and audit pass, CI
starts the Deploy workflow. It waits for your approval, applies pending
migrations, deploys to Vercel and calls `/api/health`. The Git repository is not
connected to Vercel.

You need a public GitHub repository, or GitHub Enterprise. Free, Pro and Team do
not offer required reviewers on private repositories.

No run against real GitHub, Vercel or Supabase accounts has been made yet.

## Setup

Complete steps 1 to 4 before you merge the workflow into `main`. The commands
are for macOS, Linux, or Git Bash and WSL on Windows. Run them from the project
folder after `pnpm install`.

### 1. Create the Vercel project

```bash
npx vercel@69.10.0 login
npx vercel@69.10.0 link      # create a new project; do not connect Git
cat .vercel/project.json     # note orgId and projectId
```

In the Vercel dashboard:

- Note the production domain under Settings, Domains.
- Under Settings, Functions, pick the region nearest your Supabase project.
- Create a token at <https://vercel.com/account/tokens> with the narrowest scope
  offered and an expiry date.

### 2. Prepare Supabase

1. In the database settings, download the CA certificate. The examples call it
   `prod-ca.crt`.
2. Link the project and apply the migrations:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <project-ref>
   pnpm db:push --dry-run
   pnpm db:push
   ```

3. Set a password for the `app_server` role. `DIRECT_URL` is the session pooler
   string (port 5432, user `postgres.<project-ref>`).

   ```bash
   export APP_DB_PASSWORD="$(openssl rand -hex 24)"
   DIRECT_URL='<session pooler string>' \
   DATABASE_CA_CERT="$(cat prod-ca.crt)" \
     pnpm db:app-password
   echo "$APP_DB_PASSWORD"   # save it; DATABASE_URL needs it
   ```

4. Generate the job secret and save it:

   ```bash
   openssl rand -hex 32
   ```

5. In the SQL editor, store the app address and the job secret in Vault:

   ```sql
   select vault.create_secret('https://<your production domain>', 'app_url');
   select vault.create_secret('<job secret>', 'job_secret');
   ```

6. Match the Auth settings and email templates, and set up SMTP, as described in
   [Deployment](deployment.md#deploy-plan).
7. Create an access token in your Supabase account settings. It needs read access
   to project settings, API keys and API key secrets.

### 3. Set the Vercel environment variables

Create `.env.production.vercel` in the project folder. Git ignores it. Write each
value without quotes.

```bash
NEXT_PUBLIC_APP_URL=https://<your production domain>
NEXT_PUBLIC_APP_NAME=Helpdesk
ENABLE_EXPERIMENTAL_COREPACK=1
CLIENT_IP_HEADER=x-real-ip
RATE_LIMIT_TTL=10
RATE_LIMIT_MAX=30
AUTH_RATE_LIMIT_TTL=10
AUTH_RATE_LIMIT_MAX=10

SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
DATABASE_URL=postgresql://app_server.<project-ref>:<app_server password>@<pooler host>:6543/postgres
UPSTASH_REDIS_REST_URL=https://<name>.upstash.io
UPSTASH_REDIS_REST_TOKEN=...
EMAIL_FROM_ADDRESS=<sender verified in Brevo>
BREVO_API_KEY=<Brevo API key, not the SMTP key>
JOB_SECRET=<job secret from step 2>

# Only if you use Google or GitHub sign-in:
# AUTH_OAUTH_PROVIDERS=google,github
```

Upload it. Settings that are not sensitive are stored as Config, which you can
read back later. Everything else is stored as Secret, which you cannot.

```bash
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in ''|\#*) continue ;; esac
  key="${line%%=*}"
  value="${line#*=}"
  case "$key" in
    NEXT_PUBLIC_*|ENABLE_*|CLIENT_IP_HEADER|*RATE_LIMIT*|AUTH_OAUTH_PROVIDERS) type=config ;;
    *) type=secret ;;
  esac
  printf '%s' "$value" |
    npx vercel@69.10.0 env add "$key" production --type "$type" --force
done < .env.production.vercel
```

Add the certificate, check the list, then delete the local file:

```bash
npx vercel@69.10.0 env add DATABASE_CA_CERT production --type secret --force < prod-ca.crt
npx vercel@69.10.0 env ls production
rm .env.production.vercel
```

Do not set `SKIP_ENV_VALIDATION`. A missing variable should fail the build.

A changed variable applies from the next deployment.

### 4. Configure GitHub

Under Settings, Environments, create an environment named `production`:

- Required reviewers: add yourself. Leave "Prevent self-review" off if you are
  the only reviewer.
- Deployment branches and tags: `main` only.
- Environment secrets:

| Secret                  | Value                               |
| ----------------------- | ----------------------------------- |
| `VERCEL_TOKEN`          | the Vercel token from step 1        |
| `VERCEL_ORG_ID`         | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID`     | `projectId` from the same file      |
| `SUPABASE_ACCESS_TOKEN` | the access token from step 2        |
| `SUPABASE_DB_PASSWORD`  | the project's database password     |
| `SUPABASE_PROJECT_ID`   | the project reference               |

Under Settings, Secrets and variables, Actions, Variables, add the repository
variables `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_APP_NAME` with the same values
as in Vercel.

## Release

1. Merge into `main` and wait for CI.
2. Check which migrations the commit adds. The workflow prints its dry run only
   after you approve.
3. Open Actions, Deploy, the waiting run, then Review deployments, and approve.

A run for an older commit refuses to release once `main` has moved on. Reject it
and approve the newer one.

To retry a failed release, use "Re-run failed jobs". You can also use "Run
workflow" with the full SHA of the head of `main`, but that skips the CI checks.

## Roll back

Use Instant Rollback in the Vercel dashboard. On Hobby it only goes back to the
previous production deployment. Migrations are not rolled back, so each one must
keep the previous app version working.

## Check on the first release

- Vercel has to install pnpm 12 on Node 26 through Corepack.
- `supabase link` and `supabase db push` have to work against your project.
- Then go through
  [Check on a hosted project](deployment.md#check-on-a-hosted-project).
