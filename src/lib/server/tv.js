// Signed-in requests for "Sign in with Google" sessions.
//
// That sign-in is YouTube's TV device flow, and YouTube only accepts its
// OAuth tokens from the TV client: the web, mobile and app clients answer
// HTTP 400. youtubei.js's convenience methods (getHomeFeed, getPlaylist …)
// all parse web responses, so personal data is fetched here as the TV app and
// its "tile" responses are turned into our usual items. Writes (like,
// subscribe, playlists, comments) go through youtubei.js as usual: the signed-in
// client is created with the TV client type (see authedClient). Everything
// that is not personal (video pages, comments, search, channels) uses the
// anonymous client instead.

import { withoutBlocked } from './blocklist.js';

/** @typedef {import('youtubei.js').Innertube} Innertube */
/** @typedef {import('#lib/api.js').Video} Video */
/** @typedef {import('#lib/api.js').Playlist} Playlist */

/** Text from a { simpleText } or { runs } object. @param {any} t @returns {string} */
const text = (t) => t?.simpleText ?? t?.runs?.map((/** @type {any} */ r) => r.text).join('') ?? t?.content ?? '';

/**
 * Depth-first search for every value stored under `key`, with its path.
 * @param {any} node @param {string} key @param {string} [path]
 * @returns {Generator<[string, any]>}
 */
function* find(node, key, path = '') {
	if (Array.isArray(node)) {
		for (let i = 0; i < node.length; i++) yield* find(node[i], key, `${path}[${i}]`);
	} else if (node && typeof node === 'object') {
		for (const [k, v] of Object.entries(node)) {
			if (k === key) yield [`${path}/${k}`, v];
			yield* find(v, key, `${path}/${k}`);
		}
	}
}

/** @param {any} tile @returns {Video | Playlist | null} */
function fromTile(tile) {
	const meta = tile.metadata?.tileMetadataRenderer ?? {};
	const lines = (meta.lines ?? []).map((/** @type {any} */ l) => l.lineRenderer?.items ?? []);
	// Ads ("Sponsored") come as ordinary tiles with an ad badge: never shown.
	if (JSON.stringify(lines).includes('adBadgeViewModel')) return null;
	const lineTexts = lines.map((/** @type {any[]} */ items) =>
		items.map((i) => text(i.lineItemRenderer?.text)).filter((s) => s && s !== '•')
	);
	const header = tile.header?.tileHeaderRenderer ?? {};
	const thumbs = header.thumbnail?.thumbnails ?? [];
	const thumbnail = thumbs.at(-1)?.url ?? '';
	const overlays = header.thumbnailOverlays ?? [];
	const title = text(meta.title);
	const author = lineTexts[0]?.[0] ?? '';
	const authorId = [...find(tile, 'browseEndpoint')].map(([, b]) => b.browseId).find((id) => /^UC/.test(id ?? '')) ?? '';

	if (tile.contentType === 'TILE_CONTENT_TYPE_PLAYLIST') {
		if (tile.contentId === 'YS') return null; // "Saved Shorts": no Shorts here
		const count = overlays.map((/** @type {any} */ o) => text(o.thumbnailOverlayBottomPanelRenderer?.text ?? o.thumbnailOverlayTimeStatusRenderer?.text)).find(Boolean) ?? '';
		return { type: 'playlist', id: tile.contentId, title, author, authorId, thumbnail, videoCount: count, mix: false };
	}
	if (tile.contentType !== 'TILE_CONTENT_TYPE_VIDEO' || !tile.contentId) return null;

	const status = overlays.map((/** @type {any} */ o) => o.thumbnailOverlayTimeStatusRenderer).find(Boolean);
	const duration = text(status?.text);
	const badges = JSON.stringify(lines);
	const live = status?.style === 'LIVE' || /BADGE_STYLE_TYPE_LIVE_NOW|"LIVE"/.test(badges);
	if (status?.style === 'SHORTS') return null;
	const second = lineTexts[1] ?? [];
	if (status?.style === 'UPCOMING') {
		return { type: 'video', id: tile.contentId, title, author, authorId, thumbnail, duration: '', views: '', published: second.join(' '), live: false, upcoming: true, badge: duration };
	}
	return {
		type: 'video',
		id: tile.contentId,
		title,
		author,
		authorId,
		thumbnail,
		duration: live ? '' : duration,
		views: second.find((/** @type {string} */ s) => /\d/.test(s) && !/ago|vor|il y a|hace|前/i.test(s)) ?? second[0] ?? '',
		published: second.find((/** @type {string} */ s) => s !== second[0]) ?? '',
		live
	};
}

