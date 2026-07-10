# Hou Stand 2

Hou Stand 2 is a mobile-first volleyball team dashboard for programme and result tracking, standings, attendance, line-ups, player insights, team analytics, and association administration. It is a from-scratch replacement for Hou Stand 1 that keeps the old site's data and user-visible workflows while using a smaller, normalized data model and server-enforced access control.

The interface is Dutch and retains the original dark navy, orange, and glass-panel appearance. The implementation favors phone use: large touch targets, a compact mobile menu, horizontally scrollable season tabs, and tables that remain usable on narrow screens.

## Product guarantees

- Existing team members, shirt numbers, results, programme, attendance, line-ups, team settings, and graph placement are preserved during migration.
- A player can have multiple equally important positions. Roles are stored separately with priorities instead of being collapsed into one value.
- `Test Team` and all of its data are deliberately retained. It is the normal place for in-between testing that should not alter another team's working data.
- Archived seasons are visible but read-only. The database guards the archive as well as the interface.
- The season selector lives inside public, team, and admin pages instead of in the main navigation. The selected season is remembered in local storage.
- Teams use one shared team code, which they can change together; there are no personal player accounts or registration flow. Admin access uses a separate shared PIN. A successful unlock lasts 30 days unless the user signs out.

## Application routes and features

### Public association pages

| Route | Purpose |
| --- | --- |
| `/` | Team picker, grouped into competition and recreation teams |
| `/stats` | Association-wide results, form, streaks, pool-position facts, and other statistics |
| `/wedstrijden` | Programme and results for all teams, grouped by match day |
| `/spelers` | Active association players with teams, shirt numbers, and positions |

### Team pages

Visiting `/team/:teamId` asks for that team's code. The following routes require a valid team unlock for the same team, or admin access.

| Route | Purpose |
| --- | --- |
| `/team/:teamId/dashboard` | Season summary, form, compact standings, next-match readiness, recent results, and manual sync action |
| `/team/:teamId/wedstrijden` | Played and upcoming team matches, pool programme, results, performance, and readiness |
| `/team/:teamId/wedstrijden/:matchId` | Match detail, sets, opponent preview, notes, presence, readiness, manual or automatic line-ups, 2S/SD systems, libero settings, and shareable PNG summary |
| `/team/:teamId/stand` | Detailed pool standings with alternate sorts and performance score |
| `/team/:teamId/spelers` | Player report cards, attendance, roles, playing time, and insight charts |
| `/team/:teamId/aanwezigheid` | Match-by-player attendance matrix with present, uncertain, absent, and unknown states |
| `/team/:teamId/tegenstanders` | Opponent comparison and head-to-head results |
| `/team/:teamId/statistieken` | Configurable production analytics for results, sets, scenarios, trends, and opponent strength |
| `/team/:teamId/experiment` | Configurable experimental analytics such as coverage, chemistry, momentum, line-ups, and player impact |
| `/team/:teamId/voorspeller` | Match indication based on team form, opponent form, and selected player availability |
| `/team/:teamId/beheer` | Players and memberships, multiple role priorities, team settings, code changes, Nevobo link, and analytics placement |

The analytics registry currently contains 19 graph keys. Team management can place each graph on **Statistieken**, in the **Lab**, or hide it.

### Association administration

| Route | Purpose |
| --- | --- |
| `/admin/login` | Admin PIN unlock |
| `/admin` | Team and competition management, season rollover, sync monitoring, error log, and admin PIN changes |

Season rollover archives the current season and creates a new season with copied teams, team settings, and active memberships. Historical matches, attendance, and line-ups remain attached to the archived season.

## Architecture

- **Client:** React 19, TypeScript, Vite, React Router, TanStack Query, Recharts, and a small local component layer.
- **Backend:** Supabase Postgres, Auth, Row Level Security, Realtime presence updates, Vault, Cron, and Edge Functions.
- **Hosting:** Vercel serves the built Vite single-page application. `vercel.json` rewrites non-asset deep links to `index.html`.
- **External data:** the `nevobo-sync` Edge Function discovers teams and imports programme/results from a full Nevobo pool source.

Important directories:

```text
src/app/                 application composition and query client
src/components/          shared shell, guards, season tabs, and UI components
src/data/                Supabase queries and deterministic pagination
src/features/            association, analytics, management, match, and team logic
src/pages/               route-level pages
scripts/                 one-time data migration and auth smoke test
supabase/functions/      code verification and Nevobo Edge Functions
supabase/migrations/     complete database schema and security history
```

The public association data can be read without a team unlock. Mutations are authorized by RLS using server-issued `app_metadata` claims. Private credential hashes, sync authorization, and sync locks live in the non-exposed `private` schema. The browser never receives a service-role key.

## Thirty-day login model

1. The website invisibly creates or restores a technical Supabase session in the browser. This is not a player account and never exposes the Supabase dashboard.
2. It sends the entered team code or admin PIN to a JWT-protected Edge Function.
3. The function compares the code with a salted PBKDF2-SHA256 hash stored in the private schema.
4. On success, the function writes a team-scoped or admin role plus `access_expires_at` to the user's server-controlled `app_metadata`.
5. The browser refreshes its session and RLS uses those claims for authorized writes.

