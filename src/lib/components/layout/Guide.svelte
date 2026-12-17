<script>
	// Left navigation ("guide"): full width when expanded, icon rail when
	// collapsed, and an overlay drawer on narrow screens / the watch page.
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { Icon, Avatar, Button } from '#lib/components/ui/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { accountSubs } from '#lib/state/subscriptions.svelte.js';
	import { local } from '#lib/state/library.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	/** @type {{ variant: 'full' | 'mini' | 'drawer' }} */
	let { variant } = $props();

	const main = $derived([
		{ href: '/', icon: /** @type {const} */ ('homeOutline'), activeIcon: /** @type {const} */ ('home'), label: m.home() },
		{ href: '/feed/subscriptions', icon: /** @type {const} */ ('subscriptionsOutline'), activeIcon: /** @type {const} */ ('subscriptions'), label: m.subscriptions() },
		{ href: '/feed/you', icon: /** @type {const} */ ('libraryOutline'), activeIcon: /** @type {const} */ ('library'), label: m.you() }
	]);
	const you = $derived([
		{ href: '/feed/history', icon: /** @type {const} */ ('history'), label: m.history() },
		{ href: '/feed/playlists', icon: /** @type {const} */ ('list'), label: m.playlists() },
		{ href: '/playlist?list=WL', icon: /** @type {const} */ ('watchLater'), activeIcon: /** @type {const} */ ('watchLaterFilled'), label: m.watch_later() },
		{ href: '/playlist?list=LL', icon: /** @type {const} */ ('like'), activeIcon: /** @type {const} */ ('likeFilled'), label: m.liked_videos() }
	]);
	/** @param {string} href */
	const isActive = (href) => {
		const u = new URL(href, page.url.href);
		return u.pathname === page.url.pathname && (!u.search || u.search === page.url.search);
	};

	// Signed in: the account's subscriptions (YouTube's order, a dot for new
	// videos, live ones marked); otherwise the ones followed locally.
	const SHOWN = 7;
	let allSubs = $state(false);
	const liveIds = $derived(new Set(accountSubs.live.map((l) => l.channelId)));
	const subs = $derived.by(() => {
		const list = accountSubs.channels.length
			? accountSubs.channels.map((c) => ({ id: c.id, title: c.title, thumbnail: c.thumbnail }))
			: local.subscriptions.map((c) => ({ id: c.id, title: c.title, thumbnail: c.thumbnail }));
		return [...list.filter((c) => liveIds.has(c.id)), ...list.filter((c) => !liveIds.has(c.id))];
	});
	const shownSubs = $derived(allSubs ? subs.slice(0, 200) : subs.slice(0, SHOWN));
</script>

<!-- Outlined icons; the current page's entry gets the filled one, like YouTube. -->
{#snippet entry(/** @type {{ href: string, icon: import('#lib/components/ui/icons.js').IconName, activeIcon?: import('#lib/components/ui/icons.js').IconName, label: string }} */ item)}
	{@const active = isActive(item.href)}
	<a
		href={item.href}
		onclick={() => (ui.drawerOpen = false)}
		class={['flex h-10 items-center gap-6 rounded-lg px-3 hover:bg-tint', active && 'bg-tint font-medium']}
		aria-current={active ? 'page' : undefined}
	>
		<Icon name={active ? (item.activeIcon ?? item.icon) : item.icon} />
		<span class="truncate">{item.label}</span>
	</a>
{/snippet}

{#if variant === 'mini'}
	<nav class="fixed start-0 top-14 bottom-0 z-30 flex w-18 flex-col items-center gap-1 px-1 pt-1" aria-label={m.guide()}>
		{#each main as item (item.href)}
			<a href={item.href} class={['flex w-16 flex-col items-center gap-1.5 rounded-lg pt-4 pb-3.5 text-[10px] hover:bg-tint', isActive(item.href) && 'font-medium']}>
				<Icon name={isActive(item.href) ? item.activeIcon : item.icon} />
				<span class="w-full truncate text-center">{item.label}</span>
			</a>
		{/each}
	</nav>
{:else}
	<nav class="scrollbar-thin flex h-full w-60 flex-col overflow-y-auto px-3 pb-6" aria-label={m.guide()}>
		<section class="border-line flex flex-col border-b py-3">
			{#each main as item (item.href)}{@render entry(item)}{/each}
		</section>
		<section class="border-line flex flex-col border-b py-3">
			<a href="/feed/you" class="flex h-10 items-center gap-2 rounded-lg px-3 text-base font-medium hover:bg-tint">
				{m.you()}<Icon name="chevronRight" size={20} class="rtl:rotate-180" />
			</a>
			{#each you as item (item.href)}{@render entry(item)}{/each}
		</section>
		{#if !auth.state.signedIn}
			<section class="border-line border-b px-3 py-4 text-sm">
				<p>{m.guide_sign_in()}</p>
				<Button variant="outline" icon="account" class="mt-3" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
			</section>
		{/if}
		{#if subs.length}
			<section class="border-line flex flex-col border-b py-3">
				<a href="/feed/subscriptions" class="flex h-10 items-center gap-2 rounded-lg px-3 text-base font-medium hover:bg-tint">
					{m.subscriptions()}<Icon name="chevronRight" size={20} class="rtl:rotate-180" />
				</a>
				{#each shownSubs as c (c.id)}
					<a href="/channel/{c.id}" onclick={() => (ui.drawerOpen = false)} class="flex h-10 items-center gap-6 rounded-lg px-3 hover:bg-tint">
						<Avatar src={c.thumbnail} name={c.title} size={24} live={liveIds.has(c.id)} />
						<span class="min-w-0 flex-1 truncate">{c.title}</span>
						{#if liveIds.has(c.id)}
							<span class="text-accent" title={m.live_now()}><Icon name="live" size={18} /></span>
						{/if}
					</a>
				{/each}
				{#if subs.length > SHOWN}
					<button type="button" onclick={() => (allSubs = !allSubs)} class="flex h-10 items-center gap-6 rounded-lg px-3 text-start hover:bg-tint">
						<Icon name={allSubs ? 'expandLess' : 'expandMore'} />
						<span>{allSubs ? m.show_less() : m.show_more()}</span>
					</button>
				{/if}
			</section>
		{/if}
		<section class="border-line flex flex-col border-b py-3">
			{@render entry({ href: '/extension', icon: 'extension', label: m.ext_menu() })}
			<a
				href="https://ko-fi.com/bubblineyuri"
				target="_blank"
				rel="noopener noreferrer"
				class="flex h-10 items-center gap-6 rounded-lg px-3 hover:bg-tint"
			>
				<Icon name="heartOutline" class="text-accent" />
				<span class="truncate">{m.donate()}</span>
			</a>
		</section>
		<footer class="text-fg-muted px-3 text-xs leading-5 pt-4">
			<p class="flex flex-wrap gap-x-3 font-medium">
				<a href="/legal/imprint" class="hover:text-fg">{m.imprint()}</a>
				<a href="/legal/privacy" class="hover:text-fg">{m.privacy_policy()}</a>
			</p>
			<p class="mt-3">{m.footer_about()}</p>
			<p class="mt-3">{m.footer_powered()}</p>
		</footer>
	</nav>
{/if}
