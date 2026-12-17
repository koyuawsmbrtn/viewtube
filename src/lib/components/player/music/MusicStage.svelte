<script>
	// Replaces the picture for YouTube Music tracks: blurred artwork
	// backdrop, album art that pulses with the bass, track metadata, synced
	// lyrics and a spectrum visualiser.
	import { api } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import Visualizer from './Visualizer.svelte';
	import Lyrics from './Lyrics.svelte';

	/**
	 * @typedef {{ title: string, artists: string[], album: string, released: string, label: string,
	 *   copyright: string, artwork: string, credits: { role: string, name: string }[],
	 *   lyrics: import('./types.js').LyricsData }} Track
	 */

	/**
	 * `onbackground` gets pointer-ups that land outside buttons and links,
	 * so the stage still toggles play/pause like the bare video does.
	 * @type {{ videoId: string, media: HTMLVideoElement, compact: boolean, onseek: (t: number) => void,
	 *   onbackground: (e: PointerEvent) => void }}
	 */
	let { videoId, media, compact, onseek, onbackground } = $props();

	/** @param {PointerEvent} e */
	function onpointerup(e) {
		if (!(/** @type {Element} */ (e.target).closest('button, a, input, select'))) onbackground(e);
	}

	let track = $state(/** @type {Track | null} */ (null));
	let bass = $state(0);
	let showLyrics = $state(true);

	$effect(() => {
		const id = videoId;
		track = null;
		api(`/music/${id}`).then((/** @type {Track} */ t) => id === videoId && (track = t)).catch(() => {});
	});

	const year = $derived(track?.released?.slice(0, 4) ?? '');
</script>

<div class="absolute inset-0 overflow-hidden bg-neutral-900 text-white" role="presentation" {onpointerup}>
	{#if track}
		<img src={track.artwork} alt="" referrerpolicy="no-referrer" class="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-3xl saturate-150" />
		<div class="absolute inset-0 bg-black/45"></div>
		<Visualizer {media} bind:bass class="absolute inset-x-0 bottom-0 h-1/3 w-full opacity-70" />

		<div class={['relative flex h-full items-center gap-[4%] px-[5%]', compact ? 'justify-center' : '']}>
			<div class={['flex shrink-0 flex-col', compact ? 'w-1/2 items-center text-center' : 'w-[38%]']}>
				<img
					src={track.artwork}
					alt={track.album}
					referrerpolicy="no-referrer"
					class="aspect-square w-full max-w-[min(100%,60vh)] rounded-xl object-cover shadow-2xl shadow-black/60 transition-transform duration-75"
					style:transform="scale({1 + bass * 0.04})"
				/>
				{#if !compact}
					<h2 class="mt-[5%] line-clamp-2 text-[clamp(1rem,2vw,1.75rem)] leading-tight font-bold">{track.title}</h2>
					<p class="mt-1 truncate text-[clamp(0.85rem,1.4vw,1.1rem)] text-white/80">{track.artists.join(', ')}</p>
					<p class="mt-0.5 truncate text-[clamp(0.75rem,1.1vw,0.9rem)] text-white/60">
						{[track.album, year].filter(Boolean).join(' • ')}
					</p>
				{/if}
			</div>
			{#if !compact}
				<div class="relative h-full min-w-0 flex-1">
					{#if showLyrics}
						<Lyrics lyrics={track.lyrics} {media} {onseek} />
					{:else}
						<div class="scrollbar-none h-full overflow-y-auto py-10">
							<h3 class="mb-3 text-lg font-bold">{m.credits()}</h3>
							<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
								{#each track.credits as c, i (i)}
									<dt class="text-white/60">{c.role}</dt>
									<dd>{c.name}</dd>
								{/each}
							</dl>
							<p class="mt-6 text-xs text-white/60">{track.copyright}</p>
							<p class="text-xs text-white/60">{m.provided_by({ label: track.label })}</p>
						</div>
					{/if}
					<div class="absolute end-0 top-3 flex gap-1 rounded-full bg-black/30 p-1 text-xs font-medium backdrop-blur">
						<button type="button" class={['rounded-full px-3 py-1', showLyrics && 'bg-white text-black']} onclick={(e) => ((showLyrics = true), e.currentTarget.blur())}>{m.lyrics()}</button>
						<button type="button" class={['rounded-full px-3 py-1', !showLyrics && 'bg-white text-black']} onclick={(e) => ((showLyrics = false), e.currentTarget.blur())}>{m.credits()}</button>
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
