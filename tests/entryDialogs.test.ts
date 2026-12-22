import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import type * as Mock from './helpers/obsidian-mock';

register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { MoveModal } = await import('../src/ui/MoveModal');
const { TitleModal } = await import('../src/ui/TitleModal');
const { DeleteModal } = await import('../src/ui/DeleteModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');
const { openDialog } = await import('../src/ui/openDialog');

const app = () => new MockApp() as unknown as App;
const parts = (modal: unknown) => {
	const m = modal as Mock.Modal;
	const all = m.contentEl.querySelectorAll();
	return { modal: m, all, doc: m.modalEl.doc, input: all.find((el) => el.tagName === 'INPUT'), buttons: all.filter((el) => el.tagName === 'BUTTON') };
};
const key = (el: Mock.FakeElement, k: string) => el.listeners.keydown?.forEach((fn) => fn({ key: k, isComposing: false, preventDefault() {} }));

test('Copy to date uses the move dialog: the same date field and preview, a Copy button, and the entry\'s own day is allowed', () => {
	for (const [lang, word] of [['en', 'Copy'], ['ko', '복사']] as const) {
		const copied: string[] = [];
		const modal = new MoveModal(app(), { title: 'Trip', start: '2026-12-20', end: '2026-12-22' }, CALENDAR_STRINGS[lang], lang, (s) => copied.push(s), true);
		modal.open();
		const { all } = parts(modal);
		const date = all.find((el) => el.type === 'date');
		const go = all.find((el) => el.cls === 'mod-cta');
		assert.ok(date && go);
		assert.equal(go.text, word);
		assert.deepEqual([date.attrs.min, date.attrs.max], ['1970-01-01', '9999-12-31']);
		assert.equal(go.disabled, false, 'the same day can be copied to');
		key(date, 'Enter');
		assert.deepEqual(copied, ['2026-12-20']);
	}
	// A move to the same day still moves nothing.
	const moved: string[] = [];
	const move = new MoveModal(app(), { title: 'Trip', start: '2026-12-20', end: '2026-12-22' }, CALENDAR_STRINGS.en, 'en', (s) => moved.push(s));
	move.open();
	key(parts(move).all.find((el) => el.type === 'date') as Mock.FakeElement, 'Enter');
	assert.deepEqual(moved, []);
});

test('Edit title opens with the title as written, selected; Enter saves, an unchanged, empty or unwritable title does not', () => {
	for (const lang of ['en', 'ko'] as const) {
		const saved: string[] = [];
		const modal = new TitleModal(app(), CALENDAR_STRINGS[lang], '10:00 [[회의]] #팀', (t) => !t.endsWith('~12-24'), (t) => saved.push(t));
		modal.open();
		const { input, buttons, doc, all } = parts(modal);
		assert.ok(input);
		assert.equal(input.value, '10:00 [[회의]] #팀');
		assert.equal(doc.activeElement, input);
		assert.equal(input.selected, true);
		const save = buttons.find((b) => b.cls === 'mod-cta');
		const problem = all.find((el) => el.cls === 'sidebar-calendar__entry-problem');
		assert.ok(save && problem);
		const type = (v: string) => {
			input.value = v;
			input.listeners.input?.forEach((fn) => fn({}));
		};
		type('   ');
		assert.deepEqual([save.disabled, problem.text], [true, CALENDAR_STRINGS[lang].titleEmpty]);
		key(input, 'Enter');
		type('x ~12-24');
		assert.deepEqual([save.disabled, problem.text], [true, CALENDAR_STRINGS[lang].titleReadsDifferently]);
		key(input, 'Enter');
		assert.deepEqual(saved, []);
		type('11:00 [[회의]] #팀');
		assert.equal(save.disabled, false);
		key(input, 'Enter');
		assert.deepEqual(saved, ['11:00 [[회의]] #팀']);
	}
	const none: string[] = [];
	const same = new TitleModal(app(), CALENDAR_STRINGS.en, 'a', () => true, (t) => none.push(t));
	same.open();
	key(parts(same).input as Mock.FakeElement, 'Enter');
	assert.deepEqual(none, [], 'the same title writes nothing');
});

test('Delete asks first, naming the entry and its days, with the focus on Cancel; only its own button deletes', () => {
	for (const lang of ['en', 'ko'] as const) {
		let deleted = 0;
		const modal = new DeleteModal(app(), CALENDAR_STRINGS[lang], '회의', 'Mon, Dec 21', () => deleted++);
		modal.open();
		const { buttons, doc, all } = parts(modal);
		const [cancel, confirm] = buttons;
		assert.ok(cancel && confirm);
		assert.equal(doc.activeElement, cancel, 'the safe button has the focus');
		assert.equal(cancel.text, CALENDAR_STRINGS[lang].cancel);
		assert.equal(confirm.text, CALENDAR_STRINGS[lang].delete);
		assert.match(all.find((el) => el.cls === 'sidebar-calendar__delete-message')?.text ?? '', /회의.*Mon, Dec 21/);
		cancel.listeners.click?.forEach((fn) => fn({}));
		assert.equal(deleted, 0);
		confirm.listeners.click?.forEach((fn) => fn({}));
		assert.equal(deleted, 1);
	}
});

test('each dialog says it is one, is named by its title, and is marked with its language', () => {
	const entry = { title: 'Trip', start: '2026-12-20', end: '2026-12-22' };
	const t = CALENDAR_STRINGS.ko;
	const ids = [
		new MoveModal(app(), entry, t, 'ko', () => {}),
		new TitleModal(app(), t, 'a', () => true, () => {}),
		new DeleteModal(app(), t, 'a', '12월 20일', () => {}),
	].map((modal) => {
		openDialog(modal, 'ko');
		const { modalEl, titleEl } = modal as unknown as Mock.Modal;
		assert.deepEqual([modalEl.attrs.role, modalEl.attrs['aria-modal'], modalEl.attrs.lang], ['dialog', 'true', 'ko']);
		assert.equal(modalEl.attrs['aria-labelledby'], titleEl.id);
		assert.notEqual(titleEl.text, '');
		return titleEl.id;
	});
	assert.equal(new Set(ids).size, 3, 'no two share a title');
});
