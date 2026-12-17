<script>
	import { Button } from 'noph-ui';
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
	 *   } & Record<string, any>}
	 */
	let { variant = 'tonal', size = 'md', icon, iconFlip = false, href, class: cls = '', children, ...rest } = $props();

	/** @type {Record<string, 'tonal' | 'filled' | 'outlined' | 'text'>} */
	const kinds = { tonal: 'tonal', filled: 'filled', inverse: 'filled', outline: 'outlined', ghost: 'text', accent: 'filled' };
</script>

{#snippet start()}{#if icon}<Icon name={icon} flip={iconFlip} size={size === 'sm' ? 18 : 22} />{/if}{/snippet}

<Button
	variant={kinds[variant]}
	size="xs"
	{href}
	class={['vt-button', `vt-${variant}`, `vt-${size}`, icon && children && 'vt-with-icon', cls]}
	start={icon ? start : undefined}
	{...rest}
>
	{#if children}{@render children()}{/if}
</Button>
