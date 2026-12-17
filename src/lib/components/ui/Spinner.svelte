<script>
	import { CircularProgress } from 'noph-ui';

	/** @type {{ size?: number, class?: string }} */
	let { size = 32, class: cls = '' } = $props();
</script>

<CircularProgress indeterminate track={false} role="status" aria-label="Loading" class={cls} style="--np-circular-progress-size: {size}px; --np-circular-progress-color: currentColor" />
