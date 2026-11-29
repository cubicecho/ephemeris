# AGENTS.md — Ephemeris

## Project Overview

Ephemeris is a minimal daily journal: one entry a day, some words and a mood from
1 to 5. That is the whole product. One monorepo (npm workspaces) with three
packages — `app/` (frontend), `server/` (GraphQL API), `db/` (schema and
connection) — and one container serves all of it.

There are no tags, no search, no attachments, no reminders, no streaks. The mood
column exists so that **personal-dashboard** and **eunomia** can eventually
correlate how someone felt against what else their day contained; that
integration is not built here, and nothing in this repo reaches out to them.

## Tech Stack

| Layer    | Technology                                       |
| -------- | ------------------------------------------------ |
| Frontend | React 19, Vite 7, react-router, Apollo Client 4   |
| UI       | Tailwind CSS v4, shadcn/ui + cubeui, Radix UI     |
| Forms    | TanStack Form, through cubeui's `useAppForm`      |
| API      | graphql-yoga 5 on Express 5, GraphQL              |
| Database | Drizzle ORM + PostgreSQL (`postgres-js`)          |
| Auth     | better-auth (magic link, OIDC through `@better-auth/sso` + `@cubicecho/better-auth-oidc-pairing`), served as GraphQL by `@cubicecho/graphql-better-auth` |
| Testing  | Vitest, PGlite as an in-memory Postgres fixture; Storybook stories run in Chromium |
| Linting  | Biome (formatter + linter)                        |
| Runtime  | Node.js 26+, ESM (`"type": "module"` throughout)  |

## Project Structure

```
ephemeris/
├── app/                     # Frontend (Vite SPA, built to app/dist)
│   ├── .storybook/          # main.ts, and preview.tsx: the providers around every story
│   ├── vitest.stories.config.ts  # The Vitest project that runs the stories in Chromium
│   └── src/
│       ├── __generated__/   # Generated GraphQL types (do not edit, not committed)
│       ├── components/
│       │   ├── ui/          # shadcn/ui + cubeui primitives — vendored, not linted
│       │   ├── app-shell/   # app-layout (the SidebarLayout chrome), sidebar-link
│       │   ├── entries/     # recent-days, entry-form (the editor and its two documents)
│       │   ├── mood/        # mood-scale, mood-field (the scale bound to a form)
│       │   ├── sso/         # sign-in-options (the login page's first query), sso-setup (Settings' query, the window), sso-sign-in,
│       │   │                #   pair-sso-form, sso-settings (Settings' card), sso-fixtures (ssoServer, the stories' mock)
│       │   └── *.tsx        # cubeui shells (SidebarLayout, PageLayout, CardLayout, LoadState, app-form, …)
│       ├── routes/          # login, verify (a magic link lands), sso (an OIDC sign-in lands), journal (a day), settings (sign-in)
│       ├── lib/             # apollo, auth, query, day + date, mood, cn()
│       ├── testing/         # story-mocks: the mocked server answers stories share
│       └── main.tsx         # Providers + the router
├── server/                  # GraphQL API (port 3005)
│   ├── __generated__/       # Generated SDL (not committed)
│   └── src/
│       ├── index.ts         # Entry point: wait for Postgres, migrate, listen, stop on a signal
│       ├── core/            # What every folder may import, and which imports none of them
│       │   ├── preflight.ts     # Boot guards — imported first, on purpose
│       │   ├── preload-env.ts   # Loads the root env files ahead of the imports (codegen)
│       │   ├── defaults.ts      # Every tunable value, as plain frozen data
│       │   ├── config.ts        # Every env var, read at call time, over those defaults
│       │   ├── errors.ts        # ErrorCode and the one factory per code
│       │   ├── context.ts, validation.ts, wire.ts
│       ├── http/            # app.ts (createApp), health.ts, static.ts, shutdown.ts, sso.ts (the two OIDC browser legs)
│       ├── graphql/
│       │   ├── build-schema.ts  # createSchema(db) — buildSchema + extensions
│       │   ├── tenancy.ts       # Row scope, server-owned columns and which writes exist
│       │   ├── operation-limits.ts  # Depth, alias and cost limits on one operation
│       │   ├── write-guards.ts  # writtenRows: what every table's write hooks share
│       │   └── handler.ts, schema.ts, logger.ts, write-schema.ts
│       ├── auth/
│       │   ├── better-auth.ts   # createAuth(db, opts): the better-auth instance (and its setup window), sessionUserId
│       │   ├── endpoints.ts     # better-auth's endpoints as GraphQL, with Ephemeris's rules in each `around`
│       │   ├── resolvers.ts     # authConfig: which ways of signing in the login page shows
│       │   ├── admin.ts         # isAdmin, claimFirstAdmin, hasUsers; the setup window and mayChangeSignIn
│       │   └── throttle.ts, rate-limit.ts
│       ├── sso/             # resolvers.ts (ssoSetup, pairSso, unpairSso over the plugin), migrate.ts (the boot move from oidc_settings)
│       ├── entries/         # hooks.ts (the onWrite hook), input.ts (the mood scale and the body limit)
│       └── __tests__/       # Server tests, in the same folders as what they test
├── db/
│   ├── drizzle/             # Generated migrations (committed)
│   └── src/
│       ├── models/          # users, entries; better-auth's sessions, accounts, verifications; sso-providers; oidc-settings
│       ├── relations.ts     # defineRelations config (drives the GraphQL schema)
│       ├── defaults.ts      # Connection and retry timings, as plain frozen data
│       ├── ssl.ts           # isPrivateHost, requiresSsl: TLS for a public host, not for a LAN or compose one
│       ├── wait.ts          # waitForDatabase: retry until Postgres answers
│       └── index.ts         # DB singleton + re-exports
├── .github/workflows/       # ci.yml (check, migrations, boot), release.yml (semantic-release + images)
├── Dockerfile               # node:26-slim; the `test` stage runs the suite
├── docker-compose.dev.yml   # Infrastructure only — Postgres. Never the app.
├── .env.local.example       # Per-machine overrides; how to develop against docker.lan
└── docker-compose.yml       # The whole stack: the published image, or this checkout with --build
```

