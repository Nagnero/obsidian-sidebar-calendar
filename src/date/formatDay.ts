import { DayKey, todayKey, yearMonth } from './dayKey';

/**
 * "10월 20일 (화)" or "10월 20일 (화) – 10월 23일 (금)", in the app language. A date in another year
 * than `today`'s also shows its year, so a to-do overdue since last December never reads as one
 * coming up this month; so does one in another year than the date it replaces in `was`, the range a
 * dialog is changing, so a year typed wrong shows before it is written, and an end in another year
 * than the start beside it, so a range never reads as shorter than it is.
 */
export function formatRange(start: DayKey, end: DayKey, locale: string, today: DayKey = todayKey(), was?: { start: DayKey; end: DayKey }): string {
	const { year } = yearMonth(today);
	const format = (day: DayKey, old: DayKey | undefined, beside?: DayKey) => {
		const own = yearMonth(day).year;
		const differs = (other: DayKey | undefined) => other !== undefined && yearMonth(other).year !== own;
		const shown = own !== year || differs(old) || differs(beside);
		return dateFormat(locale, { ...(shown ? { year: 'numeric' as const } : {}), month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' }).format(utcDate(day));
	};
	return start === end ? format(start, was?.start) : `${format(start, was?.start)} – ${format(end, was?.end, start)}`;
}

/** "10월 20일 화요일" in the app language, with the year when it is not `today`'s. */
export function formatLongDay(day: DayKey, locale: string, today: DayKey = todayKey()): string {
	const year = yearMonth(day).year === yearMonth(today).year ? {} : { year: 'numeric' as const };
	return dateFormat(locale, { ...year, month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' }).format(utcDate(day));
}

/** Formatters by locale and options. Making one costs about 50 times formatting with it, and a list may show hundreds of dates. */
const dateFormats = new Map<string, Intl.DateTimeFormat>();

export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = `${locale}|${JSON.stringify(options)}`;
	let format = dateFormats.get(key);
	if (!format) {
		format = new Intl.DateTimeFormat(locale, options);
		dateFormats.set(key, format);
	}
	return format;
}

export function utcDate(key: DayKey): Date {
	return new Date(`${key}T00:00:00Z`);
}

/**
 * The calendar's title for a month, in `locale`: "Dec" and "2026" in English, "12월" and "2026년"
 * in Korean, where the year comes first (`yearFirst`).
 */
export function formatMonthTitle(year: number, month: number, locale: string): { month: string; year: string; yearFirst: boolean } {
	const day = utcDate(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`);
	const part = (options: Intl.DateTimeFormatOptions) => dateFormat(locale, { ...options, timeZone: 'UTC' }).format(day);
	const order = dateFormat(locale, { year: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(day).map((p) => p.type);
	return { month: part({ month: 'short' }), year: part({ year: 'numeric' }), yearFirst: order.indexOf('year') < order.indexOf('month') };
}

/** A to-do's last day, for the words that say the to-do runs until it. */
export interface UntilDate {
	year: number;
	month: number;
	day: number;
	/** Whether the year is part of `text`: it is not `today`'s, or not the start's. */
	showYear: boolean;
	/** "Sat, Dec 26", or "Sat, Dec 26, 2027" with the year, as an event's range shows its days. */
	text: string;
}

/** "12월 26일 (토)까지" or "until Sat, Dec 26" for a to-do from `start` to `end`: `say` puts the words around the date. */
export function formatUntil(end: DayKey, start: DayKey, locale: string, today: DayKey, say: (end: UntilDate) => string): string {
	const { year, month, day } = ymd(end);
	const showYear = year !== yearMonth(today).year || year !== yearMonth(start).year;
	// The same form as the range of an event beside it, with the weekday.
	const text = formatRange(end, end, locale, today, { start, end: start });
	return say({ year, month, day, showYear, text });
}

function ymd(key: DayKey): { year: number; month: number; day: number } {
	const [year = 0, month = 0, day = 0] = key.split('-').map(Number);
	return { year, month, day };
}