The access claim expires 30 days after verification. Logging out or switching teams signs out immediately. Five failed attempts trigger a 15-minute lock. Codes are never readable after storage, and neither the team code nor the admin PIN is hard-coded in the interface.

Anonymous Auth is only the low-friction session carrier; it does not grant team or admin access by itself. RLS still requires an unexpired server-issued role and, for team access, the matching team ID.

## Local development

### Requirements

- Node.js 24.x
- npm (use the committed `package-lock.json`)
- Docker only when running the full local Supabase stack

### Start the web app

```bash
npm ci
cp .env.example .env.local
npm run dev
```

On Windows, copy `.env.example` to `.env.local` using Explorer or PowerShell. Add the two browser variables listed below. Do not commit `.env.local`.

The app displays a configuration state instead of attempting requests when either browser variable is absent.

### Browser environment variables

| Name | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL used by the browser client |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase publishable key |

Only these two values belong in Vite/Vercel client configuration. Never use `SUPABASE_SERVICE_ROLE_KEY`, an import token, a source database key, a team code, or the admin PIN in a `VITE_` variable.

### Supabase-provided Edge Function variables

These names are read by the Edge Functions and are supplied by the Supabase runtime:

| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | Project URL for server-side clients |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used inside Edge Functions |

## Database and Edge Functions

The migrations must be applied in filename order:

| Migration | Responsibility |
| --- | --- |
| `20260710124057_initial_schema.sql` | Normalized seasons, competitions, teams, players, matches, presence, line-ups, analytics, monitoring, and private tables |
| `20260710124153_security_policies.sql` | Explicit grants, RLS, and team/admin authorization helpers |
| `20260710124215_season_and_sync_routines.sql` | Archived-season guards, season rollover, and atomic line-up saving |
| `20260710134107_private_routine_permissions.sql` | Private routine permissions needed by authorized server operations |
| `20260710135016_cross_team_integrity.sql` | Match/team integrity, membership guards, player ownership rules, and safe player creation |
| `20260710135216_credential_service_routines.sql` | Service-only credential reads, writes, and rate limiting |
| `20260710140047_nevobo_sync_foundation.sql` | Nevobo identities, authorization token, and concurrency locks |
| `20260710140702_nevobo_cron.sql` | Vault-backed daily Cron request |
| `20260710162918_atomic_nevobo_sync.sql` | Canonical source paths and transactional match/set/team-link upserts |
| `20260710162948_security_and_season_integrity.sql` | Race-safe credential finalization, atomic dated player creation, stricter monitoring writes, and same-season competition integrity |

For a disposable local stack:

```bash
npx --no-install supabase start
npx --no-install supabase db reset
npx --no-install supabase functions serve
```

For an authorized remote project, link first, review the migration list, then push and deploy the functions:

```bash
npx --no-install supabase link --project-ref YOUR_PROJECT_REF
npx --no-install supabase migration list
npx --no-install supabase db push
npx --no-install supabase functions deploy verify-team-code
npx --no-install supabase functions deploy verify-admin-code
npx --no-install supabase functions deploy nevobo-sync
```

Apply the database migrations before deploying function code that calls a new RPC. In particular, `nevobo-sync` requires `apply_nevobo_sync`, while both verification functions require the credential finalizers from the security-and-integrity migration.

All three functions have JWT verification enabled in `supabase/config.toml`.

## One-time Hou Stand 1 data migration

`scripts/migrate-data.mjs` is an operational migration tool, not a seed command. The target data has already been imported; do not run it during ordinary setup, tests, or deployments.

The tool reads the old schema in deterministic 1,000-row pages, transforms it into the normalized schema, hashes team/admin credentials, validates preserved row counts and relationships, then writes in dependency order. A real import refuses to start when critical target tables are non-empty. The only supported resume point is `competitions`, and it first verifies that the partial season/team import exactly matches the source.

Run a source-only dry run before any authorized import. Set `DRY_RUN=1` in the process environment; for PowerShell:

```powershell
$env:DRY_RUN = "1"
node scripts/migrate-data.mjs
```

A real import additionally requires a deliberately deployed, short-lived import endpoint and credentials; that endpoint is not part of the normal application surface and must be disabled immediately after use.

Migration environment variable names:

| Name | Required when | Purpose |
| --- | --- | --- |
| `DRY_RUN` | Dry run | Use `1` to transform and validate without target writes |
| `SOURCE_SUPABASE_URL` | Always | Hou Stand 1 project URL |
| `SOURCE_SUPABASE_KEY` | Always | Authorized source read key |
| `TARGET_SUPABASE_URL` | Real import | Hou Stand 2 project URL |
| `TARGET_SUPABASE_KEY` | Real import | Authorized target request key |
| `IMPORT_TOKEN` | Real import | Short-lived importer authorization token |
| `TARGET_IMPORT_FUNCTION` | Function-based import | Name of the temporary importer function |
| `TARGET_ACCESS_TOKEN` | Function-based import when required | JWT used to reach the temporary importer |
| `PREPARE_ARCHIVED_SEASONS` | Exceptional recovery only | Temporarily prepares archived seasons for guarded import |
| `RESUME_FROM` | Verified partial import only | Supported value: `competitions` |
| `ADMIN_PIN_FALLBACK` | When the source cannot expose the admin row | Approved current PIN used only in memory and stored as a hash |

