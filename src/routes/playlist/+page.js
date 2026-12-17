import { api, ApiError } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, url }) {
	const id = url.searchParams.get('list') ?? '';
	// Local playlists / signed-out Watch later are resolved in the page.
	if (id.startsWith('local-')) return { id, remote: null, error: null };
	try {
		return { id, remote: /** @type {any} */ (await api(`/playlists/${id}`, { fetch })), error: null };
	} catch (e) {
		return { id, remote: null, error: e instanceof ApiError ? e.status : 500 };
	}
}
