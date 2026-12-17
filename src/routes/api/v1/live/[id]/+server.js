import { json, error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { bridgeLoggedIn } from '#lib/server/bridge.js';
import { bridgedClient } from '#lib/server/yt.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const sid = sessionId(cookies, url);
	if (!sid || !bridgeLoggedIn(sid)) error(409, 'No signed in browser bridge');
	const yt = await bridgedClient(sid);
	const pot = url.searchParams.get('pot');
	const res = /** @type {any} */ (
		await yt.actions.execute('/player', {
			videoId: params.id,
			client: 'WEB',
			contentCheckOk: true,
			racyCheckOk: true,
			playbackContext: { contentPlaybackContext: { signatureTimestamp: yt.session.player?.signature_timestamp } },
			...(pot ? { serviceIntegrityDimensions: { poToken: pot } } : {})
		})
	).data;
	const hls = res?.streamingData?.hlsManifestUrl;
	if (!hls) error(502, { message: res?.playabilityStatus?.reason || 'This stream is not live', kind: res?.playabilityStatus?.status === 'LOGIN_REQUIRED' ? 'bot' : undefined });
	return json({ hls, datasyncId: res?.responseContext?.mainAppWebResponseContext?.datasyncId ?? null, visitorData: yt.session.context.client.visitorData ?? null });
}
