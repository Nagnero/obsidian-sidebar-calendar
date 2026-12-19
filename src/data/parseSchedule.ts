import { addDays, DayKey, diffDays, parseDayKey, yearMonth } from '../date/dayKey';
import type { TaskState } from '../types';

/** One schedule line of a daily note. The store adds the note's path and date. */
export interface ParsedEntry {
	/** 0-based line of the list item in the file. */
	line: number;
	title: string;
	/** Inclusive. Equal to the note's date for a one-day entry. */
	end: DayKey;
	/** Text of the H1 the entry sits under. */
	kind: string;
	task: TaskState;
	/** False for an item under the kind's hidden sub-heading: listed for its day, but not drawn on the grid. */
	onCalendar: boolean;
}

/** Which parts of a daily note are schedule entries. */
export interface ScheduleRules {
	/** Names of the enabled kinds, in template order. */
	kinds: readonly string[];
	/** Sub-heading name, matched case-insensitively, whose items stay off the grid. */
	hiddenSubheading: string;
	/** Whether a list item without a task box outside the hidden sub-heading is an entry. */
	plainItems: boolean;
}

/** An entry's lines lifted out of a note, ready to be put into another: the item and its indented lines. */
export interface EntryBlock {
	lines: string[];
	kind: string;
	onCalendar: boolean;
}

export interface NewEntry {
	title: string;
	start: DayKey;
	end: DayKey;
}

type LineKind = { kind: 'heading'; level: number; text: string } | { kind: 'code' } | { kind: 'text' };

/** Line range `[from, to)` of one H1 section, excluding the H1 line itself. */
interface Section {
	h1: string;
	from: number;
	to: number;
}

// Up to three spaces may indent a heading, and an empty `#` is a heading, as in CommonMark.
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
// A backtick fence's info string has no backtick, so ```npm test``` is inline code, as in CommonMark.
const FENCE_OPEN_RE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const ITEM_RE = /^[-*+][ \t]+(.*)$/;
/** Any list item, at any depth: its indented lines belong to it. */
const ANY_ITEM_RE = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const CONTINUATION_RE = /^[ \t]+\S/;
const TASK_RE = /^\[([^\]])\](?:[ \t]+(.*))?$/;
const BOX_RE = /^([-*+][ \t]+)\[[^\]]\]/;
const RANGE_RE = /\s*~(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[-/](\d{1,2}))$/;
const PAREN_RE = /\s*\([^()]*\)$/;
const TEMPLATE_VARIABLE_RE = /{{[^}]*}}/;
const BOM = '\uFEFF';
/** The marks that make a task done: x, X and - (cancelled). */
const DONE_MARKS = 'xX-';

/** Why a note must not be written to: part of it is a block whose end the parser can only guess. */
export type EditBlocker = 'unclosed-code-block' | 'unclosed-frontmatter';

/**
 * Null when the calendar may write to `text`, else why not. An unclosed code fence runs to the end
 * of the note, so a line added at the end would land inside it and stay invisible. A `---` first
 * line without a closing `---` may be frontmatter still being typed. Writing into either can
 * corrupt the note, so callers check this before `appendScheduleLine` or `putEntry` and tell
 * the user instead.
 */
export function editBlocker(text: string): EditBlocker | null {
	const { lines } = splitLines(text);
	if (opensFrontmatter(lines) && frontmatterEnd(lines) < 0) return 'unclosed-frontmatter';
	return classify(lines).fenceOpen ? 'unclosed-code-block' : null;
}

/**
 * The entries of a daily note dated `day`. Each top-level list item under an H1 whose text is
 * one of the kinds is an entry of that kind, including items under deeper headings; the section
 * ends at the next H1. Task items under the hidden sub-heading are entries with `onCalendar` false.
 * An item without a task box is an entry only outside that sub-heading and with `rules.plainItems`.
 * Indented items, code blocks and frontmatter are ignored.
 */
export function parseSchedule(text: string, day: DayKey, rules: ScheduleRules): ParsedEntry[] {
	const { lines } = splitLines(text);
	const { classes } = classify(lines);
	const entries: ParsedEntry[] = [];
	for (const section of h1Sections(classes)) {
		const kind = rules.kinds.find((k) => sameName(k, section.h1));
		if (kind === undefined) continue;
		const hidden = hiddenLines(classes, section, rules.hiddenSubheading);
		for (let i = section.from; i < section.to; i++) {
			const item = classes[i]?.kind === 'text' ? ITEM_RE.exec(lines[i] ?? '') : null;
			const entry = item ? parseItem(item[1] ?? '', day) : null;
			const onCalendar = !hidden[i - section.from];
			if (entry && (entry.task !== null || (onCalendar && rules.plainItems))) entries.push({ line: i, ...entry, kind, onCalendar });
		}
	}
	return entries;
}

/**
 * The H1 texts of a template in order, without duplicates. H1s in code blocks or frontmatter,
 * and H1s with a template variable such as `# {{date}}`, are not kinds.
 */
