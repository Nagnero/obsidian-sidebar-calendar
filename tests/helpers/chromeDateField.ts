import type { FakeElement } from './obsidian-mock';

/** The parts of a date field, by what they hold. */
export const YEAR = 0;
export const MONTH = 1;
export const DAY = 2;

/** The order of a date field's parts: Korean year first, US month first, UK day first. */
export type FieldOrder = 'ymd' | 'mdy' | 'dmy';
const ORDERS: Record<FieldOrder, number[]> = { ymd: [YEAR, MONTH, DAY], mdy: [MONTH, DAY, YEAR], dmy: [DAY, MONTH, YEAR] };
/** A language Chrome orders a date field's parts in each way for, where the system writes dates as that language does. */
export const ORDER_LOCALES: Record<FieldOrder, string> = { ymd: 'ko', mdy: 'en-US', dmy: 'en-GB' };

/**
 * Makes `locale` the app's language until the returned function is called: the one `Intl` takes when
 * given none, as Chrome's is in the app. A date field's order does not follow it: on Windows and
 * macOS Chrome takes that from the system's date format.
 */
export function useAppLocale(locale: string): () => void {
	const original = Intl.DateTimeFormat;
	const inLocale = function (locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
		return new original(locales ?? locale, options);
	} as unknown as typeof Intl.DateTimeFormat;
	Object.assign(inLocale, { supportedLocalesOf: original.supportedLocalesOf.bind(original) });
	Intl.DateTimeFormat = inLocale;
	return () => {
		Intl.DateTimeFormat = original;
	};
}

/**
 * Makes a test double's `<input type="date">` behave as Chrome's does, in the parts that matter
 * to typing: a year, a month and a day, in `order`, each collecting typed digits until it is full,
 * or until one more digit could not stay under its largest value (the year's comes from `max`),
 * then handing on to the next part. The last part has none to hand on to: it keeps its digits and
 * takes the last ones typed. A part forgets what it collected when the focus leaves it, by a click
 * on another part, an arrow, Tab or Shift+Tab, or another element taking the focus, and one left
 * with nothing but zeros then takes its smallest value. It keeps them through a pause, a click on
 * that same part, Enter, Home, End, Page Up or Page Down, and an arrow with no part to go to: Left
 * on the first, Right on the last. Tab on the last part goes to the field's picker button, where
 * digits do nothing, and Shift+Tab comes back to the last part; Shift+Tab on the first leaves the
 * field. Setting the value or a bound builds the parts anew, which forgets everything, the focused
 * part kept. The value is empty while a part is, or when the parts make no real day. Digits, keys
 * and clicks go through the field's own `keydown` and `pointerdown` listeners first, `input` is sent
 * only when the value changed, as Chrome sends it, and `keyup` after, while the field has the focus.
 *
 * `harms` lists every time the value was set while the focus was on a part that a new value would
 * cost digits, with the value set: a month or day part holding a digit, or a year that comes last
 * holding four.
 */
