import { getLocale } from '#lib/paraglide/runtime.js';

/** 1234567 → "1.2M" (localised). @param {number | null | undefined} n */
export function compact(n) {
	if (n == null || isNaN(n)) return '';
	return new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** 1234567 → "1,234,567" (localised). @param {number} n */
export function full(n) {
	return new Intl.NumberFormat(getLocale()).format(n);
}

/** 3725 → "1:02:05". @param {number} s */
export function clock(s) {
	if (!isFinite(s) || s < 0) s = 0;
	s = Math.floor(s);
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "1:02:05" → 3725. @param {string} t */
export function parseClock(t) {
	return t
		.split(':')
		.map(Number)
		.reduce((acc, n) => acc * 60 + (isNaN(n) ? 0 : n), 0);
}

/** ISO date → "3 days ago" (localised). Non-ISO strings pass through. @param {string} iso */
export function ago(iso) {
	const t = Date.parse(iso);
	if (!/^\d{4}-\d{2}-\d{2}/.test(iso) || isNaN(t)) return iso;
	const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
	const s = (t - Date.now()) / 1000;
	/** @type {[Intl.RelativeTimeFormatUnit, number][]} */
	const units = [
		['year', 31536000],
		['month', 2592000],
		['week', 604800],
		['day', 86400],
		['hour', 3600],
		['minute', 60]
	];
	for (const [unit, size] of units) if (Math.abs(s) >= size) return rtf.format(Math.round(s / size), unit);
	return rtf.format(Math.round(s), 'second');
}
