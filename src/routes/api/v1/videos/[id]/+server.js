import { json, error } from '@sveltejs/kit';
import { playbackClient } from '#lib/server/playback.js';
import { authedClient, clientFor, isTvSession, normalizeAll } from '#lib/server/yt.js';
import { tvVideoState } from '#lib/server/tv.js';
import { sessionId } from '#lib/server/auth.js';
import { AUTO_GENERATED } from '#lib/server/music.js';
import { classify } from '#lib/utils/unavailable.js';
import { distrustWorker } from '#lib/server/egress.js';
import { endscreen, cards, watermark } from '#lib/server/annotations.js';
import { hypeState } from '#lib/server/hype.js';

/** @param {any} info */
function chapters(info) {
	const markers = info.player_overlays?.decorated_player_bar?.player_bar?.markers_map ?? [];
	for (const m of markers) {
		const list = m?.value?.chapters;
		if (list?.length) {
			return list.map((/** @type {any} */ c) => ({
				title: c.title?.toString() ?? '',
				start: (c.time_range_start_millis ?? 0) / 1000,
				thumbnail: c.thumbnail?.at?.(-1)?.url ?? ''
			}));
		}
	}
	const desc = info.secondary_info?.description?.toString() ?? '';
	const found = [...desc.matchAll(/^\s*\(?((?:\d+:)?\d{1,2}:\d{2})\)?\s*[-–:]?\s*(.+)$/gm)].map(([, t, title]) => ({
		title: title.trim(),
		start: t.split(':').map(Number).reduce((/** @type {number} */ a, /** @type {number} */ n) => a * 60 + n, 0),
		thumbnail: ''
	}));
	return found.length >= 2 && found[0].start === 0 ? found : [];
}

/** @param {any} info */
function storyboard(info) {
	const board = info.storyboards?.boards?.at?.(-1);
	if (!board) return null;
	return {
		template: board.template_url,
		width: board.thumbnail_width,
		height: board.thumbnail_height,
		count: board.thumbnail_count,
		interval: board.interval / 1000,
		columns: board.columns,
		rows: board.rows
	};
}

/** @param {any} info */
function captions(info) {
	return (info.captions?.caption_tracks ?? []).map((/** @type {any} */ c) => ({
		label: c.name?.toString() ?? c.language_code,
		lang: c.language_code,
		auto: c.kind === 'asr',
		url: `/api/v1/captions?url=${encodeURIComponent(c.base_url)}`
	}));
}

/** @param {any} info */
function blocked(info) {
	const ps = info.playability_status ?? {};
	if (!info.basic_info?.title) return /bot|sign in|anmelden|LOGIN_REQUIRED/i.test(`${ps.reason} ${ps.status}`);
	return ps.status === 'UNPLAYABLE' && !info.basic_info.is_upcoming && classify(ps.status, ps.reason) === 'other';
}

/**
 * @param {string} id
 * @param {any} first
 * @param {any} tvYt
 */
async function retryElsewhere(id, first, tvYt) {
	distrustWorker();
	let best = first;
	for (const make of [() => playbackClient(), () => tvYt]) {
		const alt = await make();
		if (!alt) continue;
		const info = /** @type {any} */ (await alt.getInfo(id).catch(() => null));
		if (!info?.basic_info?.title) continue;
		if (!blocked(info)) return info;
		if (!best.basic_info?.title) best = info;
	}
	return best;
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const sid = sessionId(cookies, url);
	const yt = await clientFor(sid);
	const tvYt = isTvSession(sid) ? await authedClient(sid).catch(() => null) : null;
	const [first, state] = /** @type {[any, {liked: boolean, subscribed: boolean} | null]} */ (
		await Promise.all([yt.getInfo(params.id), tvYt ? tvVideoState(tvYt, params.id).catch(() => null) : null])
	);
	const info = blocked(first) ? await retryElsewhere(params.id, first, tvYt) : first;
	const b = info.basic_info;
	if (!b.title) {
		const ps = info.playability_status ?? {};
		const kind = classify(ps.status, ps.reason);
		error(kind === 'bot' ? 429 : 404, { message: ps.reason ?? 'Video unavailable', kind, videoId: params.id });
	}

	const owner = info.secondary_info?.owner;
	const avatars = owner?.author?.thumbnails ?? [];
	const related = normalizeAll(info.watch_next_feed ?? []);
	const likeButton = info.primary_info?.menu?.top_level_buttons?.find?.((/** @type {any} */ x) => x.type === 'SegmentedLikeDislikeButtonView');

	const description = info.secondary_info?.description?.toString() ?? b.short_description ?? '';
	const thumb = b.thumbnail?.find?.((/** @type {any} */ t) => /\/vi(?:_webp)?\//.test(t.url ?? ''))?.url?.split('?')[0];
	return json(
		{
			id: params.id,
			category: b.category ?? '',
			music: b.category === 'Music' && description.includes(AUTO_GENERATED),
			title: b.title,
			description,
			thumbnail: thumb ?? `https://i.ytimg.com/vi/${params.id}/hqdefault.jpg`,
			author: b.author ?? owner?.author?.name ?? '',
			authorId: b.channel_id ?? owner?.author?.id ?? '',
			authorThumbnail: avatars.at(-1)?.url ?? '',
			authorVerified: !!owner?.author?.is_verified,
			subscribers: owner?.subscriber_count?.toString() ?? '',
			subscribed: state?.subscribed ?? !!info.secondary_info?.subscribe_button?.subscribed,
			liked: state?.liked ?? likeButton?.like_button?.is_toggled ?? false,
			views: b.view_count ?? 0,
			likes: b.like_count ?? 0,
			published: info.primary_info?.published?.toString() ?? '',
			relativeDate: info.primary_info?.relative_date?.toString() ?? '',
			lengthSeconds: b.duration ?? 0,
			live: !!b.is_live,
			keywords: b.keywords ?? [],
			dash: `/api/v1/manifest/dash/${params.id}`,
			hls: b.is_live ? `/api/v1/manifest/hls/${params.id}` : null,
			upcoming: !!b.is_upcoming,
			startsAt: b.is_upcoming && b.start_timestamp ? new Date(b.start_timestamp).getTime() : null,
			unplayable:
				!b.is_upcoming && info.playability_status?.status && info.playability_status.status !== 'OK'
					? { reason: info.playability_status.reason ?? 'Video unavailable', kind: classify(info.playability_status.status, info.playability_status.reason) }
					: null,
			chapters: chapters(info),
			storyboard: storyboard(info),
			endscreen: endscreen(info),
			cards: cards(info),
			watermark: watermark(info),
			hype: hypeState(info),
			captions: captions(info),
			translationLanguages: (info.captions?.translation_languages ?? []).map((/** @type {any} */ l) => ({
				lang: l.language_code,
				label: l.language_name?.toString() ?? l.language_code
			})),
			related,
			nextId: info.autoplay?.sets?.[0]?.autoplay_video?.payload?.videoId ?? related[0]?.id ?? null
		},
		{ headers: { 'cache-control': 'private, max-age=300' } }
	);
}
