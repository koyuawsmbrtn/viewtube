<script>
	// One live chat line: regular message, Super Chat / Super Sticker card,
	// or new-member banner.
	import { Avatar, Icon } from '#lib/components/ui/index.js';

	/** @type {{ item: import('#lib/api.js').ChatItem }} */
	let { item } = $props();
	const owner = $derived(item.badges.some((b) => b.kind === 'owner'));
	const mod = $derived(item.badges.some((b) => b.kind === 'moderator'));
	const member = $derived(item.badges.some((b) => b.kind === 'member'));
	const nameClass = $derived(
		owner ? 'rounded bg-[#ffd600] px-1 text-black' : mod ? 'text-[#5e84f1]' : member ? 'text-[#2ba640]' : 'text-fg-muted'
	);
</script>

{#snippet body()}
	{#each item.message as run, i (i)}
		{#if run.emoji}<img src={run.emoji} alt={run.alt} title={run.alt} class="mx-px inline size-6 align-middle" loading="lazy" referrerpolicy="no-referrer" />{:else}{run.text}{/if}
	{/each}
{/snippet}

{#snippet name()}
	<span class={['font-medium', nameClass]}>{item.author}</span>
	{#each item.badges as b, i (i)}
		{#if b.icon}<img src={b.icon} alt={b.label} title={b.label} class="ms-0.5 inline size-4 align-middle" referrerpolicy="no-referrer" />
		{:else if b.kind === 'moderator'}<span title={b.label} class="ms-0.5 inline-flex align-middle text-[#5e84f1]"><Icon name="wrench" size={14} /></span>
		{:else if b.kind === 'verified'}<span title={b.label} class="text-fg-muted ms-0.5 inline-flex align-middle"><Icon name="verified" size={14} /></span>{/if}
	{/each}
{/snippet}

{#if item.kind === 'paid' || item.kind === 'sticker'}
	<div class="my-1 overflow-hidden rounded-lg text-sm text-black" style:background={item.color ?? '#1de9b6'}>
		<div class="flex items-center gap-3 px-3 py-2" style:background={item.headerColor ?? 'transparent'}>
			<Avatar src={item.photo} name={item.author} size={40} />
			<div class="min-w-0">
				<p class="truncate opacity-80">{item.author}</p>
				<p class="font-bold">{item.amount}</p>
			</div>
			{#if item.sticker}<img src={item.sticker} alt="" class="ms-auto size-14" referrerpolicy="no-referrer" />{/if}
		</div>
		{#if item.message.length}<p class="px-3 py-2 break-words">{@render body()}</p>{/if}
	</div>
{:else if item.kind === 'member'}
	<div class="my-1 flex items-center gap-3 rounded-lg bg-[#0f9d58] px-3 py-2 text-sm text-white">
		<Avatar src={item.photo} name={item.author} size={32} />
		<div class="min-w-0"><p class="font-medium">{item.author}</p><p class="text-white/80">{item.header}</p></div>
	</div>
{:else}
	<div class="flex gap-3 px-1 py-1 text-[13px] leading-5">
		<Avatar src={item.photo} name={item.author} size={24} />
		<p class="min-w-0 break-words">{@render name()} <span class="ms-1">{@render body()}</span></p>
	</div>
{/if}
