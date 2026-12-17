<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ item: import('#lib/state/searchHistory.svelte.js').SearchItem, active: boolean, onpick: () => void, onremove: () => void }} */
	let { item, active, onpick, onremove } = $props();
</script>

<li role="option" aria-selected={active} class={['group flex items-center', active ? 'bg-tint' : 'hover:bg-tint']}>
	<button type="button" class="flex min-w-0 flex-1 items-center gap-4 py-1.5 ps-4 text-start text-base font-medium" onmousedown={(e) => (e.preventDefault(), onpick())}>
		<Icon name={item.history ? 'history' : 'search'} size={20} class="text-fg-muted shrink-0" />
		<span class="min-w-0 flex-1 truncate">{item.text}</span>
		{#if item.thumb}
			<img src={item.thumb} alt="" referrerpolicy="no-referrer" class="aspect-video h-9 shrink-0 rounded-md object-cover" />
		{:else if item.avatar}
			<img src={item.avatar} alt="" referrerpolicy="no-referrer" class="size-8 shrink-0 rounded-full object-cover" />
		{/if}
	</button>
	{#if item.history}
		<button
			type="button"
			class={['text-link shrink-0 px-4 text-sm', active ? 'visible' : 'invisible group-hover:visible']}
			onmousedown={(e) => (e.preventDefault(), onremove())}>{m.remove()}</button
		>
	{:else}
		<span class="w-4 shrink-0"></span>
	{/if}
</li>
