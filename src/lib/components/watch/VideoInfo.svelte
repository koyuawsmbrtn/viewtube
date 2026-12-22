<script>
	import { Avatar, IconButton, Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { addToWatchLater, isInWatchLater } from '#lib/state/library.svelte.js';
	import { openSave, openShare } from '#lib/state/ui.svelte.js';
	import { playback } from '#lib/state/player.svelte.js';
	import SubscribeButton from '../video/SubscribeButton.svelte';
	import LikeDislike from './LikeDislike.svelte';
	import HypeButton from './HypeButton.svelte';
	import Description from './Description.svelte';

	/** @type {{ video: import('#lib/api.js').VideoDetails }} */
	let { video } = $props();
	const item = $derived(/** @type {import('#lib/api.js').Video} */ ({
		type: 'video', id: video.id, title: video.title, author: video.author, authorId: video.authorId,
		thumbnail: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`, duration: '', views: '', published: video.relativeDate, live: video.live
	}));
	const channel = $derived({ id: video.authorId, title: video.author, thumbnail: video.authorThumbnail });
</script>

<h1 class="mt-3 text-xl leading-7 font-bold">{video.title}</h1>

<div class="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
	<div class="flex min-w-0 items-center gap-3">
		<a href="/channel/{video.authorId}"><Avatar src={video.authorThumbnail} name={video.author} size={40} /></a>
		<div class="me-3 min-w-0">
			<a href="/channel/{video.authorId}" class="flex items-center gap-1 text-base font-medium">
				<span class="truncate">{video.author}</span>
				{#if video.authorVerified}<Icon name="verified" size={14} class="text-fg-muted" />{/if}
			</a>
			<p class="text-fg-muted text-xs">{video.subscribers}</p>
		</div>
		<SubscribeButton {channel} initial={video.subscribed} />
	</div>

	<div class="scrollbar-none -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-2">
		<LikeDislike videoId={video.id} likes={video.likes} liked={video.liked} />
		{#if video.hype}<HypeButton videoId={video.id} channelId={video.authorId} points={video.hype.points} />{/if}
		<IconButton icon="share" label={m.share()} class="bg-tint hover:bg-tint-strong shrink-0" onclick={() => openShare(video.id, video.title, playback.currentTime)} />
		<IconButton
			icon={isInWatchLater(video.id) ? 'check' : 'watchLater'}
			label={isInWatchLater(video.id) ? m.saved_watch_later() : m.watch_later()}
			class="bg-tint hover:bg-tint-strong shrink-0"
			onclick={() => addToWatchLater(item)}
		/>
		<IconButton icon="playlistAdd" label={m.save()} class="bg-tint hover:bg-tint-strong shrink-0" onclick={() => openSave(item)} />
	</div>
</div>

<div class="mt-3"><Description {video} /></div>
