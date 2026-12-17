import { json, error } from '@sveltejs/kit';
import { clientFor, authedClient, isTvSession, normalizeAll, remember, recall } from '#lib/server/yt.js';
import { tvRequest } from '#lib/server/tv.js';
import { sessionId } from '#lib/server/auth.js';

/** @param {any} arr */
const best = (arr) => [...(arr ?? [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url ?? '';

/**
 * "About" details: links, country, join date, totals. Link targets are
 * unwrapped from YouTube's redirect tracker.
 * @param {any} ch
 */
async function about(ch) {
	const a = /** @type {any} */ (await ch.getAbout().catch(() => null))?.metadata;
	if (!a) return null;
	const str = (/** @type {any} */ t) => t?.toString?.() ?? '';
	return {
		description: str(a.description),
		country: str(a.country),
		joined: str(a.joined_date),
		views: str(a.view_count),
		subscribers: str(a.subscriber_count),
		videos: str(a.video_count),
		url: str(a.canonical_channel_url).replace(/^http:/, 'https:'),
		links: (a.links ?? []).map((/** @type {any} */ l) => {
			const target = l.link?.runs?.[0]?.endpoint?.payload?.url ?? l.link?.endpoint?.payload?.url ?? '';
			let href = target;
			try {
				const u = new URL(target, 'https://www.youtube.com');
				href = u.pathname === '/redirect' ? (u.searchParams.get('q') ?? target) : u.href;
			} catch {}
			return { title: str(l.title), text: str(l.link), href, icon: l.favicon?.[0]?.url ?? '' };
		})
	};
}

/**
 * A channel tab sorted by newest, popular or oldest, using YouTube's own sort
 * chips (always in that order, titled in the user's language).
 * @param {any} page
 * @param {'newest' | 'popular' | 'oldest'} sort
 */
async function sorted(page, sort) {
	if (sort === 'newest') return page;
	const title = page.filters?.[{ popular: 1, oldest: 2 }[sort]];
	return title ? page.applyFilter(title) : page;
}

/** @type {Map<string, { at: number, videoId: string | null }>} */
const liveCache = new Map();

/**
 * The stream this channel is live with right now, if any.
 * @param {string} id
 * @param {any} ch
 * @param {any} [streams]
 */
async function liveNow(id, ch, streams) {
	const hit = liveCache.get(id);
	if (hit && Date.now() - hit.at < 120_000) return hit.videoId;
	const page = streams ?? (await ch.getLiveStreams().catch(() => null));
	const video = normalizeAll(page?.videos ?? page?.contents ?? []).find((v) => v.type === 'video' && v.live);
	const videoId = video?.id ?? null;
	if (liveCache.size > 2000) liveCache.clear();
	liveCache.set(id, { at: Date.now(), videoId });
	return videoId;
}

/** @param {string | undefined} sid @param {string} id @param {any} ch */
async function subscribedTo(sid, id, ch) {
	if (!sid) return null;
	if (isTvSession(sid)) {
		const yt = await authedClient(sid);
		const data = yt && (await tvRequest(yt, '/browse', { browseId: id }).catch(() => null));
		const m = /"subscribed":(true|false)/.exec(JSON.stringify(data ?? {}));
		return m ? m[1] === 'true' : null;
	}
	const m = /"subscribed":(true|false)/.exec(JSON.stringify(ch.page ?? {}));
	return m ? m[1] === 'true' : null;
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	const token = url.searchParams.get('continuation');
	if (token) {
		const prev = recall(token);
		if (!prev) error(410, 'Continuation expired');
		const page = await prev.getContinuation();
		return json({ videos: normalizeAll(page.videos ?? page.contents ?? []), continuation: page.has_continuation ? remember(page) : null });
	}
	const sid = sessionId(cookies, url);
	const yt = await clientFor(sid);
	let id = params.id;
	if (id.startsWith('@')) {
		const r = /** @type {any} */ (await yt.resolveURL(`https://www.youtube.com/${id}`));
		id = r?.payload?.browseId;
		if (!id) error(404, 'Channel not found');
	}
	const ch = /** @type {any} */ (await yt.getChannel(id));
	const tab = url.searchParams.get('tab') === 'streams' ? 'streams' : 'videos';
	const sort = /** @type {'newest' | 'popular' | 'oldest'} */ (['popular', 'oldest'].includes(url.searchParams.get('sort') ?? '') ? url.searchParams.get('sort') : 'newest');
	const [page, info, subscribed] = await Promise.all([
		(tab === 'streams' ? ch.getLiveStreams() : ch.getVideos()).then((/** @type {any} */ p) => sorted(p, sort)).catch(() => null),
		about(ch),
		subscribedTo(sid, id, ch)
	]);
	const liveVideo = await liveNow(id, ch, tab === 'streams' ? page : undefined);
	const h = ch.header;
	const meta = ch.metadata ?? {};
	const rows = h?.content?.metadata?.metadata_rows ?? [];
	const parts = rows.flatMap((/** @type {any} */ r) => (r.metadata_parts ?? []).map((/** @type {any} */ p) => p.text?.toString() ?? ''));
	return json({
		id,
		title: meta.title ?? '',
		description: meta.description ?? '',
		avatar: best(meta.avatar ?? h?.content?.image?.avatar?.image),
		banner: best(h?.content?.banner?.image),
		handle: parts.find((/** @type {string} */ p) => p.startsWith('@')) ?? '',
		subscribers: parts.find((/** @type {string} */ p) => /subscriber/i.test(p)) ?? '',
		videoCount: parts.find((/** @type {string} */ p) => /video/i.test(p)) ?? '',
		about: info,
		subscribed,
		liveVideo,
		tab,
		sort,
		videos: normalizeAll(page?.videos ?? page?.contents ?? []),
		continuation: page?.has_continuation ? remember(page) : null
	});
}
