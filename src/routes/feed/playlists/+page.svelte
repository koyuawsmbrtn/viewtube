<script>
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/components/ui/index.js';
	import PlaylistRow from '#lib/components/video/PlaylistRow.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { local, createPlaylist } from '#lib/state/library.svelte.js';

	/** @type {import('#lib/api.js').Playlist[]} */
	let remote = $state([]);
	let accountWatchLater = $state(/** @type {{ thumbnail: string, count: string } | null} */ (null));
	onMount(async () => {
		if (!auth.state.signedIn) return;
		const [lists, wl] = await Promise.all([
			api('/playlists').catch(() => ({ playlists: [] })),
			api('/playlists/WL').catch(() => null)
		]);
		remote = /** @type {any} */ (lists).playlists;
		const w = /** @type {any} */ (wl);
		if (w) accountWatchLater = { thumbnail: w.videos?.[0] ? `https://i.ytimg.com/vi/${w.videos[0].id}/mqdefault.jpg` : '', count: String(w.total || w.videos?.length || 0) };
	});

	const localCards = $derived(
		local.playlists.map((p) => /** @type {import('#lib/api.js').Playlist} */ ({
			type: 'playlist', id: p.id, title: p.title, author: m.this_device(), authorId: '',
			thumbnail: p.videos[0] ? `https://i.ytimg.com/vi/${p.videos[0].id}/mqdefault.jpg` : '', videoCount: String(p.videos.length), mix: false
		}))
	);
	const watchLater = $derived(/** @type {import('#lib/api.js').Playlist} */ ({
		type: 'playlist', id: 'WL', title: m.watch_later(), author: auth.state.signedIn ? '' : m.this_device(), authorId: '',
		thumbnail: auth.state.signedIn
			? (accountWatchLater?.thumbnail ?? '')
			: local.watchLater[0] ? `https://i.ytimg.com/vi/${local.watchLater[0].id}/mqdefault.jpg` : '',
		videoCount: auth.state.signedIn ? (accountWatchLater?.count ?? '') : String(local.watchLater.length),
		mix: false
	}));
</script>

<svelte:head><title>{m.playlists()} • ViewTube</title></svelte:head>

<div class="mx-auto max-w-[2200px] px-4 py-6 sm:px-6">
	<div class="mb-6 flex items-center justify-between">
		<h1 class="text-4xl font-bold">{m.playlists()}</h1>
		<Button icon="add" onclick={() => { const t = prompt(m.playlist_name()); if (t?.trim()) createPlaylist(t.trim()); }}>{m.new_playlist()}</Button>
	</div>
	<div class="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-x-4 gap-y-8">
		<PlaylistRow playlist={watchLater} layout="card" />
		{#each [...remote, ...localCards] as p (p.id)}
			<PlaylistRow playlist={p} layout="card" />
		{/each}
	</div>
</div>
