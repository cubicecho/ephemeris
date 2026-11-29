import { ApolloProvider } from '@apollo/client/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppLayout } from '@/components/app-shell/app-layout';
import { useThemePreference } from '@/components/ui/theme-preference';
import { useToday } from '@/components/ui/today';
import { apolloClient } from '@/lib/apollo';
import { getToken } from '@/lib/auth';
import type { SlotNode } from '@/lib/utils';
import { JournalRoute } from '@/routes/journal';
import { LoginPage } from '@/routes/login';
import { SettingsRoute } from '@/routes/settings';
import { SsoPage } from '@/routes/sso';
import { VerifyPage } from '@/routes/verify';
import './index.css';

/**
 * No session token, no request: one that has expired, or was ended on another device, is caught by the error link
 * instead, which drops it on the server's UNAUTHENTICATED.
 * The app chrome lives behind this, because the sidebar lists your days and the
 * signed-out screens are a single centred card with nothing to navigate.
 */
function RequireAuth({ contentSlot }: { contentSlot: SlotNode }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }
  return <AppLayout contentSlot={contentSlot} />;
}

/**
 * `/` is only ever a way in, to today's page. Read where it renders rather than once
 * when this file loads: a tab left open overnight, or a sign-in the next morning
 * (the login page sends you to `/`), lands on the new day and not the one the tab
 * was opened on. A day you are already on stays put — only this redirect follows the clock.
 */
function TodayRedirect() {
  return <Navigate to={`/${useToday()}`} replace />;
}

/**
 * index.html has already painted the theme by now; this is what keeps it right
 * afterwards. cubeui's hook owns the preference — the storage key, the class on
 * <html> — and mounting it once at the root is what makes `system` follow the OS
 * without a reload, on the login page as much as behind it.
 */
function ThemeSync() {
  useThemePreference();
  return null;
}

/**
 * Every day is a URL, so `/` is only ever a way in. Resolving it here rather
 * than rendering today's page at `/` means a bookmarked day stays that day and
 * the browser's back button walks the days you visited.
 *
 * `/login`, `/auth/verify`, `/auth/sso` and `/settings` still win over `/:date` — react-router ranks a
 * static segment above a dynamic one — and anything else that is not a date
 * redirects from inside the route.
 */
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('index.html has no #root element for the app to render into.');
}

createRoot(rootElement).render(
  <StrictMode>
    <ApolloProvider client={apolloClient}>
      <ThemeSync />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/auth/verify" element={<VerifyPage />} />
          <Route path="/auth/sso" element={<SsoPage />} />
          <Route path="/" element={<TodayRedirect />} />
          <Route path="/settings" element={<RequireAuth contentSlot={<SettingsRoute />} />} />
          <Route path="/:date" element={<RequireAuth contentSlot={<JournalRoute />} />} />
        </Routes>
      </BrowserRouter>
    </ApolloProvider>
  </StrictMode>,
);
