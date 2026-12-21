<script>
	import { Icon } from '#lib/components/ui/index.js';

	/** @type {{ elements: import('#lib/api.js').EndscreenElement[], time: number, ended: boolean }} */
	let { elements, time, ended } = $props();

	const active = $derived(elements.filter((e) => time >= e.start && (ended || !e.end || time <= e.end)));
	const round = (/** @type {string} */ style) => style === 'CHANNEL' || style === 'SUBSCRIBE';
</script>

{#if active.length}
	<div class="pointer-events-none absolute inset-0 z-10">
		{#each active as e (e.href + e.left + e.top)}
			<div
				class="group/end animate-appear pointer-events-auto absolute"
				style:left="{e.left * 100}%"
				style:top="{e.top * 100}%"
				style:width="{e.width * 100}%"
				style:aspect-ratio={e.aspect}
			>
				<a
					href={e.href}
					target={e.external ? '_blank' : undefined}
					rel={e.external ? 'noopener noreferrer' : undefined}
					class={[
						'relative block size-full overflow-hidden bg-black/60 shadow-lg ring-white/80 transition-shadow group-hover/end:ring-2',
						round(e.style) ? 'rounded-full' : 'rounded-md'
					]}
					aria-label={e.title}
				>
					{#if e.image}<img src={e.image} alt="" class="size-full object-cover" referrerpolicy="no-referrer" />{/if}
					{#if e.style === 'PLAYLIST' && e.playlistLength}
						<span class="absolute inset-y-0 end-0 flex w-2/5 flex-col items-center justify-center gap-1 bg-black/70 text-xs font-medium">
							<Icon name="list" size={20} />{e.playlistLength}
						</span>
					{/if}
					{#if e.duration && e.style === 'VIDEO'}
						<span class="absolute end-1 bottom-1 rounded bg-black/80 px-1 text-[11px] font-medium">{e.duration}</span>
					{/if}
					{#if e.style === 'SUBSCRIBE'}
						<span class="absolute inset-x-0 bottom-0 flex justify-center bg-black/60 py-0.5"><Icon name="subscriptions" size={14} /></span>
					{/if}
					{#if !round(e.style)}
						<span class="absolute inset-0 flex flex-col bg-gradient-to-b from-black/85 to-transparent p-2 opacity-0 transition-opacity group-hover/end:opacity-100">
							<span class="line-clamp-2 text-sm leading-tight font-medium">{e.title}</span>
							{#if e.metadata}<span class="mt-0.5 truncate text-xs text-white/80">{e.metadata}</span>{/if}
						</span>
					{/if}
				</a>
				{#if round(e.style)}
					<span class="pointer-events-none absolute top-1/2 start-full ms-3 hidden w-max max-w-56 -translate-y-1/2 rounded-md bg-black/85 px-3 py-2 group-hover/end:block">
						<span class="block text-sm font-medium">{e.title}</span>
						{#if e.metadata}<span class="block text-xs text-white/80">{e.metadata}</span>{/if}
					</span>
				{/if}
			</div>
		{/each}
	</div>
{/if}
