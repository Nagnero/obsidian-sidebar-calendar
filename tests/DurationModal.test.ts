import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, mock, test } from 'node:test';
import type { App } from 'obsidian';
import { chromeDateField, YEAR } from './helpers/chromeDateField';
import { liveRegions } from './helpers/liveRegions';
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
function dialog(lang: 'en' | 'ko' = 'en', entry = { title: 'Family dinner', start: '2026-12-20', end: '2026-12-20' }) {
	const applied: string[] = [];
	const modal = new DurationModal(new MockApp() as unknown as App, entry, CALENDAR_STRINGS[lang], lang, (start, end) => applied.push(`${start}..${end}`));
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
		note: find((el) => el.cls === 'sidebar-calendar__duration-note'),
		plus: find((el) => el.attrs['aria-label'] === CALENDAR_STRINGS[lang].oneDayLonger),
		cancel: find((el) => el.text === CALENDAR_STRINGS[lang].cancel),
		apply: find((el) => el.cls === 'mod-cta'),
	};
	const content = (modal as unknown as Mock.Modal).contentEl;
	/** Types `value` into `field`, as a date picker or the keyboard leaves it. */
	const type = (field: Mock.FakeElement, value: string) => {
		field.value = value;
		fire(field, 'input');
	};
	const enter = (field: Mock.FakeElement) => fire(field, 'keydown', { key: 'Enter' });
	return { ...fields, content, fire, type, enter, applied };
}

test('both date fields start their picker at 1970, and take a four-digit year at most, so a year never runs into the month', () => {
	const { starts, ends } = dialog();
	for (const field of [starts, ends]) assert.deepEqual([field.attrs.min, field.attrs.max], ['1970-01-01', '9999-12-31']);
});