/**
 * Items and the next page's token from a TV browse response.
 * @param {any} data
 * @returns {{ items: (Video | Playlist)[], continuation: string | null }}
 */
export function parseTv(data) {
	/** @type {(Video | Playlist)[]} */
	const items = [];
	const seen = new Set();
	for (const [, tile] of find(data, 'tileRenderer')) {
		const item = fromTile(tile);
		if (item && !seen.has(item.type + item.id)) {
			seen.add(item.type + item.id);
			items.push(item);
		}
	}
	// The outermost continuation pages the whole list; ones inside horizontal
	// shelves only scroll that shelf sideways.
	const conts = [...find(data, 'nextContinuationData')].filter(([p]) => !p.includes('horizontalListRenderer'));
	conts.sort((a, b) => a[0].length - b[0].length);
	return { items: withoutBlocked(items), continuation: conts[0]?.[1]?.continuation ?? null };
}

/** @param {Innertube} yt @param {Record<string, unknown>} payload */
export async function tvRequest(yt, endpoint = '/browse', payload = {}) {
	const r = await yt.actions.execute(endpoint, { ...payload, client: 'TV' });
	return /** @type {any} */ (r).data;
}

/**
 * One page of a TV browse surface (FEwhat_to_watch, FEsubscriptions, VLWL …).
 * @param {Innertube} yt @param {{ browseId?: string, continuation?: string | null }} q
 */
export async function tvBrowse(yt, { browseId, continuation }) {
	return parseTv(await tvRequest(yt, '/browse', continuation ? { continuation } : { browseId }));
}

/**
 * Whether the account liked the video / is subscribed to its channel, from
 * the TV watch-next response.
 * @param {Innertube} yt @param {string} videoId
 */
export async function tvVideoState(yt, videoId) {
	const data = await tvRequest(yt, '/next', { videoId });
	const like = [...find(data, 'likeStatus')].map(([, v]) => v)[0];
	const sub = [...find(data, 'subscribed')].map(([, v]) => v).find((v) => typeof v === 'boolean');
	return { liked: like === 'LIKE', subscribed: !!sub };
}

/** Per session, so the guide list and live bubbles don't refetch every page. */
/** @type {Map<string, { at: number, value: Awaited<ReturnType<typeof tvSubscriptions>> }>} */
const subsCache = new Map();
const SUBS_TTL = 5 * 60_000;

/**
 * Subscriptions, cached per session and source.
 * @param {any} yt
 * @param {string} sid
 * @param {(yt: any) => Promise<Awaited<ReturnType<typeof tvSubscriptions>>>} [load]
 */
export async function cachedSubscriptions(yt, sid, load = tvSubscriptions) {
	const key = `${sid}:${load.name}`;
	const hit = subsCache.get(key);
	if (hit && Date.now() - hit.at < SUBS_TTL) return hit.value;
	const value = await load(yt);
	subsCache.set(key, { at: Date.now(), value });
	return value;
}

/** Drop the cached list after (un)subscribing. @param {string} sid */
export const forgetSubscriptions = (sid) => {
	for (const k of subsCache.keys()) if (k.startsWith(`${sid}:`)) subsCache.delete(k);
};

/**
 * The account's subscriptions (from the TV subscriptions page's channel
 * tabs, in YouTube's own order) and which of them are live right now.
 * @param {Innertube} yt
 */
export async function tvSubscriptions(yt) {
	const data = await tvRequest(yt, '/browse', { browseId: 'FEsubscriptions' });
	/** @type {{ id: string, title: string, thumbnail: string, new: boolean }[]} */
	const channels = [];
	for (const [, tabs] of find(data, 'tabs')) {
		for (const t of tabs) {
			const tab = t.tabRenderer;
			const params = tab?.endpoint?.browseEndpoint?.params;
			if (!params || !tab.thumbnail) continue;
			// params is a small protobuf that carries the channel id as text.
			const raw = Buffer.from(decodeURIComponent(params), 'base64').toString('latin1');
			const id = /UC[\w-]{22}/.exec(raw)?.[0];
			if (!id) continue;
			const thumb = tab.thumbnail.thumbnails?.at(-1)?.url ?? '';
			channels.push({
				id,
				title: tab.title ?? '',
				thumbnail: thumb.startsWith('//') ? `https:${thumb}` : thumb,
				new: tab.presentationStyle?.style === 'NEW_CONTENT'
			});
		}
		if (channels.length) break;
	}
	const avatars = new Map(channels.map((c) => [c.id, c.thumbnail]));
	const seen = new Set();
	const live = parseTv(data)
		.items.filter((v) => v.type === 'video' && v.live && v.authorId && !seen.has(v.authorId) && seen.add(v.authorId))
		.map((v) => ({
			videoId: v.id,
			title: v.title,
			channel: v.author,
			channelId: v.authorId,
			avatar: avatars.get(v.authorId) ?? '',
			viewers: /** @type {import('#lib/api.js').Video} */ (v).views
		}));
	return { channels, live };
}

