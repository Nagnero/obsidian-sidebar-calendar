import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { liveRegions } from './helpers/liveRegions';
import { FakeDocument, FakeElement } from './helpers/obsidian-mock';
import { announcer } from '../src/ui/announcer';

/** A line in a dialog of its own, what it reads out, and the timers it has waiting in its window. */
function line() {
	const parent = new FakeElement('DIV', new FakeDocument());
	const waiting = new Set<ReturnType<typeof setTimeout>>();
	Object.defineProperty(parent, 'win', {
		value: {
			setTimeout: (fn: () => void, ms: number) => {
				const id = setTimeout(() => {
					waiting.delete(id);
					fn();
				}, ms);
				waiting.add(id);
				return id;
			},
			clearTimeout: (id: ReturnType<typeof setTimeout>) => {
				waiting.delete(id);
				clearTimeout(id);
			},
		},
	});
	const live = announcer(parent as unknown as HTMLElement);
	const region = parent.children[0];
	assert.ok(region);
	const heard = liveRegions(parent);
	/** Lets `ms` pass, a millisecond at a time, and notes what the line came to hold. */
	const wait = (ms: number) => {
		// One tick of `ms` would start a timer set by another it runs from its end, not from when that ran.
		for (let i = 0; i < ms; i++) {
			mock.timers.tick(1);
			heard.check();
		}
	};
	const holds = () => region.children.map((child) => child.text);
	return { live, heard, wait, holds, waiting };
}

/** Runs `fn` with the clock in the test's hands. */
function timed(fn: () => void) {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		fn();
	} finally {
		mock.timers.reset();
	}
}

test('lines read out are emptied from the line a second later, and the emptying is not read out', () => {
	// g6-final re-check 6 AX-dup: kept, they put the preview in the dialog twice for a screen reader reading it through.
	timed(() => {
		const { live, heard, wait, holds } = line();
		live.say(['Mon, Feb 3, 2025 – Sun, Dec 20, 2026', 'The entry moves to the daily note of Mon, Feb 3, 2025, its new first day.']);
		wait(700);
		assert.deepEqual(holds(), ['Mon, Feb 3, 2025 – Sun, Dec 20, 2026', 'The entry moves to the daily note of Mon, Feb 3, 2025, its new first day.']);
		wait(999);
		assert.equal(holds().length, 2, 'held for a second');
		wait(1);
		assert.deepEqual(holds(), []);
		wait(5000);
		assert.deepEqual(heard.said, ['Mon, Feb 3, 2025 – Sun, Dec 20, 2026\nThe entry moves to the daily note of Mon, Feb 3, 2025, its new first day.']);
	});
});

test('the same lines given again once the line is empty are not read out again; others are, and then the first again', () => {
	timed(() => {
		const { live, heard, wait, holds } = line();
		live.say(['Dates go from 1970 to 2099. Check the year.']);
		wait(2000);
		// A digit typed after that leaves the refusal as it was.
		live.say(['Dates go from 1970 to 2099. Check the year.']);
		wait(2000);
		assert.deepEqual([heard.said, holds()], [['Dates go from 1970 to 2099. Check the year.'], []]);
		live.say(['Thu, Dec 24 – Sat, Dec 26']);
		wait(700);
		live.say(['Dates go from 1970 to 2099. Check the year.']);
		wait(2000);
		assert.deepEqual(heard.said, ['Dates go from 1970 to 2099. Check the year.', 'Thu, Dec 24 – Sat, Dec 26', 'Dates go from 1970 to 2099. Check the year.']);
		assert.deepEqual(holds(), []);
	});
});

test('lines read out while the last are still held replace them, and are held their own second', () => {
	timed(() => {
		const { live, heard, wait, holds } = line();
		live.say(['Thu, Dec 24 – Sat, Dec 26']);
		wait(800);
		live.say(['Fri, Dec 25 – Sun, Dec 27']);
		wait(700);
		assert.deepEqual(holds(), ['Fri, Dec 25 – Sun, Dec 27']);
		wait(999);
		assert.deepEqual(holds(), ['Fri, Dec 25 – Sun, Dec 27'], 'the first lines\' second is over, the second\'s not');
		wait(1);
		assert.deepEqual([heard.said, holds()], [['Thu, Dec 24 – Sat, Dec 26', 'Fri, Dec 25 – Sun, Dec 27'], []]);
	});
});

test('stop leaves no timer waiting, whether lines wait to be read out or to be emptied', () => {
	timed(() => {
		const { live, heard, wait, holds, waiting } = line();
		live.say(['Thu, Dec 24 – Sat, Dec 26']);
		assert.equal(waiting.size, 1);
		live.stop();
		assert.equal(waiting.size, 0, 'to be read out');
		live.say(['Fri, Dec 25 – Sun, Dec 27']);
		wait(700);
		assert.deepEqual([heard.said, waiting.size], [['Fri, Dec 25 – Sun, Dec 27'], 1]);
		live.stop();
		assert.equal(waiting.size, 0, 'to be emptied');
		wait(5000);
		assert.deepEqual(holds(), ['Fri, Dec 25 – Sun, Dec 27'], 'nothing ran after stop');
	});
});
