<script>
	import { tick } from 'svelte';

	/**
	 * @type {{
	 *   trigger: import('svelte').Snippet<[Record<string, any>]>,
	 *   children: import('svelte').Snippet,
	 *   align?: 'start' | 'end',
	 *   placement?: 'below' | 'above',
	 *   class?: string,
	 *   open?: boolean,
	 *   }}
	 */
	let { trigger, children, align = 'end', placement = 'below', class: cls = '', open = $bindable(false) } = $props();

	/** @type {HTMLDivElement | undefined} */
	let root = $state();
	/** @type {HTMLDivElement | undefined} */
	let panel = $state();
	let style = $state('visibility:hidden');

	async function place() {
		await tick();
		if (!root || !panel) return;
		const anchor = root.getBoundingClientRect();
		const box = panel.getBoundingClientRect();
		const rtl = getComputedStyle(root).direction === 'rtl';
		const toEnd = (align === 'end') !== rtl;
		let left = toEnd ? anchor.right - box.width : anchor.left;
		left = Math.max(8, Math.min(left, innerWidth - box.width - 8));
		const below = anchor.bottom + 4;
		const above = anchor.top - box.height - 4;
		const fitsBelow = below + box.height <= innerHeight - 8;
		const fitsAbove = above >= 8;
		let top = placement === 'above' ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
		top = Math.max(8, Math.min(top, innerHeight - box.height - 8));
		style = `top:${top}px;left:${left}px`;
	}

	$effect(() => {
		if (open) {
			style = 'visibility:hidden';
			place();
		}
	});

	/** @param {MouseEvent} e */
	function outside(e) {
		if (open && root && !root.contains(/** @type {Node} */ (e.target)) && !panel?.contains(/** @type {Node} */ (e.target))) open = false;
	}
	/** @param {KeyboardEvent} e */
	function key(e) {
		if (open && e.key === 'Escape') open = false;
	}
	/** @param {Event} e */
	function scrolled(e) {
		if (open && !panel?.contains(/** @type {Node} */ (e.target))) open = false;
	}
</script>

<svelte:window onclick={outside} onkeydown={key} onresize={() => (open = false)} />
<svelte:document onscrollcapture={scrolled} />

<div class="relative inline-flex self-start" bind:this={root}>
	{@render trigger({
		'aria-haspopup': 'menu',
		'aria-expanded': open,
		onclick: (/** @type {MouseEvent} */ e) => {
			e.preventDefault();
			e.stopPropagation();
			open = !open;
		}
	})}
	{#if open}
		<div
			bind:this={panel}
			role="menu"
			tabindex="-1"
			onclick={() => (open = false)}
			onkeydown={() => {}}
			{style}
			class={['animate-fade-in bg-overlay fixed z-[60] max-h-[calc(100vh-16px)] min-w-56 overflow-y-auto rounded-xl py-2 shadow-xl ring-1 ring-line', cls]}
		>
			{@render children()}
		</div>
	{/if}
</div>
