import { json, error } from '@sveltejs/kit';
import { authedClient, isTvSession, normalizeAll } from '#lib/server/yt.js';
import { tvBrowse } from '#lib/server/tv.js';
import { sessionId } from '#lib/server/auth.js';

/** The signed-in user's playlists. */
/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const sid = sessionId(cookies, url);
	const yt = await authedClient(sid);
	if (!yt) return json({ playlists: [] });
	if (isTvSession(sid)) {
		// Watch later and Liked have their own places in the UI.
		const { items } = await tvBrowse(yt, { browseId: 'FEplaylist_aggregation' });
		return json({ playlists: items.filter((p) => p.type === 'playlist' && p.id !== 'WL' && p.id !== 'LL') });
	}
	const feed = /** @type {any} */ (await yt.getPlaylists());
	return json({ playlists: normalizeAll(feed.playlists ?? feed.contents ?? []).filter((p) => p.type === 'playlist') });
}

/** Create a playlist: { title, videoIds, privacy }. */
/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const yt = await authedClient(sessionId(cookies, url));
	if (!yt) error(401, 'Not signed in');
	const { title, videoIds = [], privacy = 'PRIVATE' } = await request.json();
	if (!title?.trim()) error(400, 'Missing title');
	const r = await yt.playlist.create(title.trim(), videoIds, privacy);
	return json({ id: r.playlist_id });
}
