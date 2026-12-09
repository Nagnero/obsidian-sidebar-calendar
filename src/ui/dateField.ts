import { FIRST_YEAR, inBounds, LAST_YEAR } from './durationDates';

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
 * This is done in every order of the parts. On Windows and macOS Chrome orders them from the system's
 * date format, which no language the app can read tells, and the field shows its order too late: up
 * to the year's second 2, "020" then "2026" and "0" then "2026" are the same keys with the same
 * values, and the first needs the year begun again there where the year comes first. So the second,
 * which Chrome alone keeps where the year comes last, ends refused there, as it did before.
 *
 * Clearing empties whichever part has the focus, so it is done only while the last digit is known
 * to have gone into the year: a digit typed over the one a part shows changes nothing and sends no
 * `input`, and emptying that part then lost it ("2" in the year, then 21 typed over a day of 02,
 * made the day 01).
 *
 * Eight digits typed in a row that write a date year first, month and day, from `FIRST_YEAR` to
 * `LAST_YEAR`, become that date once all eight are in, if the year part handed on to the month or
 * day among them, as it does where the year comes before them. Six digits of a date typed into the
 * year leave it at a year that can still become one ("271205" leaves 0205), and after a click on it
 * the whole date typed again ran on from it, 20271205 giving 2052-02-05. Up to its fifth digit that
 * is also a slip, then a year split by a click ("271", 205, a click, 2 and 0315), which must keep the
 * year's digits, so nothing is decided before the eighth.
 */
export function startYearsOver(field: HTMLInputElement): void {
	// The digits the year part holds, '' when it holds none, or null when that is not known, as after
	// a digit that may have gone into another part. A click or an arrow leaves this as it is: on the
	// year the part keeps its digits, and another part the focus moves to holds none a restart could lose.
	let collected: string | null = '';
	// A click or an arrow since the last digit known to be the year's: the focus may be on another part.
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
	// The digits typed in a row since anything else was pressed or clicked; the last date they left the
	// value at; whether one changed the year alone, and then one the month or day alone; and whether
	// the eighth is in and waits for what it did.
	let row: { digits: string; seen: string; year: boolean; handed: boolean; eighth: boolean } | null = null;
	const begin = () => {
		row = { digits: '', seen: field.value, year: false, handed: false, eighth: false };
	};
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
	/** Notes which parts the digit just typed changed, and once the eighth is in, puts the date they write. */
	const follow = (changed: boolean) => {
		if (row === null) return;
		const value = field.value;
		if (changed && value !== '' && row.seen !== '') {
			const year = yearOf(value) !== yearOf(row.seen);
			const day = value.slice(-5) !== row.seen.slice(-5);
			if (year && !day) row.year = true;
			else if (day && !year && row.year) row.handed = true;
		}
		if (value !== '') row.seen = value;
		if (!row.eighth) return;
		const { digits, handed } = row;
		row = null;
		const date = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
		if (!handed || !inBounds(date) || value === date) return;
		field.value = date;
		collected = null;
		emptied = null;
		blind = false;
		field.dispatchEvent(new Event('input', { bubbles: true }));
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
		follow(false);
		moved();
		begin();
	});
	field.addEventListener('focus', () => {
		settle(null);
		follow(false);
		empty();
		zeroed = false;
		begin();
	});
	field.addEventListener('keydown', (evt) => {
		settle(null);
		follow(false);
		if (!/^[0-9]$/.test(evt.key) || evt.ctrlKey || evt.altKey || evt.metaKey) {
			if (KEYS_SILENT.has(evt.key)) return;
			begin();
			// An arrow keeps the focus on the year, or moves it to a part next to it, as a click does, and
			// the keys that keep a part's digits keep the year's. But after a 0 has emptied the value, the
			// year part may hold zeros ahead of the year it shows, and digits typed on could run on from a
			// year begun with them into another that is taken ("0", "2", ArrowLeft, "0120315" would give
			// 2031-05-02), so the year is left to Chrome from there: refused where it comes first, the last
			// four digits typed where it comes last.
			const keeping = evt.key === 'ArrowLeft' || evt.key === 'ArrowRight' || KEYS_KEEPING.has(evt.key);
			if (keeping && zeroed) {
				empty();
				blind = true;
			} else if (keeping) {
				if (!KEYS_KEEPING.has(evt.key)) moved();
			} else if (KEYS_LEAVING.has(evt.key)) {
				empty();
				zeroed = false;
			} else if (evt.key !== 'Enter') {
				collected = null;
				emptied = null;
			}
			return;
		}
		if (row !== null) {
			row.digits += evt.key;
			if (row.digits.length === 8) row.eighth = true;
			else if (row.digits.length > 8) row = null;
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
	field.addEventListener('input', () => {
		const typed = last !== null;
		settle(field.value);
		if (typed) follow(true);
	});
	// The eighth digit sends no input when it changes nothing; it is followed when its key comes up.
	field.addEventListener('keyup', () => {
		settle(null);
		follow(false);
	});
}

/** Keys that change nothing typed: the focus stays on its part, which keeps what it collected. */
const KEYS_SILENT = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock']);
/** Keys that do nothing in Chrome's date field: the focus stays on its part, which keeps its digits. */
const KEYS_KEEPING = new Set(['Home', 'End', 'PageUp', 'PageDown']);
/** Keys that empty the part with the focus, or move it away from the year, so the year part holds nothing typed. */
const KEYS_LEAVING = new Set(['Backspace', 'Delete', 'Tab', 'ArrowUp', 'ArrowDown']);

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
