import { json, error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { openLink, answer } from '#lib/server/bridge.js';
import { forgetBridged } from '#lib/server/yt.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ cookies, url }) {
	const sid = sessionId(cookies, url, true);
	if (!sid) error(400, 'No session');
	const loggedIn = url.searchParams.get('loggedIn') === '1';
	forgetBridged(sid);
	const stream = openLink(sid, loggedIn, () => forgetBridged(sid));
	return new Response(stream, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }
	});
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ cookies, url, request }) {
	const sid = sessionId(cookies, url);
	if (!sid) error(400, 'No session');
	const { id, status, headers, body } = await request.json();
	if (typeof id !== 'string' || typeof status !== 'number') error(400, 'Bad answer');
	return json({ ok: answer(sid, id, { status, headers: headers ?? {}, body: body ?? '' }) });
}
