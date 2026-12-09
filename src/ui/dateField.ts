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
 * through any pause, a click on the same part, Enter, or an arrow with no part to go to. Where the
 * year comes first, "19" typed there meaning the day (0019, refused), then "2026", made 1920 and put
 * 02 and 06 into the month and day. So a digit that cannot carry the year typed so far on toward a
 * year the dialogs take (`FIRST_YEAR` to `LAST_YEAR`), but can begin one, first clears what the part
 * has collected, as moving to another part does: after "19" no such year starts with 192, so the 2
 * of 2026 begins it. A year that can still become one keeps its digits however slowly they come,
 * and whatever is clicked or pressed between them.
 *
 * Where the year comes last (`yearFirst` false), nothing is done: Chrome goes on taking the last four
 * digits typed there, which are already the year typed last, and starting it over could only drop
 * some ("0", then "2026", became 0026).
 *
 * Clearing empties whichever part has the focus, so it is done only while the last digit is known
 * to have gone into the year: a digit typed over the one a part shows changes nothing and sends no
 * `input`, and emptying that part then lost it ("2" in the year, then 21 typed over a day of 02,
 * made the day 01).
 */
export function startYearsOver(field: HTMLInputElement, yearFirst = yearComesFirst()): void {
	if (!yearFirst) return;
	// The digits the year part holds, '' when it holds none, or null when that is not known, as after
	// a digit that may have gone into another part. A click or ArrowLeft leaves this as it is: on the
	// year the part keeps its digits, and another part the focus moves to holds none a restart could lose.
	let collected: string | null = '';
	// A click or ArrowLeft since the last digit known to be the year's: the focus may be on another part.
	let clicked = false;
	// The date before a digit emptied a part (a 0 begins none), and what the year part holds if the
	// digits typed since went there, while nothing but digits has been typed: the part that takes a
	// value back is the one they went into.
	let emptied: { from: string; digits: string | null } | null = null;
	// Whether the year part may hold zeros ahead of the year it shows, typed while the value was empty.
	let blind = false;
	// Whether a digit has emptied the value since the focus came or left a part, as a 0 begun with does.
	let zeroed = false;
	let last: { before: string; digit: string; restarted: boolean } | null = null;
	// Learns where the last digit went from what it changed; `after` is null when it sent no input.
	const settle = (after: string | null) => {
		if (last === null) return;
		const { before, digit, restarted } = last;
		last = null;
		const onto = (held: string | null) => (held === null ? null : held.length < 4 ? held + digit : held.slice(1) + digit);
		if (after === null && before !== '') {
			// Unchanged: typed over a part that showed it. After a restart, with no click since, that
			// part is the year, begun again on the digit it showed.
			collected = restarted && !clicked && yearOf(before) === Number(digit) ? digit : null;
			return;
		}
		if (after === null || after === '') {
			if (after === '') zeroed = true;
			emptied = after === '' ? { from: before, digits: onto(collected) } : emptied && { from: emptied.from, digits: onto(emptied.digits) };
			collected = null;
			blind = true;
			return;
		}
		const phase = before === '' ? emptied : null;
		const from = before !== '' ? before : (phase?.from ?? '');
		emptied = null;
		const [was, now] = [yearOf(from), yearOf(after)];
		if (was === null || now === null || was === now || from.slice(-5) !== after.slice(-5)) {
			// Into the month or day, and the year part, left behind, holds nothing; or no telling.
			const elsewhere = before !== '' && was !== null && was === now;
			collected = elsewhere ? '' : null;
			if (elsewhere) blind = false;
			return;
		}
		clicked = false;
		const next = onto(phase !== null ? phase.digits : restarted ? '' : collected);
		if (next !== null && Number(next) === now) {
			collected = next;
			blind = false;
			return;
		}
		const guess = blind ? undefined : [`${was}${digit}`, digit].find((digits) => Number(digits) === now);
		collected = guess ?? String(now).padStart(4, '0');
	};
	const empty = () => {
		collected = '';
		emptied = null;
		blind = false;
	};
	const moved = () => {
		clicked = true;
		emptied = null;
	};
	field.addEventListener('pointerdown', () => {
		settle(null);
		moved();
	});
	field.addEventListener('focus', () => {
		settle(null);
		empty();
		zeroed = false;
	});
	field.addEventListener('keydown', (evt) => {
		settle(null);
		if (!/^[0-9]$/.test(evt.key) || evt.ctrlKey || evt.altKey || evt.metaKey) {
			// ArrowLeft keeps the focus on the year, which is first, or moves it toward the year, as a click does,
			// and the keys that keep a part's digits keep the year's. But after a 0 has emptied the value, the digits
			// typed on can run on from a year begun with it into another that is taken ("0", "2", ArrowLeft, "0120315"
			// would give 2031-05-02), so there they are taken as leaving the year, as before, which leaves it refused.
			const keeping = evt.key === 'ArrowLeft' || KEYS_KEEPING.has(evt.key);
			if (keeping && zeroed) empty();
			else if (evt.key === 'ArrowLeft') moved();
			else if (KEYS_LEAVING.has(evt.key)) {
				empty();
				zeroed = false;
			} else if (!keeping && !KEYS_IN_PLACE.has(evt.key)) {
				collected = null;
				emptied = null;
			}
			return;
		}
		const restarted =
			collected !== null &&
			collected !== '' &&
			collected.length < 4 &&
			yearOf(field.value) === Number(collected) &&
			!startsYear(collected + evt.key) &&
			startsYear(evt.key);
		if (restarted) restart(field);
		last = { before: field.value, digit: evt.key, restarted };
	});
	field.addEventListener('input', () => settle(field.value));
}

/** Keys after which the focus stays on its part, and the part keeps what it collected. */
const KEYS_IN_PLACE = new Set(['Enter', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock']);
/** Keys that do nothing in Chrome's date field: the focus stays on its part, which keeps its digits. */
const KEYS_KEEPING = new Set(['Home', 'End', 'PageUp', 'PageDown']);
/** Keys that empty the part with the focus, or move it away from the year, so the year part holds nothing typed. */
const KEYS_LEAVING = new Set(['Backspace', 'Delete', 'Tab', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/**
 * Whether the year comes first in a date field. Chrome orders its parts as the app's language orders
 * a short date, the language `Intl` takes when given none.
 */
export function yearComesFirst(): boolean {
	const order = new Intl.DateTimeFormat(undefined, { dateStyle: 'short' }).formatToParts(new Date(Date.UTC(2006, 0, 2, 12))).map((part) => part.type);
	const year = order.indexOf('year');
	return year >= 0 && year < order.indexOf('month') && year < order.indexOf('day');
}

/** The year of a date `value`, or null when it holds no date. */
function yearOf(value: string): number | null {
	const match = /^(\d{4,})-\d{2}-\d{2}$/.exec(value);
	return match ? Number(match[1]) : null;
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
