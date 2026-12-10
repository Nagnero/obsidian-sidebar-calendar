import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import type { Kind } from '../src/settingsData';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { AddEntryModal, refuseTitle } = await import('../src/ui/AddEntryModal');
const { appendScheduleLine, parseSchedule } = await import('../src/data/parseSchedule');
const { CALENDAR_STRINGS } = await import('../src/i18n');

test('a title the dialog is told to refuse shows why under it, and neither Add nor Enter adds it', () => {
	const added: string[] = [];
	const refuse = (title: string) => (title.endsWith('~9999-12-31') ? 'Dates go from 1970 to 2099. Check the year.' : null);
	const kinds: Kind[] = [{ name: 'Work', color: '', enabled: true }];
	const modal = new AddEntryModal(new MockApp() as unknown as App, CALENDAR_STRINGS.en, 'Sun, Dec 20', null, kinds, 'Work', false, refuse, (title) => added.push(title));
	modal.open();
	const all = (modal as unknown as Mock.Modal).contentEl.querySelectorAll();
	const input = all.find((el) => el.cls === 'sidebar-calendar__entry-input');
	const problem = all.find((el) => el.cls === 'sidebar-calendar__entry-problem');
	const add = all.find((el) => el.cls === 'mod-cta');
	assert.ok(input && problem && add);
	const type = (value: string) => {
		input.value = value;
		input.listeners.input?.forEach((fn) => fn({}));
	};
	const enter = () => input.listeners.keydown?.forEach((fn) => fn({ key: 'Enter', isComposing: false, preventDefault() {} }));
	type('Trip ~9999-12-31');
	assert.deepEqual([problem.text, add.disabled], ['Dates go from 1970 to 2099. Check the year.', true]);
	enter();
	add.listeners.click?.forEach((fn) => fn({}));
	assert.deepEqual(added, []);
	type('Trip ~12-22');
	assert.deepEqual([problem.text, add.disabled], ['', false]);
	enter();
	assert.deepEqual(added, ['Trip ~12-22']);
});

/** What the add dialog writes for `title` from `start` to `end`, read back: its title and end. */
function added(title: string, start: string, end: string) {
	const text = appendScheduleLine('# Work\n', 'Work', { title, start, end }, 'To do', true, 2);
	return parseSchedule(text, start, { kinds: ['Work'], hiddenSubheading: 'To do', plainItems: false }).map((e) => ({ title: e.title, end: e.end }));
}

test('a range dragged across takes any ~ date in its title as title text, so none is refused', () => {
	// g5-code #2: "Dates go from 1900 to 2999" stood against a title that is written and read back whole.
	const title = 'Plan for ~3001-01-05';
	assert.deepEqual(added(title, '2026-12-20', '2026-12-22'), [{ title, end: '2026-12-22' }]);
	assert.equal(refuseTitle(CALENDAR_STRINGS.en, '2026-12-20', '2026-12-22')(title), null);
});

test('one day: a ~ end past the years is refused, and one with its year written out before the start is named a year typed wrong', () => {
	// g5-code #3: "~0027-01-05", meant for 2027, was written and read as no range, the typo left in the note.
	const en = refuseTitle(CALENDAR_STRINGS.en, '2026-12-20', '2026-12-20');
	const ko = refuseTitle(CALENDAR_STRINGS.ko, '2026-12-20', '2026-12-20');
	assert.deepEqual(added('Trip ~0027-01-05', '2026-12-20', '2026-12-20'), [{ title: 'Trip', end: '2026-12-20' }], 'what it would have been');
	assert.equal(en('Trip ~0027-01-05'), 'Dates go from 1970 to 2099. Check the year.');
	assert.equal(en('Trip ~2025-01-05'), 'The date after ~ is before the start. Check the year.');
	assert.equal(ko('Trip ~2025-01-05'), '~ 뒤의 날짜가 시작일보다 앞섭니다. 연도를 확인하세요.');
	for (const past of ['Trip ~2100-01-05', 'Trip ~3001-01-05']) {
		assert.equal(en(past), 'Dates go from 1970 to 2099. Check the year.', past);
		assert.equal(ko(past), '날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.', past);
	}
	assert.equal(en('Trip ~2099-12-31'), null, 'the last day taken');
	for (const fine of ['Trip ~2027-01-05', 'Trip ~01-05', 'Trip ~12-20', 'Trip ~2026-12-20', 'Trip ~2027-01-05 (Busan)', 'Trip', 'Trip ~ maybe']) assert.equal(en(fine), null, fine);
});

