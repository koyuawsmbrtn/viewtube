<script>
	/** @type {{ tabs: { id: string, label: string, href?: string }[], selected: string, onselect?: (id: string) => void }} */
	let { tabs, selected, onselect } = $props();
</script>

<div class="border-line scrollbar-none flex gap-6 overflow-x-auto border-b" role="tablist">
	{#each tabs as tab (tab.id)}
		{@const active = tab.id === selected}
		<svelte:element
			this={tab.href ? 'a' : 'button'}
			href={tab.href}
			type={tab.href ? undefined : 'button'}
			role="tab"
			tabindex="0"
			aria-selected={active}
			onclick={() => onselect?.(tab.id)}
			class={[
				'-mb-px border-b-2 py-3 text-base font-medium whitespace-nowrap transition',
				active ? 'border-fg text-fg' : 'text-fg-muted hover:border-fg-muted border-transparent'
			]}>{tab.label}</svelte:element
		>
	{/each}
</div>