## Commands

```bash
npm run dev              # server (3005) + Vite dev server (3000, proxies /graphql)
npm run db:up            # Postgres on this machine, 127.0.0.1:5437
npm run db:up:lan        # the same file on the docker.lan host, published on its LAN address
npm run db:generate      # new migration from a schema change
npm run db:migrate       # apply migrations
npm run codegen          # GraphQL types for both server and app
npm run check            # codegen + biome + tsc --noEmit, all three workspaces
npm test                 # Vitest: server and db, components, then every story in Chromium
npm run storybook        # Storybook on 6006
```

`npm run check` is the gate. Run it and `npm test` before saying a change is done.
The stories need a browser once per machine: `npx playwright install chromium`.

## How the API is built

**The GraphQL schema is generated from the Drizzle schema.** There are no
hand-written CRUD resolvers: `buildSchema(db, config)` from
`@vantreeseba/drizzle-graphql` produces queries, filters, aggregates, relation
fields and — here — the writes too, for every table in `db/src/relations.ts`.

- **`relations.ts`, not `schema.ts`, is what the library reads.** A table with no
  entry there gets no relation fields.
- **Generated writes are on for `entries` and off for `users`.** `features` in
  `tenancy.ts` is a per-table predicate. A journal entry genuinely is CRUD; a
  user row is created by signing in and by nothing else.
- **`upsert` is not on by default — this app turns it on**, and that single
  feature flag is the reason there is no hand-written `saveEntry`. See the
  invariant below.
- **Only what CRUD cannot express is added by hand, and all of it is sign-in.**
  better-auth's own endpoints (`auth/endpoints.ts`, through
  `@cubicecho/graphql-better-auth`), `authConfig` (`auth/resolvers.ts`) and
  pairing a provider (`sso/resolvers.ts`). `entries/hooks.ts` is not a resolver:
  it is an `onWrite` hook on the generated mutations.
- **better-auth's tables, `sso_providers` and `oidc_settings` are not in the schema.** `exclude`
  in `tenancy.ts` keeps them out: sessions, pending links and a client secret are
  credentials, reached only through better-auth's endpoints.
