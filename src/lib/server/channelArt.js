import { client } from './yt.js';

const TTL = 6 * 60 * 60 * 1000;
/** @type {Map<string, { at: number, base: Promise<string> }>} */
const cache = new Map();

/** @param {any} node @returns {any} */
function findBackground(node) {
	if (!node || typeof node !== 'object') return null;
	if (node.backgroundImage?.thumbnails?.length) return node.backgroundImage.thumbnails;
	for (const v of Object.values(node)) {
		const hit = findBackground(v);
		if (hit) return hit;
	}
	return null;
}

/** @param {string} url */
const baseOf = (url) => (/^(?:https:)?\/\/yt3\.(?:googleusercontent|ggpht)\.com\/[\w-]+/.exec(url)?.[0] ?? '').replace(/^\/\//, 'https://');

/** @param {string} id */
async function load(id) {
	const yt = await client();
	const res = /** @type {any} */ (await yt.actions.execute('/browse', { browseId: id, client: 'TV', parse: false }));
	const thumbs = findBackground(res?.data) ?? [];
	return baseOf(thumbs.at(-1)?.url ?? '');
}

/** @param {string} id */
export async function channelArt(id) {
	let hit = cache.get(id);
	if (!hit || Date.now() - hit.at > TTL) {
		hit = { at: Date.now(), base: load(id).catch(() => '') };
		cache.set(id, hit);
		if (cache.size > 2000) cache.delete(/** @type {string} */ (cache.keys().next().value));
	}
	const base = await hit.base;
	if (!base) return { banner: '', tvBackground: '' };
	return {
		banner: `${base}=w2120-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj`,
		tvBackground: `${base}=w1920-fcrop64=1,00000000ffffffff-k-c0xffffffff-no-nd-rj`
	};
}
