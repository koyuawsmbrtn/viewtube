<script>
	import { onMount } from 'svelte';
	import SocialMeta from '#lib/components/meta/SocialMeta.svelte';
	import { goto } from '$app/navigation';
	import { api, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ChipBar, InfiniteScroll } from '#lib/components/ui/index.js';
	import VideoGrid from '#lib/components/video/VideoGrid.svelte';
	import { countryName } from '#lib/utils/locale.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { accountSubs } from '#lib/state/subscriptions.svelte.js';
	import { local, isSeen } from '#lib/state/library.svelte.js';
	import { isHidden } from '#lib/state/hidden.svelte.js';
	import { interleave, subscriptionPool } from '#lib/utils/feedMix.js';

	let { data } = $props();

	let videos = $derived(data.feed.videos);
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const fresh = $derived(mounted ? videos.filter((v) => !isSeen(v) && !isHidden(v)) : videos);
	/** @type {any[]} */
	let localPool = [];

	$effect(() => {
		const onAll = data.chip === (data.feed.chips[0]?.id ?? 'all');
		const channels = local.subscriptions.map((c) => c.id).slice(0, 100);
		if (auth.state.signedIn || !onAll || !channels.length) return;
		const base = data.feed.videos;
		let stale = false;
		api(`/feed${qs({ type: 'subscriptions', channels: channels.join(',') })}`)
			.then((/** @type {any} */ r) => {
				if (stale) return;
				localPool = subscriptionPool(r.videos);
				videos = interleave(base, localPool, new Set());
			})
			.catch(() => {});
		return () => (stale = true);
	});
	let continuation = $derived(data.feed.continuation);
	let switching = $state(false);
	const labels = $derived(data.feed.chips.map((c) => c.label));

	/** @param {string} label */
	async function select(label) {
		const chip = data.feed.chips.find((c) => c.label === label)?.id;
		switching = true;
		await goto(`/${qs({ chip: chip && chip !== data.feed.chips[0]?.id ? chip : null })}`, { reset: false });
		switching = false;
	}

	async function more() {
		if (!continuation) return false;
		const r = /** @type {any} */ (await api(`/feed${qs({ continuation })}`));
		const before = videos.length;
		videos = appendUnique(videos, localPool.length ? interleave(r.videos, localPool, new Set(videos.map((v) => v.id))) : r.videos);
		continuation = videos.length > before ? r.continuation : null;
		return videos.length > before;
	}
</script>

<svelte:head><title>ViewTube</title></svelte:head>
<SocialMeta title="ViewTube" description="Watch YouTube videos with ViewTube, an alternative YouTube web client." path="/" />

<div class="mx-auto max-w-[2200px] px-4 sm:px-6">
	{#if labels.length}
		<div class="bg-page/95 sticky top-14 z-20 -mx-4 px-4 backdrop-blur sm:-mx-6 sm:px-6">
			<ChipBar chips={labels} selected={data.feed.chips.find((c) => c.id === data.chip)?.label ?? labels[0]} onselect={select} />
		</div>
	{/if}

	{#if !data.feed.personalized && data.feed.region}
		<h1 class="mt-2 mb-4 text-xl font-bold">{m.trending_in({ country: countryName(data.feed.region) })}</h1>
	{/if}

	<div class={['pt-4 pb-10 transition-opacity', switching && 'opacity-50']}>
		{#if fresh.length || switching}
			<VideoGrid items={fresh} loading={switching && !fresh.length} hideable />
		{:else}
			<p class="text-fg-muted py-24 text-center">{m.nothing_here()}</p>
		{/if}
		<InfiniteScroll onmore={more} enabled={!!continuation} />
	</div>
</div>
