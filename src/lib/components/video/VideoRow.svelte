<script>
	import { avatarFor, channelHrefFor } from '#lib/state/avatars.svelte.js';
	import { Avatar, RichText } from '#lib/components/ui/index.js';
	import { ago } from '#lib/utils/format.js';
	import Thumbnail from './Thumbnail.svelte';
	import VideoMenu from './VideoMenu.svelte';
	import MembersBadge from './MembersBadge.svelte';

	/**
	 * @type {{
	 *   video: import('#lib/api.js').Video & { authorThumbnail?: string, description?: string },
	 *   size?: 'compact' | 'large',
	 *   href?: string,
	 *   playlistId?: string,
	 *   onremoved?: () => void,
	 *   }}
	 */
	let { video, size = 'large', href, playlistId, onremoved } = $props();
	const link = $derived(href ?? `/watch?v=${video.id}`);
	const compact = $derived(size === 'compact');
</script>

<article class="group flex gap-2 sm:gap-4">
	<a href={link} class={['shrink-0', compact ? 'w-40 sm:w-42' : 'w-2/5 max-w-[500px] min-w-40']} aria-label={video.title}>
		<Thumbnail {video} rounded={compact ? 'rounded-lg' : 'rounded-xl'} />
	</a>
	<div class="min-w-0 flex-1">
		<div class="flex items-start gap-1">
			<a href={link} class={['line-clamp-2 flex-1 font-medium', compact ? 'text-sm' : 'text-lg leading-snug']} title={video.title}
				>{video.title}</a
			>
			<VideoMenu {video} {playlistId} {onremoved} class="-me-2 shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100" />
		</div>
		{#if compact}
			<div class="text-fg-muted mt-1 text-xs">
				<a href={channelHrefFor(video)} class="hover:text-fg block truncate">{video.author}</a>
				<div class="truncate">{video.views}{#if video.views && video.published}&nbsp;•&nbsp;{/if}{ago(video.published)}</div>
				{#if video.membersOnly}<MembersBadge />{/if}
			</div>
		{:else}
			<div class="text-fg-muted text-xs">{video.views}{#if video.views && video.published}&nbsp;•&nbsp;{/if}{ago(video.published)}</div>
			{#if video.author}
				<a href={channelHrefFor(video)} class="text-fg-muted hover:text-fg my-3 flex items-center gap-2 text-xs">
					<Avatar src={avatarFor({ avatar: video.authorThumbnail, channelId: video.authorId, videoId: video.id })} name={video.author} size={24} />
					{video.author}
				</a>
			{/if}
			{#if video.membersOnly}<div class="-mt-1 mb-2"><MembersBadge /></div>{/if}
			{#if video.description}<p class="text-fg-muted line-clamp-2 text-xs"><RichText text={video.description} /></p>{/if}
		{/if}
	</div>
</article>
