<script>
	// Watch page: player, info, comments and the sidebar with playlist /
	// queue / related videos. Theater mode only rearranges the grid, so the
	// player is never remounted when toggling it.
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { playback } from '#lib/state/player.svelte.js';
	import { local } from '#lib/state/library.svelte.js';
	import Player from '#lib/components/player/Player.svelte';
	import UpcomingSlate from '#lib/components/watch/UpcomingSlate.svelte';
	import ItemList from '#lib/components/video/ItemList.svelte';
	import VideoInfo from '#lib/components/watch/VideoInfo.svelte';
	import PlaylistPanel from '#lib/components/watch/PlaylistPanel.svelte';
	import QueuePanel from '#lib/components/watch/QueuePanel.svelte';
	import Comments from '#lib/components/comments/Comments.svelte';
	import LiveChat from '#lib/components/live/LiveChat.svelte';

	let { data } = $props();
	const video = $derived(data.video);
	let width = $state(1400);
	const wide = $derived(width >= 1016);

	// Hand the video (and playlist context) to the player.
	$effect(() => {
		const v = data.video;
		if (playback.video?.id !== v.id) playback.video = v;

		const pl = data.playlist;
		const localPl = data.list?.startsWith('local-') ? local.playlists.find((p) => p.id === data.list) : null;
		const videos = pl?.videos ?? localPl?.videos ?? (data.list === 'WL' ? local.watchLater : null);
		if (data.list && videos) {
			const found = videos.findIndex((/** @type {{ id: string }} */ x) => x.id === v.id);
			// Keep loop/shuffle when staying in the same list. Read untracked:
			// this effect writes playback.playlist, so tracking it would loop.
			const prev = untrack(() => playback.playlist);
			playback.playlist = {
				id: data.list,
				title: pl?.title ?? localPl?.title ?? m.watch_later(),
				author: pl?.author ?? '',
				videos: $state.snapshot(videos),
				index: found >= 0 ? found : Math.max(0, data.index - 1),
				loop: prev?.id === data.list ? prev.loop : false,
				shuffle: prev?.id === data.list ? prev.shuffle : false
			};
		} else playback.playlist = null;
	});

	// Leaving the watch page stops playback.
	$effect(() => () => (playback.video = null));

	const theater = $derived(playback.theater && wide);
</script>

<svelte:head><title>{video.title} - ViewTube</title></svelte:head>
<svelte:window bind:innerWidth={width} />

<div
	class={[
		'mx-auto grid gap-x-6',
		theater
			? 'max-w-none grid-cols-[minmax(0,1fr)_402px] grid-rows-[auto_1fr] [grid-template-areas:"player_player""main_side"]'
			: wide
				? 'max-w-[1754px] grid-cols-[minmax(0,1fr)_402px] grid-rows-[auto_1fr] px-6 pt-6 [grid-template-areas:"player_side""main_side"]'
				: 'grid-cols-1 sm:px-6 sm:pt-6 [grid-template-areas:"player""main""side"]'
	]}
>
	<div class={['[grid-area:player]', theater && 'bg-black']}>
		<div class={theater ? 'mx-auto aspect-video max-h-[calc(100dvh-169px)]' : 'aspect-video w-full'}>
			{#if video.upcoming}
				<UpcomingSlate {video} />
			{:else}
				<Player startAt={data.start} />
			{/if}
		</div>
	</div>

	<div class={['min-w-0 px-4 [grid-area:main] sm:px-0', theater && 'ps-6']}>
		<VideoInfo {video} />
		{#if wide && !video.live}<Comments videoId={video.id} />{/if}
	</div>

	<aside class={['min-w-0 px-4 [grid-area:side] sm:px-0', theater && 'pe-6 pt-6']}>
		{#if video.live}
			{#key video.id}<LiveChat videoId={video.id} />{/key}
		{/if}
		<PlaylistPanel />
		<QueuePanel />
		<ItemList items={video.related} size="compact" />
		{#if !wide && !video.live}<Comments videoId={video.id} />{/if}
	</aside>
</div>
