import { json } from '@sveltejs/kit';
import { authedClient, isTvSession } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { tvSubscribed } from '#lib/server/tv.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const sid = sessionId(cookies, url);
	const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').filter((id) => /^UC[\w-]{22}$/.test(id)))].slice(0, 40);
	if (!sid || !isTvSession(sid) || !ids.length) return json({});
	const yt = await authedClient(sid);
	if (!yt) return json({});
	return json(await tvSubscribed(yt, sid, ids));
}
