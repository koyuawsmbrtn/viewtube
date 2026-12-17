<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { targets } from '#lib/utils/share.js';

	/** @type {{ url: string, title: string, onembed: () => void }} */
	let { url, title, onembed } = $props();

	/** @type {HTMLDivElement | undefined} */
	let row = $state();
	let start = $state(true);
	let end = $state(false);

	function edges() {
		if (!row) return;
		const x = Math.abs(row.scrollLeft);
		start = x < 4;
		end = x + row.clientWidth >= row.scrollWidth - 4;
	}

	/** @param {number} dir */
	function scroll(dir) {
		const rtl = row && getComputedStyle(row).direction === 'rtl';
		row?.scrollBy({ left: dir * (rtl ? -1 : 1) * 280, behavior: 'smooth' });
	}

	$effect(() => {
		if (!row) return;
		const watch = new ResizeObserver(edges);
		watch.observe(row);
		return () => watch.disconnect();
	});

	const native = typeof navigator !== 'undefined' && !!navigator.share;
</script>

{#snippet tile(/** @type {string} */ label)}
	<span class="w-16 truncate text-center text-xs">{label}</span>
{/snippet}

<div class="relative">
	<div bind:this={row} onscroll={edges} class="scrollbar-none flex gap-3 overflow-x-auto py-1">
		<button type="button" class="flex shrink-0 flex-col items-center gap-2" onclick={onembed}>
			<span class="bg-tint flex size-15 items-center justify-center rounded-full"><Icon name="code" size={28} /></span>
			{@render tile(m.share_embed())}
		</button>
		{#each targets as t (t.name)}
			<a href={t.href(url, title)} target="_blank" rel="noopener noreferrer" class="flex shrink-0 flex-col items-center gap-2">
				<span class="flex size-15 items-center justify-center rounded-full text-white" style:background={t.color}>
					<svg viewBox="0 0 24 24" class="size-7 fill-current" aria-hidden="true"><path d={t.path} /></svg>
				</span>
				{@render tile(t.name)}
			</a>
		{/each}
		<a href="mailto:?subject={encodeURIComponent(title)}&body={encodeURIComponent(url)}" class="flex shrink-0 flex-col items-center gap-2">
			<span class="bg-tint flex size-15 items-center justify-center rounded-full"><Icon name="mail" size={28} /></span>
			{@render tile(m.share_email())}
		</a>
		{#if native}
			<button type="button" class="flex shrink-0 flex-col items-center gap-2" onclick={() => navigator.share({ url, title }).catch(() => {})}>
				<span class="bg-tint flex size-15 items-center justify-center rounded-full"><Icon name="more" size={28} /></span>
				{@render tile(m.share_more())}
			</button>
		{/if}
	</div>
	{#if !start}
		<button type="button" aria-label={m.previous()} class="bg-overlay ring-line absolute start-0 top-4 flex size-10 items-center justify-center rounded-full shadow-lg ring-1" onclick={() => scroll(-1)}>
			<Icon name="chevronLeft" class="rtl:rotate-180" />
		</button>
	{/if}
	{#if !end}
		<button type="button" aria-label={m.next()} class="bg-overlay ring-line absolute end-0 top-4 flex size-10 items-center justify-center rounded-full shadow-lg ring-1" onclick={() => scroll(1)}>
			<Icon name="chevronRight" class="rtl:rotate-180" />
		</button>
	{/if}
</div>
