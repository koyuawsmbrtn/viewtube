<script>
	import { Avatar } from '#lib/components/ui/index.js';
	import SubscribeButton from './SubscribeButton.svelte';

	/** @type {{ channel: import('#lib/api.js').Channel }} */
	let { channel } = $props();
</script>

<article class="flex items-center gap-4 py-2 sm:gap-8">
	<a href="/channel/{channel.id}" class="flex w-2/5 max-w-[500px] min-w-28 justify-center">
		<Avatar src={channel.thumbnail} name={channel.title} size={136} class="max-sm:!size-20" />
	</a>
	<div class="min-w-0 flex-1">
		<a href="/channel/{channel.id}" class="text-lg">{channel.title}</a>
		<div class="text-fg-muted text-xs">{[channel.handle, channel.subscribers, channel.videoCount].filter(Boolean).join(' • ')}</div>
		<p class="text-fg-muted mt-1 line-clamp-2 text-xs">{channel.description}</p>
	</div>
	<SubscribeButton channel={{ id: channel.id, title: channel.title, thumbnail: channel.thumbnail }} />
</article>
