<script>
	import { Menu, MenuItem, IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { addToWatchLater, removeFromPlaylist } from '#lib/state/library.svelte.js';
	import { addToQueue } from '#lib/state/player.svelte.js';
	import { openSave, openShare } from '#lib/state/ui.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { hideVideo } from '#lib/state/hidden.svelte.js';

	/** @type {{ video: import('#lib/api.js').Video, playlistId?: string, onremoved?: () => void, hideable?: boolean, class?: string }} */
	let { video, playlistId, onremoved, hideable = false, class: cls = '' } = $props();
</script>

<Menu>
	{#snippet trigger(props)}
		<IconButton icon="more" size="sm" label={m.action_menu()} class={cls} {...props} />
	{/snippet}
	<MenuItem icon="queue" onclick={() => (addToQueue(video), toast(m.toast_added_to_queue()))}>{m.add_to_queue()}</MenuItem>
	<MenuItem icon="watchLater" onclick={() => addToWatchLater(video)}>{m.save_to_watch_later()}</MenuItem>
	<MenuItem icon="playlistAdd" onclick={() => openSave(video)}>{m.save_to_playlist()}</MenuItem>
	<MenuItem icon="share" onclick={() => openShare(video.id, video.title)}>{m.share()}</MenuItem>
	{#if hideable}
		<div class="border-line my-2 border-t"></div>
		<MenuItem icon="block" onclick={() => hideVideo(video)}>{m.not_interested()}</MenuItem>
	{/if}
	{#if playlistId}
		<div class="border-line my-2 border-t"></div>
		<MenuItem
			icon="delete"
			onclick={async () => {
				if (await removeFromPlaylist(playlistId, video.id)) onremoved?.();
			}}>{m.remove_from_playlist()}</MenuItem
		>
	{/if}
</Menu>
