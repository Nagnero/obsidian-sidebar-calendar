import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import type { App } from 'obsidian';
import type { Kind } from '../src/settingsData';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { App: MockApp } = (await import('obsidian')) as unknown as typeof Mock;
const { AddEntryModal } = await import('../src/ui/AddEntryModal');
const { CALENDAR_STRINGS } = await import('../src/i18n');

test('a title the dialog is told to refuse shows why under it, and neither Add nor Enter adds it', () => {
	const added: string[] = [];
	const refuse = (title: string) => (title.endsWith('~9999-12-31') ? 'Dates go from 1900 to 2999. Check the year.' : null);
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
	assert.deepEqual([problem.text, add.disabled], ['Dates go from 1900 to 2999. Check the year.', true]);
	enter();
	add.listeners.click?.forEach((fn) => fn({}));
	assert.deepEqual(added, []);
	type('Trip ~12-22');
	assert.deepEqual([problem.text, add.disabled], ['', false]);
	enter();
	assert.deepEqual(added, ['Trip ~12-22']);
});
