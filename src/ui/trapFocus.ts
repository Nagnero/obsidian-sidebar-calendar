/** What Tab can stop on, in document order. */
const TABBABLE = 'button, input, select, textarea, a[href], [tabindex]';

/**
 * Keeps the keyboard focus inside a dialog's `modalEl` until the returned function is called, when
 * the dialog closes. Tab and Shift+Tab wrap from its last control to its first and back, and focus
 * that still lands behind it (a re-render, a script) is brought back. Obsidian's dialogs leave both
 * to the browser, which lets Shift+Tab walk out to the calendar behind, where Enter would move an
 * entry while the dialog waits for a title.
 */
export function trapFocus(modalEl: HTMLElement): () => void {
	const doc = modalEl.doc;
	const tabbable = () =>
		Array.from(modalEl.querySelectorAll<HTMLElement>(TABBABLE)).filter(
			(el) => el.tabIndex >= 0 && !(el as HTMLButtonElement | HTMLInputElement).disabled && el.isShown(),
		);
	let last: HTMLElement | null = null;
	modalEl.addEventListener('keydown', (evt) => {
		if (evt.key !== 'Tab' || evt.altKey || evt.ctrlKey || evt.metaKey) return;
		const stops = tabbable();
		const first = stops[0];
		const end = stops[stops.length - 1];
		if (!first || !end) return;
		const at = doc.activeElement;
		if (evt.shiftKey ? at === first || !modalEl.contains(at) : at === end || !modalEl.contains(at)) {
			evt.preventDefault();
			(evt.shiftKey ? end : first).focus();
		}
	});
	const onFocusIn = (evt: FocusEvent) => {
		const target = evt.target as Node | null;
		if (target && modalEl.contains(target)) {
			last = target as HTMLElement;
			return;
		}
		// Another dialog, menu or suggestion list over this one keeps its focus.
		if ((target as HTMLElement | null)?.closest?.('.modal-container, .menu, .suggestion-container')) return;
		(last ?? tabbable()[0])?.focus();
	};
	doc.addEventListener('focusin', onFocusIn, true);
	return () => doc.removeEventListener('focusin', onFocusIn, true);
}
