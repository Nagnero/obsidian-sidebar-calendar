import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendScheduleLine, changeEntryKind, countSubheadings, putEntry, takeEntry, ParsedEntry, parseSchedule, setEntryEnd, setEntryTask, templateH1s, titleEnd } from '../src/data/parseSchedule';

const DAY = '2026-10-20';
const KINDS = ['업무', '개인'];

const HIDDEN = 'To do';
const RULES = { kinds: KINDS, hiddenSubheading: HIDDEN, plainItems: true };

function parse(text: string, day = DAY, kinds: readonly string[] = KINDS) {
	return parseSchedule(text, day, { ...RULES, kinds });
}

function append(text: string, kind: string, entry: { title: string; start: string; end: string }) {
	return appendScheduleLine(text, kind, entry, HIDDEN);
}

function one(item: string, day = DAY): ParsedEntry {
	const entries = parse(`# 업무\n${item}\n`, day);
	const [entry] = entries;
	assert.ok(entry && entries.length === 1, `expected one entry from ${item}`);
	return entry;
}

test('plain item is a one-day entry of its H1 kind on the note date', () => {
	assert.deepEqual(one('- 14:00 치과'), { line: 1, title: '14:00 치과', end: DAY, kind: '업무', task: null, onCalendar: true });
});

test('every list marker works', () => {
	assert.deepEqual(parse('# 업무\n- a\n* b\n+ c\n').map((e) => e.title), ['a', 'b', 'c']);
});

test('each H1 section gives entries of its own kind', () => {
	const text = '# 업무\n- 보고서\n# 개인\n- 치과\n- 운동\n';
	assert.deepEqual(parse(text).map((e) => [e.line, e.title, e.kind]), [
		[1, '보고서', '업무'],
		[3, '치과', '개인'],
		[4, '운동', '개인'],
	]);
});

test('H1s that are not kinds are not read, and match is exact', () => {
	const text = '# Journaling\n- 일기\n# 업무 계획\n- a\n# 업무\n- b\n# 개인 \n- c\n';
	assert.deepEqual(parse(text).map((e) => e.title), ['b', 'c']);
	assert.deepEqual(parse('# Work\n- a', DAY, ['work']), []);
	assert.deepEqual(parse('- a\n- b'), []);
	assert.deepEqual(parse('# 업무\n- a', DAY, []), []);
});

test('deeper headings inside a section are part of it; the next H1 ends it', () => {
	const text = ['# 업무', '- 첫째', '## 오후', '- 둘째', '### 메모', '- 셋째', '# 메모', '- 아님', '## 업무', '- 아님'].join('\n');
	assert.deepEqual(parse(text).map((e) => [e.line, e.title]), [[1, '첫째'], [3, '둘째'], [5, '셋째']]);
});

const onCalendar = (text: string, kinds: readonly string[] = ['Personal']) =>
	parse(text, DAY, kinds).map((e) => [e.title, e.onCalendar]);

test('task items under the To do sub-heading are entries kept off the calendar, plain items there are not entries', () => {
	const text = '# Personal\n- [ ] 18시 기헌이 약속\n## To do\n- [ ] 메리츠증권 자소서 작성\n  - 마감 금요일\n- 장보기\n';
	assert.deepEqual(parse(text, DAY, ['Personal']).map((e) => [e.line, e.title, e.task, e.kind, e.onCalendar]), [
		[1, '18시 기헌이 약속', 'open', 'Personal', true],
		[3, '메리츠증권 자소서 작성', 'open', 'Personal', false],
	]);
});

test('the To do region ends at the next heading of the same or a higher level', () => {
	assert.deepEqual(onCalendar('# Personal\n## To do\n- [ ] a\n## Evening\n- [ ] b\n'), [['a', false], ['b', true]]);
	assert.deepEqual(onCalendar('# Personal\n### To do\n- [ ] a\n## Evening\n- [ ] b\n'), [['a', false], ['b', true]]);
	assert.deepEqual(onCalendar('# Personal\n## To do\n- [ ] a\n# 업무\n- [ ] b\n', ['Personal', '업무']), [['a', false], ['b', true]]);
});

test('deeper headings inside the To do region stay hidden', () => {
	assert.deepEqual(onCalendar('# Personal\n## To do\n- [ ] a\n### Later\n- [ ] b\n#### Much later\n- [ ] c\n## Done\n- [ ] d\n'), [
		['a', false],
		['b', false],
		['c', false],
		['d', true],
	]);
});

test('the To do name matches in any case, as the whole heading text', () => {
	assert.deepEqual(onCalendar('# Personal\n## TO DO\n- [ ] a\n'), [['a', false]]);
	assert.deepEqual(onCalendar('# Personal\n## to do ##\n- [ ] a\n'), [['a', false]]);
	assert.deepEqual(onCalendar('# Personal\n## To do list\n- [ ] a\n## Todo\n- [ ] b\n'), [['a', true], ['b', true]]);
	assert.deepEqual(parseSchedule('# Personal\n## 할 일\n- [ ] a\n## To do\n- [ ] b\n', DAY, { kinds: ['Personal'], hiddenSubheading: '할 일', plainItems: true })
		.map((e) => [e.title, e.onCalendar]), [['a', false], ['b', true]]);
});

