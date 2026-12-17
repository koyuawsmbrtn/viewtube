<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { auth, isMine } from '#lib/state/auth.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { hasLiked, canUnlike, toggleCommentLike, likeCount } from '#lib/state/commentLikes.svelte.js';

	/**
	 * @type {{
	 *   node: import('#lib/utils/commentTree.js').CommentNode,
	 *   videoId: string,
	 *   collapsible: boolean,
	 *   onreply: () => void,
	 *   onedit: () => void,
	 *   oncollapse: () => void,
	 *   ondelete: () => Promise<void>,
	 *   }}
	 */
	let { node, videoId, collapsible, onreply, onedit, oncollapse, ondelete } = $props();
	let confirming = $state(false);
	let deleting = $state(false);
	const liked = $derived(hasLiked(node));
	const mine = $derived(isMine(node) && !node.id.startsWith('local-'));

	function like() {
		if (!auth.state.signedIn) return (ui.signInOpen = true);
		if (!liked || canUnlike(node)) toggleCommentLike(videoId, node);
	}

	async function remove() {
		if (!confirming) return (confirming = true);
		deleting = true;
		try {
			await ondelete();
		} finally {
			deleting = false;
			confirming = false;
		}
	}

	const pill = 'hover:bg-tint flex items-center gap-1 rounded-full px-3 py-1.5 font-medium';
</script>

<div class="text-fg-muted -ms-2 mt-1 flex items-center gap-1 text-xs">
	<button type="button" class={[pill, 'px-2', liked && 'text-accent']} title={liked ? (canUnlike(node) ? m.unlike() : m.comment_liked()) : m.like()} aria-pressed={liked} onclick={like}>
		<Icon name={liked ? 'heart' : 'heartOutline'} size={16} />{likeCount(node)}
	</button>
	{#if node.hearted}
		<span class="text-accent flex items-center px-1" title={m.hearted_by_creator()}><Icon name="heart" size={14} /></span>
	{/if}
	<button type="button" class={pill} onclick={onreply}><Icon name="reply" size={16} />{m.reply()}</button>
	{#if collapsible}
		<button type="button" class={pill} onclick={oncollapse}>{m.collapse()}</button>
	{/if}
	{#if mine}
		<button type="button" class={pill} onclick={onedit}><Icon name="edit" size={16} />{m.edit()}</button>
		<button
			type="button"
			class={['flex items-center gap-1 rounded-full px-3 py-1.5 font-medium', confirming ? 'bg-red-600 text-white hover:bg-red-700' : 'hover:bg-tint']}
			disabled={deleting}
			onclick={remove}
			onblur={() => !deleting && (confirming = false)}
		>
			<Icon name="delete" size={16} />{confirming ? m.delete_confirm() : m.delete()}
		</button>
	{/if}
</div>
