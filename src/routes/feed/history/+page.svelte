<script>
	import { m } from '#lib/paraglide/messages.js';
	import { Button, IconButton, Toggle } from '#lib/components/ui/index.js';
	import VideoRow from '#lib/components/video/VideoRow.svelte';
	import { local, removeFromHistory } from '#lib/state/library.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';

	let query = $state('');
	const entries = $derived(local.history.filter((h) => !query || h.video.title.toLowerCase().includes(query.toLowerCase())));

	/** Group by day like YouTube ("Today", "Yesterday", dates). */
	const groups = $derived.by(() => {
		/** @type {Map<string, typeof entries>} */
		const map = new Map();
		const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
		const today = new Date().toDateString();
		const yesterday = new Date(Date.now() - 86400000).toDateString();
		for (const h of entries) {
			const d = new Date(h.watchedAt).toDateString();
			const label = d === today ? m.today() : d === yesterday ? m.yesterday() : fmt.format(h.watchedAt);
			map.set(label, [...(map.get(label) ?? []), h]);
		}
		return [...map];
	});
</script>

<svelte:head><title>{m.history()} - ViewTube</title></svelte:head>

<div class="mx-auto flex max-w-[1284px] flex-col-reverse gap-8 px-4 py-6 sm:px-6 lg:flex-row">
	<section class="min-w-0 flex-1">
		<h1 class="mb-6 text-4xl font-bold">{m.watch_history()}</h1>
		{#each groups as [label, items] (label)}
			<h2 class="mt-6 mb-4 text-xl font-bold">{label}</h2>
			<div class="flex flex-col gap-4">
				{#each items as h (h.video.id)}
					<div class="group flex items-start gap-2">
						<div class="min-w-0 flex-1"><VideoRow video={h.video} /></div>
						<IconButton icon="close" label={m.remove_from_history()} onclick={() => removeFromHistory(h.video.id)} />
					</div>
				{/each}
			</div>
		{:else}
			<p class="text-fg-muted py-16">{m.history_empty()}</p>
		{/each}
	</section>
	<aside class="flex shrink-0 flex-col gap-4 lg:w-80">
		<input type="search" bind:value={query} placeholder={m.search_history()} class="border-line focus:border-fg border-b bg-transparent py-2 outline-none" />
		<Button variant="ghost" icon="delete" class="justify-start" onclick={() => confirm(m.clear_history_confirm()) && (local.history = [])}>{m.clear_all_history()}</Button>
		<label class="flex items-center justify-between gap-4 px-3">
			<span>{m.save_history()}</span>
			<Toggle bind:checked={settings.saveHistory} />
		</label>
	</aside>
</div>
