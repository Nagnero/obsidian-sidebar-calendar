import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	appendScheduleLine,
	editBlocker,
	parseSchedule,
	putEntry,
	setEntryEnd,
	setEntryTask,
	takeEntry,
	templateH1s,
	templateSubheadingLevel,
	templateSubheadings,
} from '../src/data/parseSchedule';

// Notes as other editors and machines write them: BOM, CRLF, odd headings, Unicode forms.

const DAY = '2026-10-20';
const HIDDEN = 'To do';
const RULES = { kinds: ['Work', 'Life'], hiddenSubheading: HIDDEN, plainItems: true };
const NEW = { title: 'new', start: DAY, end: DAY };

const titles = (text: string, rules = RULES) => parseSchedule(text, DAY, rules).map((e) => e.title);
const append = (text: string, kind = 'Work', onCalendar = true) => appendScheduleLine(text, kind, NEW, HIDDEN, onCalendar);
const count = (text: string, part: string) => text.split(part).length - 1;

test('a BOM before the first H1 does not hide it', () => {
	const text = '﻿# Work\n- [ ] a\n';
	assert.deepEqual(titles(text), ['a']);
	assert.deepEqual(templateH1s(text), ['Work']);
});

test('adding to a note with a BOM reuses its first section and keeps the BOM', () => {
	const next = append('﻿# Work\n- [ ] a\n');
	assert.equal(next, '﻿# Work\n- [ ] a\n- [ ] new\n');
});

test('a BOM-only note gets the section right after the BOM, without blank lines', () => {
	assert.equal(append('﻿'), '﻿# Work\n- [ ] new\n');
	assert.equal(append('﻿\r\n'), '﻿# Work\r\n- [ ] new\r\n');
});

test('frontmatter after a BOM is still frontmatter', () => {
	const text = '﻿---\ntags: x\n# Work\n---\n# Life\n- b\n';
	assert.deepEqual(titles(text), ['b']);
	assert.equal(editBlocker(text), null);
});

test('CRLF notes keep CRLF on every write', () => {
	const text = '# Work\r\n- [ ] a\r\n  more\r\n- [ ] b\r\n\r\n# Life\r\n- c\r\n';
	const rules = RULES;
	for (const next of [
		append(text),
		append(text, 'Work', false),
		append(text, 'Other'),
		takeEntry(text, DAY, rules, 1, '2026-10-21')?.text ?? '',
		setEntryEnd(text, DAY, rules, 1, '2026-10-22') ?? '',
		setEntryTask(text, DAY, rules, 1, true) ?? '',
	]) {
		assert.ok(next !== '' && !/[^\r]\n/.test(next), JSON.stringify(next));
	}
	assert.equal(takeEntry(text, DAY, rules, 1, '2026-10-21')?.text, '# Work\r\n- [ ] b\r\n\r\n# Life\r\n- c\r\n');
});

test('a mixed-ending note keeps each line its own break and gives new lines the break before them', () => {
	const text = '# Work\n- [ ] a\r\n- [ ] b\n\n# Life\n- c\n';
	assert.equal(append(text), '# Work\n- [ ] a\r\n- [ ] b\n- [ ] new\n\n# Life\n- c\n');
	assert.equal(takeEntry(text, DAY, RULES, 1, DAY)?.text, '# Work\n- [ ] b\n\n# Life\n- c\n');
	const block = { lines: ['- [ ] moved'], kind: 'Work', onCalendar: true };
	assert.equal(putEntry('# Work\r\n- [ ] a\r\n\n', block, HIDDEN), '# Work\r\n- [ ] a\r\n- [ ] moved\r\n\n');
});

test('appending after a last line without a break adds one in the note\'s style', () => {
	assert.equal(append('# Work\r\n- [ ] a'), '# Work\r\n- [ ] a\r\n- [ ] new');
	assert.equal(append('# Life\r\n- c'), '# Life\r\n- c\r\n\r\n# Work\r\n- [ ] new\r\n');
});

test('taking the last line of a note leaves no dangling break', () => {
	assert.equal(takeEntry('# Work\r\n- [ ] a\r\n- [ ] b', DAY, RULES, 2, DAY)?.text, '# Work\r\n- [ ] a');
});

test('headings with trailing spaces, closing #s, tabs or up to three leading spaces are the same kind', () => {
	for (const heading of ['# Work   ', '# Work ##', '#\tWork\t', '   # Work', '# Work #  ']) {
		const text = `${heading}\n- [ ] a\n`;
		assert.deepEqual(titles(text), ['a'], heading);
		assert.equal(count(append(text), 'Work'), 1, heading);
	}
	assert.deepEqual(titles('    # Work\n- [ ] a\n'), [], 'four spaces is not a heading');
});

