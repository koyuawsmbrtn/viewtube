<script>
	import { m } from '#lib/paraglide/messages.js';
	import { IconButton } from '#lib/components/ui/index.js';
	import { clock } from '#lib/utils/format.js';
	import { playback } from '#lib/state/player.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import ProgressBar from './ProgressBar.svelte';
	import VolumeControl from './VolumeControl.svelte';

	/**
	 * @type {{
	 *   video: import('#lib/api.js').VideoDetails,
	 *   visible: boolean,
	 *   paused: boolean, ended: boolean, fullscreen: boolean,
	 *   time: number, duration: number, buffered: number,
	 *   live: { start: number, end: number, atEdge: boolean },
	 *   segments: import('#lib/api.js').Segment[],
	 *   hasNext: boolean,
	 *   embed?: boolean,
	 *   captionsOn: boolean,
	 *   settingsOpen: boolean,
	 *   scrubbing: boolean,
	 *   onseek: (t: number) => void,
	 *   onscrub: (t: number | null) => void,
	 *   ontoggleplay: () => void,
	 *   onnext: () => void,
	 *   onprevious: () => void,
	 *   oncaptions: () => void,
	 *   onfullscreen: () => void,
	 *   ongolive: () => void
	 * }}
	 */
	let {
		video,
		visible,
		paused,
		ended,
		fullscreen,
		time,
		duration,
		buffered,
		live,
		segments,
		hasNext,
		embed = false,
		captionsOn,
		settingsOpen = $bindable(),
		scrubbing = $bindable(),
		onseek,
		onscrub,
		ontoggleplay,
		onnext,
		onprevious,
		oncaptions,
		onfullscreen,
		ongolive
	} = $props();

	const chapters = $derived(video.chapters ?? []);
	const currentChapter = $derived(chapters.findLast((c) => c.start <= time));
</script>

<div
	class={[
		'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pt-10 transition-opacity duration-200',
		visible ? 'opacity-100' : 'pointer-events-none opacity-0'
	]}
>
	{#if video.live}
		<ProgressBar
			duration={Math.max(live.end - live.start, 1)}
			time={live.atEdge ? live.end - live.start : time - live.start}
			buffered={buffered - live.start}
			chapters={[]}
			segments={[]}
			storyboard={null}
			onseek={(t) => onseek(live.start + t)}
			onscrubbing={(s) => (scrubbing = s)}
		/>
	{:else}
		<ProgressBar
			{duration}
			{time}
			{buffered}
			{chapters}
			{segments}
			storyboard={video.music ? null : video.storyboard}
			{onseek}
			{onscrub}
			onscrubbing={(s) => (scrubbing = s)}
		/>
	{/if}
	<div class="flex h-12 items-center gap-1">
		{#if playback.playlist}
			<IconButton icon="previous" label={m.previous() + ' (Shift+P)'} onclick={onprevious} />
		{/if}
		<IconButton icon={paused ? (ended ? 'replay' : 'play') : 'pause'} label={(paused ? m.play() : m.pause()) + ' (k)'} onclick={ontoggleplay} />
		{#if hasNext}
			<IconButton icon="next" label={m.next() + ' (Shift+N)'} onclick={onnext} />
		{/if}
		<VolumeControl bind:volume={settings.volume} bind:muted={settings.muted} />
		{#if video.live}
			<button type="button" class="flex items-center gap-2 px-2 text-[13px] font-medium" title={m.go_live()} onclick={ongolive}>
				<span class={['size-2 rounded-full', live.atEdge ? 'bg-accent' : 'bg-white/50']}></span>{m.live_badge()}
			</button>
		{:else}
			<span class="px-2 text-[13px] whitespace-nowrap tabular-nums">
				{clock(time)} <span class="text-white/70">/ {clock(duration)}</span>
			</span>
		{/if}
		{#if currentChapter?.title}
			<span class="hidden min-w-0 truncate text-[13px] sm:inline">• {currentChapter.title}</span>
		{/if}
		<span class="flex-1"></span>
		{#if video.captions.length}
			<IconButton icon="captions" label={m.subtitles() + ' (c)'} onclick={oncaptions} class={captionsOn ? 'after:bg-accent relative after:absolute after:inset-x-2.5 after:bottom-1.5 after:h-0.5 after:rounded' : ''} />
		{/if}
		<IconButton icon="settings" label={m.settings()} onclick={() => (settingsOpen = !settingsOpen)} class={settingsOpen ? 'rotate-30' : ''} />
		{#if !fullscreen && !embed}
			<IconButton icon="theater" label={(playback.theater ? m.default_view() : m.theater_mode()) + ' (t)'} onclick={() => (playback.theater = !playback.theater)} />
		{/if}
		<IconButton icon={fullscreen ? 'fullscreenExit' : 'fullscreen'} label={(fullscreen ? m.exit_fullscreen() : m.fullscreen()) + ' (f)'} onclick={onfullscreen} />
	</div>
</div>
