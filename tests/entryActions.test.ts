import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertEditable } from '../src/data/editQueue';
import { copyEntry, deleteEntry, lineTitle, parseSchedule, putEntry, restoreEntry, retitleEntry, retitleLine } from '../src/data/parseSchedule';

const DAY = '2026-10-20';
const RULES = { kinds: ['업무', '개인'], hiddenSubheading: 'To do', plainItems: true };
const OFF = { ...RULES, plainItems: false };
const read = (text: string, day = DAY) => parseSchedule(text, day, RULES).map((e) => [e.title, e.kind, e.end, e.onCalendar, e.task]);

const del = (text: string, line: number, rules = RULES) => deleteEntry(text, DAY, rules, line);
const undone = (text: string, line: number) => {
	const out = del(text, line);
	assert.ok(out, 'an entry');
	assert.equal(restoreEntry(out.text, out.deleted), text, 'undo gives the note back byte for byte');
	return out.text;
};

// ---- delete ----

test('delete takes the line and its indented lines, and undo puts them back byte for byte', () => {
	const text = '# 업무\n- [ ] 회의\n  - 안건\n    - 세부\n- [ ] 보고\n\n# 개인\n- [ ] 운동\n';
	assert.equal(undone(text, 1), '# 업무\n- [ ] 보고\n\n# 개인\n- [ ] 운동\n');
	assert.equal(undone(text, 4), '# 업무\n- [ ] 회의\n  - 안건\n    - 세부\n\n# 개인\n- [ ] 운동\n');
	assert.equal(undone(text, 7), '# 업무\n- [ ] 회의\n  - 안건\n    - 세부\n- [ ] 보고\n\n# 개인\n');
});

test('delete: a done task, a plain item, a ~ range and a ~02-30 end', () => {
	assert.equal(undone('# 업무\n- [x] 끝\n- [ ] 남김\n', 1), '# 업무\n- [ ] 남김\n');
	assert.equal(undone('# 업무\n- 장보기\n- [ ] 남김\n', 1), '# 업무\n- [ ] 남김\n');
	assert.equal(undone('# 업무\n- [ ] 출장 ~10-23\n  - 표\n', 1), '# 업무\n');
	assert.equal(undone('# 업무\n- [ ] 송년회 ~02-30\n- [ ] 남김\n', 1), '# 업무\n- [ ] 남김\n');
	assert.equal(del('# 업무\n- 장보기\n', 1, OFF), null, 'a plain item is no entry with plain items off');
});

test('delete never takes a heading: the to-do sub-heading stays, empty, and so do the H1s and the note', () => {
	assert.equal(undone('# 업무\n## To do\n- [ ] 사기\n', 2), '# 업무\n## To do\n');
	assert.equal(undone('# 업무\n- [ ] 회의\n', 1), '# 업무\n');
	assert.equal(undone('# 업무\n## To do\n- [ ] a\n### Later\n- [ ] b\n', 4), '# 업무\n## To do\n- [ ] a\n### Later\n');
});

test('delete: two categories, CRLF, no final line break, a BOM', () => {
	assert.equal(undone('# 업무\n- [ ] a\n# 개인\n- [ ] a\n', 3), '# 업무\n- [ ] a\n# 개인\n');
	assert.equal(undone('# 업무\r\n- [ ] 회의\r\n  - 안건\r\n- [ ] 보고\r\n', 1), '# 업무\r\n- [ ] 보고\r\n');
	assert.equal(undone('# 업무\r\n- [ ] 보고\r\n- [ ] 회의', 2), '# 업무\r\n- [ ] 보고');
	assert.equal(undone('﻿# 업무\n- [ ] a', 1), '﻿# 업무');
	assert.equal(del('# 업무\n메모\n', 1), null);
});

test('undo is refused when the note changed around the entry, and allowed when it changed elsewhere', () => {
	const text = '# 업무\n- [ ] 회의\n- [ ] 보고\n';
	const out = del(text, 1);
	assert.ok(out);
	assert.equal(restoreEntry(out.text.replace('보고', '보고서'), out.deleted), '# 업무\n- [ ] 회의\n- [ ] 보고서\n', 'the next line was edited, the one before it was not');
	assert.equal(restoreEntry(out.text.replace('보고', '보고서').replace('# 업무', '# 업무 목록'), out.deleted), null, 'both neighbours were edited');
	assert.equal(restoreEntry('', out.deleted), null, 'the note was emptied');
	assert.equal(restoreEntry('# 업무\n- [ ] 보고\n# 업무\n- [ ] 보고\n', out.deleted), null, 'no unique place');
	assert.equal(restoreEntry('메모\n' + out.text + '- [ ] 새\n', out.deleted), '메모\n# 업무\n- [ ] 회의\n- [ ] 보고\n- [ ] 새\n');
	// A note with nothing around the entry is put back only into an empty note.
	const alone = del('- [ ] x\n', 0, { ...RULES, kinds: [''] });
	assert.equal(alone, null);
});

