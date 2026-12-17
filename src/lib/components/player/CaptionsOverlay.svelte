<script>
	// Renders the active subtitle cues YouTube-style (we hide the browser's own
	// rendering so size/background follow the settings and controls).
	import { settings } from '#lib/state/settings.svelte.js';

	/** @type {{ track: TextTrack | null, raised: boolean, playerHeight: number }} */
	let { track, raised, playerHeight } = $props();
	/** @type {string[]} */
	let lines = $state([]);

	$effect(() => {
		if (!track) return void (lines = []);
		const t = track;
		t.mode = 'hidden';
		const update = () => {
			lines = [...(t.activeCues ?? [])].map((c) => /** @type {VTTCue} */ (c).text.replace(/<[^>]+>/g, ''));
		};
		t.addEventListener('cuechange', update);
		update();
		return () => t.removeEventListener('cuechange', update);
	});

	const fontSize = $derived(Math.max(12, playerHeight / 22) * settings.captions.size);
</script>

{#if lines.length}
	<div class={['pointer-events-none absolute inset-x-0 flex flex-col items-center px-[5%] transition-all', raised ? 'bottom-16' : 'bottom-[5%]']}>
		{#each lines as line, i (i)}
			<p class="text-center leading-snug whitespace-pre-line text-white" style:font-size="{fontSize}px">
				<span class="box-decoration-clone px-1.5" style:background="rgb(8 8 8 / {settings.captions.background})">{line}</span>
			</p>
		{/each}
	</div>
{/if}
