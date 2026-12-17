<script>
	// The GIFs a comment links to, shown under its text. Looping video for
	// mp4 "GIFs"; both are muted, lazy and sent without a referrer.
	import { gifsIn } from '#lib/utils/gifs.js';

	/** @type {{ text: string }} */
	let { text } = $props();
	const gifs = $derived(gifsIn(text));
	/** Hide ones whose link turned out not to be a GIF. */
	let broken = $state(/** @type {Record<string, boolean>} */ ({}));
</script>

{#if gifs.length}
	<div class="mt-2 flex flex-wrap gap-2">
		{#each gifs.filter((g) => !broken[g.src]) as g (g.src)}
			<a href={g.href} target="_blank" rel="noopener noreferrer nofollow" class="bg-tint block overflow-hidden rounded-lg">
				{#if g.kind === 'video'}
					<video src={g.src} autoplay loop muted playsinline preload="metadata" class="max-h-60 max-w-full" onerror={() => (broken[g.src] = true)}></video>
				{:else}
					<img src={g.src} alt="GIF" loading="lazy" referrerpolicy="no-referrer" class="max-h-60 max-w-full" onerror={() => (broken[g.src] = true)} />
				{/if}
			</a>
		{/each}
	</div>
{/if}
