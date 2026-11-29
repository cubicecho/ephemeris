import { AsyncLocalStorage } from 'node:async_hooks';
import { oidcPairingPlugins, type PinnedProvider } from '@cubicecho/better-auth-oidc-pairing';
import type { DB } from '@cubicecho/ephemeris-db';
import { accounts, sessions, ssoProviders, users, verifications } from '@cubicecho/ephemeris-db/schema';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer, magicLink } from 'better-auth/plugins';
import { appUrl, authSecret, OIDC_PROVIDER_ID, serverUrl } from '../core/config.ts';
import { AUTH_DEFAULTS } from '../core/defaults.ts';
import { SECONDS_PER_DAY, SECONDS_PER_MINUTE } from '../core/wire.ts';
import { claimFirstAdmin, mayChangeSignIn, openSetupWindow } from './admin.ts';

// Sessions, sign-in links and OIDC sign-in, through better-auth. OIDC providers are @better-auth/sso rows, kept by
// @cubicecho/better-auth-oidc-pairing: the environment's (OIDC_ISSUER) under the id `oidc`, written at every boot,
// and any paired from a setup URL beside it. A pairing is a row the plugin reads per sign-in, so the instance is
// built once, at boot, and never rebuilt.

/** What the app asks a provider to call it when it registers. */
const CLIENT_NAME = 'Ephemeris';

/** What delivering one sign-in link is given. */
export interface MagicLink {
  email: string;
  /** The link to the app, with the token in its query. */
  url: string;
  token: string;
}

/** Overrides for tests. Production uses the defaults. */
export interface AuthOptions {
  /** What better-auth signs with. The default is `authSecret()`. */
  secret?: string;
  /** Delivers a sign-in link; tests pass a fake that captures it. The default is `logMagicLink`. */
  sendMagicLink?: (link: MagicLink) => Promise<void>;
  /**
   * The provider set in the environment, or null for none, which removes one an earlier boot wrote. Only the real
   * instance passes it (index.ts, from `envOidcProvider()`). Left out, the environment's row is not touched at all,
   * which is what an instance built only to describe the GraphQL fields (auth/endpoints.ts, also at codegen) needs:
   * `null` there would delete the real one. Every instance over one database must agree on it.
   */
  pinned?: PinnedProvider | null;
  /**
   * When the server started, which opens the setup window (auth/admin.ts). `index.ts` passes the time it captured at
   * boot; a test passes one long ago to play an instance whose window has closed.
   *
   * @defaultValue now
   */
  startedAt?: Date;
}

/** The links delivered during one `withSentLinks` call, so the sign-in field can hand one back under EXPOSE_MAGIC_LINK. */
const sentLinks = new AsyncLocalStorage<MagicLink[]>();

/**
 * Delivers a sign-in link to the server's log. Ephemeris ships no mail provider, so the log is the delivery channel,
 * and `EXPOSE_MAGIC_LINK` is what lets a single-user instance sign in without reading it.
 *
 * @param link - The address, and the link to give it.
 */
export async function logMagicLink({ email, url }: MagicLink): Promise<void> {
  console.log(`\n[auth] Magic link for ${email}:\n${url}\n`);
}

/**
 * Runs a sign-in call and collects the links it delivered.
 *
 * @typeParam T - What the call returns.
 * @param run - The call. better-auth awaits the delivery inside it.
 * @returns What the call returned, and the links it delivered, oldest first.
 */
export async function withSentLinks<T>(run: () => Promise<T>): Promise<{ result: T; links: MagicLink[] }> {
  const links: MagicLink[] = [];
  const result = await sentLinks.run(links, run);
  return { result, links };
}

/**
 * Builds the better-auth instance. Server code calls `auth.api.*`, and none of its REST routes are mounted: the only
 * better-auth paths served over HTTP are the two OIDC redirects (http/sso.ts). Building it reads nothing from the
 * database; the pairing plugin reads the providers at its first request (index.ts makes one at boot).
 *
 * @param db - The database users, sessions and pending links are kept in.
 * @param [options] - Test overrides.
 * @returns The auth instance.
 */