- **Ids are `UUID`, not `ID`.** The generated scalar, and what hand-written SDL
  has to declare too, or a variable will not typecheck against it.

## Rules that carry weight

**One entry per person per day, enforced in three places that must agree.** The
unique constraint `uq_entries_user_date` on `(user_id, entry_date)`, the
`upsertEntry` conflict target `[userId, entryDate]` in
`components/entries/entry-form.tsx`, and
the `key={date}` that remounts the page when the day changes. The client never
asks whether today already has an entry — it saves, and the conflict target
decides whether that was an insert or an edit. Change the constraint and the
mutation silently starts writing duplicate days.

**`userId` is stamped, never accepted — but it is still statable as a conflict
target.** `contextValues` in `tenancy.ts` removes `userId` from the generated
Create and Update inputs and fills it from the session. It does *not* remove it
from `EntryConflictTarget` (only `exclude` would), which is exactly what makes
`onConflict: { target: [userId, entryDate] }` expressible by a client that has no
way to say what its own user id is. This is load-bearing; `entries.test.ts` has a
case for each half.

**Every table needs a `scope` entry.** `server/src/graphql/tenancy.ts` maps each table to
a `RowScope` that is ANDed into the SQL of every generated read, update and
delete. A table missing from `scope` is visible across tenants, and nothing else
in the code will say so. `tenancy.test.ts` fails when you forget — do not delete
the test to make it pass. A table that is never served goes in `AUTH_TABLES` or
`SERVER_TABLES` instead, which `exclude` keeps out of the schema altogether.

**A journal day is a calendar day, not an instant.** `entryDate` is a Postgres
`date` in `{ mode: 'string' }`, so it crosses the wire as `YYYY-MM-DD` in both
directions and is never converted to a timestamp. On the client, every date goes
through cubeui's `app/src/lib/day.ts` (`today`, `parseDay`, `addDays`, `formatDay`),
which reads today in the browser's zone and never turns a day into an instant —
because `new Date('2026-09-15')` parses as **UTC** midnight, which is the 14th for
anyone west of Greenwich, and that bug shows up as "yesterday's entry is today's".
`app/src/lib/date.ts` keeps only the page title's wording (`dayTitle`). A screen that
stays open reads today with `useToday()`, which moves on at midnight; the page stays
on the day in its URL, and only `/`'s redirect follows the clock. `vitest.config.ts`
pins `TZ` west of Greenwich so the date tests mean something.
`codegen.ts` maps the `Date` scalar to `string` for the same reason.

**The mood scale lives in three places and is 1–5 in all of them.** The check
constraint `ck_entries_mood_range` in `db/src/models/entries.ts`, `MOOD_MIN` /
`MOOD_MAX` in `server/src/entries/input.ts`, and `MOODS` in
`app/src/lib/mood.ts`. The database is the guarantee; the hook exists only so a
caller who sent `6` is told the scale rather than handed `violates check
constraint`. Widening the scale means all three — and a fourth, now that the
scale is drawn as a colour ramp rather than a number: `--mood-1`..`--mood-5` in
`app/src/index.css`, defined once per theme and exposed to Tailwind through
`@theme inline`. They are the only colours that file defines; the rest of the
palette is cubeui's, imported from `app/cubeui-tokens.css`. A step with no token draws nothing at all.

**`mood` is `integer`, not the `smallint` the range would justify.**
drizzle-graphql maps `PgInteger` to `Int` and lets `smallint` fall through to
`Float`. A mood of `3.5` that typechecks is a worse trade than two bytes a row.

**A mood is drawn as its place on the ramp, never as its number.** `MOODS` in
`app/src/lib/mood.ts` carries the swatch class beside the word, and
`components/mood/mood-scale.tsx` is the only thing that draws either —
`MoodDot` for a recorded day in the sidebar and the cards, `MoodSpectrum` for the
picker. Two things there are load-bearing. The swatch class repeats itself under
`focus-visible:` because cubeui's bare `RadioGroupItem` ships a
`focus-visible:bg-hover` and `tailwind-merge` only resolves a conflict within one
variant, so an unprefixed `bg-mood-3` loses its colour the moment the step takes
keyboard focus. And every step of the picker stays at
full colour, with the ring alone marking the choice: dimming the other four
washes the ramp to pastel on the light background and to mud on the dark one,
where steps 1 and 2 become the same brown.

