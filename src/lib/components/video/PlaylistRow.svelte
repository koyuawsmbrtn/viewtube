<script>
	// Playlist / mix result: stacked thumbnail with the video count.
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ playlist: import('#lib/api.js').Playlist, layout?: 'row' | 'card' }} */
	let { playlist, layout = 'row' } = $props();
	const href = $derived(`/playlist?list=${playlist.id}`);
</script>

<article class={layout === 'row' ? 'flex gap-4' : 'flex flex-col gap-3'}>
	<a {href} class={['relative shrink-0', layout === 'row' ? 'w-2/5 max-w-[500px] min-w-40' : '']}>
		<div class="bg-tint-strong absolute inset-x-3 -top-1.5 h-4 rounded-t-xl"></div>
		<div class="bg-tint relative aspect-video overflow-hidden rounded-xl">
			{#if playlist.thumbnail}
				<img src={playlist.thumbnail} alt="" loading="lazy" referrerpolicy="no-referrer" class="size-full object-cover" />
			{:else}
				<div class="text-fg-muted flex size-full items-center justify-center">
					<Icon name={playlist.id === 'WL' ? 'watchLater' : playlist.id === 'LL' ? 'like' : 'list'} size={40} />
				</div>
			{/if}
			<span class="absolute end-1.5 bottom-1.5 flex items-center gap-1 rounded bg-black/80 px-1 text-xs font-medium text-white">
				<Icon name="list" size={16} />{playlist.videoCount && playlist.videoCount !== '0' ? playlist.videoCount : m.no_videos()}
			</span>
		</div>
	</a>
	<div class="min-w-0">
		<a {href} class="line-clamp-2 text-base font-medium">{playlist.title}</a>
		<div class="text-fg-muted mt-1 text-sm">{playlist.mix ? m.mix() : playlist.author}</div>
		<a {href} class="text-fg-muted hover:text-fg mt-1 block text-sm font-medium">{m.view_full_playlist()}</a>
	</div>
</article>