export function templateH1s(text: string): string[] {
	const names = h1Sections(classify(splitLines(text).lines).classes)
		.map((section) => section.h1.normalize('NFC'))
		.filter((name) => name !== '' && !TEMPLATE_VARIABLE_RE.test(name));
	return [...new Set(names)];
}

/** A heading under one of a template's H1s, so notes can keep the sub-headings the template gives them. */
export interface TemplateSubheading {
	/** The H1 it is under, composed (NFC). */
	kind: string;
	/** 2 to 6. */
	level: number;
	text: string;
}

/** The headings under each H1 of a template, in order. Headings in code blocks or frontmatter are not counted. */
export function templateSubheadings(text: string): TemplateSubheading[] {
	const { classes } = classify(splitLines(text).lines);
	return h1Sections(classes).flatMap((section) => {
		const found: TemplateSubheading[] = [];
		for (let i = section.from; i < section.to; i++) {
			const line = classes[i];
			if (line?.kind === 'heading') found.push({ kind: section.h1.normalize('NFC'), level: line.level, text: line.text });
		}
		return found;
	});
}

/** How many `#`s the template gives the sub-heading `name` under `# kind`, or null when it has none there. */
export function templateSubheadingLevel(subheadings: readonly TemplateSubheading[], kind: string, name: string): number | null {
	return subheadings.find((s) => sameName(s.kind, kind) && sameSubheading(s.text, name))?.level ?? null;
}

/**
 * `text` with `entry` written as an open task in the first `# kind` section. An event goes in the
 * visible part, outside the `hiddenSubheading` region: after its last top-level item and that
 * item's indented lines or, with no such item, after the free text that follows the H1. A to-do
 * (`onCalendar` false) goes under that sub-heading, as `putEntry` puts one. A note without that
 * H1 gets a new `# kind` section at the end.
 */
export function appendScheduleLine(
	text: string,
	kind: string,
	entry: NewEntry,
	hiddenSubheading: string,
	onCalendar = true,
	subheadingLevel = 2,
): string {
	return putEntry(text, { lines: [formatEntryLine(entry)], kind, onCalendar }, hiddenSubheading, subheadingLevel);
}

/**
 * `text` with `block` put into the first `# kind` section. An entry on the calendar goes where
 * `appendScheduleLine` puts a new one. A to-do goes after the last item directly under the
 * `hiddenSubheading` heading, or under a new such heading of `subheadingLevel` (2 to 6 `#`s) at
 * the end of the section, so a template need not carry an empty one. A note
 * without that H1 gets a new `# kind` section at the end. A BOM and each line's own line break are
 * kept, and added lines take the break of the line before them. Check `editBlocker` first.
 */
export function putEntry(text: string, block: EntryBlock, hiddenSubheading: string, subheadingLevel = 2, inLine = -1): string {
	const { lines, breaks } = splitLines(text);
	const { classes } = classify(lines);
	const sections = h1Sections(classes).filter((s) => sameName(s.h1, block.kind));
	// With several sections of one kind, `inLine` (a line of the note) picks the one that holds it.
	const section = sections.find((s) => s.from <= inLine && inLine <= s.to) ?? sections[0];
	const subheading = `${'#'.repeat(Math.min(6, Math.max(2, subheadingLevel)))} ${hiddenSubheading.trim()}`;
	const lastBreak = [...breaks].reverse().find((b) => b !== '') ?? '\n';

	if (!section) {
		const body = text.replace(/(\r?\n)+$/, '');
		const added = [`# ${block.kind}`, ...(block.onCalendar ? [] : [subheading]), ...block.lines];
		return `${body === '' || body === BOM ? body : body + lastBreak + lastBreak}${added.join(lastBreak)}${lastBreak}`;
	}

	const isText = (i: number) => classes[i]?.kind === 'text';
	const isItem = (i: number) => isText(i) && ITEM_RE.test(lines[i] ?? '');
	/** The line after `item` and its indented lines. */
	const after = (item: number) => {
		let at = item + 1;
		while (at < section.to && isText(at) && CONTINUATION_RE.test(lines[at] ?? '')) at++;
		return at;
	};
	/** The line after the free text that starts at `from`. */
	const afterText = (from: number) => {
		let last = from - 1;
		for (let i = from; i < section.to && isText(i); i++) if ((lines[i] ?? '').trim() !== '') last = i;
		return last + 1;
	};

	let at: number;
	let added = block.lines;
	if (block.onCalendar) {
		const hidden = hiddenLines(classes, section, hiddenSubheading);
		let lastItem = -1;
		for (let i = section.from; i < section.to; i++) if (!hidden[i - section.from] && isItem(i)) lastItem = i;
		at = lastItem >= 0 ? after(lastItem) : afterText(section.from);
	} else {
		let heading = -1;
		for (let i = section.from; i < section.to && heading < 0; i++) {
			const line = classes[i];
			if (line?.kind === 'heading' && sameSubheading(line.text, hiddenSubheading)) heading = i;
		}
		if (heading >= 0) {
			let lastItem = -1;
			for (let i = heading + 1; i < section.to && classes[i]?.kind !== 'heading'; i++) if (isItem(i)) lastItem = i;
			at = lastItem >= 0 ? after(lastItem) : afterText(heading + 1);
		} else {
			let last = section.from - 1;
			for (let i = section.from; i < section.to; i++) if ((lines[i] ?? '').trim() !== '') last = i;
			at = last + 1;
			added = [subheading, ...block.lines];
		}
	}
	// Added lines take the break of the line they follow; the note's last line has none, so it gets one.
	const near = breaks[at - 1] || lastBreak;
	const addedBreaks = added.map(() => near);
	if (at === lines.length) {
		breaks[at - 1] = near;
		addedBreaks[addedBreaks.length - 1] = '';
	}
	lines.splice(at, 0, ...added);
	breaks.splice(at, 0, ...addedBreaks);
	return joinLines(lines, breaks);
}

