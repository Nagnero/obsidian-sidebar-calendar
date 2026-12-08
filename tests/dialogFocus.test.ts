import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, test } from 'node:test';
import type { App } from 'obsidian';
import type { Kind } from '../src/settingsData';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp, Platform } = (await import('obsidian')) as unknown as typeof Mock;
const { AddEntryModal } = await import('../src/ui/AddEntryModal');
const { MoveModal } = await import('../src/ui/MoveModal');
const { DurationModal } = await import('../src/ui/DurationModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

afterEach(() => {
	Object.assign(Platform, { isMobile: false, isPhone: false, hasPhysicalKeyboard: true });
});

const DEVICES = {
	desktop: { isMobile: false, isPhone: false, hasPhysicalKeyboard: true },
	phone: { isMobile: true, isPhone: true, hasPhysicalKeyboard: false },
	'tablet with a keyboard': { isMobile: true, isPhone: false, hasPhysicalKeyboard: true },
};
const kinds: Kind[] = [{ name: 'Work', color: '', enabled: true }, { name: 'Home', color: '', enabled: true }];
const entry = { title: 'Trip', start: '2026-12-20', end: '2026-12-22' };
const t = CALENDAR_STRINGS.en;

/** Opens a dialog as Obsidian does on `device`, and names what has the focus once it has settled. */
async function focusAfterOpen(device: keyof typeof DEVICES, make: (app: App) => { open(): void }): Promise<string> {
	Object.assign(Platform, DEVICES[device]);
	const modal = make(new MockApp() as unknown as App) as unknown as Mock.Modal;
	modal.open();
	await Promise.resolve();
	const at = modal.modalEl.doc.activeElement;
	if (at === modal.titleEl) return 'title';
	if (at?.cls === 'sidebar-calendar__entry-input') return 'title field';
	if (at?.type === 'date') return 'date field';
	if (at?.type === 'number') return 'days';
	return `${at?.tagName} "${at?.text}"`;
}

const add = (app: App) => new AddEntryModal(app, t, 'Sun, Dec 20', null, kinds, 'Work', false, () => null, () => {});
const addRange = (app: App) => new AddEntryModal(app, t, 'Dec 20 – 22', null, kinds, 'Work', true, () => null, () => {});
const move = (app: App) => new MoveModal(app, entry, t, 'en', () => {});
const change = (app: App) => new DurationModal(app, entry, t, 'en', () => {});

test('on desktop each dialog keeps the focus it gives itself once Obsidian has opened it, so a title typed at once lands in its field', async () => {
	// g5-code #1: the guard before the dialog's controls was the first thing Obsidian focused, and passed the focus to the last control.
	assert.equal(await focusAfterOpen('desktop', add), 'title field', 'add, double-click or Shift+Enter');
	assert.equal(await focusAfterOpen('desktop', addRange), 'title field', 'add, a range dragged across');
	assert.equal(await focusAfterOpen('desktop', move), 'date field');
	assert.equal(await focusAfterOpen('desktop', change), 'days');
});

test('on a phone Obsidian focuses nothing more: the add and move dialogs keep their fields, and Change dates its title', async () => {
	assert.equal(await focusAfterOpen('phone', add), 'title field');
	assert.equal(await focusAfterOpen('phone', move), 'date field');
	assert.equal(await focusAfterOpen('phone', change), 'title');
});

test('on a tablet with a keyboard each dialog ends where it does on a phone', async () => {
	assert.equal(await focusAfterOpen('tablet with a keyboard', add), 'title field');
	assert.equal(await focusAfterOpen('tablet with a keyboard', move), 'date field');
	assert.equal(await focusAfterOpen('tablet with a keyboard', change), 'title');
});
