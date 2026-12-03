import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertEditable, createEditQueue } from '../src/data/editQueue';

test('edits run one after another, and a failed one is reported without stopping the next', async () => {
	const errors: string[] = [];
	const queue = createEditQueue((failure, err) => errors.push(`${failure}: ${(err as Error).message}`));
	const order: string[] = [];
	const slow = queue('first', async () => {
		await new Promise((resolve) => setTimeout(resolve, 5));
		order.push('first');
	});
	const failing = queue('Could not add "Lunch"', async () => {
		order.push('second');
		throw new Error('EPERM');
	});
	const third = queue('third', async () => {
		order.push('third');
	});
	await Promise.all([slow, failing, third]);
	assert.deepEqual(order, ['first', 'second', 'third']);
	assert.deepEqual(errors, ['Could not add "Lunch": EPERM']);
});

test('a queued edit never rejects, so fire-and-forget callers leave no unhandled rejection', async () => {
	const queue = createEditQueue(() => {});
	await assert.doesNotReject(queue('x', async () => {
		throw new Error('boom');
	}));
});

test('assertEditable refuses a note with an unclosed code block or frontmatter', () => {
	assert.equal(assertEditable('a.md', '# Work\n- [ ] a\n'), '# Work\n- [ ] a\n');
	assert.throws(() => assertEditable('Daily/a.md', '# Work\n```\ncode\n'), /Daily\/a\.md has an unclosed code block/);
	assert.throws(() => assertEditable('a.md', '---\ntags: x\n# Work\n'), /unclosed frontmatter/);
});
