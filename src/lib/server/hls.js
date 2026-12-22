export const ALLOWED_HOST = /^[\w-]+(\.[\w-]+)*\.googlevideo\.com$/;

import { PIN_PARAM } from './egress.js';

/** @param {string} url @param {string | null} [worker] */
export const proxied = (url, worker) => `/api/v1/hls?url=${encodeURIComponent(url)}${worker ? `&${PIN_PARAM}=${encodeURIComponent(worker)}` : ''}`;

/**
 * @param {string} playlist
 * @param {string} base
 * @param {string | null} [worker]
 */
export function rewritePlaylist(playlist, base, worker) {
	const abs = (/** @type {string} */ u) => new URL(u, base).href;
	return playlist
		.split('\n')
		.map((line) => {
			const l = line.trim();
			if (!l) return line;
			if (l.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${proxied(abs(u), worker)}"`);
			return proxied(abs(l), worker);
		})
		.join('\n');
}
