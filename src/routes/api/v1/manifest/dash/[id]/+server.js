import { error } from '@sveltejs/kit';
import { playbackClient, reroll, PLAYBACK_CLIENTS } from '#lib/server/playback.js';
import { PIN_PARAM, pinnedWorker } from '#lib/server/egress.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	if (url.searchParams.has('fresh')) reroll();
	const yt = await playbackClient();
	let lastErr = 'No playable streams';
	for (const c of PLAYBACK_CLIENTS) {
		try {
			const info = await yt.getBasicInfo(params.id, { client: c });
			if (!info.streaming_data?.adaptive_formats?.length) {
				lastErr = info.playability_status?.reason ?? lastErr;
				continue;
			}
			const worker = pinnedWorker();
			const mpd = await info.toDash({
				url_transformer: (u) => {
					const p = new URL('/videoplayback', url.origin);
					p.search = u.search;
					p.searchParams.set('host', u.host);
					if (worker) p.searchParams.set(PIN_PARAM, worker);
					return p;
				},
				format_filter: (f) => !!(f.is_drc || f.is_vb || f.is_auto_dubbed)
			});
			return new Response(mpd, {
				headers: {
					'content-type': 'application/dash+xml',
					'cache-control': 'no-store'
				}
			});
		} catch (e) {
			lastErr = /** @type {Error} */ (e).message;
		}
	}
	error(502, lastErr);
}
