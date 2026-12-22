/**
 * @typedef {{ type: 'video', id: string, title: string, author: string, authorId: string,
 *   thumbnail: string, duration: string, views: string, published: string, live: boolean,
 *   upcoming?: boolean, startsAt?: number, badge?: string, membersOnly?: boolean, watched?: number, rank?: string }} Video
 * @typedef {{ type: 'channel', id: string, title: string, thumbnail: string, handle: string,
 *   subscribers: string, videoCount: string, description: string }} Channel
 * @typedef {{ type: 'playlist', id: string, title: string, author: string, authorId: string,
 *   thumbnail: string, videoCount: string, mix: boolean }} Playlist
 * @typedef {Video | Channel | Playlist} Item
 * @typedef {{ id: string, author: string, authorId: string, authorThumbnail: string, isOwner: boolean,
 *   pinned: boolean, hearted: boolean, content: string, published: string, likes: string,
 *   replyCount: number, thread?: string, mine?: boolean, liked?: boolean, likeAction?: string, unlikeAction?: string,
 *   likeCounts?: { off: string, on: string } }} Comment
 * @typedef {{ title: string, start: number, thumbnail: string }} Chapter
 * @typedef {{ label: string, lang: string, auto: boolean, url: string }} CaptionTrack
 * @typedef {{ template: string, width: number, height: number, count: number,
 *   interval: number, columns: number, rows: number }} Storyboard
 * @typedef {{ style: string, title: string, metadata: string, image: string, icon: string, duration: string,
 *   playlistLength: string, left: number, top: number, width: number, aspect: number, start: number, end: number,
 *   href: string, external: boolean }} EndscreenElement
 * @typedef {{ kind: 'video' | 'playlist' | 'channel' | 'link', title: string, subtitle: string, image: string, badge: string,
 *   href: string, external: boolean, teaser: string, start: number, teaserFor: number }} InfoCard
 * @typedef {{ image: string, channel: string, href: string, start: number, end: number }} Watermark
 * @typedef {{ id: string, title: string, description: string, thumbnail: string, author: string, authorId: string,
 *   authorThumbnail: string, authorVerified: boolean, subscribers: string, subscribed: boolean,
 *   liked: boolean, views: number, likes: number, published: string, relativeDate: string,
 *   lengthSeconds: number, live: boolean, keywords: string[], dash: string, chapters: Chapter[],
 *   category: string, music: boolean, hls: string | null, upcoming: boolean, startsAt: number | null, unplayable: { reason: string, kind: import('#lib/utils/unavailable.js').UnavailableKind } | null,
 *   storyboard: Storyboard | null, captions: CaptionTrack[],
 *   endscreen?: EndscreenElement[], cards?: InfoCard[], watermark?: Watermark | null, hype?: { points: string, label: string } | null,
 *   translationLanguages: {lang: string, label: string}[], related: Item[], nextId: string | null }} VideoDetails
 * @typedef {{ start: number, end: number, category: string, action: string, uuid: string }} Segment
 * @typedef {{ text?: string, emoji?: string, alt?: string }} ChatRun
 * @typedef {{ kind: 'owner' | 'moderator' | 'verified' | 'member' | 'other', label: string, icon: string }} ChatBadge
 * @typedef {{ kind: 'text' | 'paid' | 'sticker' | 'member', id: string, author: string, authorId: string, photo: string,
 *   badges: ChatBadge[], message: ChatRun[], time: number, amount?: string, color?: string, headerColor?: string,
 *   sticker?: string, header?: string }} ChatItem
 * @typedef {{ signedIn: boolean, method?: 'google' | 'cookie',
 *   account?: { name: string, photo: string, handle: string },
 *   pending?: { code: string, url: string, expires: number, status: 'pending' | 'error', error?: string } | null }} AuthState
 */

export class ApiError extends Error {
	/** @param {number} status @param {string} message @param {Record<string, any>} [body] */
	constructor(status, message, body = {}) {
		super(message);
		this.status = status;
		this.body = body;
	}
}

/**
 * @template T
 * @param {string} path
 * @param {RequestInit & { fetch?: typeof fetch }} [init]
 * @returns {Promise<T>}
 */
export async function api(path, init = {}) {
	const { fetch: f = fetch, ...rest } = init;
	const res = await f('/api/v1' + path, {
		...rest,
		headers: rest.body ? { 'content-type': 'application/json', ...rest.headers } : rest.headers
	});
	if (!res.ok) {
		const body = await res.json().catch(() => ({}));
		throw new ApiError(res.status, body.message ?? res.statusText, body);
	}
	return res.json();
}

/** @param {string} path @param {unknown} body */
export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

/** @param {Record<string, string | number | null | undefined>} params */
export function qs(params) {
	const s = new URLSearchParams();
	for (const [k, v] of Object.entries(params)) if (v != null && v !== '') s.set(k, String(v));
	const str = s.toString();
	return str ? '?' + str : '';
}

/**
 * @template {{ id: string, type?: string }} T
 * @param {T[]} list
 * @param {T[]} more
 */
export function appendUnique(list, more) {
	const seen = new Set(list.map((x) => (x.type ?? '') + x.id));
	return [...list, ...more.filter((x) => !seen.has((x.type ?? '') + x.id))];
}
