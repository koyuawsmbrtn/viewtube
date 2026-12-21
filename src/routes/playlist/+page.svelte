<script>
	import SocialMeta from '#lib/components/meta/SocialMeta.svelte';
	import { api, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, InfiniteScroll } from '#lib/components/ui/index.js';
	import VideoRow from '#lib/components/video/VideoRow.svelte';
	import { local, removeWatched } from '#lib/state/library.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { playback } from '#lib/state/player.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	let { data } = $props();

	const localList = $derived.by(() => {
		if (data.id === 'WL' && !auth.state.signedIn) return { title: m.watch_later(), videos: local.watchLater };
		const pl = local.playlists.find((p) => p.id === data.id);
		return pl ? { title: pl.title, videos: pl.videos } : null;
	});
	let remoteVideos = $derived(data.remote?.videos ?? []);
	let continuation = $derived(data.remote?.continuation ?? null);
	const title = $derived(data.remote?.title || localList?.title || (data.id === 'WL' ? m.watch_later() : data.id === 'LL' ? m.liked_videos() : ''));
	const videos = $derived(localList ? localList.videos : remoteVideos);
	const needsSignIn = $derived(data.error === 401 && !localList);

	async function more() {
		if (!continuation) return;
		const r = /** @type {any} */ (await api(`/playlists/${data.id}${qs({ continuation })}`));
		remoteVideos = appendUnique(remoteVideos, r.videos);
		continuation = r.continuation;
	}

	let clearing = $state(false);

	async function clearWatched() {
		clearing = true;
		try {
			if (!localList) while (continuation) await more();
			const gone = await removeWatched(data.id, videos);
			if (!localList) remoteVideos = remoteVideos.filter((/** @type {{ id: string }} */ x) => !gone.includes(x.id));
		} finally {
			clearing = false;
		}
	}

	function shuffle() {
		if (!videos.length) return;
		const v = videos[Math.floor(Math.random() * videos.length)];
		playback.playlist = null;
		location.href = `/watch?v=${v.id}&list=${data.id}`;
	}
</script>

<svelte:head><title>{title} • ViewTube</title></svelte:head>
{#if data.remote}
	<SocialMeta
		title={title}
		description={data.remote.description || [data.remote.author, data.remote.total].filter(Boolean).join(' • ')}
		path="/playlist?list={data.id}"
		image={videos[0] ? `https://i.ytimg.com/vi/${videos[0].id}/hqdefault.jpg` : ''}
		imageWidth={480}
		imageHeight={360}
		card="summary_large_image"
	/>
{/if}

<div class="mx-auto flex max-w-[1284px] flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
	<aside class="relative shrink-0 overflow-hidden rounded-2xl p-6 text-white lg:sticky lg:top-20 lg:h-[calc(100dvh-104px)] lg:w-90">
		{#if videos[0]}
			<img src="https://i.ytimg.com/vi/{videos[0].id}/hqdefault.jpg" alt="" class="absolute inset-0 size-full scale-150 object-cover blur-2xl" />
		{/if}
		<div class="absolute inset-0 bg-gradient-to-b from-black/40 to-black/80 {videos[0] ? '' : 'bg-neutral-700'}"></div>
		<div class="relative">
			{#if videos[0]}
				<img src="https://i.ytimg.com/vi/{videos[0].id}/mqdefault.jpg" alt="" class="aspect-video w-full rounded-xl object-cover" />
			{/if}
			<h1 class="mt-5 text-3xl font-bold">{title}</h1>
			{#if data.remote?.author}<p class="mt-3 font-medium">{data.remote.author}</p>{/if}
			<p class="mt-1 text-sm text-white/70">{[data.remote?.total || m.n_videos({ count: videos.length }), data.remote?.views, data.remote?.updated].filter(Boolean).join(' • ')}</p>
			{#if data.remote?.description}<p class="mt-3 line-clamp-4 text-sm text-white/80">{data.remote.description}</p>{/if}
			{#if videos.length}
				<div class="mt-5 flex gap-2">
					<Button variant="inverse" icon="play" class="flex-1 !bg-white !text-black" href="/watch?v={videos[0].id}&list={data.id}&index=1">{m.play_all()}</Button>
					<Button icon="shuffle" class="flex-1 !bg-white/20 !text-white" onclick={shuffle}>{m.shuffle()}</Button>
				</div>
				{#if data.id === 'WL'}
					<Button icon="delete" class="mt-2 w-full !bg-white/20 !text-white" disabled={clearing} onclick={clearWatched}>{m.remove_watched_videos()}</Button>
				{/if}
			{/if}
		</div>
	</aside>

	<section class="min-w-0 flex-1">
		{#if needsSignIn}
			<div class="flex flex-col items-center gap-4 py-24 text-center">
				<p class="text-lg">{m.sign_in_to_see()}</p>
				<Button variant="outline" icon="account" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
			</div>
		{:else if !videos.length}
			<p class="text-fg-muted py-24 text-center">{data.id === 'WL' ? m.watch_later_empty() : m.nothing_here()}</p>
		{:else}
			<ol class="flex flex-col gap-2">
				{#each videos as v, i (v.id + i)}
					<li class="flex items-center gap-2">
						<span class="text-fg-muted w-6 shrink-0 text-center text-sm">{i + 1}</span>
						<div class="min-w-0 flex-1">
							<VideoRow
								video={v}
								size="compact"
								href="/watch?v={v.id}&list={data.id}&index={i + 1}"
								playlistId={data.id === 'LL' ? undefined : data.id}
								onremoved={() => (remoteVideos = remoteVideos.filter((/** @type {{ id: string }} */ x) => x.id !== v.id))}
							/>
						</div>
					</li>
				{/each}
			</ol>
			<InfiniteScroll onmore={more} enabled={!!continuation} />
		{/if}
	</section>
</div>
