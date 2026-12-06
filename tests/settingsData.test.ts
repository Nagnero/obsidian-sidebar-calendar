import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAMED_COLORS, NEW_KIND_COLORS } from '../src/kindColor';
import type { TemplateHeadings } from '../src/data/DailyNotes';
import { SETTINGS_STRINGS } from '../src/i18n';
import { activeKinds, DEFAULT_SETTINGS, kindsTemplate, Kind, reconcileKinds, renameWarning, sanitizeSettings, sanitizeWeeks } from '../src/settingsData';

test('missing or broken data gives the defaults', () => {
	for (const raw of [null, undefined, 'x', 42, []]) {
		assert.deepEqual(sanitizeSettings(raw), DEFAULT_SETTINGS);
	}
});

test('valid values are kept', () => {
	const raw = {
		settingsLanguage: 'ko',
		weekStart: 1,
		maxLanes: 5,
		barStyle: 'line',
		weeksShown: 2,
		phoneWeeksShown: 'month',
		showDone: false,
		kinds: [
			{ name: '업무', enabled: true, color: '#0090ff' },
			{ name: 'Journaling', enabled: false, color: '' },
			{ name: '개인', enabled: true, color: 'green' },
		],
		lastKind: '업무',
		listSort: 'unchecked',
		hiddenSubheading: 'Someday',
		subheadingLevel: 4,
		plainItems: true,
		showOverdue: false,
		templateH1s: ['업무', 'Journaling', '개인'],
		templateSubheadings: [{ kind: '업무', level: 2, text: 'Someday' }],
		dailyNoteFormat: 'YYYY.MM.DD',
		previousDailyNoteFormat: 'YYYY-MM-DD',
	};
	assert.deepEqual(sanitizeSettings(raw), raw);
});

test('fields from older versions are dropped', () => {
	const result = sanitizeSettings({
		scheduleHeading: '일정',
		categories: [{ name: 'work', color: '#e5484d' }],
		defaultColor: '#000000',
		weekStart: 1,
	});
	assert.deepEqual(result, { ...DEFAULT_SETTINGS, weekStart: 1 });
});

test('bar rows are rounded and clamped to 1-6', () => {
	assert.equal(sanitizeSettings({ maxLanes: 0 }).maxLanes, 1);
	assert.equal(sanitizeSettings({ maxLanes: 99 }).maxLanes, 6);
	assert.equal(sanitizeSettings({ maxLanes: 2.6 }).maxLanes, 3);
	assert.equal(sanitizeSettings({ maxLanes: '4' }).maxLanes, DEFAULT_SETTINGS.maxLanes);
	assert.equal(sanitizeSettings({ maxLanes: NaN }).maxLanes, DEFAULT_SETTINGS.maxLanes);
});

test('bar style is title unless line is saved', () => {
	assert.equal(sanitizeSettings({}).barStyle, 'title');
	assert.equal(sanitizeSettings({ barStyle: 'line' }).barStyle, 'line');
	assert.equal(sanitizeSettings({ barStyle: 'thin' }).barStyle, 'title');
});

test('show completed accepts only a boolean', () => {
	assert.equal(sanitizeSettings({}).showDone, true);
	assert.equal(sanitizeSettings({ showDone: false }).showDone, false);
	assert.equal(sanitizeSettings({ showDone: 'false' }).showDone, true);
	assert.equal(sanitizeSettings({ showDone: 0 }).showDone, true);
});

test('hidden sub-heading is trimmed, loses leading #s, and falls back to To do when empty', () => {
	assert.equal(sanitizeSettings({}).hiddenSubheading, 'To do');
	assert.equal(sanitizeSettings({ hiddenSubheading: '  할 일 ' }).hiddenSubheading, '할 일');
	assert.equal(sanitizeSettings({ hiddenSubheading: '## Later' }).hiddenSubheading, 'Later');
	assert.equal(sanitizeSettings({ hiddenSubheading: ' ### ' }).hiddenSubheading, 'To do');
	assert.equal(sanitizeSettings({ hiddenSubheading: '' }).hiddenSubheading, 'To do');
	assert.equal(sanitizeSettings({ hiddenSubheading: 3 }).hiddenSubheading, 'To do');
});

test('week start accepts only Sunday or Monday', () => {
	assert.equal(sanitizeSettings({ weekStart: 1 }).weekStart, 1);
	assert.equal(sanitizeSettings({ weekStart: '1' }).weekStart, 1);
	assert.equal(sanitizeSettings({ weekStart: 3 }).weekStart, 0);
});

