import { error } from '@sveltejs/kit';
import { api, ApiError } from '#lib/api.js';
import { parseClock } from '#lib/utils/format.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, url }) {
	const id = url.searchParams.get('v') ?? '';
	if (!/^[\w-]{11}$/.test(id)) error(404, 'Video not found');
	const list = url.searchParams.get('list');
	const t = url.searchParams.get('t') ?? '';
	const start = /^\d+$/.test(t) ? Number(t) : t ? parseClock(t.replace(/h/, ':').replace(/m/, ':').replace(/s$/, '')) : 0;

	try {
		const [video, playlist] = await Promise.all([
			/** @type {Promise<import('#lib/api.js').VideoDetails>} */ (api(`/videos/${id}`, { fetch })),
			list ? api(`/playlists/${list}${list.startsWith("RD") ? `?v=${id}` : ""}`, { fetch }).catch(() => null) : null
		]);
		return { video, playlist: /** @type {any} */ (playlist), list, index: Number(url.searchParams.get('index') ?? 0), start };
	} catch (e) {
		const body = e instanceof ApiError ? /** @type {any} */ (e).body : {};
		error(e instanceof ApiError ? e.status : 500, { message: /** @type {Error} */ (e).message, kind: body.kind, videoId: id });
	}
}