test('an empty # ends the section before it', () => {
	assert.deepEqual(titles('# Work\n- a\n#\n- b\n'), ['a']);
	assert.deepEqual(templateH1s('#\n# Work\n'), ['Work']);
});

test('kind matching stays case-sensitive', () => {
	assert.deepEqual(titles('# work\n- a\n'), []);
});

test('a kind in decomposed Unicode matches the composed one, and the entry reports the rule\'s spelling', () => {
	const nfc = '업무';
	const nfd = nfc.normalize('NFD');
	assert.notEqual(nfc, nfd);
	const entries = parseSchedule(`# ${nfd}\n- a\n`, DAY, { ...RULES, kinds: [nfc] });
	assert.deepEqual(entries.map((e) => [e.title, e.kind]), [['a', nfc]]);
	assert.equal(count(appendScheduleLine(`# ${nfd}\n- a\n`, nfc, NEW, HIDDEN), '# '), 1);
});

test('kinds with regex characters, Korean or emoji are matched literally', () => {
	for (const kind of ['C++ (a|b)*', '$1 [x]', '.*', '일정 📅', '^Work$']) {
		const text = `# Other\n- x\n# ${kind}\n- a\n`;
		assert.deepEqual(titles(text, { ...RULES, kinds: [kind] }), ['a'], kind);
		const next = appendScheduleLine(text, kind, NEW, HIDDEN);
		assert.equal(next, `# Other\n- x\n# ${kind}\n- a\n- [ ] new\n`, kind);
	}
});

test('duplicate H1s are all read and writes go to the first', () => {
	const text = '# Work\n- a\n# Life\n- b\n# Work\n- c\n';
	assert.deepEqual(titles(text), ['a', 'b', 'c']);
	assert.equal(append(text), '# Work\n- a\n- [ ] new\n# Life\n- b\n# Work\n- c\n');
});

test('tab- and space-indented lines move with their item', () => {
	const text = '# Work\n- [ ] a\n\tnote\n    more\n- [ ] b\n';
	const taken = takeEntry(text, DAY, RULES, 1, DAY);
	assert.deepEqual(taken?.block.lines, ['- [ ] a', '\tnote', '    more']);
	assert.equal(taken?.text, '# Work\n- [ ] b\n');
});

test('the hidden sub-heading matches in any case, at any level, and ignores spaces around the setting', () => {
	const text = '# Work\n- [ ] a\n### TO DO ###\n- [ ] t\n';
	const entries = parseSchedule(text, DAY, { ...RULES, hiddenSubheading: '  to do ' });
	assert.deepEqual(entries.map((e) => [e.title, e.onCalendar]), [['a', true], ['t', false]]);
	assert.equal(appendScheduleLine(text, 'Work', NEW, ' to do ', false), '# Work\n- [ ] a\n### TO DO ###\n- [ ] t\n- [ ] new\n');
	assert.equal(appendScheduleLine('# Work\n- [ ] a\n', 'Work', NEW, ' To do ', false), '# Work\n- [ ] a\n## To do\n- [ ] new\n');
});

test('editBlocker: unclosed code fence', () => {
	assert.equal(editBlocker('# Life\n```\ncode\n\n# Work\n- [ ] a\n'), 'unclosed-code-block');
	assert.equal(editBlocker('# Life\n~~~~\ncode\n```\n'), 'unclosed-code-block');
	assert.equal(editBlocker('# Life\n```\ncode\n```\n# Work\n'), null);
	assert.equal(editBlocker('# Life\r\n```js\r\ncode\r\n```\r\n'), null);
});

test('editBlocker: unclosed frontmatter, with or without a BOM', () => {
	assert.equal(editBlocker('---\ntags: x\n# Work\n- a\n'), 'unclosed-frontmatter');
	assert.equal(editBlocker('﻿---\r\ntags: x\r\n'), 'unclosed-frontmatter');
	assert.equal(editBlocker('---\ntags: x\n---\n# Work\n'), null);
	assert.equal(editBlocker('# Work\n---\n- a\n'), null, 'a later rule is not frontmatter');
	assert.equal(editBlocker(''), null);
});

test('an unclosed --- on line 1 is read as text, as Obsidian shows it', () => {
	assert.deepEqual(titles('---\n# Work\n- a\n'), ['a']);
});

test('a fence inside frontmatter does not open a code block', () => {
	const text = '---\nx: ```\n---\n# Work\n- a\n';
	assert.equal(editBlocker(text), null);
	assert.deepEqual(titles(text), ['a']);
});