/**
 * `text` without the entry on 0-based `line` of the note dated `day`, and that entry's lines with
 * its range rewritten to run from `to` to `end`, or without an `end`, to start on `to` and last as
 * many days. Taking the last to-do under the hidden sub-heading takes that heading too when it
 * looks like one `putEntry` wrote: the template does not have it under the entry's H1
 * (`templateSubheadings`), and it is at `subheadingLevel`, the level the calendar writes it at. A
 * heading every note is meant to have stays, and so does one the user wrote at another level.
 * Null when the line is not an entry, or `end` is before `to`.
 */
export function takeEntry(
	text: string,
	day: DayKey,
	rules: ScheduleRules,
	line: number,
	to: DayKey,
	templateSubheadings: readonly TemplateSubheading[] = [],
	subheadingLevel = 6,
	end?: DayKey,
): { text: string; block: EntryBlock } | null {
	const entry = parseSchedule(text, day, rules).find((e) => e.line === line);
	if (!entry) return null;
	const until = end ?? addDays(to, diffDays(day, entry.end));
	if (until < to) return null;
	const { lines, breaks } = splitLines(text);
	const { classes } = classify(lines);
	let after = line + 1;
	while (after < lines.length && classes[after]?.kind === 'text' && CONTINUATION_RE.test(lines[after] ?? '')) after++;
	const taken = lines.splice(line, after - line);
	breaks.splice(line, after - line);
	// Taking the note's last lines leaves the line before them last, without a break.
	if (line === lines.length) breaks[line - 1] = '';
	if (!entry.onCalendar && templateSubheadingLevel(templateSubheadings, entry.kind, rules.hiddenSubheading) === null) {
		dropEmptySubheading(lines, breaks, line, rules.hiddenSubheading, subheadingLevel);
	}
	// An entry keeping its days keeps its range as written.
	if (to !== day || until !== entry.end) taken[0] = withRange(taken[0] ?? '', day, to, until);
	return { text: joinLines(lines, breaks), block: { lines: taken, kind: entry.kind, onCalendar: entry.onCalendar } };
}

/**
 * `text` with the entry on 0-based `line` of the note dated `day`, and its indented lines, moved
 * into the first `# kind` section: an event stays an event and a to-do goes under that section's
 * hidden sub-heading, made at `level` when it has none (`putEntry`). The old section loses a
 * sub-heading the calendar wrote once its last to-do leaves, as a move does (`takeEntry`). The
 * entry's line is not rewritten. Null when the line is not an entry.
 */
export function changeEntryKind(
	text: string,
	day: DayKey,
	rules: ScheduleRules,
	line: number,
	kind: string,
	templateSubheadings: readonly TemplateSubheading[],
	subheadingLevel: number,
	level: number,
): string | null {
	const taken = takeEntry(text, day, rules, line, day, templateSubheadings, subheadingLevel);
	return taken && putEntry(taken.text, { ...taken.block, kind }, rules.hiddenSubheading, level);
}

/**
 * `text` with the entry on 0-based `line` of the note dated `day` made a to-do (`toDo`) or an
 * event, in the same note and the same `# kind` section, with its indented lines. A to-do goes
 * where `putEntry` puts one, under that section's hidden sub-heading, made at `level` when it
 * has none. An event goes where `appendScheduleLine` puts one. The line stays as written, `~` end
 * included, except that a plain item gets a task box when it becomes a to-do, since only task
 * items are read under the sub-heading. An empty sub-heading is left. Null when the line is not
 * an entry, or already is what is asked.
 */
export function convertEntry(text: string, day: DayKey, rules: ScheduleRules, line: number, toDo: boolean, level: number): string | null {
	const entry = parseSchedule(text, day, rules).find((e) => e.line === line);
	if (!entry || entry.onCalendar !== toDo) return null;
	const { lines, breaks } = splitLines(text);
	const { classes } = classify(lines);
	let after = line + 1;
	while (after < lines.length && classes[after]?.kind === 'text' && CONTINUATION_RE.test(lines[after] ?? '')) after++;
	const taken = lines.splice(line, after - line);
	breaks.splice(line, after - line);
	// Taking the note's last lines leaves the line before them last, without a break.
	if (line === lines.length) breaks[line - 1] = '';
	if (toDo && entry.task === null) taken[0] = (taken[0] ?? '').replace(/^([-*+][ \t]+)/, '$1[ ] ');
	return putEntry(joinLines(lines, breaks), { lines: taken, kind: entry.kind, onCalendar: !toDo }, rules.hiddenSubheading, level, line);
}

