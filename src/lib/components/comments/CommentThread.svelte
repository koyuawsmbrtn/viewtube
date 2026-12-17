<script>
	// A top-level comment and its replies, rebuilt into a conversation tree.
	import { api, post, qs } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Icon, Spinner } from '#lib/components/ui/index.js';
	import { buildTree } from '#lib/utils/commentTree.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import CommentNode from './CommentNode.svelte';

	/** @type {{ comment: import('#lib/api.js').Comment, videoId: string, onremoved: () => void, onedited: (text: string) => void }} */
	let { comment, videoId, onremoved, onedited } = $props();

	/** @type {import('#lib/api.js').Comment[]} */
	let replies = $state([]);
	/** @type {string | null} */
	let continuation = $state(null);
	let open = $state(false);
	let loading = $state(false);
	let loaded = $state(false);

	const tree = $derived(buildTree(replies));
	const root = $derived({ ...comment, children: tree, depth: 0 });

	/** @param {string} path */
	async function fetchReplies(path) {
		loading = true;
		try {
			const r = /** @type {{ replies: import('#lib/api.js').Comment[], continuation: string | null }} */ (await api(path));
			replies = [...replies, ...r.replies.filter((x) => !replies.some((y) => y.id === x.id))];
			continuation = r.continuation;
			loaded = true;
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
		} finally {
			loading = false;
		}
	}

	async function toggle() {
		open = !open;
		if (open && !loaded) await fetchReplies(`/replies${qs({ thread: comment.thread })}`);
	}

	/** @param {string} text */
	async function reply(text) {
		try {
			const r = /** @type {{ id: string }} */ (await post(`/comments/${videoId}`, { text, thread: comment.thread }));
			const a = auth.state.account;
			replies = [...replies, { mine: true, id: r.id || 'local-' + Date.now(), author: a?.handle || a?.name || '', authorId: '', authorThumbnail: a?.photo ?? '', isOwner: false, pinned: false, hearted: false, content: text, published: m.just_now(), likes: '', replyCount: 0 }];
			open = true;
			loaded = true;
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
			throw e;
		}
	}

	/** @param {import('#lib/api.js').Comment} c @param {string} text */
	async function change(c, text) {
		try {
			await api(`/comments/${videoId}`, { method: 'PATCH', body: JSON.stringify({ commentId: c.id, text }) });
			if (c.id === comment.id) onedited(text);
			else replies = replies.map((x) => (x.id === c.id ? { ...x, content: text } : x));
			toast(m.toast_comment_edited());
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
			throw e;
		}
	}

	/** Delete the thread's own comment or one of its replies. @param {import('#lib/api.js').Comment} c */
	async function remove(c) {
		try {
			await api(`/comments/${videoId}`, { method: 'DELETE', body: JSON.stringify({ commentId: c.id }) });
			if (c.id === comment.id) onremoved();
			else replies = replies.filter((x) => x.id !== c.id);
			toast(m.toast_comment_deleted());
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
		}
	}
</script>

<CommentNode node={open ? root : { ...root, children: [] }} {videoId} onreply={reply} ondelete={remove} onedit={change} top>
	{#if comment.replyCount > 0 || replies.length}
		<button type="button" class="text-link hover:bg-link/10 -ms-3 mt-1 flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium" onclick={toggle}>
			<Icon name={open ? 'expandLess' : 'expandMore'} size={20} />
			{open ? m.hide_replies() : m.n_replies({ count: Math.max(comment.replyCount, replies.length) })}
		</button>
	{/if}
	{#if open}
		{#if loading}<div class="py-3"><Spinner size={24} /></div>{/if}
		{#if continuation && !loading}
			<button type="button" class="text-link hover:bg-link/10 mt-2 -ms-3 flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium" onclick={() => fetchReplies(`/replies${qs({ continuation })}`)}>
				<Icon name="reply" size={18} class="rotate-180" />{m.show_more_replies()}
			</button>
		{/if}
	{/if}
</CommentNode>