test('fences follow CommonMark: ```inline``` is not a fence, ~~~ is, and a fence closes only on as many of the same mark', () => {
	assert.equal(editBlocker('# Work\n- [ ] a\n```npm test``` failed again\n'), null);
	assert.deepEqual(titles('# Work\n```npm test``` failed\n- [ ] a\n'), ['a']);
	assert.deepEqual(titles('# Work\n~~~\n- [ ] hidden\n~~~\n- [ ] a\n'), ['a']);
	assert.deepEqual(titles('# Work\n   ```js\n- [ ] hidden\n   ```\n- [ ] a\n'), ['a'], 'up to three spaces');
	assert.equal(editBlocker('# Work\n````\n```\n- [ ] hidden\n'), 'unclosed-code-block', 'a shorter fence does not close');
	assert.equal(editBlocker('# Work\n```\n~~~\n- [ ] hidden\n'), 'unclosed-code-block', 'nor does the other mark');
	assert.equal(editBlocker('# Work\n```\ncode\n``` not a close\n'), 'unclosed-code-block', 'nor a fence with text after it');
	assert.deepEqual(titles('# Work\n````\n```\n````\n- [ ] a\n'), ['a'], 'a longer or equal fence does');
});

test('an indented # line inside a list item belongs to the item and does not end the kind section', () => {
	const text = '# Work\n- [ ] A\n  # see notes\n- [ ] B\n';
	assert.deepEqual(titles(text), ['A', 'B']);
	assert.equal(count(append(text), '# Work'), 1);
	// Moving A takes the line with it.
	assert.equal(takeEntry(text, DAY, RULES, 1, DAY)?.text, '# Work\n- [ ] B\n');
	// Outside a list the indent is still a heading, and at column 0 it always is.
	assert.deepEqual(titles('# Work\n- [ ] A\n\nText\n  # Life\n- [ ] B\n'), ['A', 'B']);
	assert.deepEqual(titles('# Work\n- [ ] A\n# Other\n- [ ] B\n'), ['A']);
	assert.deepEqual(templateH1s('# Work\n- item\n  # not a kind\n'), ['Work']);
});

test('template headings are composed (NFC), so a template a Mac wrote gives the same kinds', () => {
	assert.deepEqual(templateH1s(`# ${'업무'.normalize('NFD')}\n`), ['업무']);
});

test('a to-do in a kind without the sub-heading gets one at the chosen level', () => {
	const todo = { lines: ['- [ ] t'], kind: 'Work', onCalendar: false };
	assert.equal(putEntry('# Work\n- [ ] a\n\n# Life\n', todo, HIDDEN, 6), `# Work\n- [ ] a\n###### ${HIDDEN}\n- [ ] t\n\n# Life\n`);
	assert.equal(putEntry('# Work\n', todo, HIDDEN), `# Work\n## ${HIDDEN}\n- [ ] t\n`);
	// An existing sub-heading is used whatever its level.
	assert.equal(putEntry(`# Work\n### ${HIDDEN}\n`, todo, HIDDEN, 6), `# Work\n### ${HIDDEN}\n- [ ] t\n`);
});

test('taking the last to-do takes its sub-heading too, and only then', () => {
	const one = `# Work\n- [ ] a\n###### ${HIDDEN}\n- [ ] t\n\n# Life\n`;
	assert.equal(takeEntry(one, DAY, RULES, 3, '2026-10-21')?.text, '# Work\n- [ ] a\n\n# Life\n');
	const two = `# Work\n###### ${HIDDEN}\n- [ ] t\n- [ ] u\n`;
	assert.equal(takeEntry(two, DAY, RULES, 2, '2026-10-21')?.text, `# Work\n###### ${HIDDEN}\n- [ ] u\n`);
	const notes = `# Work\n###### ${HIDDEN}\n- [ ] t\nremember this\n`;
	assert.equal(takeEntry(notes, DAY, RULES, 2, '2026-10-21')?.text, `# Work\n###### ${HIDDEN}\nremember this\n`);
	const last = `# Work\r\n###### ${HIDDEN}\r\n- [ ] t`;
	assert.equal(takeEntry(last, DAY, RULES, 2, '2026-10-21')?.text, '# Work');
	// An event's heading stays: only the hidden sub-heading is the calendar's to write and remove.
	assert.equal(takeEntry('# Work\n## Later\n- [ ] a\n', DAY, RULES, 2, '2026-10-21')?.text, '# Work\n## Later\n');
});

