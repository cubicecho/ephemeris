import type { GraphQLError } from 'graphql';
import type { types } from 'graphql-mocks';
import type { SsoSource } from '@/__generated__/graphql';

// OIDC providers as the server answers them, and a mock server whose pairSso and unpairSso really change them, for
// the login page's and Settings' stories. The mock executes against the real SDL, so a field the server renames fails
// the stories that use it.

/** A provider as `ssoSetup` lists it. */
export interface SsoProviderFixture {
  providerId: string;
  name: string;
  source: SsoSource;
  issuer: string | null;
  redirectUri: string;
}

/** How many providers the server allows, as `AUTH_DEFAULTS.oidcMaxProviders` has it. */
export const MAX_PROVIDERS = 5;

/** Where the stories' server is. */
const SERVER = 'http://localhost:3005';

/**
 * A paired provider.
 *
 * @param name - What its button says, and its id.
 * @returns It, with an issuer named after it.
 */
export function pairedProvider(name: string): SsoProviderFixture {
  return {
    providerId: name,
    name,
    source: 'PAIRED',
    issuer: `https://${name}.example.com/oidc`,
    redirectUri: `${SERVER}/api/auth/sso/callback/${name}`,
  };
}

/** heautou, paired. */
export const HEAUTOU = pairedProvider('heautou');
/** Keycloak, paired beside it. */
export const KEYCLOAK = pairedProvider('keycloak');
/** The provider OIDC_ISSUER sets: listed, never unpaired from the app. */
export const ENV_PROVIDER: SsoProviderFixture = {
  providerId: 'oidc',
  name: 'Company SSO',
  source: 'ENV',
  issuer: 'https://sso.example.com',
  redirectUri: `${SERVER}/api/auth/sso/callback/oidc`,
};
/** As many paired providers as the server allows. */
export const FULL = Array.from({ length: MAX_PROVIDERS }, (_, index) => pairedProvider(`provider-${index + 1}`));

const MS_PER_MINUTE = 60_000;
/** How long the stories' open setup window has left, in minutes. */
const WINDOW_LEFT_MINUTES = 10;
/** How long ago the stories' closed setup window ended, in minutes. */
const WINDOW_GONE_MINUTES = 60;

/** Who is asking, which decides what the server lets them do and see. */
export const SsoCaller = {
  /** The admin, in Settings: may pair at any time. */
  Admin: 'admin',
  /** Anyone signed in who is not the admin: sees the providers, changes nothing. */
  Member: 'member',
  /** Anyone, on an instance with no accounts, inside the setup window. */
  NewInstance: 'new-instance',
  /** Anyone, on an instance with no accounts, after the setup window closed. */
  WindowClosed: 'window-closed',
  /** Anyone signed out, on an instance that has accounts. */
  Stranger: 'stranger',
} as const;
/** One of the callers in `SsoCaller`. */
export type SsoCaller = (typeof SsoCaller)[keyof typeof SsoCaller];

/** What a server is set up with beyond its providers. */
export interface SsoServerOptions {
  /** Who is asking. Defaults to the admin. */
  caller?: SsoCaller;
  /** What `pairSso` refuses with, instead of pairing. */
  pairError?: GraphQLError;
  /** Whether an address alone signs in (SECURE_LOCAL_NET). */
  secureLocalNet?: boolean;
}

/**
 * A server holding providers, which `pairSso` and `unpairSso` change as the real one would.
 *
 * @param initial - The providers it starts with.
 * @param [options] - Who is asking, and a refusal for `pairSso`.
 * @returns Its resolvers, as `parameters.apolloClient.resolvers` takes them. Each call starts from `initial`.
 */
export function ssoServer(
  initial: readonly SsoProviderFixture[],
  options: SsoServerOptions = {},
): () => types.ResolverMap {
  const { caller = SsoCaller.Admin, pairError, secureLocalNet = false } = options;
  return () => {
    let providers = [...initial];
    const canPair = caller === SsoCaller.Admin || caller === SsoCaller.NewInstance;
    const isNew = caller === SsoCaller.NewInstance || caller === SsoCaller.WindowClosed;
    const now = Date.now();
    const windowEnd =
      caller === SsoCaller.NewInstance
        ? now + WINDOW_LEFT_MINUTES * MS_PER_MINUTE
        : now - WINDOW_GONE_MINUTES * MS_PER_MINUTE;
    const setupWindowEndsAt = isNew ? new Date(windowEnd).toISOString() : null;

    const setup = () => ({
      providers: providers.map((provider) => ({ ...provider, issuer: canPair ? provider.issuer : null })),
      canPair,
      maxProviders: MAX_PROVIDERS,
      setupWindowEndsAt,
    });

    return {
      Query: {
        ssoSetup: setup,
        authConfig: () => ({
          secureLocalNet,
          ssoProviders: providers.map(({ providerId, name }) => ({
            providerId,
            name,
            signInUrl: `${SERVER}/api/auth/oidc-pairing/sign-in/${providerId}`,
          })),
        }),
      },
      Mutation: {
        pairSso: (_parent: unknown, args: { setupUrl: string }) => {
          if (pairError) {
            throw pairError;
          }
          const name = new URLSearchParams(new URL(args.setupUrl).hash.slice(1)).get('name') ?? 'SSO';
          providers = [...providers, pairedProvider(name)];
          return setup();
        },
        unpairSso: (_parent: unknown, args: { providerId: string }) => {
          providers = providers.filter((provider) => provider.providerId !== args.providerId);
          return setup();
        },
      },
    };
  };
}
