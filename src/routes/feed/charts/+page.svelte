<script>
	import { goto } from '$app/navigation';
	import { qs } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Tabs } from '#lib/components/ui/index.js';
	import ChartsHero from '#lib/components/charts/ChartsHero.svelte';
	import ChartShelf from '#lib/components/charts/ChartShelf.svelte';

	let { data } = $props();
	const charts = $derived(data.charts);
	const tabs = $derived(charts.tabs.map((t, i) => ({ id: String(i), label: t.label, href: `/feed/charts${qs({ params: t.params || null })}` })));
	const selected = $derived(String(Math.max(0, charts.tabs.findIndex((t) => t.selected))));
	const title = $derived(charts.title || m.charts());
</script>

<svelte:head><title>{title} | ViewTube</title></svelte:head>

<div class="mx-auto max-w-[2200px] px-4 pb-12 sm:px-6">
	<h1 class="mt-4 mb-2 text-4xl font-bold">{title}</h1>
	{#if tabs.length > 1}
		<div class="mb-6"><Tabs {tabs} {selected} onselect={(id) => goto(tabs[Number(id)].href)} /></div>
	{/if}
	{#if charts.hero.length}<ChartsHero items={charts.hero} />{/if}
	{#each charts.shelves as shelf (shelf.title)}
		<ChartShelf title={shelf.title} more={shelf.more} playlistId={shelf.playlistId} items={shelf.items} />
	{:else}
		<p class="text-fg-muted py-24 text-center">{m.nothing_here()}</p>
	{/each}
</div>
