// Live streams are HLS. Playlists list absolute googlevideo.com URLs, so we
// rewrite every URL to go through /api/v1/hls (same-origin, IP-bound URLs).

export const ALLOWED_HOST = /^[\w-]+(\.[\w-]+)*\.googlevideo\.com$/;

/** @param {string} url */
export const proxied = (url) => `/api/v1/hls?url=${encodeURIComponent(url)}`;

/**
 * Rewrites URL lines and URI="…" attributes of an m3u8 playlist.
 * @param {string} playlist
 * @param {string} base the playlist's own URL (for relative entries)
 */
export function rewritePlaylist(playlist, base) {
	const abs = (/** @type {string} */ u) => new URL(u, base).href;
	return playlist
		.split('\n')
		.map((line) => {
			const l = line.trim();
			if (!l) return line;
			if (l.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${proxied(abs(u))}"`);
			return proxied(abs(l));
		})
		.join('\n');
}
