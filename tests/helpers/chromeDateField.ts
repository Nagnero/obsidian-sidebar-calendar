import type { FakeElement } from './obsidian-mock';

/**
 * Makes a test double's `<input type="date">` behave as Chrome's does, in the parts that matter
 * to typing: a year, a month and a day, in Korean order, each collecting typed digits until it
 * is full, or until one more digit could not stay under its largest value (the year's comes from
 * `max`), then handing on to the next part. A part forgets what it collected when the focus
 * leaves it, but not on a pause or a click on that same part; setting the value or a bound builds
 * the parts anew, which forgets everything, the focused part kept. The value is empty while a
 * part is, or when the parts make no real day. Digits and clicks go through the field's own
 * `keydown` and `pointerdown` listeners first, and each digit sends `input`. Another element of
 * the document taking the focus is the focus leaving the field.
 */
export function chromeDateField(el: FakeElement) {
	type Parts = [number | null, number | null, number | null];
	const read = (value: string): Parts | null => {
		const match = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(value);
		return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
	};
	let parts: Parts = read(el.value) ?? [null, null, null];
	let at = 0;
	let buffer = '';
	const largest = () => [Number((el.attrs.max ?? '275760').split('-')[0]), 12, 31];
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
	return {
		/** The focus coming to part `part` from another control, as Tab or Shift+Tab bring it. */
		enter(part: number) {
			el.focus();
			buffer = '';
			at = part;
		},
		/** A click on part `part` (0 year, 1 month, 2 day) at `timeStamp` ms. */
		click(part: number, timeStamp = 0) {
			send('pointerdown', { timeStamp });
			el.focus();
			if (part !== at) buffer = '';
			at = part;
		},
		/** Each character of `keys` typed at `timeStamp` ms, a millisecond apart. */
		type(keys: string, timeStamp = 0) {
			[...keys].forEach((key, i) => {
				let prevented = false;
				send('keydown', { key, timeStamp: timeStamp + i, isComposing: false, preventDefault: () => (prevented = true) });
				if (prevented || !/^[0-9]$/.test(key)) return;
				const max = largest()[at] ?? 31;
				const length = String(max).length;
				if (buffer.length >= length) buffer = buffer.slice(1 - length);
				buffer += key;
				const typed = Number(buffer);
				parts[at] = typed >= 1 ? typed : null;
				if (buffer.length >= length || typed * 10 > max) {
					buffer = '';
					at = Math.min(at + 1, 2);
				}
				send('input', {});
			});
		},
	};
}
