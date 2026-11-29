import { useMutation } from '@apollo/client/react';
import { graphql } from '@/__generated__';
import { InputField, useAppForm } from '@/components/app-form';
import { SSO_QUERIES, UNNAMED_PROVIDER } from '@/components/sso/sso-setup';
import { Alert } from '@/components/ui/alert';

export const PairSso = graphql(`
  mutation PairSso($setupUrl: String!) {
    pairSso(setupUrl: $setupUrl) {
      canPair
      providers {
        providerId
        name
      }
    }
  }
`);

const FORM_ID = 'pair-sso';

/** What the paste field says to whoever is about to add a provider. */
const PAIRING_HINT =
  "Your provider's admin makes this for Ephemeris. It works once, and only for a short while. Anyone the provider " +
  'vouches for can sign in as their address here.';

interface PairSsoFormProps {
  /** The providers there are now, so the one this adds can be named. */
  knownProviderIds: readonly string[];
  /** Called with the new provider's name once it is paired. */
  onPaired?: ((name: string) => void) | undefined;
}

/**
 * Pairs the instance with an OpenID Connect provider (heautou, or any that supports Dynamic Client Registration) from
 * the setup URL its admin made, beside any already paired. The server decides who may pair; this only asks. The
 * sign-in options and Settings' list are asked again afterwards, because the answers have no id to update in place.
 */
export function PairSsoForm({ knownProviderIds, onPaired }: PairSsoFormProps) {
  const [pairSso, { error }] = useMutation(PairSso, { refetchQueries: SSO_QUERIES, awaitRefetchQueries: true });

  const form = useAppForm({
    defaultValues: { setupUrl: '' },
    onSubmit: async ({ value, formApi }) => {
      // A refused pairing is said by `error` below; the rejection has nowhere else to go.
      const result = await pairSso({ variables: { setupUrl: value.setupUrl.trim() } }).catch(() => null);
      const providers = result?.data?.pairSso.providers;
      if (!providers) {
        return;
      }
      formApi.reset();
      const added = providers.find((provider) => knownProviderIds.includes(provider.providerId) === false);
      onPaired?.(added?.name ?? UNNAMED_PROVIDER);
    },
  });

  return (
    <form
      id={FORM_ID}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      {error && <Alert variant="destructive" title="Could not pair" description={error.message} />}
      <InputField
        form={form}
        name="setupUrl"
        label="Setup URL"
        type="url"
        placeholder="https://id.example.com/oidc#setup=…"
        description={PAIRING_HINT}
        autoComplete="off"
        required
      />
      <form.AppForm>
        <form.SubmitButton form={FORM_ID} variant="outline" content="Connect" pendingLabel="Connecting…" />
      </form.AppForm>
    </form>
  );
}
