import type { Express, Request, Response } from 'express';
import type { Auth } from '../auth/better-auth.ts';
import { appUrl, SSO_CALLBACK_PATH, serverUrl } from '../core/config.ts';
import { errorMessage } from '../core/errors.ts';
import { HttpStatus } from '../core/wire.ts';

// The two legs of an OIDC sign-in that cannot be GraphQL, because the browser has to be sent somewhere: out to the
// provider, and back from it. Both are the pairing plugin's routes on better-auth's handler, under `serverUrl()`;
// this file only carries them over HTTP.
//
// The plugin ends the callback on the app's /auth/sso with a one-time token instead of a session cookie, which the
// app swaps for the session over GraphQL (`verifyOneTimeToken`).

export { SSO_CALLBACK_PATH } from '../core/config.ts';

/** Where a login button sends the browser: `${SSO_SIGN_IN_PATH}/<providerId>`, under `serverUrl()`. */
export const SSO_SIGN_IN_PATH = '/api/auth/oidc-pairing/sign-in';

/** The login page, which reads `?error=` and says signing in failed. */
const FAILED_PATH = '/login';

/** What the login page is told when something here went wrong before better-auth could say what. */
export const SsoError = {
  SignInFailed: 'sign_in_failed',
  /** No such provider: it was unpaired, or the environment's was unset, after the login page loaded. */
  Off: 'sso_off',
} as const;
export type SsoError = (typeof SsoError)[keyof typeof SsoError];

/**
 * Names where a login button sends the browser for a provider.
 *
 * @param providerId - The provider's id.
 * @returns The absolute URL: in development the server is not the app's origin.
 */
export function ssoSignInUrl(providerId: string): string {
  return `${serverUrl()}${SSO_SIGN_IN_PATH}/${encodeURIComponent(providerId)}`;
}

/**
 * Mounts the start and callback routes.
 *
 * @param app - The Express app. Mount before the static handler, whose fallback would answer both.
 * @param auth - The auth instance, whose handler serves both.
 */
export function mountSso(app: Express, auth: Auth): void {
  app.get(`${SSO_SIGN_IN_PATH}/:providerId`, (req, res) => {
    start(auth, req, res).catch((error: unknown) => fail(res, error));
  });
  app.get(`${SSO_CALLBACK_PATH}/:providerId`, (req, res) => {
    forward(auth, req, res).catch((error: unknown) => fail(res, error));
  });
}

/**
 * Starts a sign-in, or says the provider is gone. The plugin would answer an unknown provider with
 * `@better-auth/sso`'s own wording; the login page has a sentence of its own for a button that went away.
 *
 * @param auth - The auth instance.
 * @param req - The request.
 * @param res - The response.
 */
async function start(auth: Auth, req: Request, res: Response): Promise<void> {
  const { providers } = await auth.api.listOidcProviders({ headers: new Headers() });
  const isKnown = providers.some((provider) => provider.providerId === req.params.providerId);
  if (isKnown === false) {
    res.redirect(HttpStatus.Found, `${appUrl()}${FAILED_PATH}?error=${SsoError.Off}`);
    return;
  }
  await forward(auth, req, res);
}

/**
 * Hands a browser request to better-auth and carries its redirect back, cookies included: the signed state cookie
 * that ties the sign-in to this browser.
 *
 * @param auth - The auth instance.
 * @param req - The request.
 * @param res - The response.
 */
async function forward(auth: Auth, req: Request, res: Response): Promise<void> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(name, value);
    } else if (Array.isArray(value)) {
      headers.set(name, value.join(', '));
    }
  }
  const request = new globalThis.Request(new URL(req.originalUrl, serverUrl()), { method: 'GET', headers });
  const response = await auth.handler(request);
  const location = response.headers.get('location');
  if (!location) {
    throw new Error(`better-auth answered ${response.status} with no redirect`);
  }
  for (const cookie of response.headers.getSetCookie()) {
    res.append('set-cookie', cookie);
  }
  res.redirect(HttpStatus.Found, location);
}

/**
 * Logs a failure and sends the browser back to the login page, which says that signing in failed.
 *
 * @param res - Answered with the redirect, unless something was already sent.
 * @param error - What went wrong, for the log.
 */
function fail(res: Response, error: unknown): void {
  console.error(`[sso] ${SsoError.SignInFailed}: ${errorMessage(error)}`);
  if (res.headersSent) {
    return;
  }
  res.redirect(HttpStatus.Found, `${appUrl()}${FAILED_PATH}?error=${SsoError.SignInFailed}`);
}
