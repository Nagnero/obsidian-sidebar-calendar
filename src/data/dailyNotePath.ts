/**
 * A vault path written the way Obsidian's `normalizePath` writes it: `\` and repeated slashes
 * become one `/`, no slash at either end, non-breaking spaces become spaces, NFC. `.` segments
 * are dropped too, so a folder typed as `.` or `./Daily` means the vault root or `Daily`. The
 * vault root is "".
 */
export function normalizeVaultPath(path: string): string {
	return path
		.trim()
		.split(/[\\/]+/)
		.filter((segment) => segment !== '' && segment !== '.')
		.join('/')
		.replace(/[\u00A0\u202F]/g, ' ')
		.normalize('NFC');
}

/** Vault path for a daily note named `fileName` (a formatted date, maybe with `/`s) in `folder`. */
export function dailyNotePath(folder: string, fileName: string): string {
	return `${normalizeVaultPath(`${folder}/${fileName}`)}.md`;
}

/**
 * The name a daily note at `path` was created from (the path inside `folder`, without `.md`), or
 * null when the file is not a markdown file in that folder. Inverse of `dailyNotePath`. Both
 * paths are compared in NFC, so a note whose name a Mac wrote decomposed (NFD) still matches.
 */
export function dailyNoteName(folder: string, path: string): string | null {
	if (!path.endsWith('.md')) return null;
	const dir = normalizeVaultPath(folder);
	const file = path.normalize('NFC');
	if (dir && !file.startsWith(`${dir}/`)) return null;
	return file.slice(dir ? dir.length + 1 : 0, -'.md'.length);
}

/** A strict date parse in the current locale: `YYYY-MM-DD`, or null when `text` does not match `format`. */
export type ParseDate = (text: string, format: string) => string | null;

/**
 * The date of the note at `path`, recognized the way `obsidian-daily-notes-interface` (what
 * Calendar and Periodic Notes use) recognizes daily notes: any markdown file inside `folder`,
 * sub-folders included. The path inside the folder is parsed with the whole format first, so a
 * format with folders (`YYYY/MM/YYYY-MM-DD`) reads its own structure; failing that, the file's
 * basename is parsed with the format's last segment, so notes filed into sub-folders by hand, or
 * left flat after the format gained folders, still count. That last segment must name the year,
 * or a basename like `15` would land on the current month. Without `subfolders` (the vault root,
 * or the location for new notes, which other notes share) only the path the format gives counts,
 * where the core plugin creates it: otherwise every date-named note in any folder
 * (`Meetings/2026-10-15.md`) would pass for a daily note.
 */
export function dailyNoteDate(
	folder: string,
	format: string,
	path: string,
	parse: ParseDate,
	subfolders = normalizeVaultPath(folder) !== '',
): string | null {
	const name = dailyNoteName(folder, path);
	if (name === null) return null;
	const fullFormat = format.replace(/^\/+|\/+$/g, '');
	// A strict parse matches a `/` only against one in the format; skipping the parse keeps the
	// vault root, where every note is looked at, fast.
	if (!subfolders && name.includes('/') && !fullFormat.includes('/')) return null;
	const whole = parse(name, fullFormat);
	if (whole !== null || !subfolders) return whole;
	const lastFormat = fullFormat.split('/').pop() ?? '';
	const basename = name.split('/').pop() ?? '';
	if (lastFormat === fullFormat && basename === name) return null;
	if (!/[YgGXx]/.test(withoutLiterals(lastFormat))) return null;
	return parse(basename, lastFormat);
}

/** The basename-only half of `dailyNoteDate`, for spotting daily notes outside their folder. */
export function basenameDate(format: string, path: string, parse: ParseDate): string | null {
	if (!path.endsWith('.md')) return null;
	const lastFormat = format.replace(/^\/+|\/+$/g, '').split('/').pop() ?? '';
	if (!/[YgGXx]/.test(withoutLiterals(lastFormat))) return null;
	const basename = path.normalize('NFC').slice(0, -'.md'.length).split('/').pop() ?? '';
	return parse(basename, lastFormat);
}

/**
 * Whether `format` writes words of the app language (month or weekday names, `Do`, AM/PM). Such a
 * note name only parses back in the language it was created in, so the same vault opened with
 * Obsidian in another language does not see those notes; the core plugin has the same limit.
 */
export function isLocaleDependent(format: string): boolean {
	return /MMM|dd|Do|Mo|Qo|wo|Wo|DDDo|[Aa]/.test(withoutLiterals(format));
}

/**
 * Whether `format` names a single day: a year with a month and day, a day of the year, or a
 * timestamp. Formats on the way to one, as the core settings box saves them while the user types
 * (`YYYY`, `YYYY-MM`), name a year or a month and never count as a previous daily note format.
 */
export function namesDay(format: string): boolean {
	const tokens = withoutLiterals(format);
	if (/[Xx]/.test(tokens)) return true;
	return /[YgG]/.test(tokens) && (/DDD/.test(tokens) || (/M/.test(tokens) && /D/.test(tokens)));
}

function withoutLiterals(format: string): string {
	return format.replace(/\[[^\]]*\]/g, '');
}

/**
 * Fills the variables the core Daily notes plugin supports in templates:
 * `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}` and `{{time:FORMAT}}`.
 * `formatDate` formats the note's date, `formatTime` the current time, each with an optional
 * moment-style format.
 */
export function fillDailyTemplate(
	content: string,
	title: string,
	formatDate: (format?: string) => string,
	formatTime: (format?: string) => string,
): string {
	return content
		.replace(/{{\s*title\s*}}/gi, () => title)
		.replace(/{{\s*(date|time)\s*(?::\s*([^}]*?))?\s*}}/gi, (_match, kind: string, format?: string) => {
			const fmt = format?.trim() || undefined;
			return kind.toLowerCase() === 'date' ? formatDate(fmt) : formatTime(fmt);
		});
}
