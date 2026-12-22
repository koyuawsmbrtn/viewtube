<script>
	import { Skeleton } from '#lib/components/ui/index.js';
	import VideoCard from './VideoCard.svelte';
	import PlaylistRow from './PlaylistRow.svelte';

	/** @type {{ items: import('#lib/api.js').Item[], loading?: boolean, showAvatar?: boolean, hideable?: boolean }} */
	let { items, loading = false, showAvatar = true, hideable = false } = $props();
</script>

<div class="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-4 gap-y-10">
	{#each items as item (item.type + item.id)}
		{#if item.type === 'video'}
			<VideoCard video={item} {showAvatar} {hideable} />
		{:else if item.type === 'playlist'}
			<PlaylistRow playlist={item} layout="card" />
		{/if}
	{/each}
	{#if loading}
		{#each { length: 12 }, i (i)}
			<div class="flex flex-col gap-3">
				<Skeleton class="aspect-video rounded-xl" />
				<div class="flex gap-3">
					<Skeleton class="size-9 rounded-full" />
					<div class="flex flex-1 flex-col gap-2">
						<Skeleton class="h-4 w-11/12" />
						<Skeleton class="h-4 w-2/3" />
					</div>
				</div>
			</div>
		{/each}
	{/if}
</div>
