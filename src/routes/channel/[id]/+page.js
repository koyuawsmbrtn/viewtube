import { error } from '@sveltejs/kit';
import { api, qs, ApiError } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, params, url }) {
	try {
		/** @type {any} */
		const channel = await api(`/channels/${encodeURIComponent(params.id)}${qs({ tab: url.searchParams.get('tab'), sort: url.searchParams.get('sort') })}`, { fetch });
		return { channel };
	} catch (e) {
		error(e instanceof ApiError ? e.status : 500, /** @type {Error} */ (e).message);
	}
}
