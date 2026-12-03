# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Mosaic Beats** — multicultural wedding & event music planning platform. Repo dir is `mosaic-sounds`; README title is "Sound-Planner"; the user-facing brand is **Mosaic Beats**. The most thorough product-level doc lives in `docs/product.md` (548-song DB, 9 event types, 32+ cultures, 6 UI languages, feature list, AsyncStorage keys, key file paths). Read it before making product-shaped decisions.

## Package manager — pnpm only

The root `preinstall` hook deletes `package-lock.json`/`yarn.lock` and exits non-zero if invoked by anything other than pnpm. Always use `pnpm`. Node 24, TypeScript 5.9, pnpm workspaces.

Shared dependency versions are pinned via `catalog:` in `pnpm-workspace.yaml` (React 19, Vite 7, Tailwind 4, drizzle-orm, zod, framer-motion, lucide-react, tanstack/react-query, etc.). When adding a shared dep, prefer adding it to the catalog and referencing `catalog:` from the artifact's `package.json` rather than pinning a separate version. `minimumReleaseAge: 1440` (24h) is enforced — brand-new package versions are rejected.

TypeScript uses `customConditions: ["workspace"]`, so workspace packages export `.ts` sources directly; the build does not pre-compile lib/* before consuming them. `noEmitOnError` is on; strict null checks are on; `strictFunctionTypes` and `noUnusedLocals` are off.

## Repo layout

```
artifacts/             apps — each is an installable pnpm package, scripts live here
  mobile/              Expo SDK 54 / React Native 0.81 / Expo Router v6 (Metro on 8081)
  dj-dashboard/        React 19 + Vite 7 + Tailwind 4, full-screen DJ console (port 19966)
  api-server/          Express 5 + Drizzle + Postgres + Zod, esbuild-bundled (port 3001); Netlify functions in netlify/functions
  commercial-video/    Vite landing page (port 3003)
lib/                   shared workspace packages
  db/                  Drizzle schema + pool, single source of truth for SQL
  api-spec/            openapi.yaml — source of truth for the API contract
  api-zod/             GENERATED zod validators (orval output, do not hand-edit)
  api-client-react/    GENERATED TanStack Query hooks + fetch client (orval output)
scripts/               internal repo automation (build-netlify.mjs)
docs/                  product.md (feature-level doc), deployment.md (Netlify, EAS, env vars, database)
```

## Common commands

### Root

```bash
pnpm install                  # bootstrap
pnpm --filter @workspace/api-spec codegen   # generated client/validators are not committed — run before typecheck/build
pnpm typecheck                # lib/* (via tsc --build) + artifacts (--if-present)
pnpm build                    # typecheck, then recursive build of every artifact
pnpm test                     # Vitest in api-server and mobile (see Tests below)
pnpm run build:netlify        # what Netlify runs: codegen, typecheck, functions, web apps → netlify-dist/
```

### Per-artifact (use `--filter`)

```bash
pnpm --filter @workspace/mobile dev          # expo start — reads artifacts/mobile/.env (see .env.example)
pnpm --filter @workspace/dj-dashboard dev    # Vite dev on 0.0.0.0
pnpm --filter @workspace/api-server dev      # esbuild bundle then run dist/index.mjs (needs DATABASE_URL; PORT defaults to 3001)
pnpm --filter @workspace/commercial-video dev

pnpm --filter @workspace/<name> typecheck    # tsc --noEmit for one artifact
pnpm --filter @workspace/<name> build        # build that artifact
```

API server `dev` is `pnpm run build && pnpm run start` — it does NOT hot-reload; re-run on changes. The build output is a single bundled `dist/index.mjs`; native/optional modules are externalized (`build.mjs`). Mobile reads `EXPO_PUBLIC_API_BASE_URL` (the Netlify site, or the local API), `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` and the RevenueCat public keys; see `artifacts/mobile/.env.example`. The DJ dashboard dev server proxies `/api` to `API_PROXY_TARGET` (default `http://localhost:3001`).

### Database

Drizzle, dialect `postgresql`. `DATABASE_URL` required.

```bash
pnpm --filter db push          # apply schema (safe, interactive on destructive changes)
pnpm --filter db push-force    # apply schema with --force (skip prompts — destructive ok)
```

Schema changes are not applied automatically on deploy: run `pnpm --filter db push` against the production `DATABASE_URL` when `lib/db/src/schema` changes.

### API codegen

`lib/api-spec/openapi.yaml` is the API contract. Regenerate both client and validators with:

```bash
pnpm --filter @workspace/api-spec codegen
```

This writes to `lib/api-client-react/src/generated/` (TanStack Query hooks, react-query mode, baseUrl `/api`, custom-fetch mutator) and `lib/api-zod/src/generated/` (zod schemas with coerce for query/param, `useDates: true`). Both `generated/` dirs are deleted and rewritten on each run — never hand-edit them. When adding an endpoint, edit `openapi.yaml` first, run codegen, then implement the route in `artifacts/api-server/src/routes/`.

### Tests

Vitest (catalog version) in `artifacts/api-server/test` and `artifacts/mobile/test`; run `pnpm test`. API tests that need Postgres are skipped unless `TEST_DATABASE_URL` points at a disposable database with the schema pushed (`DATABASE_URL=$TEST_DATABASE_URL pnpm --filter db push-force`). External APIs (Spotify, Apple, Claude) are mocked with `mockFetch` from `test/helpers.ts`. Mobile tests cover pure logic only; native modules are aliased to `test/native-stub.ts`.

## Architecture notes

### Three-layer API contract

`openapi.yaml` (lib/api-spec) → orval → `@workspace/api-zod` + `@workspace/api-client-react`. The orval config (`lib/api-spec/orval.config.ts`) forces the API title to `"Api"` because exports assume `generated/api.ts`. The spec documents the endpoints the server validates with the generated zod schemas (health, music search, Spotify, AI picks); older routes (auth, app state, YouTube, guest requests, push, legal) are defined only in `src/routes`. The apps call the API with hand-written `fetch` helpers (`artifacts/mobile/lib/*.ts`), not the generated hooks. Use named component schemas for request bodies — inline ones collide in the generated types.

### API server

Express 5 mounted under `/api` (`src/app.ts`). Routes are registered in `src/routes/index.ts`: `health`, `ai-picks`, `album-art`, `auth`, `youtube`, `app-state`, `song-preview`, `guest-requests`, `privacy`, `push`, `song-overrides`, `spotify` (which also serves `/music/search`). Logger is pino with HTTP middleware. Entry point (`src/index.ts`) loads env via `load-env.ts`, then dynamically imports `app` + `logger` to ensure env is hydrated first.

Auth uses **Clerk** (`@clerk/express`). `src/lib/auth.ts` verifies the Clerk session JWT in the `Authorization: Bearer` header via `verifyToken(token, { secretKey })`, then loads the Clerk user via the Backend SDK. Required env: `CLERK_SECRET_KEY`. There is no local users/sessions table — Clerk is the source of truth for identity. A parallel anonymous-user track is keyed by `clientId` (cookie/header from the mobile app). `POST /api/auth/sync` calls `mergeClientStateIntoAccount` to attach anon profile state to a Clerk user on first sign-in. `POST /api/clerk/webhook` (mounted before global JSON parser in `app.ts` because Svix needs raw body) verifies the Svix signature with `CLERK_WEBHOOK_SIGNING_SECRET` and handles `user.deleted` cleanup.

### Database schema

One Postgres schema, `mosaic_beats`, defined entirely in `lib/db/src/schema/mosaic-beats.ts` (`drizzle.config.ts` sets `schemaFilter: ["mosaic_beats"]` — without it drizzle-kit ignores the schema). Main tables: `client_profiles` (anon, keyed by clientId), `account_profiles` and `youtube_connections` / `spotify_connections` (keyed by Clerk user ID, no FK; refresh tokens encrypted via `src/lib/secure-tokens.ts`), `account_devices` (which client ids an account used, so account deletion removes every device copy), `guest_request_sessions` / `guest_requests` (owner-secret protected), `push_tokens`, plus caches (`album_art_cache`, `song_preview_cache`, `song_youtube_overrides`). Both profile tables store the entire app state as a `jsonb` blob with a `state_version` integer — schema migrations of the profile blob happen in app code, not SQL. `lib/db/sql/` holds reference SQL dumps; they are not authoritative.

### Mobile app — Expo Router v6

Entry: `app/_layout.tsx`. Provider order from the outside in: `ClerkProvider` (token cache via `expo-secure-store`) → `SafeAreaProvider` → `ErrorBoundary` → `QueryClientProvider` → `GestureHandlerRootView` → `AppProvider` → `SubscriptionProvider` (RevenueCat) → `ThemeProvider` → `PlaybackProvider`. `MiniPlayer` and `TutorialOverlay` are rendered as siblings to the navigator. Search index (`constants/searchIndex.ts`) is warmed once after first paint. Requires `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.

`context/AppContext.tsx` is the master state hub: preferences, sets, likes, played, custom songs, custom moments, folders, avoid list, request log, AI suggestion cache. It hydrates from AsyncStorage on mount, migrates legacy keys (`LEGACY_STORAGE_KEYS` in `lib/profile-state.ts`) into the single profile-state blob, and syncs to the API server. Clerk hooks (`useAuth`, `useUser`, `useOAuth({ strategy: "oauth_google" })`) are mirrored through a `clerkRef` so derived callbacks (`getToken`, `persistNow`) keep stable identities — without this, bootstrap fires on every render. **When changing AsyncStorage shape, update the migration in `profile-state.ts` (`APP_STATE_VERSION`, `normalizeProfileState`) — do not silently change the schema; older installs in the wild rely on this.**

Sign-in is optional (the app works fully anonymously). `signInWithApple()` (iOS, native button via Clerk's `useSignInWithApple` + `expo-apple-authentication`) and `signInWithGoogle()` (Clerk OAuth) share `runSignIn`: `setActive({ session })` → `POST /api/auth/sync` (merges anon clientId state into authenticated account state). UI: `components/SignInOptions.tsx`. Sign-out: `clerkSignOut()` then re-fetches anon state. YouTube linking (`app/auth/youtube.tsx`) is a separate third-party-API OAuth flow, NOT user authentication — still uses the API server's `/youtube/start` → `/youtube/callback` flow.

### Data files

`artifacts/mobile/constants/data.ts` (songs s1–s303, WEDDING_MOMENTS, CULTURES, EventType, helpers) and `data-extended.ts` (s304–s548) are hand-curated. New songs must follow the same `Song` shape (id, title, artist, youtubeVideoId, energyScore, dholScore, danceability, moments[], cultureTags[], languageTags[], tags[], familyFriendly, bpmRange?). The 6 UI languages (`en`, `nb`, `hi`, `pa`, `ur`, `ta`) and all 9 event types are translated in `constants/i18n.ts` — adding a new event type or language requires updates across `i18n.ts`, `data.ts`'s moment helpers, and the onboarding screens.

`EventType` is defined once in `constants/data.ts` and re-exported from `lib/profile-state.ts`. Don't redeclare it.

### DJ Dashboard ↔ mobile handoff

Mobile's "Open in DJ Dashboard" share encodes the set as base64 JSON into the URL hash: `https://.../#<base64 JSON>`. The web app parses `location.hash` on load. Don't break the encoding/decoding contract on either side; either both apps update, or neither does.

### Hosting

Everything web-facing is one Netlify site in CreatorHub's team (`netlify.toml` at the repo root): the landing page at `/`, the DJ dashboard at `/dj-dashboard/` (the mobile handoff URL), and the API at `/api/*` as Netlify Functions. `artifacts/api-server/build-netlify-functions.mjs` pre-bundles `netlify/functions/*.mts` with esbuild into `netlify/functions-dist/` because the workspace packages export TypeScript source, which Netlify's file tracing would not compile. `/api/ai/picks` (Claude Haiku 5.5 via `@anthropic-ai/sdk`, logic in `src/lib/ai-picks.ts`) is its own rate-limited function (`ai-picks.mts`, excluded from `api.mts`); the mobile home screen shows local picks first and swaps in the AI result, so the endpoint may fail without breaking the feature. The daily YouTube-ID fix is a scheduled function that starts a background function (scheduled functions are limited to 30 s). Postgres is external (`DATABASE_URL`). The mobile app is built and submitted with EAS (`artifacts/mobile/eas.json`). Env vars and setup: `docs/deployment.md`.

## Conventions worth following

- Generated code lives only in `lib/api-zod/src/generated/` and `lib/api-client-react/src/generated/`. Treat them as build output; regenerate via the codegen command, never edit by hand.
- New API endpoints: edit `openapi.yaml` → `pnpm --filter @workspace/api-spec codegen` → implement in `artifacts/api-server/src/routes/` and register in `routes/index.ts`. Routes that need raw request body (e.g. webhook signature verification) must be mounted in `app.ts` BEFORE the global `express.json()` middleware.
- New shared dep: add to `pnpm-workspace.yaml` `catalog:` and reference `catalog:` from artifact `package.json` unless there's a reason to pin per-artifact.
- New AsyncStorage data: extend `AppProfileState` in `lib/profile-state.ts`, bump `APP_STATE_VERSION` if migration is needed, update `normalizeProfileState`.
- Authenticated calls from mobile: take a `getToken: GetToken` parameter (from `useApp().getToken` → wraps Clerk's `useAuth().getToken`). Don't read tokens from AsyncStorage — Clerk owns session lifetime.
- API runs as a Netlify function: add routes to the Express app as usual; they are served under `/api/*` by `artifacts/api-server/netlify/functions/api.mts`. Never keep state in memory (instances don't share it) — store it in Postgres.
- All visible text goes through `tr("English text", { vars })`: `const tr = useTr()` from `hooks/useTr.ts` in components (`makeTr(lang)` outside React, `useAppLocale()` for dates). Keys are the English text, written as plain literals inside `tr(...)` — use `cond ? tr("A") : tr("B")`, not `tr(cond ? "A" : "B")` — and static arrays mark their text with `msg("…")` and render `tr(item.label)`. Data from `constants/data.ts` (moment labels/subtitles/descriptions/energy profiles, culture and language names) is shown via `tr(moment.label)`, song tags via `tagLabel(tr, tag)`. Translations live in `constants/locales/{nb,hi,pa,ur,ta}.ts`; `test/ui-strings.test.ts` fails when a key used in code or data is missing from any of them or has different `{placeholders}` (`MISSING_KEYS_OUT=/path.json` dumps the missing keys). Don't use `textTransform: "capitalize"` on translated text. Onboarding/consent/event names use the typed `constants/i18n.ts`. Urdu has no right-to-left layout yet (text renders RTL, the layout does not mirror).
- Audio previews use `expo-audio` (`context/PlaybackContext.tsx`); `expo-av` is removed. Songs may have an empty `youtubeVideoId` (imports): use `youTubeUrlForSong` / `songThumbnailUri` from `lib/song-overrides.ts`, never build YouTube URLs by hand.
- Brand colors are tokenized (`#0F0708` bg, `#C8102E` crimson, `#D4A017` gold, `#FAF0E6` warm-white text). Use the existing tokens rather than introducing new hex values.
