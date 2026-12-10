import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { chromeDateField, DAY, type FieldOrder, MONTH, ORDER_LOCALES, useAppLocale, YEAR } from './helpers/chromeDateField';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp, FakeDocument, FakeElement } = (await import('obsidian')) as unknown as typeof Mock;
const { DurationModal } = await import('../src/ui/DurationModal');
const { MoveModal } = await import('../src/ui/MoveModal');
const { startYearsOver } = await import('../src/ui/dateField');
const { CALENDAR_STRINGS } = await import('../src/i18n');

const entry = { title: '가족 저녁', start: '2026-12-20', end: '2026-12-20' };

/** "Change dates…" for 가족 저녁 on the 20th, in Korean, its date fields typed as Chrome takes them, and what Apply or Enter wrote. */
function changeDates() {
	const written: string[] = [];
	const modal = new DurationModal(new MockApp() as unknown as App, entry, CALENDAR_STRINGS.ko, 'ko', (start, end) => written.push(`${start}..${end}`));
	modal.open();
	const all = (modal as unknown as Mock.Modal).contentEl.querySelectorAll();
	const el = (cls: string) => all.find((e) => e.cls.includes(cls)) as Mock.FakeElement;
	const starts = el('duration-start');
	const ends = el('duration-end');
	const enter = (field: Mock.FakeElement) => field.listeners.keydown?.forEach((fn) => fn({ key: 'Enter', isComposing: false, preventDefault() {} }));
	return { starts, ends, startsField: chromeDateField(starts), endsField: chromeDateField(ends), preview: el('duration-preview'), apply: el('mod-cta'), enter, written };
}

/** "Move to date…" for the same entry. */
function moveToDate() {
	const written: string[] = [];
	const modal = new MoveModal(new MockApp() as unknown as App, entry, CALENDAR_STRINGS.ko, 'ko', (start) => written.push(start));
	modal.open();
	const all = (modal as unknown as Mock.Modal).contentEl.querySelectorAll();
	const date = all.find((e) => e.type === 'date') as Mock.FakeElement;
	const enter = () => date.listeners.keydown?.forEach((fn) => fn({ key: 'Enter', isComposing: false, preventDefault() {} }));
	return { date, field: chromeDateField(date), move: all.find((e) => e.cls === 'mod-cta') as Mock.FakeElement, enter, written };
}

test('S1, by mouse: "19" typed into the year of Starts, then a click back on the year and "2026", gives 2026 again, not 1920', () => {
	// g5-users S1: Chrome's year part was still collecting digits, so "2026" went on from "19": 1920, then 02 and 06 into the month and day.
	const { starts, startsField, apply, preview, enter, written } = changeDates();
	startsField.click(YEAR, 0);
	startsField.type('19', 100);
	assert.equal(starts.value, '0019-12-20');
	assert.equal(apply.disabled, true, 'refused');
	startsField.click(YEAR, 3000);
	const seen: string[] = [];
	for (const [i, digit] of [...'2026'].entries()) {
		startsField.type(digit, 3100 + 150 * i);
		seen.push(starts.value);
		assert.deepEqual(written, [], 'typing writes nothing');
	}
	assert.deepEqual(seen, ['0002-12-20', '0020-12-20', '0202-12-20', '2026-12-20']);
	assert.equal(preview.text.includes('1920'), false);
	enter(starts);
	assert.deepEqual(written, [], 'the dates are the entry\'s own again: nothing to write');
});

/** Milliseconds between digits: a fast typist, a steady one, and slower than a second, where g6-final S2 lost every year. */
const PACES = [100, 500, 1100, 1500, 3000];

/** Each digit of `digits` typed into `field` `gap` ms after the one before, the first at `from`. */
function typeAtPace(field: ReturnType<typeof chromeDateField>, digits: string, from: number, gap: number) {
	[...digits].forEach((digit, i) => field.type(digit, from + gap * i));
}

test('S1, by keyboard: "19", Enter (refused), then "2026" at any pace gives 2026', () => {
	for (const gap of PACES) {
		const { starts, startsField, enter, written } = changeDates();
		startsField.click(YEAR, 0);
		startsField.type('19', 100);
		enter(starts);
		assert.deepEqual(written, [], 'refused');
		typeAtPace(startsField, '2026', 200, gap);
		assert.equal(starts.value, '2026-12-20', `${gap} ms between digits`);
	}
});

test('S1, by keyboard: "19", Tab away and Shift+Tab back to the year, then "2026" at any pace gives 2026', () => {
	for (const gap of PACES) {
		const { starts, startsField, ends } = changeDates();
		startsField.click(YEAR, 0);
		startsField.type('19', 100);
		ends.focus();
		startsField.enter(YEAR);
		typeAtPace(startsField, '2026', 200, gap);
		assert.equal(starts.value, '2026-12-20', `${gap} ms between digits`);
	}
});

test('S1 at any pace: after a refused "19", a click back on the year and "2026" gives 2026 in Starts, Ends and Move to date', () => {
	for (const gap of PACES) {
		const { starts, startsField, ends, endsField, enter, written } = changeDates();
		for (const [el, field] of [[starts, startsField], [ends, endsField]] as const) {
			field.click(YEAR, 0);
			field.type('19', 100);
			field.click(YEAR, 1000);
			typeAtPace(field, '2026', 1100, gap);
			assert.equal(el.value, '2026-12-20', `${el.cls}, ${gap} ms between digits`);
		}
		enter(ends);
		assert.deepEqual(written, [], 'the dates are the entry\'s own again');
		const move = moveToDate();
		move.field.click(YEAR, 0);
		move.field.type('19', 100);
		move.field.click(YEAR, 1000);
		typeAtPace(move.field, '2027', 1100, gap);
		assert.equal(move.date.value, '2027-12-20', `Move to date, ${gap} ms between digits`);
		move.enter();
		assert.deepEqual(move.written, ['2027-12-20']);
	}
});

test('S2: a first year typed a digit at a time stays that year at any pace, in Starts, Ends and Move to date', () => {
	// g6-final S2: every partial year is refused, so a restart after a pause of a second kept only the last digit.
	for (const gap of PACES) {
		const { starts, startsField, ends, endsField, enter, written } = changeDates();
		startsField.click(YEAR, 0);
		typeAtPace(startsField, '2025', 100, gap);
		assert.equal(starts.value, '2025-12-20', `Starts, ${gap} ms between digits`);
		endsField.click(YEAR, 20000);
		typeAtPace(endsField, '2027', 20100, gap);
		assert.equal(ends.value, '2027-12-20', `Ends, ${gap} ms between digits`);
		enter(ends);
		assert.deepEqual(written, ['2025-12-20..2027-12-20']);
		const move = moveToDate();
		move.field.click(YEAR, 0);
		typeAtPace(move.field, '2027', 100, gap);
		assert.equal(move.date.value, '2027-12-20', `Move to date, ${gap} ms between digits`);
		move.enter();
		assert.deepEqual(move.written, ['2027-12-20']);
	}
});

test('S2: "20", a pause to think, then "27" gives 2027', () => {
	const { starts, startsField } = changeDates();
	startsField.click(YEAR, 0);
	startsField.type('20', 300);
	startsField.type('27', 3300);
	assert.equal(starts.value, '2027-12-20');
	const move = moveToDate();
	move.field.click(YEAR, 0);
	move.field.type('20', 300);
	move.field.type('27', 3300);
	assert.equal(move.date.value, '2027-12-20');
});

