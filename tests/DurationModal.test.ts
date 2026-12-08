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
