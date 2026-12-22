import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mock, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';

register('./helpers/obsidian-hooks.ts', import.meta.url);
const { durations, FakeDocument, FakeElement, Notice: ObsidianNotice, notices } = (await import('obsidian')) as unknown as typeof Mock;
const { Speaker } = await import('../src/ui/speaker');
const { closeLasting, LastingNotice, lastingCount, Notice, setNoticeVoice } = await import('../src/ui/Notice');

/** A window with a body, in use; `heard` is every text that came into its region, with its language. */
function openWindow() {
	const doc = new FakeDocument();
	const body = new FakeElement('BODY', doc);
	Object.assign(doc, { body });
	Object.assign(globalThis, { window: { activeDocument: doc, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout } });
	const heard: string[] = [];
	const watch = setInterval(() => {
		for (const region of body.children) {
			const now = region.text === '' ? '' : `${region.attrs.lang}: ${region.text}`;
			if (now !== '' && now !== heard[heard.length - 1]) heard.push(now);
		}
	}, 50);
	return { body, heard, close: () => clearInterval(watch) };
}

test('texts are read one at a time, and those that came meanwhile together, in order', () => {
	mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
	const { body, heard, close } = openWindow();
	const speaker = new Speaker(() => 'ko');
	speaker.prepare();
	assert.equal(body.children.length, 1, 'the region is there before its first text');
	assert.equal(body.children[0]?.attrs['aria-live'], 'polite');
	speaker.say('one');
	speaker.say('two');
	speaker.say('three');
	for (let i = 0; i < 300; i++) mock.timers.tick(50);
	assert.deepEqual(heard, ['ko: one', 'ko: two three']);
	assert.equal(body.children[0]?.text, '', 'the region is emptied');
	speaker.stop();
	assert.equal(body.children.length, 0);
	close();
	mock.timers.reset();
});

test('a month passed on the way is not read, and never drops another text', () => {
	mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
	const { heard, close } = openWindow();
	const speaker = new Speaker(() => 'en');
	speaker.say('January', 'shown');
	mock.timers.tick(100);
	speaker.say('February', 'shown');
	mock.timers.tick(1000);
	speaker.say('March', 'shown');
	speaker.say('Moved "a".');
	speaker.say('April', 'shown');
	for (let i = 0; i < 400; i++) mock.timers.tick(50);
	assert.deepEqual(heard, ['en: February', 'en: Moved "a".', 'en: April']);
	close();
	mock.timers.reset();
});

test('every notice is read out while the plugin is loaded, one with a button by its words alone', () => {
	const said: string[] = [];
	setNoticeVoice({ lang: () => 'en', say: (text) => said.push(text) });
	new Notice('Could not move "a"');
	new Notice({ textContent: 'Deleted "a"Undo' } as DocumentFragment, 20000, 'Deleted "a"');
	setNoticeVoice(null);
	new Notice('after');
	assert.deepEqual(said, ['Could not move "a"', 'Deleted "a"']);
	assert.equal(notices.length, 3, 'each is shown as before');
});

test('a refusal stays until it is clicked, and said again takes the place of the one before', () => {
	const from = notices.length;
	const hidden: string[] = [];
	const hide = Object.getOwnPropertyDescriptor(ObsidianNotice.prototype, 'hide');
	ObsidianNotice.prototype.hide = function () {
		hidden.push('hidden');
	};
	new LastingNotice('Could not move "a"');
	new LastingNotice('Could not move "b"');
	assert.deepEqual(hidden, []);
	new LastingNotice('Could not move "a"');
	assert.deepEqual(hidden, ['hidden']);
	assert.deepEqual(notices.slice(from).length, 3);
	assert.deepEqual(durations.slice(-3), [0, 0, 0]);
	if (hide) Object.defineProperty(ObsidianNotice.prototype, 'hide', hide);
});

test('lasting notices are closed together, at most three stay, and one clicked away no longer counts', () => {
	closeLasting();
	assert.equal(lastingCount(), 0);
	const hidden: object[] = [];
	const hide = Object.getOwnPropertyDescriptor(ObsidianNotice.prototype, 'hide');
	ObsidianNotice.prototype.hide = function () {
		hidden.push(this);
	};
	const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((text) => new LastingNotice(text));
	assert.deepEqual(hidden, [a], 'the fourth hides the oldest');
	assert.equal(lastingCount(), 3);
	b?.hide();
	assert.equal(lastingCount(), 2);
	const e = new LastingNotice('e');
	assert.deepEqual(hidden, [a, b], 'the clicked one left room');
	new Notice('Moved "a".');
	closeLasting();
	assert.deepEqual(hidden, [a, b, c, d, e], 'one that fades is left alone');
	assert.equal(lastingCount(), 0);
	if (hide) Object.defineProperty(ObsidianNotice.prototype, 'hide', hide);
});

/** Runs `act` with a speaker, letting the time in ms it returns or waits for pass, and gives what was heard. */
function listenTo(act: (speaker: InstanceType<typeof Speaker>, wait: (ms: number) => void) => void): string[] {
	mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
	const { heard, close } = openWindow();
	const wait = (ms: number) => {
		for (let i = 0; i < ms / 50; i++) mock.timers.tick(50);
	};
	const speaker = new Speaker(() => 'en');
	act(speaker, wait);
	wait(60000);
	close();
	mock.timers.reset();
	return heard.map((text) => text.replace('en: ', ''));
}

test('of a to-do ticked and unticked quickly, only the first and the last state are read', () => {
	const heard = listenTo((speaker, wait) => {
		for (let i = 0; i < 6; i++) {
			speaker.say(i % 2 === 0 ? 'done' : 'not done', 'tick:a');
			wait(700);
		}
	});
	assert.deepEqual(heard, ['done', 'not done']);
});

test('a state that waits is replaced, or dropped once it is over; those of other things stay', () => {
	const heard = listenTo((speaker) => {
		speaker.say('Copied.');
		speaker.say('Deleted a', 'place:a');
		speaker.say('Undo is off', 'undo:1');
		speaker.say('Deleted b', 'place:b');
		speaker.say('Restored a', 'place:a');
		speaker.drop('undo:1');
	});
	assert.deepEqual(heard, ['Copied.', 'Deleted b', 'Restored a']);
});

test('a refusal is read before what only confirms, and loses none of it that was not read yet', () => {
	const heard = listenTo((speaker, wait) => {
		speaker.say('Moved a');
		wait(500);
		speaker.say('Moved b');
		speaker.say('Could not move c', null, true);
		speaker.say('Could not move d', null, true);
		speaker.say('Could not move d', null, true);
	});
	assert.deepEqual(heard, ['Moved a', 'Could not move c', 'Could not move d', 'Moved b']);
	assert.deepEqual(listenTo((speaker) => {
		speaker.say('Moved a');
		speaker.say('Could not move c', null, true);
	}), ['Could not move c', 'Moved a']);
});

test('a window that closes is let go of, and one opened later gets a region of its own', () => {
	mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
	const speaker = new Speaker(() => 'en');
	const regions = () => (speaker as unknown as { regions: { doc: unknown }[] }).regions;
	const main = openWindow();
	speaker.say('one');
	const popout = openWindow();
	speaker.say('two');
	for (let i = 0; i < 200; i++) mock.timers.tick(50);
	assert.equal(regions().length, 2);
	const closing = popout.body.doc as unknown as Document;
	speaker.leave(closing);
	assert.deepEqual(regions().map((region) => region.doc === closing), [false]);
	speaker.stop();
	assert.equal(main.body.children.length, 0);
	main.close();
	popout.close();
	mock.timers.reset();
});
