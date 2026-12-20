import { error } from '@sveltejs/kit';
import { api, ApiError } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, params, url }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(404, 'Video not found');
	const start = Number(url.searchParams.get('start') ?? url.searchParams.get('t') ?? 0) || 0;
	try {
		const video = /** @type {import('#lib/api.js').VideoDetails} */ (await api(`/videos/${params.id}`, { fetch }));
		return { video, start };
	} catch (e) {
		const body = e instanceof ApiError ? /** @type {any} */ (e).body : {};
		error(e instanceof ApiError ? e.status : 500, { message: /** @type {Error} */ (e).message, kind: body.kind, videoId: params.id });
	}
}
