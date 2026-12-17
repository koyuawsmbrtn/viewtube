// Fills in channel pictures that a feed left out. Components ask with
// avatarFor(); requests made in the same tick go out as one batch.
import { api, qs } from '#lib/api.js';
import { persisted } from './persisted.svelte.js';

/** key ("c:<channel id>" or "v:<video id>") → avatar url. */
const cache = persisted('vt.avatars', { known: /** @type {Record<string, string>} */ ({}), owners: /** @type {Record<string, string>} */ ({}) });
if (Object.keys(cache.known).length > 4000) cache.known = {};
if (Object.keys(cache.owners).length > 4000) cache.owners = {};
const known = cache.known;
const owners = cache.owners;
/** @type {Set<string>} */
const asked = new Set();
/** @type {Set<string>} */
let queue = new Set();
let scheduled = false;

async function flush() {
	scheduled = false;
	const batch = [...queue];
	queue = new Set();
	const c = batch.filter((k) => k.startsWith('c:')).map((k) => k.slice(2));
	const v = batch.filter((k) => k.startsWith('v:')).map((k) => k.slice(2));
	for (let i = 0; i < Math.max(c.length, v.length); i += 24) {
		const r = /** @type {{ channels: Record<string, string>, videos: Record<string, { channelId: string, avatar: string }> }} */ (
			await api(`/avatars${qs({ c: c.slice(i, i + 24).join(','), v: v.slice(i, i + 24).join(',') })}`).catch(() => null)
		);
		if (!r) continue;
		for (const [id, url] of Object.entries(r.channels)) if (url) known[`c:${id}`] = url;
		for (const [id, o] of Object.entries(r.videos)) {
			if (o.avatar) known[`v:${id}`] = o.avatar;
			if (o.avatar && o.channelId) known[`c:${o.channelId}`] = o.avatar;
			if (o.channelId) owners[id] = o.channelId;
		}
	}
}

/** @param {string} key */
function ask(key) {
	if (asked.has(key)) return;
	asked.add(key);
	queue.add(key);
	if (!scheduled) {
		scheduled = true;
		queueMicrotask(flush);
	}
}

/**
 * The avatar to show: the given one, else a looked-up one ('' while loading).
 * @param {{ avatar?: string, channelId?: string, videoId?: string }} o
 */
export function avatarFor({ avatar, channelId, videoId }) {
	if (avatar) return avatar;
	if (channelId) {
		if (known[`c:${channelId}`]) return known[`c:${channelId}`];
		ask(`c:${channelId}`);
		return '';
	}
	if (videoId) {
		if (known[`v:${videoId}`]) return known[`v:${videoId}`];
		ask(`v:${videoId}`);
	}
	return '';
}

/**
 * The channel page of a video's uploader, looked up when the feed left it out.
 * @param {{ id: string, authorId?: string }} video
 */
export function channelHrefFor(video) {
	if (video.authorId) return `/channel/${video.authorId}`;
	if (owners[video.id]) return `/channel/${owners[video.id]}`;
	if (!asked.has(`v:${video.id}`)) ask(`v:${video.id}`);
	return undefined;
}