test('a to-do sub-heading keeps its region while a deeper heading or anything else is left in it', () => {
	const rules = { ...RULES, plainItems: false };
	const kinds = (text: string) => parseSchedule(text, DAY, rules).map((e) => `${e.title}:${e.onCalendar ? 'event' : 'todo'}`);
	const nested = `# Work\n## ${HIDDEN}\n- [ ] t\n### Later\n- [ ] u\n- plain\n`;
	const taken = takeEntry(nested, DAY, rules, 2, '2026-10-21', [], 2)?.text ?? '';
	assert.equal(taken, `# Work\n## ${HIDDEN}\n### Later\n- [ ] u\n- plain\n`);
	assert.deepEqual(kinds(taken), ['u:todo'], 'the to-dos under the deeper heading stay to-dos');
	// An empty deeper heading is still something in the region.
	assert.equal(takeEntry(`# Work\n## ${HIDDEN}\n- [ ] t\n### Later\n`, DAY, rules, 2, DAY, [], 2)?.text, `# Work\n## ${HIDDEN}\n### Later\n`);
	// A heading of the same level ends the region, so what is under it does not keep the sub-heading.
	assert.equal(takeEntry(`# Work\n## ${HIDDEN}\n- [ ] t\n\n## Log\nnotes\n`, DAY, rules, 2, DAY, [], 2)?.text, '# Work\n\n## Log\nnotes\n');
});

test('a to-do sub-heading at another level than the calendar writes is the user\'s, and stays when its last to-do moves away', () => {
	// README's own example: `## To do` written by hand under `# Work`, with the setting at `######`.
	const note = `# Work\n- [ ] Gym\n## ${HIDDEN}\n- [ ] Buy milk\n`;
	assert.equal(takeEntry(note, DAY, RULES, 3, '2026-10-21', [], 6)?.text, `# Work\n- [ ] Gym\n## ${HIDDEN}\n`);
	// The default level is the setting's default, `######`.
	assert.equal(takeEntry(note, DAY, RULES, 3, '2026-10-21')?.text, `# Work\n- [ ] Gym\n## ${HIDDEN}\n`);
	// With the setting at `##`, the same heading is one the calendar could have written, so it goes.
	assert.equal(takeEntry(note, DAY, RULES, 3, '2026-10-21', [], 2)?.text, '# Work\n- [ ] Gym\n');
});

test('template sub-headings are read per H1, outside code blocks', () => {
	const template = `# Work\n## ${HIDDEN}\n\`\`\`\n### Not\n\`\`\`\n## Log\n# ${'개인'.normalize('NFD')}\n### ${HIDDEN}\n`;
	const subheadings = templateSubheadings(template);
	assert.deepEqual(subheadings, [
		{ kind: 'Work', level: 2, text: HIDDEN },
		{ kind: 'Work', level: 2, text: 'Log' },
		{ kind: '개인', level: 3, text: HIDDEN },
	]);
	assert.equal(templateSubheadingLevel(subheadings, 'Work', ' to DO '), 2);
	assert.equal(templateSubheadingLevel(subheadings, '개인', HIDDEN), 3);
	assert.equal(templateSubheadingLevel(subheadings, 'Life', HIDDEN), null);
	assert.equal(templateSubheadingLevel(subheadings, 'Work', 'Later'), null);
});

test('a to-do sub-heading the template has under that category stays when its last to-do moves away', () => {
	const template = templateSubheadings(`# Work\n## ${HIDDEN}\n## Log\n# Life\n`);
	const note = `# Work\n- [ ] Meeting\n## ${HIDDEN}\n- [ ] Call Bob\n## Log\nsome notes\n# Life\n###### ${HIDDEN}\n- [ ] gym\n`;
	const moved = takeEntry(note, DAY, RULES, 3, '2026-10-21', template)?.text ?? '';
	assert.equal(moved, `# Work\n- [ ] Meeting\n## ${HIDDEN}\n## Log\nsome notes\n# Life\n###### ${HIDDEN}\n- [ ] gym\n`);
	// The next to-do goes back under it, before the log.
	const added = appendScheduleLine(moved, 'Work', { title: 'Buy milk', start: DAY, end: DAY }, HIDDEN, false, 6);
	assert.equal(added, `# Work\n- [ ] Meeting\n## ${HIDDEN}\n- [ ] Buy milk\n## Log\nsome notes\n# Life\n###### ${HIDDEN}\n- [ ] gym\n`);
	// The template has no sub-heading under Life, so the one the calendar wrote there goes.
	assert.equal(takeEntry(moved, DAY, RULES, 7, '2026-10-21', template)?.text, `# Work\n- [ ] Meeting\n## ${HIDDEN}\n## Log\nsome notes\n# Life\n`);
});

test('a note without the to-do sub-heading gets it at the template\'s level for that category', () => {
	const template = templateSubheadings(`# Work\n### ${HIDDEN}\n`);
	const level = templateSubheadingLevel(template, 'Work', HIDDEN) ?? 6;
	assert.equal(appendScheduleLine('# Work\n- [ ] a\n', 'Work', NEW, HIDDEN, false, level), `# Work\n- [ ] a\n### ${HIDDEN}\n- [ ] new\n`);
});
