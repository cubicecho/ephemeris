// A journal day is a calendar day in the writer's own life: a `YYYY-MM-DD`
// string in the browser's timezone and never an instant. The day maths —
// today, checking a day from a URL, stepping along the calendar, writing a day
// with its year — is cubeui's `@/lib/day`; what is left here is the one piece
// of wording that is this app's.

import { addDays, type Day, dayToDate } from '@/lib/day';

// Weekday and date with no year: the page's description carries the year, so
// none of `formatDay`'s styles fits (`full` writes the year a second time).
const weekdayAndDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * Names a day the way the page is titled.
 *
 * @param day - The day, as `YYYY-MM-DD`.
 * @param today - Today, as `useToday()` has it, so the name moves on at midnight with the page.
 * @returns "Today", "Yesterday", or the weekday and date.
 */
export function dayTitle(day: Day, today: Day): string {
  if (day === today) {
    return 'Today';
  }
  if (day === addDays(today, -1)) {
    return 'Yesterday';
  }
  return weekdayAndDate.format(dayToDate(day));
}
