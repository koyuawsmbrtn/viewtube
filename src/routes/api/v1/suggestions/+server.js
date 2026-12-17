import { json, error } from '@sveltejs/kit';
import { hl, region } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { bridgeLoggedIn, bridgeFetch } from '#lib/server/bridge.js';

const HOST = 'https://suggestqueries-clients6.youtube.com';

/**
 * @typedef {{ text: string, history: boolean, remove?: string, avatar?: string }} Suggestion
 */

/** @param {any} item @returns {Suggestion} */
function shape(item) {
	const [text, kind, , extra = {}] = item;
	const remove = typeof extra.du === 'string' && extra.du.startsWith('/complete/deleteitems?') ? extra.du : undefined;
	const avatar = typeof extra.zai === 'string' && extra.zai.startsWith('https://') ? extra.zai : undefined;
	return { text, history: kind === 35 || !!remove, remove, avatar };
}

/** @param {Response} r */
async function decode(r) {
	const charset = /charset=([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';
	const body = new TextDecoder(charset).decode(await r.arrayBuffer());
	const start = body.indexOf('[');
	const jsonp = body.indexOf('(');
	const data = jsonp >= 0 && jsonp < start ? JSON.parse(body.slice(jsonp + 1, body.lastIndexOf(')'))) : JSON.parse(body.slice(start));
	return /** @type {Suggestion[]} */ ((data[1] ?? []).map(shape));
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const q = url.searchParams.get('q')?.trim() ?? '';
	const sid = sessionId(cookies, url);
	const personal = !!sid && bridgeLoggedIn(sid);
	if (!q && !personal) return json([]);
	try {
		const u = new URL('/complete/search', HOST);
		u.search = new URLSearchParams({ client: 'youtube', ds: 'yt', q, hl: hl(), gl: region(), ...(personal ? { xhr: 't', xssi: 't' } : {}) }).toString();
		const r = personal ? await bridgeFetch(/** @type {string} */ (sid))(u.toString()) : await fetch(u);
		return json(await decode(r));
	} catch {
		return json([]);
	}
}

/** @type {import('./$types').RequestHandler} */
export async function DELETE({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	if (!sid || !bridgeLoggedIn(sid)) error(409, 'No signed in browser bridge');
	const { remove } = await request.json().catch(() => ({}));
	if (typeof remove !== 'string' || !remove.startsWith('/complete/deleteitems?')) error(400, 'Bad item');
	const r = await bridgeFetch(sid)(new URL(remove, HOST).toString());
	if (!r.ok) error(502, 'YouTube did not remove it');
	return json({ ok: true });
}
