import './core/preflight.ts';

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDatabase, db } from '@cubicecho/ephemeris-db';
import { waitForDatabase } from '@cubicecho/ephemeris-db/wait';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { hasUsers } from './auth/admin.ts';
import { type Auth, createAuth } from './auth/better-auth.ts';
import {
  appUrl,
  dbConnectTimeoutMs,
  envOidcProvider,
  magicLinkExposed,
  magicLinkRequired,
  oidcRedirectUri,
  port,
  secureLocalNet,
  serverUrl,
} from './core/config.ts';
import { errorMessage } from './core/errors.ts';
import { createApp } from './http/app.ts';
import { stopOnSignals } from './http/shutdown.ts';
import { movePairing, PairingMove } from './sso/migrate.ts';

export type { Context } from './core/context.ts';

/** Postgres's port, shown when DATABASE_URL names none. */
const DEFAULT_POSTGRES_PORT = '5432';
/** Every interface. The container's port mapping decides who can reach it. */
const LISTEN_HOST = '0.0.0.0';

// Captured first, before the database is waited for: the setup window (auth/admin.ts) runs from here.
const startedAt = new Date();
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Says at boot how people sign in: the environment's OIDC provider and the redirect URI to register with it, whether
 * a new instance can be set up from its login page, and which sign-in protections are off, naming the variable that
 * did it.
 *
 * @param auth - The auth instance, whose setup window opened at boot.
 * @param isNew - Whether nobody has an account yet.
 */
function describeSignIn(auth: Auth, isNew: boolean): void {
  const oidc = envOidcProvider();
  if (oidc !== null) {
    // The redirect URI is the one thing an operator has to copy into the provider, exactly. It moved with
    // @better-auth/sso, so an instance from before has to register this one.
    console.log(`[sso] sign-in with ${oidc.name} (${oidc.issuer}); register the redirect URI ${oidcRedirectUri()}`);
  }
  if (isNew) {
    const endsAt = auth.setupWindow.endsAt.toISOString();
    console.log(`[sso] nobody has an account yet: a provider can be paired from the login page until ${endsAt}`);
  }
  const isDirectSignIn = magicLinkRequired() === false;
  if (isDirectSignIn) {
    const cause = secureLocalNet() ? 'SECURE_LOCAL_NET is on' : 'AUTH_MAGIC_LINK is off';
    console.warn(`[auth] ${cause}: any email signs in without a link. Private networks only.`);
    return;
  }
  if (magicLinkExposed()) {
    console.warn('[auth] EXPOSE_MAGIC_LINK is on: sign-in links are returned in API responses. Private networks only.');
  }
}

try {
  await waitForDatabase(db, { connectTimeoutMs: dbConnectTimeoutMs() });
} catch (error) {
  const { hostname, port: urlPort } = new URL(process.env.DATABASE_URL ?? '');
  const dbPort = urlPort === '' ? DEFAULT_POSTGRES_PORT : urlPort;
  console.error(`[db] cannot reach Postgres at ${hostname}:${dbPort}: ${errorMessage(error)}`);
  console.error('[db] check DATABASE_URL in .env, and that `npm run db:up` has started it.');
  console.error('[db] with a remote Docker daemon (`docker context ls`), set DEV_BIND=0.0.0.0 and re-run it.');
  process.exit(1);
}

// At boot, so `docker compose up` on a fresh volume is the whole install.
await migrate(db, { migrationsFolder: join(__dirname, '../../db/drizzle') });

// After migrate, and before the auth instance: a pairing kept the old way moves to the providers table, so the
// pairing plugin trusts it from the first request.
const pairing = await movePairing(db);
if (pairing.move === PairingMove.Moved) {
  console.log(`[sso] moved the paired OIDC provider to the providers table as "${pairing.providerId}"`);
} else if (pairing.move === PairingMove.Dropped) {
  console.warn(
    `[sso] the paired OIDC provider could not be moved, so it is unpaired: ${pairing.reason} Pair it again.`,
  );
} else if (pairing.move === PairingMove.Deferred) {
  console.warn(
    `[sso] the paired OIDC provider could not be moved yet (${pairing.reason}); trying again at the next start.`,
  );
}
// The only instance that passes `pinned`: it writes the environment's provider, or removes one an earlier boot wrote.
const auth = createAuth(db, { startedAt, pinned: envOidcProvider() });
// Building the instance reads nothing. The pairing plugin reads the providers table at its first request, so this one
// makes it now: a bad table, or a clash over the `oidc` id, stops the boot here rather than at the first sign-in.
await auth.api.listOidcProviders({ headers: new Headers() });
const isNew = (await hasUsers(db)) === false;
const app = createApp({ db, auth, staticDir: join(__dirname, '../../app/dist') });

const server = app.listen(port(), LISTEN_HOST, () => {
  // APP_URL, not localhost: a wrong address here is the same wrong one that breaks magic links.
  console.log(`[server] ready at ${appUrl()}`);
  if (serverUrl() !== appUrl()) {
    console.log(`[server] OIDC redirects at ${serverUrl()}`);
  }
  describeSignIn(auth, isNew);
});
stopOnSignals(server, { after: closeDatabase });
