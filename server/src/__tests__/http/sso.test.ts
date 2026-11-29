import { mkdtemp, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PinnedProvider } from '@cubicecho/better-auth-oidc-pairing';
import * as dbSchema from '@cubicecho/ephemeris-db/schema';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Auth } from '../../auth/better-auth.ts';
import { createRateLimiter } from '../../auth/rate-limit.ts';
import { OIDC_PROVIDER_ID } from '../../core/config.ts';
import { ErrorCode } from '../../core/errors.ts';
import { HttpStatus } from '../../core/wire.ts';
import { createApp } from '../../http/app.ts';
import { SSO_CALLBACK_PATH, SsoError, ssoSignInUrl } from '../../http/sso.ts';
import {
  closeTestDb,
  createClient,
  createTestAuth,
  createTestDb,
  createUser,
  resetTestDb,
  type TestDb,
} from '../helpers.ts';
import { CLIENT_ID, CLIENT_SECRET, type FakeProvider, startFakeProvider } from '../sso/fake-provider.ts';

// The whole OIDC sign-in through the real app, with the provider set in the environment (OIDC_ISSUER, the pairing
// plugin's `pinned`), against a stand-in that does what heautou (oidc-provider) does: discovery, a JWKS, a code flow
// with a client secret in a Basic header, PKCE, and a signed id token. Pairing has a suite of its own.

const VERIFY = 'mutation ($token: String!) { verifyOneTimeToken(token: $token) { token userId } }';
const CONFIG = '{ authConfig { ssoProviders { providerId name signInUrl } } }';

/** Where the app is in development: Vite's port, which is not the server's. Nothing listens there in this suite. */
const DEV_APP_URL = 'http://localhost:3000';

let db: TestDb;
let provider: FakeProvider;
let auth: Auth;
let server: Server;
/** Where the server listens: SERVER_URL. */
let serverUrl: string;
/** Where the app's pages are: APP_URL. The same as `serverUrl` unless a test says otherwise. */
let appUrl: string;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await closeTestDb(db);
});

beforeEach(async () => {
  await resetTestDb(db);
  provider = await startFakeProvider();
  // Logged refusals are expected here; keep them out of the run's output.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await provider.close();
});

/**
 * The environment's provider, as index.ts reads it from OIDC_*.
 *
 * @returns The stand-in, registered by hand as an operator would.
 */
function pinnedProvider(): PinnedProvider {
  return {
    issuer: provider.issuer,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    clientAuth: 'client_secret_basic',
    name: 'heautou',
  };
}

/**
 * Starts the app with the environment's provider pinned.
 *
 * @param [options] - Where the app's pages are, when not on the server's origin, and the provider to pin.
 */
async function startApp({
  pageUrl,
  pinned = pinnedProvider(),
}: {
  pageUrl?: string;
  pinned?: PinnedProvider | null;
} = {}): Promise<void> {
  // createApp builds the routes before it is listening, and SERVER_URL has to name the port it ends up on, so the
  // app is mounted into an outer one.
  const outer = express();
  server = await new Promise<Server>((resolve) => {
    const listening = outer.listen(0, '127.0.0.1', () => resolve(listening));
  });
  serverUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  appUrl = pageUrl ?? serverUrl;
  // better-auth builds the callback from SERVER_URL, and sends the browser on to the app's pages at APP_URL.
  vi.stubEnv('SERVER_URL', serverUrl);
  vi.stubEnv('APP_URL', appUrl);
  // What the operator registered at the provider: the redirect URI the server prints at boot.
  provider.redirectUris = [`${serverUrl}${SSO_CALLBACK_PATH}/${OIDC_PROVIDER_ID}`];
  auth = createTestAuth(db, { pinned }).auth;
  // With a built client, so a route missing here would be answered by its SPA fallback, not a 404.
  const staticDir = await mkdtemp(join(tmpdir(), 'ephemeris-sso-'));
  await writeFile(join(staticDir, 'index.html'), '<!doctype html><title>Ephemeris</title>');
  outer.use(createApp({ db, auth, limiter: createRateLimiter(), staticDir }));
}

/**
 * Reads the cookies a response set, as a request's Cookie header.
 *
 * @param response - The response.
 * @returns The header value.
 */
function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

/**
 * Walks the browser through a sign-in: the start route, the provider, the callback.
 *
 * @param [tamper] - Changes the provider's redirect before the browser follows it.
 * @returns Where the callback sent the browser, and the callback's response.
 */
async function signIn(tamper?: (callback: URL) => void): Promise<{ location: URL; callback: Response }> {
  const start = await fetch(ssoSignInUrl(OIDC_PROVIDER_ID), { redirect: 'manual' });
  expect(start.status).toBe(HttpStatus.Found);
  const authorizeUrl = start.headers.get('location') ?? '';
  expect(authorizeUrl.startsWith(`${provider.issuer}/auth?`)).toBe(true);

  const { code, state, redirectUri } = provider.authorize(authorizeUrl);
  expect(redirectUri).toBe(`${serverUrl}${SSO_CALLBACK_PATH}/${OIDC_PROVIDER_ID}`);
  const back = new URL(redirectUri);
  back.searchParams.set('code', code);
  back.searchParams.set('state', state);
  back.searchParams.set('iss', provider.issuer);
  tamper?.(back);
  const callback = await fetch(back, { redirect: 'manual', headers: { cookie: cookiesFrom(start) } });
  expect(callback.status).toBe(HttpStatus.Found);
  return { location: new URL(callback.headers.get('location') ?? ''), callback };
}

