import { useMutation, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { graphql } from '@/__generated__';
import type { SsoSetupQuery as SsoSetupData } from '@/__generated__/graphql';
import { CardLayout } from '@/components/card-layout';
import { ConfirmButton } from '@/components/confirm-button';
import { EmptyState } from '@/components/empty-state';
import { List } from '@/components/list';
import { ListItem } from '@/components/list-item';
import { LoadState } from '@/components/load-state';
import { PairSsoForm } from '@/components/sso/pair-sso-form';
import { hasRoomForProvider, SSO_QUERIES, SsoSetupQuery } from '@/components/sso/sso-setup';
import { Alert } from '@/components/ui/alert';
import { describeError } from '@/lib/error-message';
import { queryLike } from '@/lib/query';

const UnpairSso = graphql(`
  mutation UnpairSso($providerId: String!) {
    unpairSso(providerId: $providerId) {
      canPair
    }
  }
`);

/** One provider as `ssoSetup` lists it. */
type SetupProvider = SsoSetupData['ssoSetup']['providers'][number];

/**
 * Says where a provider came from and what it signs in through.
 *
 * @param provider - One of `ssoSetup`'s providers.
 * @returns The row's description. The environment's says its redirect URI, which the operator registers by hand.
 */
function providerDetails(provider: SetupProvider): string {
  const where = provider.issuer ?? 'An OpenID Connect provider';
  return provider.source === 'ENV'
    ? `${where}. Set in the server's environment; its redirect URI is ${provider.redirectUri}`
    : `${where}.`;
}

/**
 * Settings' sign-in card: the providers the login page offers, an unpair for each paired one, and a paste field to
 * add another. Anyone signed in sees the list; only the admin may change it, which the server decides (`canPair`).
 */
export function SsoSettings() {
  const result = useQuery(SsoSetupQuery);
  const [unpairSso] = useMutation(UnpairSso, { refetchQueries: SSO_QUERIES, awaitRefetchQueries: true });
  const [unpairing, setUnpairing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setup = result.data?.ssoSetup;
  const providers = setup?.providers ?? [];

  async function unpair(providerId: string) {
    setError(null);
    setUnpairing(providerId);
    try {
      await unpairSso({ variables: { providerId } });
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setUnpairing(null);
    }
  }

  const canPair = setup?.canPair === true;
  const hasRoom = setup ? hasRoomForProvider(setup) : false;

  return (
    <CardLayout
      level={2}
      title="Sign-in"
      description="People can always sign in with an emailed link. Each OpenID Connect provider here adds a button for it on the login page."
      contentClassName="gap-4"
      contentSlot={
        <>
          {error ? <Alert variant="destructive" title="Could not unpair" description={error} /> : null}
          {providers.length === 0 ? (
            <LoadState
              compact
              query={queryLike(result)}
              what="the sign-in providers"
              count={providers.length}
              emptySlot={
                <EmptyState
                  compact
                  title={canPair ? 'No providers yet. Paste a setup URL to pair one.' : 'No providers yet.'}
                />
              }
            />
          ) : (
            <List
              label="Sign-in providers"
              contentSlot={providers.map((provider) => (
                <ListItem
                  key={provider.providerId}
                  title={`Sign in with ${provider.name}`}
                  description={providerDetails(provider)}
                  actionSlot={
                    provider.source === 'PAIRED' && canPair ? (
                      <ConfirmButton
                        size="sm"
                        variant="destructive-outline"
                        content="Unpair"
                        loading={unpairing === provider.providerId}
                        title={`Unpair ${provider.name}?`}
                        description="Its button leaves the login page and Ephemeris's client is deleted at the provider. Accounts stay, and can still sign in with an emailed link or another provider."
                        confirmLabel="Unpair"
                        onConfirm={() => void unpair(provider.providerId)}
                      />
                    ) : undefined
                  }
                />
              ))}
            />
          )}
          {setup && canPair === false ? (
            <p className="text-foreground/60 text-sm">Only the admin can change how people sign in.</p>
          ) : null}
          {canPair && hasRoom ? (
            <PairSsoForm knownProviderIds={providers.map((provider) => provider.providerId)} />
          ) : null}
          {setup && canPair && hasRoom === false ? (
            <Alert
              variant="info"
              title={`${setup.maxProviders} providers are paired`}
              description="That is as many as an instance can have. Unpair one to add another."
            />
          ) : null}
        </>
      }
    />
  );
}
