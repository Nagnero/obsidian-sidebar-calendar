import type { FakeElement } from './obsidian-mock';

/** The text of `el` and of the elements within it, a line for each that holds some. */
function textOf(el: FakeElement): string {
	return [el.text, ...el.children.map(textOf)].filter((text) => text !== '').join('\n');
}

/**
 * What the live regions within `root` give a screen reader to read out: each text one of them comes
 * to hold, when not empty, as seen by `check` after each step a test takes. A region taken out of
 * `root`, as a closed dialog's are, is still followed, so a text given to it after is heard too.
 */
export function liveRegions(root: FakeElement) {
	const last = new Map<FakeElement, string>();
	const said: string[] = [];
	const live = () => root.querySelectorAll().filter((el) => el.attrs['aria-live'] !== undefined && el.attrs['aria-live'] !== 'off');
	for (const el of live()) last.set(el, textOf(el));
	return {
		said,
		check() {
			for (const el of new Set([...last.keys(), ...live()])) {
				const text = textOf(el);
				if (text !== (last.get(el) ?? '') && text !== '') said.push(text);
				last.set(el, text);
			}
		},
		/** The regions within `root` now. */
		regions: live,
	};
}
