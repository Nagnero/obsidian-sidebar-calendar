import type { CalendarEvent } from '../types';
import { compareForGrid } from './sortEntries';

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
