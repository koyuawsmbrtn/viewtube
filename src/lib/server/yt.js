import { createHash } from 'node:crypto';
import { Innertube, ClientType, Log, UniversalCache } from 'youtubei.js';
import { getSession, updateTokens } from './auth.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { getRequestEvent } from '$app/server';
import { withoutBlocked } from './blocklist.js';
import { egressVersion } from './egress.js';
import './jsruntime.js';

Log.setLevel(Log.Level.NONE);

/** @type {Map<string, Promise<Innertube>>} */
const anon = new Map();
/** @type {Map<string, Promise<Innertube>>} */
const authed = new Map();
let seenEgressVersion = egressVersion();

function syncEgressVersion() {
	const v = egressVersion();
	if (v !== seenEgressVersion) {
		seenEgressVersion = v;
		anon.clear();
		authed.clear();
	}
}

export function hl() {
	const locale = getLocale();
	return { he: 'iw' }[/** @type {string} */ (locale)] ?? locale;
}

/**
 * @param {Map<string, Promise<Innertube>>} map
 * @param {string} key
 * @param {() => Promise<Innertube>} create
 */
function cached(map, key, create) {
	let c = map.get(key);
	if (!c) {
		c = create();
		map.set(key, c);
		c.catch(() => map.delete(key));
	}
	return c;
}

export function region() {
	try {
		const { cookies, request } = getRequestEvent();
		const chosen = cookies.get('vt_gl');
		if (chosen && /^[A-Z]{2}$/.test(chosen)) return chosen;
		const accept = request.headers.get('accept-language') ?? '';
		const match = accept.match(/^[a-z]{2,3}-([A-Z]{2})\b/) ?? String(getLocale()).match(/-([A-Z]{2})$/);
		if (match) return match[1];
	} catch {}
	return 'US';
}

export function client() {
	syncEgressVersion();
	const lang = hl();
	const location = region();
	return cached(anon, `${lang}:${location}`, () =>
		Innertube.create({ lang, location, generate_session_locally: true, cache: new UniversalCache(false) })
	);
}

/**
 * @param {string | undefined} sid
 * @returns {Promise<Innertube | null>}
 */
export async function authedClient(sid) {
	syncEgressVersion();
	const s = getSession(sid);
	if (!sid || !s || (!s.cookie && !s.tokens)) return null;
	const lang = hl();
	const key = `${sid}:${fingerprint(s)}:${lang}`;
	authedSeen.set(key, Date.now());
	sweepAuthed();
	return cached(authed, key, async () => {
		const yt = await Innertube.create({
			lang,
			location: region(),
			cookie: s.cookie,
			generate_session_locally: !s.cookie,
			...(s.cookie ? {} : { client_type: ClientType.TV }),
			cache: new UniversalCache(false)
		});
		if (s.tokens && !s.cookie) {
			yt.session.on('update-credentials', ({ credentials }) => updateTokens(sid, credentials));
			await yt.session.signIn(s.tokens);
		}
		return yt;
	});
}

/** @param {string | undefined} sid */
export function isTvSession(sid) {
	const s = getSession(sid);
	return !!s?.tokens && !s.cookie;
}

/** @param {string | undefined} sid */
export async function clientFor(sid) {
	if (isTvSession(sid)) return client();
	return (await authedClient(sid).catch(() => null)) ?? (await client());
}

export function forgetAuthed(/** @type {string} */ sid) {
	for (const key of authed.keys()) if (key.startsWith(sid + ':')) {
		authed.delete(key);
		authedSeen.delete(key);
	}
}

/** @type {Map<string, number>} */
const authedSeen = new Map();
const AUTHED_IDLE = 30 * 60 * 1000;
let lastSweep = 0;

function sweepAuthed() {
	const now = Date.now();
	if (now - lastSweep < 60_000) return;
	lastSweep = now;
	for (const [key, at] of authedSeen) {
		if (now - at < AUTHED_IDLE) continue;
		authedSeen.delete(key);
		authed.delete(key);
	}
}

/** @param {{ cookie?: string, tokens?: any }} s */
function fingerprint(s) {
	return createHash('sha256').update(s.cookie ?? s.tokens?.refresh_token ?? '').digest('base64url').slice(0, 16);
}

/**
 * @param {Innertube} yt
 * @param {'like' | 'dislike' | 'removelike'} kind
 * @param {string} videoId
 */
export function rateVideo(yt, kind, videoId) {
	return yt.actions.execute(`/like/${kind}`, { target: { videoId } });
}

/** @type {Map<string, {value: any, expires: number}>} */
const store = new Map();
const TTL = 30 * 60 * 1000;

/** @param {any} value */
export function remember(value) {
	const token = crypto.randomUUID();
	store.set(token, { value, expires: Date.now() + TTL });
	if (store.size > 2000) {
		const now = Date.now();
		for (const [k, v] of store) if (v.expires < now || store.size > 1500) store.delete(k);
	}
	return token;
}

