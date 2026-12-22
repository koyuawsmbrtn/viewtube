import { error } from '@sveltejs/kit';
import { ALLOWED_HOST, rewritePlaylist } from '#lib/server/hls.js';
import { PIN_PARAM, pinWorker, pinnedWorker } from '#lib/server/egress.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, request }) {
	const target = new URL(url.searchParams.get('url') ?? '', 'https://invalid');
	if (target.protocol !== 'https:' || !ALLOWED_HOST.test(target.host)) error(400, 'Bad url');
	pinWorker(url.searchParams.get(PIN_PARAM));

	/** @type {Record<string, string>} */
	const headers = {};
	const range = request.headers.get('range');
	if (range) headers.range = range;
	const r = await fetch(target, { headers, signal: request.signal });

	const type = r.headers.get('content-type') ?? '';
	if (/mpegurl/i.test(type) || target.pathname.includes('hls_playlist') || target.pathname.endsWith('.m3u8')) {
		return new Response(rewritePlaylist(await r.text(), target.href, pinnedWorker()), {
			status: r.status,
			headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' }
		});
	}
	const out = new Headers({ 'cache-control': 'private, max-age=60' });
	for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
		const v = r.headers.get(h);
		if (v) out.set(h, v);
	}
	return new Response(r.body, { status: r.status, headers: out });
}
