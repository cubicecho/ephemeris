import { PageLayout } from '@/components/page-layout';
import { SsoSettings } from '@/components/sso/sso-settings';

/**
 * The instance's settings. One thing so far: how people sign in, which the admin changes and everyone else can read.
 */
export function SettingsRoute() {
  return (
    <PageLayout
      width="prose"
      title="Settings"
      description="How people sign in to this instance."
      contentSlot={<SsoSettings />}
    />
  );
}