test('settings language accepts only English or Korean', () => {
	assert.equal(sanitizeSettings({}).settingsLanguage, 'en');
	assert.equal(sanitizeSettings({ settingsLanguage: 'ko' }).settingsLanguage, 'ko');
	assert.equal(sanitizeSettings({ settingsLanguage: 'ja' }).settingsLanguage, 'en');
	assert.equal(sanitizeSettings({ settingsLanguage: 1 }).settingsLanguage, 'en');
});

test('weeks shown are the whole month or 1 to 6 weeks, per kind of device', () => {
	assert.equal(sanitizeSettings({}).weeksShown, 'month');
	assert.equal(sanitizeSettings({}).phoneWeeksShown, 'month');
	const set = sanitizeSettings({ weeksShown: 4, phoneWeeksShown: 2 });
	assert.equal(set.weeksShown, 4);
	assert.equal(set.phoneWeeksShown, 2);
	// A dropdown gives its value as text.
	assert.equal(sanitizeWeeks('3'), 3);
	assert.equal(sanitizeWeeks('month'), 'month');
	for (const bad of [0, 7, -1, 2.5, '', 'two', null, true, NaN, '6.0x']) assert.equal(sanitizeWeeks(bad), 'month', String(bad));
	assert.equal(sanitizeWeeks(6), 6);
	assert.equal(sanitizeWeeks(1), 1);
});

test('settings from 0.2.1 with the removed one-day and daily note switches load, and the switches are dropped', () => {
	const old = { showOneDay: false, dailyNotes: false, maxLanes: 4, settingsLanguage: 'ko' };
	const result = sanitizeSettings(old);
	assert.deepEqual(result, { ...DEFAULT_SETTINGS, maxLanes: 4, settingsLanguage: 'ko' });
	assert.equal('showOneDay' in result, false);
	assert.equal('dailyNotes' in result, false);
});

test('malformed kinds are dropped or repaired, names trimmed and unique', () => {
	const result = sanitizeSettings({
		kinds: [null, 'x', { name: ' 개인 ' }, { name: 1, color: '#fff' }, { name: '' }, { name: '개인', enabled: false }, { name: '업무', enabled: 'no', color: 3 }],
	});
	assert.deepEqual(result.kinds, [
		{ name: '개인', enabled: true, color: '' },
		{ name: '업무', enabled: true, color: '' },
	]);
	assert.deepEqual(sanitizeSettings({ kinds: 'nope' }).kinds, []);
	assert.equal(sanitizeSettings({ lastKind: 3 }).lastKind, '');
});

test('result never shares arrays with the defaults', () => {
	const result = sanitizeSettings({});
	result.kinds.push({ name: 'a', enabled: true, color: '' });
	assert.equal(DEFAULT_SETTINGS.kinds.length, 0);
});

test('kind colors keep the accent, named colors and custom hex, and drop anything else', () => {
	const colors = ['', 'green', 'pink', '#0090FF', '#30a46c', 'Green', 'teal', '#fff', 'var(--color-red)', 3, null];
	const result = sanitizeSettings({ kinds: colors.map((color, i) => ({ name: `k${i}`, color })) });
	assert.deepEqual(result.kinds.map((k) => k.color), ['', 'green', 'pink', '#0090ff', '#30a46c', '', '', '', '', '', '']);
});

test('reconcile adds new template H1s, enabled, with the next unused color, far apart in hue', () => {
	assert.deepEqual(reconcileKinds([], ['업무', '개인', 'Journaling']), [
		{ name: '업무', enabled: true, color: 'blue' },
		{ name: '개인', enabled: true, color: 'orange' },
		{ name: 'Journaling', enabled: true, color: 'green' },
	]);
	const stored: Kind[] = [
		{ name: '업무', enabled: true, color: 'blue' },
		{ name: '옛날', enabled: true, color: 'green' },
		{ name: '개인', enabled: true, color: '#e5484d' },
	];
	assert.deepEqual(reconcileKinds(stored, ['업무', '개인', '공부']).map((k) => k.color), ['blue', '#e5484d', 'orange', 'green']);
});

