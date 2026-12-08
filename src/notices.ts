import type { DayKey } from './date/dayKey';

/** What `confirmedOnScreen` needs of the calendar view an edit was made in. */
export interface ShowsDays {
	/** Whether the view is in sight with a day from `start` to `end` selected, its list showing an entry there. */
	shows: (start: DayKey, end: DayKey) => boolean;
}

/**
 * Whether a calendar on screen already shows that an edit to the days from `start` to `end`
 * landed, so its notice is left out. Only on a phone or tablet (`mobile`), where a notice lies over
 * the calendar's header and hides its month and buttons. An edit made in a calendar `view` (a
 * drop, a handle, its menu) shows there when that view has one of those days selected. One made
 * without a view, from an Overdue row, which leaves the calendar on today, shows in its list: the
 * row leaves Overdue, or shows its new date or category in place. That holds while any calendar
 * is in sight (`calendarInSight`); a phone's calendar is not while its drawer is closed over the
 * note whose menu made the edit, and the notice is then the word of where the entry went.
 */
export function confirmedOnScreen(mobile: boolean, view: ShowsDays | undefined, start: DayKey, end: DayKey, calendarInSight: boolean): boolean {
	if (!mobile) return false;
	return view ? view.shows(start, end) : calendarInSight;
}

/** Whether a view's content element is on screen: one in a closed drawer or a collapsed sidebar is not. */
export function inSight(el: HTMLElement): boolean {
	return el.isShown() && el.clientWidth > 0 && el.clientHeight > 0;
}
