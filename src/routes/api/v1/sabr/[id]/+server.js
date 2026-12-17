import { json, error } from '@sveltejs/kit';
import { YT, Utils, Constants } from 'youtubei.js';
import { buildSabrFormat } from 'googlevideo/utils';
import { sessionId } from '#lib/server/auth.js';
import { bridgeLoggedIn } from '#lib/server/bridge.js';
import { bridgedClient } from '#lib/server/yt.js';

/**
 * @param {any} yt
 * @param {string} videoId
 * @param {{ poToken?: string, reload?: unknown }} extra
 */
async function playerResponse(yt, videoId, { poToken, reload }) {
	const res = await yt.actions.execute('/player', {
		videoId,
		client: 'WEB',
		contentCheckOk: true,
		racyCheckOk: true,
		playbackContext: {
			contentPlaybackContext: { signatureTimestamp: yt.session.player?.signature_timestamp },
			...(reload ? { reloadPlaybackContext: reload } : {})
		},
		...(poToken ? { serviceIntegrityDimensions: { poToken } } : {})
	});
	return new YT.VideoInfo([res], yt.actions, Utils.generateRandomString(16));
}

/** @param {string | undefined} sid @param {string} id */
async function prepare(sid, id) {
	if (!/^[\w-]{11}$/.test(id)) error(400, 'Bad video id');
	if (!sid || !bridgeLoggedIn(sid)) error(409, 'No signed in browser bridge');
	return bridgedClient(sid);
}

/** @param {any} yt @param {any} info */
async function streaming(yt, info) {
	const url = info.streaming_data?.server_abr_streaming_url;
	if (!url) {
		const ps = info.playability_status;
		error(502, { message: ps?.reason || 'No SABR stream', kind: ps?.status === 'LOGIN_REQUIRED' ? 'bot' : undefined });
	}
	return {
		url: await yt.session.player.decipher(url),
		ustreamerConfig: info.player_config?.media_common_config?.media_ustreamer_request_config?.video_playback_ustreamer_config ?? null
	};
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	const sid = sessionId(cookies, url);
	const yt = await prepare(sid, params.id);
	const info = await playerResponse(yt, params.id, { poToken: url.searchParams.get('pot') ?? undefined });
	const stream = await streaming(yt, info);
	const formats = (info.streaming_data?.adaptive_formats ?? []).filter((f) => !(f.is_drc || f.is_vb || f.is_auto_dubbed));
	const mpd = await info.toDash({
		manifest_options: { is_sabr: true, captions_format: 'vtt', include_thumbnails: false },
		format_filter: (f) => !!(f.is_drc || f.is_vb || f.is_auto_dubbed)
	});
	const client = yt.session.context.client;
	return json({
		...stream,
		formats: formats.map(buildSabrFormat),
		mpd,
		clientInfo: {
			osName: client.osName,
			osVersion: client.osVersion,
			clientName: Number(Constants.CLIENT_NAME_IDS[/** @type {keyof typeof Constants.CLIENT_NAME_IDS} */ (client.clientName)]),
			clientVersion: client.clientVersion
		}
	});
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ params, url, cookies, request }) {
	const sid = sessionId(cookies, url);
	const yt = await prepare(sid, params.id);
	const { reload, poToken } = await request.json();
	const info = await playerResponse(yt, params.id, { poToken, reload });
	return json(await streaming(yt, info));
}
