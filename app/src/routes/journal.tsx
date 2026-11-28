import { useQuery } from '@apollo/client/react';
import { Link, Navigate, useParams } from 'react-router';
import { CardLayout } from '@/components/card-layout';
import { EntryForm, JournalDay } from '@/components/entries/entry-form';
import { RECENT_LIMIT, RecentDaysList } from '@/components/entries/recent-days';
import { LoadError } from '@/components/load-state';
import { PageLayout } from '@/components/page-layout';
import { Section } from '@/components/section';
import { PeriodStepper } from '@/components/ui/period-stepper';
import { useToday } from '@/components/ui/today';
import { dayTitle } from '@/lib/date';
import { addDays, formatDay, parseDay } from '@/lib/day';

/**
 * The route for one day, `/:date`.
 *
 * The page under it is keyed by the date, so moving to another day mounts a fresh editor instead of carrying the last
 * day's words across.
 */
export function JournalRoute() {
  const date = parseDay(useParams().date);
  // Kept current across midnight: the page stays on its own day, but "Today",
  // "not today" and whether › may step on all follow the clock.
  const today = useToday();

  // A hand-typed or stale URL lands on today rather than on an error: there is
  // nothing to be wrong about, and every date has an entry waiting to be written.
  if (date === undefined) {
    return <Navigate to={`/${today}`} replace />;
  }

  return <JournalDayPage key={date} date={date} today={today} />;
}

/**
 * The day's entry: the failure, the placeholder or the editor, in that order.
 *
 * It owns the day's query so the page around it draws at once and this part fills in when the day arrives.
 */
function DayEntry({ date }: { date: string }) {
  const result = useQuery(JournalDay, { variables: { date } });
  const hasNothingToShow = result.data === undefined;

  if (hasNothingToShow && result.error !== undefined) {
    // A day that failed to load is not an unwritten one: an editor here would save over it.
    return <LoadError error={result.error} onRetry={() => result.refetch()} what="this day's entry" />;
  }
  if (hasNothingToShow) {
    return <CardLayout title="Entry" level={2} loading />;
  }
  return <EntryForm date={date} entry={result.data?.entry ?? null} />;
}

/** One day's page: its date, the links to the days beside it, the entry, and on a phone the recent days. */
function JournalDayPage({ date, today }: { date: string; today: string }) {
  return (
    <PageLayout
      // A journal page is a column of prose, not a dashboard: the narrow measure.
      width="prose"
      title={dayTitle(date, today)}
      description={date === today ? formatDay(date, 'long') : `${formatDay(date, 'long')} · not today`}
      actionSlot={
        <PeriodStepper
          previousLabel="Previous day"
          nextLabel="Next day"
          previousLinkSlot={<Link to={`/${addDays(date, -1)}`} />}
          nextLinkSlot={<Link to={`/${addDays(date, 1)}`} />}
          // A journal has nothing to say about tomorrow, so there is no link to it at all.
          canGoNext={date < today}
          nextHint="Tomorrow has not happened yet"
          isCurrent={date === today}
          todayLinkSlot={<Link to={`/${today}`} />}
          todayLabel="Back to today"
        />
      }
      contentSlot={
        <div className="flex flex-col gap-6">
          <DayEntry date={date} />

          {/* The sidebar already lists these; this is the same list for the widths that
              have no sidebar. */}
          <Section
            className="md:hidden"
            title="Recent"
            description={`The last ${RECENT_LIMIT} days you wrote about.`}
            contentSlot={<RecentDaysList />}
          />
        </div>
      }
    />
  );
}
