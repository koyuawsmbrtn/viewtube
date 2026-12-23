<script>
	import { playback } from '#lib/state/player.svelte.js';
	import Player from '#lib/components/player/Player.svelte';
	import UpcomingSlate from '#lib/components/watch/UpcomingSlate.svelte';
	import { Avatar } from '#lib/components/ui/index.js';

	let { data } = $props();
	const video = $derived(data.video);
	const watchUrl = $derived(`/watch?v=${video.id}`);

	$effect(() => {
		playback.queue = [];
		playback.playlist = null;
		if (playback.video?.id !== data.video.id) playback.video = data.video;
	});

	$effect(() => () => (playback.video = null));
</script>

<svelte:head>
	<title>{video.title} • ViewTube</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="group/embed fixed inset-0 bg-black text-white">
	{#if video.upcoming}
		<UpcomingSlate {video} />
	{:else}
		<Player startAt={data.start} embed />
	{/if}
	<div class="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent p-3 opacity-0 transition-opacity group-hover/embed:opacity-100">
		<a href="/channel/{video.authorId}" target="_blank" rel="noopener" class="pointer-events-auto shrink-0">
			<Avatar src={video.authorThumbnail} name={video.author} size={40} />
		</a>
		<a href={watchUrl} target="_blank" rel="noopener" class="pointer-events-auto font-heading min-w-0 truncate text-lg font-medium">{video.title}</a>
	</div>
</div>
