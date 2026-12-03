import assert from 'node:assert/strict';
import { test } from 'node:test';
import { basenameDate, dailyNoteDate, dailyNoteName, dailyNotePath, fillDailyTemplate, isLocaleDependent, normalizeVaultPath } from '../src/data/dailyNotePath';

test('dailyNotePath joins folder and file name', () => {
	assert.equal(dailyNotePath('Daily', '2026-10-15'), 'Daily/2026-10-15.md');
	assert.equal(dailyNotePath('/Journal/Daily/', '2026-10-15'), 'Journal/Daily/2026-10-15.md');
	assert.equal(dailyNotePath('', '2026-10-15'), '2026-10-15.md');
	assert.equal(dailyNotePath('/', '2026-10-15'), '2026-10-15.md');
});

test('dailyNotePath keeps folders inside the format', () => {
	assert.equal(dailyNotePath('Daily', '2026/10/2026-10-15'), 'Daily/2026/10/2026-10-15.md');
});

test('fillDailyTemplate replaces title, date and time variables', () => {
	const date = (f?: string) => `D(${f ?? 'default'})`;
	const time = (f?: string) => `T(${f ?? 'default'})`;
	assert.equal(
		fillDailyTemplate('# {{title}}\n{{date}} {{ time }} {{date:YYYY년 M월}} {{TIME:HH}}', '2026-10-15', date, time),
		'# 2026-10-15\nD(default) T(default) D(YYYY년 M월) T(HH)',
	);
});

test('fillDailyTemplate leaves other text alone', () => {
	const id = () => 'x';
	assert.equal(fillDailyTemplate('{{other}} plain', 't', id, id), '{{other}} plain');
});

test('dailyNoteName is the path inside the folder without .md', () => {
	assert.equal(dailyNoteName('Daily', 'Daily/2026-10-15.md'), '2026-10-15');
	assert.equal(dailyNoteName('/Journal/', 'Journal/2026/10/2026-10-15.md'), '2026/10/2026-10-15');
	assert.equal(dailyNoteName('', '2026-10-15.md'), '2026-10-15');
	assert.equal(dailyNoteName('Daily', 'Other/2026-10-15.md'), null);
	assert.equal(dailyNoteName('Daily', 'Dailyx/2026-10-15.md'), null);
	assert.equal(dailyNoteName('', 'image.png'), null);
});

test('normalizeVaultPath writes a folder the way Obsidian does, with . meaning the root', () => {
	assert.equal(normalizeVaultPath(String.raw`Journal\Daily`), 'Journal/Daily');
	assert.equal(normalizeVaultPath(' //Journal//Daily/ '), 'Journal/Daily');
	assert.equal(normalizeVaultPath('./Daily'), 'Daily');
	assert.equal(normalizeVaultPath('.'), '');
	assert.equal(normalizeVaultPath('/'), '');
	assert.equal(normalizeVaultPath('My\u00A0Daily'), 'My Daily');
	assert.equal(normalizeVaultPath('일기'.normalize('NFD')), '일기'.normalize('NFC'));
});

test('dailyNotePath drops slashes a format starts or ends with', () => {
	assert.equal(dailyNotePath('Daily', '/2026-10-15'), 'Daily/2026-10-15.md');
	assert.equal(dailyNotePath('Daily', '2026-10-15/'), 'Daily/2026-10-15.md');
});

test('dailyNoteName matches a folder however it was typed and a path in NFD', () => {
	assert.equal(dailyNoteName(String.raw`Journal\Daily`,'Journal/Daily/2026-10-15.md'), '2026-10-15');
	assert.equal(dailyNoteName('./Daily', 'Daily/2026-10-15.md'), '2026-10-15');
	assert.equal(dailyNoteName('일기', `${'일기'.normalize('NFD')}/2026-10-15.md`), '2026-10-15');
});

/** A strict YYYY-MM-DD / YYYY / MM / DD parser standing in for moment. */
const parse = (text: string, format: string): string | null => {
	const tokens: Record<string, string> = { YYYY: '([0-9]{4})', MM: '([0-9]{2})', DD: '([0-9]{2})' };
	const order: string[] = [];
	const re = format.replace(/YYYY|MM|DD/g, (t) => {
		order.push(t);
		return tokens[t] ?? t;
	});
	const m = new RegExp(`^${re}$`).exec(text);
	if (!m) return null;
	const part = (t: string) => m[order.indexOf(t) + 1];
	return order.includes('YYYY') ? `${part('YYYY')}-${part('MM') ?? '01'}-${part('DD') ?? '01'}` : `2026-${part('MM') ?? '01'}-${part('DD') ?? '01'}`;
};

test('dailyNoteDate reads the whole path first, then the basename by the format’s last segment', () => {
	assert.equal(dailyNoteDate('Daily', 'YYYY-MM-DD', 'Daily/2026-10-15.md', parse), '2026-10-15');
	assert.equal(dailyNoteDate('Daily', 'YYYY-MM-DD', 'Daily/2026/10/2026-10-15.md', parse), '2026-10-15');
	assert.equal(dailyNoteDate('Daily', 'YYYY/MM/DD', 'Daily/2026/10/15.md', parse), '2026-10-15');
	assert.equal(dailyNoteDate('Daily', 'YYYY/MM/DD', 'Daily/old/15.md', parse), null);
	assert.equal(dailyNoteDate('Daily', 'YYYY/MM/YYYY-MM-DD', 'Daily/2025-03-01.md', parse), '2025-03-01');
	assert.equal(dailyNoteDate('Daily', 'YYYY-MM-DD', 'Elsewhere/2026-10-15.md', parse), null);
	assert.equal(dailyNoteDate('Daily', 'YYYY-MM-DD', 'Daily/2026-10-15 (conflicted copy).md', parse), null);
});

test('basenameDate spots daily notes wherever they are', () => {
	assert.equal(basenameDate('YYYY/MM/YYYY-MM-DD', 'Journal/2026-10-15.md', parse), '2026-10-15');
	assert.equal(basenameDate('YYYY-MM-DD', 'Journal/notes.md', parse), null);
	assert.equal(basenameDate('DD', 'Journal/15.md', parse), null);
});

test('isLocaleDependent flags month and weekday names but not literals or numbers', () => {
	for (const format of ['YYYY-MM-DD ddd', 'dddd, MMMM Do YYYY', 'D MMM YYYY', 'YYYY-MM-DD A', 'YYYY-MM-DD dd']) assert.equal(isLocaleDependent(format), true, format);
	for (const format of ['YYYY-MM-DD', 'YYYY/MM/YYYY-MM-DD', 'gggg-[W]ww', '[Daily] YYYY-MM-DD', 'YYYY년 MM월 DD일', 'X']) assert.equal(isLocaleDependent(format), false, format);
});

test('fillDailyTemplate inserts a title with $ patterns literally', () => {
	const id = () => 'x';
	assert.equal(fillDailyTemplate('# {{title}}', '[$&] $1', id, id), '# [$&] $1');
});
