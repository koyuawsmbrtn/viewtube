<script>
	import { Dialog } from 'noph-ui';
	import IconButton from './IconButton.svelte';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * @type {{
	 *   open: boolean,
	 *   title?: string,
	 *   width?: string,
	 *   children: import('svelte').Snippet,
	 *   actions?: import('svelte').Snippet,
	 *   }}
	 */
	let { open = $bindable(), title, width = 'max-w-md', children, actions } = $props();

	/** @type {Record<string, string>} */
	const widths = { 'max-w-sm': '24rem', 'max-w-md': '28rem', 'max-w-lg': '32rem', 'max-w-xl': '36rem', 'max-w-2xl': '42rem', 'max-w-3xl': '48rem' };
	const size = $derived(widths[width] ?? width.match(/^max-w-\[(.+)\]$/)?.[1] ?? '28rem');

	/** @type {HTMLDialogElement | undefined} */
	let element = $state();

	$effect(() => {
		if (open && !element?.open) element?.showModal();
		if (!open && element?.open) element.close();
	});
</script>

<Dialog bind:element onclose={() => (open = false)} class="vt-dialog" style="--np-dialog-container-width: {size}" actions={actions}>
	{#if open}
		{#if title}
			<header class="flex items-center justify-between gap-4 pb-3">
				<h2 class="text-base font-medium">{title}</h2>
				<IconButton icon="close" size="sm" label={m.close()} onclick={() => (open = false)} />
			</header>
		{/if}
		{@render children()}
	{/if}
</Dialog>