// ---------------------------------------------------------------------------
// Comment writes with the TV sign-in. The TV comment views carry no action
// params, so they are built here in the layout YouTube's own clients send
// (as NewTube/MediaServiceCore do; tested there on a test account).

/** Minimal protobuf writer: varints and strings, in the order written. */
class Proto {
	/** @type {number[]} */
	bytes = [];
	/** @param {number} v */
	#varint(v) {
		while (v > 0x7f) {
			this.bytes.push((v & 0x7f) | 0x80);
			v >>>= 7;
		}
		this.bytes.push(v);
	}
	/** @param {number} field @param {number} value */
	varint(field, value) {
		this.#varint(field << 3);
		this.#varint(value);
		return this;
	}
	/** @param {number} field @param {string} value */
	string(field, value) {
		const utf8 = new TextEncoder().encode(value);
		this.#varint((field << 3) | 2);
		this.#varint(utf8.length);
		this.bytes.push(...utf8);
		return this;
	}
	/** Standard base64, URL-encoded, as YouTube's clients send it. */
	encode() {
		return encodeURIComponent(Buffer.from(this.bytes).toString('base64'));
	}
}

/**
 * Delete one of the account's comments (a reply's id is "parentId.replyId").
 * Resolves true only when YouTube's answer names the removed comment.
 * @param {any} yt signed-in TV client
 * @param {string} videoId
 * @param {string} commentId
 */
export async function tvDeleteComment(yt, videoId, commentId) {
	const action = new Proto().varint(1, 6).varint(2, 2).string(3, commentId).string(5, videoId).encode();
	const res = await yt.actions.execute('/comment/perform_comment_action', { actions: [action] });
	return JSON.stringify(res.data ?? {}).includes(commentId);
}

/**
 * The id of the comment YouTube just created, from its answer.
 * @param {any} res
 * @returns {string}
 */
export function createdCommentId(res) {
	return /"commentId":"([\w.-]+)"/.exec(JSON.stringify(res?.data ?? {}))?.[1] ?? '';
}

/** @type {Map<string, { at: number, value: boolean }>} */
const followCache = new Map();
const FOLLOW_TTL = 10 * 60_000;

/**
 * Whether the account follows each channel, read from the TV channel page.
 * @param {any} yt
 * @param {string} sid
 * @param {string[]} ids
 * @returns {Promise<Record<string, boolean>>}
 */
export async function tvSubscribed(yt, sid, ids) {
	/** @type {Record<string, boolean>} */
	const out = {};
	/** @type {string[]} */
	const todo = [];
	for (const id of ids) {
		const hit = followCache.get(`${sid}:${id}`);
		if (hit && Date.now() - hit.at < FOLLOW_TTL) out[id] = hit.value;
		else todo.push(id);
	}
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(4, todo.length) }, async () => {
			while (next < todo.length) {
				const id = todo[next++];
				const data = await tvRequest(yt, '/browse', { browseId: id }).catch(() => null);
				const m = /"subscribed":(true|false)/.exec(JSON.stringify(data ?? {}));
				if (!m) continue;
				out[id] = m[1] === 'true';
				if (followCache.size > 20_000) followCache.delete(/** @type {string} */ (followCache.keys().next().value));
				followCache.set(`${sid}:${id}`, { at: Date.now(), value: out[id] });
			}
		})
	);
	return out;
}

/** Remember a change made here, so the next check agrees at once. @param {string} sid @param {string} id @param {boolean} value */
export function rememberSubscribed(sid, id, value) {
	followCache.set(`${sid}:${id}`, { at: Date.now(), value });
}

/**
 * @param {any} yt
 * @param {string} videoId
 * @param {string} commentId
 */
export async function tvLikeComment(yt, videoId, commentId) {
	const action = new Proto().varint(1, 5).varint(2, 2).string(3, commentId).string(5, videoId).encode();
	await yt.actions.execute('/comment/perform_comment_action', { actions: [action] });
}

/**
 * @param {any} yt
 * @param {string} videoId
 * @param {string} commentId
 * @param {string} text
 */
export async function tvEditComment(yt, videoId, commentId, text) {
	const params = new Proto().string(1, commentId).string(4, videoId).encode();
	const res = await yt.actions.execute('/comment/update_comment', { updateCommentParams: params, commentText: text });
	return JSON.stringify(res.data ?? {}).includes(commentId);
}