/** What deleting an entry took out of a note, and where, so that it can be put back (`restoreEntry`). */
export interface DeletedEntry {
	/** The text taken out: the entry's line and its indented lines, with their line breaks. */
	text: string;
	/** The two whole lines just before and just after the place it was taken from, as the note was left. */
	before: string;
	after: string;
	/** Only the line just before and the line just after, for when the other one was edited. */
	prev: string;
	next: string;
	/** The heading line the entry was under, or null when it was above every heading. */
	heading: string | null;
}

/**
 * `text` without the entry on 0-based `line` of the note dated `day` and its indented lines, and
 * what was taken out. Nothing else changes: no heading goes, not even a to-do sub-heading the entry
 * was the last of, and the note stays even when it is left with nothing but its template. Only
 * what `takeEntry` calls the entry's lines goes (the item and the lines indented under it): a
 * child set apart by a blank line stays, as it stays when the entry is moved. An entry on the
 * note's last line, which has no line break, takes the one before it along, so the note does not
 * end with a stray empty line; `restoreEntry` puts it back as it was. Null when the line is not an
 * entry. Check `editBlocker` first.
 */
export function deleteEntry(text: string, day: DayKey, rules: ScheduleRules, line: number): { text: string; deleted: DeletedEntry } | null {
	if (!parseSchedule(text, day, rules).some((e) => e.line === line)) return null;
	const { lines, breaks } = splitLines(text);
	const { classes } = classify(lines);
	let after = line + 1;
	while (after < lines.length && classes[after]?.kind === 'text' && CONTINUATION_RE.test(lines[after] ?? '')) after++;
	const offset = (n: number) => lines.slice(0, n).reduce((sum, l, i) => sum + l.length + (breaks[i] ?? '').length, 0);
	let from = offset(line);
	const to = offset(after);
	// The note's last line has no break of its own, so the break before it goes with it.
	if (to === text.length && breaks[after - 1] === '' && line > 0) from -= (breaks[line - 1] ?? '').length;
	const rest = text.slice(0, from) + text.slice(to);
	let heading: string | null = null;
	for (let i = line - 1; i >= 0 && heading === null; i--) if (classes[i]?.kind === 'heading') heading = (lines[i] ?? '').trimEnd();
	return {
		text: rest,
		deleted: {
			text: text.slice(from, to),
			before: rest.slice(linesBack(rest, from, 2), from),
			after: rest.slice(from, linesForward(rest, from, 2)),
			prev: rest.slice(linesBack(rest, from, 1), from),
			next: rest.slice(from, linesForward(rest, from, 1)),
			heading,
		},
	};
}

/** The start of the `count` lines that end at `at`: a line that ends at `at` without a break counts as one. */
function linesBack(text: string, at: number, count: number): number {
	let i = at;
	for (let n = 0; n < count && i > 0; n++) {
		const searchFrom = text[i - 1] === '\n' ? i - 2 : i - 1;
		i = searchFrom < 0 ? 0 : text.lastIndexOf('\n', searchFrom) + 1;
	}
	return i;
}

/** The end of the `count` lines that start at `at`, their line breaks included. */
function linesForward(text: string, at: number, count: number): number {
	let i = at;
	for (let n = 0; n < count && i < text.length; n++) {
		const end = text.indexOf('\n', i);
		i = end < 0 ? text.length : end + 1;
	}
	return i;
}

/**
 * Where `needle`, whole lines, is in `text` when it is there exactly once; else -1. It starts a
 * line and ends one, so a line that only begins like one the needle ends with is not it.
 */
function onlyLine(text: string, needle: string): number {
	if (needle.trim() === '') return -1;
	const at = text.indexOf(needle);
	if (at < 0 || text.indexOf(needle, at + 1) >= 0) return -1;
	const startsLine = at === 0 || text[at - 1] === '\n';
	return startsLine && (needle.endsWith('\n') || at + needle.length === text.length) ? at : -1;
}

/**
 * `text` with a `deleted` entry put back where it was, or null when that cannot be done safely.
 * Its place is found by the two lines on each side of it, which must be there together exactly
 * once: the entry goes back byte for byte, whatever else changed in the note. When one of those
 * lines was edited, the lines on the other side may stand alone: the lines after it, or the line
 * before, as long as they occur only once, all of them that are found under the same heading agree on the place, and the
 * entry would be under the same heading as before. When both of those were edited, the second line
 * on each side stands in, with exactly two lines between them. Otherwise, or when the place is inside a code
 * block, or when the lines are already there, the answer is null. Edits elsewhere in the note, even above, do not matter.
 */
