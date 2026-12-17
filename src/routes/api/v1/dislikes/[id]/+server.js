import { json, error } from '@sveltejs/kit';

// Return YouTube Dislike: public, keyless API with extrapolated dislike counts.
/** @type {import('./$types').RequestHandler} */
export async function GET({ params, fetch }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const r = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${params.id}`).catch(() => null);
	if (!r?.ok) return json({ likes: null, dislikes: null });
	const d = await r.json();
	return json({ likes: d.likes, dislikes: d.dislikes, rating: d.rating }, { headers: { 'cache-control': 'public, max-age=600' } });
}