export function createAuth(
  db: DB,
  { secret = authSecret(), sendMagicLink = logMagicLink, pinned, startedAt = new Date() }: AuthOptions = {},
) {
  const setupWindow = openSetupWindow(startedAt);
  const auth = betterAuth({
    // The rc drizzle instance is keyed by relations, so the adapter cannot discover tables itself.
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        ssoProvider: ssoProviders,
      },
    }),
    secret,
    // The OIDC routes are served here (http/sso.ts), which in development is not the app's origin. Every provider's
    // redirect URI is under it.
    baseURL: serverUrl(),
    // So a sign-in may finish on the app's pages when they are another origin. The pairing plugin adds each
    // provider's origins beside it, as providers come and go.
    trustedOrigins: [new URL(appUrl()).origin],
    advanced: { database: { generateId: 'uuid' } },
    session: { expiresIn: AUTH_DEFAULTS.sessionTtlDays * SECONDS_PER_DAY },
    // Every way an account is made (a link, SECURE_LOCAL_NET, OIDC) goes through better-auth's adapter, so this is
    // the one place the first one becomes the admin. A new OIDC account's name is the pairing plugin's to give (its
    // `name`, else `preferred_username`, else the address's local part), so nothing here fills a blank one in.
    databaseHooks: { user: { create: { after: async (user) => claimFirstAdmin(db, user.id) } } },
    // Where an OIDC callback goes when it cannot tell where the sign-in came from: the login page, which says so,
    // rather than better-auth's own error page.
    onAPIError: { errorURL: `${appUrl()}/login` },
    plugins: [
      // Sessions travel as `Authorization: Bearer`, never as a cookie.
      bearer(),
      // OIDC providers. A sign-in ends on /auth/sso with a one-time token, which the app spends over GraphQL
      // (verifyOneTimeToken), so the session never rides in a URL or a cookie. An address a provider vouches for
      // signs in to the account that has it, even one Ephemeris never checked itself (the plugin's default), which is
      // why who may pair is `mayChangeSignIn`'s alone.
      ...oidcPairingPlugins({
        clientName: CLIENT_NAME,
        canPair: ({ userId }) => mayChangeSignIn(db, userId, setupWindow),
        // Spread in only when given: a key set to undefined would still count as "given" to a later reader.
        ...(pinned === undefined ? {} : { pinned }),
        signedInURL: `${appUrl()}/auth/sso`,
        errorURL: `${appUrl()}/login`,
        settings: {
          handOffTokenTtlMinutes: AUTH_DEFAULTS.oneTimeTokenTtlMinutes,
          providerTimeoutMs: AUTH_DEFAULTS.oidcPairingTimeoutMs,
          providerName: AUTH_DEFAULTS.oidcName,
          maxPairedProviders: AUTH_DEFAULTS.oidcMaxProviders,
          pinnedProviderId: OIDC_PROVIDER_ID,
        },
      }),
      magicLink({
        // better-auth takes seconds.
        expiresIn: AUTH_DEFAULTS.magicLinkTtlMinutes * SECONDS_PER_MINUTE,
        storeToken: 'hashed',
        // Links go to the app, which calls magicLinkVerify over GraphQL. The REST verify route is not mounted.
        sendMagicLink: async ({ email, token }) => {
          const link = { email, token, url: `${appUrl()}/auth/verify?token=${encodeURIComponent(token)}` };
          sentLinks.getStore()?.push(link);
          await sendMagicLink(link);
        },
      }),
    ],
  });
  // The window travels with the instance whose `canPair` it decides, so what the login page is told about it
  // (sso/resolvers.ts) can never be another window than the one pairing is checked against.
  return Object.assign(auth, { setupWindow });
}

/** The better-auth instance `createAuth` builds, plugins included, and its setup window. */
export type Auth = ReturnType<typeof createAuth>;

/**
 * Reads who a request's session belongs to.
 *
 * @param auth - The auth instance.
 * @param headers - The request's headers, carrying `Authorization: Bearer`.
 * @returns The user's id, or null when there is no live session.
 */
export async function sessionUserId(auth: Auth, headers: Headers): Promise<string | null> {
  const session = await auth.api.getSession({ headers });
  return session?.user.id ?? null;
}