**`mood` is nullable and that is not an oversight.** A day someone wrote about
without rating is a complete entry. Anything consuming this data for correlation
has to treat "not recorded" as absent, not as a middling 3.

**The `onWrite` hook runs inside the mutation's transaction.** A throw rolls the
write back, so there is no window between the check and the write. `writtenRows`
(`graphql/write-guards.ts`) normalises the four shapes a write can arrive in (`values` as a row or a list,
`set`, `updates[].set`); a delete writes nothing and is not checked.

**Sign-in is better-auth, and sessions are rows in Postgres.** `createAuth(db,
opts)` is a factory, not a singleton: the instance travels on the context
(`ctx.auth`), built once at boot (`index.ts`) and never rebuilt, and tests build
the real one over PGlite with its links captured. Sessions go to the client as a token
it sends back as `Authorization: Bearer` (the `bearer` plugin); there are no
cookies but the OIDC state cookie, and better-auth's REST routes are not
mounted. A link or a provider, never a password. The secret is
`BETTER_AUTH_SECRET`; `JWT_SECRET`, the older name, is still read when it is
unset. Moving from the hand-signed JWTs invalidated every session once.

**`SECURE_LOCAL_NET` is the ecosystem's word for a trusted network**, and here it
means sign-in needs no link: `signInMagicLink` returns a live session for
whatever address it is handed, and the login page uses it (`if (link.token)`).
`AUTH_MAGIC_LINK=false` is the older, narrower spelling and still works;
`magicLinkRequired()` in `core/config.ts` is where the two meet. Both make an email
address the entire credential, so neither belongs on a reachable instance, and
preflight refuses either one with an `APP_URL` that is not a private address
(`isPrivateHost`) unless `I_KNOW_SECURE_LOCAL_NET_IS_PUBLIC=true`. The account is
made through better-auth's adapter (`$context.internalAdapter`, an internal API
that `endpoints.test.ts` exists to catch breaking), so it is the same row a
later link or provider sign-in finds. Ephemeris ships no mail provider: the log
is the delivery channel, and `EXPOSE_MAGIC_LINK` returns the link in the
response (captured per call by `withSentLinks`) so a single-user instance can
sign in at all.

**`UNAUTHENTICATED` means the session expired.** The client drops its token on it
and redirects to `/login`. A bad magic link or a spent one-time token is
`BAD_USER_INPUT` (`refusedAs` in `auth/endpoints.ts`, over the 401 better-auth
would map to UNAUTHENTICATED) — it must not sign anyone out. Signing out calls
`signOut`, which deletes the session row, and drops the token whatever the
server answers.

**OIDC sign-in is `@better-auth/sso`, with providers kept by
`@cubicecho/better-auth-oidc-pairing`.** Several providers, each an `sso_providers`
row the plugin reads per sign-in, so the instance is built once at boot and a
pairing signs in at once. Building it reads nothing from the database; `index.ts`
calls `auth.api.listOidcProviders` once at boot so a bad table, or a clash over the
`oidc` id, stops the boot rather than the first sign-in. Rules that are easy to break:

- **The environment's provider is the plugin's `pinned`**, under the id `oidc`,
  from `OIDC_ISSUER`/`OIDC_CLIENT_ID`/`OIDC_CLIENT_SECRET` (`envOidcProvider()` in
  `core/config.ts`). It is one more button, listed as `ENV`, never unpaired from
  the app (`SET_BY_ENVIRONMENT`), and paired providers sit beside it under ids of
  their own. **Only `index.ts` passes `pinned`** (the provider, or `null`, which
  deletes one an earlier boot wrote). Every other instance leaves it out entirely:
  `auth/endpoints.ts` builds one only to describe the GraphQL fields, also at
  codegen, and `pinned: null` there would delete the real row. In tests, every
  instance over one database must agree on it (`createTestAuth(db, { pinned })`).
