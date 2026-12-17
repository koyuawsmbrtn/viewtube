<script>
	// Live chat beside a stream, fed by Server-Sent Events from the server.
	// Sticks to the newest message unless you scroll up.
	import { post } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, IconButton, Icon } from '#lib/components/ui/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import ChatMessage from './ChatMessage.svelte';

	/** @type {{ videoId: string }} */
	let { videoId } = $props();

	const MAX = 250;
	/** @type {import('#lib/api.js').ChatItem[]} */
	let items = $state([]);
	let viewers = $state('');
	let open = $state(true);
	let ended = $state(false);
	let connected = $state(false);
	let stuck = $state(true);
	let text = $state('');
	let sending = $state(false);
	/** @type {HTMLDivElement | undefined} */
	let list = $state();

	$effect(() => {
		if (!open) return;
		items = [];
		ended = false;
		connected = false;
		const es = new EventSource(`/api/v1/livechat/${videoId}`);
		es.addEventListener('ready', () => (connected = true));
		es.addEventListener('chat', (e) => {
			const add = /** @type {import('#lib/api.js').ChatItem[]} */ (JSON.parse(e.data));
			const next = [...items, ...add.filter((a) => !items.some((x) => x.id === a.id))];
			items = next.length > MAX ? next.slice(-MAX) : next;
		});
		es.addEventListener('meta', (e) => (viewers = JSON.parse(e.data).viewers));
		es.addEventListener('end', () => ((ended = true), es.close()));
		return () => es.close();
	});

	// Keep scrolled to the bottom while "stuck".
	$effect(() => {
		items.length;
		if (stuck && list) requestAnimationFrame(() => list && (list.scrollTop = list.scrollHeight));
	});

	function onscroll() {
		if (!list) return;
		stuck = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
	}

	async function send() {
		if (!text.trim() || sending) return;
		sending = true;
		try {
			await post(`/livechat/${videoId}`, { text });
			text = '';
			stuck = true;
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
		} finally {
			sending = false;
		}
	}
</script>

<section class="border-line mb-4 flex flex-col overflow-hidden rounded-xl border" aria-label={m.live_chat()}>
	<header class="border-line flex items-center justify-between border-b px-4 py-2">
		<div>
			<h2 class="font-medium">{m.live_chat()}</h2>
			{#if viewers}<p class="text-fg-muted text-xs">{viewers}</p>{/if}
		</div>
		<IconButton icon={open ? 'expandLess' : 'expandMore'} size="sm" label={open ? m.hide_chat() : m.show_chat()} onclick={() => (open = !open)} />
	</header>

	{#if open}
		<div class="relative">
			<div bind:this={list} {onscroll} class="scrollbar-thin h-[min(560px,60dvh)] overflow-y-auto px-3 py-2" role="log" aria-live="off">
				{#each items as item (item.id)}
					<ChatMessage {item} />
				{:else}
					<p class="text-fg-muted py-10 text-center text-sm">{ended ? m.chat_ended() : connected ? m.chat_welcome() : m.chat_connecting()}</p>
				{/each}
			</div>
			{#if !stuck}
				<button type="button" class="bg-overlay ring-line absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium shadow-lg ring-1" onclick={() => ((stuck = true), list && (list.scrollTop = list.scrollHeight))}>
					<Icon name="expandMore" size={18} />{m.newest_messages()}
				</button>
			{/if}
		</div>
		<footer class="border-line border-t p-3">
			{#if auth.state.signedIn}
				<form class="flex items-center gap-2" onsubmit={(e) => (e.preventDefault(), send())}>
					<input bind:value={text} maxlength="200" placeholder={m.chat_placeholder()} class="bg-tint min-w-0 flex-1 rounded-full px-4 py-2 text-sm outline-none" />
					<IconButton icon="next" label={m.send()} type="submit" disabled={!text.trim() || sending} />
				</form>
			{:else}
				<Button variant="outline" icon="account" class="w-full" onclick={() => (ui.signInOpen = true)}>{m.sign_in_to_chat()}</Button>
			{/if}
		</footer>
	{/if}
</section>
