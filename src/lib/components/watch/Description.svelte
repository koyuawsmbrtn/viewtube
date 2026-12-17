<script>
	// The grey description box: views + date, expandable text, chapters.
	import { RichText } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { full, clock } from '#lib/utils/format.js';
	import { seekTo, playback } from '#lib/state/player.svelte.js';

	/** @type {{ video: import('#lib/api.js').VideoDetails }} */
	let { video } = $props();
	let expanded = $state(false);
	const tags = $derived(video.keywords.slice(0, 3).map((k) => '#' + k.replace(/\s+/g, '')));
	const activeChapter = $derived(video.chapters.findLastIndex((c) => c.start <= playback.currentTime));

	$effect(() => {
		video.id;
		expanded = false;
	});
</script>

<div
	class={['bg-tint rounded-xl p-3 text-sm', !expanded && 'hover:bg-tint-strong cursor-pointer']}
	role="button"
	tabindex="0"
	onclick={() => (expanded = true)}
	onkeydown={(e) => e.key === 'Enter' && (expanded = true)}
>
	<p class="font-medium">
		{expanded ? m.views_full({ count: full(video.views) }) : m.views_short({ count: new Intl.NumberFormat(undefined, { notation: 'compact' }).format(video.views) })}
		&nbsp;{expanded ? video.published : video.relativeDate}
		{#if !expanded}<span class="text-fg-muted">&nbsp;{tags.join(' ')}</span>{/if}
	</p>
	<div class={[!expanded && 'line-clamp-2']}><RichText text={video.description} /></div>

	{#if expanded}
		{#if video.chapters.length}
			<h3 class="mt-6 mb-3 text-base font-bold">{m.chapters()}</h3>
			<div class="scrollbar-thin flex gap-3 overflow-x-auto pb-2">
				{#each video.chapters as c, i (i)}
					<button type="button" class={['flex w-40 shrink-0 flex-col gap-2 rounded-lg p-1 text-start', i === activeChapter ? 'bg-tint-strong' : 'hover:bg-tint-strong']} onclick={(e) => (e.stopPropagation(), seekTo(c.start))}>
						{#if c.thumbnail}<img src={c.thumbnail} alt="" class="aspect-video w-full rounded object-cover" loading="lazy" />{/if}
						<span class="line-clamp-2 font-medium">{c.title}</span>
						<span class="text-link text-xs">{clock(c.start)}</span>
					</button>
				{/each}
			</div>
		{/if}
		<button type="button" class="mt-4 font-medium" onclick={(e) => (e.stopPropagation(), (expanded = false))}>{m.show_less()}</button>
	{:else}
		<span class="font-medium">{m.more()}</span>
	{/if}
</div>
