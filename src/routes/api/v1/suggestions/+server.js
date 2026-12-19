import { json } from '@sveltejs/kit';
import { hl, region } from '#lib/server/yt.js';

const HOST = 'https://suggestqueries-clients6.youtube.com';

/** @typedef {{ text: string, history: boolean, remove?: string, avatar?: string }} Suggestion */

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
export async function GET({ url }) {
	const q = url.searchParams.get('q')?.trim() ?? '';
	if (!q) return json([]);
	try {
		const u = new URL('/complete/search', HOST);
		u.search = new URLSearchParams({ client: 'youtube', ds: 'yt', q, hl: hl(), gl: region() }).toString();
		const r = await fetch(u);
		return json(await decode(r));
	} catch {
		return json([]);
	}
}
