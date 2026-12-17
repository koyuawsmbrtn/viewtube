<script>
	import { Avatar, Icon, RichText } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { countDescendants } from '#lib/utils/commentTree.js';
	import CommentActions from './CommentActions.svelte';
	import CommentComposer from './CommentComposer.svelte';
	import CommentGifs from './CommentGifs.svelte';
	import Self from './CommentNode.svelte';

	/** @typedef {import('#lib/utils/commentTree.js').CommentNode} Node */

	/**
	 * @type {{
	 *   node: Node,
	 *   videoId: string,
	 *   onreply: (text: string) => Promise<void>,
	 *   ondelete: (node: Node) => Promise<void>,
	 *   onedit: (node: Node, text: string) => Promise<void>,
	 *   top?: boolean,
	 *   children?: import('svelte').Snippet,
	 *   }}
	 */
	let { node, videoId, onreply, ondelete, onedit, top = false, children } = $props();
	let collapsed = $state(false);
	let replying = $state(false);
	let editing = $state(false);
	const hidden = $derived(countDescendants(node));
	const size = $derived(top ? 40 : 24);
	const channel = $derived(node.authorId ? `/channel/${node.authorId}` : undefined);
	const threaded = $derived(!!(node.children.length || children));
	const mention = $derived(node.author.startsWith('@') ? node.author : '@' + node.author);

	/** @param {string} text */
	async function save(text) {
		await onedit(node, text);
		editing = false;
	}
</script>

<div class="flex gap-3" class:mt-4={!top}>
	<div class="flex shrink-0 flex-col items-center">
		<a href={channel}><Avatar src={node.authorThumbnail} name={node.author} {size} /></a>
		{#if !collapsed && threaded}
			<button type="button" class="group/line mt-2 flex w-4 flex-1 justify-center" aria-label={m.collapse_thread()} title={m.collapse_thread()} onclick={() => (collapsed = true)}>
				<span class="bg-line group-hover/line:bg-fg-muted w-0.5 rounded"></span>
			</button>
		{/if}
	</div>

	<div class="min-w-0 flex-1">
		<header class="flex flex-wrap items-center gap-x-1.5 text-xs">
			{#if node.pinned}<span class="text-fg-muted flex w-full items-center gap-1"><Icon name="pin" size={14} />{m.pinned()}</span>{/if}
			<a href={channel} class={['font-medium', node.isOwner && 'bg-tint-strong rounded-full px-1.5']}>{node.author}</a>
			<span class="text-fg-muted">{node.published}</span>
			{#if collapsed}
				<button type="button" class="text-link ms-1 font-medium" onclick={() => (collapsed = false)}>
					[+] {hidden ? m.more_replies({ count: hidden }) : m.expand()}
				</button>
			{/if}
		</header>

		{#if !collapsed}
			{#if editing}
				<div class="mt-2">
					<CommentComposer compact autofocus placeholder={m.add_reply()} initial={node.content} submitLabel={m.save()} onsubmit={save} oncancel={() => (editing = false)} />
				</div>
			{:else}
				<div class="mt-1 text-sm"><RichText text={node.content} /></div>
				<CommentGifs text={node.content} />
				<CommentActions
					{node}
					{videoId}
					collapsible={threaded}
					onreply={() => (replying = !replying)}
					onedit={() => (editing = true)}
					oncollapse={() => (collapsed = true)}
					ondelete={() => ondelete(node)}
				/>
			{/if}
			{#if replying}
				<div class="mt-2">
					<CommentComposer compact autofocus placeholder={m.add_reply()} initial={top ? '' : `${mention} `} onsubmit={onreply} oncancel={() => (replying = false)} />
				</div>
			{/if}
			{#each node.children as child (child.id)}
				<Self node={child} {videoId} {onreply} {ondelete} {onedit} />
			{/each}
			{@render children?.()}
		{/if}
	</div>
</div>
