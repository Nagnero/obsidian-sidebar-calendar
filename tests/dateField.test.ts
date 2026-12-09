import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { chromeDateField } from './helpers/chromeDateField';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { DurationModal } = await import('../src/ui/DurationModal');
const { MoveModal } = await import('../src/ui/MoveModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

const YEAR = 0;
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
