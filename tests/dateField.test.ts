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

test('S1, by keyboard: "19", a pause to read the refusal, then "2026" typed in the same part, gives 2026', () => {
	const { starts, startsField } = changeDates();
	startsField.click(YEAR, 0);
	startsField.type('19', 100);
	startsField.type('2026', 2600);
	assert.equal(starts.value, '2026-12-20');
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
	assert.deepEqual([preview.text, apply.disabled], ['날짜는 1900년부터 2999년까지만 쓸 수 있습니다. 연도를 확인하세요.', true]);
	startsField.click(YEAR, 3000);
	startsField.type('2026', 3100);
	assert.equal(starts.value, '2026-12-20');
});

test('Enter half way through a year writes nothing: every year short of four digits is before 1900', () => {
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