test('"19" typed into the year part of Starts is refused with a word on the year, and Enter and Apply write nothing', () => {
	// j2-users #1: the start became 0019-12-20 and Apply moved the entry into a note for the year 19.
	for (const [lang, word] of [['en', 'Dates go from 1970 to 2099. Check the year.'], ['ko', '날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.']] as const) {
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

test('an end typed after 2099 is refused with a word on the year; one the days reach after 2099, with a word on the end', () => {
	// g5-users L3: a number of days the year had nothing to do with was told to check the year.
	for (const [lang, year, end] of [['en', 'Dates go from 1970 to 2099. Check the year.', 'The entry would then end after 2099.'], ['ko', '날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.', '그러면 일정이 2099년보다 뒤에 끝납니다.']] as const) {
		const { ends, days, preview, apply, type, enter, applied } = dialog(lang);
		type(ends, '2100-12-20');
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

test('opened on an entry dated outside 1970 to 2099, it refuses its dates with the years, and applies once both are in them', () => {
	const { starts, ends, days, preview, apply, type, enter, applied } = dialog('en', { title: 'Old trip', start: '1965-03-01', end: '1965-03-03' });
	assert.deepEqual([starts.value, ends.value], ['1965-03-01', '1965-03-03']);
	assert.deepEqual([preview.text, apply.disabled], ['Dates go from 1970 to 2099. Check the year.', true]);
	enter(days);
	assert.deepEqual(applied, []);
	type(starts, '2026-03-01');
	assert.equal(apply.disabled, true, 'its end is still in 1965');
	type(days, '3');
	assert.deepEqual([preview.text, apply.disabled], ['Sun, Mar 1, 2026 – Tue, Mar 3, 2026', false]);
	enter(days);
	assert.deepEqual(applied, ['2026-03-01..2026-03-03']);
});

test('a start or end in another year than the entry\'s shows its year in the preview, even in this year', () => {
	const year = new Date().getFullYear();
	const { starts, ends, preview, type } = dialog('en', { title: 'Trip', start: `${year + 1}-01-02`, end: `${year + 1}-01-04` });
	type(starts, `${year}-12-30`);
	assert.ok(preview.text.startsWith(`${new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${year}-12-30T00:00:00Z`))} – `), preview.text);
	type(ends, `${year}-12-31`);
	assert.ok(preview.text.endsWith(`, ${year}`), preview.text);
});

test('one unseen line is read out, politely and whole; the preview and the line under it are not read out themselves', () => {
	// g6-final re-check 5 A1-noise: both were live, and spoke on almost every digit.
	const { content, preview, note } = dialog();
	const live = liveRegions(content).regions();
	assert.equal(live.length, 1);
	assert.deepEqual([live[0]?.cls, live[0]?.attrs['aria-live'], live[0]?.attrs['aria-atomic']], ['sidebar-calendar__sr-only', 'polite', 'true']);
	assert.deepEqual([preview.attrs['aria-live'], note.attrs['aria-live']], [undefined, undefined]);
});

test('one date typed into Starts is read out once, after the typing pauses, as the preview and the line under it then show it', () => {
	// g6-final re-check 5 A1-noise: "2025", "02", "03" after a click on the year queued 9 sentences, 7 about dates only passed through.
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, starts, preview, note } = dialog('ko');
		const field = chromeDateField(starts);
		const heard = liveRegions(content);
		field.click(YEAR);
		const shown: string[] = [];
		for (const digit of '20250203') {
			field.type(digit);
			shown.push(preview.text);
			heard.check();
			mock.timers.tick(200);
			heard.check();
		}
		assert.ok(new Set(shown).size >= 4, 'the preview still shows each step at once');
		assert.ok(preview.text.startsWith('2025년 2월 3일 (월) – '), preview.text);
		assert.deepEqual(heard.said, [], 'nothing while typing goes on');
		mock.timers.tick(500);
		heard.check();
		assert.deepEqual(heard.said, [`${preview.text}\n${note.text}`]);
		assert.ok(note.text.includes('2025년 2월 3일 (월)'), note.text);
		mock.timers.tick(5000);
		heard.check();
		assert.equal(heard.said.length, 1);
	} finally {
		mock.timers.reset();
	}
});

test('a second after a date typed is read out, the unseen line is empty again, so the dialog holds the preview and the line under it once', () => {
	// g6-final re-check 6 AX-dup: kept in the unseen line, both were read twice by a screen reader reading the dialog through.
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, starts, preview, note } = dialog('ko');
		const field = chromeDateField(starts);
		const heard = liveRegions(content);
		const copies = (text: string) => content.querySelectorAll().filter((el) => el.text === text).length;
		field.click(YEAR);
		field.type('20250203');
		mock.timers.tick(700);
		heard.check();
		assert.deepEqual(heard.said, [`${preview.text}\n${note.text}`]);
		assert.deepEqual([copies(preview.text), copies(note.text)], [2, 2], 'while it is read out');
		mock.timers.tick(1000);
		heard.check();
		assert.deepEqual([copies(preview.text), copies(note.text), heard.said.length], [1, 1, 1]);
	} finally {
		mock.timers.reset();
	}
});

test('a refusal that stays is read out once the typing pauses; a click on + too; the same words twice in a row are read once', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, starts, plus, preview, note, fire } = dialog();
		const field = chromeDateField(starts);
		const heard = liveRegions(content);
		field.click(YEAR);
		field.type('19');
		heard.check();
		assert.deepEqual([preview.text, heard.said], ['Dates go from 1970 to 2099. Check the year.', []]);
		mock.timers.tick(700);
		heard.check();
		assert.deepEqual(heard.said, ['Dates go from 1970 to 2099. Check the year.']);
		field.type('7');
		mock.timers.tick(700);
		heard.check();
		assert.equal(heard.said.length, 1, '0197 is refused the same way');
		field.type('5');
		fire(plus, 'click');
		mock.timers.tick(700);
		heard.check();
		assert.deepEqual(heard.said.slice(1), [`${preview.text}\n${note.text}`]);
		assert.ok(preview.text.startsWith('Sat, Dec 20, 1975 – '), preview.text);
	} finally {
		mock.timers.reset();
	}
});

test('nothing is read out after the dialog closes, by Enter or Cancel, before the typing paused, nor on open', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		for (const close of ['Enter', 'Cancel'] as const) {
			const { content, ends, cancel, fire, enter, applied } = dialog();
			const field = chromeDateField(ends);
			const heard = liveRegions(content);
			mock.timers.tick(5000);
			heard.check();
			assert.deepEqual(heard.said, [], 'on open');
			field.click(YEAR);
			field.type('2027');
			if (close === 'Enter') enter(ends);
			else fire(cancel, 'click');
			assert.deepEqual(applied, close === 'Enter' ? ['2026-12-20..2027-12-20'] : [], close);
			mock.timers.tick(5000);
			heard.check();
			assert.deepEqual(heard.said, [], close);
		}
	} finally {
		mock.timers.reset();
	}
});
