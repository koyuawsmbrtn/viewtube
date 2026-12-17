<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { categoryName } from './sponsorblock.js';

	/**
	 * @type {{
	 *   manualSkip: import('#lib/api.js').Segment | null,
	 *   poi: import('#lib/api.js').Segment | null,
	 *   time: number,
	 *   onskip: (segment: import('#lib/api.js').Segment) => void,
	 *   onseek: (t: number) => void
	 * }}
	 */
	let { manualSkip, poi, time, onskip, onseek } = $props();

	const style = 'animate-fade-in absolute end-3 bottom-20 flex items-center gap-2 rounded-lg bg-black/80 px-4 py-2.5 text-sm font-medium hover:bg-black';
</script>

{#if manualSkip}
	<button type="button" class={style} onclick={() => manualSkip && onskip(manualSkip)}>
		{m.skip_segment({ category: categoryName(manualSkip.category) })}<Icon name="skip" size={20} />
	</button>
{:else if poi && time < poi.start - 2 && time < 30}
	<button type="button" class={style} onclick={() => poi && onseek(poi.start)}>
		<Icon name="star" size={20} />{m.jump_to_highlight()}
	</button>
{/if}
