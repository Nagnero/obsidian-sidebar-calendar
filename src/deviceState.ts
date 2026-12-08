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
 * Runs `open`, which shows the calendar, and gives the focus back to the leaf that had it. The
 * calendar a first run opens at startup goes beside the note: the cursor stays where the user was
 * about to type.
 */
export async function openKeepingFocus(workspace: Pick<Workspace, 'getMostRecentLeaf' | 'setActiveLeaf'>, open: () => Promise<void>): Promise<void> {
	const before = workspace.getMostRecentLeaf();
	await open();
	if (before) workspace.setActiveLeaf(before, { focus: true });
}
