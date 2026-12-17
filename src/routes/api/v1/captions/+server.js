import { error } from '@sveltejs/kit';

// Caption proxy: /api/v1/captions?url=<timedtext url>&tlang=<auto-translate to>
/** @type {import('./$types').RequestHandler} */
export async function GET({ url, fetch }) {
	const src = new URL(url.searchParams.get('url') ?? '', 'https://invalid');
	if (src.host !== 'www.youtube.com' || src.pathname !== '/api/timedtext') error(400, 'Bad caption url');
	src.searchParams.set('fmt', 'vtt');
	const tlang = url.searchParams.get('tlang');
	if (tlang && /^[\w-]{2,10}$/.test(tlang)) src.searchParams.set('tlang', tlang);
	const r = await fetch(src);
	if (!r.ok) error(r.status, 'Captions unavailable');
	return new Response(await r.text(), {
		headers: { 'content-type': 'text/vtt; charset=utf-8', 'cache-control': 'public, max-age=3600' }
	});
}
