import { json } from '@sveltejs/kit';
import { client, region } from '#lib/server/yt.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { m } from '#lib/paraglide/messages.js';

/** @type {Map<string, { at: number, value: any }>} */
const cache = new Map();

/** Channels streaming right now in the user's country, for the LIVE bubbles. */
/** @type {import('./$types').RequestHandler} */
export async function GET() {
	const key = `${getLocale()}:${region()}`;
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < 5 * 60 * 1000) return json(hit.value);

	const yt = await client();
	const s = /** @type {any} */ (await yt.search(m.chip_live(), { type: 'video', features: ['live'], prioritize: 'popularity' }));
	const seen = new Set();
	const value = (s.results ?? [])
		.filter((/** @type {any} */ v) => v.type === 'Video' && v.is_live && v.author?.id && !seen.has(v.author.id) && seen.add(v.author.id))
		.slice(0, 24)
		.map((/** @type {any} */ v) => ({
			videoId: v.video_id ?? v.id,
			title: v.title?.toString() ?? '',
			channel: v.author.name,
			channelId: v.author.id,
			avatar: [...(v.author.thumbnails ?? [])].sort((a, b) => b.width - a.width)[0]?.url ?? '',
			viewers: v.view_count?.toString() ?? ''
		}));
	cache.set(key, { at: Date.now(), value });
	return json(value);
}
