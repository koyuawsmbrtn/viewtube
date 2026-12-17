// The signed-in account's subscriptions (guide list, live bubbles).
import { api } from '#lib/api.js';

/**
 * @typedef {{ id: string, title: string, thumbnail: string, new: boolean }} SubChannel
 * @typedef {{ videoId: string, title: string, channel: string, channelId: string, avatar: string, viewers: string }} LiveChannel
 */

export const accountSubs = $state({
	/** @type {SubChannel[]} */ channels: [],
	/** @type {LiveChannel[]} */ live: [],
	loaded: false
});

/** @type {ReturnType<typeof setTimeout> | undefined} */
let retry;

export async function loadAccountSubs(attempt = 0) {
	clearTimeout(retry);
	const r = /** @type {{ channels: SubChannel[], live: LiveChannel[] } | null} */ (await api('/subscriptions').catch(() => null));
	if (r?.channels.length) {
		accountSubs.channels = r.channels;
		accountSubs.live = r.live;
		accountSubs.loaded = true;
		return;
	}
	if (attempt < 5) retry = setTimeout(() => loadAccountSubs(attempt + 1), 5000 * 2 ** attempt);
	else accountSubs.loaded = true;
}

export function clearAccountSubs() {
	clearTimeout(retry);
	accountSubs.channels = [];
	accountSubs.live = [];
	accountSubs.loaded = false;
}

const followed = $state(/** @type {Record<string, boolean>} */ ({}));
/** @type {Set<string>} */
const asked = new Set();
/** @type {Set<string>} */
let queue = new Set();
let scheduled = false;

async function flush() {
	scheduled = false;
	const ids = [...queue];
	queue = new Set();
	for (let i = 0; i < ids.length; i += 40) {
		const r = /** @type {Record<string, boolean>} */ (await api(`/subscriptions/check?ids=${ids.slice(i, i + 40).join(',')}`).catch(() => ({})));
		Object.assign(followed, r);
	}
}

/**
 * Whether the account follows a channel, as YouTube says; asks in batches
 * for the channels the page shows. Undefined until known.
 * @param {string} id
 */
export function followsChannel(id) {
	if (id in followed) return followed[id];
	if (!asked.has(id) && /^UC[\w-]{22}$/.test(id)) {
		asked.add(id);
		queue.add(id);
		if (!scheduled) {
			scheduled = true;
			queueMicrotask(flush);
		}
	}
	return undefined;
}

/** @param {string} id @param {boolean} value */
export function setFollowed(id, value) {
	followed[id] = value;
}
