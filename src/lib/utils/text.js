/**
 * @typedef {{ kind: 'text', text: string }
 *   | { kind: 'link', text: string, href: string, external: boolean }
 *   | { kind: 'time', text: string, seconds: number }} Segment
 */

const PATTERN =
	/(https?:\/\/[^\s<]+[^\s<.,:;"')\]])|(?<![\w:])((?:\d{1,2}:)?\d{1,2}:\d{2})(?![\w:])|(?<!\w)(#[\p{L}\p{N}_]+)|(?<![\w@])(@[\p{L}\p{N}._-]+)/gu;

/** @param {string} url */
function internal(url) {
	try {
		const u = new URL(url);
		if (/(^|\.)youtube\.com$/.test(u.hostname)) {
			if (u.pathname === '/watch') return '/watch' + u.search;
			if (u.pathname.startsWith('/@')) return '/channel/' + u.pathname.split('/')[1];
			if (u.pathname.startsWith('/channel/')) return u.pathname;
			if (u.pathname === '/playlist') return '/playlist' + u.search;
			if (u.pathname.startsWith('/shorts/')) return '/watch?v=' + u.pathname.split('/')[2];
		}
		if (u.hostname === 'youtu.be') return '/watch?v=' + u.pathname.slice(1) + (u.search ? '&' + u.search.slice(1) : '');
		if (u.hostname.endsWith('youtube.com') && u.pathname === '/redirect') return u.searchParams.get('q') ?? url;
	} catch {}
	return null;
}

/** @param {string} text @returns {Segment[]} */
export function segments(text) {
	/** @type {Segment[]} */
	const out = [];
	let last = 0;
	for (const m of text.matchAll(PATTERN)) {
		const i = m.index ?? 0;
		if (i > last) out.push({ kind: 'text', text: text.slice(last, i) });
		const [whole, url, time, tag, mention] = m;
		if (url) {
			const inside = internal(url);
			out.push({ kind: 'link', text: url.replace(/^https?:\/\/(www\.)?/, ''), href: inside ?? url, external: !inside?.startsWith('/') });
		} else if (time) {
			const seconds = time.split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
			out.push({ kind: 'time', text: time, seconds });
		} else if (tag) {
			out.push({ kind: 'link', text: tag, href: `/results?search_query=${encodeURIComponent(tag)}`, external: false });
		} else if (mention) {
			out.push({ kind: 'link', text: mention, href: `/channel/${mention}`, external: false });
		} else {
			out.push({ kind: 'text', text: whole });
		}
		last = i + whole.length;
	}
	if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
	return out;
}

/** @param {string} text @param {number} max */
export function excerpt(text, max) {
	const flat = text.replace(/\s+/g, ' ').trim();
	if (flat.length <= max) return flat;
	const cut = flat.slice(0, max);
	const space = cut.lastIndexOf(' ');
	return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?]+$/, '') + '…';
}
