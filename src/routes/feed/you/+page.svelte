<script>
	// "You", like YouTube's: the account header, then shelves for history,
	// Watch later, liked videos and playlists, each with "View all".
	// Signed in, the shelves come from the YouTube account; signed out, from
	// what this browser keeps.
	import { api, qs } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, Button, Skeleton } from '#lib/components/ui/index.js';
	import VideoCard from '#lib/components/video/VideoCard.svelte';
	import PlaylistRow from '#lib/components/video/PlaylistRow.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { local } from '#lib/state/library.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	/** @typedef {import('#lib/api.js').Video} Video */
	/** @typedef {import('#lib/api.js').Playlist} Playlist */

	const SHELF = 12;
	const account = $derived(auth.state.account);
	const signedIn = $derived(auth.state.signedIn);

	/** Account data; null while loading. */
	let remote = $state(
		/** @type {{ history: Video[], watchLater: Video[], liked: Video[], playlists: Playlist[] } | null} */ (null)
	);

	/** @param {string} path @param {(r: any) => any[]} pick */
	const load = (path, pick) =>
		api(path)
			.then((r) => pick(r).slice(0, SHELF))
			.catch(() => []);

	$effect(() => {
		if (!signedIn) {
			remote = null;
			return;
		}
		Promise.all([
			load(`/feed${qs({ chip: 'watched' })}`, (r) => r.videos ?? []),
			load('/playlists/WL', (r) => r.videos ?? []),
			load('/playlists/LL', (r) => r.videos ?? []),
			load('/playlists', (r) => r.playlists ?? [])
		]).then(([history, watchLater, liked, playlists]) => (remote = { history, watchLater, liked, playlists }));
	});

	/** This browser's playlists as cards. */
	const localPlaylists = $derived(
		local.playlists.map((p) => /** @type {Playlist} */ ({
			type: 'playlist', id: p.id, title: p.title, author: m.this_device(), authorId: '',
			thumbnail: p.videos[0] ? `https://i.ytimg.com/vi/${p.videos[0].id}/mqdefault.jpg` : '',
			videoCount: String(p.videos.length), mix: false
		}))
	);

	/** @type {{ title: string, href: string, videos: Video[] | null }[]} */
	const shelves = $derived([
		{
			title: m.history(),
			href: '/feed/history',
			// Signed in: the account's history (all devices), else this browser's.
			videos: signedIn ? (remote?.history.length ? remote.history : remote && local.history.slice(0, SHELF).map((h) => h.video)) : local.history.slice(0, SHELF).map((h) => h.video)
		},
		{ title: m.watch_later(), href: '/playlist?list=WL', videos: signedIn ? (remote?.watchLater ?? null) : local.watchLater.slice(0, SHELF) },
		...(signedIn ? [{ title: m.liked_videos(), href: '/playlist?list=LL', videos: remote?.liked ?? null }] : [])
	]);
	const playlists = $derived(signedIn ? (remote ? [...remote.playlists, ...localPlaylists] : null) : localPlaylists);
</script>

<svelte:head><title>{m.you()} - ViewTube</title></svelte:head>

{#snippet shelfHeader(/** @type {string} */ title, /** @type {string} */ href)}
	<div class="mb-4 flex items-center justify-between">
		<h2 class="text-xl font-bold">{title}</h2>
		<Button variant="outline" size="sm" {href}>{m.view_all()}</Button>
	</div>
{/snippet}

{#snippet loadingRow()}
	<div class="flex gap-4 overflow-hidden">
		{#each { length: 5 } as _, i (i)}
			<div class="w-60 shrink-0"><Skeleton class="aspect-video w-full rounded-xl" /><Skeleton class="mt-3 h-4 w-4/5" /><Skeleton class="mt-2 h-3 w-1/2" /></div>
		{/each}
	</div>
{/snippet}

<div class="mx-auto max-w-[1284px] px-4 py-6 sm:px-6">
	<header class="mb-8 flex items-center gap-4">
		<Avatar src={account?.photo} name={account?.name ?? '?'} size={120} />
		<div>
			<h1 class="text-4xl font-bold">{account?.name ?? m.you()}</h1>
			{#if account?.handle}<p class="text-fg-muted mt-1">{account.handle}</p>{/if}
			{#if !signedIn}
				<p class="text-fg-muted mt-2 max-w-md text-sm">{m.you_signed_out()}</p>
				<Button variant="outline" icon="account" class="mt-3" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
			{/if}
		</div>
	</header>

	{#each shelves as s (s.href)}
		<section class="mb-10">
			{@render shelfHeader(s.title, s.href)}
			{#if !s.videos}
				{@render loadingRow()}
			{:else if s.videos.length}
				<div class="scrollbar-none -mx-1 flex gap-4 overflow-x-auto px-1">
					{#each s.videos as v (v.id)}
						<div class="w-60 shrink-0"><VideoCard video={v} showAvatar={false} /></div>
					{/each}
				</div>
			{:else}
				<p class="text-fg-muted text-sm">{m.nothing_here()}</p>
			{/if}
		</section>
	{/each}

	<section class="mb-10">
		{@render shelfHeader(m.playlists(), '/feed/playlists')}
		{#if !playlists}
			{@render loadingRow()}
		{:else if playlists.length}
			<div class="scrollbar-none -mx-1 flex gap-4 overflow-x-auto px-1">
				{#each playlists as p (p.id)}
					<div class="w-60 shrink-0"><PlaylistRow playlist={p} layout="card" /></div>
				{/each}
			</div>
		{:else}
			<p class="text-fg-muted text-sm">{m.nothing_here()}</p>
		{/if}
	</section>
</div>
