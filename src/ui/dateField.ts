import { FIRST_YEAR, LAST_YEAR } from './durationDates';

/**
 * The `max` a dialog's date field is given, whatever dates the dialog takes. Chrome's date field
 * leaves its year part as soon as one more digit could not stay under the `max` year: with 2999,
 * a year typed as 3000 left after "300", and its last 0 went into the month and changed it. With
 * 9999 the year part always takes four digits, and the dialog refuses what is out of bounds itself
 * (see `inBounds`).
 */
export const DATE_FIELD_MAX = '9999-12-31';

/**
 * Starts the year part of a date `field` over when what is typed there can only be a new year.
 * Chrome's date field collects up to four digits in its year part until the focus leaves that part,
 * through any pause, a click on the same part or Enter: "19" typed there meaning the day (0019,
 * refused), then "2026", made 1920 and put 02 and 06 into the month and day. So a digit that cannot
 * carry the year typed so far on toward a year the dialogs take (`FIRST_YEAR` to `LAST_YEAR`), but
 * can begin one, first clears what the part has collected, as moving to another part does: after
 * "19" no such year starts with 192, so the 2 of 2026 begins it. A year that can still become one
 * keeps its digits however slowly they come, and whatever is clicked or pressed between them.
 */
export function startYearsOver(field: HTMLInputElement): void {
	// Whether the last digit went to another part, which a restart would empty. Unknown, so false,
	// after a click, the focus coming back, or a key that may move between parts; the year part
	// then either keeps its digits for this one or has none to lose.
	let elsewhere = false;
	let before: string | null = null;
	field.addEventListener('pointerdown', () => (elsewhere = false));
	field.addEventListener('focus', () => (elsewhere = false));
	field.addEventListener('keydown', (evt) => {
		if (!/^[0-9]$/.test(evt.key)) {
			if (evt.key !== 'Enter') elsewhere = false;
			return;
		}
		before = field.value;
		const typed = partYear(field.value);
		if (!elsewhere && typed !== null && !startsYear(typed + evt.key) && startsYear(evt.key)) restart(field);
	});
	field.addEventListener('input', () => {
		if (before === null) return;
		const [was, now] = [yearOf(before), yearOf(field.value)];
		elsewhere = was !== null && was === now && before !== field.value;
		before = null;
	});
}

/** The year of a date `value`, or null when it holds no date. */
function yearOf(value: string): number | null {
	const match = /^(\d{4,})-\d{2}-\d{2}$/.exec(value);
	return match ? Number(match[1]) : null;
}

/** The digits typed so far into the year of a date `value` that holds fewer than four, or null. */
function partYear(value: string): string | null {
	const year = yearOf(value);
	return year !== null && year > 0 && year < 1000 ? String(year) : null;
}

/** Whether `digits` begin a year from `FIRST_YEAR` to `LAST_YEAR`. */
function startsYear(digits: string): boolean {
	if (digits.length > 4 || digits.startsWith('0')) return false;
	return Number(digits.padEnd(4, '0')) <= LAST_YEAR && Number(digits.padEnd(4, '9')) >= FIRST_YEAR;
}

/**
 * Clears what the parts of a date `field` have collected, keeping its date and the part focused:
 * setting its value builds its parts anew. Only a whole date is put back; an empty value would
 * take the parts already filled in with it.
 */
function restart(field: HTMLInputElement): void {
	const value = field.value;
	if (value === '') return;
	field.value = '';
	field.value = value;
}