test('new categories get the light colors last, and every named color before any comes again', () => {
	const colors = reconcileKinds([], NAMED_COLORS.map((c) => `#${c}`)).map((k) => k.color);
	assert.deepEqual(colors, [...NEW_KIND_COLORS]);
	assert.deepEqual([...colors].sort(), [...NAMED_COLORS].sort());
	assert.deepEqual(colors.slice(-2), ['pink', 'yellow']);
});

test('reconcile cycles the named colors once every one is taken', () => {
	const stored: Kind[] = NAMED_COLORS.map((color) => ({ name: color, enabled: true, color }));
	const result = reconcileKinds(stored, [...NAMED_COLORS, 'ninth']);
	assert.equal(result.at(-1)?.color, NEW_KIND_COLORS[0]);
});

test('reconcile keeps stored settings, follows template order, and keeps stale kinds last', () => {
	const stored: Kind[] = [
		{ name: '옛날', enabled: true, color: '#111111' },
		{ name: '개인', enabled: false, color: '#222222' },
		{ name: '업무', enabled: true, color: '' },
	];
	const result = reconcileKinds(stored, ['업무', '개인', '업무']);
	assert.deepEqual(result, [
		{ name: '업무', enabled: true, color: '' },
		{ name: '개인', enabled: false, color: '#222222' },
		{ name: '옛날', enabled: true, color: '#111111' },
	]);
	assert.equal(result[0], stored[2], 'existing kinds stay the same objects, so open settings edits are not lost');
	assert.deepEqual(reconcileKinds(stored, []), stored);
});

test('reconcile is idempotent', () => {
	const once = reconcileKinds([{ name: '옛날', enabled: true, color: '' }], ['업무', '개인']);
	assert.deepEqual(reconcileKinds(once, ['업무', '개인']), once);
});

test('active kinds are the enabled ones the template has, in template order', () => {
	const kinds: Kind[] = [
		{ name: '옛날', enabled: true, color: '' },
		{ name: 'Journaling', enabled: false, color: '' },
		{ name: '개인', enabled: true, color: '' },
		{ name: '업무', enabled: true, color: '' },
	];
	assert.deepEqual(activeKinds(kinds, ['업무', 'Journaling', '개인']).map((k) => k.name), ['업무', '개인']);
	assert.deepEqual(activeKinds(kinds, []), []);
});

test('list sort accepts only a known sort key', () => {
	for (const sort of ['start', 'note', 'unchecked', 'kind']) assert.equal(sanitizeSettings({ listSort: sort }).listSort, sort);
	for (const sort of ['title', 'Kind', 1, null]) assert.equal(sanitizeSettings({ listSort: sort }).listSort, 'start');
});

test('plain items are off unless turned on', () => {
	assert.equal(sanitizeSettings({}).plainItems, false);
	assert.equal(sanitizeSettings({ plainItems: true }).plainItems, true);
	assert.equal(sanitizeSettings({ plainItems: 'yes' }).plainItems, false);
});

test('overdue to-dos show unless turned off', () => {
	assert.equal(sanitizeSettings({}).showOverdue, true);
	assert.equal(sanitizeSettings({ showOverdue: false }).showOverdue, false);
	assert.equal(sanitizeSettings({ showOverdue: 'no' }).showOverdue, true);
});

test('saved template headings are trimmed, deduplicated and cleaned of non-strings', () => {
	assert.deepEqual(sanitizeSettings({ templateH1s: [' 업무 ', '업무', 3, '', '개인'] }).templateH1s, ['업무', '개인']);
	assert.deepEqual(sanitizeSettings({ templateH1s: 'nope' }).templateH1s, []);
});

test('a missing template keeps the headings it last had, so entries stay on the calendar', () => {
	assert.deepEqual(kindsTemplate({ status: 'missing', path: 'Templates/Daily', h1s: [] }, ['업무', '개인']), {
		status: 'missing',
		path: 'Templates/Daily',
		h1s: ['업무', '개인'],
		subheadings: [],
	});
	assert.deepEqual(kindsTemplate({ status: 'ok', path: 'T.md', h1s: ['업무'] }, ['개인']).h1s, ['업무']);
	assert.deepEqual(kindsTemplate({ status: 'off', h1s: [] }, ['개인']).h1s, []);
	assert.deepEqual(kindsTemplate({ status: 'no-template', h1s: [] }, ['개인']).h1s, []);
});

