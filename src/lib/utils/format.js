import { getLocale } from '#lib/paraglide/runtime.js';

/** @param {number | null | undefined} n */
export function compact(n) {
	if (n == null || isNaN(n)) return '';
	return new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** @param {number} n */
export function full(n) {
	return new Intl.NumberFormat(getLocale()).format(n);
}

/** @param {number} s */
export function clock(s) {
	if (!isFinite(s) || s < 0) s = 0;
	s = Math.floor(s);
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** @param {string} t */
export function parseClock(t) {
	return t
		.split(':')
		.map(Number)
		.reduce((acc, n) => acc * 60 + (isNaN(n) ? 0 : n), 0);
}

/** @param {string} iso */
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
