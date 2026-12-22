import { api, qs } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, url }) {
	const params = url.searchParams.get('params');
	/**
	 * @type {{ title: string, tabs: { label: string, params: string, selected: boolean }[],
	 *   hero: { id: string, title: string, description: string, action: string, image: string, fallback: string }[],
	 *   shelves: { title: string, more: string, playlistId: string, items: import('#lib/api.js').Item[] }[] }}
	 */
	const charts = await api(`/charts${qs({ params })}`, { fetch }).catch(() => ({ title: '', tabs: [], hero: [], shelves: [] }));
	return { charts };
}
