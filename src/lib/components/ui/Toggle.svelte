<script>
	import { Switch } from 'noph-ui';

	/** @type {{ checked: boolean, label?: string, size?: 'sm' | 'md' } & Record<string, any>} */
	let { checked = $bindable(), label, size = 'md', ...rest } = $props();
</script>

<Switch bind:selected={checked} aria-label={label} class={['vt-switch', size === 'sm' && 'vt-switch-sm']} {...rest} />
