import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { HEAUTOU, ssoServer } from '@/components/sso/sso-fixtures';
import { SettingsRoute } from './settings';

const meta = {
  component: SettingsRoute,
  parameters: { route: '/settings', apolloClient: { resolvers: ssoServer([HEAUTOU]) } },
} satisfies Meta<typeof SettingsRoute>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The page: its heading, and the sign-in card with what is paired. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(await canvas.findByRole('heading', { level: 2, name: 'Sign-in' })).toBeVisible();
    await expect(await canvas.findByText('Sign in with heautou')).toBeVisible();
  },
};
