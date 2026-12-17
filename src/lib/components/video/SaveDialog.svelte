<script>
	// "Save video to…": Watch later + the user's playlists, and a new playlist.
	import { Dialog, Button, Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { api } from '#lib/api.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { local, addToWatchLater, removeFromWatchLater, isInWatchLater, addToPlaylist, createPlaylist } from '#lib/state/library.svelte.js';

	/** @type {{ id: string, title: string }[]} */
	let remotePlaylists = $state([]);
	let creating = $state(false);
	let newTitle = $state('');

	const open = $derived(!!ui.saveTarget);
	const video = $derived(ui.saveTarget);

	$effect(() => {
		if (open && auth.state.signedIn) {
			api('/playlists').then((/** @type {any} */ r) => (remotePlaylists = r.playlists));
		}
	});

	const playlists = $derived(
		auth.state.signedIn ? remotePlaylists : local.playlists.map((p) => ({ id: p.id, title: p.title }))
	);

	async function create() {
		if (!video || !newTitle.trim()) return;
		await createPlaylist(newTitle.trim(), video);
		newTitle = '';
		creating = false;
		ui.saveTarget = null;
	}
</script>

<Dialog
	bind:open={() => open, (v) => !v && (ui.saveTarget = null)}
	title={m.save_video_to()}
	width="max-w-xs"
>
	{#if video}
		<ul class="-mx-2 flex flex-col">
			<li>
				<label class="hover:bg-tint flex items-center gap-4 rounded-lg px-2 py-2">
					<input
						type="checkbox"
						class="accent-fg size-5"
						checked={isInWatchLater(video.id)}
						onchange={(e) => (e.currentTarget.checked ? addToWatchLater(video) : removeFromWatchLater(video.id))}
					/>
					<span class="flex-1">{m.watch_later()}</span>
					<Icon name="watchLater" size={20} class="text-fg-muted" />
				</label>
			</li>
			{#each playlists as pl (pl.id)}
				<li>
					<label class="hover:bg-tint flex items-center gap-4 rounded-lg px-2 py-2">
						<input type="checkbox" class="accent-fg size-5" onchange={(e) => e.currentTarget.checked && addToPlaylist(pl.id, pl.title, video)} />
						<span class="flex-1 truncate">{pl.title}</span>
					</label>
				</li>
			{/each}
		</ul>
		{#if creating}
			<form class="mt-4 flex flex-col gap-3" onsubmit={(e) => (e.preventDefault(), create())}>
				<label class="text-fg-muted text-xs" for="new-pl">{m.playlist_name()}</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="new-pl" bind:value={newTitle} autofocus maxlength="150" class="border-fg-muted border-b bg-transparent py-1 outline-none" />
				<div class="flex justify-end"><Button variant="ghost" type="submit" disabled={!newTitle.trim()}>{m.create()}</Button></div>
			</form>
		{:else}
			<Button variant="ghost" icon="add" class="-ms-2 mt-3" onclick={() => (creating = true)}>{m.new_playlist()}</Button>
		{/if}
	{/if}
</Dialog>
