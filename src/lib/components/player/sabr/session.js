import { SabrStreamingAdapter } from 'googlevideo/sabr-streaming-adapter';
import { ShakaAdapter } from './ShakaAdapter.js';
import { coldStartToken, poToken, warmUp } from './botguard.js';

/** @param {Promise<string>} p @param {number} ms */
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(''), ms))]).catch(() => '');

/**
 * @param {string} path @param {RequestInit} [init]
 */
async function call(path, init) {
	const res = await fetch(`/api/v1${path}`, init);
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw Object.assign(new Error(body.message || `SABR ${res.status}`), { status: res.status });
	return body;
}

/**
 * Prepares SABR playback of a video on a shaka player and returns the
 * manifest to load and the adapter to dispose when done.
 * @param {any} shaka
 * @param {any} player
 * @param {string} videoId
 */
export async function sabrSession(shaka, player, videoId) {
	warmUp().catch(() => {});
	const first = /** @type {string} */ (await within(poToken(videoId), 250)) || coldStartToken(videoId);
	const info = await call(`/sabr/${videoId}?pot=${encodeURIComponent(first)}`);
	const adapter = new SabrStreamingAdapter({ playerAdapter: new ShakaAdapter(shaka), clientInfo: info.clientInfo });
	adapter.onMintPoToken(async () => (await within(poToken(videoId), 50)) || coldStartToken(videoId));
	adapter.onReloadPlayerResponse(async (reload) => {
		const pot = (await within(poToken(videoId), 4000)) || coldStartToken(videoId);
		const next = await call(`/sabr/${videoId}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ reload, poToken: pot })
		});
		adapter.setStreamingURL(next.url);
		adapter.setUstreamerConfig(next.ustreamerConfig);
	});
	adapter.attach(player);
	adapter.setStreamingURL(info.url);
	adapter.setUstreamerConfig(info.ustreamerConfig);
	adapter.setServerAbrFormats(info.formats);
	const manifest = `data:application/dash+xml;base64,${btoa(unescape(encodeURIComponent(info.mpd)))}`;
	return { manifest, adapter };
}

/**
 * The live HLS playlist of a stream as issued to this browser.
 * @param {string} videoId
 */
export async function liveManifest(videoId) {
	const info = await call(`/live/${videoId}`);
	return /** @type {string} */ (info.hls);
}

/** @type {Map<string, Promise<string>>} */
const transformed = new Map();

/** @param {string} n */
function transform(n) {
	let p = transformed.get(n);
	if (!p) {
		p = call(`/nsig?n=${encodeURIComponent(n)}`).then((r) => r.n);
		p.catch(() => transformed.delete(n));
		transformed.set(n, p);
	}
	return p;
}

/**
 * Shaka response filter that fixes the "n" parameter in YouTube's live
 * playlists, so their segments load straight from Google.
 * @param {any} shaka
 */
export function liveFilter(shaka) {
	const MANIFEST = shaka.net.NetworkingEngine.RequestType.MANIFEST;
	return async (/** @type {number} */ type, /** @type {any} */ response) => {
		if (type !== MANIFEST || !/googlevideo\.com/.test(response.uri)) return;
		const text = new TextDecoder().decode(response.data);
		const ns = [...new Set([...text.matchAll(/\/n\/([\w-]+)\//g)].map((m) => m[1]))];
		if (!ns.length) return;
		let out = text;
		for (const n of ns) {
			const t = await transform(n);
			out = out.split(`/n/${n}/`).join(`/n/${t}/`);
		}
		response.data = new TextEncoder().encode(out).buffer;
	};
}