export function restoreEntry(text: string, deleted: DeletedEntry): string | null {
	const key = deleted.before + deleted.after;
	if (key === '') return text === '' ? deleted.text : null;
	const exact = onlyLine(text, key);
	// With lines on both sides the place is where they meet and the entry cannot be there; at the note's
	// start or end one side is all there is, and the entry may be right beside it already.
	if (exact >= 0) return put(text, exact + deleted.before.length, deleted.text, deleted.before === '' || deleted.after === '');
	return restoreNear(text, deleted);
}

/** Whether `deleted` is already back in `text`, as it was, with the lines around it. */
export function alreadyBack(text: string, deleted: DeletedEntry): boolean {
	return text.includes(deleted.before + deleted.text + deleted.after);
}

/** What `restoreEntry` does when the lines on both sides are no longer together. */
function restoreNear(text: string, deleted: DeletedEntry): string | null {
	const all = splitLines(text).lines;
	const { classes } = classify(all);
	// What a place would be under, or null in a code block. A neighbour that was made a to-do or moved to
	// another category turns up under another heading: there it says nothing about where the entry was.
	const underHeading = (place: number): { heading: string | null } | null => {
		const at = text.slice(0, place).split('\n').length - 1;
		if (classes[at]?.kind === 'code' || classes[at - 1]?.kind === 'code') return null;
		for (let i = at - 1; i >= 0; i--) if (classes[i]?.kind === 'heading') return { heading: (all[i] ?? '').trimEnd() };
		return { heading: null };
	};
	const fits = (place: number) => {
		const under = underHeading(place);
		return under !== null && under.heading === deleted.heading;
	};
	const places = new Set<number>();
	for (const anchor of [deleted.after, deleted.next]) {
		const at = onlyLine(text, anchor);
		if (at >= 0 && fits(at)) places.add(at);
	}
	// A line before the place with no break ends the note, as when the last line was deleted.
	for (const anchor of [deleted.before, deleted.prev]) {
		const at = onlyLine(text, anchor);
		if (at >= 0 && fits(at + anchor.length)) places.add(at + anchor.length);
	}
	if (places.size === 0) {
		// Both neighbours changed: the second line on each side stands in, and the two must enclose exactly
		// two lines (the edited neighbours) with the place between them. A neighbour removed, or a line added, fails this.
		const outerBefore = deleted.before.slice(0, deleted.before.length - deleted.prev.length);
		const outerAfter = deleted.after.slice(deleted.next.length);
		const first = onlyLine(text, outerBefore);
		const last = onlyLine(text, outerAfter);
		if (first >= 0 && last >= 0) {
			const start = first + outerBefore.length;
			if (last >= start && linesForward(text, start, 2) === last) places.add(linesForward(text, start, 1));
		}
	}
	const [place, other] = [...places];
	if (place === undefined || other !== undefined || !fits(place)) return null;
	return put(text, place, deleted.text, true);
}

/**
 * `inserted` put into `text` at `at`, unless `guard` and those very lines are already there, right after or
 * right before that place (the user put them back in the editor, with Ctrl+Z): lines are never
 * written twice.
 */
function put(text: string, at: number, inserted: string, guard: boolean): string | null {
	if (guard && inserted !== '' && (text.startsWith(inserted, at) || text.slice(0, at).endsWith(inserted))) return null;
	return text.slice(0, at) + inserted + text.slice(at);
}

/** An item line cut into the parts `retitleLine` keeps and the one it replaces. */
interface LineParts {
	/** The marker and task box, with the spaces after them. */
	lead: string;
	/** What the entry's title is made of, as the calendar shows it: its text before the `~` end, then any trailing parentheses. */
	head: string;
	/** The `~` end that gives the entry its days, with the space before it, or ''. */
	token: string;
	/** Parentheses after the token, which the parser reads as part of the title. */
	tail: string;
	/** Spaces at the end of the line. */
	trailing: string;
}

/**
 * Cuts an item `line` of the note dated `day` as `parseItem` reads it. The title is everything
 * after the marker and box except the `~` end, so a time, links, tags and markup in it are the
 * title; a `~` date that names no day stays in the title, and so do parentheses after the end.
 */
function lineParts(line: string, day: DayKey): LineParts | null {
	const lead = /^[-*+][ \t]+(?:\[[^\]]\](?:[ \t]+|$))?/.exec(line)?.[0];
	if (lead === undefined) return null;
	const body = line.slice(lead.length);
	const rest = body.trimEnd();
	const trailing = body.slice(rest.length);
	const range = RANGE_RE.exec(rest);
	if (range) {
		if (namedEnd(range, day) !== null) return { lead, head: rest.slice(0, range.index), token: range[0], tail: '', trailing };
		return { lead, head: rest, token: '', tail: '', trailing };
	}
	const paren = PAREN_RE.exec(rest);
	const before = paren ? RANGE_RE.exec(rest.slice(0, paren.index)) : null;
	if (paren && before && namedEnd(before, day) !== null) {
		return { lead, head: rest.slice(0, before.index), token: before[0], tail: paren[0], trailing };
	}
	return { lead, head: rest, token: '', tail: '', trailing };
}

/** The title of an item `line` as written in the note, the text `retitleLine` replaces. Null when it is no item. */
export function lineTitle(line: string, day: DayKey): string | null {
	const parts = lineParts(line, day);
	return parts && (parts.head + parts.tail).trim();
}

