import { clientFor } from './yt.js';
import { withoutBlocked } from './blocklist.js';

/** @param {any} t */
const text = (t) => (t ? (t.simpleText ?? t.content ?? (t.runs ?? []).map((/** @type {any} */ r) => r.text).join('')) : '');

/** @param {any} node @param {string} key @param {any[]} [out] @returns {any[]} */
function findAll(node, key, out = []) {
	if (Array.isArray(node)) for (const v of node) findAll(v, key, out);
	else if (node && typeof node === 'object') {
		if (key in node) out.push(node[key]);
		for (const v of Object.values(node)) findAll(v, key, out);
	}
	return out;
}

/** @param {any[] | undefined} thumbs */
const largest = (thumbs) => [...(thumbs ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? '';

/** @param {any} g */
function video(g) {
	const byline = g.shortBylineText?.runs?.[0];
	const overlay = (g.thumbnailOverlays ?? []).find((/** @type {any} */ o) => o.thumbnailOverlayTimeStatusRenderer)?.thumbnailOverlayTimeStatusRenderer;
	const badge = (g.badges ?? []).map((/** @type {any} */ b) => b.metadataBadgeRenderer).find((/** @type {any} */ b) => b?.icon?.iconType === 'STAR_SHOOTING');
	return {
		type: /** @type {const} */ ('video'),
		id: g.videoId,
		title: text(g.title),
		author: text(g.shortBylineText),
		authorId: byline?.navigationEndpoint?.browseEndpoint?.browseId ?? '',
		authorThumbnail: largest(g.channelThumbnail?.thumbnails),
		thumbnail: `https://i.ytimg.com/vi/${g.videoId}/mqdefault.jpg`,
		duration: text(overlay?.text),
		views: text(g.viewCountText ?? g.shortViewCountText),
		published: text(g.publishedTimeText),
		live: overlay?.style === 'LIVE',
		rank: badge?.label ?? ''
	};
}

/** @param {any} l */
function playlist(l) {
	const meta = l.metadata?.lockupMetadataViewModel;
	const thumb = l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
	const count = findAll(thumb?.overlays, 'thumbnailBadgeViewModel')[0]?.text ?? '';
	return {
		type: /** @type {const} */ ('playlist'),
		id: l.contentId,
		title: text(meta?.title),
		author: text(meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text),
		authorId: '',
		thumbnail: largest(thumb?.image?.sources),
		videoCount: count,
		mix: false
	};
}

/** @param {any} s */
function shelfItems(s) {
	const videos = findAll(s.content, 'gridVideoRenderer').filter((g) => g.videoId).map(video);
	const lists = findAll(s.content, 'lockupViewModel').filter((l) => l.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' && l.contentId).map(playlist);
	return withoutBlocked([...videos, ...lists]);
}

/** @param {any} p */
function hero(p) {
	const id = p.navigationEndpoint?.watchEndpoint?.videoId ?? p.actionButton?.buttonRenderer?.navigationEndpoint?.watchEndpoint?.videoId;
	if (!id) return null;
	return {
		id,
		title: text(p.title),
		description: text(p.description),
		action: text(p.actionButton?.buttonRenderer?.text),
		image: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
		fallback: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
	};
}

/** @param {string | undefined} sid @param {string | null} params */
export async function charts(sid, params) {
	const yt = await clientFor(sid);
	const res = /** @type {any} */ (await yt.actions.execute('/browse', { browseId: 'FEhype_leaderboard', ...(params ? { params } : {}), parse: false }));
	const data = res?.data ?? {};
	const tabs = findAll(data, 'tabRenderer').map((t) => ({
		label: t.title ?? '',
		params: t.endpoint?.browseEndpoint?.params ?? '',
		selected: !!t.selected
	}));
	const shelves = findAll(data, 'shelfRenderer')
		.map((s) => {
			const all = s.menu?.menuRenderer?.topLevelButtons?.[0]?.buttonRenderer;
			return {
				title: text(s.title),
				more: text(all?.text),
				playlistId: (all?.navigationEndpoint?.browseEndpoint?.browseId ?? '').replace(/^VL/, ''),
				items: shelfItems(s)
			};
		})
		.filter((s) => s.items.length);
	const heroes = withoutBlocked(findAll(data, 'defaultPromoPanelRenderer').map(hero).filter(Boolean).map((h) => ({ ...h, type: 'video' })));
	const header = findAll(data, 'pageHeaderViewModel')[0];
	return { title: text(header?.title?.dynamicTextViewModel?.text), tabs, hero: heroes, shelves };
}
