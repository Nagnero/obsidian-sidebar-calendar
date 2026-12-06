import { addDays, addMonths, dayOfWeek, DayKey, diffDays, makeDayKey, Weekday, yearMonth } from './dayKey';

/** The rows the calendar shows: `rows` consecutive weeks, the first starting on `top`. */
export interface WeekWindow {
	top: DayKey;
	rows: number;
}

/** Rows a drag under way shows at least, so a view of one or two weeks leaves it somewhere to go. */
export const DRAG_ROWS = 3;

/** The first day of the week holding `day`, for weeks starting on `weekStart`. */
export function startOfWeek(day: DayKey, weekStart: Weekday): DayKey {
	return addDays(day, -((dayOfWeek(day) - weekStart + 7) % 7));
}

/** A month's own rows: from the week holding the 1st to the week holding its last day. */
export function monthWindow(year: number, month: number, weekStart: Weekday): WeekWindow {
	const next = month === 12 ? makeDayKey(year + 1, 1, 1) : makeDayKey(year, month + 1, 1);
	const top = startOfWeek(makeDayKey(year, month, 1), weekStart);
	const lastRow = startOfWeek(addDays(next, -1), weekStart);
	return { top, rows: diffDays(top, lastRow) / 7 + 1 };
}

/**
 * `window` for weeks that now start on `weekStart`. A whole month is laid out again, so it keeps
 * all its days; other windows start with the week holding the old top week's middle day, which
 * keeps most of what was in view. A window already on that week start is returned as it is.
 */
export function restartWeeks(window: WeekWindow, wholeMonth: boolean, weekStart: Weekday): WeekWindow {
	if (startOfWeek(window.top, weekStart) === window.top) return window;
	if (!wholeMonth) return { ...window, top: startOfWeek(addDays(window.top, 3), weekStart) };
	const { year, month } = windowMonth(window);
	return monthWindow(year, month, weekStart);
}

/** The window's weeks, 7 days each. */
export function windowWeeks({ top, rows }: WeekWindow): DayKey[][] {
	return Array.from({ length: rows }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(top, w * 7 + d)));
}

/**
 * The month the window is named after: the month of its top row's last day, so the top row
 * decides it and a row that starts a month belongs to that month.
 */
export function windowMonth({ top }: WeekWindow): { year: number; month: number } {
	return yearMonth(addDays(top, 6));
}

/**
 * The window showing `day`: `fixed` rows from its week, or else its month's own rows, with `day`'s
 * week on top in the one-week view (`compact`).
 */
export function windowOf(day: DayKey, fixed: number | null, compact: boolean, weekStart: Weekday): WeekWindow {
	const top = startOfWeek(day, weekStart);
	if (fixed !== null) return { top, rows: fixed };
	const { year, month } = yearMonth(day);
	const window = monthWindow(year, month, weekStart);
	return compact ? { ...window, top } : window;
}

/**
 * The window after the weeks shown change from `from` to `to` (a number of rows, or null for the
 * whole month). A number of rows starts at the `selected` day's week when the month was shown, and
 * keeps the top row otherwise; the whole month is the month of the top row.
 */
export function resizeWindow(window: WeekWindow, selected: DayKey, from: number | null, to: number | null, weekStart: Weekday): WeekWindow {
	if (to === null) {
		const { year, month } = windowMonth(window);
		return monthWindow(year, month, weekStart);
	}
	return { top: from === null ? startOfWeek(selected, weekStart) : window.top, rows: to };
}

/**
 * What the view measures, in pixels, to share the pane between the weeks and the day list. A week
 * row is `fixed` (its date numbers, its "+N" line and its border) plus `lane` for each bar lane.
 */
export interface PaneHeights {
	/** The pane's inner height. */
	pane: number;
	/** What sits over the weeks: the month's header and the weekday names. */
	header: number;
	/** A warning above the month, which scrolls with the view; see `fitPane`. */
	above: number;
	fixed: number;
	lane: number;
}

/**
 * Below this room for the day list, the whole month folds to one week: it is what the list's
 * heading, a group label and its first row take at the default sizes (34, 18 and 40 px), so above
 * it the month stays whole with the list visibly starting under it and scrolling with the pane, as
 * under a number of weeks set. At the default sizes on a desktop (rows of 56 px and 16 a lane), a
 * five-row month stays whole with three lanes down to a 680 px pane (a maximized 1366×768 window),
 * and with one lane down to 520 px; a six-row one down to 784 and 592 px.
 */
export const LIST_FOLD_ROOM = 92;

/** From this room on, the weeks stay put and the list scrolls on its own beneath them. */
export const LIST_SCROLL_ROOM = 200;

/** How the weeks and the day list share the pane; see `fitPane`. */
export interface PaneFit {
	/** Bar lanes in each week row. */
	lanes: number;
	/** Only the window's top row is shown. */
	compact: boolean;
	/** The weeks stay put and the list scrolls on its own; otherwise the pane scrolls as a whole. */
	pinned: boolean;
}

