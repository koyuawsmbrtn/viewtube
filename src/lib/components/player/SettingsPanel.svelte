<script>
	// The ⚙ popup: Quality, Playback speed, Subtitles (incl. auto-translate),
	// Audio track, Sleep timer, Loop … with sub-pages.
	import { Icon, Toggle } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { settings } from '#lib/state/settings.svelte.js';

	/**
	 * @type {{
	 *   qualities: import('./engine.js').Quality[],
	 *   quality: number | 'auto',
	 *   activeQuality: string,
	 *   onquality: (q: number | 'auto') => void,
	 *   speed: number,
	 *   onspeed: (s: number) => void,
	 *   captions: import('#lib/api.js').CaptionTrack[],
	 *   captionIndex: number,
	 *   translateTo: string,
	 *   translations: { lang: string, label: string }[],
	 *   oncaptions: (index: number, translateTo?: string) => void,
	 *   audioTracks: import('./engine.js').AudioOption[],
	 *   onaudio: (id: string) => void,
	 *   sleepAt: number | null,
	 *   onsleep: (minutes: number | null) => void,
	 *   loop: boolean,
	 *   music: boolean,
	 * }}
	 */
	let {
		qualities,
		quality,
		activeQuality,
		onquality,
		speed,
		onspeed,
		captions,
		captionIndex,
		translateTo,
		translations,
		oncaptions,
		audioTracks,
		onaudio,
		sleepAt,
		onsleep,
		loop = $bindable(),
		music
	} = $props();

	/** @type {'main' | 'quality' | 'speed' | 'captions' | 'translate' | 'audio' | 'sleep'} */
	let view = $state('main');
	const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
	const SLEEP = [10, 15, 20, 30, 45, 60];

	const qualityLabel = $derived(quality === 'auto' ? `${m.auto()}${activeQuality ? ` (${activeQuality})` : ''}` : `${quality}p`);
	const captionLabel = $derived(
		captionIndex < 0 ? m.off() : `${captions[captionIndex]?.label ?? ''}${translateTo ? ` → ${translations.find((t) => t.lang === translateTo)?.label ?? translateTo}` : ''}`
	);
	const speedLabel = $derived(speed === 1 ? m.normal() : String(speed));
</script>

