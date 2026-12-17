import { api, qs } from '#lib/api.js';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, url }) {
	const chip = url.searchParams.get('chip');
	/** @type {{ chips: { id: string, label: string }[], videos: import('#lib/api.js').Video[], continuation: string | null, personalized: boolean, region?: string }} */
	const feed = await api(`/feed${qs({ type: 'home', chip })}`, { fetch }).catch(() => ({ chips: [], videos: [], continuation: null, personalized: false }));
	return { feed, chip: chip ?? feed.chips[0]?.id ?? 'all' };
}
