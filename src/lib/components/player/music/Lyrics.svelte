<script>
	// Time-synced lyrics: line-by-line, or word/syllable-by-word when the
	// source has those timings. Long instrumental breaks show breathing dots.
	// Click a line to jump there.
	import { m } from '#lib/paraglide/messages.js';
	import { Icon } from '#lib/components/ui/index.js';

	/** @typedef {import('./types.js').Line} Line @typedef {import('./types.js').LyricsData} LyricsData */

	/** @type {{ lyrics: LyricsData, media: HTMLVideoElement, onseek: (t: number) => void }} */
	let { lyrics, media, onseek } = $props();

	const BREAK = 4.5; // seconds of silence that count as an instrumental break

	/** Lines plus synthetic "break" entries for intros and long gaps. */
	const entries = $derived.by(() => {
		const lines = lyrics.lines ?? [];
		/** @type {({ kind: 'line', line: Line } | { kind: 'break', start: number, end: number })[]} */
		const out = [];
		lines.forEach((line, i) => {
			const prevEnd = i === 0 ? 0 : lines[i - 1].end;
			if (line.start - prevEnd >= BREAK) out.push({ kind: 'break', start: prevEnd, end: line.start - 0.3 });
			out.push({ kind: 'line', line });
		});
		return out;
	});

	// Smooth clock: timeupdate is too coarse for syllables.
	let now = $state(0);
	$effect(() => {
		let raf = 0;
		const tick = () => {
			now = media.currentTime;
			raf = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(raf);
	});

	const active = $derived.by(() => {
		let idx = -1;
		entries.forEach((e, i) => {
			const start = e.kind === 'line' ? e.line.start : e.start;
			if (start <= now) idx = i;
		});
		return idx;
	});

	/** @type {HTMLDivElement | undefined} */
	let scroller = $state();
	let userScrolledAt = 0;
	$effect(() => {
		active;
		if (!scroller || Date.now() - userScrolledAt < 3000) return;
		const el = /** @type {HTMLElement | null} */ (scroller.querySelector(`[data-i="${active}"]`));
		if (el) scroller.scrollTo({ top: el.offsetTop - scroller.clientHeight * 0.35, behavior: 'smooth' });
	});

	/** Fill (0–1) of a word or a whole line. @param {number} start @param {number} end */
	const progress = (start, end) => Math.min(Math.max((now - start) / Math.max(end - start, 0.05), 0), 1);
</script>

{#if lyrics.instrumental}
	<div class="flex h-full flex-col items-center justify-center gap-4 text-white/80">
		<div class="flex h-10 items-end gap-1.5">
			{#each [0, 1, 2, 3] as i (i)}
				<span class="w-2 animate-bounce rounded-full bg-white/80" style:height="{24 + i * 6}px" style:animation-delay="{i * 120}ms"></span>
			{/each}
		</div>
		<p class="text-2xl font-bold">{m.instrumental()}</p>
	</div>
{:else if lyrics.lines?.length}
	<div
		role="log"
		aria-label={m.lyrics()}
		bind:this={scroller}
		onwheel={() => (userScrolledAt = Date.now())}
		ontouchmove={() => (userScrolledAt = Date.now())}
		class="scrollbar-none relative h-full overflow-y-auto py-[35%] [mask-image:linear-gradient(transparent,black_15%,black_85%,transparent)]"
	>
		{#each entries as e, i (i)}
			{@const distance = Math.abs(i - active)}
			{#if e.kind === 'break'}
				{@const live = i === active && now < e.end}
				<div data-i={i} class={['flex gap-2 px-2 transition-all duration-500', live ? 'h-14 py-4 opacity-100' : 'h-0 opacity-0']} aria-hidden="true">
					{#each [0, 1, 2] as d (d)}
						{@const p = progress(e.start + ((e.end - e.start) * d) / 3, e.start + ((e.end - e.start) * (d + 1)) / 3)}
						<span class="size-3.5 rounded-full bg-white transition-transform" style:opacity={0.3 + p * 0.7} style:transform="scale({0.8 + p * 0.35 + (live ? Math.sin(now * 3) * 0.06 : 0)})"></span>
					{/each}
				</div>
			{:else}
				{@const line = e.line}
				{@const current = i === active}
				<button
					type="button"
					data-i={i}
					onclick={(e) => (onseek(line.start), e.currentTarget.blur())}
					class={[
						'block w-full origin-left rounded-xl px-2 py-2 text-start text-[clamp(1.25rem,2.6vw,2.4rem)] leading-tight font-extrabold tracking-tight transition-all duration-500 hover:bg-white/10 rtl:origin-right',
						current ? 'scale-100' : 'scale-[0.96]'
					]}
					style:filter={current || distance > 6 ? 'none' : `blur(${Math.min(distance, 3) * 0.6}px)`}
				>
					{#if line.words && (current || i < active)}
						{#each line.words as w, wi (wi)}
							{@const p = i < active ? 1 : progress(w.start, w.end)}
							<span
								class="inline bg-clip-text text-transparent [-webkit-background-clip:text]"
								style:background-image="linear-gradient(90deg, rgb(255 255 255) {p * 106 - 6}%, rgb(255 255 255 / 0.35) {p * 106}%)"
								style:filter={current ? `drop-shadow(0 0 ${(Math.sin(Math.PI * p) * 10).toFixed(1)}px rgb(255 255 255 / 0.45))` : 'none'}>{w.text}</span
							>
						{/each}
					{:else}
						<span class={current ? 'text-white' : i < active ? 'text-white/50' : 'text-white/35'}>{line.text}</span>
					{/if}
				</button>
			{/if}
		{/each}
		{#if lyrics.source}<p class="mt-8 px-2 text-xs text-white/50">{m.lyrics_source({ source: lyrics.source })}</p>{/if}
	</div>
{:else if lyrics.plain}
	<div class="scrollbar-none h-full overflow-y-auto py-8 [mask-image:linear-gradient(transparent,black_10%,black_90%,transparent)]">
		<p class="px-2 text-xl leading-relaxed font-bold whitespace-pre-line text-white/80">{lyrics.plain}</p>
		{#if lyrics.source}<p class="mt-8 px-2 text-xs text-white/50">{lyrics.source}</p>{/if}
	</div>
{:else}
	<div class="flex h-full flex-col items-center justify-center gap-2 text-white/60">
		<Icon name="audio" size={40} />
		<p>{m.no_lyrics()}</p>
	</div>
{/if}
