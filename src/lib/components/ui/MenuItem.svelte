<script>
	import Icon from './Icon.svelte';

	/**
	 * @type {{
	 *   icon?: import('./icons.js').IconName,
	 *   href?: string,
	 *   checked?: boolean,
	 *   trailing?: string,
	 *   children: import('svelte').Snippet,
	 *   } & Record<string, any>}
	 */
	let { icon, href, checked, trailing, children, ...rest } = $props();
	const cls = 'flex w-full items-center gap-4 px-4 py-2 text-start text-sm hover:bg-tint';
</script>

{#snippet body()}
	{#if checked !== undefined}
		<Icon name="check" size={20} class={checked ? '' : 'invisible'} />
	{:else if icon}
		<Icon name={icon} />
	{/if}
	<span class="flex-1">{@render children()}</span>
	{#if trailing}<span class="text-fg-muted">{trailing}</span>{/if}
{/snippet}

{#if href}
	<a role="menuitem" {href} class={cls} {...rest}>{@render body()}</a>
{:else}
	<button role="menuitem" type="button" class={cls} {...rest}>{@render body()}</button>
{/if}
