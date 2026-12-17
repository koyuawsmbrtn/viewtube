<script>
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ src?: string, name?: string, size?: number, live?: boolean, class?: string }} */
	let { src = '', name = '', size = 36, live = false, class: cls = '' } = $props();
	let failed = $state(false);
	const initial = $derived(name.replace(/^@/, '').charAt(0).toUpperCase());
	const hue = $derived([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0));
	const ring = $derived(Math.max(2, Math.round(size / 40)));
</script>

{#snippet face(/** @type {string} */ extra)}
	{#if src && !failed}
		<img
			{src}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			referrerpolicy="no-referrer"
			onerror={() => (failed = true)}
			class={['shrink-0 rounded-full bg-tint object-cover', extra]}
			style:width="{size}px"
			style:height="{size}px"
		/>
	{:else}
		<span
			class={['inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white', extra]}
			style:width="{size}px"
			style:height="{size}px"
			style:font-size="{size * 0.45}px"
			style:background="hsl({hue} 45% 45%)"
			aria-hidden="true">{initial}</span
		>
	{/if}
{/snippet}

{#if live}
	<span
		class={['bg-accent relative inline-flex shrink-0 rounded-full', cls]}
		style:padding="{ring}px"
				style:width="{size}px"
		style:height="{size}px"
		title={m.live_now()}
	>
		<span class="bg-page flex size-full rounded-full" style:padding="{ring}px">
			{@render face('!size-full')}
		</span>
		{#if size >= 48}
			<span
				class="absolute start-1/2 -bottom-1 -translate-x-1/2 bg-accent rounded px-1 font-medium leading-tight tracking-wide text-white rtl:translate-x-1/2"
				style:font-size="{Math.max(10, Math.round(size / 11))}px">{m.live_badge()}</span
			>
		{/if}
	</span>
{:else}
	{@render face(cls)}
{/if}
