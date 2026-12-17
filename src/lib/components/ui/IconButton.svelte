<script>
	// Round icon-only button. `label` is required: it becomes the tooltip and
	// the accessible name.
	import Icon from './Icon.svelte';

	/**
	 * @type {{
	 *   icon: import('./icons.js').IconName,
	 *   label: string,
	 *   size?: 'sm' | 'md' | 'lg',
	 *   active?: boolean,
	 *   flip?: boolean,
	 *   href?: string,
	 *   class?: string,
	 * } & Record<string, any>}
	 */
	let { icon, label, size = 'md', active = false, flip = false, href, class: cls = '', ...rest } = $props();

	/** @type {Record<string, [string, number]>} */
	const sizes = { sm: ['size-8', 18], md: ['size-10', 24], lg: ['size-12', 28] };
	const [box, px] = $derived(sizes[size]);
	const classes = $derived([
		'inline-flex items-center justify-center rounded-full transition hover:bg-tint active:bg-tint-strong disabled:opacity-40',
		box,
		active && 'bg-tint',
		cls
	]);
</script>

{#if href}
	<a {href} class={classes} aria-label={label} title={label} {...rest}>
		<Icon name={icon} size={px} {flip} />
	</a>
{:else}
	<button type="button" class={classes} aria-label={label} title={label} {...rest}>
		<Icon name={icon} size={px} {flip} />
	</button>
{/if}