test('an H1 named To do is a kind, not a hidden region', () => {
	assert.deepEqual(onCalendar('# To do\n- [ ] a\n', ['To do']), [['a', true]]);
});

test('an H1 may have closing #s', () => {
	assert.deepEqual(parse('# 업무 ##\n- a').map((e) => e.title), ['a']);
});

test('task box sets the task state; a plain item is not a task', () => {
	assert.equal(one('- 보고서').task, null);
	assert.equal(one('- [ ] 보고서').task, 'open');
	assert.equal(one('- [ ] 보고서').title, '보고서');
	assert.equal(one('- [x] 보고서').task, 'done');
	assert.equal(one('- [/] 보고서').task, 'open');
	assert.equal(one('- [X] 보고서').title, '보고서');
});

test('range in MM-DD, M/D and YYYY-MM-DD', () => {
	assert.equal(one('- 부산 출장 ~10-23').end, '2026-10-23');
	assert.equal(one('- 부산 출장 ~10-23').title, '부산 출장');
	assert.equal(one('- 부산 출장 ~10/23').end, '2026-10-23');
	assert.equal(one('- 부산 출장 ~11/3').end, '2026-11-03');
	assert.equal(one('- 부산 출장 ~2026-11-02').end, '2026-11-02');
	assert.equal(one('- 부산 출장~10-22').title, '부산 출장');
});

test('MM-DD before the start date means next year', () => {
	assert.equal(one('- 연말 휴가 ~01-03', '2026-12-30').end, '2027-01-03');
	assert.equal(one('- 연말 휴가 ~2027-01-03', '2026-12-30').end, '2027-01-03');
});

test('a backwards range keeps the entry as one day; a ~ date that is no day stays in its title, where it shows', () => {
	// g5-users L2: "송년회 ~02-30" showed as "송년회" for one day, the typo out of sight.
	assert.deepEqual(one('- 회의 ~02-30'), { line: 1, title: '회의 ~02-30', end: DAY, kind: '업무', task: null, onCalendar: true });
	assert.deepEqual(one('- 회의 ~2026-13-01'), { line: 1, title: '회의 ~2026-13-01', end: DAY, kind: '업무', task: null, onCalendar: true });
	assert.equal(one('- 회의 ~13-45 (본사)').title, '회의 ~13-45 (본사)');
	assert.equal(one('- 회의 ~2026-10-19').end, DAY);
	assert.equal(one('- 회의 ~2026-10-19').title, '회의');
});

