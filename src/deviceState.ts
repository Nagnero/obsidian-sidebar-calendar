import type { Workspace } from 'obsidian';

/**
 * The key, in this vault's storage on this device (`App.saveLocalStorage`), recording that the
 * calendar was opened here once. Not in data.json: that syncs to the user's other devices, each of
 * which has its own layout without the calendar until it is opened there.
 */
export const OPENED_KEY = 'sidebar-calendar-opened';

/**
 * Whether the plugin's first run on a device opens the calendar: not when it ran here before
 * (`stored`), and not when this device's layout already has the calendar, as after an update from a
 * version that kept the flag in data.json.
 */
export function firstRunOpens(stored: unknown, hasView: boolean): boolean {
	return stored !== true && !hasView;
}

/**
 * Runs `open`, which shows the calendar, the first time the plugin runs on this device. On a desktop
 * the calendar goes beside the note, and the focus goes back to the leaf that had it: the cursor
 * stays where the user was about to type. On a phone or tablet (`mobile`) the calendar shows in the
 * right drawer, which closes as soon as a note's leaf is made active again, so it keeps the focus.
 */
export async function openFirstTime(workspace: Pick<Workspace, 'getMostRecentLeaf' | 'setActiveLeaf'>, mobile: boolean, open: () => Promise<void>): Promise<void> {
	if (mobile) return open();
	const before = workspace.getMostRecentLeaf();
	await open();
	if (before) workspace.setActiveLeaf(before, { focus: true });
}
