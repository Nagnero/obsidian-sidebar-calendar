/** What Tab can stop on, in document order. */
const TABBABLE = 'button, input, select, textarea, a[href], [tabindex]';

/** Inputs Tab moves through part by part (a date's year, month and day) before it leaves them. */
const SEGMENTED = new Set(['date', 'time', 'datetime-local', 'month', 'week']);

const GUARD = 'sidebar-calendar__focus-guard';

/**
 * Keeps the keyboard focus inside a dialog's `modalEl` until the returned function is called, when
 * the dialog closes. Tab and Shift+Tab wrap from its last control to its first and back, and focus
 * that still lands behind it (a re-render, a script) is brought back. Obsidian's dialogs leave both
 * to the browser, which lets Shift+Tab walk out to the calendar behind, where Enter would move an
 * entry while the dialog waits for a title.
 *
 * A date field at either end keeps Tab and Shift+Tab for its own parts (an English date's day comes
 * after its month), so the browser moves through them, and out of the field. Out of a dialog's
 * first field, though, Obsidian leaves the browser nowhere to go, and the focus would stay in it for
 * good. So the dialog starts and ends with a guard, no control: for a Tab that the field at an end
 * keeps, the guard that way is a stop, the browser's Tab out of the field lands there, and the guard
 * passes the focus around to the other end.
 */
export function trapFocus(modalEl: HTMLElement): () => void {
	const doc = modalEl.doc;
	// Each is a stop only for the one key that may take the focus out of a date field at its end.
	// Obsidian focuses a dialog's first focusable element once it has opened, and a guard that was
	// a stop then would pass that focus on to the last control, away from the field the dialog focused.
	const before = modalEl.createSpan({ cls: GUARD, attr: { tabindex: -1 }, prepend: true });
	const after = modalEl.createSpan({ cls: GUARD, attr: { tabindex: -1 } });
	const tabbable = () =>
		Array.from(modalEl.querySelectorAll<HTMLElement>(TABBABLE)).filter(
			(el) => el !== before && el !== after && el.tabIndex >= 0 && !(el as HTMLButtonElement | HTMLInputElement).disabled && el.isShown(),
		);
	let last: HTMLElement | null = null;
	modalEl.addEventListener('keydown', (evt) => {
		if (evt.key !== 'Tab' || evt.altKey || evt.ctrlKey || evt.metaKey) return;
		before.tabIndex = after.tabIndex = -1;
		const stops = tabbable();
		const first = stops[0];
		const end = stops[stops.length - 1];
		if (!first || !end) return;
		const at = doc.activeElement;
		// The title a phone's dialog focuses (see `DurationModal`) comes before the first control.
		const beforeFirst = at !== null && modalEl.contains(at) && !stops.includes(at as HTMLElement) && at !== before && at !== after
			&& (at.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
		if (evt.shiftKey ? at === first || beforeFirst || !modalEl.contains(at) : at === end || !modalEl.contains(at)) {
			// The browser moves to the field's next part, or out of it to the guard that way.
			if (at !== null && modalEl.contains(at) && isSegmented(at)) {
				(evt.shiftKey ? before : after).tabIndex = 0;
				return;
			}
			evt.preventDefault();
			(evt.shiftKey ? end : first).focus();
		}
	});
	const onFocusIn = (evt: FocusEvent) => {
		const target = evt.target as Node | null;
		if (target === before || target === after) {
			before.tabIndex = after.tabIndex = -1;
			const stops = tabbable();
			(target === before ? stops[stops.length - 1] : stops[0])?.focus();
			return;
		}
		if (target && modalEl.contains(target)) {
			last = target as HTMLElement;
			return;
		}
		// Another dialog, menu or suggestion list over this one keeps its focus.
		if ((target as HTMLElement | null)?.closest?.('.modal-container, .menu, .suggestion-container')) return;
		(last ?? tabbable()[0])?.focus();
	};
	doc.addEventListener('focusin', onFocusIn, true);
	return () => {
		doc.removeEventListener('focusin', onFocusIn, true);
		before.remove();
		after.remove();
	};
}

/** Whether `el` is an input Tab moves through part by part. */
function isSegmented(el: Element): boolean {
	return el.tagName === 'INPUT' && SEGMENTED.has((el as HTMLInputElement).type);
}
