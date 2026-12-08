import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Workspace, WorkspaceLeaf } from 'obsidian';
import { firstRunOpens, openKeepingFocus } from '../src/deviceState';

test('the calendar opens on the first run on each device, even when data.json synced from another said it was opened', () => {
	assert.equal(firstRunOpens(null, false), true, 'a phone whose vault synced from a desktop');
	assert.equal(firstRunOpens(true, false), false, 'opened here before, then closed by the user');
	assert.equal(firstRunOpens(null, true), false, 'this device already has it in its layout, as after the update');
	assert.equal(firstRunOpens('true', false), true, 'anything else stored counts as never opened');
});

test('the calendar a first run opens is shown beside the note, which keeps the focus', async () => {
	// g5-users L6: after the update the calendar became the active leaf, and the note had to be clicked before typing.
	const note = { id: 'note' } as unknown as WorkspaceLeaf;
	const calendar = { id: 'calendar' } as unknown as WorkspaceLeaf;
	let active: WorkspaceLeaf | null = note;
	const focused: string[] = [];
	const workspace = {
		getMostRecentLeaf: () => active,
		setActiveLeaf: (leaf: WorkspaceLeaf, params?: { focus?: boolean }) => {
			active = leaf;
			if (params?.focus) focused.push((leaf as unknown as { id: string }).id);
		},
	} as unknown as Pick<Workspace, 'getMostRecentLeaf' | 'setActiveLeaf'>;
	await openKeepingFocus(workspace, async () => {
		active = calendar;
	});
	assert.equal(active, note);
	assert.deepEqual(focused, ['note']);
	active = null;
	await openKeepingFocus(workspace, async () => {
		active = calendar;
	});
	assert.equal(active, calendar, 'with nothing open before, the calendar keeps it');
});
