import { json, error } from '@sveltejs/kit';
import { authedClient, clientFor, isTvSession, normalizeAll, remember, recall } from '#lib/server/yt.js';
import { tvBrowse, tvRequest, parseTv } from '#lib/server/tv.js';
import { sessionId } from '#lib/server/auth.js';

const ID = /^(WL|LL|[\w-]{10,64})$/;

/** A playlist, including the private "WL" (Watch later) and "LL" (Liked) ones. */
/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	const token = url.searchParams.get('continuation');
	if (token?.startsWith('tv:')) {
		const yt = await authedClient(sessionId(cookies, url));
		if (!yt) error(401, 'Not signed in');
		const page = await tvBrowse(yt, { continuation: token.slice(3) });
		return json({ videos: page.items, continuation: page.continuation && `tv:${page.continuation}` });
	}
	if (token) {
		const prev = recall(token);
		if (!prev) error(410, 'Continuation expired');
		const page = await prev.getContinuation();
		return json({ videos: normalizeAll(page.items), continuation: page.has_continuation ? remember(page) : null });
	}
	if (!ID.test(params.id)) error(400, 'Bad playlist id');
	const sid = sessionId(cookies, url);
	if ((params.id === 'WL' || params.id === 'LL') && !(await authedClient(sid).catch(() => null))) {
		error(401, 'Sign in to see this playlist');
	}
	// Google sign-in: the account's own (and private) playlists via the TV app.
	const tvYt = isTvSession(sid) ? await authedClient(sid) : null;
	// Only the account's own lists: WL, LL and private "PL…" playlists. Mixes
	// ("RD…") and public playlists are read anonymously.
	const own = params.id === 'WL' || params.id === 'LL' || (params.id.startsWith('PL') && !(await isPublic(params.id)));
	const data = tvYt && own ? await tvRequest(tvYt, '/browse', { browseId: `VL${params.id}` }).catch(() => null) : null;
	if (data) {
		const { items, continuation } = parseTv(data);
		const head = JSON.stringify(data).match(/"entityMetadataRenderer":\{"title":\{"simpleText":"((?:[^"\\]|\\.)*)"/);
		return json({
			id: params.id,
			title: head ? JSON.parse(`"${head[1]}"`) : '',
			description: '',
			author: '',
			authorId: '',
			total: '',
			views: '',
			updated: '',
			privacy: '',
			videos: items.filter((v) => v.type === 'video'),
			continuation: continuation && `tv:${continuation}`
		});
	}
	// Mixes ("RD…") have no playlist page; YouTube only serves them as the
	// panel beside a video.
	if (params.id.startsWith('RD')) return json(await mix(params.id, url.searchParams.get('v')));

	const yt = await clientFor(sid);
	const pl = /** @type {any} */ (await yt.getPlaylist(params.id));
	const info = pl.info ?? {};
	return json({
		id: params.id,
		title: info.title ?? '',
		description: info.description ?? '',
		author: info.author?.name ?? '',
		authorId: info.author?.id ?? '',
		total: info.total_items ?? '',
		views: info.views ?? '',
		updated: info.last_updated ?? '',
		privacy: info.privacy ?? '',
		videos: normalizeAll(pl.items),
		continuation: pl.has_continuation ? remember(pl) : null
	});
}

/** @param {any} t */
const txt = (t) => t?.simpleText ?? t?.runs?.map((/** @type {any} */ r) => r.text).join('') ?? '';

/**
 * A mix, read from the watch-next panel.
 * @param {string} id @param {string | null} videoId the video the mix was opened from
 */
async function mix(id, videoId) {
	const yt = await clientFor(undefined);
	const r = await yt.actions.execute('/next', { playlistId: id, ...(videoId && /^[\w-]{11}$/.test(videoId) ? { videoId } : {}) });
	/** @type {any} */
	let panel = null;
	/** @type {any[]} */
	const items = [];
	const walk = (/** @type {any} */ o) => {
		if (Array.isArray(o)) o.forEach(walk);
		else if (o && typeof o === 'object')
			for (const [k, v] of Object.entries(o)) {
				if (k === 'playlistPanelRenderer') panel ??= v;
				if (k === 'playlistPanelVideoRenderer') items.push(v);
				walk(v);
			}
	};
	walk(/** @type {any} */ (r).data);
	const seen = new Set();
	const videos = items
		.filter((v) => v.videoId && !seen.has(v.videoId) && seen.add(v.videoId))
		.map((v) => ({
			type: 'video',
			id: v.videoId,
			title: txt(v.title),
			author: txt(v.shortBylineText ?? v.longBylineText),
			authorId: (v.shortBylineText ?? v.longBylineText)?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? '',
			thumbnail: v.thumbnail?.thumbnails?.at(-1)?.url ?? '',
			duration: txt(v.lengthText),
			views: '',
			published: '',
			live: !v.lengthText
		}));
	if (!videos.length) error(404, 'Mix unavailable');
	return {
		id,
		title: txt(panel?.title) || panel?.title || 'Mix',
		description: '',
		author: txt(panel?.ownerName) || 'YouTube',
		authorId: '',
		total: String(videos.length),
		views: '',
		updated: '',
		privacy: '',
		mix: true,
		videos,
		continuation: null
	};
}

/** Whether the anonymous client can open the playlist. @param {string} id */
async function isPublic(id) {
	try {
		const yt = await clientFor(undefined);
		return !!(await yt.getPlaylist(id)).items?.length;
	} catch {
		return false;
	}
}

/** { action: 'add' | 'remove', videoId } on one of the user's playlists. */
/** @type {import('./$types').RequestHandler} */
export async function POST({ params, url, cookies, request }) {
	const yt = await authedClient(sessionId(cookies, url));
	if (!yt) error(401, 'Not signed in');
	if (!ID.test(params.id)) error(400, 'Bad playlist id');
	const { action, videoId } = await request.json();
	if (!/^[\w-]{11}$/.test(videoId)) error(400, 'Bad video id');
	try {
		if (action === 'add') await yt.playlist.addVideos(params.id, [videoId]);
		else if (action === 'remove') await yt.playlist.removeVideos(params.id, [videoId]);
		else error(400, 'Unknown action');
	} catch (e) {
		if (/** @type {any} */ (e)?.status) throw e;
		error(502, /** @type {Error} */ (e).message);
	}
	return json({ ok: true });
}
