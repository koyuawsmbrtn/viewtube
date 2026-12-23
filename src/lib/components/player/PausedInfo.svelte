<script>
	import { Avatar } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ video: import('#lib/api.js').VideoDetails, visible: boolean }} */
	let { video, visible } = $props();

	const views = $derived(video.views ? m.views_short({ count: new Intl.NumberFormat(undefined, { notation: 'compact' }).format(video.views) }) : '');
	const line = $derived([video.author, views, video.relativeDate].filter(Boolean).join(' • '));
</script>

<div
	class={[
		'pointer-events-none absolute inset-x-0 top-0 flex items-start gap-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent ps-4 pe-16 pt-3 pb-14 transition-opacity duration-200',
		visible ? 'opacity-100' : 'opacity-0'
	]}
	aria-hidden={!visible}
>
	{#if video.authorId}
		<a href="/channel/{video.authorId}" class={['shrink-0', visible && 'pointer-events-auto']} tabindex={visible ? 0 : -1} aria-label={video.author}>
			<Avatar src={video.authorThumbnail} name={video.author} size={40} />
		</a>
	{/if}
	<div class="min-w-0 flex-1">
		<p class="font-heading line-clamp-2 text-lg leading-snug font-medium">{video.title}</p>
		{#if line}<p class="mt-0.5 truncate text-sm text-white/80">{line}</p>{/if}
	</div>
</div>
