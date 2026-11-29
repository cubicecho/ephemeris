import type { Meta, StoryObj } from '@storybook/react-vite';
import { GraphQLError } from 'graphql';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ENV_PROVIDER, FULL, HEAUTOU, KEYCLOAK, MAX_PROVIDERS, SsoCaller, ssoServer } from './sso-fixtures';
import { SsoSettings } from './sso-settings';

/**
 * Settings' sign-in card, with no provider, one, several, a full set and the environment's, as the admin and as
 * anyone else, against a mock server built from the real SDL. The mutations are answered too, so pairing and
 * unpairing run through the same refetch the page does.
 */

const SETUP_URL = 'https://keycloak.example.com/oidc#setup=abc&name=keycloak';

const meta = {
  component: SsoSettings,
  parameters: { apolloClient: { resolvers: ssoServer([]) } },
} satisfies Meta<typeof SsoSettings>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing paired: the card says so, and connecting adds the provider's row above the form. */
export const NotPaired: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/No providers yet/)).toBeVisible();
    await userEvent.type(
      await canvas.findByRole('textbox', { name: /Setup URL/ }),
      'https://id.example.com/oidc#setup=abc&name=heautou',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }));
    await expect(await canvas.findByText('Sign in with heautou')).toBeVisible();
    await expect(canvas.getByText('https://heautou.example.com/oidc.')).toBeVisible();
    // The form stays, for the next one.
    await expect(canvas.getByRole('textbox', { name: /Setup URL/ })).toHaveValue('');
  },
};

/** One paired: a second is pasted beside it, and both are listed. */
export const OnePaired: Story = {
  parameters: { apolloClient: { resolvers: ssoServer([HEAUTOU]) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Sign in with heautou')).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: /Setup URL/ }), SETUP_URL);
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }));
    await expect(await canvas.findByText('Sign in with keycloak')).toBeVisible();
    await expect(canvas.getByText('Sign in with heautou')).toBeVisible();
  },
};

/** Several paired: unpairing one asks first, says what is lost, and leaves the other. */
export const SeveralPaired: Story = {
  parameters: { apolloClient: { resolvers: ssoServer([HEAUTOU, KEYCLOAK]) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: 'Sign-in providers' });
    const unpairs = await within(list).findAllByRole('button', { name: 'Unpair' });
    await expect(unpairs).toHaveLength(2);
    await userEvent.click(unpairs[1]);
    // The dialog is portalled to the document body, outside the story's canvas.
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await waitFor(() => body.getByRole('alertdialog'));
    await expect(dialog).toHaveTextContent('Unpair keycloak?');
    await expect(dialog).toHaveTextContent(/client is deleted at the provider/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Unpair' }));
    await waitFor(() => expect(canvas.queryByText('Sign in with keycloak')).toBeNull());
    await expect(canvas.getByText('Sign in with heautou')).toBeVisible();
  },
};

/** As many as an instance can have: no paste field, and the card says to unpair one first. */
export const AtTheLimit: Story = {
  parameters: { apolloClient: { resolvers: ssoServer(FULL) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(`${MAX_PROVIDERS} providers are paired`)).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: /Setup URL/ })).toBeNull();
    await expect(canvas.getAllByRole('button', { name: 'Unpair' })).toHaveLength(MAX_PROVIDERS);
  },
};

/** The environment's provider is listed with the redirect URI to register, and no Unpair: only the environment changes it. */
export const FromTheEnvironment: Story = {
  parameters: { apolloClient: { resolvers: ssoServer([ENV_PROVIDER, HEAUTOU]) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Sign in with Company SSO')).toBeVisible();
    await expect(canvas.getByText(/Set in the server's environment/)).toBeVisible();
    await expect(canvas.getByText(/api\/auth\/sso\/callback\/oidc/)).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Unpair' })).toHaveLength(1);
  },
};

/** Anyone signed in who is not the admin sees the providers, and nothing to change them with. */
export const NotTheAdmin: Story = {
  parameters: { apolloClient: { resolvers: ssoServer([HEAUTOU], { caller: SsoCaller.Member }) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Sign in with heautou')).toBeVisible();
    await expect(canvas.getByText('Only the admin can change how people sign in.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Unpair' })).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: /Setup URL/ })).toBeNull();
  },
};

/** A setup URL the provider would not take: the server's words are shown, and the form keeps what was pasted. */
export const PairingRefused: Story = {
  parameters: {
    apolloClient: {
      resolvers: ssoServer([], {
        pairError: new GraphQLError(
          'This setup URL has expired, was used already, or was cancelled. Ask your provider for a new one.',
          { extensions: { code: 'BAD_USER_INPUT', reason: 'EXPIRED' } },
        ),
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('textbox', { name: /Setup URL/ });
    await userEvent.type(field, 'https://id.example.com/oidc#setup=old');
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }));
    await expect(await canvas.findByText(/has expired, was used already/)).toBeVisible();
    await expect(field).toHaveValue('https://id.example.com/oidc#setup=old');
  },
};

/** An issuer that is a provider already: the server's CONFLICT is shown, and nothing is added. */
export const AlreadyPaired: Story = {
  parameters: {
    apolloClient: {
      resolvers: ssoServer([HEAUTOU], {
        pairError: new GraphQLError('https://heautou.example.com/oidc is already a sign-in provider here.', {
          extensions: { code: 'CONFLICT', reason: 'ALREADY_PAIRED' },
        }),
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByRole('textbox', { name: /Setup URL/ }),
      'https://heautou.example.com/oidc#setup=abc&name=again',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }));
    await expect(await canvas.findByText(/is already a sign-in provider here/)).toBeVisible();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
  },
};

/** The providers could not be read: the card says so, rather than that there are none. */
export const LoadFailed: Story = {
  parameters: {
    apolloClient: {
      resolvers: () => ({
        Query: {
          ssoSetup: () => {
            throw new Error('The server is restarting');
          },
        },
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/The server is restarting/)).toBeVisible();
    await expect(canvas.queryByText(/No providers yet/)).toBeNull();
  },
};
