import { json } from '@sveltejs/kit';
import { channelAvatars, videoOwners } from '#lib/server/avatars.js';

/** @param {string | null} list @param {RegExp} shape */
const ids = (list, shape) => [...new Set((list ?? '').split(',').filter((id) => shape.test(id)))].slice(0, 24);

/** Avatars by channel id (`c`) and channel + avatar by video id (`v`). */
/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
	const [channels, videos] = await Promise.all([
		channelAvatars(ids(url.searchParams.get('c'), /^UC[\w-]{22}$/)),
		videoOwners(ids(url.searchParams.get('v'), /^[\w-]{11}$/))
	]);
	return json({ channels, videos }, { headers: { 'cache-control': 'private, max-age=86400' } });
}