Do not put any migration variable in `.env.example`, Vercel, browser code, logs, or commits. Never reuse the service-role key as an import token.

The migration intentionally preserves:

- the `Test Team` row and its complete related dataset;
- shirt numbers exactly as stored, including unusual values;
- multiple primary/equal player roles;
- synthetic and official matches, set results, inclusion flags, attendance, line-ups, set systems, graph placement, sync history, and errors;
- archived-season timestamps and active-season assignments.

## Safe testing and live-data rules

- Use `npm test` for logic tests; these tests do not need the live database.
- Use `Test Team` for intentional in-between browser tests against a configured shared project.
- Never delete, filter, or rename `Test Team` as cleanup.
- Check the selected season before editing. Archived seasons should remain read-only; the active season is live data.
- Do not rerun the one-time migration against an existing target.
- Do not run a Nevobo `sync-all` merely to test the button: it updates every enabled competition in the active season.
- The auth smoke script touches the configured Supabase Auth project. It creates an anonymous session, verifies the supplied admin PIN, confirms the 30-day claim, and signs out.

## Nevobo synchronization

Nevobo sources are identified by the complete path after `/poule/`, including region and competition category. A final pool slug by itself is not accepted because it is not globally unique.

The sync flow:

1. A team or admin supplies a full Nevobo pool URL and discovers the official team names.
2. The selected name and competition link are stored in that season's team settings.
3. Sync reads programme and results feeds, validates the response, and builds one payload for the competition.
4. `apply_nevobo_sync` transactionally upserts official matches by season and Nevobo match ID, replaces their set scores, and corrects team sides.
5. Existing `included_in_stats` choices are preserved. Synthetic matches have no Nevobo ID and are not overwritten.
6. Each attempt is recorded in `sync_runs`; failures are also written to `error_log`.

Synchronization is limited to the active season and settings with `sync_enabled`. Database locks prevent overlapping work, discovery is throttled, and `sync-all` processes at most three competitions concurrently.

The Cron migration installs `pg_cron` and `pg_net`. The privileged `private.configure_nevobo_cron` routine stores the project URL, legacy anon JWT, and a generated sync token in Supabase Vault, stores only the sync-token hash in the private schema, and schedules `houstand-nevobo-sync` with `0 4 * * *`. This means 04:00 in the database Cron timezone, normally UTC. Configure it through an authorized SQL session and never commit its arguments.

Vault entry names (not environment variables):

- `houstand_project_url`
- `houstand_anon_jwt`
- `houstand_nevobo_sync_token`

## Verification

Run the complete local gate before a deployment:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Optional focused checks:

```bash
npm test -- --run src/features/match-detail/logic.test.ts
npm test -- --run supabase/functions/_shared/nevobo.test.ts
npm run preview
```

The remote auth smoke test uses these environment variable names:

| Name | Purpose |
| --- | --- |
| `TARGET_SUPABASE_URL` | Project under test |
| `TARGET_SUPABASE_KEY` | Browser-safe project key used by the smoke client |
| `TEST_ADMIN_PIN` | Admin PIN supplied only to the smoke process |

With those variables supplied securely, run:

```bash
node scripts/smoke-auth.mjs
```

Also verify the deployed app at a narrow phone viewport and a desktop viewport. At minimum, test direct loading of a nested team route, horizontal season tabs, the mobile menu, a wide table, team unlock, an attendance change on `Test Team`, a saved line-up, and an archived season in read-only mode.

## Vercel deployment

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the required Vercel environments. The build command is `npm run build` and the output directory is `dist`.

Deploy in this order:

1. Apply and review all Supabase migrations.
2. Deploy the three Edge Functions.
3. Confirm the Nevobo Cron/Vault configuration.
4. Deploy the Vercel application.
5. Test a direct nested URL as well as client-side navigation; the rewrite in `vercel.json` is required for both.
6. Run the auth smoke test and a `Test Team` browser flow.

Do not add server-only Supabase or migration credentials to Vercel. The frontend needs only the two `VITE_` values and relies on RLS and Edge Functions for authorization.

## Pending external configuration

**Supabase Anonymous Sign-Ins must be enabled in the target project's Auth provider settings.** Until it is enabled, both team/admin unlock and `scripts/smoke-auth.mjs` fail before code verification because the browser cannot create its low-friction session.

Enabling anonymous sign-in does not expose team writes: an anonymous user still has no Hou Stand role until a verification Edge Function adds an unexpired role to server-controlled `app_metadata`, and RLS continues to enforce that role.

Before promoting the current Nevobo function, also confirm that the remote migration history includes `20260710162918_atomic_nevobo_sync.sql`; the function depends on its atomic RPC.
