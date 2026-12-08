/**
 * The `max` a dialog's date field is given, whatever dates the dialog takes. Chrome's date field
 * leaves its year part as soon as one more digit could not stay under the `max` year: with 2999,
 * a year typed as 3000 left after "300", and its last 0 went into the month and changed it. With
 * 9999 the year part always takes four digits, and the dialog refuses what is out of bounds itself
 * (see `inBounds`).
 */
export const DATE_FIELD_MAX = '9999-12-31';

/**
 * Lets a part of a date `field` be typed again from its first digit when the user comes back to it.
 * Chrome's date field collects up to four digits in its year part until the focus leaves that part,
 * through any pause and a click on the same part: after "19" typed there meaning the day (0019,
 * refused), a click back on the year and "2026" made 1920, and put 02 and 06 into the month and
 * day, a date the dialog took. So while its date is `refused`, the first digit typed after a click
 * on the field, after the focus comes back to it, or after an Enter the dialog refused, first clears
 * what its parts have collected, as moving to another part does. Time alone restarts nothing: every
 * year short of four digits is refused, so a restart after a pause kept a year typed slowly from
 * ever getting past one digit.
 */
export function retypeOnReturn(field: HTMLInputElement, refused: () => boolean): void {
	let back = false;
	// Not cleared on the click itself: that would rebuild the field's parts under the pointer, and
	// the click would land in none of them.
	field.addEventListener('pointerdown', () => (back = true));
	field.addEventListener('focus', () => (back = true));
	field.addEventListener('keydown', (evt) => {
		// An Enter the dialog takes closes it; one it refuses leaves the date to be put right.
		if (evt.key === 'Enter') back = true;
		if (!/^[0-9]$/.test(evt.key)) return;
		if (back && refused()) restart(field);
		back = false;
	});
}

/**
 * Clears what the parts of a date `field` have collected, keeping its date and the part focused:
 * setting its value builds its parts anew. Only a whole date is put back; an empty value would
 * take the parts already filled in with it.
 */
function restart(field: HTMLInputElement): void {
	const value = field.value;
	if (value === '') return;
	field.value = '';
	field.value = value;
}
