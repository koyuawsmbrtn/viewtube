<script>
	import { goto } from '$app/navigation';
	import { api, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ChipBar, InfiniteScroll } from '#lib/components/ui/index.js';
	import ItemList from '#lib/components/video/ItemList.svelte';
	import { rememberSearch } from '#lib/state/searchHistory.svelte.js';

	let { data } = $props();
	let results = $derived(data.page.results);
	let continuation = $derived(data.page.continuation);

	$effect(() => {
		const first = data.page.results.find((/** @type {any} */ r) => r.type === 'video');
		rememberSearch(data.q, first?.thumbnail);
	});

	const filters = $derived([
		{ id: 'all', label: m.chip_all(), params: {} },
		{ id: 'video', label: m.videos(), params: { type: 'video' } },
		{ id: 'channel', label: m.channels(), params: { type: 'channel' } },
		{ id: 'music', label: m.chip_music(), params: { type: 'music' } },
		{ id: 'date', label: m.recently_uploaded(), params: { type: 'video', sort: 'date' } },
		{ id: 'views', label: m.most_viewed(), params: { type: 'video', sort: 'views' } }
	]);
	const selected = $derived(filters.find((f) => (data.sort ? f.id === data.sort : f.id === data.type))?.label ?? filters[0].label);

	/** @param {string} label */
	function choose(label) {
		const f = filters.find((x) => x.label === label);
		goto(`/results${qs({ search_query: data.q, ...f?.params })}`);
	}

	async function more() {
		if (!continuation) return;
		const r = /** @type {any} */ (await api(`/search${qs({ continuation })}`));
		results = appendUnique(results, r.results);
		continuation = r.continuation;
	}
</script>

<svelte:head><title>{data.q} • ViewTube</title></svelte:head>

<div class="mx-auto max-w-[1100px] px-4 pb-10 sm:px-6">
	<ChipBar chips={filters.map((f) => f.label)} {selected} onselect={choose} />
	<div class="mt-4">
		{#if results.length}
			<ItemList items={results} />
		{:else}
			<p class="text-fg-muted py-24 text-center">{m.no_results()}</p>
		{/if}
		<InfiniteScroll onmore={more} enabled={!!continuation} />
	</div>
</div>
