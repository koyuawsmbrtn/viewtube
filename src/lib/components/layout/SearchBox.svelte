<script>
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api, qs } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Icon, IconButton } from '#lib/components/ui/index.js';
	import { localMatches, thumbFor, isRemoved, forgetSearch, rememberSearch } from '#lib/state/searchHistory.svelte.js';
	import SearchSuggestion from './SearchSuggestion.svelte';
	import VoiceSearch from './VoiceSearch.svelte';

	/** @typedef {import('#lib/state/searchHistory.svelte.js').SearchItem} Item */

	/** @type {{ onclose?: () => void, autofocus?: boolean }} */
	let { onclose, autofocus = false } = $props();

	let query = $state(page.url.searchParams.get('search_query') ?? '');
	/** @type {Item[]} */
	let remote = $state([]);
	let typed = $state('');
	let active = $state(-1);
	let focused = $state(false);
	let open = $state(false);
	let voice = $state(false);
	let voiceOpen = $state(false);
	/** @type {ReturnType<typeof setTimeout>} */
	let timer;
	let request = 0;

	$effect(() => {
		voice = 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
	});

	const items = $derived.by(() => {
		const k = (/** @type {string} */ s) => s.trim().toLowerCase();
		const seen = new Set();
		/** @type {Item[]} */
		const out = [];
		const add = (/** @type {Item} */ it) => {
			if (seen.has(k(it.text)) || (it.history && isRemoved(it.text))) return;
			seen.add(k(it.text));
			out.push({ ...it, thumb: it.history ? thumbFor(it.text) : undefined });
		};
		const history = remote.filter((r) => r.history);
		history.forEach(add);
		for (const e of localMatches(typed, typed ? 4 : 12)) add({ text: e.q, history: true });
		remote.filter((r) => !r.history).forEach(add);
		return out.slice(0, typed ? 14 : 12);
	});

	function load() {
		clearTimeout(timer);
		active = -1;
		const q = query.trim();
		const n = ++request;
		timer = setTimeout(
			async () => {
				const r = /** @type {Item[]} */ (await api(`/suggestions${qs({ q })}`).catch(() => []));
				if (n !== request) return;
				remote = r;
				typed = q;
			},
			q ? 150 : 0
		);
	}

	function focus() {
		focused = true;
		open = true;
		load();
	}

	/** @param {string} [q] */
	function submit(q = query) {
		q = q.trim();
		if (!q) return;
		query = q;
		open = false;
		rememberSearch(q);
		/** @type {HTMLInputElement | null} */ (document.activeElement)?.blur?.();
		onclose?.();
		goto(`/results${qs({ search_query: q })}`);
	}

	/** @param {Item} it */
	function remove(it) {
		remote = remote.filter((r) => r.text !== it.text);
		forgetSearch(it.text);
	}

	/** @param {KeyboardEvent} e */
	function keys(e) {
		if (e.key === 'Escape') return (open = false);
		if (!items.length || !open) return;
		if (e.key === 'ArrowDown') active = (active + 1) % items.length;
		else if (e.key === 'ArrowUp') active = (active - 1 + items.length) % items.length;
		else if (e.key === 'Delete' && e.shiftKey && items[active]?.history) remove(items[active]);
		else return;
		e.preventDefault();
		if (active >= 0 && items[active]) query = items[active].text;
	}
</script>

<form role="search" class="flex w-full max-w-[692px] items-center" onsubmit={(e) => (e.preventDefault(), submit())}>
	{#if onclose}
		<IconButton type="button" icon="chevronLeft" class="me-2 rtl:rotate-180" label={m.back()} onclick={onclose} />
	{/if}
	<div class="relative flex min-w-0 flex-1 items-center">
		<div class={['bg-page flex h-10 flex-1 items-center rounded-s-full border ps-4', focused ? 'border-link ms-0' : 'border-line ms-8 sm:ms-8']}>
			{#if focused}<Icon name="search" size={20} class="text-fg me-3" />{/if}
			<!-- svelte-ignore a11y_autofocus -->
			<input
				type="search"
				bind:value={query}
				oninput={() => ((open = true), load())}
				onkeydown={keys}
				onfocus={focus}
				onblur={() => setTimeout(() => ((focused = false), (open = false)), 150)}
				placeholder={m.search()}
				aria-label={m.search()}
				autocomplete="off"
				{autofocus}
				class="h-full min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
			/>
			{#if query}
				<IconButton type="button" icon="close" size="sm" label={m.clear_search()} class="me-1" onclick={() => ((query = ''), load())} />
			{/if}
		</div>
		<button type="submit" class="bg-tint border-line flex h-10 w-16 items-center justify-center rounded-e-full border border-s-0" aria-label={m.search()} title={m.search()}>
			<Icon name="search" />
		</button>

		{#if open && focused && items.length}
			<ul class="bg-overlay ring-line absolute inset-x-0 top-11 z-50 rounded-xl py-4 shadow-xl ring-1 sm:end-16 sm:ms-8" role="listbox">
				{#each items as it, i (it.text)}
					<SearchSuggestion item={it} active={i === active} onpick={() => submit(it.text)} onremove={() => remove(it)} />
				{/each}
			</ul>
		{/if}
	</div>
	{#if voice}
		<button
			type="button"
			class="bg-tint hover:bg-tint-strong ms-3 flex size-10 shrink-0 items-center justify-center rounded-full"
			aria-label={m.voice_search()}
			title={m.voice_search()}
			onclick={() => ((open = false), (voiceOpen = true))}
		>
			<Icon name="mic" />
		</button>
	{/if}
</form>

{#if voice}
	<VoiceSearch bind:open={voiceOpen} onresult={(text) => submit(text)} />
{/if}
