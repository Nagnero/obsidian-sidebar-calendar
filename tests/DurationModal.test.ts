import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, test } from 'node:test';
import type { App } from 'obsidian';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp, Platform } = (await import('obsidian')) as unknown as typeof Mock;
const { DurationModal } = await import('../src/ui/DurationModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

afterEach(() => {
	Platform.isMobile = false;
});

/** Opens "Change dates…" for a one-day entry and waits for the focus it sets once open. */
async function open() {
	const modal = new DurationModal(new MockApp() as unknown as App, { title: 'Family dinner', start: '2026-12-20', end: '2026-12-20' }, CALENDAR_STRINGS.en, 'en', () => {});
	modal.open();
	await Promise.resolve();
	const { modalEl, titleEl, contentEl } = modal as unknown as Mock.Modal;
	const days = contentEl.querySelectorAll().find((el) => el.type === 'number');
	assert.ok(days);
	return { focused: modalEl.doc.activeElement, titleEl, days };
}

test('on desktop "Change dates…" opens with the number of days focused and selected, so a typed number replaces it', async () => {
	const { focused, days } = await open();
	assert.equal(focused, days);
	assert.equal(days.selected, true);
});

test('on a phone or tablet it opens with its title focused, so no keyboard covers it, and the title is no Tab stop', async () => {
	// g4-users #5: the number pad came up over the dialog before it was read.
	Platform.isMobile = true;
	const { focused, titleEl, days } = await open();
	assert.equal(focused, titleEl);
	assert.equal(titleEl.tabIndex, -1);
	assert.equal(days.selected, false);
});

/** Opens "Change dates…" for the entry on the 20th, in `lang`, and gives its fields and what it applied. */
function dialog(lang: 'en' | 'ko' = 'en') {
	const applied: string[] = [];
	const modal = new DurationModal(new MockApp() as unknown as App, { title: 'Family dinner', start: '2026-12-20', end: '2026-12-20' }, CALENDAR_STRINGS[lang], lang, (start, end) => applied.push(`${start}..${end}`));
	modal.open();
	const all = (modal as unknown as Mock.Modal).contentEl.querySelectorAll();
	const find = (test: (el: Mock.FakeElement) => boolean) => {
		const el = all.find(test);
		assert.ok(el);
		return el;
	};
	const fire = (el: Mock.FakeElement, type: string, evt: object = {}) => el.listeners[type]?.forEach((fn) => fn({ key: '', isComposing: false, preventDefault() {}, ...evt }));
	const fields = {
		starts: find((el) => el.cls.includes('duration-start')),
		days: find((el) => el.type === 'number'),
		ends: find((el) => el.cls.includes('duration-end')),
		preview: find((el) => el.cls === 'sidebar-calendar__duration-preview'),
		apply: find((el) => el.cls === 'mod-cta'),
	};
	/** Types `value` into `field`, as a date picker or the keyboard leaves it. */
	const type = (field: Mock.FakeElement, value: string) => {
		field.value = value;
		fire(field, 'input');
	};
	const enter = (field: Mock.FakeElement) => fire(field, 'keydown', { key: 'Enter' });
	return { ...fields, type, enter, applied };
}

test('both date fields start their picker at 1900, and take a four-digit year at most, so a year never runs into the month', () => {
	const { starts, ends } = dialog();
	for (const field of [starts, ends]) assert.deepEqual([field.attrs.min, field.attrs.max], ['1900-01-01', '9999-12-31']);
});

test('"19" typed into the year part of Starts is refused with a word on the year, and Enter and Apply write nothing', () => {
	// j2-users #1: the start became 0019-12-20 and Apply moved the entry into a note for the year 19.
	for (const [lang, word] of [['en', 'Dates go from 1900 to 2999. Check the year.'], ['ko', '날짜는 1900년부터 2999년까지만 쓸 수 있습니다. 연도를 확인하세요.']] as const) {
		const { starts, preview, apply, type, enter, applied } = dialog(lang);
		type(starts, '0019-12-20');
		assert.equal(preview.text, word, lang);
		assert.equal(apply.disabled, true, lang);
		enter(starts);
		assert.deepEqual(applied, [], lang);
		// Put right, it applies.
		type(starts, '2026-12-19');
		assert.equal(apply.disabled, false, lang);
		enter(starts);
		assert.deepEqual(applied, ['2026-12-19..2026-12-20'], lang);
	}
});

test('an end typed after 2999 is refused with a word on the year; one the days reach after 2999, with a word on the end', () => {
	// g5-users L3: a number of days the year had nothing to do with was told to check the year.
	for (const [lang, year, end] of [['en', 'Dates go from 1900 to 2999. Check the year.', 'The entry would then end after 2999.'], ['ko', '날짜는 1900년부터 2999년까지만 쓸 수 있습니다. 연도를 확인하세요.', '그러면 일정이 2999년보다 뒤에 끝납니다.']] as const) {
		const { ends, days, preview, apply, type, enter, applied } = dialog(lang);
		type(ends, '3026-12-20');
		assert.deepEqual([preview.text, apply.disabled], [year, true], lang);
		type(days, '999999');
		assert.deepEqual([preview.text, apply.disabled], [end, true], lang);
		enter(days);
		assert.deepEqual(applied, [], lang);
	}
	const { days, preview, apply, type } = dialog();
	type(days, '2');
	assert.deepEqual([preview.text, apply.disabled], ['Sun, Dec 20 – Mon, Dec 21', false]);
});

test('Ends left empty, or with no real day in it such as Feb 31, asks for a date', () => {
	// g5-users L3: it said to enter a number of days or a later end.
	const { ends, days, preview, apply, type } = dialog();
	type(ends, '');
	assert.deepEqual([preview.text, apply.disabled], ['Choose a date.', true]);
	type(days, '1.5');
	assert.deepEqual([preview.text, apply.disabled], ['Enter a whole number of days, 1 or more, or an end date on or after the start.', true], 'a number of days is still told what it takes');
});