export function chromeDateField(el: FakeElement, order: FieldOrder = 'ymd') {
	type Parts = [number | null, number | null, number | null];
	const read = (value: string): Parts | null => {
		const match = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(value);
		return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
	};
	const positions = ORDERS[order];
	let parts: Parts = read(el.value) ?? [null, null, null];
	// The position of the part with the focus, or -1 when none has it: then `out` says where it is,
	// on the field's picker button after the parts, on the control before the field, or elsewhere.
	let at = 0;
	let out: 'picker' | 'before' | 'away' = 'away';
	let buffer = '';
	const harms: string[] = [];
	const largest = (part: number) => (part === YEAR ? Number((el.attrs.max ?? '275760').split('-')[0]) : part === MONTH ? 12 : 31);
	const limit = (part: number, n: number) => Math.min(n, part === YEAR ? 275760 : part === MONTH ? 12 : 31);
	const describe = () => `${order} ${['year', 'month', 'day'][positions[at] ?? 0]} holding "${buffer}"`;
	Object.defineProperty(el, 'value', {
		configurable: true,
		get: () => {
			const [y, m, d] = parts;
			if (y === null || m === null || d === null) return '';
			const date = new Date(Date.UTC(2000, m - 1, d));
			if (date.getUTCMonth() !== m - 1 || (m === 2 && d === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)))) return '';
			return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
		},
		set: (value: string) => {
			const part = positions[at];
			if (part !== undefined && buffer !== '' && (part !== YEAR || buffer.length >= String(largest(YEAR)).length)) harms.push(`${describe()}, set to ${value || '(empty)'}`);
			parts = read(value) ?? [null, null, null];
			buffer = '';
		},
	});
	let min = el.min;
	Object.defineProperty(el, 'min', {
		configurable: true,
		get: () => min,
		set: (value: string) => {
			min = value;
			buffer = '';
		},
	});
	const send = (type: string, evt: object) => el.listeners[type]?.forEach((fn) => fn(evt));
	/** The focus leaving the part it is on, which forgets its digits and takes 1 for a part of zeros. */
	const leave = () => {
		const part = positions[at];
		if (part !== undefined && buffer !== '' && Number(buffer) === 0) parts[part] = 1;
		buffer = '';
	};
	/** `move` run with `input` sent after it if it changed the value. */
	const changing = (move: () => void) => {
		const was = el.value;
		move();
		if (el.value !== was) send('input', {});
	};
	el.doc.addEventListener('focusin', ({ target }) => {
		if (target === el || at < 0) return;
		changing(leave);
		at = -1;
		out = 'away';
	});
	/** What Chrome does with `key` once the field's own listeners have let it through. */
	const take = (key: string) => {
		const part = positions[at];
		if (part === undefined) {
			if (out === 'picker' && key === 'ShiftTab') at = 2;
			else if (out === 'picker' && key === 'Tab') out = 'away';
			else if (out === 'before' && key === 'Tab') {
				el.focus();
				at = 0;
			}
			return;
		}
		if (/^[0-9]$/.test(key)) {
			const max = largest(part);
			const length = String(max).length;
			if (buffer.length >= length) buffer = buffer.slice(1 - length);
			buffer += key;
			const typed = Number(buffer);
			parts[part] = typed >= 1 ? limit(part, typed) : null;
			if ((buffer.length >= length || typed * 10 > max) && at < 2) {
				leave();
				at += 1;
			}
		} else if (key === 'Backspace' || key === 'Delete') {
			parts[part] = null;
			buffer = '';
		} else if (key === 'ArrowLeft' || key === 'ArrowRight') {
			const to = at + (key === 'ArrowLeft' ? -1 : 1);
			if (to < 0 || to > 2) return;
			leave();
			at = to;
		} else if (key === 'ArrowUp' || key === 'ArrowDown') {
			const value = parts[part] ?? null;
			const max = largest(part);
			if (value !== null) parts[part] = ((value - 1 + (key === 'ArrowUp' ? 1 : max - 1)) % max) + 1;
			buffer = '';
		} else if (key === 'Tab' || key === 'ShiftTab') {
			leave();
			if (key === 'Tab' && at < 2) at += 1;
			else if (key === 'ShiftTab' && at > 0) at -= 1;
			else if (key === 'Tab') {
				at = -1;
				out = 'picker';
			} else {
				at = -1;
				out = 'before';
				el.doc.activeElement = null;
			}
		}
	};
	/** One key, a digit or a key name such as `Enter`, `Backspace`, `ArrowLeft`, `Tab` or `ShiftTab`, pressed at `timeStamp` ms. */
	const press = (key: string, timeStamp = 0) => {
		let prevented = false;
		// Keys pressed while the focus is out of the field, but for its picker button, go to another control.
		if (at >= 0 || out === 'picker') {
			if (key === 'ShiftTab') send('keydown', { key: 'Shift', timeStamp, isComposing: false, preventDefault() {} });
			send('keydown', { key: key === 'ShiftTab' ? 'Tab' : key, shiftKey: key === 'ShiftTab', timeStamp, isComposing: false, preventDefault: () => (prevented = true) });
		}
		if (!prevented) changing(() => take(key));
		if (at >= 0 || out === 'picker') send('keyup', { key: key === 'ShiftTab' ? 'Tab' : key, timeStamp });
	};
	return {
		harms,
		press,
		/** The focus coming to part `part` from another control, as Tab or Shift+Tab bring it: it leaves the field first if it was there. */
		enter(part: number) {
			if (el.doc.activeElement === el) {
				changing(leave);
				el.doc.activeElement = null;
			}
			el.focus();
			buffer = '';
			at = positions.indexOf(part);
		},
		/** A click on part `part` (`YEAR`, `MONTH` or `DAY`) at `timeStamp` ms. */
		click(part: number, timeStamp = 0) {
			send('pointerdown', { timeStamp });
			el.focus();
			const to = positions.indexOf(part);
			if (to !== at) changing(leave);
			at = to;
		},
		/** Each character of `keys` typed at `timeStamp` ms, a millisecond apart. */
		type(keys: string, timeStamp = 0) {
			[...keys].forEach((key, i) => press(key, timeStamp + i));
		},
	};
}
