<script>
	import { avatarFor, channelHrefFor } from '#lib/state/avatars.svelte.js';
	import { Avatar, Icon } from '#lib/components/ui/index.js';
	import { ago } from '#lib/utils/format.js';
	import Thumbnail from './Thumbnail.svelte';
	import VideoMenu from './VideoMenu.svelte';
	import MembersBadge from './MembersBadge.svelte';

	/** @type {{ video: import('#lib/api.js').Video & { authorThumbnail?: string }, showAvatar?: boolean, hideable?: boolean }} */
	let { video, showAvatar = true, hideable = false } = $props();
	const href = $derived(`/watch?v=${video.id}`);
	const channelHref = $derived(channelHrefFor(video));
</script>

<article class="group flex flex-col gap-3">
	<a {href} aria-label={video.title}><Thumbnail {video} /></a>
	<div class="flex gap-3">
		{#if showAvatar && video.author}
			<a href={channelHref} class="shrink-0" tabindex="-1">
				<Avatar src={avatarFor({ avatar: video.authorThumbnail, channelId: video.authorId, videoId: video.id })} name={video.author} size={36} />
			</a>
		{/if}
		<div class="min-w-0 flex-1">
			<a {href} class="line-clamp-2 text-base leading-snug font-medium" title={video.title}>{video.title}</a>
			<div class="text-fg-muted mt-1 text-sm">
				{#if video.author}
					<a href={channelHref} class="hover:text-fg block truncate">{video.author}</a>
				{/if}
				<div class="truncate">
					{video.views}{#if video.views && video.published}&nbsp;•&nbsp;{/if}{ago(video.published)}
				</div>
				{#if video.rank}<div class="flex items-center gap-1 truncate"><Icon name="star" size={14} />{video.rank}</div>{/if}
				{#if video.membersOnly}<MembersBadge />{/if}
			</div>
		</div>
		<VideoMenu {video} {hideable} class="-me-2 shrink-0 self-start opacity-0 group-hover:opacity-100 focus:opacity-100" />
	</div>
</article>
