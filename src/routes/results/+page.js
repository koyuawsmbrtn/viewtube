import { api, qs } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, url }) {
	const q = url.searchParams.get('search_query') ?? '';
	const type = url.searchParams.get('type') ?? 'all';
	const sort = url.searchParams.get('sort') ?? '';
	/** @type {{ results: import('#lib/api.js').Item[], continuation: string | null }} */
	const page = q ? await api(`/search${qs({ q, type, sort })}`, { fetch }) : { results: [], continuation: null };
	return { q, type, sort, page };
}
