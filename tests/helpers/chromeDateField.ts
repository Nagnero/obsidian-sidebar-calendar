import type { FakeElement } from './obsidian-mock';

/** The parts of a date field, by what they hold. */
export const YEAR = 0;
export const MONTH = 1;
export const DAY = 2;

/** The order of a date field's parts, as the language sets it: Korean year first, US month first, UK day first. */
export type FieldOrder = 'ymd' | 'mdy' | 'dmy';
const ORDERS: Record<FieldOrder, number[]> = { ymd: [YEAR, MONTH, DAY], mdy: [MONTH, DAY, YEAR], dmy: [DAY, MONTH, YEAR] };

/**
 * Makes a test double's `<input type="date">` behave as Chrome's does, in the parts that matter
 * to typing: a year, a month and a day, in `order`, each collecting typed digits until it is full,
 * or until one more digit could not stay under its largest value (the year's comes from `max`),
 * then handing on to the next part; one handed on with nothing but zeros takes its smallest value.
 * The last part has none to hand on to: it keeps its digits and takes the last ones typed. A part forgets what it collected when the focus leaves it, but not on
 * a pause or a click on that same part; setting the value or a bound builds the parts anew, which
 * forgets everything, the focused part kept. The value is empty while a part is, or when the parts
 * make no real day. Digits, keys and clicks go through the field's own `keydown` and `pointerdown`
 * listeners first, and `input` is sent only when the value changed, as Chrome sends it. Another
 * element of the document taking the focus is the focus leaving the field.
 *
 * `harms` lists every time the value was set while the focus was on a part that a new value would
 * cost digits: a month or day part holding a digit, or a year that comes last holding four.
 */
export function chromeDateField(el: FakeElement, order: FieldOrder = 'ymd') {
	type Parts = [number | null, number | null, number | null];
	const read = (value: string): Parts | null => {
		const match = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(value);
		return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
	};
	const positions = ORDERS[order];
	let parts: Parts = read(el.value) ?? [null, null, null];
	// The position of the part with the focus, or -1 when none has it.
	let at = 0;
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
			if (part !== undefined && buffer !== '' && (part !== YEAR || buffer.length >= String(largest(YEAR)).length)) harms.push(describe());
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
	el.doc.addEventListener('focusin', ({ target }) => {
		if (target !== el) buffer = '';
	});
	const send = (type: string, evt: object) => el.listeners[type]?.forEach((fn) => fn(evt));
	/** What Chrome does with `key` once the field's own listeners have let it through. */
	const take = (key: string) => {
		const part = positions[at];
		if (part === undefined) return;
		if (/^[0-9]$/.test(key)) {
			const max = largest(part);
			const length = String(max).length;
			if (buffer.length >= length) buffer = buffer.slice(1 - length);
			buffer += key;
			const typed = Number(buffer);
			parts[part] = typed >= 1 ? limit(part, typed) : null;
			if ((buffer.length >= length || typed * 10 > max) && at < 2) {
				// Left full of zeros, a part takes its smallest value: "00" in a month moves on as 01.
				if (typed === 0) parts[part] = 1;
				buffer = '';
				at += 1;
			}
		} else if (key === 'Backspace' || key === 'Delete') {
			parts[part] = null;
			buffer = '';
		} else if (key === 'ArrowLeft' || key === 'ArrowRight') {
			buffer = '';
			at = Math.max(0, Math.min(2, at + (key === 'ArrowLeft' ? -1 : 1)));
		} else if (key === 'ArrowUp' || key === 'ArrowDown') {
			const value = parts[part] ?? null;
			const max = largest(part);
			if (value !== null) parts[part] = ((value - 1 + (key === 'ArrowUp' ? 1 : max - 1)) % max) + 1;
			buffer = '';
		} else if (key === 'Tab' || key === 'ShiftTab') {
			buffer = '';
			at = key === 'Tab' ? (at < 2 ? at + 1 : -1) : at - 1;
		}
	};
	/** One key, a digit or a key name such as `Enter`, `Backspace`, `ArrowLeft`, `Tab` or `ShiftTab`, pressed at `timeStamp` ms. */
	const press = (key: string, timeStamp = 0) => {
		let prevented = false;
		if (key === 'ShiftTab') send('keydown', { key: 'Shift', timeStamp, isComposing: false, preventDefault() {} });
		send('keydown', { key: key === 'ShiftTab' ? 'Tab' : key, shiftKey: key === 'ShiftTab', timeStamp, isComposing: false, preventDefault: () => (prevented = true) });
		if (prevented) return;
		const was = el.value;
		take(key);
		if (el.value !== was) send('input', {});
	};
	return {
		harms,
		press,
		/** The focus coming to part `part` from another control, as Tab or Shift+Tab bring it. */
		enter(part: number) {
			el.focus();
			buffer = '';
			at = positions.indexOf(part);
		},
		/** A click on part `part` (`YEAR`, `MONTH` or `DAY`) at `timeStamp` ms. */
		click(part: number, timeStamp = 0) {
			send('pointerdown', { timeStamp });
			el.focus();
			const to = positions.indexOf(part);
			if (to !== at) buffer = '';
			at = to;
		},
		/** Each character of `keys` typed at `timeStamp` ms, a millisecond apart. */
		type(keys: string, timeStamp = 0) {
			[...keys].forEach((key, i) => press(key, timeStamp + i));
		},
	};
}