/** @param {string | null} token */
export function recall(token) {
	if (!token) return null;
	const hit = store.get(token);
	if (!hit || hit.expires < Date.now()) return null;
	return hit.value;
}

/** @param {any} t */
const txt = (t) => (t == null ? '' : typeof t === 'string' ? t : (t.text ?? t.toString?.() ?? ''));

/** @param {any[] | undefined} thumbs */
function bestThumb(thumbs) {
	if (!thumbs?.length) return '';
	const t = [...thumbs].sort((a, b) => (b.width || 0) - (a.width || 0))[0];
	return t.url?.startsWith('//') ? 'https:' + t.url : t.url;
}

/** @param {any[] | undefined} badges */
const hasMembersBadge = (badges) =>
	(badges ?? []).some((/** @type {any} */ b) => /MEMBERS_ONLY/.test(b?.style ?? '') || /MEMBERS_ONLY/.test(b?.icon_type ?? ''));

/** @param {string} s */
export function parseDuration(s) {
	if (!s) return 0;
	return s
		.split(':')
		.map(Number)
		.reduce((acc, n) => acc * 60 + (isNaN(n) ? 0 : n), 0);
}

/** @param {any} item */
export function normalize(item) {
	if (!item) return null;
	switch (item.type) {
		case 'Video':
		case 'CompactVideo':
		case 'GridVideo':
		case 'PlaylistVideo': {
			const id = item.video_id ?? item.id;
			if (!id) return null;
			return {
				type: 'video',
				id,
				title: txt(item.title),
				author: item.author?.name ?? txt(item.short_byline_text),
				authorId: item.author?.id ?? '',
				authorThumbnail: bestThumb(item.author?.thumbnails),
				thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
				duration: txt(item.length_text ?? item.duration?.text),
				views: txt(item.short_view_count ?? item.view_count),
				published: txt(item.published),
				live: !!item.is_live,
				upcoming: !!item.upcoming,
				startsAt: item.upcoming instanceof Date ? item.upcoming.getTime() : undefined,
				membersOnly: hasMembersBadge(item.badges),
				watched: watchedPercent(item)
			};
		}
		case 'LockupView': {
			if (item.content_type !== 'VIDEO') return normalizePlaylistLockup(item);
			const id = item.content_id;
			const rows = item.metadata?.metadata?.metadata_rows ?? [];
			const parts = rows.map((/** @type {any} */ r) =>
				(r.metadata_parts ?? []).map((/** @type {any} */ p) => txt(p.text))
			);
			const badges =
				item.content_image?.overlays?.flatMap((/** @type {any} */ o) => o.badges ?? []) ?? [];
			const authorEndpoint = rows[0]?.metadata_parts?.[0]?.text?.runs?.[0]?.endpoint;
			const hasAuthor = rows.length > 1;
			const stats = hasAuthor ? parts[1] ?? [] : parts[0] ?? [];
			const upcomingBadge = badges.find((/** @type {any} */ b) => b.text && !/\d/.test(b.text) && /DEFAULT/.test(b.badge_style ?? ''));
			return {
				type: 'video',
				id,
				title: txt(item.metadata?.title),
				author: hasAuthor ? parts[0]?.[0] ?? '' : '',
				authorId: authorEndpoint?.payload?.browseId ?? '',
				thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
				duration: badges.map((/** @type {any} */ b) => b.text).find((/** @type {string} */ t) => /\d:\d/.test(t ?? '')) ?? '',
				views: upcomingBadge ? '' : stats[0] ?? '',
				published: upcomingBadge ? stats[0] ?? '' : stats[1] ?? '',
				live: !upcomingBadge && badges.some((/** @type {any} */ b) => /LIVE/i.test(b.text ?? '') || b.badge_style?.includes('LIVE')),
				upcoming: !!upcomingBadge,
				badge: upcomingBadge?.text,
				membersOnly: rows.some((/** @type {any} */ r) => hasMembersBadge(r.badges)) || hasMembersBadge(badges),
				watched: watchedPercent(item)
			};
		}
		case 'Channel':
		case 'GridChannel': {
			const a = txt(item.subscriber_count ?? item.subscribers);
			const b = txt(item.video_count ?? item.videos);
			const handleFirst = a.startsWith('@');
			const thumb = bestThumb(item.author?.thumbnails ?? item.thumbnails);
			return {
				type: 'channel',
				id: item.id ?? item.author?.id,
				title: item.author?.name ?? txt(item.title),
				thumbnail: thumb.startsWith('//') ? 'https:' + thumb : thumb,
				handle: handleFirst ? a : '',
				subscribers: handleFirst ? b : a,
				videoCount: handleFirst ? '' : b,
				description: txt(item.description_snippet)
			};
		}
		default:
			return null;
	}
}

