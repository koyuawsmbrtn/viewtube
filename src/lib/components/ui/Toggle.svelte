<script>
	/** @type {{ checked: boolean, label?: string, size?: 'sm' | 'md' } & Record<string, any>} */
	let { checked = $bindable(), label, size = 'md', ...rest } = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-label={label}
	onclick={() => (checked = !checked)}
	class={[
		'relative inline-flex shrink-0 items-center rounded-full transition',
		size === 'sm' ? 'h-3.5 w-8' : 'h-5 w-9',
		checked ? 'bg-link/60' : 'bg-fg-muted/40'
	]}
	{...rest}
>
	<span
		class={[
			'absolute rounded-full shadow transition-all',
			size === 'sm' ? 'size-5 -ms-1' : 'size-4 ms-0.5',
			checked ? 'bg-link translate-x-4 rtl:-translate-x-4' : 'bg-white'
		]}
	></span>
</button>