const NO_HEADING = '\u0000';

/**
 * An item `line` of the note dated `day` with its title replaced by `title` (trimmed), and the
 * marker, task box, `~` end, trailing parentheses and trailing spaces as they were. Null when
 * `title` is empty or has a line break, or when the new line would not be read back as that title,
 * with the same days and task state: a title ending in `~12-24` where the entry has no `~` end
 * would become a range, and one starting with `[x] ` on a plain item a checked task.
 */
export function retitleLine(line: string, day: DayKey, title: string): string | null {
	const parts = lineParts(line, day);
	const typed = title.trim();
	if (!parts || typed === '' || /[\r\n]/.test(title)) return null;
	let head = typed;
	let tail = '';
	// Parentheses stay after the end only where the line already had them there; else they are the title's.
	if (parts.tail !== '') {
		const paren = PAREN_RE.exec(typed);
		if (paren) {
			head = typed.slice(0, paren.index);
			tail = paren[0];
		}
	}
	const next = parts.lead + head + parts.token + tail + parts.trailing;
	const read = (item: string) => parseSchedule(`# k\n${item}\n`, day, { kinds: ['k'], hiddenSubheading: NO_HEADING, plainItems: true })[0];
	const before = read(line);
	const after = read(next);
	return before && after && after.title === typed && after.end === before.end && after.task === before.task ? next : null;
}

/**
 * `text` with the title of the entry on 0-based `line` of the note dated `day` replaced (see
 * `retitleLine`); only that line changes. Null when the line is not an entry or the title cannot be written.
 */
export function retitleEntry(text: string, day: DayKey, rules: ScheduleRules, line: number, title: string): string | null {
	if (!parseSchedule(text, day, rules).some((entry) => entry.line === line)) return null;
	const parts = text.split(/(\r?\n)/);
	const next = retitleLine(parts[2 * line] ?? '', day, title);
	if (next === null) return null;
	parts[2 * line] = next;
	return parts.join('');
}

/**
 * The lines of the entry on 0-based `line` of the note dated `day`, ready to be put into the note
 * of `to` as a new entry of its own kind and category: the item and its indented lines as written,
 * except that a task box starts open and the `~` end is rewritten for the days from `to` on, of
 * the same length (as `takeEntry` does for a move). The note is not changed. Null when the line is
 * not an entry.
 */
export function copyEntry(text: string, day: DayKey, rules: ScheduleRules, line: number, to: DayKey): { block: EntryBlock; end: DayKey } | null {
	const entry = parseSchedule(text, day, rules).find((e) => e.line === line);
	if (!entry) return null;
	const { lines } = splitLines(text);
	const { classes } = classify(lines);
	let after = line + 1;
	while (after < lines.length && classes[after]?.kind === 'text' && CONTINUATION_RE.test(lines[after] ?? '')) after++;
	const copied = lines.slice(line, after);
	const end = addDays(to, diffDays(day, entry.end));
	let first = (copied[0] ?? '').replace(BOX_RE, '$1[ ]');
	if (to !== day || end !== entry.end) first = withRange(first, day, to, end);
	copied[0] = first;
	return { block: { lines: copied, kind: entry.kind, onCalendar: entry.onCalendar }, end };
}

/** How many of a note's `headings` (from the metadata cache) below H1 are named `name`, in any case. */
export function countSubheadings(headings: readonly { level: number; heading: string }[], name: string): number {
	return headings.filter((h) => h.level > 1 && sameSubheading(h.heading, name)).length;
}

/**
 * Removes the hidden sub-heading above line `at` when it is at `level` and nothing but blank lines
 * is left in its region, which runs to the next heading of the same or a higher level, or the end
 * of the note. A deeper heading is inside the region, and the to-dos under it stay to-dos only
 * while the heading stays.
 */
function dropEmptySubheading(lines: string[], breaks: string[], at: number, name: string, level: number): void {
	const { classes } = classify(lines);
	let heading = at - 1;
	while (heading >= 0 && classes[heading]?.kind !== 'heading') heading--;
	const found = classes[heading];
	if (found?.kind !== 'heading' || found.level !== level || !sameSubheading(found.text, name)) return;
	for (let i = heading + 1; i < lines.length; i++) {
		const line = classes[i];
		if (line?.kind === 'heading' && line.level <= found.level) break;
		if ((lines[i] ?? '').trim() !== '') return;
	}
	lines.splice(heading, 1);
	breaks.splice(heading, 1);
	if (heading === lines.length && heading > 0) breaks[heading - 1] = '';
}

/**
 * `text` with the entry on 0-based `line` of the daily note dated `day` ending on `end`: its range
 * token is replaced, added or, when `end` is `day`, removed. A token just before trailing
 * parentheses is rewritten in place. Only that line changes. Null when the line is not an entry.
 */
