import type { DayKey } from '../date/dayKey';
import type { CalendarEvent } from '../types';
import { compareByStart, compareForGrid } from './sortEntries';

/** Overdue to-dos listed before a "Show N more" row. */
export const OVERDUE_SHOWN = 10;

/** What tells a to-do from the others while its note changes around it. */
type TodoRef = Pick<CalendarEvent, 'path' | 'title' | 'line'>;

/** The one of `todos` that `ref` is: of its note and title, the nearest to its line. */
export function sameTodo<T extends TodoRef>(todos: readonly T[], ref: TodoRef): T | undefined {
	return todos
		.filter((todo) => todo.path === ref.path && todo.title === ref.title)
		.sort((a, b) => Math.abs(a.line - ref.line) - Math.abs(b.line - ref.line))[0];
}

/**
 * The open to-dos whose last day is before `today`, the latest to end first, with those just `ticked` here in their
 * places: the first `OVERDUE_SHOWN` unless `all`, and how many more there are. Years of unchecked to-dos would be thousands of rows, slow to draw on
 * every keystroke in a daily note and too many to read.
 */
export function overdueEntries(
	events: readonly CalendarEvent[],
	today: DayKey,
	all: boolean,
	ticked: readonly TodoRef[] = [],
): { shown: CalendarEvent[]; more: number } {
	const late = events.filter((e) => !e.onCalendar && e.task !== null && e.end < today);
	const kept = new Set(ticked.map((ref) => sameTodo(late.filter((e) => e.task === 'done'), ref)));
	const overdue = late.filter((e) => e.task === 'open' || kept.has(e)).sort((a, b) => (a.end === b.end ? compareByStart(b, a) : a.end < b.end ? 1 : -1));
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
