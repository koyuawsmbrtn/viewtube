/** @typedef {{ href: string, src: string, kind: 'img' | 'video' }} Gif */

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const MAX = 3;

/** @param {string} raw @returns {Gif | null} */
export function gifFor(raw) {
	let u;
	try {
		u = new URL(raw.replace(/[.,!?;:]+$/, ''));
	} catch {
		return null;
	}
	const href = u.href;
	const host = u.hostname.replace(/^www\./, '');
	const path = u.pathname;

	if (host === 'giphy.com' || host.endsWith('.giphy.com')) {
		const id =
			/^\/gifs\/(?:.*-)?([A-Za-z0-9]+)\/?$/.exec(path)?.[1] ??
			/^\/embed\/([A-Za-z0-9]+)/.exec(path)?.[1] ??
			/^\/media\/(?:v1\.[^/]+\/)?([A-Za-z0-9]+)\//.exec(path)?.[1] ??
			/^\/([A-Za-z0-9]+)\.(?:gif|webp)$/.exec(path)?.[1];
		return id ? { href, src: `https://i.giphy.com/${id}.webp`, kind: 'img' } : null;
	}
	if (host === 'tenor.com' && /^\/(?:[a-z-]+\/)?view\/[\w-]+$/.test(path)) {
		return { href, src: `https://tenor.com${path}.gif`, kind: 'img' };
	}
	if (host === 'i.imgur.com' && /\.gifv$/.test(path)) {
		return { href, src: `https://i.imgur.com${path.replace(/\.gifv$/, '.mp4')}`, kind: 'video' };
	}
	if (u.protocol === 'https:' && /\.(gif|webp)$/i.test(path)) return { href, src: href, kind: 'img' };
	if (u.protocol === 'https:' && /(^|\.)tenor\.com$/.test(host) && /\.mp4$/i.test(path)) return { href, src: href, kind: 'video' };
	return null;
}

/** @param {string} text @returns {Gif[]} */
export function gifsIn(text) {
	/** @type {Gif[]} */
	const out = [];
	for (const [raw] of text.matchAll(URL_RE)) {
		const g = gifFor(raw);
		if (g && !out.some((x) => x.src === g.src)) out.push(g);
		if (out.length >= MAX) break;
	}
	return out;
}
