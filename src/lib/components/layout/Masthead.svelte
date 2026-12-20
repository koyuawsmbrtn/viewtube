<script>
	import { m } from '#lib/paraglide/messages.js';
	import { IconButton, Button } from '#lib/components/ui/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import Logo from './Logo.svelte';
	import SearchBox from './SearchBox.svelte';
	import AccountMenu from './AccountMenu.svelte';

	/** @type {{ ontoggleguide: () => void }} */
	let { ontoggleguide } = $props();
	let mobileSearch = $state(false);
</script>

<header class="bg-page/95 fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-4 px-4 backdrop-blur">
	{#if mobileSearch}
		<SearchBox autofocus onclose={() => (mobileSearch = false)} />
	{:else}
		<div class="flex items-center gap-4">
			<IconButton icon="menu" label={m.guide()} onclick={ontoggleguide} />
			<a href="/" aria-label={m.home()} title={m.home()}><Logo /></a>
		</div>

		<div class="hidden flex-1 justify-center sm:flex">
			<SearchBox />
		</div>

		<div class="flex items-center gap-4">
			<div class="sm:hidden">
				<IconButton icon="search" label={m.search()} onclick={() => (mobileSearch = true)} />
			</div>
			{#if auth.loaded && !auth.state.signedIn}
				<Button variant="outline" icon="account" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
			{:else}
			    <Button variant="outline" icon="add" onclick={() => window.open("https://www.youtube.com/upload", "_blank")}>{m.upload()}</Button>
			{/if}
			<AccountMenu />
		</div>
	{/if}
</header>
