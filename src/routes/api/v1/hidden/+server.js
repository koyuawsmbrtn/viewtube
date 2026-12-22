import { json, error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { ownerKey, hiddenList, hide, unhide } from '#lib/server/hidden.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ cookies, url }) {
	const owner = await ownerKey(sessionId(cookies, url));
	return json({ hidden: hiddenList(owner) });
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ cookies, url, request }) {
	const { action, id } = await request.json().catch(() => ({}));
	if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) error(400, 'Bad video id');
	const owner = await ownerKey(sessionId(cookies, url, true));
	if (!owner) error(500, 'No session');
	if (action === 'hide') return json({ id, until: hide(owner, id) });
	if (action === 'unhide') {
		unhide(owner, id);
		return json({ id, until: 0 });
	}
	error(400, 'Unknown action');
}
