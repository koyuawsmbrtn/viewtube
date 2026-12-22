<script>
	import SocialMeta from '#lib/components/meta/SocialMeta.svelte';
	import { api, qs, appendUnique } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Avatar, Button, Tabs, InfiniteScroll, Dialog, Icon, RichText, Chip } from '#lib/components/ui/index.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { auth } from '#lib/state/auth.svelte.js';
	import { accountSubs } from '#lib/state/subscriptions.svelte.js';
	import VideoGrid from '#lib/components/video/VideoGrid.svelte';
	import SubscribeButton from '#lib/components/video/SubscribeButton.svelte';
	import { settings } from '#lib/state/settings.svelte.js';

	let { data } = $props();
	const ch = $derived(data.channel);
	let videos = $derived(ch.videos);
	let continuation = $derived(ch.continuation);
	let aboutOpen = $state(false);

	const sorts = [
		{ id: 'newest', label: m.sort_latest },
		{ id: 'popular', label: m.sort_popular },
		{ id: 'oldest', label: m.sort_oldest }
	];

	/** @param {string} id */
	function sortBy(id) {
		const u = new URL(page.url.href);
		if (id === 'newest') u.searchParams.delete('sort');
		else u.searchParams.set('sort', id);
		goto(`${u.pathname}${u.search}`, { reset: false });
	}
	const liveVideo = $derived(accountSubs.live.find((l) => l.channelId === ch.id)?.videoId || ch.liveVideo || null);

	const own = $derived.by(() => {
		const mine = auth.state.signedIn ? (auth.state.account?.handle ?? '').replace(/^@/, '').toLowerCase() : '';
		return !!mine && (ch.handle ?? '').replace(/^@/, '').toLowerCase() === mine;
	});

	/** @typedef {{ icon: import('#lib/components/ui/icons.js').IconName, text: string }} DetailRow */
	const details = $derived(
		ch.about
			? /** @type {DetailRow[]} */ ([
					{ icon: 'globe', text: ch.about.url },
					{ icon: 'subscriptions', text: ch.about.subscribers },
					{ icon: 'play', text: ch.about.videos },
					{ icon: 'trending', text: ch.about.views },
					{ icon: 'info', text: ch.about.joined },
					{ icon: 'location', text: ch.about.country }
				]).filter((r) => r.text)
			: []
	);

	async function more() {
		if (!continuation) return;
		const r = /** @type {any} */ (await api(`/channels/${ch.id}${qs({ continuation })}`));
		videos = appendUnique(videos, r.videos);
		continuation = r.continuation;
	}
</script>

<svelte:head><title>{ch.title} • ViewTube</title></svelte:head>
<SocialMeta title={ch.title} description={ch.description} path="/channel/{ch.id}" image={ch.avatar} imageWidth={900} imageHeight={900} type="profile" />

