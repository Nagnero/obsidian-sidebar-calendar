import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertEditable } from '../src/data/editQueue';
import { convertEntry, parseSchedule } from '../src/data/parseSchedule';

const DAY = '2026-10-20';
const RULES = { kinds: ['업무', '개인'], hiddenSubheading: 'To do', plainItems: true };
const OFF = { ...RULES, plainItems: false };

const toDo = (text: string, line: number, rules = RULES, level = 2) => convertEntry(text, DAY, rules, line, true, level);
const event = (text: string, line: number, rules = RULES) => convertEntry(text, DAY, rules, line, false, 2);
const read = (text: string) => parseSchedule(text, DAY, RULES).map((e) => [e.title, e.kind, e.end, e.onCalendar, e.task]);

test('an event becomes a to-do under the category\'s sub-heading, with its indented lines', () => {
	const text = '# 업무\n- [ ] 회의\n  - 안건\n- [ ] 보고\n## To do\n- [ ] 사기\n';
	const out = toDo(text, 1);
	assert.equal(out, '# 업무\n- [ ] 보고\n## To do\n- [ ] 사기\n- [ ] 회의\n  - 안건\n');
	assert.deepEqual(read(out ?? '').map((e) => [e[0], e[3]]), [['보고', true], ['사기', false], ['회의', false]]);
});

test('a to-do becomes an event where a new event goes, leaving the sub-heading', () => {
	const text = '# 업무\n- [ ] 보고\n\n## To do\n- [ ] 사기\n  - 메모\n';
	assert.equal(event(text, 4), '# 업무\n- [ ] 보고\n- [ ] 사기\n  - 메모\n\n## To do\n');
});

test('a done task stays done', () => {
	assert.equal(toDo('# 업무\n- [x] 끝\n## To do\n', 1), '# 업무\n## To do\n- [x] 끝\n');
	assert.equal(event('# 업무\n## To do\n- [x] 끝\n', 2), '# 업무\n- [x] 끝\n## To do\n');
});

test('a plain item gets a task box as a to-do, because only tasks are read under the sub-heading; with plain items off it is no entry', () => {
	const out = toDo('# 업무\n* 장보기 ~10-22\n', 1);
	assert.equal(out, '# 업무\n## To do\n* [ ] 장보기 ~10-22\n');
	assert.deepEqual(read(out ?? ''), [['장보기', '업무', '2026-10-22', false, 'open']]);
	assert.equal(toDo('# 업무\n- 장보기\n', 1, OFF), null);
	assert.equal(event('# 업무\n## To do\n- [ ] a\n', 2, OFF) !== null, true, 'a task is an entry either way');
	// A plain item is an event only with plain items on; as a to-do it keeps its box when it comes back.
	assert.equal(event(out ?? '', 2), '# 업무\n* [ ] 장보기 ~10-22\n## To do\n');
});

test('a ~ end is kept: a real one on a to-do, and one that names no day stays title text', () => {
	const range = toDo('# 업무\n- [ ] 출장 ~10-23\n', 1);
	assert.equal(range, '# 업무\n## To do\n- [ ] 출장 ~10-23\n');
	assert.deepEqual(read(range ?? ''), [['출장', '업무', '2026-10-23', false, 'open']]);
	assert.equal(event(range ?? '', 2), '# 업무\n- [ ] 출장 ~10-23\n## To do\n');
	const odd = toDo('# 업무\n- [ ] 송년회 ~02-30\n', 1);
	assert.deepEqual(read(odd ?? ''), [['송년회 ~02-30', '업무', DAY, false, 'open']]);
});

test('a to-do under a deeper sub-heading of the to-do region leaves it for the events', () => {
	const text = '# 업무\n- [ ] 보고\n## To do\n- [ ] a\n### Later\n- [ ] 나중에\n  - 메모\n- [ ] b\n';
	const out = event(text, 5);
	assert.equal(out, '# 업무\n- [ ] 보고\n- [ ] 나중에\n  - 메모\n## To do\n- [ ] a\n### Later\n- [ ] b\n');
	assert.deepEqual(read(out ?? '').map((e) => [e[0], e[3]]), [['보고', true], ['나중에', true], ['a', false], ['b', false]]);
});

