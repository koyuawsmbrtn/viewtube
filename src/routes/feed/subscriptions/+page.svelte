<script>
	// Signed in: YouTube's subscription feed. Signed out: newest uploads of
	// locally subscribed channels (from their public RSS feeds).
	import { api, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { InfiniteScroll, Avatar } from '#lib/components/ui/index.js';
	import VideoGrid from '#lib/components/video/VideoGrid.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { local } from '#lib/state/library.svelte.js';

	/** @type {import('#lib/api.js').Video[]} */
	let videos = $state([]);
	/** @type {string | null} */
	let continuation = $state(null);
	let loading = $state(true);

	$effect(() => {
		const channels = auth.state.signedIn ? '' : local.subscriptions.map((c) => c.id).join(',');
		if (!auth.loaded) return;
		loading = true;
		api(`/feed${qs({ type: 'subscriptions', channels })}`)
			.then((/** @type {any} */ r) => ((videos = r.videos), (continuation = r.continuation)))
			.finally(() => (loading = false));
	});

	async function more() {
		const r = /** @type {any} */ (await api(`/feed${qs({ continuation })}`));
		videos = appendUnique(videos, r.videos);
		continuation = r.continuation;
	}
</script>

<svelte:head><title>{m.subscriptions()} - ViewTube</title></svelte:head>

<div class="mx-auto max-w-[2200px] px-4 py-6 sm:px-6">
	{#if !auth.state.signedIn && local.subscriptions.length}
		<div class="scrollbar-none mb-6 flex gap-4 overflow-x-auto">
			{#each local.subscriptions as c (c.id)}
				<a href="/channel/{c.id}" class="flex w-20 shrink-0 flex-col items-center gap-1 text-xs">
					<Avatar src={c.thumbnail} name={c.title} size={56} /><span class="w-full truncate text-center">{c.title}</span>
				</a>
			{/each}
		</div>
	{/if}
	<h1 class="mb-6 text-xl font-bold">{m.latest()}</h1>
	{#if !loading && !videos.length}
		<p class="text-fg-muted py-24 text-center">{m.no_subscriptions()}</p>
	{:else}
		<VideoGrid items={videos} {loading} />
	{/if}
	<InfiniteScroll onmore={more} enabled={!!continuation} />
</div>