{#if settings.tvBackgrounds && ch.tvBackground}
	<div class="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
		<img src={ch.tvBackground} alt="" class="size-full object-cover object-top opacity-40" referrerpolicy="no-referrer" />
		<div class="from-page/40 via-page/85 to-page absolute inset-0 bg-gradient-to-b"></div>
	</div>
{/if}

<div class="relative mx-auto max-w-[1284px] px-4 pb-10 sm:px-6">
	{#if ch.banner}
		<div class="bg-tint mt-4 aspect-[6.2] w-full overflow-hidden rounded-2xl">
			<img src={ch.banner} alt="" class="size-full object-cover" referrerpolicy="no-referrer" />
		</div>
	{/if}
	<header class="my-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
		{#if liveVideo}
			<a href="/watch?v={liveVideo}" class="self-start rounded-full" aria-label={m.watch_live({ channel: ch.title })}>
				<Avatar src={ch.avatar} name={ch.title} size={160} live class="max-sm:!size-24" />
			</a>
		{:else}
			<Avatar src={ch.avatar} name={ch.title} size={160} class="max-sm:!size-24" />
		{/if}
		<div class="min-w-0">
			<h1 class="text-4xl font-bold">{ch.title}</h1>
			<p class="text-fg-muted mt-2 text-sm">{[ch.handle, ch.subscribers || ch.about?.subscribers, ch.videoCount || ch.about?.videos].filter(Boolean).join(' • ')}</p>
			{#if ch.description}
				<button type="button" class="text-fg-muted mt-2 flex w-full max-w-2xl items-baseline gap-1 text-start text-sm" onclick={() => (aboutOpen = true)}>
					<span class="min-w-0 truncate">{ch.description}</span>
					<span class="text-fg shrink-0 font-medium">{m.more()}</span>
				</button>
			{/if}
			{#if ch.about?.links.length}
				{@const first = ch.about.links[0]}
				<p class="mt-1 text-sm">
					<a href={first.href} target="_blank" rel="noopener noreferrer nofollow" class="text-link font-medium hover:underline">{first.text || first.title}</a>
					{#if ch.about.links.length > 1}
						<button type="button" class="text-fg-muted font-medium hover:underline" onclick={() => (aboutOpen = true)}>{m.and_more_links({ count: ch.about.links.length - 1 })}</button>
					{/if}
				</p>
			{/if}
			<div class="mt-3">
				{#if own}
					<Button variant="tonal" href="/feed/you">{m.view_you()}</Button>
				{:else}
					<SubscribeButton channel={{ id: ch.id, title: ch.title, thumbnail: ch.avatar }} initial={ch.subscribed ?? undefined} />
				{/if}
			</div>
		</div>
	</header>

	<Dialog bind:open={aboutOpen} title={m.about()} width="max-w-xl">
		<div class="scrollbar-thin max-h-[70dvh] space-y-6 overflow-y-auto pe-1 text-sm">
			{#if ch.about?.description ?? ch.description}
				<section>
					<h3 class="mb-2 text-base font-bold">{m.description()}</h3>
					<RichText text={ch.about?.description ?? ch.description} />
				</section>
			{/if}
			{#if ch.about?.links.length}
				<section>
					<h3 class="mb-2 text-base font-bold">{m.links()}</h3>
					<ul class="space-y-3">
						{#each ch.about.links as l, i (i)}
							<li class="flex items-center gap-3">
								{#if l.icon}<img src={l.icon} alt="" class="size-6 rounded" referrerpolicy="no-referrer" />{:else}<Icon name="link" size={24} />{/if}
								<div class="min-w-0">
									<p class="font-medium">{l.title}</p>
									<a href={l.href} target="_blank" rel="noopener noreferrer nofollow" class="text-link block truncate hover:underline">{l.text}</a>
								</div>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if ch.about}
				<section>
					<h3 class="mb-2 text-base font-bold">{m.channel_details()}</h3>
					<ul class="space-y-3">
						{#each details as row (row.icon)}
							<li class="flex items-center gap-4">
								<Icon name={row.icon} size={22} class="text-fg-muted shrink-0" />
								<span class="min-w-0 break-words">{row.text}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</Dialog>

	<Tabs
		selected={ch.tab}
		tabs={[
			{ id: 'videos', label: m.videos(), href: `/channel/${ch.id}` },
			{ id: 'streams', label: m.live(), href: `/channel/${ch.id}?tab=streams` }
		]}
	/>
	<div class="mt-4 flex gap-3">
		{#each sorts as s (s.id)}
			<Chip selected={(ch.sort ?? 'newest') === s.id} onclick={() => sortBy(s.id)}>{s.label()}</Chip>
		{/each}
	</div>
	<div class="mt-4">
		<VideoGrid items={videos} showAvatar={false} />
		{#if !videos.length}<p class="text-fg-muted py-16 text-center">{m.nothing_here()}</p>{/if}
		<InfiniteScroll onmore={more} enabled={!!continuation} />
	</div>
</div>