{#snippet row(/** @type {import('#lib/components/ui/icons.js').IconName} */ icon, /** @type {string} */ label, /** @type {string} */ value, /** @type {() => void} */ go)}
	<button type="button" class="flex w-full items-center gap-4 px-4 py-2.5 text-start hover:bg-white/10" onclick={go}>
		<Icon name={icon} />
		<span class="flex-1">{label}</span>
		<span class="max-w-40 truncate text-xs text-white/70">{value}</span>
		<Icon name="chevronRight" size={20} class="rtl:rotate-180" />
	</button>
{/snippet}

{#snippet header(/** @type {string} */ title)}
	<button type="button" class="flex w-full items-center gap-2 border-b border-white/20 px-2 py-2.5 font-medium" onclick={() => (view = 'main')}>
		<Icon name="chevronLeft" class="rtl:rotate-180" />{title}
	</button>
{/snippet}

{#snippet option(/** @type {string} */ label, /** @type {boolean} */ selected, /** @type {() => void} */ pick)}
	<button type="button" class="flex w-full items-center gap-4 px-4 py-2 text-start hover:bg-white/10" onclick={pick}>
		<Icon name="check" size={20} class={selected ? '' : 'invisible'} />{label}
	</button>
{/snippet}

<div class="scrollbar-thin max-h-[min(420px,calc(100%-80px))] w-72 overflow-y-auto rounded-xl bg-black/90 py-2 text-sm text-white backdrop-blur">
	{#if view === 'main'}
		<label class="flex items-center gap-4 px-4 py-2.5">
			<Icon name="loop" />
			<span class="flex-1">{m.loop()}</span>
			<Toggle bind:checked={loop} size="sm" />
		</label>
		{@render row('timer', m.sleep_timer(), sleepAt ? m.sleep_at({ time: new Date(sleepAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : m.off(), () => (view = 'sleep'))}
		{#if captions.length}
			{@render row('captions', m.subtitles(), captionLabel, () => (view = 'captions'))}
		{/if}
		{#if audioTracks.length > 1}
			{@render row('audio', m.audio_track(), audioTracks.find((a) => a.active)?.label ?? '', () => (view = 'audio'))}
		{/if}
		{@render row('speed', m.playback_speed(), speedLabel, () => (view = 'speed'))}
		{#if !music}
			{@render row('tune', m.quality(), qualityLabel, () => (view = 'quality'))}
		{/if}
	{:else if view === 'quality'}
		{@render header(m.quality())}
		{#each qualities as q (q.height)}
			{@render option(q.label + (q.height >= 2160 ? ' 4K' : q.height >= 1080 ? ' HD' : ''), quality === q.height, () => (onquality(q.height), (view = 'main')))}
		{/each}
		{@render option(`${m.auto()}${activeQuality ? ` (${activeQuality})` : ''}`, quality === 'auto', () => (onquality('auto'), (view = 'main')))}
	{:else if view === 'speed'}
		{@render header(m.playback_speed())}
		<div class="px-4 py-3">
			<div class="mb-2 text-center text-base font-medium">{speed.toFixed(2)}x</div>
			<input type="range" min="0.25" max="4" step="0.05" value={speed} oninput={(e) => onspeed(Number(e.currentTarget.value))} class="w-full accent-white" />
		</div>
		{#each SPEEDS as s (s)}
			{@render option(s === 1 ? m.normal() : String(s), speed === s, () => (onspeed(s), (view = 'main')))}
		{/each}
	{:else if view === 'captions'}
		{@render header(m.subtitles())}
		{@render option(m.off(), captionIndex < 0, () => (oncaptions(-1), (view = 'main')))}
		{#each captions as c, i (c.url)}
			{@render option(c.label, captionIndex === i && !translateTo, () => (oncaptions(i), (view = 'main')))}
		{/each}
		{#if captionIndex >= 0 && translations.length}
			<button type="button" class="flex w-full items-center gap-4 border-t border-white/20 px-4 py-2.5 hover:bg-white/10" onclick={() => (view = 'translate')}>
				<Icon name="language" />
				<span class="flex-1 text-start">{m.auto_translate()}</span>
				<Icon name="chevronRight" size={20} class="rtl:rotate-180" />
			</button>
		{/if}
		<label class="flex items-center gap-4 border-t border-white/20 px-4 py-2.5">
			<span class="flex-1">{m.caption_size()}</span>
			<input type="range" min="0.5" max="3" step="0.25" bind:value={settings.captions.size} class="w-24 accent-white" />
		</label>
	{:else if view === 'translate'}
		<button type="button" class="flex w-full items-center gap-2 border-b border-white/20 px-2 py-2.5 font-medium" onclick={() => (view = 'captions')}>
			<Icon name="chevronLeft" class="rtl:rotate-180" />{m.auto_translate()}
		</button>
		{#each translations as t (t.lang)}
			{@render option(t.label, translateTo === t.lang, () => (oncaptions(captionIndex, t.lang), (view = 'main')))}
		{/each}
	{:else if view === 'audio'}
		{@render header(m.audio_track())}
		{#each audioTracks as a (a.id)}
			{@render option(a.label, a.active, () => (onaudio(a.id), (view = 'main')))}
		{/each}
	{:else if view === 'sleep'}
		{@render header(m.sleep_timer())}
		{@render option(m.off(), !sleepAt, () => (onsleep(null), (view = 'main')))}
		{#each SLEEP as min (min)}
			{@render option(m.minutes({ count: min }), false, () => (onsleep(min), (view = 'main')))}
		{/each}
		{@render option(m.end_of_video(), false, () => (onsleep(-1), (view = 'main')))}
	{/if}
</div>
