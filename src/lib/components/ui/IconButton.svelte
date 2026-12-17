<script>
	import { IconButton } from 'noph-ui';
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
	 *   } & Record<string, any>}
	 */
	let { icon, label, size = 'md', active = false, flip = false, href, class: cls = '', ...rest } = $props();

	/** @type {Record<string, ['xs' | 's', number]>} */
	const sizes = { sm: ['xs', 18], md: ['s', 24], lg: ['s', 28] };
	const [box, px] = $derived(sizes[size]);
</script>

<IconButton variant="text" size={box} {href} aria-label={label} title={label} class={['vt-icon-button', `vt-${size}`, active && 'vt-active', cls]} {...rest}>
	<Icon name={icon} size={px} {flip} />
</IconButton>
