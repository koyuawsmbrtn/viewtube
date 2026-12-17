import { json, error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { bridged } from '#lib/server/bridge.js';
import { bridgedClient, client } from '#lib/server/yt.js';

/** @type {Map<string, string>} */
const cache = new Map();

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const n = url.searchParams.get('n') ?? '';
	if (!/^[\w-]{4,64}$/.test(n)) error(400, 'Bad n');
	const sid = sessionId(cookies, url);
	const yt = sid && bridged(sid) ? await bridgedClient(sid) : await client();
	const player = yt.session.player;
	if (!player) error(503, 'No player script');
	const key = `${player.player_id}:${n}`;
	let out = cache.get(key);
	if (!out) {
		out = new URL(await player.decipher(`https://x.googlevideo.com/videoplayback?n=${n}`)).searchParams.get('n') ?? n;
		if (cache.size > 5000) cache.clear();
		cache.set(key, out);
	}
	return json({ n: out });
}
