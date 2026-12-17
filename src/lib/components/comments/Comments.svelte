<script>
	// Comment section: count, sort (Top / Newest), composer and the threads.
	import { api, post, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Menu, MenuItem, Button, InfiniteScroll, Skeleton } from '#lib/components/ui/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import CommentComposer from './CommentComposer.svelte';
	import CommentThread from './CommentThread.svelte';

	/** @type {{ videoId: string }} */
	let { videoId } = $props();

	/** @type {'top' | 'new'} */
	let sort = $state('top');
	/** @type {import('#lib/api.js').Comment[]} */
	let comments = $state([]);
	let count = $state('');
	/** @type {string | null} */
	let continuation = $state(null);
	let loading = $state(true);
	let disabled = $state(false);

	$effect(() => {
		const id = videoId;
		const s = sort;
		comments = [];
		loading = true;
		disabled = false;
		api(`/comments/${id}${qs({ sort: s })}`)
			.then((/** @type {any} */ r) => {
				if (id !== videoId) return;
				comments = r.comments;
				count = r.count;
				continuation = r.continuation;
				disabled = !!r.disabled;
			})
			.catch(() => (disabled = true))
			.finally(() => (loading = false));
	});

	async function more() {
		if (!continuation) return;
		const r = /** @type {any} */ (await api(`/comments/${videoId}${qs({ continuation })}`));
		comments = appendUnique(comments, r.comments);
		continuation = r.continuation;
	}

	/** @param {string} text */
	async function add(text) {
		try {
			const r = /** @type {{ id: string }} */ (await post(`/comments/${videoId}`, { text }));
			const a = auth.state.account;
			comments = [{ mine: true, id: r.id || 'local-' + Date.now(), author: a?.handle || a?.name || '', authorId: '', authorThumbnail: a?.photo ?? '', isOwner: false, pinned: false, hearted: false, content: text, published: m.just_now(), likes: '', replyCount: 0 }, ...comments];
			toast(m.toast_comment_posted());
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
			throw e;
		}
	}
</script>

<section class="mt-6" aria-label={m.comments()}>
	{#if disabled}
		<p class="text-fg-muted py-6 text-center">{m.comments_disabled()}</p>
	{:else}
		<header class="mb-6 flex items-center gap-8">
			<h2 class="text-xl font-bold">{count || m.comments()}</h2>
			<Menu align="start">
				{#snippet trigger(props)}
					<Button variant="ghost" icon="sort" {...props}>{m.sort_by()}</Button>
				{/snippet}
				<MenuItem checked={sort === 'top'} onclick={() => (sort = 'top')}>{m.top_comments()}</MenuItem>
				<MenuItem checked={sort === 'new'} onclick={() => (sort = 'new')}>{m.newest_first()}</MenuItem>
			</Menu>
		</header>
		<CommentComposer placeholder={m.add_comment()} onsubmit={add} />
		<div class="mt-8 flex flex-col gap-6">
			{#each comments as c (c.id)}
				<CommentThread comment={c} {videoId} onremoved={() => (comments = comments.filter((x) => x.id !== c.id))} onedited={(text) => (comments = comments.map((x) => (x.id === c.id ? { ...x, content: text } : x)))} />
			{/each}
			{#if loading}
				{#each { length: 4 }, i (i)}
					<div class="flex gap-3">
						<Skeleton class="size-10 rounded-full" />
						<div class="flex flex-1 flex-col gap-2"><Skeleton class="h-3 w-40" /><Skeleton class="h-4 w-3/4" /></div>
					</div>
				{/each}
			{/if}
		</div>
		<InfiniteScroll onmore={more} enabled={!!continuation} />
	{/if}
</section>
