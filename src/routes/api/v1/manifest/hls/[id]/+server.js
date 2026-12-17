import { error } from '@sveltejs/kit';
import { client } from '#lib/server/yt.js';
import { rewritePlaylist } from '#lib/server/hls.js';

// Live streams: the ANDROID InnerTube client returns an HLS master playlist
// whose segments download without a PO token.
/** @type {import('./$types').RequestHandler} */
export async function GET({ params }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const yt = await client();
	const info = await yt.getBasicInfo(params.id, { client: 'ANDROID' });
	const url = info.streaming_data?.hls_manifest_url;
	if (!url) error(404, info.playability_status?.reason ?? 'This stream is not live');
	const r = await fetch(url);
	if (!r.ok) error(502, 'Could not load the stream');
	return new Response(rewritePlaylist(await r.text(), url), {
		headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' }
	});
}
