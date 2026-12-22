<script>
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, setLocale, locales } from '#lib/paraglide/runtime.js';
	import { Toggle, Button, Avatar } from '#lib/components/ui/index.js';
	import { settings, SEGMENT_CATEGORIES, SEGMENT_COLORS } from '#lib/state/settings.svelte.js';
	import { auth, signOut } from '#lib/state/auth.svelte.js';
	import { local } from '#lib/state/library.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { languageName, COUNTRIES, countryName, currentCountry, setCountry } from '#lib/utils/locale.js';

	/** @type {Record<string, () => string>} */
	const categoryNames = {
		sponsor: m.sb_sponsor, selfpromo: m.sb_selfpromo, interaction: m.sb_interaction, intro: m.sb_intro, outro: m.sb_outro,
		preview: m.sb_preview, music_offtopic: m.sb_music_offtopic, filler: m.sb_filler, poi_highlight: m.sb_poi_highlight
	};
	const actions = $derived([
		{ id: 'skip', label: m.sb_action_skip() },
		{ id: 'manual', label: m.sb_action_manual() },
		{ id: 'show', label: m.sb_action_show() },
		{ id: 'off', label: m.sb_action_off() }
	]);
	let country = $state(currentCountry());

	function exportData() {
		const blob = new Blob([JSON.stringify({ settings, library: local }, null, 2)], { type: 'application/json' });
		const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'viewtube-backup.json' });
		a.click();
	}
	/** @param {Event} e */
	async function importData(e) {
		const file = /** @type {HTMLInputElement} */ (e.currentTarget).files?.[0];
		if (!file) return;
		const data = JSON.parse(await file.text());
		Object.assign(settings, data.settings ?? {});
		Object.assign(local, data.library ?? {});
	}
</script>

<svelte:head><title>{m.settings()} • ViewTube</title></svelte:head>

{#snippet row(/** @type {string} */ title, /** @type {string} */ hint, /** @type {import('svelte').Snippet} */ control)}
	<div class="border-line flex items-center justify-between gap-6 border-b py-4 last:border-0">
		<div>
			<p class="font-medium">{title}</p>
			{#if hint}<p class="text-fg-muted text-xs">{hint}</p>{/if}
		</div>
		{@render control()}
	</div>
{/snippet}

<div class="mx-auto max-w-3xl px-4 py-8 sm:px-6">
	<h1 class="mb-8 text-3xl font-bold">{m.settings()}</h1>

	<section class="mb-10">
		<h2 class="mb-2 text-xl font-bold">{m.account()}</h2>
		{#if auth.state.signedIn}
			<div class="flex items-center gap-4 py-3">
				<Avatar src={auth.state.account?.photo} name={auth.state.account?.name ?? ''} size={48} />
				<div class="flex-1">
					<p class="font-medium">{auth.state.account?.name}</p>
					<p class="text-fg-muted text-xs">{auth.state.method === 'google' ? m.signed_in_google() : m.signed_in_cookie()}</p>
				</div>
				<Button onclick={signOut}>{m.sign_out()}</Button>
			</div>
		{:else}
			<p class="text-fg-muted mb-3 text-sm">{m.settings_signed_out()}</p>
			<Button variant="outline" icon="account" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
		{/if}
	</section>

	<section class="mb-10">
		<h2 class="mb-2 text-xl font-bold">{m.general()}</h2>
		{#snippet theme()}
			<select bind:value={settings.theme} class="bg-tint rounded-lg px-3 py-2">
				<option value="system">{m.theme_system()}</option>
				<option value="dark">{m.theme_dark()}</option>
				<option value="light">{m.theme_light()}</option>
			</select>
		{/snippet}
		{@render row(m.appearance(), '', theme)}
		{#snippet lang()}
			<select value={getLocale()} onchange={(e) => setLocale(/** @type {any} */ (e.currentTarget.value))} class="bg-tint max-w-48 rounded-lg px-3 py-2">
				{#each [...locales].sort((a, b) => languageName(a).localeCompare(languageName(b))) as l (l)}
					<option value={l}>{languageName(l)}</option>
				{/each}
			</select>
		{/snippet}
		{@render row(m.language(), '', lang)}
		{#snippet loc()}
			<select bind:value={country} onchange={() => (setCountry(country), location.reload())} class="bg-tint max-w-48 rounded-lg px-3 py-2">
				{#each COUNTRIES.map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1])) as [code, name] (code)}
					<option value={code}>{name}</option>
				{/each}
			</select>
		{/snippet}
		{@render row(m.location(), m.location_hint(), loc)}
		{#snippet tv()}<Toggle bind:checked={settings.tvBackgrounds} />{/snippet}
		{@render row(m.tv_backgrounds(), m.tv_backgrounds_hint(), tv)}
	</section>

	<section class="mb-10">
		<h2 class="mb-2 text-xl font-bold">{m.playback()}</h2>
		{#snippet t2()}<Toggle bind:checked={settings.resumePlayback} />{/snippet}
		{@render row(m.resume_playback(), m.resume_playback_hint(), t2)}
		{#snippet t4()}<Toggle bind:checked={settings.showDislikes} />{/snippet}
		{@render row(m.show_dislikes(), m.show_dislikes_hint(), t4)}
		{#snippet t5()}<Toggle bind:checked={settings.captions.enabled} />{/snippet}
		{@render row(m.always_show_captions(), '', t5)}
		{#snippet q()}
			<select bind:value={settings.quality} class="bg-tint rounded-lg px-3 py-2">
				<option value="auto">{m.auto()}</option>
				{#each [2160, 1440, 1080, 720, 480, 360, 240, 144] as h (h)}<option value={h}>{h}p</option>{/each}
			</select>
		{/snippet}
		{@render row(m.preferred_quality(), '', q)}
	</section>

	<section class="mb-10">
		<h2 class="mb-1 text-xl font-bold">SponsorBlock</h2>
		<p class="text-fg-muted mb-2 text-sm">{m.sponsorblock_hint()}</p>
		{#snippet sb()}<Toggle bind:checked={settings.sponsorBlock.enabled} />{/snippet}
		{@render row(m.sponsorblock_enable(), '', sb)}
		{#if settings.sponsorBlock.enabled}
			{#each SEGMENT_CATEGORIES as c (c)}
				<div class="border-line flex items-center justify-between gap-4 border-b py-3">
					<span class="flex items-center gap-3"><span class="size-3 rounded-full" style:background={SEGMENT_COLORS[c]}></span>{categoryNames[c]()}</span>
					<select bind:value={settings.sponsorBlock.categories[c]} class="bg-tint rounded-lg px-3 py-1.5 text-sm">
						{#each actions as a (a.id)}
							{#if c !== 'poi_highlight' || a.id === 'show' || a.id === 'off'}<option value={a.id}>{a.label}</option>{/if}
						{/each}
					</select>
				</div>
			{/each}
		{/if}
	</section>

	<section>
		<h2 class="mb-2 text-xl font-bold">{m.your_data()}</h2>
		<p class="text-fg-muted mb-4 text-sm">{m.your_data_hint()}</p>
		<div class="flex flex-wrap gap-2">
			<Button onclick={exportData}>{m.export_data()}</Button>
			<label class="bg-tint hover:bg-tint-strong inline-flex h-9 cursor-pointer items-center rounded-full px-4 text-sm font-medium">
				{m.import_data()}<input type="file" accept="application/json" class="hidden" onchange={importData} />
			</label>
		</div>
	</section>
</div>