test('an unclosed code fence or front matter is refused before a delete, a retitle or a copy writes', () => {
	for (const text of ['# 업무\n- [ ] a\n```\n', '---\ntags: x\n# 업무\n- [ ] a\n']) {
		assert.throws(() => assertEditable('Daily/a.md', text), /unclosed/);
	}
});

// ---- edit title ----

const title = (line: string, next: string) => retitleLine(line, DAY, next);

test('the title is everything after the marker and box except the ~ end; the rest stays byte for byte', () => {
	assert.equal(lineTitle('- [x] 10:00 [[회의]] #팀 **중요**  ~10-23', DAY), '10:00 [[회의]] #팀 **중요**');
	assert.equal(title('- [x] 10:00 회의 ~10-23', '11:30 [[회의]] #팀 ~~삭제~~'), '- [x] 11:30 [[회의]] #팀 ~~삭제~~ ~10-23');
	assert.equal(title('* [ ] 회의  ', '새 회의'), '* [ ] 새 회의  ', 'marker, box and trailing spaces stay');
	assert.equal(title('- 장보기 ~10-23', '시장'), '- 시장 ~10-23', 'a plain item stays plain');
	assert.equal(title('+ [x] a', '  b  '), '+ [x] b', 'the title is trimmed');
});

test('parentheses after the ~ end belong to the title, and a ~02-30 is title text', () => {
	assert.equal(lineTitle('- 부산 출장 ~10-23 (회의)', DAY), '부산 출장 (회의)');
	assert.equal(title('- 부산 출장 ~10-23 (회의)', '대구 출장 (미팅)'), '- 대구 출장 ~10-23 (미팅)');
	assert.equal(title('- 부산 출장 ~10-23 (회의)', '대구 출장'), '- 대구 출장 ~10-23');
	assert.equal(lineTitle('- [ ] 송년회 ~02-30', DAY), '송년회 ~02-30');
	assert.equal(title('- [ ] 송년회 ~02-30', '신년회 ~02-30'), '- [ ] 신년회 ~02-30');
	assert.equal(title('- [ ] 송년회 ~02-30', '신년회'), '- [ ] 신년회');
	assert.equal(title('- [ ] 송년회 ~10-23', '송년회 ~02-30'), '- [ ] 송년회 ~02-30 ~10-23');
});

test('an empty title, a line break, or one that would change the dates or the box is refused', () => {
	assert.equal(title('- [ ] a', ''), null);
	assert.equal(title('- [ ] a', '   '), null);
	assert.equal(title('- [ ] a', 'x\ny'), null);
	assert.equal(title('- [ ] a', 'x ~12-24'), null, 'it would become a range');
	assert.equal(title('- a', '[x] b'), null, 'it would become a checked task');
	assert.equal(title('- a', '[x]'), null);
	assert.equal(title('- [ ] a ~10-23', 'b ~12-24'), '- [ ] b ~12-24 ~10-23');
	assert.equal(title('메모', 'b'), null, 'no item');
});

test('retitleEntry changes only the entry\'s line: two categories, CRLF, indented lines, done task', () => {
	const text = '# 업무\r\n- [x] 10:00 회의 ~10-22\r\n  - 안건\r\n# 개인\r\n- [ ] 10:00 회의\r\n';
	assert.equal(retitleEntry(text, DAY, RULES, 1, '10:30 회의'), '# 업무\r\n- [x] 10:30 회의 ~10-22\r\n  - 안건\r\n# 개인\r\n- [ ] 10:00 회의\r\n');
	assert.equal(retitleEntry(text, DAY, RULES, 4, '10:30 회의'), '# 업무\r\n- [x] 10:00 회의 ~10-22\r\n  - 안건\r\n# 개인\r\n- [ ] 10:30 회의\r\n');
	assert.equal(retitleEntry('# 업무\n- 장보기\n', DAY, OFF, 1, 'x'), null);
	const todo = '# 업무\n## To do\n- [ ] 사기\n  - 우유\n';
	assert.equal(retitleEntry(todo, DAY, RULES, 2, '사러 가기'), '# 업무\n## To do\n- [ ] 사러 가기\n  - 우유\n');
	assert.deepEqual(read(retitleEntry(todo, DAY, RULES, 2, '사러 가기') ?? ''), [['사러 가기', '업무', DAY, false, 'open']]);
});

