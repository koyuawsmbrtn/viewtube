<script>
	import { IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import VideoCard from '../video/VideoCard.svelte';
	import PlaylistRow from '../video/PlaylistRow.svelte';

	/** @type {{ title: string, more?: string, playlistId?: string, items: import('#lib/api.js').Item[] }} */
	let { title, more = '', playlistId = '', items } = $props();

	/** @type {HTMLDivElement | undefined} */
	let row = $state();
	let start = $state(true);
	let end = $state(false);

	function update() {
		if (!row) return;
		const x = Math.abs(row.scrollLeft);
		start = x < 4;
		end = x + row.clientWidth >= row.scrollWidth - 4;
	}

	/** @param {number} dir */
	function scroll(dir) {
		if (!row) return;
		const rtl = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
		row.scrollBy({ left: dir * rtl * row.clientWidth * 0.9, behavior: 'smooth' });
	}

	$effect(() => {
		items;
		update();
	});
</script>

<section class="mt-8">
	<div class="mb-4 flex items-center justify-between gap-4">
		<h2 class="text-xl font-bold">{title}</h2>
		{#if playlistId && more}
			<a href="/playlist?list={playlistId}" class="text-link rounded-full px-3 py-1.5 text-sm font-medium hover:bg-tint">{more}</a>
		{/if}
	</div>
	<div class="relative">
		<div bind:this={row} onscroll={update} class="scrollbar-none -mx-1 flex snap-x gap-4 overflow-x-auto px-1">
			{#each items as item (item.type + item.id)}
				<div class="w-[min(80vw,300px)] shrink-0 snap-start sm:w-[calc((100%-4rem)/3)] lg:w-[calc((100%-5rem)/4)] 2xl:w-[calc((100%-6rem)/6)]">
					{#if item.type === 'video'}
						<VideoCard video={item} />
					{:else if item.type === 'playlist'}
						<PlaylistRow playlist={item} layout="card" />
					{/if}
				</div>
			{/each}
		</div>
		{#if !start}
			<IconButton
				icon="chevronLeft"
				label={m.previous()}
				class="bg-page absolute start-0 top-[calc((100%-6rem)/2)] -translate-x-1/2 shadow-md rtl:translate-x-1/2"
				onclick={() => scroll(-1)}
			/>
		{/if}
		{#if !end}
			<IconButton
				icon="chevronRight"
				label={m.next()}
				class="bg-page absolute end-0 top-[calc((100%-6rem)/2)] translate-x-1/2 shadow-md rtl:-translate-x-1/2"
				onclick={() => scroll(1)}
			/>
		{/if}
	</div>
</section>
