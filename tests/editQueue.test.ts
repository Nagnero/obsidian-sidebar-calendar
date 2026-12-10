import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertEditable, createEditQueue } from '../src/data/editQueue';
import { errorText, MESSAGE_STRINGS } from '../src/i18n';

test('edits run one after another, and a failed one is reported without stopping the next', async () => {
	const errors: string[] = [];
	const m = MESSAGE_STRINGS.en;
	const queue = createEditQueue((failure, err) => errors.push(m.failed(failure(m), errorText(err, m))));
	const order: string[] = [];
	const slow = queue(() => 'first', async () => {
		await new Promise((resolve) => setTimeout(resolve, 5));
		order.push('first');
	});
	const failing = queue((t) => t.couldNotAdd('Lunch'), async () => {
		order.push('second');
		throw new Error('EPERM');
	});
	const third = queue(() => 'third', async () => {
		order.push('third');
	});
	await Promise.all([slow, failing, third]);
	assert.deepEqual(order, ['first', 'second', 'third']);
	assert.deepEqual(errors, ['Could not add "Lunch": EPERM']);
});

test('a queued edit never rejects, so fire-and-forget callers leave no unhandled rejection', async () => {
	const queue = createEditQueue(() => {});
	await assert.doesNotReject(queue(() => 'x', async () => {
		throw new Error('boom');
	}));
});

test('assertEditable refuses a note with an unclosed code block or frontmatter', () => {
	assert.equal(assertEditable('a.md', '# Work\n- [ ] a\n'), '# Work\n- [ ] a\n');
	assert.throws(() => assertEditable('Daily/a.md', '# Work\n```\ncode\n'), /Daily\/a\.md has an unclosed code block/);
	assert.throws(() => assertEditable('a.md', '---\ntags: x\n# Work\n'), /unclosed frontmatter/);
});

test('a failure and its reason are said in the language set when the notice shows', async () => {
	const notices: string[] = [];
	let m = MESSAGE_STRINGS.en;
	const queue = createEditQueue((failure, err) => notices.push(m.failed(failure(m), errorText(err, m))));
	m = MESSAGE_STRINGS.ko;
	await queue((t) => t.couldNotMove('점심'), async () => {
		assertEditable('Daily/a.md', '# 업무\n```\n');
	});
	assert.deepEqual(notices, ['"점심" 항목을 옮기지 못했습니다: Daily/a.md에 닫히지 않은 코드 블록(```)이 있습니다. 닫은 뒤 다시 시도하세요']);
});