export function setEntryEnd(text: string, day: DayKey, rules: ScheduleRules, line: number, end: DayKey): string | null {
	if (!parseSchedule(text, day, rules).some((entry) => entry.line === line)) return null;
	// Odd indexes hold the line breaks, so every other line keeps its own.
	const parts = text.split(/(\r?\n)/);
	parts[2 * line] = withRange(parts[2 * line] ?? '', day, day, end);
	return parts.join('');
}

/**
 * An entry's `line`, read on `day`, with its range token rewritten for an entry from `start` to
 * `end`. A token just before trailing parentheses is rewritten in place. A `~` date that names no
 * day, such as `~02-30` or `~30-40`, is part of the title (see `parseItem`) and stays: the new
 * token, if any, goes after it.
 */
function withRange(line: string, day: DayKey, start: DayKey, end: DayKey): string {
	const body = line.trimEnd();
	const token = (text: string) => {
		const range = RANGE_RE.exec(text);
		return range && namedEnd(range, day) !== null ? range : null;
	};
	const paren = token(body) ? null : PAREN_RE.exec(body);
	const tail = paren && token(body.slice(0, paren.index)) ? paren[0] : '';
	const rest = body.slice(0, body.length - tail.length);
	const found = token(rest);
	const head = found ? rest.slice(0, found.index) : rest;
	// `~02-29` names no day from a start with no Feb 29 in the year ahead, but may from a new start:
	// a one-day end written after it keeps it title text there.
	const range = rangeToken(start, end) || (titleEnd(head + tail, start)?.end ? ` ~${end.slice(5)}` : '');
	return head + range + tail + line.slice(body.length);
}

/**
 * `text` with the task box of the entry on 0-based `line` set to `[x]` when `done`, else `[ ]`,
 * whatever mark it had. Only that line changes. Null when the line is not a task entry.
 */
export function setEntryTask(text: string, day: DayKey, rules: ScheduleRules, line: number, done: boolean): string | null {
	if (!parseSchedule(text, day, rules).some((entry) => entry.line === line && entry.task !== null)) return null;
	const parts = text.split(/(\r?\n)/);
	parts[2 * line] = (parts[2 * line] ?? '').replace(BOX_RE, `$1[${done ? 'x' : ' '}]`);
	return parts.join('');
}

function formatEntryLine(entry: NewEntry): string {
	return `- [ ] ${entry.title}${rangeToken(entry.start, entry.end)}`;
}

/** ` ~MM-DD`, or ` ~YYYY-MM-DD` in another year, for an entry from `start` to `end`; empty for one day. */
export function rangeToken(start: DayKey, end: DayKey): string {
	if (end === start) return '';
	return ` ~${yearMonth(end).year === yearMonth(start).year ? end.slice(5) : end}`;
}

/** A note's lines and the line break after each, `''` after the last one. */
function splitLines(text: string): { lines: string[]; breaks: string[] } {
	const parts = text.split(/(\r?\n)/);
	return { lines: parts.filter((_, i) => i % 2 === 0), breaks: [...parts.filter((_, i) => i % 2 === 1), ''] };
}

function joinLines(lines: readonly string[], breaks: readonly string[]): string {
	return lines.map((line, i) => line + (breaks[i] ?? '')).join('');
}

/** Line 0 without the byte order mark some editors write, so it is read like any other line. */
function withoutBom(line: string, i: number): string {
	return i === 0 && line.startsWith(BOM) ? line.slice(BOM.length) : line;
}

function opensFrontmatter(lines: readonly string[]): boolean {
	return lines[0] !== undefined && withoutBom(lines[0], 0) === '---';
}

/** The line closing the frontmatter that line 0 opens, or -1. */
function frontmatterEnd(lines: readonly string[]): number {
	if (!opensFrontmatter(lines)) return -1;
	return lines.findIndex((line, i) => i > 0 && (line === '---' || line === '...'));
}

/** Kind names match exactly, except that composed and decomposed Hangul or accents are the same. */
export function sameName(a: string, b: string): boolean {
	return a.normalize('NFC') === b.normalize('NFC');
}

/** The hidden sub-heading matches in any case, ignoring spaces around the setting. */
export function sameSubheading(text: string, name: string): boolean {
	return text.normalize('NFC').toLowerCase() === name.trim().normalize('NFC').toLowerCase();
}

/**
 * Each line's kind, and whether a code fence is still open at the end. Frontmatter needs its
 * closing `---`: without one, Obsidian shows the lines as text, so they are read as text. Fences
 * follow CommonMark: a fence closes on a line of only the same character, at least as many. An
 * indented `# …` among a list item's indented lines belongs to that item, as Obsidian renders it,
 * so it is text there and a heading only outside a list.
 */
