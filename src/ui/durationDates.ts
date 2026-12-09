import { addDays, DayKey, diffDays, parseDayKey } from '../date/dayKey';

/**
 * The first and last years a dialog takes. A year typed into a date field one digit at a time goes
 * through 0001, 0019 and 0198 on its way to 1985, and "19" typed into the year part meaning the
 * day stays 0019: an entry put on such a day would land in a daily note for the year 19, its bar
 * running through every week up to its end. A number of days large enough ends past any year too.
 * The range is narrow enough that a day typed into the year by mistake, 20 aside, cannot go on
 * into one of its years with the year typed after it, so that year starts over (`startYearsOver`).
 * Notes dated outside it are read and shown, and edited by everything that types no date.
 */
export const FIRST_YEAR = 1970;
export const LAST_YEAR = 2099;
export const FIRST_DAY: DayKey = `${FIRST_YEAR}-01-01`;
export const LAST_DAY: DayKey = `${LAST_YEAR}-12-31`;

/** Whether `day` is a real `YYYY-MM-DD` date from `FIRST_DAY` to `LAST_DAY`, one a dialog may set. */
export function inBounds(day: DayKey | null): day is DayKey {
	return day !== null && parseDayKey(day) === day && FIRST_DAY <= day && day <= LAST_DAY;
}

/** The dates the duration dialog holds; null while a field holds something that is not a date. */
export interface DialogDates {
	start: DayKey | null;
	end: DayKey | null;
}

/** A change in one of the dialog's fields: its start, its number of days (typed, stepped or a chip), or its end. */
export type DatesEdit = { start: DayKey | null } | { days: number | null } | { end: DayKey | null };

/**
 * How many days `dates` cover, or null when they are not a range: a date missing or out of bounds
 * (see `inBounds`), or the start after the end.
 */
export function rangeDays({ start, end }: DialogDates): number | null {
	return inBounds(start) && inBounds(end) && start <= end ? diffDays(start, end) + 1 : null;
}

/**
 * The dialog's dates after `edit`. A new start keeps the end, as dragging the bar's start does, so
 * the number of days follows it, and a start after the end is no range until the days or the end
 * are set again. A number of days counts from the start and moves the end; anything but a whole
 * number from 1 leaves no end. A new end keeps the start.
 */
export function editDates(dates: DialogDates, edit: DatesEdit): DialogDates {
	if ('start' in edit) return { start: edit.start, end: dates.end };
	if ('end' in edit) return { start: dates.start, end: edit.end };
	const { start } = dates;
	const { days } = edit;
	return { start, end: start !== null && days !== null && Number.isInteger(days) && days >= 1 ? addDays(start, days - 1) : null };
}