test('settings from before template headings were saved take them from the kinds, so a missing template still shows entries', () => {
	const settings = sanitizeSettings({ kinds: [{ name: '일정', enabled: true, color: 'red' }, { name: 'Off', enabled: false, color: '' }] });
	assert.deepEqual(settings.templateH1s, ['일정', 'Off']);
	const template = kindsTemplate({ status: 'missing', path: 'Templates/Daily.md', h1s: [] }, settings.templateH1s);
	assert.deepEqual(activeKinds(settings.kinds, template.h1s).map((k) => k.name), ['일정']);
	assert.deepEqual(sanitizeSettings({ kinds: [{ name: '일정' }], templateH1s: [] }).templateH1s, [], 'saved empty stays empty');
});

test('kind and heading names are composed (NFC), so one written on a Mac is the same kind', () => {
	const nfd = '업무'.normalize('NFD');
	const settings = sanitizeSettings({ kinds: [{ name: nfd }, { name: '업무' }], templateH1s: [nfd] });
	assert.deepEqual(settings.kinds.map((k) => k.name), ['업무']);
	assert.deepEqual(settings.templateH1s, ['업무']);
	assert.deepEqual(activeKinds(settings.kinds, settings.templateH1s).map((k) => k.name), ['업무']);
});

test('the remembered date formats are kept only as strings', () => {
	const settings = sanitizeSettings({ dailyNoteFormat: 'YYYY.MM.DD', previousDailyNoteFormat: 42 });
	assert.equal(settings.dailyNoteFormat, 'YYYY.MM.DD');
	assert.equal(settings.previousDailyNoteFormat, '');
});

test('a remembered format that names no day, recorded mid-typing by an earlier version, is dropped', () => {
	const settings = sanitizeSettings({ dailyNoteFormat: 'YYYY-MM-DD', previousDailyNoteFormat: 'YYYY-MM' });
	assert.equal(settings.dailyNoteFormat, 'YYYY-MM-DD');
	assert.equal(settings.previousDailyNoteFormat, '');
	assert.equal(sanitizeSettings({ dailyNoteFormat: 'YYYY' }).dailyNoteFormat, '');
	assert.equal(sanitizeSettings({ dailyNoteFormat: 'dddd, MMMM Do YYYY' }).dailyNoteFormat, 'dddd, MMMM Do YYYY');
});

test('a missing template keeps the sub-headings it last had; saved ones are cleaned', () => {
	const last = [{ kind: 'Work', level: 2, text: 'To do' }];
	const missing: TemplateHeadings = { status: 'missing', path: 'T.md', h1s: [] };
	assert.deepEqual(kindsTemplate(missing, ['Work'], last).subheadings, last);
	const read = [{ kind: 'Work', level: 3, text: 'To do' }];
	assert.deepEqual(kindsTemplate({ status: 'ok', path: 'T.md', h1s: ['Work'], subheadings: read }, ['Work'], last).subheadings, read);
	const off: TemplateHeadings = { status: 'off', h1s: [] };
	assert.equal(kindsTemplate(off, ['Work'], last).subheadings, undefined);
	const saved = sanitizeSettings({ templateSubheadings: [{ kind: ' Work ', level: 2, text: ' To do ' }, { kind: 'X', level: 7, text: 'a' }, 'junk', { kind: 'Y', level: 3 }] });
	assert.deepEqual(saved.templateSubheadings, [{ kind: 'Work', level: 2, text: 'To do' }]);
	assert.deepEqual(sanitizeSettings({}).templateSubheadings, []);
});

test('the to-do sub-heading rename warning is written in the language set when it is shown, until the name is set back', () => {
	// v5-review: switching the language re-rendered the tab, which forgot the old name, and the
	// notice on closing came in the language of the warning made earlier.
	const rename = { from: 'To do', count: 4 };
	assert.equal(renameWarning(SETTINGS_STRINGS.en, rename, 'Tasks'), SETTINGS_STRINGS.en.subheadingRenamed(4, 'To do', 'Tasks'));
	assert.match(renameWarning(SETTINGS_STRINGS.ko, rename, 'Tasks') ?? '', /"To do" 소제목이 아직 4개/);
	assert.equal(renameWarning(SETTINGS_STRINGS.en, rename, 'to do '), null, 'set back, in any case');
	assert.equal(renameWarning(SETTINGS_STRINGS.en, { from: 'To do', count: 0 }, 'Tasks'), null, 'no note has the old name');
	assert.equal(renameWarning(SETTINGS_STRINGS.en, null, 'Tasks'), null);
});
