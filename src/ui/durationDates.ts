import { addDays, DayKey, diffDays } from '../date/dayKey';

/** The dates the duration dialog holds; null while a field holds something that is not a date. */
export interface DialogDates {
	start: DayKey | null;
	end: DayKey | null;
}

/** A change in one of the dialog's fields: its start, its number of days (typed, stepped or a chip), or its end. */
export type DatesEdit = { start: DayKey | null } | { days: number | null } | { end: DayKey | null };

/** How many days `dates` cover, or null when they are not a range: a date missing, or the start after the end. */
export function rangeDays({ start, end }: DialogDates): number | null {
	return start !== null && end !== null && start <= end ? diffDays(start, end) + 1 : null;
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
