<script>
	/** @type {{ size?: number, class?: string }} */
	let { size = 32, class: cls = '' } = $props();
</script>

<svg class={['animate-spin', cls]} width={size} height={size} viewBox="0 0 24 24" role="status" aria-label="Loading">
	<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="44 20" stroke-linecap="round" />
</svg>