// ---- copy ----

const copy = (text: string, line: number, to: string, into = '') => {
	const made = copyEntry(text, DAY, RULES, line, to);
	assert.ok(made, 'an entry');
	return { ...made, text: putEntry(into, made.block, RULES.hiddenSubheading, 2) };
};

test('a copy keeps the line and its indented lines, starts open, and leaves the original alone', () => {
	const text = '# 업무\n- [x] 10:00 [[회의]] #팀\n  - 안건\n    - 세부\n- [ ] 보고\n';
	const made = copyEntry(text, DAY, RULES, 1, '2026-10-27');
	assert.deepEqual(made?.block, { lines: ['- [ ] 10:00 [[회의]] #팀', '  - 안건', '    - 세부'], kind: '업무', onCalendar: true });
	assert.equal(copyEntry(text, DAY, RULES, 3, DAY), null, 'an indented line is no entry');
	assert.equal(copy(text, 1, '2026-10-27', '# 업무\n- 먼저\n').text, '# 업무\n- 먼저\n- [ ] 10:00 [[회의]] #팀\n  - 안건\n    - 세부\n');
});

test('a plain item stays plain, and a to-do goes under the sub-heading of the other note, made when it has none', () => {
	assert.equal(copy('# 업무\n- 장보기\n', 1, '2026-10-21').text, '# 업무\n- 장보기\n');
	assert.deepEqual(copyEntry('# 업무\n- 장보기\n', DAY, OFF, 1, '2026-10-21'), null);
	const todo = '# 업무\n## To do\n- [x] 사기\n  - 우유\n';
	assert.equal(copy(todo, 2, '2026-10-21', '# 업무\n- a\n').text, '# 업무\n- a\n## To do\n- [ ] 사기\n  - 우유\n');
	assert.equal(copy(todo, 2, '2026-10-21', '# 업무\n- a\n## To do\n- [ ] b\n### Later\n').text, '# 업무\n- a\n## To do\n- [ ] b\n- [ ] 사기\n  - 우유\n### Later\n');
});

test('a range keeps its length across a month and a year, and ~02-30 stays title text', () => {
	const range = '# 업무\n- [ ] 출장 ~10-22\n';
	const month = copyEntry(range, DAY, RULES, 1, '2026-10-30');
	assert.equal(month?.block.lines[0], '- [ ] 출장 ~11-01');
	assert.equal(month?.end, '2026-11-01');
	const year = copyEntry(range, DAY, RULES, 1, '2026-12-31');
	assert.equal(year?.block.lines[0], '- [ ] 출장 ~2027-01-02');
	assert.deepEqual(read('# 업무\n' + (year?.block.lines[0] ?? '') + '\n', '2026-12-31'), [['출장', '업무', '2027-01-02', true, 'open']]);
	assert.equal(copyEntry('# 업무\n- [x] 송년회 ~02-30\n', DAY, RULES, 1, '2026-10-21')?.block.lines[0], '- [ ] 송년회 ~02-30');
	// A to-do with a ~ end keeps it, with its length.
	assert.equal(copyEntry('# 업무\n## To do\n- [ ] 출장 ~10-22\n', DAY, RULES, 2, '2026-10-30')?.block.lines[0], '- [ ] 출장 ~11-01');
});

test('copying to the same day adds a second line next to the first, and the original keeps its place', () => {
	const text = '# 업무\n- [x] 회의 ~10-22\n  - 안건\n- [ ] 보고\n';
	const same = copy(text, 1, DAY, text);
	assert.equal(same.text, '# 업무\n- [x] 회의 ~10-22\n  - 안건\n- [ ] 보고\n- [ ] 회의 ~10-22\n  - 안건\n');
	assert.deepEqual(read(same.text).map((e) => e[0]), ['회의', '보고', '회의']);
});

