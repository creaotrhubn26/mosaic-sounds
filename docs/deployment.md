# Deployment

Mosaic Beats runs on CreatorHub's infrastructure:

| Part | Where | Config |
|---|---|---|
| Landing page (`/`), DJ dashboard (`/dj-dashboard/`), API (`/api/*`) | One Netlify site in the **Creatorhub AS** team | `netlify.toml`, `scripts/build-netlify.mjs` |
| Postgres (`mosaic_beats` schema) | External, reached through `DATABASE_URL` | `lib/db` |
| iOS and Android app | EAS Build / EAS Submit | `artifacts/mobile/eas.json` |

Keeping the API and the DJ dashboard on one site matters: the mobile app's "Open in DJ Dashboard" link is `<EXPO_PUBLIC_API_BASE_URL>/dj-dashboard/#<set>`, and the dashboard calls `/api` on its own origin, so no CORS setup is needed.

## 1. Netlify site

1. In the Netlify team **Creatorhub AS**: *Add new project → Import an existing project →* GitHub → `creaotrhubn26/mosaic-sounds`.
2. Leave base directory, build command and publish directory empty — `netlify.toml` sets them (`pnpm run build:netlify`, publish `netlify-dist`, Node 24). pnpm 10 comes from `packageManager` in the root `package.json`.
3. Under *Project configuration → Build & deploy → Functions → Region*, choose an EU region (Frankfurt) if the database is in the EU. The default is US East, which adds a transatlantic round trip to every query and moves personal data processing to the US (the privacy policy would then need to say so).
4. Add the environment variables below, then trigger a deploy.

The build runs the API codegen, the full typecheck, bundles the functions and builds both web apps. It stops early if `VITE_CLERK_PUBLISHABLE_KEY` is missing.

### Environment variables

Scope **Functions** unless noted. Mark secrets as *Contains secret values*.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string (with `sslmode=require` if the provider needs it). |
| `DATABASE_POOL_MAX` | no | Connections per function instance, default 3. Keep instances × pool below the database's connection limit. |
| `CLERK_SECRET_KEY` | yes | Clerk dashboard → API keys. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | yes | From the Clerk webhook endpoint (see step 2). |
| `VITE_CLERK_PUBLISHABLE_KEY` | yes | Scope **Builds**. Same Clerk instance as the mobile app. |
| `SESSION_SECRET` | yes | Signs the YouTube OAuth state. **Copy the existing value** when moving (see below). |
| `TOKEN_ENCRYPTION_KEY` | recommended | Encrypts stored YouTube refresh tokens (falls back to `SESSION_SECRET`). **Copy the existing value** — with a new key, existing YouTube connections can't be decrypted and users must reconnect. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for YouTube | Google Cloud OAuth client. |
| `YOUTUBE_REDIRECT_URI` | for YouTube | `https://<site>/api/youtube/callback`. |
| `YOUTUBE_API_KEY` | for the daily job | YouTube Data API key used by the YouTube-ID fixer. |
| `CRON_SECRET` | for the daily job | Any long random string, e.g. `openssl rand -hex 32`. |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | for Spotify | Spotify developer app. Used for song search in "Add song" (app token) and for saving sets as Spotify playlists (user connection). `SPOTIFY_REDIRECT_URI` is optional (default `https://<request host>/api/spotify/callback`). Apple Music search needs no key. |
| `LEGAL_ORG_NUMBER`, `LEGAL_ADDRESS` | yes | Shown in the privacy policy and terms; missing values render as red placeholders. `LEGAL_ENTITY_NAME` defaults to `Creatorhub AS`, `LEGAL_CONTACT_EMAIL` to `support@mosaicbeats.app`. |
| `ANTHROPIC_API_KEY` | for AI picks | Claude API key (console.anthropic.com) for `/api/ai/picks` (Claude Haiku 5.5). Without it the app shows its local picks. |
| `CORS_ALLOWED_ORIGINS` | no | Comma-separated extra web origins allowed to call the API. Not needed for the site itself. |
| `LOG_LEVEL` | no | Pino level, default `info`. |

## 2. External services that point at the API

Replace `<site>` with the Netlify URL (or custom domain):