/** @param {any} item @returns {number | undefined} */
function watchedPercent(item) {
	const resume = (item.thumbnail_overlays ?? []).find((/** @type {any} */ o) => o.percent_duration_watched != null);
	if (resume) return Number(resume.percent_duration_watched) || 0;
	for (const o of item.content_image?.overlays ?? []) {
		if (o.progress_bar?.start_percent != null) return Number(o.progress_bar.start_percent) || 0;
	}
	return undefined;
}

/** @param {any} item */
function normalizePlaylistLockup(item) {
	const id = item.content_id;
	if (!id || item.content_type === 'CHANNEL') return null;
	const img = item.content_image?.primary_thumbnail ?? item.content_image;
	const badges = (img?.overlays ?? []).flatMap((/** @type {any} */ o) => o.badges ?? []);
	const rows = item.metadata?.metadata?.metadata_rows ?? [];
	const first = (rows[0]?.metadata_parts ?? []).map((/** @type {any} */ p) => txt(p.text));
	const endpoint = rows[0]?.metadata_parts?.[0]?.text?.runs?.[0]?.endpoint;
	return {
		type: 'playlist',
		id,
		title: txt(item.metadata?.title),
		author: first[0] ?? '',
		authorId: endpoint?.payload?.browseId ?? '',
		thumbnail: bestThumb(img?.image),
		videoCount: badges.map((/** @type {any} */ b) => b.text).find(Boolean) ?? '',
		mix: id.startsWith('RD')
	};
}

const SHORTS = new Set(['ShortsLockupView', 'ReelShelf', 'ReelItem']);

/** @param {any[]} items */
export function normalizeAll(items) {
	/** @type {any[]} */
	const out = [];
	const seen = new Set();
	for (const it of items ?? []) {
		if (SHORTS.has(it?.type) || SHORTS.has(it?.content?.type)) continue;
		const nested = it?.contents ?? it?.items ?? it?.content?.items;
		if (Array.isArray(nested) && !['Video', 'LockupView', 'Channel', 'PlaylistVideo'].includes(it.type)) {
			if (/shorts/i.test(txt(it.title ?? it.header?.title))) continue;
			for (const n of normalizeAll(nested)) {
				if (!seen.has(n.type + n.id)) {
					seen.add(n.type + n.id);
					out.push(n);
				}
			}
			continue;
		}
		const n = normalize(it?.content?.type ? it.content : it);
		if (n && !seen.has(n.type + n.id)) {
			seen.add(n.type + n.id);
			out.push(n);
		}
	}
	return withoutBlocked(out);
}

/** @param {any} endpoint */
function commentAction(endpoint) {
	const action = endpoint?.payload?.action;
	return /comment\/perform_comment_action$/.test(endpoint?.metadata?.api_url ?? '') && typeof action === 'string' ? action : undefined;
}

/** @param {string} action */
export const readCommentAction = (action) => (/^[\w%=+/-]{8,2000}$/.test(action) ? action : null);

/** @param {any} c */
export function normalizeComment(c) {
	return {
		liked: c.like_command ? !!c.is_liked : undefined,
		likeAction: commentAction(c.like_command),
		unlikeAction: commentAction(c.unlike_command),
		id: c.comment_id,
		author: c.author?.name ?? '',
		authorId: c.author?.id ?? '',
		authorThumbnail: bestThumb(c.author?.thumbnails),
		isOwner: !!c.author_is_channel_owner,
		pinned: !!c.is_pinned,
		hearted: !!c.is_hearted,
		content: txt(c.content),
		published: c.published_time ?? '',
		likes: (c.is_liked ? c.like_count_liked : c.like_count) ?? c.like_count ?? '',
		likeCounts: c.like_count_liked ? { off: c.like_count ?? '', on: c.like_count_liked } : undefined,
		replyCount: Number(String(c.reply_count ?? '0').replace(/\D/g, '')) || 0
	};
}

/**
 * @param {Innertube} yt
 * @param {any} endpoint
 */
export async function fetchReplies(yt, endpoint) {
	const res = /** @type {any} */ (await endpoint.call(yt.actions, { parse: true }));
	/** @type {any[]} */
	const items = (res.on_response_received_endpoints ?? []).flatMap((/** @type {any} */ e) => e.contents ?? []);
	const more = items.find((i) => i.type === 'ContinuationItem');
	return {
		replies: items
			.map((i) => (i.type === 'CommentThread' ? i.comment : i))
			.filter((i) => i?.type === 'CommentView')
			.map(normalizeComment),
		next: more ? (more.button?.endpoint ?? more.endpoint) : null
	};
}

/** @param {any} thread */
export function repliesEndpoint(thread) {
	const d = thread.comment_replies_data;
	const item = [...(d?.contents ?? []), ...(d?.sub_threads ?? [])].find((i) => i.type === 'ContinuationItem');
	return item ? (item.button?.endpoint ?? item.endpoint) : null;
}