test('one day: a ~ end that is no day on the calendar is refused; for a dragged range it stays title text', () => {
	// g5-users L2: "송년회 ~02-30" was added as a one-day entry with no word, the token out of sight.
	const en = refuseTitle(CALENDAR_STRINGS.en, '2026-12-20', '2026-12-20');
	const ko = refuseTitle(CALENDAR_STRINGS.ko, '2026-12-20', '2026-12-20');
	for (const title of ['송년회 ~02-30', 'Trip ~2026-02-30', 'Trip ~13-45', 'Trip ~2027-02-29 (Busan)']) {
		assert.equal(en(title), 'The date after ~ is not a day on the calendar. Check it.', title);
		assert.equal(ko(title), '~ 뒤의 날짜는 달력에 없는 날짜입니다. 날짜를 확인하세요.', title);
	}
	assert.equal(en('Trip ~2028-02-29'), null, 'a leap day');
	assert.equal(refuseTitle(CALENDAR_STRINGS.en, '2026-12-20', '2026-12-22')('송년회 ~02-30'), null);
	assert.deepEqual(added('송년회 ~02-30', '2026-12-20', '2026-12-22'), [{ title: '송년회 ~02-30', end: '2026-12-22' }]);
});

test('on Dec 20 2027 a title ending in ~02-29 is taken as Feb 29 2028, as ~01-05 is Jan 5 2028', () => {
	// g6-final L1: the leap day after the rollover was refused as no day on the calendar.
	const refuse = refuseTitle(CALENDAR_STRINGS.en, '2027-12-20', '2027-12-20');
	assert.equal(refuse('Ski trip ~01-05'), null);
	assert.equal(refuse('Leap party ~02-29'), null);
	assert.equal(refuseTitle(CALENDAR_STRINGS.en, '2026-12-20', '2026-12-20')('Leap party ~02-29'), CALENDAR_STRINGS.en.titleEndNoDay);
});

test('one day: a ~ end without its year that falls after 2099 says the entry would end too late, not that a year was typed wrong', () => {
	// g6-final re-check 2 R1: "~01-02" on Dec 30 2099 was refused with "Check the year", about a year nobody typed.
	for (const [lang, late, years] of [
		['en', 'The entry would then end after 2099.', 'Dates go from 1970 to 2099. Check the year.'],
		['ko', '그러면 일정이 2099년보다 뒤에 끝납니다.', '날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.'],
	] as const) {
		const t = CALENDAR_STRINGS[lang];
		assert.equal(refuseTitle(t, '2099-12-30', '2099-12-30')('Party ~01-02'), late, lang);
		assert.equal(refuseTitle(t, '2100-01-02', '2100-01-02')('Party ~01-05'), late, lang);
		assert.equal(refuseTitle(t, '2099-12-30', '2099-12-30')('Party ~2100-01-02'), years, `${lang}: the year written out`);
		assert.equal(refuseTitle(t, '2099-12-30', '2099-12-30')('Party ~12-31'), null, lang);
		assert.equal(refuseTitle(t, '1969-12-31', '1969-12-31')('Party ~01-02'), null, `${lang}: it ends in 1970`);
	}
});

test('on a day outside 1970 to 2099 a title is added as before, and only a ~ end typed in it is refused', () => {
	for (const day of ['1965-03-01', '2150-03-01']) {
		const refuse = refuseTitle(CALENDAR_STRINGS.en, day, day);
		assert.equal(refuse('Old fair'), null, day);
		assert.deepEqual(added('Old fair', day, day), [{ title: 'Old fair', end: day }]);
		assert.equal(refuse('Old fair ~03-03'), day < '1970' ? 'Dates go from 1970 to 2099. Check the year.' : 'The entry would then end after 2099.', day);
		const end = `${day.slice(0, 4)}-03-03`;
		assert.equal(refuseTitle(CALENDAR_STRINGS.en, day, end)('Old fair'), null, 'a range dragged there');
		assert.deepEqual(added('Old fair', day, end), [{ title: 'Old fair', end }]);
	}
});
