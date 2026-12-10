import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BarTitles } from '../src/ui/barTitles';

/** Each character 10 wide, a space 4. */
const measureText = (text: string) => ({ width: [...text].reduce((sum, c) => sum + (c === ' ' ? 4 : 10), 0) });

interface Title {
	text: string;
	writes: number;
	flowing: boolean;
}

/**
 * A grid of titled bars: `[entry, gridColumn, width]` per segment in the order drawn, `width` the
 * title's laid-out width (2 px of it padding; 0 for a hidden week).
 */
function grid(segments: [string, string, number][], titles: Record<string, string>) {
	const doc = { createElement: () => ({ getContext: () => ({ font: '', letterSpacing: '', measureText }) }) };
	const style = { fontStyle: 'normal', fontWeight: '400', fontSize: '11px', fontFamily: 'Inter', letterSpacing: 'normal', paddingLeft: '1px', paddingRight: '1px' };
	const state: Title[] = [];
	const els = segments.map(([id, gridColumn, width]) => {
		const title: Title = { text: titles[id] ?? '', writes: 0, flowing: false };
		state.push(title);
		return {
			parentElement: { dataset: { event: id }, style: { gridColumn }, hasClass: () => false },
			getText: () => title.text,
			setText: (text: string) => {
				title.text = text;
				title.writes++;
			},
			toggleClass: (_: string, on: boolean) => (title.flowing = on),
			getBoundingClientRect: () => ({ width }),
			win: { getComputedStyle: () => style },
			doc,
		};
	});
	const weeksEl = { querySelectorAll: () => els, getBoundingClientRect: () => ({ width: 300 }) } as unknown as HTMLElement;
	return { weeksEl, state };
}

test('a title runs on over its entry’s segments in the order drawn; a one-segment title is left whole', () => {
	const titles = { trip: 'Team offsite review', dentist: 'Dentist appointment' };
	const { weeksEl, state } = grid([['trip', '5 / 8', 133], ['dentist', '7 / 8', 40], ['trip', '1 / 3', 100]], titles);
	new BarTitles().fit(weeksEl);
	assert.deepEqual(state.map((t) => [t.text, t.flowing]), [['Team offsite', true], ['Dentist appointment', false], ['review', false]]);
});

test('a week not laid out gives no room, and the first segment shown starts the title', () => {
	const { weeksEl, state } = grid([['trip', '1 / 8', 0], ['trip', '1 / 3', 133], ['trip', '1 / 4', 100]], { trip: 'Team offsite review' });
	new BarTitles().fit(weeksEl);
	assert.deepEqual(state.map((t) => t.text), ['Team offsite review', 'Team offsite', 'review']);
});

test('drawn again at the same width, the titles are split before layout and the fit after it changes nothing', () => {
	const titles = { trip: 'Team offsite review' };
	const titlesFit = new BarTitles();
	titlesFit.fit(grid([['trip', '5 / 8', 133], ['trip', '1 / 3', 100]], titles).weeksEl);
	const again = grid([['trip', '5 / 8', 133], ['trip', '1 / 3', 100]], titles);
	titlesFit.prefill(again.weeksEl);
	assert.deepEqual(again.state.map((t) => [t.text, t.writes]), [['Team offsite', 1], ['review', 1]]);
	titlesFit.fit(again.weeksEl);
	assert.deepEqual(again.state.map((t) => t.writes), [1, 1], 'nothing written after layout');
	// A bar of a shape not measured yet is left to the fit.
	const other = grid([['trip', '4 / 8', 170], ['trip', '1 / 3', 100]], titles);
	titlesFit.prefill(other.weeksEl);
	assert.deepEqual(other.state.map((t) => t.writes), [0, 0]);
});

test('a word too short to cut that no later segment holds keeps the usual ellipsis in its own segment', () => {
	// Rooms of 40: four characters. "Family" fits in neither and is too short to cut.
	const { weeksEl, state } = grid([['dinner', '7 / 8', 43], ['dinner', '1 / 2', 43]], { dinner: 'Family dinner' });
	new BarTitles().fit(weeksEl);
	assert.deepEqual(state.map((t) => [t.text, t.flowing]), [['Family', false], ['dinner', false]]);
	// Wider, the first segment holds "Family" and runs on into the next, with no ellipsis.
	const wide = grid([['dinner', '6 / 8', 83], ['dinner', '1 / 2', 43]], { dinner: 'Family dinner' });
	new BarTitles().fit(wide.weeksEl);
	assert.deepEqual(wide.state.map((t) => [t.text, t.flowing]), [['Family', true], ['dinner', false]]);
});