test('a copy into a day without a note, with two categories, CRLF and a note with a trailing line break', () => {
	const text = '# 업무\n- [ ] a\n# 개인\n- [ ] b\n  - c\n';
	assert.equal(copy(text, 3, '2026-10-21', '# 업무\n\n# 개인\n\n# 공부\n').text, '# 업무\n\n# 개인\n- [ ] b\n  - c\n\n# 공부\n');
	assert.equal(copy(text, 3, '2026-10-21', '').text, '# 개인\n- [ ] b\n  - c\n', 'a note without the category gets it');
	assert.equal(copy('# 업무\r\n- [ ] 회의\r\n  - 안건\r\n', 1, '2026-10-21', '# 업무\n- [ ] x\n').text, '# 업무\n- [ ] x\n- [ ] 회의\n  - 안건\n');
	assert.equal(copy(text, 3, '2026-10-21', '# 업무\r\n- [ ] x\r\n# 개인\r\n').text, '# 업무\r\n- [ ] x\r\n# 개인\r\n- [ ] b\r\n  - c\r\n');
});

test('undo after a small edit to a neighbouring line puts the entry back in its place, and refuses when the place is in doubt', () => {
	const text = '# 업무\n- [ ] 발표 준비\n  - 자료 수집\n- [ ] 팀 점심\n\n# 개인\n- [ ] 운동\n';
	const out = del(text, 3);
	assert.ok(out);
	// The line before was edited at its end: the line after, which is unique, still marks the place.
	assert.equal(restoreEntry(out.text.replace('자료 수집', '자료 수집 수정'), out.deleted), '# 업무\n- [ ] 발표 준비\n  - 자료 수집 수정\n- [ ] 팀 점심\n\n# 개인\n- [ ] 운동\n');
	// The line after was edited: the line before marks it.
	assert.equal(restoreEntry(out.text.replace('# 개인', '# 개인 일'), out.deleted), '# 업무\n- [ ] 발표 준비\n  - 자료 수집\n- [ ] 팀 점심\n\n# 개인 일\n- [ ] 운동\n');
	// A heading moved above the place: another section, so no.
	const moved = '# 업무\n# 휴가\n  - 자료 수집 수정\n\n# 개인\n- [ ] 운동\n';
	assert.equal(restoreEntry(moved, out.deleted), null);
	// Both lines edited, or one edit that puts the line in a different section: refused.
	assert.equal(restoreEntry('# 업무\n- [ ] 발표 준비\n  - 자료 수집 수정\n\n# 개인 일\n- [ ] 운동\n', out.deleted), null);
	assert.equal(restoreEntry('# 업무\n- [ ] 발표 준비\n  - 자료 수집 수정\n# 개인 일\n\n- [ ] 운동\n', out.deleted), null, 'the line after is no longer next to the line before, in the same section only by chance');
});

test('undo of an entry that was last in a section, last in the note, or under a to-do sub-heading, after a neighbour changed', () => {
	const todo = '# 업무\n## To do\n- [ ] 사기\n- [ ] 팔기\n\n# 개인\n';
	const out = del(todo, 3);
	assert.ok(out);
	assert.equal(restoreEntry(out.text.replace('사기', '사기 2'), out.deleted), '# 업무\n## To do\n- [ ] 사기 2\n- [ ] 팔기\n\n# 개인\n');
	const last = del('# 업무\n- [ ] 앞\n- [ ] 끝', 2);
	assert.ok(last);
	assert.equal(restoreEntry('# 업무\n- [ ] 앞 수정', last.deleted), null, 'the note\'s end is no anchor when the line before changed');
	assert.equal(restoreEntry(last.text, last.deleted), '# 업무\n- [ ] 앞\n- [ ] 끝');
	const fenced = del('# 업무\n- [ ] a\n- [ ] b\n', 1);
	assert.ok(fenced);
	assert.equal(restoreEntry('# 업무\n```\n- [ ] b\n```\n', fenced.deleted), null, 'inside a code block');
});

test('an unindented line or a blank-separated child stays when an entry is deleted, as when it is moved', () => {
	assert.equal(del('# 업무\n- [ ] a\n  - 자식\n\n  - 떨어진 자식\n- [ ] b\n', 1)?.text, '# 업무\n\n  - 떨어진 자식\n- [ ] b\n');
});

test('parentheses typed into a title stay in the title, before the ~ end, unless the line already had them after it', () => {
	assert.equal(retitleLine('- [ ] 중간고사 공부 ~12-26', DAY, '중간고사 공부 (2장)'), '- [ ] 중간고사 공부 (2장) ~12-26');
	assert.equal(retitleLine('- [ ] 부산 출장 ~10-23 (회의)', DAY, '대구 출장 (미팅)'), '- [ ] 대구 출장 ~10-23 (미팅)');
	assert.equal(retitleLine('- [ ] 공부 (1장) ~12-26', DAY, '공부 (2장)'), '- [ ] 공부 (2장) ~12-26');
});
