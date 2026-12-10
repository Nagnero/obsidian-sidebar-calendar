import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mock, test } from 'node:test';
import type { App } from 'obsidian';
import { chromeDateField, YEAR } from './helpers/chromeDateField';
import { liveRegions } from './helpers/liveRegions';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { MoveModal } = await import('../src/ui/MoveModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

/** Opens "Move to date…" for an entry from the 20th to the 22nd, and gives its field and what it moved. */
function dialog(lang: 'en' | 'ko' = 'en', entry = { title: 'Trip', start: '2026-12-20', end: '2026-12-22' }) {
	const moved: string[] = [];
	const modal = new MoveModal(new MockApp() as unknown as App, entry, CALENDAR_STRINGS[lang], lang, (start) => moved.push(start));
	modal.open();
	const all = (modal as unknown as Mock.Modal).contentEl.querySelectorAll();
	const date = all.find((el) => el.type === 'date');
	const preview = all.find((el) => el.cls === 'sidebar-calendar__duration-preview');
	const button = all.find((el) => el.cls === 'mod-cta');
	assert.ok(date && preview && button);
	const fire = (type: string, evt: object = {}) => date.listeners[type]?.forEach((fn) => fn({ key: '', isComposing: false, preventDefault() {}, ...evt }));
	const type = (value: string) => {
		date.value = value;
		fire('input');
	};
	const enter = () => fire('keydown', { key: 'Enter' });
	return { content: (modal as unknown as Mock.Modal).contentEl, date, preview, button, type, enter, moved };
}

test('the date starts its picker at 1970 and takes a four-digit year at most, so a year never runs into the month', () => {
	const { date } = dialog();
	assert.deepEqual([date.attrs.min, date.attrs.max], ['1970-01-01', '9999-12-31']);
});

test('a year typed short is refused with a word on the year, a start whose entry would end after 2099 with a word on the end; Enter moves nothing', () => {
	// g5-users L3: 2999-12-31 for a three-day entry was told to check the year, which was 2999.
	const words = { en: ['Dates go from 1970 to 2099. Check the year.', 'The entry would then end after 2099.'], ko: ['날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.', '그러면 일정이 2099년보다 뒤에 끝납니다.'] } as const;
	for (const lang of ['en', 'ko'] as const) {
		for (const [typed, word] of [['0019-12-20', words[lang][0]], ['2099-12-30', words[lang][1]]] as const) {
			const { preview, button, type, enter, moved } = dialog(lang);
			type(typed);
			assert.deepEqual([preview.text, button.disabled], [word, true], `${lang} ${typed}`);
			enter();
			assert.deepEqual(moved, [], `${lang} ${typed}`);
		}
	}
	const { preview, button, type, enter, moved } = dialog();
	type('2026-12-24');
	assert.deepEqual([preview.text, button.disabled], ['Thu, Dec 24 – Sat, Dec 26', false]);
	enter();
	assert.deepEqual(moved, ['2026-12-24']);
});

test('a field left empty asks for a date', () => {
	const { preview, button, type } = dialog();
	type('');
	assert.deepEqual([preview.text, button.disabled], ['Choose a date.', true]);
});

test('opened on an entry dated outside 1970 to 2099, it shows the entry where it is, refuses it with the years, and moves it once a day in them is chosen', () => {
	for (const entry of [{ title: 'Old trip', start: '1965-03-01', end: '1965-03-03' }, { title: 'Far trip', start: '2150-03-01', end: '2150-03-03' }]) {
		const { date, preview, button, type, enter, moved } = dialog('en', entry);
		assert.equal(date.value, entry.start);
		assert.deepEqual([preview.text, button.disabled], ['Dates go from 1970 to 2099. Check the year.', true], entry.start);
		enter();
		assert.deepEqual(moved, [], entry.start);
		type('2026-03-01');
		assert.deepEqual([preview.text, button.disabled], ['Sun, Mar 1, 2026 – Tue, Mar 3, 2026', false], entry.start);
		enter();
		assert.deepEqual(moved, ['2026-03-01'], entry.start);
	}
});

test('a start in another year than the entry\'s shows its year in the preview, even in this year', () => {
	const year = new Date().getFullYear();
	const { preview, type } = dialog('en', { title: 'Trip', start: `${year + 1}-01-02`, end: `${year + 1}-01-04` });
	type(`${year}-05-01`);
	assert.ok(preview.text.includes(String(year)), preview.text);
	type(`${year + 1}-05-01`);
	assert.ok(preview.text.includes(String(year + 1)), preview.text);
});

test('one unseen line is read out, politely and whole; the preview is not read out itself', () => {
	// g6-final re-check 5 A1-noise: the preview was live, and spoke on almost every digit.
	const { content, preview } = dialog();
	const live = liveRegions(content).regions();
	assert.equal(live.length, 1);
	assert.deepEqual([live[0]?.cls, live[0]?.attrs['aria-live'], live[0]?.attrs['aria-atomic']], ['sidebar-calendar__sr-only', 'polite', 'true']);
	assert.equal(preview.attrs['aria-live'], undefined);
});

test('one date typed is read out once, after the typing pauses, as the preview then shows it; a refusal that stays too', () => {
	// g6-final re-check 5 A1-noise.
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, date, preview } = dialog('ko');
		const field = chromeDateField(date);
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
		assert.deepEqual(heard.said, [preview.text]);
		field.click(YEAR);
		field.type('19');
		heard.check();
		assert.equal(heard.said.length, 1);
		mock.timers.tick(700);
		heard.check();
		assert.deepEqual(heard.said.slice(1), ['날짜는 1970년부터 2099년까지만 쓸 수 있습니다. 연도를 확인하세요.']);
		mock.timers.tick(5000);
		heard.check();
		assert.equal(heard.said.length, 2);
	} finally {
		mock.timers.reset();
	}
});

test('a second after a date typed or a refusal is read out, the unseen line is empty again, so the dialog holds the preview once', () => {
	// g6-final re-check 6 AX-dup: kept in the unseen line, the preview was read twice by a screen reader reading the dialog through.
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, date, preview } = dialog('ko');
		const field = chromeDateField(date);
		const heard = liveRegions(content);
		const copies = () => content.querySelectorAll().filter((el) => el.text === preview.text).length;
		for (const typed of ['20250203', '19']) {
			field.click(YEAR);
			field.type(typed);
			mock.timers.tick(700);
			heard.check();
			assert.equal(heard.said.at(-1), preview.text, typed);
			assert.equal(copies(), 2, `${typed}, while it is read out`);
			mock.timers.tick(1000);
			heard.check();
			assert.equal(copies(), 1, typed);
		}
		// A digit that leaves the refusal as it was reads nothing out again, though the line is empty.
		field.type('7');
		mock.timers.tick(2000);
		heard.check();
		assert.deepEqual([heard.said.length, copies()], [2, 1]);
	} finally {
		mock.timers.reset();
	}
});

test('nothing is read out after the dialog closes by Enter before the typing paused, nor on open', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const { content, date, enter, moved } = dialog();
		const field = chromeDateField(date);
		const heard = liveRegions(content);
		mock.timers.tick(5000);
		heard.check();
		assert.deepEqual(heard.said, [], 'on open');
		field.click(YEAR);
		field.type('2027');
		enter();
		assert.deepEqual(moved, ['2027-12-20']);
		mock.timers.tick(5000);
		heard.check();
		assert.deepEqual(heard.said, []);
	} finally {
		mock.timers.reset();
	}
});
