import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { canOpenSettingsTab, closeSettings, openSettingsTab, showSettingsTab } from '../src/settingsNav';

const appWith = (setting: unknown) => ({ setting }) as unknown as App;

test('a settings tab can be opened only through a present openTabById, and only when the tab exists', () => {
	const opened: string[] = [];
	const setting = {
		openTabById(id: string) { opened.push(id); },
		settingTabs: [{ id: 'editor' }, { id: 'plugins' }],
		pluginTabs: [{ id: 'daily-notes' }],
	};
	const app = appWith(setting);
	assert.equal(canOpenSettingsTab(app, 'daily-notes'), true);
	assert.equal(canOpenSettingsTab(app, 'plugins'), true);
	assert.equal(canOpenSettingsTab(app, 'templates'), false);
	openSettingsTab(app, 'daily-notes');
	assert.deepEqual(opened, ['daily-notes']);
});

test('without the internal settings API the buttons are hidden and nothing throws', () => {
	for (const setting of [undefined, null, {}, { openTabById: 'nope' }]) {
		const app = appWith(setting);
		assert.equal(canOpenSettingsTab(app, 'daily-notes'), false);
		assert.doesNotThrow(() => openSettingsTab(app, 'daily-notes'));
		assert.doesNotThrow(() => closeSettings(app));
		assert.doesNotThrow(() => showSettingsTab(app, 'daily-notes'));
	}
});

test('closing calls the modal close with the modal as this', () => {
	const setting = { closed: false, close(this: { closed: boolean }) { this.closed = true; } };
	closeSettings(appWith(setting));
	assert.equal(setting.closed, true);
});

test('from outside Settings, a tab is shown by opening Settings first', () => {
	const calls: string[] = [];
	const app = appWith({
		open() { calls.push('open'); },
		openTabById(id: string) { calls.push(id); },
	});
	showSettingsTab(app, 'daily-notes');
	assert.deepEqual(calls, ['open', 'daily-notes']);
});
