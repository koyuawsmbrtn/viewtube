<script>
	// Horizontally scrolling row of chips with fade + arrow buttons at the edges.
	import Chip from './Chip.svelte';
	import IconButton from './IconButton.svelte';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ chips: string[], selected: string, onselect: (chip: string) => void }} */
	let { chips, selected, onselect } = $props();

	/** @type {HTMLDivElement | undefined} */
	let scroller = $state();
	let atStart = $state(true);
	let atEnd = $state(false);

	function update() {
		if (!scroller) return;
		const start = Math.abs(scroller.scrollLeft);
		atStart = start < 4;
		atEnd = start + scroller.clientWidth >= scroller.scrollWidth - 4;
	}
	/** @param {1 | -1} dir */
	function scroll(dir) {
		const rtl = getComputedStyle(/** @type {HTMLElement} */ (scroller)).direction === 'rtl';
		scroller?.scrollBy({ left: dir * (rtl ? -1 : 1) * 300, behavior: 'smooth' });
	}
	$effect(() => {
		chips;
		update();
	});
</script>

<div class="relative">
	<div bind:this={scroller} onscroll={update} class="scrollbar-none flex gap-3 overflow-x-auto py-3">
		{#each chips as chip (chip)}
			<Chip selected={chip === selected} onclick={() => onselect(chip)}>{chip}</Chip>
		{/each}
	</div>
	{#if !atStart}
		<div class="from-page via-page absolute inset-y-0 start-0 flex items-center bg-gradient-to-r rtl:bg-gradient-to-l to-transparent pe-8">
			<IconButton icon="chevronLeft" class="rtl:rotate-180" label={m.previous()} onclick={() => scroll(-1)} />
		</div>
	{/if}
	{#if !atEnd}
		<div class="from-page via-page absolute inset-y-0 end-0 flex items-center bg-gradient-to-l rtl:bg-gradient-to-r to-transparent ps-8">
			<IconButton icon="chevronRight" class="rtl:rotate-180" label={m.next()} onclick={() => scroll(1)} />
		</div>
	{/if}
</div>
