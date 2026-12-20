<script>
	import { clock } from '#lib/utils/format.js';
	import { SEGMENT_COLORS } from '#lib/state/settings.svelte.js';

	/**
	 * @type {{
	 *   duration: number,
	 *   time: number,
	 *   buffered: number,
	 *   chapters: import('#lib/api.js').Chapter[],
	 *   segments: import('#lib/api.js').Segment[],
	 *   storyboard: import('#lib/api.js').Storyboard | null,
	 *   onseek: (time: number) => void,
	 *   onscrubbing: (scrubbing: boolean) => void,
	 *   }}
	 */
	let { duration, time, buffered, chapters, segments, storyboard, onseek, onscrubbing } = $props();

	/** @type {HTMLDivElement | undefined} */
	let bar = $state();
	/** @type {number | null} */
	let hover = $state(null);
	let hoverX = $state(0);
	let dragging = $state(false);
	let barWidth = $state(0);
	/** @type {number | null} */
	let scrub = $state(null);
	let lastSeek = 0;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let seekTimer;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let releaseTimer;

	const shown = $derived(scrub ?? time);

	$effect(() => {
		if (!dragging && scrub != null && Math.abs(time - scrub) < 0.5) scrub = null;
	});

	const sections = $derived(
		(chapters.length ? chapters : [{ title: '', start: 0, thumbnail: '' }]).map((c, i, all) => ({
			...c,
			end: all[i + 1]?.start ?? duration
		}))
	);
	const hoverChapter = $derived.by(() => {
		const h = hover;
		return h == null ? null : sections.findLast((s) => s.start <= h);
	});

	/** @param {PointerEvent} e */
	function timeAt(e) {
		const r = /** @type {HTMLDivElement} */ (bar).getBoundingClientRect();
		const rtl = getComputedStyle(/** @type {HTMLDivElement} */ (bar)).direction === 'rtl';
		let f = (e.clientX - r.left) / r.width;
		if (rtl) f = 1 - f;
		hoverX = Math.min(Math.max(e.clientX - r.left, 0), r.width);
		return Math.min(Math.max(f, 0), 1) * duration;
	}

	function flush() {
		clearTimeout(seekTimer);
		seekTimer = undefined;
		lastSeek = performance.now();
		if (scrub != null) onseek(scrub);
	}

	function throttledSeek() {
		const wait = 120 - (performance.now() - lastSeek);
		if (wait <= 0) flush();
		else seekTimer ??= setTimeout(flush, wait);
	}

	/** @param {PointerEvent} e */
	function down(e) {
		if (e.button !== 0) return;
		e.preventDefault();
		clearTimeout(releaseTimer);
		dragging = true;
		onscrubbing(true);
		bar?.setPointerCapture(e.pointerId);
		scrub = hover = timeAt(e);
		throttledSeek();
	}
	/** @param {PointerEvent} e */
	function move(e) {
		hover = timeAt(e);
		if (!dragging) return;
		scrub = hover;
		throttledSeek();
	}
	/** @param {PointerEvent} e */
	function up(e) {
		if (!dragging) return;
		dragging = false;
		onscrubbing(false);
		scrub = timeAt(e);
		flush();
		releaseTimer = setTimeout(() => (scrub = null), 1500);
		if (e.pointerType !== 'mouse') hover = null;
	}

	/** @param {number} t */
	function frame(t) {
		const sb = storyboard;
		if (!sb) return null;
		const index = Math.min(Math.floor(t / sb.interval), sb.count - 1);
		const perSheet = sb.columns * sb.rows;
		const sheet = Math.floor(index / perSheet);
		const pos = index % perSheet;
		return {
			url: sb.template.replace('$M', String(sheet)),
			x: (pos % sb.columns) * sb.width,
			y: Math.floor(pos / sb.columns) * sb.height,
			w: sb.width,
			h: sb.height,
			sheetW: sb.columns * sb.width
		};
	}
	const preview = $derived(hover == null ? null : frame(hover));
	const previewW = $derived(preview ? Math.min(preview.w, 200) : 0);
	const scale = $derived(preview ? previewW / preview.w : 1);
	const tooltipX = $derived(Math.min(Math.max(hoverX, previewW / 2 + 4), barWidth - previewW / 2 - 4));

	/** @param {number} t */
	const pct = (t) => (duration ? (t / duration) * 100 : 0);
	const fill = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.min(Math.max((v - a) / (b - a), 0), 1) * 100;
</script>

<div
	bind:this={bar}
	bind:clientWidth={barWidth}
	class="group/bar relative flex h-4 cursor-pointer touch-none items-center"
	role="slider"
	tabindex="-1"
	aria-label="Seek"
	aria-valuemin={0}
	aria-valuemax={Math.round(duration)}
	aria-valuenow={Math.round(shown)}
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	onpointerleave={() => !dragging && (hover = null)}
>
	<div class={['relative flex w-full gap-0.5 transition-[height] group-hover/bar:h-[5px]', dragging ? 'h-[5px]' : 'h-[3px]']}>
		{#each sections as s, i (i)}
			{@const hovered = hoverChapter === s && chapters.length > 1}
			<div
				class={['relative h-full overflow-hidden bg-white/30 transition-transform', hovered && 'scale-y-150']}
				style:width="{pct(s.end - s.start)}%"
			>
				<div class="absolute inset-y-0 start-0 bg-white/40" style:width="{fill(buffered, s.start, s.end)}%"></div>
				{#if hover != null}
					<div class="absolute inset-y-0 start-0 bg-white/50" style:width="{fill(hover, s.start, s.end)}%"></div>
				{/if}
				<div class="bg-accent absolute inset-y-0 start-0" style:width="{fill(shown, s.start, s.end)}%"></div>
			</div>
		{/each}
		{#each segments as seg (seg.uuid)}
			{#if seg.action === 'poi'}
				<div class="absolute -inset-y-px w-1 rounded-sm" style:inset-inline-start="{pct(seg.start)}%" style:background={SEGMENT_COLORS.poi_highlight}></div>
			{:else}
				<div
					class="pointer-events-none absolute inset-y-0 opacity-90"
					style:inset-inline-start="{pct(seg.start)}%"
					style:width="{pct(seg.end - seg.start)}%"
					style:background={SEGMENT_COLORS[seg.category] ?? '#fff'}
				></div>
			{/if}
		{/each}
	</div>

	<div
		class="bg-accent pointer-events-none absolute size-3.5 -translate-x-1/2 scale-0 rounded-full transition-transform group-hover/bar:scale-100 rtl:translate-x-1/2"
		class:scale-100={dragging}
		style:inset-inline-start="{pct(shown)}%"
	></div>

	{#if hover != null}
		<div class="pointer-events-none absolute bottom-6 flex -translate-x-1/2 flex-col items-center gap-1" style:left="{tooltipX}px">
			{#if preview}
				<div
					class="rounded-lg border-2 border-white bg-black bg-no-repeat shadow-lg"
					style:width="{previewW}px"
					style:height="{preview.h * scale}px"
					style:background-image="url({preview.url})"
					style:background-size="{preview.sheetW * scale}px auto"
					style:background-position="-{preview.x * scale}px -{preview.y * scale}px"
				></div>
			{/if}
			{#if hoverChapter?.title}
				<div class="max-w-60 truncate text-xs font-medium text-white drop-shadow">{hoverChapter.title}</div>
			{/if}
			<div class="text-sm font-medium text-white drop-shadow">{clock(hover)}</div>
		</div>
	{/if}
</div>
