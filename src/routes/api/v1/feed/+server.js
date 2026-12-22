import { json, error } from '@sveltejs/kit';
import { authedClient, client, isTvSession, normalizeAll, remember, recall } from '#lib/server/yt.js';
import { tvBrowse, tvSubscriptions } from '#lib/server/tv.js';
import { sessionId } from '#lib/server/auth.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { region, parseDuration } from '#lib/server/yt.js';
import { mixPage, mixContinuation, subscriptionPool, unseen } from '#lib/server/homeMix.js';
import { ownerKey, hiddenIds, withoutHidden } from '#lib/server/hidden.js';

const CHIPS = ['all', 'music', 'gaming', 'news', 'sports', 'movies', 'podcasts', 'learning', 'comedy', 'cooking'];
/** @type {Record<string, () => string>} */
const TOPIC_QUERY = {
	music: m.chip_music,
	gaming: m.chip_gaming,
	news: m.chip_news,
	sports: m.chip_sports,
	movies: m.chip_movies,
	podcasts: m.chip_podcasts,
	learning: m.chip_learning,
	comedy: m.chip_comedy,
	cooking: m.chip_cooking
};
const ALL_MIX = ['music', 'gaming', 'news', 'sports', 'movies', 'comedy'];

/** @type {Map<string, { at: number, value: any }>} */
const trendingCache = new Map();

/** @param {any} v */
const notShortOrLive = (v) => v.type === 'video' && !v.live && (!v.duration || parseDuration(v.duration) > 60);

/** @param {string} topic */
async function topVideos(topic) {
	const yt = await client();
	const s = /** @type {any} */ (await yt.search(TOPIC_QUERY[topic](), { type: 'video', upload_date: 'week', prioritize: 'popularity' }));
	return normalizeAll(s.results ?? []).filter(notShortOrLive);
}

/** @param {string | null} chip */
async function trending(chip) {
	const key = `${getLocale()}:${region()}:${chip ?? 'all'}`;
	const hit = trendingCache.get(key);
	if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.value;

	const topics = chip && chip !== 'all' && TOPIC_QUERY[chip] ? [chip] : ALL_MIX;
	const lists = await Promise.all(topics.map((t) => topVideos(t).catch(() => [])));
	/** @type {any[]} */
	const videos = [];
	const seen = new Set();
	for (let i = 0; lists.some((l) => l[i]); i++) {
		for (const l of lists) if (l[i] && !seen.has(l[i].id)) (seen.add(l[i].id), videos.push(l[i]));
	}
	const value = { chips: CHIPS.map((id) => ({ id, label: (TOPIC_QUERY[id] ?? m.chip_all)() })), videos, continuation: null, region: region() };
	trendingCache.set(key, { at: Date.now(), value });
	return value;
}

/** @param {string} s */
const unescape = (s) =>
	s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** @param {string} id */