- **A client secret is required.** `@better-auth/sso` has no public-client auth, so
  preflight refuses `OIDC_ISSUER` without `OIDC_CLIENT_SECRET`.
- **The redirect URI is `<SERVER_URL>/api/auth/sso/callback/<id>`** (`oidcRedirectUri`),
  `/api/auth/sso/callback/oidc` for the environment's, which the boot log prints
  under `[sso]`. Until the move to the plugin it was `/api/auth/callback/oidc`; an
  alias cannot help, because sso sends the new URI as `redirect_uri`. Every place
  that names it (README, `.env.example`, compose) changes together.
- **The two browser legs are the plugin's routes** on `auth.handler`, carried by
  `http/sso.ts` under `SERVER_URL`: the start at `/api/auth/oidc-pairing/sign-in/<id>`
  (`ssoSignInUrl`, absolute because in development the server is not the app's
  origin) and the callback. The start route answers an unknown id with
  `/login?error=sso_off` itself, so the login page can say the button is gone. The
  callback ends on the app's `/auth/sso?token=…` with a one-time token, never a
  session cookie, and `verifyOneTimeToken` (the plugin's `verifyOidcSignIn`, renamed
  by graphql-better-auth's `fieldName`) swaps it for the bearer session.
- **`trustedOrigins` is `[APP_URL's origin]`** and the plugin adds each provider's
  origins beside it (better-auth merges the two), which is what lets a sign-in end
  on the app's origin in development.
- **Names are the plugin's.** A new OIDC account takes `name`, else
  `preferred_username`, else the address's local part. There is no
  `user.create.before` hook here; one that filled in a blank name would get there
  first and lose the username, so if one is added it must leave a blank name alone
  on `/sso/` paths.
- **`oidc_settings` is read only by the boot move** (`sso/migrate.ts`): a pairing
  kept the old way moves its client to the new callback at the provider (RFC 7592,
  on the origin it was paired on) and becomes a provider row, never under `oidc`, so
  an instance with both keeps both. A provider that refuses leaves the instance to
  pair again; one that can't be reached keeps the row for the next start. The
  table is dropped in a later release.

**Who may pair is load-bearing** (`mayChangeSignIn` in `auth/admin.ts`, which the
plugin asks with the session it reads from the request's headers): the admin, at
any time, from Settings; with no accounts, anyone, but only within the setup
window, `AUTH_DEFAULTS.ssoSetupWindowMinutes` after the server started
(`startedAt` is captured first thing in `index.ts` and passed to `createAuth`,
whose instance carries `setupWindow`). Past it the login page says to restart the
server, or sign in by link and pair from Settings. The admin is the first account
created, via `claimFirstAdmin` in `databaseHooks`, and on an upgraded instance the
earliest one (a backfill migration). Otherwise a stranger could pair a provider of
their own and, with account linking by address, sign in as anyone. `pairingError`
(`sso/resolvers.ts`) maps the plugin's codes, passed on as `extensions.reason`:
`NOT_ALLOWED_TO_PAIR` is FORBIDDEN (reason `SETUP_WINDOW_CLOSED` when there are no
accounts), `SET_BY_ENVIRONMENT` FORBIDDEN, `ALREADY_PAIRED` and
`TOO_MANY_PROVIDERS` CONFLICT, `NO_SUCH_PROVIDER` NOT_FOUND, `RATE_LIMITED`
TOO_MANY_REQUESTS, and the other pairing failures BAD_USER_INPUT. Up to
`AUTH_DEFAULTS.oidcMaxProviders` may be paired. Settings (`/settings`) lists them
for anyone signed in; only `canPair` callers see the issuers, Unpair and the paste
form. A test for any of this sends a real session (`createSessionToken` and
`bearer`), not only a `userId`.

**Every day is a URL.** `/` only ever redirects to today; the page itself lives
at `/:date`. A date that is not a real calendar day redirects to today rather
than erroring, so a hand-typed or stale URL is never a dead end. This is what
makes a row in "Recent" a plain `<Link>`.

**An empty state means the server said "none", never that we failed to ask.**
`LoadState` takes the failure rung before the empty one, and `queryLike()` in
`app/src/lib/query.ts` reports pending and error only while there is nothing on
screen.

**Forms run on TanStack Form, through cubeui's `useAppForm`.** A form's values
are never `useState`: `components/app-form.tsx` is the one file that imports
`@tanstack/react-form`, and a field is one bound line
(`<TextareaField form={form} name="body" … />`). A control the registry does
not ship is bound the same way with `bindToForm` — `mood/mood-field.tsx` is the
example. Whether the editor has unsaved changes is asked of the server's copy
(`entries/entry-form.tsx`), not of the form's `isDefaultValue`, which goes
stale when a touched form is handed a new default. A request that fails is an
`Alert` in the form, and the submit is `form.SubmitButton`.

**Both `db:up` scripts name their Docker context, and that is not decoration.**
`db:up` pins `default`, `db:up:lan` pins `docker.lan`. With a remote context
*active* — which it is on the machine this was built on — an unpinned
`docker compose up` publishes Postgres on the **remote host's** `127.0.0.1`,
where nothing can reach it, and `db:migrate` fails with `ECONNREFUSED` against a
container that is demonstrably running. `db:up:lan` also sets `DEV_BIND=0.0.0.0`,
which is the only way a laptop reaches a database on another host, and is why
`POSTGRES_PASSWORD` is overridable in `docker-compose.dev.yml`.

**`.env.local` overrides `.env`, and the load order is inverted between the two
mechanisms.** `--env-file-if-exists` is *last*-wins, so the package scripts list
`../.env` then `../.env.local`. `process.loadEnvFile` leaves an already-set
variable alone, so it is *first*-wins, and `server/src/core/preload-env.ts`,
`db/drizzle.config.ts` and `app/vite.config.ts` all load `.env.local` **first**.
Getting either one backwards silently ignores the override. Neither beats a real
exported shell variable, which is the behaviour you want.

**The `Date` scalar is mapped to `string` in `app/codegen.ts` on purpose.** It
serialises to a `YYYY-MM-DD` string — JSON has no date type and Apollo does not
parse custom scalars — so `Date` would be a type that typechecks
`.getFullYear()` and throws. Upstream only half-applies the scalar: the same
column is `Date` on output, `String!` on input and `StringFilter` in a filter.
Tracked at https://github.com/cubicecho/drizzle-graphql/issues/174; if that
lands, revisit this mapping and the `$date: String!` variables in
`components/entries/entry-form.tsx` together.

**The theme is a device preference, not an account setting.** cubeui owns it:
`useThemePreference()` (called once, in `ThemeSync` in `main.tsx`) keeps
`system | light | dark` in `localStorage` under `cubeui-theme` and applies it by
putting `.dark` on `<html>` — which is what `@custom-variant dark (&:is(.dark *))`
in `index.css` is keyed on. It never touches the API, because a signed-out login
page has a theme too, and because the same person wants dark on a laptop at
night and light on a desk monitor. **`index.html` carries cubeui's
`THEME_PRE_PAINT_SCRIPT` verbatim in a blocking inline script**, deliberately: a
module import runs after first paint, which is a white flash for a dark-theme
reader. The two copies must agree, and `lib/theme.test.ts` fails when a registry
update changes one without the other.

**The control is cubeui's `ThemePicker`, in its `compact` variant** — a segmented
radio group named "Theme". It lives in the sidebar footer beside sign out, which
is where the mcp-* apps put theirs, in the bar at the widths with no sidebar, and in
the `footerSlot` of the login card so that it works signed out.

**`vitest.setup.ts` shims `localStorage`.** Node defines a `localStorage`
global of its own which is inert without `--localstorage-file` and which shadows
the one jsdom builds, so in the `dom` project `window.localStorage` is
`undefined` and anything device-remembered silently exercises only its
storage-unavailable branch. Also note the Vitest projects: `app/src/lib/**/*.test.ts`
runs under **node**, so a lib test that needs a DOM must be named `.test.tsx`.

**Every story is a test.** A third Vitest project (`app/vitest.stories.config.ts`)
runs each `*.stories.tsx` in a real Chromium, after the other two projects and
never beside them. A story sits next to what it draws, has a `play` function that
asserts something, and fails on an axe violation (`a11y: { test: 'error' }` in
`.storybook/preview.tsx`). The preview wraps every story in a mocked Apollo
client and a router, and the URL it opens on is `parameters.route`. The server
is mocked one of two ways under `parameters.apolloClient`. `resolvers` is for a
story whose subject is the page: `graphql-mocks` executes the page's real
operations against `src/__generated__/schema.graphql` — the server's SDL, copied
there by `app/codegen.ts` and imported `?raw` — so a query the schema no longer
allows fails the story, and `journalServer()` keeps what is saved. `mocks` is
Apollo's `MockedProvider`, for a story whose subject is the request or its
failure; a request it was not told about fails it. Dates in a story are counted back
from `today()` (`testing/story-mocks.ts`), never written out, so "Today" is
true whenever it runs. The default viewport is a phone; a story that needs the
sidebar sets `globals: DESKTOP`. A package the stories import and Vite has not
pre-bundled goes in `PREBUNDLED` in the stories config, or a cold cache reloads
the page under a running story. `components/ui/` gets no stories here.

**The chrome is cubeui's, not ours.** `components/app-shell/app-layout.tsx` fills
`SidebarLayout` and `Sidebar` and draws nothing of its own, so it reads as one
set of tools with `mcp-router`, `mcp-skills-manager` and `mcp-zeromem`. Nothing
here overrides the palette or the body font. A page inside it is a
`PageLayout width="prose"`.

**`SidebarLayout` draws its bar only below `sidebarHideBelow`.** At `md` and up
there is a sidebar and no header at all, so anything the bar says has to be said in
the sidebar too — which is why the "N of the last 30 days written" count is both
the bar's `status` and the heading action of the sidebar's Recent section.

**Sidebar and bar rows are buttons that cubeui renders, so routing is handed in.**
`app-shell/sidebar-link.tsx` wraps `SidebarItem` and `AppBarItem` with `href`, a
`useLinkClickHandler` and `active` from the location: a real `<a>` that
middle-clicks and opens in a tab, without a full page load on a plain click.

What differs is only what fills the sidebar. Those apps have sections; a journal has
days, so the sidebar lists the days and `RecentDaysSection`/`RecentDaysList` are the
same thirty rows drawn twice — as sidebar links, and as cards for the widths with no
sidebar. Both read one `RecentEntries` document, so the second costs nothing, and
**a write has to refetch it as well as `JournalDay`** or the sidebar goes stale.

**The sidebar and the mobile bar are the same navigation twice.** A browser shows
one of them — `hidden` is `display: none`, so the other is out of the
accessibility tree too — but jsdom applies no stylesheet and sees both. Scope
every query in a shell test to a landmark (`complementary` for the sidebar, `banner`
for the bar) or it matches twice.

**`app/src/components/ui/` is vendored.** Those files come from the shadcn and
cubeui registries and are kept as published, so `shadcn add` can update them.
`biome.json` exempts them from two lint rules rather than letting anyone edit
them into compliance. The cubeui shells one level up (`page-layout.tsx`,
`load-state.tsx`, …) are the same deal. Neither takes children: regions are
`*Slot` props that take elements (`contentSlot`, `actionSlot`, `footerSlot`), and
words are plain props (`title`, `description`, `label`, a `Button`'s `content`).
`npx biome check --write` after a `shadcn add` is formatting, not editing.

## The server around the schema

**A value someone might tune lives in `core/defaults.ts`** (and `db/src/defaults.ts`),
as frozen plain data. `core/config.ts` reads the environment over those at call
time, so a test sees the environment it set. Nothing else reads `process.env`.

**Errors are made in `core/errors.ts`.** `ErrorCode` is the list of
`extensions.code` values a client branches on, with one factory per code. A
resolver throws `badInput(…)`, never a bare `GraphQLError`.

**`createApp({ db, limiter, staticDir })` builds the Express app and listens on
nothing.** `index.ts` is the only file that opens a port, so `http/app.test.ts`
runs the real app over PGlite. `/healthz` asks Postgres a question and answers
503 when it does not reply. On SIGTERM `stopOnSignals` stops accepting, drains,
closes the pool and exits inside Docker's ten seconds.

**One operation is bounded four ways.** A list returns `defaultPageSize` rows and
refuses a `limit` over `maxPageSize`; `graphql/operation-limits.ts` refuses a
document that is too deep, too aliased or too costly with `QUERY_TOO_COMPLEX`.
The numbers are `OPERATION_LIMIT_DEFAULTS`.

**Sign-in is throttled in process, per address and per email, by us.**
better-auth's own limiter runs only on its REST routes, which are not mounted,
so every sign-in `around` calls `throttle()` (`auth/throttle.ts`) first.
`auth/rate-limit.ts` counts `signInMagicLink`, `magicLinkVerify` and
`verifyOneTimeToken` attempts
against `<flow>:ip:<address>` and `<flow>:email:<address>`, and refuses with
`TOO_MANY_REQUESTS` and a `retryAfter`. The address is only the real client's
when `TRUST_PROXY` matches the proxy in front; the default is `false`, which is
right with nothing in front and wrong behind a proxy, where every request
would share the proxy's address.

**Postgres is waited for, and TLS is decided by where it is.** Boot retries until
the database answers or `DB_CONNECT_TIMEOUT_MS` passes. `db/src/ssl.ts` insists
on TLS for a public host and leaves a loopback, LAN or compose-service host
alone; an explicit `sslmode` in the URL wins either way.

## CI and release

`ci.yml` has three jobs: `check` (codegen, `biome ci`, types, the whole test
suite, with Chromium installed first for the stories), `postgres` (migrations
apply to a real Postgres, and `db:generate` produces no diff) and `boot` (the
image builds, the compose stack comes up healthy, `/healthz` answers).
`release.yml` runs after a green CI on `main`: semantic-release reads the
commits, cuts the version, and the image is pushed to
`ghcr.io/cubicecho/ephemeris`.

## Where this is going

Ephemeris is meant to be read by **personal-dashboard** (Hive Gateway federation,
apps registered as `PLUGIN_<NAME>_URL`) and eventually correlated by **eunomia**.
Nothing here depends on either, and the forward compatibility is entirely in the
shape of the data: one row per person per day, with a small integer on it. Keep
it that way — a mood stored as a string, or two entries for one day, is what
would make the correlation impossible later.

## Code style

- Biome, single quotes, 2-space indent, 120 columns, trailing commas. `npm run check:fix`.
- `biome.json` is parsed as strict JSON here — **no comments in it**, or Biome
  reports a confusing "nested root configuration" error.
- `server/` and `db/` are run as TypeScript by Node itself, with no build step,
  so **relative imports there carry an explicit `.ts` extension**. `app/` is
  bundled by Vite and omits it on `@/` imports.
- **Never add `--preserve-symlinks`.** It resolves `@cubicecho/ephemeris-db` to
  its path inside `node_modules`, and Node refuses to strip types from anything
  under there.
- `import './core/preflight.ts';` stays first in `server/src/index.ts`, separated by a
  blank line so Biome's import sorting leaves it there. It has to run before
  `@cubicecho/ephemeris-db` is imported.
- Comments explain *why*. The code already says what. A module-level function
  says what it takes and returns in TSDoc; a component says what it is for.
- A negation is spelled `=== false` against a named boolean. `!` is for a null
  guard only. `no-negation.grit` enforces it.
- An app-owned component takes no `children`: regions are `…Slot` props typed
  `SlotNode`. Colour classes name cubeui's tokens (`text-info`,
  `border-foreground/10`), not shadcn's aliases.

## Generated output

`server/__generated__/`, `app/src/__generated__/` and `.env` are never committed.
Run `npm run codegen` after any schema change; CI regenerates from scratch.

## Git conventions

- Conventional Commits (`feat:`, `fix:`, `chore:`, …). semantic-release reads them.
- **Do not add `Co-Authored-By` trailers.**
- Never commit `.env`, generated code, or `node_modules`.
