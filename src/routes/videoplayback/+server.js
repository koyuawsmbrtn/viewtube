import { error } from '@sveltejs/kit';
import { reroll, WALL_BYTES } from '#lib/server/playback.js';

// Media proxy for googlevideo.com. Stream URLs are bound to the server's IP,
// and proxying keeps the browser from talking to Google at all.
const ALLOWED = /^[\w-]+\.googlevideo\.com$/;
const PASS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified'];

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, request }) {
	const host = url.searchParams.get('host') ?? '';
	if (!ALLOWED.test(host)) error(400, 'Bad host');
	const target = new URL('https://' + host + '/videoplayback');
	for (const [k, v] of url.searchParams) if (k !== 'host') target.searchParams.append(k, v);

	/** @type {Record<string, string>} */
	const headers = { 'user-agent': 'Mozilla/5.0', accept: '*/*' };
	const range = request.headers.get('range');
	if (range) headers.range = range;

	let r;
	try {
		r = await fetch(target, { headers, redirect: 'manual', signal: request.signal });
		// googlevideo sometimes redirects to another edge server.
		for (let i = 0; i < 3 && r.status >= 300 && r.status < 400; i++) {
			const loc = r.headers.get('location');
			if (!loc || !ALLOWED.test(new URL(loc).host)) break;
			r = await fetch(loc, { headers, redirect: 'manual', signal: request.signal });
		}
	} catch (e) {
		// The player cancels chunk requests when seeking: nothing went wrong.
		if (request.signal.aborted) return new Response(null, { status: 499 });
		error(502, /** @type {Error} */ (e).message);
	}
	// A 403 past the free first megabyte means this identity is walled.
	const start = Number(/bytes=(\d+)/.exec(range ?? '')?.[1] ?? url.searchParams.get('range')?.split('-')[0] ?? 0);
	if (r.status === 403 && start > WALL_BYTES) reroll();

	const out = new Headers({ 'cache-control': 'private, max-age=3600', 'access-control-allow-origin': '*' });
	for (const h of PASS) {
		const v = r.headers.get(h);
		if (v) out.set(h, v);
	}
	return new Response(r.body, { status: r.status, headers: out });
}