test('every edit of an entry whose title ends in a ~ date that is no day keeps that text; a new end goes after it', () => {
	// g6-final S1: a move dropped the "~02-30" the title showed, and a new end replaced it.
	const text = '# 업무\n- [ ] 송년회 ~02-30\n# 개인\n';
	const moved = takeEntry(text, DAY, RULES, 1, '2026-10-22');
	assert.deepEqual(moved?.block.lines, ['- [ ] 송년회 ~02-30'], 'a move');
	const ended = setEntryEnd(text, DAY, RULES, 1, '2026-10-22');
	assert.equal(ended, '# 업무\n- [ ] 송년회 ~02-30 ~10-22\n# 개인\n', 'a new end, by the end handle or Change dates');
	assert.deepEqual(parse(ended ?? '').map((e) => [e.title, e.end]), [['송년회 ~02-30', '2026-10-22']]);
	const started = takeEntry(text, DAY, RULES, 1, '2026-10-18', [], 6, DAY);
	assert.deepEqual(started?.block.lines, ['- [ ] 송년회 ~02-30 ~10-20'], 'a new start, by the start handle or Change dates');
	const startedText = `# 업무\n${started?.block.lines[0]}\n`;
	assert.deepEqual(parse(startedText, '2026-10-18').map((e) => [e.title, e.end]), [['송년회 ~02-30', DAY]]);
	const back = takeEntry(startedText, '2026-10-18', RULES, 1, DAY, [], 6, DAY);
	assert.deepEqual(back?.block.lines, ['- [ ] 송년회 ~02-30'], 'one day again: only the real end goes');
	assert.equal(setEntryTask(text, DAY, RULES, 1, true), '# 업무\n- [x] 송년회 ~02-30\n# 개인\n', 'checked off');
	assert.match(changeEntryKind(text, DAY, RULES, 1, '개인', [], 6, 2) ?? '', /# 개인\n- \[ \] 송년회 ~02-30\n/, 'another category');
});

test('text that only looks like a short date stays in the title through a move or a new end, before parentheses too', () => {
	for (const line of ['- [ ] Budget ~30-40', '- [ ] 회의 ~13-45 (본사)']) {
		const text = `# 업무\n${line}\n`;
		assert.deepEqual(takeEntry(text, DAY, RULES, 1, '2026-10-22')?.block.lines, [line]);
		const ended = setEntryEnd(text, DAY, RULES, 1, '2026-10-22');
		assert.deepEqual(parse(ended ?? '').map((e) => [e.title, e.end]), [[one(line).title, '2026-10-22']], line);
	}
});

test('a ~02-29 kept as title text stays title text where a move takes it, though a Feb 29 is ahead of the new day', () => {
	// Found fixing g6-final S1: Oct 2026 has no Feb 29 in the year ahead, Mar 2027 has, so the moved line ran a year.
	const text = '# 업무\n- 윤일 파티 ~02-29\n';
	assert.equal(one('- 윤일 파티 ~02-29').title, '윤일 파티 ~02-29');
	const readOn = (line: string | undefined, day: string) => parse(`# 업무\n${line}\n`, day).map((e) => [e.title, e.end]);
	const moved = takeEntry(text, DAY, RULES, 1, '2027-03-01');
	assert.deepEqual(moved?.block.lines, ['- 윤일 파티 ~02-29'], 'a Feb 29 almost a year ahead is no range, so no new end is needed');
	assert.deepEqual(readOn(moved?.block.lines[0], '2027-03-01'), [['윤일 파티 ~02-29', '2027-03-01']]);
	const longer = takeEntry(text, DAY, RULES, 1, '2027-03-01', [], 6, '2027-03-03');
	assert.deepEqual(readOn(longer?.block.lines[0], '2027-03-01'), [['윤일 파티 ~02-29', '2027-03-03']]);
	const paren = takeEntry('# 업무\n- 윤일 파티 ~02-29 (본사)\n', DAY, RULES, 1, '2027-03-01');
	assert.deepEqual(readOn(paren?.block.lines[0], '2027-03-01'), [['윤일 파티 ~02-29 (본사)', '2027-03-01']]);
	const back = takeEntry(`# 업무\n${moved?.block.lines[0]}\n`, '2027-03-01', RULES, 1, DAY);
	assert.deepEqual(back?.block.lines, ['- 윤일 파티 ~02-29'], 'back where it names no day, the written end goes');
});

test('an item that is nothing but a ~ date that is no day is an entry with that title, as it shows', () => {
	// g6-final L2: it was no entry in 0.3.0; it now shows, as the same text after a title does.
	assert.deepEqual(parse('# 업무\n- [ ] ~02-30\n').map((e) => e.title), ['~02-30']);
});

test('~02-29 after the year-end rollover is the next February 29th when that year has one', () => {
	// g6-final L1: Feb 29 was looked for in the start's year, found to be no day, and the token kept as text.
	assert.equal(one('- 윤일 파티 ~02-29', '2027-12-20').end, '2028-02-29');
	assert.equal(one('- 윤일 파티 ~02-29', '2027-12-20').title, '윤일 파티');
	assert.equal(one('- 윤일 파티 ~02-29', '2028-01-10').end, '2028-02-29');
	assert.equal(one('- 윤일 파티 ~02-29', '2026-12-20').title, '윤일 파티 ~02-29', 'Feb 2027 has no 29th');
	assert.equal(one('- 스키 ~01-05', '2027-12-20').end, '2028-01-05');
});

test('parentheses are title text, and a range just before trailing parentheses still counts', () => {
	assert.equal(one('- 점심 (김밥천국)').title, '점심 (김밥천국)');
	assert.deepEqual(one('- [x] 부산 출장 (업무) ~10-23'), { line: 1, title: '부산 출장 (업무)', end: '2026-10-23', kind: '업무', task: 'done', onCalendar: true });
	assert.deepEqual(one('- 부산 출장 ~10-23 (회의)'), { line: 1, title: '부산 출장 (회의)', end: '2026-10-23', kind: '업무', task: null, onCalendar: true });
});

test('nested items are ignored', () => {
	const entries = parse('# 업무\n- [x] 부산 출장 ~10-23\n  - 숙소 예약 완료\n\t- 기차표\n- 치과\n');
	assert.deepEqual(entries.map((e) => [e.line, e.title]), [[1, '부산 출장'], [4, '치과']]);
});

test('empty titles are skipped', () => {
	assert.deepEqual(parse('# 업무\n- \n- [ ]\n- ~10-23\n- 진짜\n').map((e) => e.title), ['진짜']);
});

test('headings and list items in code blocks and frontmatter are ignored', () => {
	const text = '---\ntags: x\n# 업무\n- fm\n---\n# 업무\n```\n# 개인\n- code\n```\n- real\n';
	assert.deepEqual(parse(text).map((e) => [e.line, e.title, e.kind]), [[10, 'real', '업무']]);
});

test('CRLF line endings', () => {
	assert.deepEqual(parse('# 업무\r\n- a\r\n# 개인\r\n- b\r\n').map((e) => [e.title, e.kind]), [
		['a', '업무'],
		['b', '개인'],
	]);
});

test('template H1s in order, without duplicates, code blocks, deeper headings or variables', () => {
	const template = [
		'---',
		'# 앞머리',
		'---',
		'# {{date:YYYY-MM-DD}}',
		'# 업무',
		'- [ ] ',
		'## 회의',
		'# 개인 #',
		'```',
		'# 코드',
		'```',
		'# 업무',
		'#',
		'# Journaling',
		'오늘은…',
	].join('\n');
	assert.deepEqual(templateH1s(template), ['업무', '개인', 'Journaling']);
	assert.deepEqual(templateH1s(''), []);
});

const entry = (title: string, end = DAY) => ({ title, start: DAY, end });

test('append writes an open task after the last top-level item and its nested items', () => {
	const text = '# 업무\n- 치과\n  - 예약됨\n\n# 개인\n텍스트\n';
	assert.equal(append(text, '업무', entry('보고서')), '# 업무\n- 치과\n  - 예약됨\n- [ ] 보고서\n\n# 개인\n텍스트\n');
});

test('append into a section with free text goes below the text', () => {
	assert.equal(
		append('# 업무\n오늘 할 일:\n\n# 개인\n', '업무', entry('a')),
		'# 업무\n오늘 할 일:\n- [ ] a\n\n# 개인\n',
	);
	assert.equal(append('# 업무\n\n# 개인\n', '업무', entry('a')), '# 업무\n- [ ] a\n\n# 개인\n');
});

test('append goes to the chosen H1, even past deeper headings, and not to a later section', () => {
	const text = '# 업무\n- a\n# 개인\n- b\n## 저녁\n- c\n\n# Journaling\n일기\n';
	assert.equal(
		append(text, '개인', entry('d')),
		'# 업무\n- a\n# 개인\n- b\n## 저녁\n- c\n- [ ] d\n\n# Journaling\n일기\n',
	);
});

test('append goes above the To do sub-heading, after the last visible item', () => {
	const text = '# Personal\n- [ ] 18시 기헌이 약속\n  - 강남역\n## To do\n- [ ] 메리츠증권 자소서 작성\n';
	assert.equal(
		append(text, 'Personal', entry('점심')),
		'# Personal\n- [ ] 18시 기헌이 약속\n  - 강남역\n- [ ] 점심\n## To do\n- [ ] 메리츠증권 자소서 작성\n',
	);
	assert.equal(
		append('# Personal\n## to do\n- [ ] a\n## Evening\n- b\n', 'Personal', entry('c')),
		'# Personal\n## to do\n- [ ] a\n## Evening\n- b\n- [ ] c\n',
	);
});

test('append into a section whose items are all under To do goes right after the H1 and its text', () => {
	assert.equal(
		append('# Personal\n## To do\n- [ ] a\n', 'Personal', entry('b')),
		'# Personal\n- [ ] b\n## To do\n- [ ] a\n',
	);
	assert.equal(
		append('# Personal\n메모\n\n## To do\n- [ ] a\n\n# 업무\n', 'Personal', entry('b')),
		'# Personal\n메모\n- [ ] b\n\n## To do\n- [ ] a\n\n# 업무\n',
	);
});

test('an entry appended next to a To do region parses back on the calendar, and the To do item stays off it', () => {
	const base = '# 개인\n## To do\n- [ ] 자소서\n### 나중에\n- [ ] 여권\n';
	const text = append(append(base, '개인', entry('약속')), '개인', entry('출장', '2026-10-23'));
	assert.deepEqual(parse(text).map((e) => [e.title, e.end, e.task, e.onCalendar]), [
		['약속', DAY, 'open', true],
		['출장', '2026-10-23', 'open', true],
		['자소서', DAY, 'open', false],
		['여권', DAY, 'open', false],
	]);
});

test('setEntryEnd changes an entry under To do as well', () => {
	assert.equal(
		setEntryEnd('# 업무\n## To do\n- [ ] 보고서\n', DAY, RULES, 2, '2026-10-22'),
		'# 업무\n## To do\n- [ ] 보고서 ~10-22\n',
	);
});

test('append writes the range', () => {
	assert.equal(append('# 업무\n', '업무', entry('제주 여행', '2026-10-23')), '# 업무\n- [ ] 제주 여행 ~10-23\n');
	assert.equal(
		append('# 업무\n', '업무', { title: '연말', start: '2026-12-30', end: '2027-01-02' }),
		'# 업무\n- [ ] 연말 ~2027-01-02\n',
	);
});

test('append adds the H1 at the end when the note lacks it', () => {
	assert.equal(append('메모\n', '업무', entry('a')), '메모\n\n# 업무\n- [ ] a\n');
	assert.equal(append('메모', '업무', entry('a')), '메모\n\n# 업무\n- [ ] a\n');
	assert.equal(append('', '업무', entry('a')), '# 업무\n- [ ] a\n');
	assert.equal(append('## 업무\n- x\n', '업무', entry('a')), '## 업무\n- x\n\n# 업무\n- [ ] a\n');
	assert.equal(append('메모\r\n', '업무', entry('a')), '메모\r\n\r\n# 업무\r\n- [ ] a\r\n');
});

test('append keeps CRLF inside an existing section', () => {
	assert.equal(append('# 업무\r\n- x\r\n', '업무', entry('a')), '# 업무\r\n- x\r\n- [ ] a\r\n');
});

test('appended entries parse back as open tasks of the chosen kind', () => {
	const entries = [
		{ kind: '업무', title: '부산 출장', start: DAY, end: '2026-10-23' },
		{ kind: '개인', title: '점심 (김밥천국)', start: DAY, end: DAY },
		{ kind: '업무', title: '연말', start: DAY, end: '2027-01-02' },
	];
	for (const base of ['', '# 제목\n', '# 업무\n- [x] 기존\n  - 메모\n\n# 개인\n\n# Journaling\n일기\n']) {
		let text = base;
		for (const { kind, ...e } of entries) text = append(text, kind, e);
		const parsed = parse(text);
		for (const { kind, title, end } of entries) {
			assert.ok(
				parsed.some((p) => p.title === title && p.end === end && p.kind === kind && p.task === 'open'),
				`${title} round-trips from base ${JSON.stringify(base)}:\n${text}`,
			);
		}
	}
});

test('setEntryEnd turns a one-day entry into a 3-day entry', () => {
	const text = '# 업무\n- [ ] 보고서\n- 회의\n';
	assert.equal(setEntryEnd(text, DAY, RULES, 1, '2026-10-22'), '# 업무\n- [ ] 보고서 ~10-22\n- 회의\n');
});

test('setEntryEnd replaces an existing range, in either written form', () => {
	assert.equal(setEntryEnd('# 업무\n- 출장 ~10-23\n', DAY, RULES, 1, '2026-10-25'), '# 업무\n- 출장 ~10-25\n');
	assert.equal(setEntryEnd('# 업무\n- 출장 ~10/23\n', DAY, RULES, 1, '2026-10-21'), '# 업무\n- 출장 ~10/21\n');
	assert.equal(setEntryEnd('# 업무\n- 출장 ~2026-10-23\n', DAY, RULES, 1, '2026-10-21'), '# 업무\n- 출장 ~2026-10-21\n');
});

test('setEntryEnd keeps the form the end date was written in, and adds a year only where the date would be another year\'s', () => {
	const ended = (token: string, end: string, day = '2026-12-21') => setEntryEnd(`# 업무\n- [ ] 출장${token}\n`, day, RULES, 1, end)?.split('\n')[1]?.slice('- [ ] 출장'.length);
	assert.equal(ended(' ~2026-12-24', '2026-12-26'), ' ~2026-12-26', 'a full date stays full');
	assert.equal(ended(' ~2026-12-24', '2027-01-02'), ' ~2027-01-02');
	assert.equal(ended(' ~2027-01-02', '2026-12-26'), ' ~2026-12-26');
	assert.equal(ended(' ~12-24', '2026-12-26'), ' ~12-26', 'a short one stays short');
	assert.equal(ended(' ~12-24', '2027-01-02'), ' ~01-02', 'into the next year too, as it is read so');
	assert.equal(ended(' ~12/24', '2026-12-26'), ' ~12/26');
	assert.equal(ended(' ~1-2', '2027-01-03'), ' ~1-3', 'unpadded');
	assert.equal(ended('~12-24', '2026-12-26'), '~12-26', 'and without the space');
	assert.equal(ended(' ~12-24', '2027-12-22'), ' ~2027-12-22', 'a year on, the short form would be this December');
	assert.equal(ended(' ~12-24', '2026-12-21'), '');
	assert.equal(ended('', '2026-12-26'), ' ~12-26', 'a new end is written short');
});

test('setEntryEnd removes the range when the entry becomes one day', () => {
	assert.equal(setEntryEnd('# 업무\n- [x] 출장 ~10-23\n', DAY, RULES, 1, DAY), '# 업무\n- [x] 출장\n');
	assert.equal(setEntryEnd('# 업무\n- 치과\n', DAY, RULES, 1, DAY), '# 업무\n- 치과\n');
});

test('setEntryEnd keeps the task box and the list marker', () => {
	assert.equal(setEntryEnd('# 업무\n* [/] 보고서\n', DAY, RULES, 1, '2026-10-21'), '# 업무\n* [/] 보고서 ~10-21\n');
});

test('setEntryEnd keeps trailing parentheses in the title', () => {
	assert.equal(setEntryEnd('# 업무\n- 워크숍 (취미)\n', DAY, RULES, 1, '2026-10-21'), '# 업무\n- 워크숍 (취미) ~10-21\n');
	assert.equal(setEntryEnd('# 업무\n- 출장 ~10-23 (회의)\n', DAY, RULES, 1, '2026-10-25'), '# 업무\n- 출장 ~10-25 (회의)\n');
	assert.equal(setEntryEnd('# 업무\n- 출장 ~10-23 (회의)\n', DAY, RULES, 1, DAY), '# 업무\n- 출장 (회의)\n');
});

test('setEntryEnd writes the year when the range crosses into the next year', () => {
	assert.equal(setEntryEnd('# 업무\n- 휴가\n', '2026-12-30', RULES, 1, '2027-01-02'), '# 업무\n- 휴가 ~2027-01-02\n');
});

test('setEntryEnd returns null for a line that is not an entry', () => {
	const text = '# 업무\n- a\n  - nested\n텍스트\n# Journaling\n- b\n```\n- c\n```\n';
	for (const line of [0, 2, 3, 4, 5, 7, 99]) assert.equal(setEntryEnd(text, DAY, RULES, line, '2026-10-21'), null, `line ${line}`);
});

test('setEntryEnd keeps CRLF and every other line byte for byte', () => {
	const text = '# 업무\r\n- a  \r\n- b\n\n# 개인\r\n';
	assert.equal(setEntryEnd(text, DAY, RULES, 1, '2026-10-22'), '# 업무\r\n- a ~10-22  \r\n- b\n\n# 개인\r\n');
});

test('setEntryEnd round-trips through parseSchedule', () => {
	const text = '# 업무\n- [ ] 보고서\n- 출장 ~10-23 (회의)\n# 개인\n- 휴가 ~2026-11-02\n';
	for (const { line, title, task } of parse(text)) {
		for (const end of [DAY, '2026-10-21', '2026-12-31', '2027-01-05']) {
			const next = setEntryEnd(text, DAY, RULES, line, end);
			assert.ok(next !== null);
			const entry = parse(next).find((e) => e.line === line);
			assert.deepEqual(entry && [entry.title, entry.task, entry.end], [title, task, end], `${title} → ${end}`);
		}
	}
});

test('setEntryTask checks and unchecks a task entry, keeping its range and marker', () => {
	assert.equal(setEntryTask('# 업무\n- [ ] 출장 ~10-23\n', DAY, RULES, 1, true), '# 업무\n- [x] 출장 ~10-23\n');
	assert.equal(setEntryTask('# 업무\r\n* [x] 보고서\r\n', DAY, RULES, 1, false), '# 업무\r\n* [ ] 보고서\r\n');
});

test('setEntryTask returns null for a plain item or a line that is not an entry', () => {
	const text = '# 업무\n- 회의\n- [ ] 보고서\n';
	for (const line of [0, 1, 3]) assert.equal(setEntryTask(text, DAY, RULES, line, true), null, `line ${line}`);
});

test('without plainItems only items with a task box are entries', () => {
	const text = '# 업무\n- [ ] 보고서\n- 회의\n- [x] 장보기\n## To do\n- [ ] 자소서\n- 메모\n';
	assert.deepEqual(
		parseSchedule(text, DAY, { ...RULES, plainItems: false }).map((e) => [e.line, e.title, e.onCalendar]),
		[[1, '보고서', true], [3, '장보기', true], [5, '자소서', false]],
	);
});

test('setEntryEnd leaves a plain item alone without plainItems', () => {
	assert.equal(setEntryEnd('# 업무\n- 회의\n', DAY, { ...RULES, plainItems: false }, 1, '2026-10-22'), null);
});

test('takeEntry lifts an entry with its indented lines and moves its range to the new start', () => {
	const text = '# 업무\n- [ ] 출장 ~10-23 (부산)\n  - KTX\n- 회의\n';
	assert.deepEqual(takeEntry(text, DAY, RULES, 1, '2026-10-25'), {
		text: '# 업무\n- 회의\n',
		block: { lines: ['- [ ] 출장 ~10-28 (부산)', '  - KTX'], kind: '업무', onCalendar: true },
	});
	assert.deepEqual(takeEntry('# 업무\n- [x] 보고서\n', DAY, RULES, 1, '2026-12-31')?.block.lines, ['- [x] 보고서']);
	assert.equal(takeEntry(text, DAY, RULES, 2, '2026-10-25'), null);
});

test('takeEntry given an end rewrites the range to run from the new start to that end', () => {
	const text = '# 업무\n- [ ] 출장 ~10-23 (부산)\n  - KTX\n- 회의\n';
	const take = (to: string, end: string) => takeEntry(text, DAY, RULES, 1, to, [], 6, end)?.block.lines;
	assert.deepEqual(take('2026-10-18', '2026-10-23'), ['- [ ] 출장 ~10-23 (부산)', '  - KTX'], 'starts earlier, same end');
	assert.deepEqual(take('2026-10-22', '2026-10-23'), ['- [ ] 출장 ~10-23 (부산)', '  - KTX'], 'starts later, same end');
	assert.deepEqual(take('2026-10-23', '2026-10-23'), ['- [ ] 출장 (부산)', '  - KTX'], 'down to its last day, one day long');
	assert.deepEqual(take('2026-10-19', '2026-10-25'), ['- [ ] 출장 ~10-25 (부산)', '  - KTX'], 'both ends at once');
	assert.equal(take('2026-10-24', '2026-10-23'), undefined, 'an end before the start takes nothing');
	assert.deepEqual(takeEntry('# 업무\n- 회의\n', DAY, RULES, 1, '2026-10-19', [], 6, DAY)?.block.lines, ['- 회의 ~10-20'], 'a one-day entry on the 20th now covers the 19th too');
	// Into the year before: the end is written with its year.
	assert.deepEqual(takeEntry('# 업무\n- 휴가 ~01-03\n', '2027-01-02', RULES, 1, '2026-12-30', [], 6, '2027-01-03')?.block.lines, ['- 휴가 ~01-03'], 'read from Dec 30 it is the next January, so no year is needed');
	// On its own day, a new end is written as `setEntryEnd` writes it.
	assert.equal(takeEntry(text, DAY, RULES, 1, DAY, [], 6, '2026-10-21')?.block.lines[0], '- [ ] 출장 ~10-21 (부산)');
});

test('an entry given a new start parses back on that day with its end kept', () => {
	const taken = takeEntry('# 업무\n- [ ] 회의\n- 출장 ~10-22\n', DAY, RULES, 2, '2026-10-17', [], 6, '2026-10-22');
	assert.ok(taken);
	assert.equal(taken.text, '# 업무\n- [ ] 회의\n');
	assert.deepEqual(parse(putEntry('# 업무\n', taken.block, HIDDEN), '2026-10-17').map((e) => [e.title, e.end]), [['출장', '2026-10-22']]);
});

test('putEntry puts an event after the visible items and a to-do under the To do heading', () => {
	const target = '# 업무\n- 회의\n## To do\n- [ ] 메일\n### Later\n- [ ] 여권\n';
	const event = { lines: ['- [ ] 출장'], kind: '업무', onCalendar: true };
	const todo = { lines: ['- [ ] 자소서', '  - 마감 금요일'], kind: '업무', onCalendar: false };
	assert.equal(putEntry(target, event, HIDDEN), '# 업무\n- 회의\n- [ ] 출장\n## To do\n- [ ] 메일\n### Later\n- [ ] 여권\n');
	assert.equal(
		putEntry(target, todo, HIDDEN),
		'# 업무\n- 회의\n## To do\n- [ ] 메일\n- [ ] 자소서\n  - 마감 금요일\n### Later\n- [ ] 여권\n',
	);
});

test('putEntry adds the To do heading or the kind section when the note lacks it', () => {
	const todo = { lines: ['- [ ] 자소서'], kind: '업무', onCalendar: false };
	assert.equal(putEntry('# 업무\n- 회의\n\n# 개인\n', todo, HIDDEN), '# 업무\n- 회의\n## To do\n- [ ] 자소서\n\n# 개인\n');
	assert.equal(putEntry('# 개인\n- 산책\n', todo, HIDDEN), '# 개인\n- 산책\n\n# 업무\n## To do\n- [ ] 자소서\n');
});

test('a moved entry parses back on its new day with the same length and place', () => {
	const from = '# 업무\n- [ ] 출장 ~10-22\n## To do\n- [ ] 자소서\n';
	const event = takeEntry(from, DAY, RULES, 1, '2026-11-02');
	const todo = takeEntry(from, DAY, RULES, 3, '2026-11-02');
	assert.ok(event && todo);
	const to = putEntry(putEntry('# 업무\n', event.block, HIDDEN), todo.block, HIDDEN);
	assert.deepEqual(parse(to, '2026-11-02').map((e) => [e.title, e.end, e.onCalendar]), [
		['출장', '2026-11-04', true],
		['자소서', '2026-11-02', false],
	]);
});

test('a new to-do goes under the To do sub-heading', () => {
	assert.equal(
		appendScheduleLine('# 개인\n- [ ] 약속\n', '개인', { title: '자소서', start: DAY, end: DAY }, HIDDEN, false),
		'# 개인\n- [ ] 약속\n## To do\n- [ ] 자소서\n',
	);
});

test('changeEntryKind moves an event, with its indented lines and its range as written, to the other category', () => {
	const text = '# 업무\n- [ ] 출장 ~2026-10-22\n  - 기차표\n- [ ] 회의\n\n# 개인\n- [ ] 운동\n';
	const moved = changeEntryKind(text, DAY, RULES, 1, '개인', [], 6, 6);
	assert.equal(moved, '# 업무\n- [ ] 회의\n\n# 개인\n- [ ] 운동\n- [ ] 출장 ~2026-10-22\n  - 기차표\n');
	const back = parse(moved ?? '');
	assert.deepEqual(back.map((e) => [e.title, e.kind, e.end, e.onCalendar]), [['회의', '업무', DAY, true], ['운동', '개인', DAY, true], ['출장', '개인', '2026-10-22', true]]);
});

test('changeEntryKind keeps a to-do a to-do, under the other section\'s sub-heading, and drops the one the calendar wrote', () => {
	const text = '# 업무\n- [ ] 회의\n###### To do\n- [ ] 선물 사기\n\n# 개인\n- [ ] 운동\n';
	const moved = changeEntryKind(text, DAY, RULES, 3, '개인', [], 6, 6);
	assert.equal(moved, '# 업무\n- [ ] 회의\n\n# 개인\n- [ ] 운동\n###### To do\n- [ ] 선물 사기\n');
	assert.deepEqual(parse(moved ?? '').find((e) => e.title === '선물 사기'), { line: 6, title: '선물 사기', end: DAY, kind: '개인', task: 'open', onCalendar: false });
	// The other section's own sub-heading is used, and a note without that section gets one.
	const existing = changeEntryKind('# 업무\n## To do\n- [ ] a\n# 개인\n## To do\n- [ ] b\n', DAY, RULES, 2, '개인', [{ kind: '업무', level: 2, text: 'To do' }], 6, 2);
	assert.equal(existing, '# 업무\n## To do\n# 개인\n## To do\n- [ ] b\n- [ ] a\n');
	assert.equal(changeEntryKind('# 업무\n- [x] 끝난 일\n', DAY, RULES, 1, '개인', [], 6, 6), '# 업무\n\n# 개인\n- [x] 끝난 일\n');
	assert.equal(changeEntryKind('# 업무\n회의 메모\n', DAY, RULES, 1, '개인', [], 6, 6), null, 'not an entry');
});

test('countSubheadings counts the headings below H1 with the to-do sub-heading\'s name, in any case', () => {
	const headings = [{ level: 1, heading: 'To do' }, { level: 2, heading: 'To do' }, { level: 6, heading: 'to do' }, { level: 3, heading: 'Todo' }];
	assert.equal(countSubheadings(headings, 'To do'), 2);
	assert.equal(countSubheadings(headings, ' 할 일 '), 0);
});

test('titleEnd gives the date a title\'s range token names, as its line will be read, before one not after the start is dropped', () => {
	const start = '2026-12-20';
	const cases: [string, { end: string | null; dated: boolean } | null][] = [
		['Trip ~12-22', { end: '2026-12-22', dated: false }],
		['Trip ~01-02', { end: '2027-01-02', dated: false }],
		['Trip ~12-22 (meeting)', { end: '2026-12-22', dated: false }],
		['Trip ~9999-12-31', { end: '9999-12-31', dated: true }],
		['Trip ~0019-12-20', { end: '0019-12-20', dated: true }],
		['Trip ~2026-02-30', { end: null, dated: true }],
		['Trip ~13-45', { end: null, dated: false }],
		['Trip', null],
		['10:00 ~ standup', null],
	];
	for (const [title, expected] of cases) assert.deepEqual(titleEnd(title, start), expected, title);
	assert.equal(parseSchedule(`# 업무\n- Trip ~0019-12-20`, start, RULES)[0]?.end, start, 'a date before the start is no range when read');
});

test('notes dated outside 1970 to 2099, which the dialogs refuse to type, read and edit as before', () => {
	for (const day of ['1965-03-01', '2150-03-01']) {
		const text = '# 업무\n- [ ] 행사 ~03-03\n# 개인\n';
		assert.deepEqual(parse(text, day).map((e) => [e.title, e.end]), [['행사', `${day.slice(0, 4)}-03-03`]], day);
		assert.equal(setEntryTask(text, day, RULES, 1, true), '# 업무\n- [x] 행사 ~03-03\n# 개인\n', day);
		assert.match(changeEntryKind(text, day, RULES, 1, '개인', [], 6, 2) ?? '', /# 개인\n- \[ \] 행사 ~03-03\n/, day);
		const to = `${day.slice(0, 4)}-03-05`;
		assert.deepEqual(takeEntry(text, day, RULES, 1, to)?.block.lines, ['- [ ] 행사 ~03-07'], `${day}: a drag`);
		assert.equal(setEntryEnd(text, day, RULES, 1, `${day.slice(0, 4)}-03-04`), '# 업무\n- [ ] 행사 ~03-04\n# 개인\n', `${day}: an end handle`);
	}
});

test('a short end before the start means next year only for a range across New Year', () => {
	const read = (text: string, day: string) => parse(`# 업무\n${text}\n`, day).map((e) => [e.title, e.end]);
	assert.deepEqual(read('- [ ] 휴가 ~01-02', '2026-12-30'), [['휴가', '2027-01-02']]);
	assert.deepEqual(read('- [ ] 출장 ~03-31', '2026-11-15'), [['출장', '2027-03-31']]);
	assert.deepEqual(read('- [ ] 오타 ~10-20', '2026-10-23'), [['오타 ~10-20', '2026-10-23']], 'a slip stays in the title');
	assert.deepEqual(read('- [ ] 긴 일정 ~2027-10-20', '2026-10-23'), [['긴 일정', '2027-10-20']]);
	assert.deepEqual(titleEnd('오타 ~10-20', '2026-10-23'), { end: null, dated: false });
});

test('x and X are done, and so is - (cancelled); every other mark is open', () => {
	for (const mark of ['x', 'X', '-']) assert.equal(one(`- [${mark}] 과제`).task, 'done', mark);
	for (const mark of [' ', '/', '>', '<', '!', '?', '*', '~', 'a']) assert.equal(one(`- [${mark}] 과제`).task, 'open', JSON.stringify(mark));
});

test('Mark done writes x and Mark not done writes a space, whatever mark the line had', () => {
	for (const mark of [' ', '/', '>']) assert.equal(setEntryTask(`# 업무\n- [${mark}] 과제\n`, DAY, RULES, 1, true), '# 업무\n- [x] 과제\n', mark);
	for (const mark of ['x', 'X', '-']) assert.equal(setEntryTask(`# 업무\n- [${mark}] 과제\n`, DAY, RULES, 1, false), '# 업무\n- [ ] 과제\n', mark);
});

test('a line nobody acts on keeps its mark through a check-off, a move, new dates and a new category', () => {
	const text = '# 업무\n- [/] 진행 중 ~10-22\n- [-] 취소\n- [ ] 열림\n# 개인\n';
	assert.equal(setEntryTask(text, DAY, RULES, 3, true), '# 업무\n- [/] 진행 중 ~10-22\n- [-] 취소\n- [x] 열림\n# 개인\n');
	assert.equal(setEntryEnd(text, DAY, RULES, 1, '2026-10-24'), '# 업무\n- [/] 진행 중 ~10-24\n- [-] 취소\n- [ ] 열림\n# 개인\n');
	const moved = takeEntry(text, DAY, RULES, 1, '2026-10-21');
	assert.ok(moved);
	assert.equal(moved.block.lines[0], '- [/] 진행 중 ~10-23');
	assert.equal(putEntry(moved.text, moved.block, HIDDEN).includes('- [/] 진행 중 ~10-23'), true);
	assert.equal(changeEntryKind(text, DAY, RULES, 2, '개인', [], 6, 2), '# 업무\n- [/] 진행 중 ~10-22\n- [ ] 열림\n# 개인\n- [-] 취소\n');
});