test('S2: a partial year is refused at any pace, and Enter between its digits writes nothing', () => {
	for (const gap of PACES) {
		const move = moveToDate();
		move.field.click(YEAR, 0);
		[...'2027'].forEach((digit, i) => {
			move.field.type(digit, 100 + gap * i);
			if (i < 3) move.enter();
		});
		assert.deepEqual(move.written, [], `${gap} ms between digits`);
	}
});

test('L3: "19", then "2026" straight on with nothing between, gives 2026 at any pace, in Starts, Ends and Move to date', () => {
	// g6-final re-check L3: Chrome's year part ran on from "19" to 1920, and 02 and 06 went into the month and day.
	for (const gap of PACES) {
		const { starts, startsField, ends, endsField, enter, written } = changeDates();
		for (const [el, field] of [[starts, startsField], [ends, endsField]] as const) {
			field.click(YEAR, 0);
			const seen: string[] = [];
			for (const [i, digit] of [...'192026'].entries()) {
				field.type(digit, 100 + gap * i);
				seen.push(el.value);
			}
			assert.deepEqual(seen, ['0001-12-20', '0019-12-20', '0002-12-20', '0020-12-20', '0202-12-20', '2026-12-20'], `${el.cls}, ${gap} ms`);
		}
		enter(ends);
		assert.deepEqual(written, [], "the entry's own dates: nothing to write");
		const move = moveToDate();
		move.field.click(YEAR, 0);
		typeAtPace(move.field, '192027', 100, gap);
		assert.equal(move.date.value, '2027-12-20', `Move to date, ${gap} ms`);
		move.enter();
		assert.deepEqual(move.written, ['2027-12-20']);
	}
});

test('a day typed into the year by mistake, then the year, gives that year; 20 is the one day that still runs on', () => {
	for (let day = 1; day <= 31; day++) {
		const { ends, endsField } = changeDates();
		endsField.click(YEAR, 0);
		endsField.type(`${day}2027`, 100);
		assert.equal(ends.value, day === 20 ? '2020-02-07' : '2027-12-20', `day ${day}`);
	}
});

test('N1: a click on the same year part, or Enter, half way through a year keeps its digits, at any pace', () => {
	// g6-final re-check N1: "20", then a click on the year or Enter, then "25", gave 0025.
	for (const gap of PACES) {
		for (const between of ['click', 'Enter'] as const) {
			const { starts, startsField, enter, written } = changeDates();
			startsField.click(YEAR, 0);
			startsField.type('2', 100);
			startsField.type('0', 100 + gap);
			if (between === 'click') startsField.click(YEAR, 100 + 2 * gap);
			else enter(starts);
			startsField.type('2', 100 + 3 * gap);
			startsField.type('5', 100 + 4 * gap);
			assert.equal(starts.value, '2025-12-20', `${between}, ${gap} ms`);
			assert.deepEqual(written, [], `${between}, ${gap} ms: the Enter half way wrote nothing`);
		}
	}
});

test('a day typed while the year holds a refused part keeps its digits', () => {
	for (const day of ['31', '15', '09']) {
		const { ends, endsField } = changeDates();
		endsField.click(YEAR, 0);
		endsField.type('19', 100);
		endsField.click(2, 1000);
		endsField.type(day, 1100);
		assert.equal(ends.value, `0019-12-${day}`, day);
	}
});

test('a year from 1970 to 2099 typed whole is taken; one outside is refused, and may not show as typed', () => {
	// 1920: no year taken starts with 192, so its 2 starts the year over, as after a "19" meant as the day.
	for (const [year, shown, refused] of [['1970', '1970', false], ['2099', '2099', false], ['1965', '1965', true], ['1920', '0020', true]] as const) {
		const { date, field, move, enter, written } = moveToDate();
		field.click(YEAR, 0);
		field.type(year, 100);
		assert.equal(date.value, `${shown}-12-20`, year);
		assert.equal(move.disabled, refused, year);
		enter();
		assert.deepEqual(written, refused ? [] : [`${year}-12-20`], year);
	}
});

test('S1 in Move to date…: the same click back and "2026" gives 2026', () => {
	const { date, field, move, enter, written } = moveToDate();
	field.click(YEAR, 0);
	field.type('19', 100);
	assert.equal(move.disabled, true);
	field.click(YEAR, 3000);
	field.type('2026', 3100);
	assert.equal(date.value, '2026-12-20');
	field.click(2, 5000);
	field.type('19', 5100);
	assert.equal(date.value, '2026-12-19');
	enter();
	assert.deepEqual(written, ['2026-12-19']);
});

test('a year typed in one go, slowly or whole with the date after it, still runs on as Chrome has it', () => {
	const { starts, startsField, ends, endsField } = changeDates();
	startsField.click(YEAR, 0);
	startsField.type('2', 100);
	startsField.type('0', 700);
	startsField.type('2', 1300);
	startsField.type('5', 1900);
	assert.equal(starts.value, '2025-12-20', 'under a second between digits');
	endsField.click(YEAR, 5000);
	endsField.type('20261219', 5100);
	assert.equal(ends.value, '2026-12-19', 'a whole date typed into the year part');
});

test('a year typed as 3000 stays in the year and is refused there; the month is left as it was', () => {
	// g5-users S1, related: with 2999 as the field's max, the year moved on after "300", and the last 0 emptied the month, which later came back as 01.
	const { starts, startsField, preview, apply } = changeDates();
	startsField.click(YEAR, 0);
	startsField.type('3000', 100);
	assert.equal(starts.value, '3000-12-20');
	assert.deepEqual([preview.text, apply.disabled], ['날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.', true]);
	startsField.click(YEAR, 3000);
	startsField.type('2026', 3100);
	assert.equal(starts.value, '2026-12-20');
});

test('Enter half way through a year writes nothing: every year short of four digits is before 1970', () => {
	const { starts, startsField, ends, endsField, enter, written } = changeDates();
	startsField.click(YEAR, 0);
	for (const [i, digit] of [...'202'].entries()) {
		startsField.type(digit, 100 + i);
		enter(starts);
	}
	endsField.click(YEAR, 1000);
	for (const [i, digit] of [...'202'].entries()) {
		endsField.type(digit, 1100 + i);
		enter(ends);
	}
	assert.deepEqual(written, []);
});

test("a year typed into Ends a digit at a time stays a year: the dialog leaves the field's bounds alone while it is typed in", () => {
	// Found checking g5-users S1: setting Ends' min on every digit built its parts anew, and 2027 typed into its year ended empty.
	const { ends, endsField, apply, enter, written } = changeDates();
	endsField.click(YEAR, 0);
	const seen: string[] = [];
	for (const [i, digit] of [...'2027'].entries()) {
		endsField.type(digit, 100 + 150 * i);
		seen.push(ends.value);
	}
	assert.deepEqual(seen, ['0002-12-20', '0020-12-20', '0202-12-20', '2027-12-20']);
	assert.equal(apply.disabled, false);
	enter(ends);
	assert.deepEqual(written, ['2026-12-20..2027-12-20']);
});

/** The field orders Chrome lays a date out in: Korean year first, US month first, UK day first. */
const ORDERS: readonly FieldOrder[] = ['ymd', 'mdy', 'dmy'];
const FIRST_PART: Record<FieldOrder, number> = { ymd: YEAR, mdy: MONTH, dmy: DAY };

