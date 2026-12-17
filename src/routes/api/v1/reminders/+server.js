import { json, error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { bridgeLoggedIn } from '#lib/server/bridge.js';
import { bridgedClient } from '#lib/server/yt.js';
import { setReminder } from '#lib/server/upcoming.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	if (!sid || !bridgeLoggedIn(sid)) error(409, 'Reminders need the browser extension');
	const { id, on } = await request.json().catch(() => ({}));
	if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id) || typeof on !== 'boolean') error(400, 'Bad request');
	const yt = await bridgedClient(sid);
	await setReminder(yt, id, on).catch((/** @type {Error} */ e) => error(502, 'YouTube refused: ' + e.message));
	return json({ ok: true, on });
}
