import { error } from '@sveltejs/kit';
import { playbackClient, browserPlaybackClient, reroll, PLAYBACK_CLIENTS } from '#lib/server/playback.js';
import { bridged } from '#lib/server/bridge.js';
import { sessionId } from '#lib/server/auth.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const sid = sessionId(cookies, url);
	const direct = bridged(sid);
	const fresh = url.searchParams.has('fresh');
	if (fresh && !direct) reroll();
	const yt = direct ? await browserPlaybackClient(/** @type {string} */ (sid), fresh) : await playbackClient();
	let lastErr = 'No playable streams';
	for (const c of PLAYBACK_CLIENTS) {
		try {
			const info = await yt.getBasicInfo(params.id, { client: c });
			if (!info.streaming_data?.adaptive_formats?.length) {
				lastErr = info.playability_status?.reason ?? lastErr;
				continue;
			}
			const mpd = await info.toDash({
				url_transformer: (u) => {
					if (direct) return u;
					const p = new URL('/videoplayback', url.origin);
					p.search = u.search;
					p.searchParams.set('host', u.host);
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
