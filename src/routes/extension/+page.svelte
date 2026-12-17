<script>
	import { m } from '#lib/paraglide/messages.js';
	import { Button, Icon } from '#lib/components/ui/index.js';
	import { onMount } from 'svelte';
	import { bridge, checkExtension } from '#lib/state/bridge.svelte.js';

	let checked = $state(false);
	let installed = $state(false);

	async function check() {
		installed = await checkExtension();
		checked = true;
	}

	onMount(() => {
		check();
		const again = () => document.visibilityState === 'visible' && check();
		document.addEventListener('visibilitychange', again);
		return () => document.removeEventListener('visibilitychange', again);
	});

	const steps = [m.ext_step_download, m.ext_step_unzip, m.ext_step_open, m.ext_step_developer, m.ext_step_load];
	const perks = [
		{ icon: /** @type {const} */ ('robot'), title: m.ext_perk_human_title, body: m.ext_perk_human_body },
		{ icon: /** @type {const} */ ('account'), title: m.ext_perk_account_title, body: m.ext_perk_account_body },
		{ icon: /** @type {const} */ ('external'), title: m.ext_perk_redirect_title, body: m.ext_perk_redirect_body }
	];
</script>

<svelte:head><title>{m.ext_title()} - ViewTube</title></svelte:head>

<div class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
	<header class="flex flex-col items-center gap-4 text-center">
		<div class="flex size-24 items-center justify-center rounded-full bg-gradient-to-b from-red-500/30 to-transparent">
			<Icon name="extension" size={48} />
		</div>
		<h1 class="text-3xl font-bold">{m.ext_title()}</h1>
		<p class="text-fg-muted max-w-xl">{m.ext_intro()}</p>
		{#if !checked}
			<div class="h-10"></div>
		{:else if installed}
			<p class="flex items-center gap-2 rounded-full bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-400">
				<Icon name="check" size={18} />{bridge.loggedIn ? m.ext_connected_signed_in() : m.ext_connected()}
			</p>
		{:else}
			<Button variant="inverse" icon="download" href="/api/v1/extension" download>{m.ext_download()}</Button>
		{/if}
	</header>

	<section class="mt-12 grid gap-4 sm:grid-cols-3">
		{#each perks as perk (perk.icon)}
			<div class="bg-tint rounded-xl p-4">
				<Icon name={perk.icon} size={28} />
				<h2 class="mt-3 font-medium">{perk.title()}</h2>
				<p class="text-fg-muted mt-1 text-sm">{perk.body()}</p>
			</div>
		{/each}
	</section>

	<section class="mt-12">
		<h2 class="mb-4 text-xl font-bold">{m.ext_install_title()}</h2>
		<ol class="flex flex-col gap-3">
			{#each steps as step, i (i)}
				<li class="flex gap-4">
					<span class="bg-tint-strong flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold">{i + 1}</span>
					<p class="pt-1">{step()}</p>
				</li>
			{/each}
		</ol>
		<p class="text-fg-muted mt-6 text-sm">{m.ext_privacy()}</p>
	</section>
</div>
