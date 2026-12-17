<script>
	/** @type {{ selected?: boolean, children: import('svelte').Snippet } & Record<string, any>} */
	let { selected = false, children, ...rest } = $props();
</script>

<button
	type="button"
	class={[
		'h-8 shrink-0 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition',
		selected ? 'bg-inverse text-on-inverse' : 'bg-tint hover:bg-tint-strong'
	]}
	aria-pressed={selected}
	{...rest}
>
	{@render children()}
</button>
