import { json, error } from '@sveltejs/kit';
import { authedClient, isTvSession, rateVideo } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { forgetSubscriptions, rememberSubscribed } from '#lib/server/tv.js';
import { hypeRefused, hypeVideo } from '#lib/server/hype.js';
import { m } from '#lib/paraglide/messages.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	const yt = await authedClient(sid);
	if (!yt) error(401, 'Not signed in');
	const { action, id, channel } = await request.json();
	if (typeof id !== 'string' || !/^[\w-]{11}$|^UC[\w-]{22}$/.test(id)) error(400, 'Bad id');
	if (action === 'hype') {
		if (!/^[\w-]{11}$/.test(id) || typeof channel !== 'string' || !/^UC[\w-]{22}$/.test(channel)) error(400, 'Bad id');
		if (isTvSession(sid)) error(501, m.hype_needs_cookies());
		try {
			return json(await hypeVideo(yt, id, channel));
		} catch (e) {
			if (hypeRefused(e)) error(409, m.hype_refused());
			error(502, /** @type {Error} */ (e).message);
		}
	}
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