/** A date field showing `value`, with the year rule on it, typed as Chrome takes it in `order`. */
function bareField(order: FieldOrder, value: string) {
	const el = new FakeElement('INPUT', new FakeDocument(), { attr: { max: '9999-12-31' } });
	el.value = value;
	startYearsOver(el as unknown as HTMLInputElement);
	return { el, field: chromeDateField(el, order) };
}

/** `date` as its digits are typed into a field in `order`, part after part. */
function typedAs(order: FieldOrder, date: string) {
	const [y, m, d] = date.split('-');
	return order === 'ymd' ? `${y}${m}${d}` : order === 'mdy' ? `${m}${d}${y}` : `${d}${m}${y}`;
}

/** Every day of `year`, as `YYYY-MM-DD`. */
function everyDay(year: number) {
	const days: string[] = [];
	for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
	return days;
}

/** The years a field shows that the next digits of a year carry on from, where the year comes first. */
const runsOn = (year: number | null) => year === 20 || (year !== null && year >= 197 && year <= 209);

test('N3: in every field order, a short year, then the whole date typed again from the first part, gives the date typed, by mouse and by keys', () => {
	// g6-final re-check 2 N3: where the month comes first, "27" in the year, then 12/11/2027 typed over 01/02, gave Feb 11;
	// the 1 typed over the month's 1 sent no input, and the 2 after it started the field over.
	const days = everyDay(2027);
	for (const order of ORDERS) {
		for (const start of ['2027-01-02', '2027-02-01', '2026-11-30', '2027-12-12']) {
			for (const short of order === 'ymd' ? ['2', '27', '19'] : ['2', '27', '19', '202']) {
				for (const day of days) {
					const { el, field } = bareField(order, start);
					field.click(YEAR);
					field.type(short);
					field.click(FIRST_PART[order]);
					field.type(typedAs(order, day));
					assert.equal(el.value, day, `${order}, ${start}, "${short}", then ${typedAs(order, day)}`);
					assert.deepEqual(field.harms, [], `${order}, ${start}, "${short}", then ${typedAs(order, day)}`);
				}
			}
		}
		const yearAt = ['ymd', 'mdy', 'dmy'].indexOf(order) === 0 ? 0 : 2;
		for (const short of ['2', '27']) {
			for (const day of days) {
				const { el, field } = bareField(order, '2027-01-02');
				field.enter(FIRST_PART[order]);
				for (let i = 0; i < yearAt; i++) field.press('Tab');
				field.type(short);
				for (let i = 0; i < yearAt; i++) field.press('ArrowLeft');
				field.type(typedAs(order, day));
				assert.equal(el.value, day, `${order} by keys, "${short}", then ${typedAs(order, day)}`);
			}
		}
	}
});

test('N3, the variant after a click: a short year, then a day or month typed over the one shown, keeps both of its digits in any order', () => {
	// The reviewer's fix still took the first digit for the year's when the year showed that same digit alone: 0002, then 21 over a day of 02, gave 01.
	for (const order of ORDERS) {
		for (const [part, typed, value] of [[DAY, '21', '0002-01-21'], [DAY, '12', '0002-01-12'], [MONTH, '11', '0002-11-02'], [MONTH, '12', '0002-12-02']] as const) {
			const { el, field } = bareField(order, '2027-01-02');
			field.click(YEAR);
			field.type('2');
			field.click(part);
			field.type(typed);
			assert.equal(el.value, value, `${order}, "${typed}"`);
			field.click(YEAR);
			field.type('2027');
			assert.equal(el.value, `2027${value.slice(4)}`, `${order}, "${typed}", the year put right`);
		}
	}
});

