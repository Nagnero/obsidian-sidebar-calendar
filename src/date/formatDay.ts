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
