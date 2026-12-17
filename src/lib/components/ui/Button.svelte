<script>
	// The pill button used everywhere: Subscribe, Like, Share, Save, Sign in …
	import Icon from './Icon.svelte';

	/**
	 * @type {{
	 *   variant?: 'tonal' | 'filled' | 'inverse' | 'outline' | 'ghost' | 'accent',
	 *   size?: 'sm' | 'md',
	 *   icon?: import('./icons.js').IconName,
	 *   iconFlip?: boolean,
	 *   href?: string,
	 *   class?: string,
	 *   children?: import('svelte').Snippet,
	 * } & Record<string, any>}
	 */
	let { variant = 'tonal', size = 'md', icon, iconFlip = false, href, class: cls = '', children, ...rest } = $props();

	const variants = {
		tonal: 'bg-tint hover:bg-tint-strong text-fg',
		filled: 'bg-link text-white hover:brightness-110',
		inverse: 'bg-inverse text-on-inverse hover:opacity-90',
		outline: 'border border-line text-link hover:bg-link/10',
		ghost: 'hover:bg-tint text-fg',
		accent: 'bg-accent text-white hover:brightness-110'
	};
	const sizes = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-9 px-4 text-sm gap-2' };
	const classes = $derived([
		'inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap transition select-none disabled:opacity-50 disabled:pointer-events-none',
		variants[variant],
		sizes[size],
		icon && children && (size === 'sm' ? 'pl-2' : 'pl-3'),
		cls
	]);
</script>

{#if href}
	<a {href} class={classes} {...rest}>
		{#if icon}<Icon name={icon} flip={iconFlip} size={size === 'sm' ? 18 : 22} />{/if}
		{@render children?.()}
	</a>
{:else}
	<button type="button" class={classes} {...rest}>
		{#if icon}<Icon name={icon} flip={iconFlip} size={size === 'sm' ? 18 : 22} />{/if}
		{@render children?.()}
	</button>
{/if}
