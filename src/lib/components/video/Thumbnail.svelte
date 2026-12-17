<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { watchedFraction, addToWatchLater, isInWatchLater } from '#lib/state/library.svelte.js';
	import { addToQueue } from '#lib/state/player.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';

	/** @type {{ video: import('#lib/api.js').Video, rounded?: string, hoverActions?: boolean }} */
	let { video, rounded = 'rounded-xl', hoverActions = true } = $props();

	const progress = $derived(watchedFraction(video.id));
	const saved = $derived(isInWatchLater(video.id));
	let src = $derived(`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`);
</script>

<div class={['group/thumb bg-tint relative aspect-video overflow-hidden', rounded]}>
	<img
		{src}
		alt=""
		loading="lazy"
		referrerpolicy="no-referrer"
		class="size-full object-cover transition duration-300 group-hover/thumb:scale-[1.02]"
		onerror={() => (src = video.thumbnail)}
	/>

	{#if video.live}
		<span class="bg-accent absolute end-1.5 bottom-1.5 flex items-center gap-1 rounded px-1 text-xs font-medium text-white">
			<span class="size-1.5 rounded-full bg-white"></span>{m.live_badge()}
		</span>
	{:else if video.upcoming}
		<span class="absolute end-1.5 bottom-1.5 rounded bg-black/80 px-1 py-px text-xs font-medium text-white uppercase">{video.badge ?? m.upcoming_badge()}</span>
	{:else if video.duration}
		<span class="absolute end-1.5 bottom-1.5 rounded bg-black/80 px-1 py-px text-xs font-medium text-white">{video.duration}</span>
	{/if}

	{#if progress > 0.02}
		<div class="absolute inset-x-0 bottom-0 h-1 bg-white/40">
			<div class="bg-accent h-full" style:width="{progress * 100}%"></div>
		</div>
	{/if}

	{#if hoverActions}
		<div class="absolute end-1.5 top-1.5 flex flex-col gap-1 opacity-0 transition group-hover/thumb:opacity-100 focus-within:opacity-100">
			<button
				type="button"
				class="flex size-7 items-center justify-center rounded bg-black/80 text-white"
				title={saved ? m.saved_watch_later() : m.watch_later()}
				aria-label={m.watch_later()}
				onclick={(e) => {
					e.preventDefault();
					e.stopPropagation();
					addToWatchLater(video);
				}}
			>
				<Icon name={saved ? 'check' : 'watchLater'} size={18} />
			</button>
			<button
				type="button"
				class="flex size-7 items-center justify-center rounded bg-black/80 text-white"
				title={m.add_to_queue()}
				aria-label={m.add_to_queue()}
				onclick={(e) => {
					e.preventDefault();
					e.stopPropagation();
					addToQueue(video);
					toast(m.toast_added_to_queue());
				}}
			>
				<Icon name="queue" size={18} />
			</button>
		</div>
	{/if}
</div>
