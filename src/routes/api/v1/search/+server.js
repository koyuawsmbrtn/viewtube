import { json, error } from '@sveltejs/kit';
import { client, normalizeAll, remember, recall } from '#lib/server/yt.js';

/** @param {any[]} items */
function songs(items) {
	return items
		.filter((x) => x.id && x.type === 'MusicResponsiveListItem')
		.map((x) => ({
			type: 'video',
			id: x.id,
			title: x.title ?? '',
			author: (x.artists ?? x.authors ?? []).map((/** @type {any} */ a) => a.name).join(', '),
			authorId: x.artists?.[0]?.channel_id ?? '',
			thumbnail: `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`,
			duration: x.duration?.text ?? '',
			views: x.album?.name ?? '',
			published: '',
			live: false,
			music: true
		}));
}

/** @param {string} q */
async function musicSearch(q) {
	const r = /** @type {any} */ (await (await client()).music.search(q, { type: 'song' }));
	const shelf = r.contents?.find((/** @type {any} */ c) => c.type === 'MusicShelf');
	return json({ results: songs(shelf?.contents ?? []), continuation: r.has_continuation ? remember({ music: r }) : null });
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
	const token = url.searchParams.get('continuation');
	let page;
	if (token) {
		const prev = recall(token);
		if (!prev) error(410, 'Continuation expired, search again');
		if (prev.music) {
			const next = /** @type {any} */ (await prev.music.getContinuation());
			return json({ results: songs(next.contents?.contents ?? []), continuation: next.has_continuation ? remember({ music: next }) : null });
		}
		page = await prev.getContinuation();
	} else {
		const q = url.searchParams.get('q')?.trim();
		if (!q) error(400, 'Missing q');
		const type = url.searchParams.get('type') ?? 'all';
		if (type === 'music') return musicSearch(q);
		const filters = /** @type {any} */ ({});
		if (type === 'video' || type === 'channel') filters.type = type;
		const sort = url.searchParams.get('sort');
		if (sort === 'date') filters.upload_date = 'week';
		if (sort === 'views') filters.prioritize = 'popularity';
		page = await (await client()).search(q, filters);
	}
	return json({
		results: normalizeAll(page.results ?? []),
		continuation: page.has_continuation ? remember(page) : null
	});
}
