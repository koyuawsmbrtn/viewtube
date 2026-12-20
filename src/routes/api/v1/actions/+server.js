import { json, error } from '@sveltejs/kit';
import { authedClient, rateVideo } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { forgetSubscriptions, rememberSubscribed } from '#lib/server/tv.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	const yt = await authedClient(sid);
	if (!yt) error(401, 'Not signed in');
	const { action, id } = await request.json();
	if (typeof id !== 'string' || !/^[\w-]{11}$|^UC[\w-]{22}$/.test(id)) error(400, 'Bad id');
	const i = yt.interact;
	const run = {
		like: () => rateVideo(yt, 'like', id),
		dislike: () => rateVideo(yt, 'dislike', id),
		removeRating: () => rateVideo(yt, 'removelike', id),
		subscribe: () => i.subscribe(id),
		unsubscribe: () => i.unsubscribe(id)
	}[/** @type {string} */ (action)];
	if (!run) error(400, 'Unknown action');
	try {
		await run();
	} catch (e) {
		error(502, /** @type {Error} */ (e).message);
	}
	if (sid && /subscribe/.test(action)) {
		forgetSubscriptions(sid);
		rememberSubscribed(sid, id, action === 'subscribe');
	}
	return json({ ok: true });
}