/**
 * Swaps a one-time token for a session, as the app's /auth/sso page does.
 *
 * @param token - The token from the callback's redirect.
 * @returns The GraphQL result.
 */
function verify(token: string) {
  return createClient(db, null, { auth }).run(VERIFY, { token });
}

/**
 * Asks better-auth whose a bearer session is.
 *
 * @param token - The session token.
 * @returns The user id, or undefined for no session.
 */
async function sessionUserId(token: string): Promise<string | undefined> {
  const session = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
  return session?.user.id;
}

/**
 * Reads a user's name and admin flag straight from the database.
 *
 * @param id - The user.
 * @returns The row's two columns, or undefined for no such user.
 */
async function userRow(id: string): Promise<{ name: string | null; isAdmin: boolean } | undefined> {
  const [user] = await db.query.users.findMany({ where: { id }, columns: { name: true, isAdmin: true } });
  return user;
}

type Verified = { verifyOneTimeToken: { token: string; userId: string } };

/**
 * Signs in and spends the token.
 *
 * @returns The new session's user id.
 */
async function signInAs(): Promise<string> {
  const { location } = await signIn();
  const result = await verify(location.searchParams.get('token') ?? '');
  expect(result.errors).toBeUndefined();
  return (result.data as Verified).verifyOneTimeToken.userId;
}

describe('OIDC sign-in with the environment provider', () => {
  it('lands on /auth/sso with a one-time token the app swaps for a session', async () => {
    await startApp();
    const { location, callback } = await signIn();
    expect(location.origin + location.pathname).toBe(`${appUrl}/auth/sso`);
    // The session goes to the app as a bearer token, never as a cookie or a header on the redirect.
    expect(callback.headers.getSetCookie().some((cookie) => cookie.includes('session_token'))).toBe(false);
    expect(callback.headers.get('set-auth-token')).toBeNull();

    const token = location.searchParams.get('token') ?? '';
    const result = await verify(token);
    expect(result.errors).toBeUndefined();
    const session = (result.data as Verified).verifyOneTimeToken;
    expect(await sessionUserId(session.token)).toBe(session.userId);
    // The first account better-auth creates is the admin, by OIDC as by a link.
    expect(await userRow(session.userId)).toEqual({ name: 'Ada', isAdmin: true });

    // Spent, and a spent token is bad input, not a signed-out session.
    const again = await createClient(db, null, { auth }).expectError(VERIFY, { token });
    expect(again.code).toBe(ErrorCode.BadUserInput);
  });

  it("finishes on the app's own origin when it is not the server's, as in development", async () => {
    await startApp({ pageUrl: DEV_APP_URL });
    const { location } = await signIn();
    expect(location.origin + location.pathname).toBe(`${DEV_APP_URL}/auth/sso`);
    const result = await verify(location.searchParams.get('token') ?? '');
    expect(result.errors).toBeUndefined();
  });

  it('signs an existing account in by the address the provider vouches for', async () => {
    await startApp();
    const existing = await createUser(db, 'ada@example.com');
    expect(await signInAs()).toBe(existing);
  });

  it('names a new account from preferred_username when the provider sends no name', async () => {
    await startApp();
    provider.profile = { sub: 'u2', email: 'bob@example.com', preferred_username: 'bobby' };
    expect((await userRow(await signInAs()))?.name).toBe('bobby');
  });

  it("names a new account from the address's local part when the provider sends neither", async () => {
    await startApp();
    provider.profile = { sub: 'u2', email: 'bob@example.com' };
    expect((await userRow(await signInAs()))?.name).toBe('bob');
  });

  it('sends a user with no address back to the login page', async () => {
    await startApp();
    provider.profile = { sub: 'u3', name: 'No Mail' };
    const { location } = await signIn();
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('error')).toBeTruthy();
    expect(location.searchParams.get('token')).toBeNull();
  });

  it('refuses a callback whose state does not match', async () => {
    await startApp();
    const { location } = await signIn((back) => back.searchParams.set('state', 'forged'));
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('error')).toBeTruthy();
    expect(location.searchParams.get('token')).toBeNull();
  });

  it('sends a button for a provider that is gone back to the login page, saying so', async () => {
    await startApp();
    const start = await fetch(ssoSignInUrl('nobody'), { redirect: 'manual' });
    expect(start.status).toBe(HttpStatus.Found);
    const location = new URL(start.headers.get('location') ?? '');
    expect(location.origin + location.pathname).toBe(`${appUrl}/login`);
    expect(location.searchParams.get('error')).toBe(SsoError.Off);
  });
});

describe('authConfig.ssoProviders', () => {
  it('names the environment provider and where to start', async () => {
    await startApp();
    const data = await createClient(db, null, { auth }).expectOk(CONFIG);
    expect(data.authConfig.ssoProviders).toEqual([
      { providerId: OIDC_PROVIDER_ID, name: 'heautou', signInUrl: ssoSignInUrl(OIDC_PROVIDER_ID) },
    ]);
  });

  it('forgets an environment provider that was unset since the last boot', async () => {
    await startApp();
    await createClient(db, null, { auth }).expectOk(CONFIG);
    expect(await db.select().from(dbSchema.ssoProviders)).toHaveLength(1);
    await new Promise<void>((resolve) => server.close(() => resolve()));

    // The next boot, with OIDC_ISSUER gone.
    await startApp({ pinned: null });
    const data = await createClient(db, null, { auth }).expectOk(CONFIG);
    expect(data.authConfig.ssoProviders).toEqual([]);
    expect(await db.select().from(dbSchema.ssoProviders)).toEqual([]);
  });
});
