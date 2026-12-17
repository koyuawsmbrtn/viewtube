<script>
	// Avatar menu (signed in) or ⋮ settings menu (signed out), with language,
	// theme and location pickers like YouTube's.
	import { refreshAll } from '$app/navigation';
	import { Menu, MenuItem, Avatar, IconButton, Dialog } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, setLocale, locales } from '#lib/paraglide/runtime.js';
	import { auth, signOut } from '#lib/state/auth.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { languageName, COUNTRIES, countryName, currentCountry, setCountry } from '#lib/utils/locale.js';
    import MenuDivider from '../ui/MenuDivider.svelte';

	let languageOpen = $state(false);
	let countryOpen = $state(false);
	const account = $derived(auth.state.account);
	const themes = /** @type {const} */ (['system', 'dark', 'light']);
	const themeLabel = $derived({ system: m.theme_system(), dark: m.theme_dark(), light: m.theme_light() }[settings.theme]);
</script>

<Menu class="w-72">
	{#snippet trigger(props)}
		{#if account}
			<button type="button" class="rounded-full" aria-label={m.account()} {...props}>
				<Avatar src={account.photo} name={account.name} size={32} />
			</button>
		{:else}
			<IconButton icon="more" label={m.settings()} {...props} />
		{/if}
	{/snippet}

	{#if account}
		<a href="/feed/you" class="border-line hover:bg-tint mb-2 flex gap-4 border-b px-4 pt-2 pb-4">
			<Avatar src={account.photo} name={account.name} size={40} />
			<div class="min-w-0">
				<div class="truncate text-base">{account.name}</div>
				{#if account.handle}<div class="text-fg-muted truncate">{account.handle}</div>{/if}
			</div>
		</a>
	{/if}
	<MenuItem icon="theme" trailing={themeLabel} onclick={() => (settings.theme = themes[(themes.indexOf(settings.theme) + 1) % 3])}>
		{m.appearance()}
	</MenuItem>
	<MenuItem icon="language" trailing={languageName(getLocale())} onclick={() => (languageOpen = true)}>{m.language()}</MenuItem>
	<MenuItem icon="language" trailing={countryName(currentCountry())} onclick={() => (countryOpen = true)}>{m.location()}</MenuItem>
	<MenuItem icon="keyboard" onclick={() => (ui.shortcutsOpen = true)}>{m.keyboard_shortcuts()}</MenuItem>
	<MenuDivider />
	<MenuItem icon="settings" href="/settings">{m.settings()}</MenuItem>
	{#if account}
		<MenuDivider />
		<MenuItem icon="logout" onclick={signOut}>{m.sign_out()}</MenuItem>
	{/if}
</Menu>

<Dialog bind:open={languageOpen} title={m.choose_language()} width="max-w-2xl">
	<div class="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
		{#each [...locales].sort((a, b) => languageName(a).localeCompare(languageName(b))) as locale (locale)}
			<button
				type="button"
				class={['hover:bg-tint rounded-lg px-3 py-2 text-start', locale === getLocale() && 'bg-tint font-medium']}
				onclick={() => setLocale(locale)}>{languageName(locale)}</button
			>
		{/each}
	</div>
</Dialog>

<Dialog bind:open={countryOpen} title={m.choose_location()} width="max-w-2xl">
	<div class="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
		{#each COUNTRIES.map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1])) as [code, name] (code)}
			<button
				type="button"
				class={['hover:bg-tint rounded-lg px-3 py-2 text-start', code === currentCountry() && 'bg-tint font-medium']}
				onclick={async () => {
					setCountry(code);
					countryOpen = false;
					await refreshAll();
				}}>{name}</button
			>
		{/each}
	</div>
</Dialog>
