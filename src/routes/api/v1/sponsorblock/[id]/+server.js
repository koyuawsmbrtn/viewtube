import { json, error } from '@sveltejs/kit';

// SponsorBlock, queried by hash prefix so the API never learns the exact video.
const CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler'];

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, fetch }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.id));
	const prefix = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 4);
	const u = new URL(`https://sponsor.ajay.app/api/skipSegments/${prefix}`);
	u.searchParams.set('categories', JSON.stringify(CATEGORIES));
	u.searchParams.set('actionTypes', JSON.stringify(['skip', 'mute', 'poi']));
	const r = await fetch(u).catch(() => null);
	if (!r?.ok) return json([]);
	const all = await r.json();
	const mine = all.find((/** @type {any} */ v) => v.videoID === params.id);
	return json(
		(mine?.segments ?? []).map((/** @type {any} */ s) => ({
			start: s.segment[0],
			end: s.segment[1],
			category: s.category,
			action: s.actionType,
			uuid: s.UUID
		})),
		{ headers: { 'cache-control': 'public, max-age=600' } }
	);
}