async function rss(id) {
	const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`).catch(() => null);
	if (!r?.ok) return [];
	const xml = await r.text();
	const author = unescape(xml.match(/<author>\s*<name>([^<]*)<\/name>/)?.[1] ?? '');
	return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
		const vid = e.match(/<yt:videoId>([^<]+)/)?.[1] ?? '';
		return {
			type: 'video',
			id: vid,
			title: unescape(e.match(/<title>([^<]*)/)?.[1] ?? ''),
			author,
			authorId: id,
			thumbnail: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
			duration: '',
			views: e.match(/views="(\d+)"/)?.[1] ? Number(e.match(/views="(\d+)"/)?.[1]).toLocaleString('en') + ' views' : '',
			published: e.match(/<published>([^<]+)/)?.[1] ?? '',
			live: false,
			isShort: false
		};
	});
}

/**
 * @param {string | undefined} sid
 * @param {string} token
 * @returns {Promise<{ videos: any[], continuation: string | null }>}
 */
async function nextPage(sid, token) {
	if (token.startsWith('tv:')) {
		const yt = await authedClient(sid);
		if (!yt) error(401, 'Not signed in');
		const page = await tvBrowse(yt, { continuation: token.slice(3) });
		return { videos: page.items, continuation: page.continuation && `tv:${page.continuation}` };
	}
	const prev = recall(token);
	if (!prev) error(410, 'Continuation expired');
	const page = await prev.getContinuation();
	return { videos: normalizeAll(page.videos ?? page.contents ?? []), continuation: page.has_continuation ? remember(page) : null };
}

/** @param {any} yt */
async function subscriptionVideos(yt) {
	try {
		const f = /** @type {any} */ (await yt.getSubscriptionsFeed());
		return normalizeAll(f.videos ?? f.contents ?? []);
	} catch {
		return [];
	}
}

/**
 * @param {URL} url
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @returns {Promise<{ videos: any[], continuation: string | null, [key: string]: any }>}
 */
async function feed(url, cookies) {
	const sid = sessionId(cookies, url);
	const token = url.searchParams.get('continuation');
	if (token?.startsWith('mix:')) {
		const page = await mixContinuation(token.slice(4), (next) => nextPage(sid, next));
		if (!page) error(410, 'Continuation expired');
		return page;
	}
	if (token) return await nextPage(sid, token);

	const type = url.searchParams.get('type') ?? 'home';
	const yt = await authedClient(sid).catch(() => null);

	if (yt && isTvSession(sid)) {
		if (type === 'subscriptions') {
			const page = await tvBrowse(yt, { browseId: 'FEsubscriptions' }).catch(() => null);
			if (page) return { videos: page.items, continuation: page.continuation && `tv:${page.continuation}` };
		} else {
			const chip = url.searchParams.get('chip') ?? 'all';
			const chips = [
				{ id: 'all', label: m.chip_all() },
				{ id: 'live', label: m.chip_live() },
				...CHIPS.filter((c) => c !== 'all').map((id) => ({ id, label: TOPIC_QUERY[id]() })),
				{ id: 'recent', label: m.chip_recent() },
				{ id: 'watched', label: m.chip_watched() }
			];
			if (TOPIC_QUERY[chip]) return { ...(await trending(chip)), chips, personalized: true };
			if (chip === 'live') {
				const { live } = await tvSubscriptions(yt).catch(() => ({ live: [] }));
				const videos = live.map((l) => ({ type: 'video', id: l.videoId, title: l.title, author: l.channel, authorId: l.channelId, authorThumbnail: l.avatar, thumbnail: `https://i.ytimg.com/vi/${l.videoId}/hqdefault.jpg`, duration: '', views: l.viewers, published: '', live: true }));
				return { chips, videos, continuation: null, personalized: true };
			}
			if (chip === 'all') {
				const [page, subs] = await Promise.all([
					tvBrowse(yt, { browseId: 'FEwhat_to_watch' }).catch(() => null),
					tvBrowse(yt, { browseId: 'FEsubscriptions' }).catch(() => null)
				]);
				if (page?.items.length || subs?.items.length) {
					const mixed = mixPage(page?.items ?? [], subscriptionPool(subs?.items ?? []), page?.continuation ? `tv:${page.continuation}` : null);
					return { chips, ...mixed, personalized: true };
				}
			}
			const browseId = { recent: 'FEsubscriptions', watched: 'FEhistory' }[chip] ?? 'FEwhat_to_watch';
			const page = await tvBrowse(yt, { browseId }).catch(() => null);
			if (page?.items.length) {
				const videos = chip === 'watched' ? page.items : page.items.filter(unseen);
				return { chips, videos, continuation: page.continuation && `tv:${page.continuation}`, personalized: true };
			}
		}
	}

	if (type === 'subscriptions') {
		if (yt && !isTvSession(sid)) {
			const f = /** @type {any} */ (await yt.getSubscriptionsFeed());
			return { videos: normalizeAll(f.videos ?? f.contents ?? []), continuation: f.has_continuation ? remember(f) : null };
		}
		const ids = (url.searchParams.get('channels') ?? '').split(',').filter((c) => /^UC[\w-]{22}$/.test(c)).slice(0, 100);
		const all = (await Promise.all(ids.map(rss))).flat();
		all.sort((a, b) => b.published.localeCompare(a.published));
		return { videos: all.slice(0, 120), continuation: null };
	}

	const chip = url.searchParams.get('chip');
	if (yt && !isTvSession(sid)) {
		/** @type {any} */
		let f = await yt.getHomeFeed();
		const opensPrompt = (/** @type {any} */ c) => c.endpoint?.payload?.command?.showReloadUiCommand?.content?.ghostGridViewModel?.numRows === 0;
		const nodes = (f.filter_nodes?.primary_filters ?? []).filter((/** @type {any} */ c) => (c.is_selected ?? c.selected) || ((c.endpoint ?? c.tap_command) && !opensPrompt(c)));
		const label = (/** @type {any} */ c) => String(c.text ?? c.title ?? '');
		const usable = nodes.filter((/** @type {any} */ c) => label(c) && !/shorts/i.test(label(c)));
		const selected = usable.find((/** @type {any} */ c) => c.is_selected ?? c.selected);
		const ordered = selected ? [selected, ...usable.filter((/** @type {any} */ c) => c !== selected)] : usable;
		const chipList = ordered.map((/** @type {any} */ c) => ({ id: label(c), label: label(c) }));
		const wanted = chip ? usable.find((/** @type {any} */ c) => label(c) === chip) : null;
		const mixing = !wanted || wanted === selected;
		if (!mixing) f = await f.getFilteredFeed(wanted);
		const subs = mixing ? await subscriptionVideos(yt) : [];
		const recs = normalizeAll(f.videos ?? f.contents ?? []);
		const next = f.has_continuation ? remember(f) : null;
		if (recs.length || subs.length) {
			const page = mixing ? mixPage(recs, subscriptionPool(subs), next) : { videos: recs.filter(unseen), continuation: next };
			return { chips: chipList, ...page, personalized: true };
		}
	}

	return { ...(await trending(chip)), personalized: false };
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const [page, owner] = await Promise.all([feed(url, cookies), ownerKey(sessionId(cookies, url))]);
	return json({ ...page, videos: withoutHidden(page.videos ?? [], hiddenIds(owner)) });
}