function classify(rawLines: readonly string[]): { classes: LineKind[]; fenceOpen: boolean } {
	const lines = rawLines.map(withoutBom);
	const kinds: LineKind[] = [];
	let fence: string | null = null;
	let inItem = false;
	const frontmatter = frontmatterEnd(lines);
	lines.forEach((line, i) => {
		if (i <= frontmatter) {
			kinds.push({ kind: 'code' });
			return;
		}
		if (fence !== null) {
			kinds.push({ kind: 'code' });
			const close = FENCE_CLOSE_RE.exec(line)?.[1];
			if (close !== undefined && close[0] === fence[0] && close.length >= fence.length) fence = null;
			return;
		}
		const open = FENCE_OPEN_RE.exec(line)?.[1];
		if (open !== undefined) {
			fence = open;
			kinds.push({ kind: 'code' });
			return;
		}
		const indented = /^[ \t]/.test(line);
		if (ANY_ITEM_RE.test(line)) inItem = true;
		else if (line.trim() !== '' && !indented) inItem = false;
		const heading = inItem && indented ? null : HEADING_RE.exec(line);
		kinds.push(
			heading ? { kind: 'heading', level: heading[1]?.length ?? 1, text: (heading[2] ?? '').trim() } : { kind: 'text' },
		);
	});
	return { classes: kinds, fenceOpen: fence !== null };
}

/** Every H1 section, in file order. */
function h1Sections(classes: readonly LineKind[]): Section[] {
	const sections: Section[] = [];
	classes.forEach((line, i) => {
		if (line.kind !== 'heading' || line.level !== 1) return;
		const previous = sections[sections.length - 1];
		if (previous) previous.to = i;
		sections.push({ h1: line.text, from: i + 1, to: classes.length });
	});
	return sections;
}

/**
 * Per line of `section` (index 0 is `section.from`), whether it is in a region opened by a
 * sub-heading named `name` (any case). The region ends at the next heading of the same or a
 * higher level.
 */
function hiddenLines(classes: readonly LineKind[], section: Section, name: string): boolean[] {
	let level: number | null = null;
	const hidden: boolean[] = [];
	for (let i = section.from; i < section.to; i++) {
		const line = classes[i];
		if (line?.kind === 'heading') {
			if (level !== null && line.level <= level) level = null;
			if (level === null && sameSubheading(line.text, name)) level = line.level;
		}
		hidden.push(level !== null);
	}
	return hidden;
}

function parseItem(content: string, day: DayKey): Omit<ParsedEntry, 'line' | 'kind' | 'onCalendar'> | null {
	let rest = content.trim();
	let task: TaskState = null;
	const box = TASK_RE.exec(rest);
	if (box) {
		// `x`, `X` and `-` (cancelled) are done; every other mark, such as `/` or `>`, is still open.
		task = box[1] !== undefined && DONE_MARKS.includes(box[1]) ? 'done' : 'open';
		rest = (box[2] ?? '').trim();
	}

	let end: DayKey = day;
	// A `~…` date that names no day, such as `~02-30`, stays in the title, where it shows.
	const range = RANGE_RE.exec(rest);
	if (range) {
		if (namedEnd(range, day) !== null) {
			end = resolveEnd(range, day);
			rest = rest.slice(0, range.index);
		}
	} else {
		// `부산 출장 ~10-23 (회의)`: the range still counts and the parentheses stay in the title.
		const paren = PAREN_RE.exec(rest);
		const beforeParen = paren ? RANGE_RE.exec(rest.slice(0, paren.index)) : null;
		if (paren && beforeParen && namedEnd(beforeParen, day) !== null) {
			end = resolveEnd(beforeParen, day);
			rest = rest.slice(0, beforeParen.index) + paren[0];
		}
	}

	const title = rest.trim();
	return title === '' ? null : { title, end, task };
}

/** The end date a `~…` token naming a day gives, or `start` when that day is before `start`. */
function resolveEnd(match: RegExpExecArray, start: DayKey): DayKey {
	const end = namedEnd(match, start);
	return end !== null && end >= start ? end : start;
}

/**
 * The date a `~…` token names, or null when it is no real date. `~MM-DD` is in `start`'s year, or
 * the next when it comes before `start` in the year. The year is chosen before the day is checked:
 * `~02-29` from a December is the next February's 29th, a day in a leap year.
 */
function namedEnd(match: RegExpExecArray, start: DayKey): DayKey | null {
	const [, y, m, d, shortM = '', shortD = ''] = match;
	if (y !== undefined) return dayKey(Number(y), Number(m), Number(d));
	const { year } = yearMonth(start);
	const before = `${shortM.padStart(2, '0')}-${shortD.padStart(2, '0')}` < start.slice(5);
	return dayKey(before ? year + 1 : year, Number(shortM), Number(shortD));
}

/**
 * The `~…` token at the end of `title`, for an entry starting on `start`, as its line will be read
 * (see `parseItem`): the day it names, before one that is not after `start` is dropped, or null
 * when it names none and stays title text; and whether its year is written out. Null when there
 * is no token.
 */
export function titleEnd(title: string, start: DayKey): { end: DayKey | null; dated: boolean } | null {
	const text = title.trim();
	const paren = PAREN_RE.exec(text);
	const range = RANGE_RE.exec(text) ?? (paren ? RANGE_RE.exec(text.slice(0, paren.index)) : null);
	return range ? { end: namedEnd(range, start), dated: range[1] !== undefined } : null;
}

function dayKey(year: number, month: number, day: number): DayKey | null {
	return parseDayKey(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
}
