import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasVariableH1 } from '../src/data/parseSchedule';
import { dailyNotesWarnings, defaultSettingsLanguage, MESSAGE_STRINGS, noKindsMessage, SETTINGS_STRINGS, WARNING_STRINGS } from '../src/i18n';

const en = WARNING_STRINGS.en;
const both = { template: true, localeFormat: true };

test('a missing folder points to the core settings and to where the notes seem to be', () => {
	const [warning] = dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: ['Work'] }, [
		{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' },
	], en, both);
	assert.match(warning ?? '', /"Daily" does not exist/);
	assert.match(warning ?? '', /Settings → Daily notes/);
	assert.match(warning ?? '', /in "Journal"/);
});

test('a folder that differs in case says where new entries go', () => {
	const warnings = dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: ['Work'] }, [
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
	assert.match(settings[0] ?? '', /"YYYY-MM-DD ddd" uses month or weekday names/);
});

test('every warning exists in Korean too, and nothing is shown when all is well', () => {
	const template = { status: 'missing', path: 'T', h1s: [] } as const;
	const issues = [
		{ kind: 'folder-missing', folder: '', caseVariant: null, elsewhere: '' },
		{ kind: 'locale-format', format: 'MMM' },
	] as const;
	assert.equal(dailyNotesWarnings(template, issues, WARNING_STRINGS.ko, both).length, 3);
	assert.deepEqual(dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: ['Work'] }, [], en, both), []);
});

test('notes the current format does not match are counted, with an example, in the calendar and the settings tab', () => {
	const issues = [{ kind: 'unrecognized-notes', folder: 'Daily', format: 'YYYY.MM.DD', count: 3, example: 'Daily/2026-10-15.md' }] as const;
	const ok = { status: 'ok', path: 'T.md', h1s: ['Work'] } as const;
	const [view] = dailyNotesWarnings(ok, issues, en, { template: true, localeFormat: false });
	assert.match(view ?? '', /3 notes in "Daily" \(such as "Daily\/2026-10-15\.md"\)/);
	assert.match(view ?? '', /"YYYY\.MM\.DD"/);
	assert.match(view ?? '', /Settings → Daily notes/);
	assert.equal(dailyNotesWarnings(ok, issues, en, { template: false, localeFormat: true }).length, 1);
	assert.match(dailyNotesWarnings(ok, issues, WARNING_STRINGS.ko, both)[0] ?? '', /3개/);
});

test('core Daily notes turned off is explained on the calendar, in English and Korean; the settings tab has its own row for it', () => {
	const off = { status: 'off', h1s: [] } as const;
	const view = { template: true, localeFormat: false };
	assert.match(dailyNotesWarnings(off, [], en, view)[0] ?? '', /Daily notes plugin is turned off.*Settings → Core plugins/);
	assert.match(dailyNotesWarnings(off, [], WARNING_STRINGS.ko, view)[0] ?? '', /코어 플러그인/);
	assert.deepEqual(dailyNotesWarnings(off, [], en, { template: false, localeFormat: true }), []);
});

