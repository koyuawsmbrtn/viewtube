import { json } from '@sveltejs/kit';
import { authedClient, isTvSession } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { cachedSubscriptions } from '#lib/server/tv.js';
import { webSubscriptions } from '#lib/server/guide.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const sid = sessionId(cookies, url);
	const yt = sid ? await authedClient(sid).catch(() => null) : null;
	if (!sid || !yt) return json({ channels: [], live: [] });
	const value = await cachedSubscriptions(yt, sid, isTvSession(sid) ? undefined : webSubscriptions);
	return json(value);
}
