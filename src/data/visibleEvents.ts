import type { DayKey } from '../date/dayKey';
import type { CalendarEvent } from '../types';
import { compareByStart, compareForGrid } from './sortEntries';

/** Overdue to-dos listed before a "Show N more" row. */
export const OVERDUE_SHOWN = 10;

/**
 * The open to-dos of days before `today`, most recent first: the first `OVERDUE_SHOWN` unless `all`,
 * and how many more there are. Years of unchecked to-dos would be thousands of rows, slow to draw on
 * every keystroke in a daily note and too many to read.
 */
export function overdueEntries(
	events: readonly CalendarEvent[],
	today: DayKey,
	all: boolean,
): { shown: CalendarEvent[]; more: number } {
	const overdue = events.filter((e) => !e.onCalendar && e.task === 'open' && e.start < today).sort((a, b) => compareByStart(b, a));
	const shown = all ? overdue : overdue.slice(0, OVERDUE_SHOWN);
	return { shown, more: overdue.length - shown.length };
}

export interface Visibility {
	/** Show done tasks on the grid and in the day list. */
	showDone: boolean;
}

/**
 * The entries the day list and the month grid show. Entries with `onCalendar` false are listed
 * only. The grid's are in `compareForGrid` order.
 */
export function visibleEvents(
	events: readonly CalendarEvent[],
	{ showDone }: Visibility,
): { list: readonly CalendarEvent[]; grid: readonly CalendarEvent[] } {
	const list = showDone ? events : events.filter((e) => e.task !== 'done');
	return { list, grid: list.filter((e) => e.onCalendar).sort(compareForGrid) };
}
