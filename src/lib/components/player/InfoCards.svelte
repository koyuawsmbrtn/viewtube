<script>
	import { SvelteSet } from 'svelte/reactivity';
	import { Icon, IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ cards: import('#lib/api.js').InfoCard[], time: number, controls: boolean }} */
	let { cards, time, controls } = $props();

	let open = $state(false);
	const dismissed = new SvelteSet();
	const key = (/** @type {import('#lib/api.js').InfoCard} */ c) => `${c.href}@${c.start}`;
	const available = $derived(cards.filter((c) => c.start <= time + 0.5));
	const teaser = $derived(open ? null : available.find((c) => c.teaser && time < c.start + c.teaserFor && !dismissed.has(key(c))));
</script>

{#if available.length}
	<div class="absolute end-2 top-2 z-20 flex flex-col items-end gap-2">
		<div class="flex items-center gap-1">
			{#if teaser}
				<button
					type="button"
					class="animate-appear max-w-64 truncate rounded-full bg-black/70 px-3 py-1.5 text-sm"
					onclick={() => ((open = true), dismissed.add(key(teaser)))}>{teaser.teaser}</button
				>
			{/if}
			{#if controls || teaser || open}
				<IconButton icon={open ? 'close' : 'info'} label={open ? m.close() : m.info_cards()} class="!bg-black/50 !text-white" onclick={() => (open = !open)} />
			{/if}
		</div>
		{#if open}
			<ul class="flex max-h-56 w-72 flex-col gap-2 overflow-y-auto rounded-xl bg-black/85 p-2 text-white">
				{#each available as c (key(c))}
					<li>
						<a
							href={c.href}
							target={c.external ? '_blank' : undefined}
							rel={c.external ? 'noopener noreferrer' : undefined}
							class="flex gap-3 rounded-lg p-1 hover:bg-white/10"
							onclick={() => (open = false)}
						>
							<span class={['relative shrink-0 overflow-hidden bg-white/10', c.kind === 'channel' ? 'size-14 rounded-full' : 'aspect-video w-28 rounded-md']}>
								{#if c.image}<img src={c.image} alt="" class="size-full object-cover" referrerpolicy="no-referrer" />{/if}
								{#if c.badge}<span class="absolute end-1 bottom-1 rounded bg-black/80 px-1 text-[11px]">{c.badge}</span>{/if}
							</span>
							<span class="min-w-0 flex-1">
								<span class="line-clamp-2 text-sm leading-tight font-medium">{c.title}</span>
								{#if c.subtitle}<span class="mt-0.5 line-clamp-2 text-xs text-white/70">{c.subtitle}</span>{/if}
							</span>
							{#if c.external}<Icon name="external" size={16} class="shrink-0 text-white/70" />{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}
