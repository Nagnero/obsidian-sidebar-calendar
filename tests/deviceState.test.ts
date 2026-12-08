import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Workspace, WorkspaceLeaf } from 'obsidian';
import { firstRunOpens, openFirstTime } from '../src/deviceState';

test('the calendar opens on the first run on each device, even when data.json synced from another said it was opened', () => {
	assert.equal(firstRunOpens(null, false), true, 'a phone whose vault synced from a desktop');
	assert.equal(firstRunOpens(true, false), false, 'opened here before, then closed by the user');
	assert.equal(firstRunOpens(null, true), false, 'this device already has it in its layout, as after the update');
	assert.equal(firstRunOpens('true', false), true, 'anything else stored counts as never opened');
});

/** A workspace whose active leaf is `active`, recording the leaves given the focus. */
function workspaceWith(first: WorkspaceLeaf | null) {
	const state = { active: first, focused: [] as string[] };
	const workspace = {
		getMostRecentLeaf: () => state.active,
		setActiveLeaf: (leaf: WorkspaceLeaf, params?: { focus?: boolean }) => {
			state.active = leaf;
			if (params?.focus) state.focused.push((leaf as unknown as { id: string }).id);
		},
	} as unknown as Pick<Workspace, 'getMostRecentLeaf' | 'setActiveLeaf'>;
	return { workspace, state };
}

const note = { id: 'note' } as unknown as WorkspaceLeaf;
const calendar = { id: 'calendar' } as unknown as WorkspaceLeaf;

test('on a desktop the calendar a first run opens is shown beside the note, which keeps the focus', async () => {
	// g5-users L6: after the update the calendar became the active leaf, and the note had to be clicked before typing.
	const { workspace, state } = workspaceWith(note);
	await openFirstTime(workspace, false, async () => {
		state.active = calendar;
	});
	assert.equal(state.active, note);
	assert.deepEqual(state.focused, ['note']);
	const empty = workspaceWith(null);
	await openFirstTime(empty.workspace, false, async () => {
		empty.state.active = calendar;
	});
	assert.equal(empty.state.active, calendar, 'with nothing open before, the calendar keeps it');
});

test('on a phone or tablet the calendar a first run opens stays shown: the note is not made active again', async () => {
	// g6-final B1: making the note active again closed the drawer the calendar had just opened in.
	const { workspace, state } = workspaceWith(note);
	let opened = false;
	await openFirstTime(workspace, true, async () => {
		opened = true;
		state.active = calendar;
	});
	assert.equal(opened, true);
	assert.equal(state.active, calendar);
	assert.deepEqual(state.focused, []);
});