- **Clerk** → Webhooks: endpoint `https://<site>/api/clerk/webhook`, event `user.deleted`. Copy its signing secret into `CLERK_WEBHOOK_SIGNING_SECRET`.
- **Google Cloud** → OAuth client → Authorized redirect URIs: `https://<site>/api/youtube/callback`.
- **Spotify** → developer dashboard → your app → Redirect URIs: `https://<site>/api/spotify/callback`. Spotify apps start in *development mode*, where only users you add under *User Management* can connect; request extended quota before launch so every user can save playlists. Search works for everyone either way.
- **Clerk** → User & authentication → Social connections → **Apple**: enable it with *native* Sign in with Apple for bundle id `com.mosaicbeats.app` (Apple Team ID, Key ID and the Sign in with Apple private key from the Apple Developer account). EAS turns on the Sign in with Apple and NFC capabilities for the bundle id automatically on the next build.
- **App Store Connect / Google Play Console** → privacy policy URL `https://<site>/api/privacy` (or `/privacy`, which redirects there).

## 3. Database

Apply the schema to a new database with:

```bash
DATABASE_URL='postgres://…new…' pnpm --filter db push
```

To move existing data (user profiles, YouTube connections, caches) from the current Postgres (Clever Cloud) to the new one, copy only the `mosaic_beats` schema:

```bash
pg_dump --no-owner --no-privileges --schema=mosaic_beats "$OLD_DATABASE_URL" > mosaic_beats.sql
```

```bash
psql "$NEW_DATABASE_URL" -v ON_ERROR_STOP=1 -f mosaic_beats.sql
```

Then point `DATABASE_URL` on Netlify at the new database and redeploy. Copy `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` from the old environment as well (see the table). Delete `mosaic_beats.sql` afterwards — it contains personal data.

Schema changes are not applied on deploy: run `pnpm --filter db push` against the production database when `lib/db/src/schema` changes.

**Run it now for this release.** It creates `spotify_connections`, `account_devices`, `guest_request_sessions`, `guest_requests` and `push_tokens` (guest requests and push notifications no longer work from memory). Earlier versions of `drizzle.config.ts` lacked `schemaFilter: ["mosaic_beats"]`, so `db push` silently did nothing; check the plan it prints before confirming, especially that it doesn't want to drop or rename existing tables.

## 4. Scheduled job

`artifacts/api-server/netlify/functions/youtube-id-fix.mts` runs daily at 04:17 UTC and starts the background function `youtube-id-fix-background` (up to 15 minutes), which fixes broken YouTube IDs within the API quota. It only runs on the published production deploy; run it on demand from *Logs & metrics → Functions → youtube-id-fix → Run now*. A manual trigger is also available: `POST /api/internal/youtube-id-fix-cron` with `Authorization: Bearer <CRON_SECRET>`.

## 5. Mobile app (EAS)

One-time setup, from `artifacts/mobile`:

```bash
npx eas-cli login
```

```bash
npx eas-cli init
```

`eas init` creates the Expo project and writes its ID into `app.json` — commit that change. Then, on expo.dev → the project → *Environment variables*, add for each environment (development, preview, production):

- `EXPO_PUBLIC_API_BASE_URL` = `https://<site>`
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` = the Clerk publishable key

The RevenueCat public SDK keys are in `eas.json`.

Build and submit:

```bash
npx eas-cli build --profile production --platform all
```

```bash
npx eas-cli submit --profile production --platform all
```

Use `--profile preview` for internal test builds and `--profile development` for a development client.

## Local development

```bash
pnpm install && pnpm --filter @workspace/api-spec codegen
```

- API: `DATABASE_URL=… pnpm --filter @workspace/api-server dev` (port 3001; reads `.env` via `load-env.ts`).
- DJ dashboard: `pnpm --filter @workspace/dj-dashboard dev` (port 19966, proxies `/api` to `http://localhost:3001`; needs `VITE_CLERK_PUBLISHABLE_KEY`).
- Landing page: `pnpm --filter @workspace/commercial-video dev` (port 3003).
- Mobile: copy `artifacts/mobile/.env.example` to `.env`, then `pnpm --filter @workspace/mobile dev`. On a phone, set `EXPO_PUBLIC_API_BASE_URL` to your computer's LAN address (`http://192.168.x.x:3001`) or to the Netlify site.
- Everything the Netlify build does: `pnpm run build:netlify`, output in `netlify-dist/`.
