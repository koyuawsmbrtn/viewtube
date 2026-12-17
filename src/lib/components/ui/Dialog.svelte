<script>
	// Modal dialog on top of a dimmed page, using the native <dialog> element
	// (focus trapping and Escape handling for free).
	import IconButton from './IconButton.svelte';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * @type {{
	 *   open: boolean,
	 *   title?: string,
	 *   width?: string,
	 *   children: import('svelte').Snippet,
	 *   actions?: import('svelte').Snippet,
	 * }}
	 */
	let { open = $bindable(), title, width = 'max-w-md', children, actions } = $props();

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	$effect(() => {
		if (open && !dialog?.open) dialog?.showModal();
		if (!open && dialog?.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	onclose={() => (open = false)}
	onclick={(e) => e.target === dialog && (open = false)}
	class={[
		'bg-overlay text-fg m-auto w-[calc(100%-2rem)] rounded-2xl p-0 shadow-2xl backdrop:bg-black/60',
		width
	]}
>
	{#if open}
		<div class="flex max-h-[85dvh] flex-col">
			{#if title}
				<header class="flex items-center justify-between gap-4 px-6 pt-5 pb-3">
					<h2 class="text-base font-medium">{title}</h2>
					<IconButton icon="close" size="sm" label={m.close()} onclick={() => (open = false)} />
				</header>
			{/if}
			<div class="scrollbar-thin overflow-y-auto px-6 pb-5">
				{@render children()}
			</div>
			{#if actions}
				<footer class="border-line flex justify-end gap-2 border-t px-6 py-3">{@render actions()}</footer>
			{/if}
		</div>
	{/if}
</dialog>
