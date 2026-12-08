import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { MoveModal } = await import('../src/ui/MoveModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

/** Opens "Move to date…" for an entry from the 20th to the 22nd, and gives its field and what it moved. */
function dialog(lang: 'en' | 'ko' = 'en') {
	const moved: string[] = [];
	const modal = new MoveModal(new MockApp() as unknown as App, { title: 'Trip', start: '2026-12-20', end: '2026-12-22' }, CALENDAR_STRINGS[lang], lang, (start) => moved.push(start));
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
	return { date, preview, button, type, enter, moved };
}

test('the date is limited to 1900 up to the last start that keeps the entry within 2999', () => {
	const { date } = dialog();
	assert.deepEqual([date.attrs.min, date.attrs.max], ['1900-01-01', '2999-12-29']);
});

test('a year typed short, or a start whose entry would end after 2999, is refused with a word on the year; Enter moves nothing', () => {
	for (const [lang, word] of [['en', 'Dates go from 1900 to 2999. Check the year.'], ['ko', '날짜는 1900년부터 2999년까지만 쓸 수 있습니다. 연도를 확인하세요.']] as const) {
		for (const typed of ['0019-12-20', '2999-12-30']) {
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
