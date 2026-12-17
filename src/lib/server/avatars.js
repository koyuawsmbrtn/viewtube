// Channel pictures for items that arrive without one (the TV client used for
// Google sign-ins sends none, and its home tiles not even a channel id).
// Looked up anonymously, a few at a time, and cached for the process.
import { client } from '#lib/server/yt.js';

/** channel id → avatar url ('' when there is none). @type {Map<string, string>} */
const channels = new Map();
/** video id → owner. @type {Map<string, { channelId: string, avatar: string }>} */
const videos = new Map();
const MAX_CACHE = 20_000;

/** @template K, V @param {Map<K, V>} map @param {K} key @param {V} value */
function put(map, key, value) {
	if (map.size >= MAX_CACHE) map.delete(/** @type {K} */ (map.keys().next().value));
	map.set(key, value);
}

/** @param {string} url */
const https = (url) => (url?.startsWith('//') ? `https:${url}` : (url ?? ''));

/**
 * Run `fn` over `items`, at most `limit` at a time.
 * @template T @param {T[]} items @param {number} limit @param {(item: T) => Promise<void>} fn
 */
async function pool(items, limit, fn) {
	let i = 0;
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (i < items.length) await fn(items[i++]).catch(() => {});
	}));
}

/** @param {string[]} ids @returns {Promise<Record<string, string>>} */
export async function channelAvatars(ids) {
	const yt = await client();
	await pool(ids.filter((id) => !channels.has(id)), 2, async (id) => {
		const res = /** @type {any} */ (await yt.actions.execute('/browse', { browseId: id }));
		const thumbs = res.data?.metadata?.channelMetadataRenderer?.avatar?.thumbnails ?? [];
		put(channels, id, https(thumbs.at(-1)?.url));
	});
	return Object.fromEntries(ids.map((id) => [id, channels.get(id) ?? '']));
}

/** @param {string[]} ids @returns {Promise<Record<string, { channelId: string, avatar: string }>>} */
export async function videoOwners(ids) {
	const yt = await client();
	await pool(ids.filter((id) => !videos.has(id)), 2, async (id) => {
		const res = /** @type {any} */ (await yt.actions.execute('/next', { videoId: id }));
		const json = JSON.stringify(res.data ?? {});
		const at = json.indexOf('"videoOwnerRenderer":{');
		if (at < 0) return;
		const owner = json.slice(at, at + 4000);
		const channelId = /"browseId":"(UC[\w-]{22})"/.exec(owner)?.[1] ?? '';
		const urls = [...owner.matchAll(/"url":"([^"]+(?:ggpht|googleusercontent)[^"]+)"/g)].map((m) => m[1]);
		const avatar = https(urls.at(-1) ?? '');
		put(videos, id, { channelId, avatar });
		if (channelId && avatar && !channels.get(channelId)) put(channels, channelId, avatar);
	});
	return Object.fromEntries(ids.filter((id) => videos.has(id)).map((id) => [id, /** @type {any} */ (videos.get(id))]));
}
