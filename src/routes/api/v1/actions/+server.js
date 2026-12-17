import { json, error } from '@sveltejs/kit';
import { authedClient } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { bridgeLoggedIn } from '#lib/server/bridge.js';
import { forgetSubscriptions, rememberSubscribed } from '#lib/server/tv.js';

/** Like / dislike / subscribe on the signed-in YouTube account. */
/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	const yt = await authedClient(sid);
	if (!yt) error(401, 'Not signed in');
	const { action, id } = await request.json();
	if (typeof id !== 'string' || !/^[\w-]{11}$|^UC[\w-]{22}$/.test(id)) error(400, 'Bad id');
	const i = yt.interact;
	const web = !!sid && bridgeLoggedIn(sid);
	/** @param {'like' | 'dislike' | 'removelike'} kind */
	const rate = (kind) => yt.actions.execute(`/like/${kind}`, { target: { videoId: id }, client: 'WEB' });
	const run = {
		like: () => (web ? rate('like') : i.like(id)),
		dislike: () => (web ? rate('dislike') : i.dislike(id)),
		removeRating: () => (web ? rate('removelike') : i.removeRating(id)),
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
