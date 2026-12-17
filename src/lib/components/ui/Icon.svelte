<script>
	import { icons } from './icons.js';

	/**
	 * @type {{ name: import('./icons.js').IconName, size?: number, class?: string, flip?: boolean }}
	 */
	let { name, size = 24, class: cls = '', flip = false } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="currentColor"
	aria-hidden="true"
	class={['shrink-0', flip && 'rotate-180', cls]}
>
	<path d={icons[name]} />
</svg>
