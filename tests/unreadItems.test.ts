import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScheduleRules, unreadItems } from '../src/data/parseSchedule';

const BOXES: ScheduleRules = { kinds: ['Work', 'Home'], hiddenSubheading: 'To do', plainItems: false };
const PLAIN: ScheduleRules = { ...BOXES, plainItems: true };

test('an item without a checkbox in a category is told of while those are not read', () => {
	const text = '# Work\n- Dentist 3pm\n';
	assert.equal(unreadItems(text, BOXES), 'plain');
	assert.equal(unreadItems(text, PLAIN), null);
	assert.equal(unreadItems('# Work\n## Morning\n* Dentist\n', BOXES), 'plain', 'under a deeper heading too');
	assert.equal(unreadItems('# Work\n- [ ] read\n', BOXES), null);
});

test('items above every top-level heading are told of, with or without a checkbox', () => {
	for (const rules of [BOXES, PLAIN]) {
		assert.equal(unreadItems('## Morning\n- [ ] Run\n## Work\n- call Bo\n', rules), 'outside');
		assert.equal(unreadItems('\uFEFF- call Bo\r\n\r\n# Work\r\n', rules), 'outside');
	}
	assert.equal(unreadItems('- a\n# Work\n- b\n', BOXES), 'plain', 'the one a setting shows comes first');
	assert.equal(unreadItems('- a\n# Work\n- b\n', PLAIN), 'outside');
});

test('what is left out on purpose is not told of', () => {
	assert.equal(unreadItems('# Journal\n- slept well\n- [ ] x\n', BOXES), null, 'under a heading that is no category, or one turned off');
	assert.equal(unreadItems('# Work\n## To do\n- a plain note\n', BOXES), null, 'under the to-do sub-heading the setting shows none');
	assert.equal(unreadItems('# Work\n\n# Home\n', BOXES), null, 'the template as it is');
	assert.equal(unreadItems('Some text.\n', BOXES), null);
});

test('only top-level bullets with words count: not lines of an entry, quotes, numbers, code, frontmatter or empty bullets', () => {
	for (const text of [
		'# Work\n- [ ] Trip\n  - pack\n\t- passport\n    more\n',
		'> - quoted\n> - [ ] quoted\n',
		'1. first\n2) second\n',
		'```\n- in code\n```\n',
		'~~~\n- in code\n\n- to the end\n',
		'---\ntags:\n- a\n- b\n---\n# Work\n',
		'---\ntags:\n- still being typed\n',
		'- \n- [ ] \n-\n---\n',
	]) assert.equal(unreadItems(text, BOXES), null, JSON.stringify(text));
});

test('items under a heading that is a category but for letter case or spaces are told of; those under any other are not', () => {
	assert.deepEqual(unreadItems('# work\n- [ ] Run\n', BOXES), { heading: 'work', kind: 'Work' });
	assert.deepEqual(unreadItems('- a\n# WO RK\n- Run\n', BOXES), { heading: 'WO RK', kind: 'Work' }, 'before those outside a heading');
	assert.deepEqual(unreadItems('# 업 무\n- [ ] 회의\n', { ...BOXES, kinds: ['업무'] }), { heading: '업 무', kind: '업무' });
	assert.equal(unreadItems('# work\n\ntext\n', BOXES), null, 'nothing there to miss');
	assert.equal(unreadItems('# Working\n- [ ] Run\n', BOXES), null);
	assert.equal(unreadItems('# work\n- [ ] a\n# Work\n- b\n', BOXES), 'plain');
	assert.equal(unreadItems('# work\n- [ ] a\n', { ...BOXES, kinds: ['Work', 'work'] }), null, 'a category of its own');
});
