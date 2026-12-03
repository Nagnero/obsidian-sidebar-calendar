import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyNotesWarnings, WARNING_STRINGS } from '../src/i18n';

const en = WARNING_STRINGS.en;
const both = { template: true, localeFormat: true };

test('a missing folder points to the core settings and to where the notes seem to be', () => {
	const [warning] = dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: [] }, [
		{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' },
	], en, both);
	assert.match(warning ?? '', /"Daily" does not exist/);
	assert.match(warning ?? '', /Settings → Daily notes/);
	assert.match(warning ?? '', /in "Journal"/);
});

test('a folder that differs in case says where new entries go', () => {
	const warnings = dailyNotesWarnings({ status: 'off', h1s: [] }, [
		{ kind: 'folder-missing', folder: 'Daily', caseVariant: 'daily', elsewhere: 'daily' },
	], en, both);
	assert.equal(warnings.length, 1);
	assert.match(warnings[0] ?? '', /entries you add go into "daily"/);
});

test('the calendar shows the template warning; the settings tab shows the format caveat instead', () => {
	const template = { status: 'missing', path: 'Templates/Daily', h1s: ['Work'] } as const;
	const issues = [{ kind: 'locale-format', format: 'YYYY-MM-DD ddd' }] as const;
	const view = dailyNotesWarnings(template, issues, en, { template: true, localeFormat: false });
	const settings = dailyNotesWarnings(template, issues, en, { template: false, localeFormat: true });
	assert.equal(view.length, 1);
	assert.match(view[0] ?? '', /"Templates\/Daily" was not found/);
	assert.equal(settings.length, 1);
	assert.match(settings[0] ?? '', /"YYYY-MM-DD ddd" has month or weekday names/);
});

test('every warning exists in Korean too, and nothing is shown when all is well', () => {
	const template = { status: 'missing', path: 'T', h1s: [] } as const;
	const issues = [
		{ kind: 'folder-missing', folder: '', caseVariant: null, elsewhere: '' },
		{ kind: 'locale-format', format: 'MMM' },
	] as const;
	assert.equal(dailyNotesWarnings(template, issues, WARNING_STRINGS.ko, both).length, 3);
	assert.deepEqual(dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: [] }, [], en, both), []);
});
