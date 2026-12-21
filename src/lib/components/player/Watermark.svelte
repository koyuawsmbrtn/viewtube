<script>
	/** @type {{ watermark: import('#lib/api.js').Watermark, time: number, raised: boolean }} */
	let { watermark, time, raised } = $props();

	const shown = $derived(time >= watermark.start && (watermark.end <= watermark.start || time < watermark.end));
</script>

{#if shown}
	<a
		href={watermark.href || undefined}
		class={['absolute end-3 z-10 opacity-60 transition-[opacity,bottom] duration-200 hover:opacity-100', raised ? 'bottom-16' : 'bottom-3']}
		title={watermark.channel}
		aria-label={watermark.channel}
	>
		<img src={watermark.image} alt="" class="size-10 sm:size-12" referrerpolicy="no-referrer" />
	</a>
{/if}
