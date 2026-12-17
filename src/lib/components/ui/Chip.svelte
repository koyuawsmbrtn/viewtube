<script>
	import { Ripple } from 'noph-ui';

	/** @type {{ selected?: boolean, children: import('svelte').Snippet } & Record<string, any>} */
	let { selected = false, children, ...rest } = $props();

	/** @type {HTMLButtonElement | undefined} */
	let element = $state();
</script>

<button
	bind:this={element}
	type="button"
	class={[
		'relative h-8 shrink-0 overflow-hidden rounded-lg px-3 text-sm font-medium whitespace-nowrap transition',
		selected ? 'bg-inverse text-on-inverse' : 'bg-tint hover:bg-tint-strong'
	]}
	aria-pressed={selected}
	{...rest}
>
	<Ripple forElement={element} />
	{@render children()}
</button>
