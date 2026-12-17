<script>
	// Renders a mixed list of search results (videos, channels, playlists).
	import VideoRow from './VideoRow.svelte';
	import ChannelRow from './ChannelRow.svelte';
	import PlaylistRow from './PlaylistRow.svelte';

	/** @type {{ items: import('#lib/api.js').Item[], size?: 'compact' | 'large' }} */
	let { items, size = 'large' } = $props();
</script>

<div class={['flex flex-col', size === 'compact' ? 'gap-2' : 'gap-4']}>
	{#each items as item (item.type + item.id)}
		{#if item.type === 'video'}
			<VideoRow video={item} {size} />
		{:else if item.type === 'channel'}
			<ChannelRow channel={item} />
		{:else if item.type === 'playlist'}
			<PlaylistRow playlist={item} />
		{/if}
	{/each}
</div>
