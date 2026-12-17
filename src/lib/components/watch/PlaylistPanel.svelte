<script>
	// The playlist box beside the player on /watch?list=…
	import { IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { playback } from '#lib/state/player.svelte.js';

	const pl = $derived(playback.playlist);
	/** @type {HTMLOListElement | undefined} */
	let list = $state();

	$effect(() => {
		const i = pl?.index;
		list?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' });
	});
</script>

{#if pl}
	<section class="border-line mb-4 overflow-hidden rounded-xl border">
		<header class="bg-tint px-4 pt-3 pb-1">
			<h2 class="text-xl font-bold">{pl.title}</h2>
			<p class="text-fg-muted text-xs">{pl.author} – {pl.index + 1} / {pl.videos.length}</p>
			<div class="-ms-2 mt-1 flex">
				<IconButton icon="loop" label={m.loop_playlist()} active={pl.loop} onclick={() => pl && (pl.loop = !pl.loop)} />
				<IconButton icon="shuffle" label={m.shuffle()} active={pl.shuffle} onclick={() => pl && (pl.shuffle = !pl.shuffle)} />
			</div>
		</header>
		<ol bind:this={list} class="scrollbar-thin max-h-96 overflow-y-auto py-2">
			{#each pl.videos as v, i (v.id + i)}
				<li data-i={i}>
					<a href="/watch?v={v.id}&list={pl.id}&index={i + 1}" class={['flex items-center gap-2 py-1 pe-3', i === pl.index ? 'bg-tint-strong' : 'hover:bg-tint']}>
						<span class="text-fg-muted w-6 shrink-0 text-center text-xs">{i === pl.index ? '▶' : i + 1}</span>
						<img src="https://i.ytimg.com/vi/{v.id}/mqdefault.jpg" alt="" loading="lazy" class="aspect-video w-24 shrink-0 rounded-lg object-cover" />
						<div class="min-w-0">
							<p class="line-clamp-2 text-sm font-medium">{v.title}</p>
							<p class="text-fg-muted truncate text-xs">{v.author}</p>
						</div>
					</a>
				</li>
			{/each}
		</ol>
	</section>
{/if}