test('warnings stay short: two or three sentences, each pointing to where to fix it', () => {
	const issues = [
		{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' },
		{ kind: 'folder-missing', folder: 'Daily', caseVariant: 'daily', elsewhere: 'daily' },
		{ kind: 'locale-format', format: 'YYYY-MM-DD ddd' },
		{ kind: 'unrecognized-notes', folder: 'Daily', format: 'YYYYMMDD', count: 1, example: 'Daily/2026-10-15.md' },
	] as const;
	for (const language of ['en', 'ko'] as const) {
		const warnings = [
			...dailyNotesWarnings({ status: 'missing', path: 'T', h1s: [] }, issues, WARNING_STRINGS[language], both),
			...dailyNotesWarnings({ status: 'off', h1s: [] }, [], WARNING_STRINGS[language], both),
		];
		assert.equal(warnings.length, 6);
		for (const warning of warnings) {
			assert.ok(warning.length <= (language === 'en' ? 240 : 160), `${language}: ${warning.length} chars: ${warning}`);
		}
	}
	const [one] = dailyNotesWarnings({ status: 'ok', path: 'T.md', h1s: ['Work'] }, [issues[3]], en, both);
	assert.match(one ?? '', /1 note in "Daily" .* does not match .* so it is not shown and no entries are added to its day/);
});

test('the calendar says when no template is set, in the words of the settings tab, which says it in its own row', () => {
	for (const language of ['en', 'ko'] as const) {
		const none = { status: 'no-template', h1s: [] } as const;
		assert.deepEqual(dailyNotesWarnings(none, [], WARNING_STRINGS[language], { template: true, localeFormat: false }), [SETTINGS_STRINGS[language].templateNone]);
		assert.deepEqual(dailyNotesWarnings(none, [], WARNING_STRINGS[language], { template: false, localeFormat: true }), []);
	}
});

test('the settings language starts as the language of Obsidian when the plugin has it', () => {
	assert.equal(defaultSettingsLanguage('ko'), 'ko');
	assert.equal(defaultSettingsLanguage('ko-KR'), 'ko');
	assert.equal(defaultSettingsLanguage('en'), 'en');
	assert.equal(defaultSettingsLanguage('ja'), 'en');
	assert.equal(defaultSettingsLanguage('zh-TW'), 'en');
	assert.equal(defaultSettingsLanguage(''), 'en');
});

test('a template read without a top-level heading is warned about on the calendar, with an example', () => {
	const template = { status: 'ok', path: 'Templates/Daily.md', h1s: [] } as const;
	for (const language of ['en', 'ko'] as const) {
		const [warning, ...more] = dailyNotesWarnings(template, [], WARNING_STRINGS[language], { template: true, localeFormat: false });
		assert.equal(more.length, 0);
		assert.match(warning ?? '', /"Templates\/Daily\.md"/);
		assert.match(warning ?? '', /"# (Work|업무)"/);
	}
	assert.deepEqual(dailyNotesWarnings({ ...template, h1s: ['Work'] }, [], en, both), []);
	assert.deepEqual(dailyNotesWarnings(template, [], en, { template: false, localeFormat: true }), [], 'the settings tab says it in its own rows');
});

test('the words for a vault without a template say what the template must contain', () => {
	assert.match(WARNING_STRINGS.en.templateNone, /"# Work" and "# Personal"/);
	assert.match(WARNING_STRINGS.ko.templateNone, /"# 업무", "# 개인"/);
});

test('why nothing can be added: turning a category on is suggested only when there is one to turn on', () => {
	const en = MESSAGE_STRINGS.en;
	const none = noKindsMessage({ status: 'ok', path: 'T.md', h1s: [] }, en);
	assert.match(none, /Add a top-level heading, such as "# Work"/);
	assert.doesNotMatch(none, /turn a category on/);
	assert.doesNotMatch(noKindsMessage({ status: 'ok', path: 'T.md', h1s: [] }, MESSAGE_STRINGS.ko), /켜세요/);
	assert.match(noKindsMessage({ status: 'ok', path: 'T.md', h1s: ['Work'] }, en), /turn a category on/);
	assert.equal(noKindsMessage({ status: 'off', h1s: [] }, en), en.coreOffAdd);
	assert.equal(noKindsMessage({ status: 'no-template', h1s: [] }, en), en.noKindsNoTemplate);
	assert.equal(noKindsMessage({ status: 'missing', path: 'T.md', h1s: [] }, en), en.noKindsTemplateMissing('T.md'));
});

test('a template whose only top-level headings are made of a variable is told that those do not count', () => {
	for (const [heading, yes] of [['# {{date}}', true], ['# Log {{title}}', true], ['## {{date}}', false], ['# Work', false]] as const) assert.equal(hasVariableH1(`${heading}\n## Tasks\n`), yes, heading);
	const template = { status: 'ok', path: 'T.md', h1s: [], variableH1: true } as const;
	for (const lang of ['en', 'ko'] as const) {
		const warnings = dailyNotesWarnings(template, [], WARNING_STRINGS[lang], { template: true, localeFormat: true });
		assert.equal(warnings.length, 1);
		for (const said of [...warnings, noKindsMessage(template, MESSAGE_STRINGS[lang]), SETTINGS_STRINGS[lang].noKindsVariable]) assert.ok(said.includes('# {{date}}'), said);
	}
	assert.deepEqual(dailyNotesWarnings({ ...template, h1s: ['Work'] }, [], WARNING_STRINGS.en, { template: true, localeFormat: true }), [], 'one with a name is enough');
});
