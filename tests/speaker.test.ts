import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mock, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';

register('./helpers/obsidian-hooks.ts', import.meta.url);
const { FakeDocument, FakeElement, notices } = (await import('obsidian')) as unknown as typeof Mock;
const { Speaker } = await import('../src/ui/speaker');
const { Notice, setNoticeVoice } = await import('../src/ui/Notice');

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