/**
 * How the weeks and the day list share the pane, for `rows` week rows (a number of weeks set, or
 * the month's own rows when `wholeMonth`); null when it cannot tell, as a hidden pane or one not
 * laid out yet measures nothing, and folding then would bring back another month when it is shown.
 *
 * - `lanes`: `maxLanes`, the bar rows set. Where `adapt` (a phone or a tablet, whose pane is the
 *   size of its screen) the rows give up lanes, down to one, until the list gets `LIST_SCROLL_ROOM`
 *   under them, rather than push the list off the screen or fold the month. Elsewhere the whole
 *   month gives up lanes, down to one, only as far as it takes to leave the list `LIST_FOLD_ROOM`,
 *   so a six-row month on a laptop shows fewer bars rather than one week.
 * - `compact`: the whole month folds to one week only when even then the list would get less than
 *   `LIST_FOLD_ROOM`; a number of weeks never folds. The one row then gets its lanes back as far
 *   as the room allows.
 * - `pinned`: the list gets `LIST_SCROLL_ROOM` under the rows shown, besides the warning `above`;
 *   otherwise the pane scrolls as a whole, so the list is never a scroller of its own squeezed to
 *   a sliver below them, as in a phone's landscape drawer.
 *
 * The warning is left out of the rest, so it scrolls with the view rather than folding the month
 * while the user works it out. The rows are counted whole however many are drawn, so showing one
 * row never flips the decision back.
 */
export function fitPane(heights: PaneHeights, rows: number, wholeMonth: boolean, maxLanes: number, adapt: boolean): PaneFit | null {
	const { pane, header, above, fixed, lane } = heights;
	if (pane <= 0 || fixed <= 0) return null;
	const room = (shown: number, lanes: number) => pane - header - shown * (fixed + lanes * lane);
	const fit = (shown: number) => {
		if (!adapt) return maxLanes;
		let lanes = maxLanes;
		while (lanes > 1 && room(shown, lanes) < LIST_SCROLL_ROOM) lanes--;
		return lanes;
	};
	let lanes = fit(rows);
	// Elsewhere a whole month gives up lanes too, but only as many as keep it from folding.
	if (wholeMonth && !adapt) while (lanes > 1 && room(rows, lanes) < LIST_FOLD_ROOM) lanes--;
	const compact = wholeMonth && room(rows, lanes) < LIST_FOLD_ROOM;
	if (compact) lanes = fit(1);
	return { lanes, compact, pinned: room(compact ? 1 : rows, lanes) - above >= LIST_SCROLL_ROOM };
}

/**
 * The rows `fitPane` decides on for the whole month: the window's own, or in the one-week view
 * (`compact`) the rows of the month its row is named after. A window slid a week at a time keeps
 * its rows, so one that fits never folds when its top row reaches a longer month; a step into that
 * month brings its rows, which fold when they do not fit; and the one-week view unfolds into the
 * whole month it is in once that fits, whose rows are the ones it decided on, so it never flips back.
 */
export function fitRows(window: WeekWindow, compact: boolean, weekStart: Weekday): number {
	if (!compact) return window.rows;
	const { year, month } = windowMonth(window);
	return monthWindow(year, month, weekStart).rows;
}

/** How many of the window's rows are drawn: one in the one-week view, and at least `DRAG_ROWS` during a drag. */
export function drawnRows(window: WeekWindow, compact: boolean, dragging: boolean): number {
	const shown = compact ? 1 : window.rows;
	return dragging ? Math.max(shown, DRAG_ROWS) : shown;
}

/**
 * `window` with `day` in its first `rows` rows: unchanged when it is there, else with `day`'s week
 * on top. After a drop into the rows a drag opened, so the entry does not vanish with them.
 */
export function revealDay(window: WeekWindow, rows: number, day: DayKey, weekStart: Weekday): WeekWindow {
	return windowWeeks({ ...window, rows }).flat().includes(day) ? window : { ...window, top: startOfWeek(day, weekStart) };
}

/** `window` slid by `weeks` weeks, keeping its number of rows. */
export function slideWindow(window: WeekWindow, weeks: number): WeekWindow {
	return { ...window, top: addDays(window.top, 7 * weeks) };
}

/** The own rows of the month `months` after the one `window` is named after. */
export function shiftMonth(window: WeekWindow, months: number, weekStart: Weekday): WeekWindow {
	const { year, month } = windowMonth(window);
	const index = year * 12 + (month - 1) + months;
	return monthWindow(Math.floor(index / 12), (index % 12) + 1, weekStart);
}

/**
 * The day a key moves the keyboard focus to from `day` in the calendar's grid, or null for a key
 * that moves nothing: the arrows a day or a week, Home and End to the week's ends, and Page Up and
 * Page Down a month, as in a date picker.
 */
export function dayForKey(key: string, day: DayKey, weekStart: Weekday): DayKey | null {
	switch (key) {
		case 'ArrowLeft':
			return addDays(day, -1);
		case 'ArrowRight':
			return addDays(day, 1);
		case 'ArrowUp':
			return addDays(day, -7);
		case 'ArrowDown':
			return addDays(day, 7);
		case 'Home':
			return startOfWeek(day, weekStart);
		case 'End':
			return addDays(startOfWeek(day, weekStart), 6);
		case 'PageUp':
			return addMonths(day, -1);
		case 'PageDown':
			return addMonths(day, 1);
		default:
			return null;
	}
}

/**
 * `window` with `day` in its first `rows` rows, for the keyboard focus to follow: unchanged when
 * it is there, else a month's own rows become that day's month, and weeks shown a few at a time
 * (`byWeek`) slide only as far as it takes, so the arrows move through the weeks one at a time.
 */
export function windowShowing(window: WeekWindow, rows: number, day: DayKey, byWeek: boolean, weekStart: Weekday): WeekWindow {
	if (windowWeeks({ ...window, rows }).flat().includes(day)) return window;
	if (!byWeek) {
		const { year, month } = yearMonth(day);
		return monthWindow(year, month, weekStart);
	}
	const week = startOfWeek(day, weekStart);
	return { ...window, top: day < window.top ? week : addDays(week, -7 * (rows - 1)) };
}
