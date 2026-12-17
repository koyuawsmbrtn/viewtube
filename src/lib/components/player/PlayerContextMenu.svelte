<script>
	import { Icon } from '#lib/components/ui/index.js';

	/**
	 * @type {{
	 *   x: number, y: number, width: number, height: number,
	 *   items: { icon: import('#lib/components/ui/icons.js').IconName, label: string, run: () => void, checked?: boolean }[],
	 *   onclose: () => void
	 * }}
	 */
	let { x, y, width, height, items, onclose } = $props();
</script>

<div class="absolute z-40 w-64 rounded-xl bg-black/90 py-2 text-sm backdrop-blur" style:left="{Math.min(x, width - 260)}px" style:top="{Math.min(y, height - 220)}px">
	{#each items as item (item.label)}
		<button type="button" class="flex w-full items-center gap-4 px-4 py-2 text-start hover:bg-white/10" onclick={() => (onclose(), item.run())}>
			<Icon name={item.icon} size={20} /><span class="flex-1">{item.label}</span>
			{#if item.checked}<Icon name="check" size={20} />{/if}
		</button>
	{/each}
</div>
