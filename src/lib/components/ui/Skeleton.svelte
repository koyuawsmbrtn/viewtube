<script>
	/** @type {{ class?: string }} */
	let { class: cls = '' } = $props();
</script>

<div class={['bg-tint animate-pulse rounded-lg', cls]} aria-hidden="true"></div>