test('the year starts over only when no digit of a month or day can be lost, and never once it holds four, in any field order', () => {
	// `harms` counts every new value set while the focused part held digits it would lose: a month or day
	// half typed, or a year that comes last holding four, which Chrome goes on taking the last four of.
	const starts = ['0', '1', '2', '3', '9', '05', '10', '11', '12', '19', '20', '21', '22', '27', '30', '99', '100', '119', '192', '197', '199', '200', '202', '209', '210', '999', '1220', '0120', '8198'];
	for (const order of ORDERS) {
		for (const start of starts) {
			for (const part of [YEAR, MONTH, DAY]) {
				for (let k = 0; k < 100; k++) {
					const { field } = bareField(order, '2027-01-02');
					field.click(YEAR);
					field.type(start);
					field.click(part);
					field.type(String(k).padStart(2, '0'));
					field.type('2026');
					assert.deepEqual(field.harms, [], `${order}, "${start}", part ${part}, "${String(k).padStart(2, '0')}2026"`);
				}
			}
		}
	}
	// And any mix of digits, clicks and keys, drawn the same way every run.
	let seed = 2027;
	const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
	const moves = [...'0123456789012120', 'year', 'month', 'day', 'Enter', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Tab', 'back'];
	for (const order of ORDERS) {
		for (let run = 0; run < 20000; run++) {
			const { field } = bareField(order, ['2027-01-02', '2026-12-20', '2027-11-30'][run % 3] ?? '');
			field.click([YEAR, MONTH, DAY][run % 3] ?? YEAR);
			const done: string[] = [];
			for (let n = 1 + Math.floor(random() * 12); n > 0; n--) {
				const move = moves[Math.floor(random() * moves.length)] ?? '0';
				done.push(move);
				if (move === 'year' || move === 'month' || move === 'day') field.click(move === 'year' ? YEAR : move === 'month' ? MONTH : DAY);
				else if (move === 'back') field.enter(YEAR);
				else field.press(move);
			}
			assert.deepEqual(field.harms, [], `${order}: ${done.join(' ')}`);
		}
	}
});

test('L3 in every field order: a day typed into the year by mistake, or any start of up to three digits, then a year, gives that year; where the year comes first, one left at 0020 or 0197 to 0209 goes on', () => {
	// Where the year comes last, Chrome takes its last four digits, so it never runs on there (g6-final re-check 2 N5:
	// the rule started "2022" over and "202" then "2026" gave 0026). Where it comes first, 0020 and 0197 to 0209 can still
	// become a year, and the first digits of the next one go on from them (N4: see the README).
	const years = ['1970', '1985', '1999', '2000', '2009', '2019', '2020', '2026', '2027', '2099'];
	const starts = [...Array.from({ length: 999 }, (_, i) => String(i + 1)), '01', '02', '05', '09', '1220', '0120', '1020', '8198', '3201', '1120'];
	for (const order of ORDERS) {
		for (const start of starts) {
			for (const between of Number(start) < 100 || start.length === 4 ? ['nothing', 'click', 'Enter'] : ['nothing']) {
				let shown: number | null = null;
				const wrong: string[] = [];
				for (const year of years) {
					const { el, field } = bareField(order, '2027-01-02');
					field.click(YEAR);
					field.type(start);
					shown = Number(el.value.slice(0, 4)) || null;
					if (between === 'click') field.click(YEAR);
					if (between === 'Enter') field.press('Enter');
					field.type(year);
					if (el.value !== `${year}-01-02`) wrong.push(`${year} gave ${el.value || '(empty)'}`);
					assert.deepEqual(field.harms, [], `${order}, "${start}", ${between}, ${year}`);
				}
				const expected = order === 'ymd' && runsOn(shown) ? years.length : 0;
				assert.equal(wrong.length, expected, `${order}, "${start}" (shows ${shown}), ${between}: ${wrong.join(', ')}`);
			}
		}
	}
});

test('N1 and a first year in every field order: a click on the year or Enter half way through a year keeps its digits', () => {
	for (const order of ORDERS) {
		for (let year = 1970; year <= 2099; year++) {
			const typed = String(year);
			const first = bareField(order, '2027-01-02');
			first.field.click(YEAR);
			first.field.type(typed);
			assert.equal(first.el.value, `${typed}-01-02`, `${order}, ${typed}`);
			for (let k = 1; k <= 3; k++) {
				for (const between of ['click', 'Enter']) {
					const { el, field } = bareField(order, '2027-01-02');
					field.click(YEAR);
					field.type(typed.slice(0, k));
					if (between === 'click') field.click(YEAR);
					else field.press('Enter');
					field.type(typed.slice(k));
					assert.equal(el.value, `${typed}-01-02`, `${order}, ${typed.slice(0, k)} ${between} ${typed.slice(k)}`);
				}
			}
		}
	}
});

test('N5: where the year comes last, a year typed after a full one, or after "202", is the year typed', () => {
	for (const order of ['mdy', 'dmy'] as const) {
		for (const [before, between] of [['202', ''], ['2022', ''], ['2022', 'click'], ['20', 'Enter']] as const) {
			const { el, field } = bareField(order, '2027-01-02');
			field.click(YEAR);
			field.type(before);
			if (between === 'click') field.click(YEAR);
			if (between === 'Enter') field.press('Enter');
			field.type('2026');
			assert.equal(el.value, '2026-01-02', `${order}, "${before}" ${between}, then 2026`);
		}
	}
});

/** The dialogs on an entry, their date fields laid out in `order`, opened with the app's language `language`. */
function dialogsIn(order: FieldOrder, start: string, end: string, language = ORDER_LOCALES[order]) {
	const restore = useAppLocale(language);
	const written: string[] = [];
	const duration = new DurationModal(new MockApp() as unknown as App, { title: 'Trip', start, end }, CALENDAR_STRINGS.en, 'en', (s, e) => written.push(`${s}..${e}`));
	duration.open();
	const all = (duration as unknown as Mock.Modal).contentEl.querySelectorAll();
	const starts = all.find((e) => e.cls.includes('duration-start')) as Mock.FakeElement;
	const ends = all.find((e) => e.cls.includes('duration-end')) as Mock.FakeElement;
	const moved: string[] = [];
	const move = new MoveModal(new MockApp() as unknown as App, { title: 'Trip', start, end }, CALENDAR_STRINGS.en, 'en', (s) => moved.push(s));
	move.open();
	restore();
	const date = (move as unknown as Mock.Modal).contentEl.querySelectorAll().find((e) => e.type === 'date') as Mock.FakeElement;
	const enter = (el: Mock.FakeElement) => el.listeners.keydown?.forEach((fn) => fn({ key: 'Enter', isComposing: false, preventDefault() {} }));
	return { starts, ends, date, startsField: chromeDateField(starts, order), endsField: chromeDateField(ends, order), dateField: chromeDateField(date, order), enter, written, moved };
}

test('N3 in the dialogs: in US and UK order, "27" in the year, then the whole date typed again, writes the date typed', () => {
	// The reviewer's cases in the real Move to date dialog; HEAD wrote Feb 11, Feb 12, Feb 10, Feb 20 and Feb 11.
	const cases: [FieldOrder, string, string][] = [
		['mdy', '12112027', '2027-12-11'],
		['mdy', '12122027', '2027-12-12'],
		['mdy', '11012027', '2027-11-01'],
		['mdy', '01312027', '2027-01-31'],
		['mdy', '06152027', '2027-06-15'],
		['dmy', '21022027', '2027-02-21'],
		['dmy', '22022027', '2027-02-22'],
		['dmy', '21122027', '2027-12-21'],
		['dmy', '25012027', '2027-01-25'],
		['dmy', '12112027', '2027-11-12'],
	];
	for (const [order, typed, day] of cases) {
		const one = dialogsIn(order, '2027-01-02', '2027-01-02');
		one.dateField.click(YEAR);
		one.dateField.type('27');
		one.dateField.click(FIRST_PART[order]);
		one.dateField.type(typed);
		assert.equal(one.date.value, day, `Move to date, ${order}, ${typed}`);
		one.enter(one.date);
		assert.deepEqual(one.moved, [day]);
		one.endsField.click(YEAR);
		one.endsField.type('27');
		one.endsField.click(FIRST_PART[order]);
		one.endsField.type(typed);
		assert.equal(one.ends.value, day, `Ends, ${order}, ${typed}`);
		one.enter(one.ends);
		assert.deepEqual(one.written, day === '2027-01-02' ? [] : [`2027-01-02..${day}`], `Ends, ${order}, ${typed}`);
		const late = dialogsIn(order, '2027-01-02', '2027-12-31');
		late.startsField.click(YEAR);
		late.startsField.type('27');
		late.startsField.click(FIRST_PART[order]);
		late.startsField.type(typed);
		assert.equal(late.starts.value, day, `Starts, ${order}, ${typed}`);
		late.enter(late.starts);
		assert.deepEqual(late.written, [`${day}..2027-12-31`], `Starts, ${order}, ${typed}`);
	}
});

test("T2: an arrow with no part to go to, Home, End, Page Up or Page Down between a start and a year keep the year part's digits, as a click does, in every field order", () => {
	// g6-final re-check 3 T2: Chrome keeps the digits there, and the rule took the arrow for one that left the year: "19",
	// ArrowLeft, "2025" gave 1920-02-05, and "2100", ArrowLeft, "2027" in Move to date 1002-02-07. Re-check 4: the rule acts
	// in every order, and ArrowRight is the arrow that keeps a year that comes last. After a 0 that emptied the value the
	// year is left to Chrome: a start such as "05" ends refused where the year comes first, never taken, and gives the
	// year typed where it comes last.
	const years = ['1970', '1999', '2000', '2025', '2027', '2099'];
	const taken = (value: string) => value !== '' && Number(value.slice(0, 4)) >= 1970 && Number(value.slice(0, 4)) <= 2099;
	const starts = [...Array.from({ length: 999 }, (_, i) => String(i + 1)), '01', '05', '1220', '2100'];
	for (const order of ORDERS) {
		const edge = order === 'ymd' ? 'ArrowLeft' : 'ArrowRight';
		for (const start of starts) {
			for (const between of [[edge], [edge, edge], ['Home'], ['End'], ['PageUp'], ['PageDown']]) {
				let shown: number | null = null;
				const wrong: string[] = [];
				for (const year of years) {
					const { el, field } = bareField(order, '2027-01-02');
					field.click(YEAR);
					field.type(start);
					shown = Number(el.value.slice(0, 4)) || null;
					between.forEach((key) => field.press(key));
					field.type(year);
					if (el.value !== `${year}-01-02`) wrong.push(`${year} gave ${el.value || '(empty)'}`);
					assert.deepEqual(field.harms, [], `${order}, "${start}", ${between.join(' ')}, ${year}`);
					if (order === 'ymd' && start.startsWith('0')) assert.ok(el.value === `${year}-01-02` || !taken(el.value), `"${start}", ${between.join(' ')}, ${year} gave ${el.value}`);
				}
				if (order === 'ymd' && start.startsWith('0')) continue;
				const expected = order === 'ymd' && runsOn(shown) ? years.length : 0;
				assert.equal(wrong.length, expected, `${order}, "${start}" (shows ${shown}), ${between.join(' ')}: ${wrong.join(', ')}`);
			}
		}
	}
});

test('T2 in the dialogs: "19", ArrowLeft, then the year, and "2100", ArrowLeft, "2027" in Move to date, write the year typed', () => {
	const { startsField, endsField, dateField, starts, ends, date, enter, written, moved } = dialogsIn('ymd', '2026-12-20', '2026-12-20');
	startsField.click(YEAR);
	startsField.type('19');
	startsField.press('ArrowLeft');
	startsField.type('2025');
	assert.equal(starts.value, '2025-12-20');
	endsField.click(YEAR);
	endsField.type('19');
	endsField.press('ArrowLeft');
	endsField.type('2027');
	assert.equal(ends.value, '2027-12-20');
	enter(ends);
	assert.deepEqual(written, ['2025-12-20..2027-12-20']);
	dateField.click(YEAR);
	dateField.type('2100');
	dateField.press('ArrowLeft');
	dateField.type('2027');
	assert.equal(date.value, '2027-12-20');
	enter(date);
	assert.deepEqual(moved, ['2027-12-20']);
});

test('N6: where the year comes last, a 0 typed first, then a year from 2010 to 2029, ends refused, never on another date', () => {
	// g6-final re-check 3 N6. Up to the year's second 2 its keys are those of "020", then a year, where the year comes first,
	// which must begin the year again at that 2: no order is read (W1), so it ends refused where the year comes last, as on
	// 512c581, and every other year after any zeros, and any year after an arrow with no part to go to, is the year typed.
	const taken = (value: string) => value !== '' && Number(value.slice(0, 4)) >= 1970 && Number(value.slice(0, 4)) <= 2099;
	for (const order of ['mdy', 'dmy'] as const) {
		for (const zeros of ['0', '00', '000']) {
			for (const between of ['', 'Enter', 'ArrowRight']) {
				for (let year = 1970; year <= 2099; year++) {
					const { el, field } = bareField(order, '2027-01-02');
					field.click(YEAR);
					field.type(zeros);
					if (between) field.press(between);
					field.type(String(year));
					const what = `${order}, "${zeros}", ${between || 'nothing'}, ${year}`;
					if (zeros === '0' && between !== 'ArrowRight' && year >= 2010 && year <= 2029) assert.ok(!taken(el.value), `${what} gave ${el.value}`);
					else assert.equal(el.value, `${year}-01-02`, what);
					assert.deepEqual(field.harms, [], what);
				}
			}
		}
	}
	const yearFirst = bareField('ymd', '2027-01-02');
	yearFirst.field.click(YEAR);
	yearFirst.field.type('0202026');
	assert.equal(yearFirst.el.value, '2026-01-02', '"020" then 2026 where the year comes first');
	const { dateField, date, enter, moved } = dialogsIn('mdy', '2027-01-02', '2027-01-02');
	dateField.click(YEAR);
	dateField.type('02026');
	assert.equal(date.value, '0026-01-02');
	enter(date);
	assert.deepEqual(moved, [], 'refused');
});

test("W1: the year is started over whatever language the app writes dates in, as Chrome orders a date field's parts from the system's date format", () => {
	// g6-final re-check 4 W1: c777d68 left a year that comes first to Chrome wherever Intl, which follows the app's language,
	// wrote a short date otherwise, as on Windows in English with a Canadian region format. "19" then "2026" gave 1920-02-06,
	// and the reviewer's slips in the real dialogs wrote 2010-01-20, 2031-05-20 and 2031-05-20.
	for (const language of ['en-US', 'en-GB', 'en-CA', 'fr', 'de', 'ko']) {
		const restore = useAppLocale(language);
		try {
			const { el, field } = bareField('ymd', '2026-12-20');
			field.click(YEAR);
			field.type('19');
			field.click(YEAR);
			field.type('2026');
			assert.equal(el.value, '2026-12-20', `${language}: "19", a click, 2026`);
		} finally {
			restore();
		}
		const one = dialogsIn('ymd', '2026-12-20', '2026-12-20', language);
		const slip = (field: ReturnType<typeof chromeDateField>, first: string, rest: string) => {
			field.click(YEAR);
			field.type(first);
			field.click(YEAR);
			field.type(rest);
		};
		slip(one.startsField, '1202', '20101');
		assert.equal(one.starts.value, '2022-01-01', `${language}, Starts`);
		slip(one.endsField, '1203', '20315');
		assert.equal(one.ends.value, '2032-03-15', `${language}, Ends`);
		one.enter(one.ends);
		assert.deepEqual(one.written, ['2022-01-01..2032-03-15'], language);
		slip(one.dateField, '1202', '20315');
		assert.equal(one.date.value, '2022-03-15', `${language}, Move to date`);
		one.enter(one.date);
		assert.deepEqual(one.moved, ['2022-03-15'], language);
	}
	// Where the year comes last, a language that writes the year first changes nothing either.
	for (const language of ['ko', 'en-GB']) {
		const two = dialogsIn('dmy', '2027-01-02', '2027-01-02', language);
		two.dateField.click(YEAR);
		two.dateField.type('19');
		two.dateField.press('ArrowRight');
		two.dateField.type('2026');
		assert.equal(two.date.value, '2026-01-02', language);
	}
});

test('Y1: six digits of a date typed into the year, then a click and the whole date, give that date once its eighth digit is in', () => {
	// g6-final re-check 3 Y1: "271205" leaves 0205, a year that can still become one, and after a click the date typed
	// again ran on from it into 2052-02-05, which Ends and Move to date wrote. Re-check 4: nothing is decided before the
	// eighth digit, so "271" typed by mistake, then 2052 with a click before its last 2, then March 15, keeps its year.
	const habit = bareField('ymd', '2026-12-20');
	habit.field.click(YEAR);
	habit.field.type('271205');
	assert.equal(habit.el.value, '0205-12-20');
	habit.field.click(YEAR);
	habit.field.type('2027120');
	assert.equal(habit.el.value, '2052-02-20', 'seven digits in, the year still runs on');
	habit.field.type('5');
	assert.equal(habit.el.value, '2027-12-05');
	assert.deepEqual(habit.field.harms.filter((h) => !h.endsWith('set to 2027-12-05')), []);
	const slip = bareField('ymd', '2026-12-20');
	slip.field.click(YEAR);
	slip.field.type('271205');
	slip.field.click(YEAR);
	slip.field.type('2');
	assert.equal(slip.el.value, '2052-12-20');
	slip.field.type('0315');
	assert.equal(slip.el.value, '2052-03-15');
	// The eighth digit typed over the day it shows sends no input; its key coming up puts the date.
	const silent = bareField('ymd', '2026-12-20');
	silent.field.click(YEAR);
	silent.field.type('20');
	silent.field.click(YEAR);
	silent.field.type('1972011');
	assert.equal(silent.el.value, '2019-07-11');
	silent.field.type('1');
	assert.equal(silent.el.value, '1972-01-11');
	// Where the year comes last, the eight digits all go into the year, which hands on to nothing: Chrome's own last four.
	for (const order of ['mdy', 'dmy'] as const) {
		const last = bareField(order, '2026-12-20');
		last.field.click(YEAR);
		last.field.type('271205');
		last.field.click(YEAR);
		last.field.type('20271205');
		assert.equal(last.el.value, '1205-12-20', order);
	}
	// In the dialogs, by mouse and with ArrowLeft, which stays on a year that comes first, and the input the dialog hears.
	for (const between of ['click', 'ArrowLeft', 'Home', 'Enter']) {
		const { startsField, endsField, dateField, starts, ends, date, enter, written, moved } = dialogsIn('ymd', '2026-12-20', '2026-12-20');
		for (const field of [endsField, dateField]) {
			field.click(YEAR);
			field.type('271205');
			if (between === 'click') field.click(YEAR);
			else field.press(between);
			field.type('20271205');
		}
		assert.equal(ends.value, '2027-12-05', between);
		enter(ends);
		assert.deepEqual(written, ['2026-12-20..2027-12-05'], between);
		assert.equal(date.value, '2027-12-05', between);
		enter(date);
		assert.deepEqual(moved, ['2027-12-05'], between);
		startsField.click(YEAR);
		startsField.type('251205');
		startsField.click(YEAR);
		startsField.type('20251205');
		assert.equal(starts.value, '2025-12-05', between);
	}
});

test("the model of Chrome's date field does what Chrome did, key by key and in every field order", () => {
	// Recorded in Obsidian 1.12.7 on Windows, on a date field with min 1970-01-01 and max 9999-12-31, Chromium in Korean,
	// --lang=en-US and --lang=en-GB: a click on a part (Y, M, D), then each key with the value it left, and ! where it
	// sent no input. Among them: a digit typed over the one a part shows changes nothing and sends none; a part left full
	// of zeros takes 01 as the focus moves on; the last part keeps taking its last digits; a month of 13 is 12.
	const traces: [FieldOrder, string][] = [
		['ymd', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 0=∅ 0=0202-01-20 2=0202-01-02 9=0202-01-29'],
		['ymd', '2026-12-20 M 0=∅ 0=2026-01-20 1=2026-01-01 5=2026-01-15'],
		['ymd', '2026-12-20 Y 0=∅ 0=∅! 0=∅! 0=0001-12-20 5=0001-05-20'],
		['ymd', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 D 0=∅ 2=0027-12-02'],
		['ymd', '2027-01-02 M 1=2027-01-02! 3=2027-12-02'],
		['ymd', '2027-01-02 D 1=2027-01-01 5=2027-01-15 3=2027-01-31 9=2027-01-31! 2=2027-01-31!'],
		['ymd', '2027-01-02 Y 2=0002-01-02 0=0020-01-02 2=0202-01-02 6=2026-01-02 2=2026-02-02 0=∅ 2=2026-02-02 7=2026-02-27'],
		['ymd', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 1=0027-12-01 1=0027-12-11 2=0027-12-12 0=0027-12-20 2=0027-12-02 7=0027-12-27'],
		['ymd', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 D 2=0027-01-02! 1=0027-01-21 1=0027-01-11 2=0027-01-12 2=0027-01-22 0=0027-01-20 2=0027-01-02 7=0027-01-27'],
		['ymd', '2027-01-02 Y 2=0002-01-02 D 2=0002-01-02! 1=0002-01-21'],
		['ymd', '2027-01-02 Y 2=0002-01-02 M 1=0002-01-02! 1=0002-11-02'],
		['ymd', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 2=2022-12-20 0=∅ 2=2022-02-20 6=2022-02-06'],
		['mdy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 0=2020-12-20 0=0200-12-20 2=2002-12-20 9=0029-12-20'],
		['mdy', '2026-12-20 M 0=∅ 0=2026-01-20 1=2026-01-01 5=2026-01-15'],
		['mdy', '2026-12-20 Y 0=∅ 0=∅! 0=∅! 0=∅! 5=0005-12-20'],
		['mdy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 D 0=∅ 2=0027-12-02'],
		['mdy', '2027-01-02 M 1=2027-01-02! 3=2027-12-02'],
		['mdy', '2027-01-02 D 1=2027-01-01 5=2027-01-15 3=0003-01-15 9=0039-01-15 2=0392-01-15'],
		['mdy', '2027-01-02 Y 2=0002-01-02 0=0020-01-02 2=0202-01-02 6=2026-01-02 2=0262-01-02 0=2620-01-02 2=6202-01-02 7=2027-01-02'],
		['mdy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 1=0027-12-01 1=0027-12-11 2=0002-12-11 0=0020-12-11 2=0202-12-11 7=2027-12-11'],
		['mdy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 D 2=0027-01-02! 1=0027-01-21 1=0001-01-21 2=0012-01-21 2=0122-01-21 0=1220-01-21 2=2202-01-21 7=2027-01-21'],
		['mdy', '2027-01-02 Y 2=0002-01-02 D 2=0002-01-02! 1=0002-01-21'],
		['mdy', '2027-01-02 Y 2=0002-01-02 M 1=0002-01-02! 1=0002-11-02'],
		['mdy', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 2=2022-12-20 0=0220-12-20 2=2202-12-20 6=2026-12-20'],
		['dmy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 0=2020-12-20 0=0200-12-20 2=2002-12-20 9=0029-12-20'],
		['dmy', '2026-12-20 M 0=∅ 0=2026-01-20 1=0001-01-20 5=0015-01-20'],
		['dmy', '2026-12-20 Y 0=∅ 0=∅! 0=∅! 0=∅! 5=0005-12-20'],
		['dmy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 D 0=∅ 2=0027-12-02'],
		['dmy', '2027-01-02 M 1=2027-01-02! 3=2027-12-02'],
		['dmy', '2027-01-02 D 1=2027-01-01 5=2027-01-15 3=2027-03-15 9=0009-03-15 2=0092-03-15'],
		['dmy', '2027-01-02 Y 2=0002-01-02 0=0020-01-02 2=0202-01-02 6=2026-01-02 2=0262-01-02 0=2620-01-02 2=6202-01-02 7=2027-01-02'],
		['dmy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 M 1=0027-01-02! 2=0027-12-02 1=0001-12-02 1=0011-12-02 2=0112-12-02 0=1120-12-02 2=1202-12-02 7=2027-12-02'],
		['dmy', '2027-01-02 Y 2=0002-01-02 7=0027-01-02 D 2=0027-01-02! 1=0027-01-21 1=0027-01-21! 2=0027-12-21 2=0002-12-21 0=0020-12-21 2=0202-12-21 7=2027-12-21'],
		['dmy', '2027-01-02 Y 2=0002-01-02 D 2=0002-01-02! 1=0002-01-21'],
		['dmy', '2027-01-02 Y 2=0002-01-02 M 1=0002-01-02! 1=0002-11-02'],
		['dmy', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 2=2022-12-20 0=0220-12-20 2=2202-12-20 6=2026-12-20'],
		// Re-check 3: keys other than digits, in the same three orders. An arrow with no part to go to keeps the focus
		// and the digits; Home, End, Page Up and Page Down keep them too; Tab on the last part goes to the picker button,
		// Shift+Tab on the first leaves the field, and either way back the part starts empty; a part of zeros the focus
		// leaves, by an arrow, Tab, a click or another element (blur), becomes 1.
		['ymd', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 ArrowRight=0001-12-20! 2=0001-02-20'],
		['ymd', '2026-12-20 M 1=2026-01-20 ArrowLeft=2026-01-20! 2=0002-01-20'],
		['ymd', '2026-12-20 M 1=2026-01-20 ArrowRight=2026-01-20! 2=2026-01-02'],
		['ymd', '2026-12-20 D 1=2026-12-01 ArrowLeft=2026-12-01! 2=2026-02-01'],
		['ymd', '2026-12-20 D 1=2026-12-01 ArrowRight=2026-12-01! 2=2026-12-12'],
		['ymd', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowLeft=0019-12-20! 2=0192-12-20 0=1920-12-20 2=1920-02-20 5=1920-02-05'],
		['ymd', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowRight=0019-12-20! 2=0019-02-20 0=∅ 2=0019-02-02 5=0019-02-25'],
		['ymd', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 7=2027-12-20 ArrowLeft=2027-12-20! 1=0001-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! ArrowLeft=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! ArrowRight=0001-12-20! 2=0001-02-20'],
		['ymd', '2026-12-20 D 1=2026-12-01 ArrowRight=2026-12-01! ArrowLeft=2026-12-01! 2=2026-02-01'],
		['ymd', '2026-12-20 Y 1=0001-12-20 Home=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 End=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 PageUp=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 PageDown=0001-12-20! 2=0012-12-20'],
		['ymd', '2026-12-20 Y 1=0001-12-20 Backspace=∅ 2=0002-12-20'],
		['ymd', '2026-12-20 D 1=2026-12-01 Tab=2026-12-01! ShiftTab=2026-12-01! 2=2026-12-02'],
		['ymd', '2026-12-20 Y 1=0001-12-20 ShiftTab=0001-12-20! Tab=0001-12-20! 2=0002-12-20'],
		['ymd', '2026-12-20 D 1=2026-12-01 9=2026-12-19 Tab=2026-12-19! ShiftTab=2026-12-19! 2=2026-12-02 0=2026-12-20 2=2026-12-02 5=2026-12-25'],
		['ymd', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=0202-06-20'],
		['ymd', '2026-12-20 Y 0=∅ ArrowRight=0001-12-20 2=0001-02-20 0=∅ 2=0001-02-02 6=0001-02-26'],
		['ymd', '2026-12-20 Y 0=∅ ArrowLeft=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=0202-06-20'],
		['ymd', '2026-12-20 Y 0=∅ Enter=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=0202-06-20'],
		['ymd', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 Y 2=0202-12-20 6=0202-06-20'],
		['ymd', '2026-12-20 Y 2=0002-12-20 7=0027-12-20 1=0271-12-20 2=2712-12-20 0=∅ 5=2712-05-20 Y 2=0002-05-20 0=0020-05-20 2=0202-05-20 7=2027-05-20 1=2027-01-20 2=2027-12-20 0=∅ 5=2027-12-05'],
		['ymd', '2026-12-20 Y 2=0002-12-20 1=0021-12-20 0=0210-12-20 0=2100-12-20 ArrowLeft=2100-12-20! 2=0002-12-20 0=0020-12-20 2=0202-12-20 7=2027-12-20'],
		['ymd', '2026-12-20 Y 0=∅ M 5=0001-05-20'],
		['ymd', '2026-12-20 Y 0=∅ D 5=0001-12-05'],
		['ymd', '2026-12-20 Y 0=∅ Tab=0001-12-20 5=0001-05-20'],
		['ymd', '2026-12-20 Y 0=∅ ArrowRight=0001-12-20 5=0001-05-20'],
		['ymd', '2026-12-20 Y 0=∅ ArrowLeft=∅! 5=0005-12-20'],
		['ymd', '2026-12-20 M 0=∅ Y 5=0005-01-20'],
		['ymd', '2026-12-20 M 0=∅ ArrowRight=2026-01-20 5=2026-01-05'],
		['ymd', '2026-12-20 M 0=∅ ArrowLeft=2026-01-20 5=0005-01-20'],
		['ymd', '2026-12-20 M 0=∅ D 5=2026-01-05'],
		['ymd', '2026-12-20 D 0=∅ Y 5=0005-12-01'],
		['ymd', '2026-12-20 D 0=∅ ArrowLeft=2026-12-01 5=2026-05-01'],
		['ymd', '2026-12-20 D 0=∅ ArrowRight=∅! 5=2026-12-05'],
		['ymd', '2026-12-20 Y 0=∅ 0=∅! M 5=0001-05-20'],
		['ymd', '2026-12-20 Y 0=∅ Enter=∅! 5=0005-12-20'],
		['ymd', '2026-12-20 Y 0=∅ Y 5=0005-12-20'],
		['ymd', '2026-12-20 Y 0=∅ Home=∅! 5=0005-12-20'],
		['ymd', '2026-12-20 M 0=∅ Home=∅! 5=2026-05-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! 2=0001-12-02'],
		['mdy', '2026-12-20 Y 1=0001-12-20 ArrowRight=0001-12-20! 2=0012-12-20'],
		['mdy', '2026-12-20 M 1=2026-01-20 ArrowLeft=2026-01-20! 2=2026-12-20'],
		['mdy', '2026-12-20 M 1=2026-01-20 ArrowRight=2026-01-20! 2=2026-01-02'],
		['mdy', '2026-12-20 D 1=2026-12-01 ArrowLeft=2026-12-01! 2=2026-02-01'],
		['mdy', '2026-12-20 D 1=2026-12-01 ArrowRight=2026-12-01! 2=0002-12-01'],
		['mdy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowLeft=0019-12-20! 2=0019-12-02 0=0019-12-20 2=0002-12-20 5=0025-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowRight=0019-12-20! 2=0192-12-20 0=1920-12-20 2=9202-12-20 5=2025-12-20'],
		['mdy', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 7=2027-12-20 ArrowLeft=2027-12-20! 1=2027-12-01'],
		['mdy', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! ArrowLeft=0001-12-20! 2=0001-02-20'],
		['mdy', '2026-12-20 M 1=2026-01-20 ArrowLeft=2026-01-20! ArrowRight=2026-01-20! 2=2026-01-02'],
		['mdy', '2026-12-20 Y 1=0001-12-20 ArrowRight=0001-12-20! ArrowLeft=0001-12-20! 2=0001-12-02'],
		['mdy', '2026-12-20 Y 1=0001-12-20 Home=0001-12-20! 2=0012-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 End=0001-12-20! 2=0012-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 PageUp=0001-12-20! 2=0012-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 PageDown=0001-12-20! 2=0012-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 Backspace=∅ 2=0002-12-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 Tab=0001-12-20! ShiftTab=0001-12-20! 2=0002-12-20'],
		['mdy', '2026-12-20 M 1=2026-01-20 ShiftTab=2026-01-20! Tab=2026-01-20! 2=2026-02-20'],
		['mdy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 Tab=0019-12-20! ShiftTab=0019-12-20! 2=0002-12-20 0=0020-12-20 2=0202-12-20 5=2025-12-20'],
		['mdy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['mdy', '2026-12-20 Y 0=∅ ArrowRight=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['mdy', '2026-12-20 Y 0=∅ ArrowLeft=0001-12-20 2=0001-12-02 0=0001-12-20 2=0002-12-20 6=0026-12-20'],
		['mdy', '2026-12-20 Y 0=∅ Enter=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['mdy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 Y 2=0202-12-20 6=2026-12-20'],
		['mdy', '2026-12-20 Y 2=0002-12-20 7=0027-12-20 1=0271-12-20 2=2712-12-20 0=7120-12-20 5=1205-12-20 Y 2=2052-12-20 0=0520-12-20 2=5202-12-20 7=2027-12-20 1=0271-12-20 2=2712-12-20 0=7120-12-20 5=1205-12-20'],
		['mdy', '2026-12-20 Y 2=0002-12-20 1=0021-12-20 0=0210-12-20 0=2100-12-20 ArrowLeft=2100-12-20! 2=2100-12-02 0=2100-12-20 2=0002-12-20 7=0027-12-20'],
		['mdy', '2026-12-20 Y 0=∅ M 5=0001-05-20'],
		['mdy', '2026-12-20 Y 0=∅ Tab=0001-12-20 5=0001-12-20!'],
		['mdy', '2026-12-20 Y 0=∅ ArrowRight=∅! 5=0005-12-20'],
		['mdy', '2026-12-20 Y 0=∅ ArrowLeft=0001-12-20 5=0001-12-05'],
		['mdy', '2026-12-20 M 0=∅ ArrowLeft=∅! 5=2026-05-20'],
		['mdy', '2026-12-20 M 0=∅ ArrowRight=2026-01-20 5=2026-01-05'],
		['mdy', '2026-12-20 D 0=∅ ArrowRight=2026-12-01 5=0005-12-01'],
		['mdy', '2026-12-20 Y 0=∅ Home=∅! 5=0005-12-20'],
		['mdy', '2026-12-20 Y 0=∅ Y 5=0005-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! 2=0001-02-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 ArrowRight=0001-12-20! 2=0012-12-20'],
		['dmy', '2026-12-20 M 1=2026-01-20 ArrowLeft=2026-01-20! 2=2026-01-02'],
		['dmy', '2026-12-20 M 1=2026-01-20 ArrowRight=2026-01-20! 2=0002-01-20'],
		['dmy', '2026-12-20 D 1=2026-12-01 ArrowLeft=2026-12-01! 2=2026-12-12'],
		['dmy', '2026-12-20 D 1=2026-12-01 ArrowRight=2026-12-01! 2=2026-02-01'],
		['dmy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowLeft=0019-12-20! 2=0019-02-20 0=∅ 2=0002-02-20 5=0025-02-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 ArrowRight=0019-12-20! 2=0192-12-20 0=1920-12-20 2=9202-12-20 5=2025-12-20'],
		['dmy', '2026-12-20 Y 2=0002-12-20 0=0020-12-20 2=0202-12-20 7=2027-12-20 ArrowLeft=2027-12-20! 1=2027-01-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 ArrowLeft=0001-12-20! ArrowLeft=0001-12-20! 2=0001-12-02'],
		['dmy', '2026-12-20 D 1=2026-12-01 ArrowLeft=2026-12-01! ArrowRight=2026-12-01! 2=2026-02-01'],
		['dmy', '2026-12-20 Y 1=0001-12-20 ArrowRight=0001-12-20! ArrowLeft=0001-12-20! 2=0001-02-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 Home=0001-12-20! 2=0012-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 End=0001-12-20! 2=0012-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 PageUp=0001-12-20! 2=0012-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 PageDown=0001-12-20! 2=0012-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 Backspace=∅ 2=0002-12-20'],
		['dmy', '2026-12-20 Y 1=0001-12-20 Tab=0001-12-20! ShiftTab=0001-12-20! 2=0002-12-20'],
		['dmy', '2026-12-20 D 1=2026-12-01 ShiftTab=2026-12-01! Tab=2026-12-01! 2=2026-12-02'],
		['dmy', '2026-12-20 Y 1=0001-12-20 9=0019-12-20 Tab=0019-12-20! ShiftTab=0019-12-20! 2=0002-12-20 0=0020-12-20 2=0202-12-20 5=2025-12-20'],
		['dmy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['dmy', '2026-12-20 Y 0=∅ ArrowRight=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['dmy', '2026-12-20 Y 0=∅ ArrowLeft=0001-12-20 2=0001-02-20 0=∅ 2=0002-02-20 6=0026-02-20'],
		['dmy', '2026-12-20 Y 0=∅ Enter=∅! 2=0002-12-20 0=0020-12-20 2=0202-12-20 6=2026-12-20'],
		['dmy', '2026-12-20 Y 0=∅ 2=0002-12-20 0=0020-12-20 Y 2=0202-12-20 6=2026-12-20'],
		['dmy', '2026-12-20 Y 2=0002-12-20 7=0027-12-20 1=0271-12-20 2=2712-12-20 0=7120-12-20 5=1205-12-20 Y 2=2052-12-20 0=0520-12-20 2=5202-12-20 7=2027-12-20 1=0271-12-20 2=2712-12-20 0=7120-12-20 5=1205-12-20'],
		['dmy', '2026-12-20 Y 2=0002-12-20 1=0021-12-20 0=0210-12-20 0=2100-12-20 ArrowLeft=2100-12-20! 2=2100-02-20 0=∅ 2=0002-02-20 7=0027-02-20'],
		['dmy', '2026-12-20 Y 0=∅ M 5=0001-05-20'],
		['dmy', '2026-12-20 Y 0=∅ Tab=0001-12-20 5=0001-12-20!'],
		['dmy', '2026-12-20 Y 0=∅ ArrowRight=∅! 5=0005-12-20'],
		['dmy', '2026-12-20 Y 0=∅ ArrowLeft=0001-12-20 5=0001-05-20'],
		['dmy', '2026-12-20 M 0=∅ ArrowLeft=2026-01-20 5=2026-01-05'],
		['dmy', '2026-12-20 M 0=∅ ArrowRight=2026-01-20 5=0005-01-20'],
		['dmy', '2026-12-20 D 0=∅ ArrowLeft=∅! 5=2026-12-05'],
		['dmy', '2026-12-20 D 0=∅ ArrowRight=2026-12-01 5=2026-05-01'],
		['dmy', '2026-12-20 Y 0=∅ Home=∅! 5=0005-12-20'],
		['dmy', '2026-12-20 Y 0=∅ Y 5=0005-12-20'],
		['dmy', '2026-12-20 Y 0=∅ blur=0001-12-20 Y 5=0005-12-20'],
		['dmy', '2026-12-20 M 0=∅ blur=2026-01-20 M 5=2026-05-20'],
		['dmy', '2026-12-20 D 0=∅ blur=2026-12-01 D 5=2026-12-05'],
		['dmy', '2026-12-20 Y 1=0001-12-20 blur=0001-12-20! Y 2=0002-12-20'],
		['dmy', '2026-12-20 Y 0=∅ 0=∅! blur=0001-12-20'],
	];
	for (const [order, trace] of traces) {
		const [init = '', ...steps] = trace.split(' ');
		const doc = new FakeDocument();
		const el = new FakeElement('INPUT', doc, { attr: { min: '1970-01-01', max: '9999-12-31' } });
		const other = new FakeElement('BUTTON', doc);
		el.value = init;
		let inputs = 0;
		el.addEventListener('input', () => inputs++);
		const field = chromeDateField(el, order);
		const seen = steps.map((step) => {
			const part = { Y: YEAR, M: MONTH, D: DAY }[step];
			if (part !== undefined) {
				field.click(part);
				return step;
			}
			const before = inputs;
			const [key = ''] = step.split('=');
			if (key === 'blur') other.focus();
			else field.press(key);
			return `${key}=${el.value || '∅'}${inputs === before ? '!' : ''}`;
		});
		assert.equal(`${init} ${seen.join(' ')}`, trace, order);
	}
});
