import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	CALENDAR_STRINGS,
	DAY_LIST_STRINGS,
	dateLocale,
	errorText,
	LocalizedError,
	MESSAGE_STRINGS,
	SETTINGS_LANGUAGES,
	SETTINGS_STRINGS,
	WARNING_STRINGS,
} from '../src/i18n';

const TABLES = {
	SETTINGS_STRINGS,
	WARNING_STRINGS,
	DAY_LIST_STRINGS,
	CALENDAR_STRINGS,
	MESSAGE_STRINGS,
} as const;

/**
 * Arguments to call a text function with, each one recognizable in the result. Most take strings;
 * these take counts or a list.
 */
const ARGS: Record<string, unknown[]> = {
	weeksCount: [4],
	unrecognizedNotes: [47, '⟦1⟧', '⟦2⟧', '⟦3⟧'],
	movedNotes: [47, ['⟦1⟧']],
	unreadableNotes: [['⟦1⟧'], 47],
	notesOutside: [47, ['⟦1⟧'], '⟦2⟧'],
	subheadingRenamed: [47, '⟦1⟧', '⟦2⟧'],
	presetDays: [47],
	dayEvents: [47],
	moreOverdue: [47],
	summary: [47, 48, ['⟦k⟧']],
};

function argsFor(key: string, arity: number): unknown[] {
	return ARGS[key] ?? Array.from({ length: arity }, (_, i) => `⟦${i}⟧`);
}

/** What each argument shows up as in the text. */
function marks(args: unknown[]): string[] {
	return args.map((arg) => (Array.isArray(arg) ? String(arg[0]) : String(arg)));
}

/** Every text of `table` by its key path, with functions called on `argsFor` their key. */
function leaves(table: unknown, path = ''): Map<string, { text: string; args: unknown[] }> {
	const out = new Map<string, { text: string; args: unknown[] }>();
	for (const [key, value] of Object.entries(table as Record<string, unknown>)) {
		const at = path ? `${path}.${key}` : key;
		if (typeof value === 'string') {
			out.set(at, { text: value, args: [] });
		} else if (typeof value === 'function') {
			const args = argsFor(key, value.length);
			const result: unknown = (value as (...a: unknown[]) => unknown)(...args);
			out.set(at, { text: typeof result === 'string' ? result : JSON.stringify(result), args });
		} else {
			for (const [inner, leaf] of leaves(value, at)) out.set(inner, leaf);
		}
	}
	return out;
}

for (const [name, table] of Object.entries(TABLES)) {
	test(`${name}: every key is in every language, with the same placeholders`, () => {
		const en = leaves(table.en);
		for (const language of SETTINGS_LANGUAGES) {
			const other = leaves(table[language]);
			assert.deepEqual([...other.keys()].sort(), [...en.keys()].sort(), `${language} has the same keys as en`);
			for (const [key, { text, args }] of en) {
				const translated = other.get(key)?.text ?? '';
				assert.notEqual(translated.trim(), '', `${language} ${key} is empty`);
				for (const mark of marks(args)) {
					assert.equal(translated.includes(mark), text.includes(mark), `${language} ${key} shows ${mark} where en does`);
				}
			}
		}
	});

	test(`${name}: the Korean text is Korean wherever the English has words`, () => {
		const en = leaves(table.en);
		for (const [key, { text, args }] of leaves(table.ko)) {
			const words = marks(args).reduce((rest, mark) => rest.split(mark).join(''), en.get(key)?.text ?? '');
			if (/[A-Za-z]/.test(words)) assert.match(text, /[가-힣]/, `ko ${key} has no Hangul: ${text}`);
		}
	});
}

test('counts read naturally in English, singular and plural', () => {
	assert.equal(CALENDAR_STRINGS.en.presetDays(1), '1 day');
	assert.equal(CALENDAR_STRINGS.en.presetDays(3), '3 days');
	assert.equal(CALENDAR_STRINGS.en.presetDays(7), '1 week');
	assert.equal(CALENDAR_STRINGS.ko.presetDays(7), '1주');
	assert.equal(CALENDAR_STRINGS.en.dayEvents(1), '1 event');
	assert.equal(CALENDAR_STRINGS.en.dayEvents(3), '3 events');
	assert.equal(CALENDAR_STRINGS.ko.dayEvents(3), '일정 3개');
	assert.equal(MESSAGE_STRINGS.en.summary(1, 1, ['Work']), '1 entry in 1 daily note under "# Work".');
	assert.equal(MESSAGE_STRINGS.en.summary(3, 2, ['Work', 'Home']), '3 entries in 2 daily notes under "# Work", "# Home".');
});

test('the Korean text never falls back on particle pairs such as 을(를) or (으)로', () => {
	for (const [name, table] of Object.entries(TABLES)) {
		for (const [key, { text }] of leaves(table.ko)) {
			assert.doesNotMatch(text, /\((?:을|를|이|가|은|는|과|와|으)\)/, `${name} ko ${key}: ${text}`);
		}
	}
});

test('a localized error is said in the language asked for when it is shown, and in English otherwise', () => {
	const err = new LocalizedError((m) => m.noteNotFound('Daily/a.md'));
	assert.equal(err.message, 'Daily/a.md was not found');
	assert.equal(errorText(err), 'Daily/a.md was not found');
	assert.equal(errorText(err, MESSAGE_STRINGS.ko), 'Daily/a.md 파일을 찾을 수 없습니다');
	assert.equal(errorText(new Error('EPERM'), MESSAGE_STRINGS.ko), 'EPERM', 'an error from the system keeps its own text');
	assert.equal(errorText('boom', MESSAGE_STRINGS.ko), 'boom');
});

test('dates are written in a form of the language set, keeping Obsidian\'s own form of it', () => {
	assert.equal(dateLocale('ko', 'ko'), 'ko');
	assert.equal(dateLocale('ko', 'en'), 'ko');
	assert.equal(dateLocale('en', 'ko'), 'en');
	assert.equal(dateLocale('en', 'en-GB'), 'en-GB');
	assert.equal(dateLocale('en', 'de'), 'en');
	assert.equal(dateLocale('ko', 'ko-KR'), 'ko-KR');
});

test('a to-do\'s end reads in the form of an event\'s dates: "12월 26일 (토)까지" in Korean and "until Sat, Dec 26" in English, with the year when shown', () => {
	const end = { year: 2026, month: 12, day: 26, showYear: false, text: 'Sat, Dec 26' };
	assert.equal(DAY_LIST_STRINGS.ko.until({ ...end, text: '12월 26일 (토)' }), '12월 26일 (토)까지');
	assert.equal(DAY_LIST_STRINGS.ko.until({ ...end, year: 2027, month: 1, day: 2, showYear: true, text: '2027년 1월 2일 (토)' }), '2027년 1월 2일 (토)까지');
	assert.equal(DAY_LIST_STRINGS.en.until(end), 'until Sat, Dec 26');
	assert.equal(DAY_LIST_STRINGS.en.until({ ...end, text: 'Sat, Jan 2, 2027', showYear: true }), 'until Sat, Jan 2, 2027');
});
