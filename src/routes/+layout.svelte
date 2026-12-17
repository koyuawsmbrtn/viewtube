<script>
	import './layout.css';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster, IconButton } from '#lib/components/ui/index.js';
	import Logo from '#lib/components/layout/Logo.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import Masthead from '#lib/components/layout/Masthead.svelte';
	import LoadingBar from '#lib/components/layout/LoadingBar.svelte';
	import Guide from '#lib/components/layout/Guide.svelte';
	import SignInDialog from '#lib/components/layout/SignInDialog.svelte';
	import ShortcutsDialog from '#lib/components/layout/ShortcutsDialog.svelte';
	import SaveDialog from '#lib/components/video/SaveDialog.svelte';
	import ShareDialog from '#lib/components/video/ShareDialog.svelte';
	import { auth, refreshAuth } from '#lib/state/auth.svelte.js';
	import { loadRemoteWatchLater } from '#lib/state/library.svelte.js';
	import { loadAccountSubs, clearAccountSubs } from '#lib/state/subscriptions.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { startBridge } from '#lib/state/bridge.svelte.js';

	/** @type {{ children: import('svelte').Snippet }} */
	let { children } = $props();

	let width = $state(1400);

	const onWatch = $derived(page.url.pathname === '/watch');
	// YouTube's breakpoints: full guide ≥ 1312px, icon rail ≥ 792px, else drawer.
	const guide = $derived(onWatch || width < 792 ? 'drawer' : width >= 1312 && ui.guideOpen ? 'full' : 'mini');

	function toggleGuide() {
		if (guide === 'drawer' || (width < 1312 && guide === 'mini')) ui.drawerOpen = !ui.drawerOpen;
		else ui.guideOpen = !ui.guideOpen;
	}

	// Theme: follow the system unless the user picked one.
	$effect(() => {
		const media = matchMedia('(prefers-color-scheme: dark)');
		const apply = () => document.documentElement.classList.toggle('dark', settings.theme === 'dark' || (settings.theme === 'system' && media.matches));
		apply();
		media.addEventListener('change', apply);
		return () => media.removeEventListener('change', apply);
	});

	onMount(() => {
		refreshAuth();
		startBridge();
	});

	// Account data follows the sign-in state (also after signing in or out later).
	$effect(() => {
		const signedIn = auth.state.signedIn;
		untrack(() => {
			if (signedIn) {
				loadRemoteWatchLater();
				loadAccountSubs();
			} else clearAccountSubs();
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>ViewTube</title>
</svelte:head>

<LoadingBar />
<svelte:window bind:innerWidth={width} />

<Masthead ontoggleguide={toggleGuide} />

{#if guide === 'full'}
	<aside class="fixed start-0 top-14 bottom-0 z-30"><Guide variant="full" /></aside>
{:else if guide === 'mini'}
	<Guide variant="mini" />
{/if}

{#if ui.drawerOpen}
	<div class="fixed inset-0 z-50" role="presentation">
		<button type="button" class="animate-fade-in absolute inset-0 bg-black/50" aria-label="Close" onclick={() => (ui.drawerOpen = false)}></button>
		<aside class="bg-page animate-slide-up absolute start-0 top-0 bottom-0 flex flex-col shadow-2xl">
			<div class="flex h-14 shrink-0 items-center gap-4 px-4">
				<IconButton icon="menu" label={m.guide()} onclick={() => (ui.drawerOpen = false)} />
				<a href="/" onclick={() => (ui.drawerOpen = false)}><Logo /></a>
			</div>
			<Guide variant="drawer" />
		</aside>
	</div>
{/if}

<main class={['pt-14', guide === 'full' ? 'ps-60' : guide === 'mini' ? 'ps-18' : '']}>
	{@render children()}
</main>

<Toaster />
<SignInDialog />
<SaveDialog />
<ShareDialog />
<ShortcutsDialog />
