import { graphql } from '@/__generated__';
import type { SsoSource } from '@/__generated__/graphql';
import { formatDateTime } from '@/lib/format';

/** The providers as someone setting sign-in up sees them, for Settings. Readable by anyone signed in. */
export const SsoSetupQuery = graphql(`
  query SsoSetup {
    ssoSetup {
      canPair
      maxProviders
      setupWindowEndsAt
      providers {
        providerId
        name
        source
        issuer
        redirectUri
      }
    }
  }
`);

/**
 * The queries a pairing or an unpairing changes. Their answers have no id to update in place, so both are asked
 * again: the login page's buttons are `SignInOptions`, Settings' list is `SsoSetup`.
 */
export const SSO_QUERIES = ['SignInOptions', 'SsoSetup'];

/** What a provider with no name of its own is called. Matches the server's default. */
export const UNNAMED_PROVIDER = 'SSO';

/** The part of `ssoSetup` that says whether another provider fits. */
interface ProviderRoom {
  maxProviders: number;
  providers: readonly { source: SsoSource }[];
}

/**
 * Whether another provider can be paired beside the ones there are.
 *
 * @param setup - What `ssoSetup` answered.
 * @returns True while fewer than `maxProviders` are paired. The environment's provider is not counted.
 */
export function hasRoomForProvider(setup: ProviderRoom): boolean {
  const paired = setup.providers.filter((provider) => provider.source === 'PAIRED');
  return paired.length < setup.maxProviders;
}

/**
 * Says when pairing from the login page closes, on an instance nobody has signed in to.
 *
 * @param endsAt - `ssoSetup.setupWindowEndsAt`.
 * @returns The time, written out.
 */
export function setupWindowEnd(endsAt: string | null | undefined): string {
  return endsAt ? formatDateTime(endsAt) : 'a few minutes after the server started';
}