test('an event becomes a to-do with a sub-heading made at the level given when the section has none', () => {
	assert.equal(toDo('# 업무\n- [ ] 회의\n\n# 개인\n- [ ] 운동\n', 1, RULES, 3), '# 업무\n### To do\n- [ ] 회의\n\n# 개인\n- [ ] 운동\n');
	assert.equal(toDo('# 업무\n- [ ] 회의\n', 1, RULES, 6), '# 업무\n###### To do\n- [ ] 회의\n');
});

test('two categories: the line stays in its own section', () => {
	const text = '# 업무\n- [ ] a\n## To do\n# 개인\n- [ ] b\n## To do\n- [ ] c\n';
	assert.equal(toDo(text, 4), '# 업무\n- [ ] a\n## To do\n# 개인\n## To do\n- [ ] c\n- [ ] b\n');
	assert.equal(toDo(text, 1), '# 업무\n## To do\n- [ ] a\n# 개인\n- [ ] b\n## To do\n- [ ] c\n');
	assert.equal(event(text, 6), '# 업무\n- [ ] a\n## To do\n# 개인\n- [ ] b\n- [ ] c\n## To do\n');
	// Two sections of one kind: the entry stays in the one it is in.
	const twice = '# 업무\n- [ ] a\n# 개인\n# 업무\n- [ ] b\n';
	assert.equal(toDo(twice, 4), '# 업무\n- [ ] a\n# 개인\n# 업무\n## To do\n- [ ] b\n');
});

test('CRLF notes keep their line breaks, also for added lines and at the end of the note', () => {
	const text = '# 업무\r\n- [ ] 회의\r\n  - 안건\r\n- [ ] 보고';
	const out = toDo(text, 1);
	assert.equal(out, '# 업무\r\n- [ ] 보고\r\n## To do\r\n- [ ] 회의\r\n  - 안건');
	assert.equal(event('# 업무\r\n## To do\r\n- [ ] a\r\n', 2), '# 업무\r\n- [ ] a\r\n## To do\r\n');
});

test('the last line of a note, and a note with a byte order mark, keep having no final break', () => {
	assert.equal(toDo('﻿# 업무\n- [ ] a', 1), '﻿# 업무\n## To do\n- [ ] a');
});

test('not an entry, or already of that kind: null', () => {
	assert.equal(toDo('# 업무\n메모\n', 1), null);
	assert.equal(toDo('# 업무\n## To do\n- [ ] a\n', 2), null);
	assert.equal(event('# 업무\n- [ ] a\n', 1), null);
	assert.equal(toDo('# 기타\n- [ ] a\n', 1), null);
});

test('an unclosed code fence or front matter is refused as for any other write', () => {
	assert.throws(() => assertEditable('Daily/a.md', '# 업무\n- [ ] a\n```\n'), /unclosed code block/);
	assert.throws(() => assertEditable('Daily/a.md', '---\n# 업무\n- [ ] a\n'), /unclosed frontmatter/);
});

test('a round trip gives back the line, and the note when the sub-heading was there', () => {
	const text = '# 업무\n- [ ] 보고\n- [x] 출장 ~10-23 [[링크]] #태그\n  - 표\n\n## To do\n- [ ] 사기\n';
	const there = toDo(text, 2) ?? '';
	const back = event(there, parseSchedule(there, DAY, RULES).find((e) => e.title.startsWith('출장'))?.line ?? -1);
	assert.equal(back, text);
	// Without the sub-heading the line is back, and the empty heading the first change made stays.
	const bare = '# 업무\n- [x] 출장 ~10-23\n  - 표\n';
	const middle = toDo(bare, 1) ?? '';
	assert.equal(middle, '# 업무\n## To do\n- [x] 출장 ~10-23\n  - 표\n');
	assert.equal(event(middle, 2), '# 업무\n- [x] 출장 ~10-23\n  - 표\n## To do\n');
});

test('a real range at the line\'s end (after links and tags) survives both ways, and the to-do keeps its end', () => {
	const text = '# 업무\n- [x] 출장 [[링크]] #태그 ~10-23\n  - 표\n## To do\n';
	const todo = toDo(text, 1) ?? '';
	assert.equal(todo, '# 업무\n## To do\n- [x] 출장 [[링크]] #태그 ~10-23\n  - 표\n');
	assert.deepEqual(read(todo), [['출장 [[링크]] #태그', '업무', '2026-10-23', false, 'done']]);
	assert.equal(event(todo, 2), text);
});
