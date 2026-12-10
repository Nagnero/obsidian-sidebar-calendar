import type { DayKey } from './date/dayKey';

/** What `confirmedOnScreen` needs of the calendar view an edit was made in. */
export interface ShowsDays {
	/** Whether the view is in sight with a day from `start` to `end` among the weeks it shows. */
	showsAny: (start: DayKey, end: DayKey) => boolean;
}

/**
 * Whether the calendar an edit was made in already shows that it landed, so its notice is left
 * out. Only on a phone or tablet (`mobile`), where a notice lies over the calendar's header and
 * hides its month and buttons. That `view` must be in sight with the entry's new days, from `start`
 * to `end`, among the weeks it shows: those it selected and brought into view after a drop, a
 * handle or its menu, or, from an Overdue row, where it stays on today for the next one, the weeks
 * it already showed. An edit made anywhere else, such as a note's own menu, gets its notice even
 * while a calendar is in sight beside the note, as on a tablet: that calendar does not show where
 * the line went. So does one that lands outside the weeks shown.
 */
export function confirmedOnScreen(mobile: boolean, view: ShowsDays | undefined, start: DayKey, end: DayKey): boolean {
	return mobile && view !== undefined && view.showsAny(start, end);
}

/** Whether a view's content element is on screen: one in a closed drawer or a collapsed sidebar is not. */
export function inSight(el: HTMLElement): boolean {
	return el.isShown() && el.clientWidth > 0 && el.clientHeight > 0;
}
