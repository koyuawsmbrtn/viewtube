<script>
	import { onDestroy } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { playback, upNext } from '#lib/state/player.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import { recordProgress, resumePosition } from '#lib/state/library.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { Engine } from './engine.js';
	import { auth, refreshAuth } from '#lib/state/auth.svelte.js';
	import { Segments } from './segments.svelte.js';
	import { videoItem } from './videoItem.js';
	import { updateMediaSession, updatePosition } from './mediaSession.js';
	import { shortcutFor } from './shortcuts.js';
	import { Captions } from './captions.svelte.js';
	import { playNext, playPrevious as previousIn } from './navigation.js';
	import PlayerOverlays from './PlayerOverlays.svelte';
	import SettingsPanel from './SettingsPanel.svelte';
	import CaptionsOverlay from './CaptionsOverlay.svelte';
	import StatsPanel from './StatsPanel.svelte';
	import PlayerControls from './PlayerControls.svelte';
	import PlayerContextMenu from './PlayerContextMenu.svelte';
	import SegmentPrompt from './SegmentPrompt.svelte';
	import MusicStage from './music/MusicStage.svelte';
	import ScrubPreview from './ScrubPreview.svelte';
	import PausedInfo from './PausedInfo.svelte';
	import EndScreen from './EndScreen.svelte';
	import InfoCards from './InfoCards.svelte';
	import Watermark from './Watermark.svelte';

	/** @type {{ startAt?: number, embed?: boolean }} */
	let { startAt = 0, embed = false } = $props();

	const video = $derived(playback.video);
	const captions = new Captions(() => media, () => video);
	let playerWidth = $state(0);

	/** @type {HTMLDivElement | undefined} */ let root = $state();
	/** @type {HTMLVideoElement | undefined} */ let media = $state();
	/** @type {Engine | null} */ let engine = $state.raw(null);

	let paused = $state(true);
	let time = $state(0);
	let duration = $state(0);
	let buffered = $state(0);
	let waiting = $state(true);
	let starting = $state(true);
	let ended = $state(false);
	let error = $state('');
	let speed = $state(settings.speed);
	let loop = $state(false);
	let playerHeight = $state(0);

	/** @type {import('./engine.js').Quality[]} */ let qualities = $state([]);
	/** @type {import('./engine.js').AudioOption[]} */ let audioTracks = $state([]);
	let activeQuality = $state('');

	let controlsVisible = $state(true);
	let settingsOpen = $state(false);
	let statsOpen = $state(false);
	let fullscreen = $state(false);
	let scrubbing = $state(false);
	/** @type {number | null} */ let scrubTime = $state(null);
	let resumeAfterScrub = $state(false);
	/** @type {{ x: number, y: number } | null} */ let contextMenu = $state(null);
	/** @type {{ icon: import('#lib/components/ui/icons.js').IconName, text?: string, key: number } | null} */ let flash = $state(null);
	/** @type {number | null} */ let sleepAt = $state(null);
	let sleepAtEnd = $state(false);

	let liveStart = $state(0);
	let liveEnd = $state(0);
	let atLiveEdge = $state(true);

	const sb = new Segments();

	const next = $derived.by(() => {
		const n = video && upNext();
		if (!n) return null;
		return (
			playback.queue.find((v) => v.id === n.id) ??
			playback.playlist?.videos.find((v) => v.id === n.id) ??
			/** @type {import('#lib/api.js').Video | undefined} */ (video?.related.find((r) => r.type === 'video' && r.id === n.id)) ??
			null
		);
	});

	let loadedId = '';
	$effect(() => {
		const v = video;
		if (!v || !media || v.id === loadedId) return;
		loadedId = v.id;
		load(v, startAt || resumePosition(v.id));
	});

	let wallRetries = 0;

	/** @param {import('#lib/api.js').VideoDetails} v @param {Error & { status?: number }} e */
	function onPlaybackError(v, e) {
		if (e.status === 403 && !v.live && wallRetries < 2 && v.id === video?.id) {
			wallRetries++;
			const at = media?.currentTime ?? 0;
			load(v, at, true);
			return;
		}
		error = e.message;
	}

	/** @param {import('#lib/api.js').VideoDetails} v @param {number} start @param {boolean} [fresh] */
	async function load(v, start, fresh = false) {
		if (!fresh) wallRetries = 0;
		error = '';
		ended = false;
		waiting = true;
		starting = true;
		sb.reset();
		qualities = [];
		captions.set(-1);
		if (v.unplayable) {
			error = v.unplayable.reason;
			waiting = false;
			starting = false;
			return;
		}
		engine ??= new Engine(/** @type {HTMLVideoElement} */ (media));
		if (!auth.loaded) await refreshAuth();
		if (v.id !== video?.id) return;
		try {
			await engine.load(v.hls ?? (fresh ? `${v.dash}?fresh=1` : v.dash), {
				live: !!v.hls,
				start,
				maxHeight: v.music ? 'auto' : settings.quality,
				onerror: (e) => onPlaybackError(v, e),
				onadaptation: () => (activeQuality = engine?.activeQuality() ?? '')
			});
			if (v.id !== video?.id) return;
			qualities = engine.qualities();
			audioTracks = engine.audioTracks();
			activeQuality = engine.activeQuality();
			if (v.music) engine.preferLowestVideo();
			captions.restore(v);
			media?.play().then(
				() => (starting = false),
				() => ((paused = true), (starting = false))
			);
		} catch (e) {
			error = /** @type {Error} */ (e).message || m.playback_error();
			starting = false;
		}
		updateMediaSession(v, sessionHandlers);
		if (v.live) return;
		sb.load(v.id, () => v.id === video?.id);
	}

	onDestroy(() => engine?.destroy());

	function toggleCaptions() {
		if (!video?.captions.length) return;
		showFlash('captions', captions.toggle() ? m.subtitles_on() : m.subtitles_off());
	}

	function togglePlay() {
		if (!media) return;
		if (ended) media.currentTime = 0;
		if (media.paused) media.play();
		else media.pause();
		showFlash(media.paused ? 'pause' : 'play');
	}

	/** @param {number} t */
	function seek(t) {
		if (!media) return;
		const target = Math.min(Math.max(t, 0), duration || t);
		media.currentTime = target;
		time = target;
		ended = false;
	}

	/** @param {number | null} t */
	function scrubTo(t) {
		if (!media) return;
		if (t == null) {
			if (resumeAfterScrub) media.play();
			scrubTime = null;
			resumeAfterScrub = false;
			return;
		}
		if (scrubTime == null) {
			resumeAfterScrub = !media.paused;
			media.pause();
		}
		scrubTime = t;
	}

	/** @param {number} delta */
	function seekBy(delta) {
		seek((media?.currentTime ?? 0) + delta);
		showFlash(delta > 0 ? 'skip' : 'rewind', `${delta > 0 ? '+' : ''}${delta}s`);
	}

	/** @param {number} s */
	function setSpeed(s) {
		speed = Math.min(Math.max(Math.round(s * 100) / 100, 0.25), 4);
		if (media) media.playbackRate = speed;
		settings.speed = speed;
	}

	/** @param {number | 'auto'} q */
	function setQuality(q) {
		settings.quality = q;
		engine?.setQuality(q);
		activeQuality = engine?.activeQuality() ?? '';
	}

	$effect(() => {
		if (playback.seekRequest != null && media) {
			seek(playback.seekRequest);
			media.play();
			playback.seekRequest = null;
		}
	});

	$effect(() => {
		playback.currentTime = time;
		playback.paused = paused;
	});

	$effect(() => {
		if (media) {
			media.volume = settings.volume;
			media.muted = settings.muted;
		}
	});

	let lastSaved = 0;
	function ontimeupdate() {
		if (!media || !video) return;
		time = media.currentTime;
		buffered = engine?.bufferAhead() ? time + (engine?.bufferAhead() ?? 0) : buffered;
		if (video.live) {
			const range = engine?.seekRange();
			liveStart = range?.start ?? 0;
			liveEnd = range?.end ?? 0;
			atLiveEdge = engine?.atLiveEdge() ?? true;
			return;
		}

		sb.tick(time, media, seek);

		if (Math.abs(time - lastSaved) > 5) {
			lastSaved = time;
			recordProgress(videoItem(video), time, duration);
		}

		if (sleepAt && Date.now() >= sleepAt) {
			media.pause();
			sleepAt = null;
			toast(m.sleep_timer_paused());
		}
		updatePosition(time, duration, speed);
	}

	function onended() {
		ended = true;
		if (sleepAtEnd) {
			sleepAtEnd = false;
			return;
		}
		const n = upNext();
		if (!n) return;
		if (!embed && (playback.queue.length || n.list)) playNext();
	}

	const playPrevious = () => previousIn(time, seek);

	/** @param {number | null} minutes */
	function setSleep(minutes) {
		sleepAtEnd = minutes === -1;
		sleepAt = minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null;
		if (minutes) toast(m.sleep_timer_set());
	}

	async function toggleFullscreen() {
		if (document.fullscreenElement) await document.exitFullscreen();
		else await root?.requestFullscreen();
	}

	async function togglePip() {
		if (!media) return;
		if (document.pictureInPictureElement) await document.exitPictureInPicture();
		else await media.requestPictureInPicture().catch(() => {});
	}

	/** @type {ReturnType<typeof setTimeout>} */
	let hideTimer;
	function poke() {
		controlsVisible = true;
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			if (!paused && !settingsOpen && !scrubbing) controlsVisible = false;
		}, 2500);
	}
	$effect(() => {
		if (paused || settingsOpen) controlsVisible = true;
	});

	/** @param {import('#lib/components/ui/icons.js').IconName} icon @param {string} [text] */
	function showFlash(icon, text) {
		flash = { icon, text, key: Date.now() };
	}

	let lastTap = 0;
	/** @param {PointerEvent} e */
	function onsurface(e) {
		if (e.button !== 0) return;
		contextMenu = null;
		if (settingsOpen) return void (settingsOpen = false);
		const now = Date.now();
		const r = /** @type {HTMLDivElement} */ (root).getBoundingClientRect();
		const x = (e.clientX - r.left) / r.width;
		if (now - lastTap < 300) {
			if (e.pointerType === 'touch' && (x < 0.35 || x > 0.65)) seekBy(x < 0.5 ? -10 : 10);
			else toggleFullscreen();
			lastTap = 0;
			return;
		}
		lastTap = now;
		if (e.pointerType === 'touch') {
			controlsVisible ? (controlsVisible = false) : poke();
			return;
		}
		setTimeout(() => lastTap === now && togglePlay(), 220);
	}

	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		if (!video) return;
		const action = shortcutFor(e, {
			togglePlay,
			seekBy,
			seek,
			changeVolume,
			toggleMute: () => ((settings.muted = !settings.muted), showFlash(settings.muted ? 'volumeOff' : 'volumeUp')),
			toggleFullscreen,
			toggleTheater: () => embed || (playback.theater = !playback.theater),
			toggleCaptions,
			captionSize: (d) => (settings.captions.size = Math.min(Math.max(settings.captions.size + d, 0.5), 3)),
			changeSpeed: (d) => (setSpeed(speed + d), showFlash('speed', `${speed}x`)),
			frame: (d) => paused && seek(time + d / 30),
			next: playNext,
			previous: playPrevious,
			help: () => (ui.shortcutsOpen = true),
			duration: () => duration
		});
		if (!action) return;
		e.preventDefault();
		action();
		poke();
	}

	/** @param {number} delta */
	function changeVolume(delta) {
		settings.volume = Math.min(Math.max(settings.volume + delta, 0), 1);
		settings.muted = false;
		showFlash(delta > 0 ? 'volumeUp' : 'volumeDown', `${Math.round(settings.volume * 100)}%`);
	}

	const sessionHandlers = {
		play: () => media?.play(),
		pause: () => media?.pause(),
		seekBy,
		seek,
		next: () => playNext(),
		previous: () => playPrevious()
	};

	async function copyUrl(/** @type {boolean} */ atTime) {
		if (!video) return;
		const url = `${location.origin}/watch?v=${video.id}${atTime ? `&t=${Math.floor(time)}` : ''}`;
		await navigator.clipboard.writeText(url);
		toast(m.toast_link_copied());
	}

	const showControls = $derived(controlsVisible || paused || !!error);
	const showPausedInfo = $derived(!embed && !video?.music && paused && !ended && !starting && !error && scrubTime == null && !settingsOpen);
	const extras = $derived(!video?.music && !video?.live && !error);
	const endscreenActive = $derived(!!video?.endscreen?.some((e) => time >= e.start));

	/** @type {{ icon: import('#lib/components/ui/icons.js').IconName, label: string, run: () => void, checked?: boolean }[]} */
	const contextItems = $derived([
		{ icon: 'loop', label: m.loop(), run: () => (loop = !loop), checked: loop },
		{ icon: 'link', label: m.copy_video_url(), run: () => copyUrl(false) },
		{ icon: 'link', label: m.copy_video_url_at_time(), run: () => copyUrl(true) },
		{ icon: 'pip', label: m.picture_in_picture(), run: togglePip },
		{ icon: 'info', label: m.stats_for_nerds(), run: () => (statsOpen = true) },
		{ icon: 'keyboard', label: m.keyboard_shortcuts(), run: () => (ui.shortcutsOpen = true) }
	]);
	const playerLabel = $derived(video ? `${m.player()}: ${video.title}` : m.player());
</script>

<svelte:window {onkeydown} />
<svelte:document onfullscreenchange={() => (fullscreen = document.fullscreenElement === root)} />

{#if video}
	<div class="relative size-full" bind:clientWidth={playerWidth}>
		<div
			bind:this={root}
			bind:clientHeight={playerHeight}
			role="region"
			aria-label={playerLabel}
			class={[
				'group/player relative w-full overflow-hidden bg-black text-white select-none',
				embed ? 'h-full' : 'aspect-video',
				!embed && !playback.theater && !fullscreen && 'sm:rounded-xl',
				fullscreen && 'aspect-auto h-dvh',
				!showControls && 'cursor-none'
			]}
			onpointermove={poke}
			oncontextmenu={(e) => {
				e.preventDefault();
				const r = /** @type {HTMLDivElement} */ (root).getBoundingClientRect();
				contextMenu = { x: e.clientX - r.left, y: e.clientY - r.top };
			}}
		>
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				bind:this={media}
				class={['size-full', video.music && 'opacity-0']}
				playsinline
				loop={loop}
				onplay={() => ((paused = false), (ended = false), poke())}
				onpause={() => (paused = true)}
				onwaiting={() => (waiting = true)}
				onplaying={() => ((waiting = false), (starting = false))}
				oncanplay={() => (waiting = false)}
				ondurationchange={() => (duration = media?.duration ?? 0)}
				onratechange={() => (speed = media?.playbackRate ?? 1)}
				onloadedmetadata={() => media && (media.playbackRate = speed)}
				{ontimeupdate}
				{onended}
			></video>

			<div class="absolute inset-0" role="presentation" onpointerup={onsurface}></div>

			{#if video.music && media}
				<MusicStage videoId={video.id} {media} compact={playerWidth < 640} onseek={seek} onbackground={onsurface} />
			{/if}

			{#if scrubTime != null && video.storyboard}
				<ScrubPreview storyboard={video.storyboard} time={scrubTime} width={playerWidth} height={playerHeight} />
			{/if}

			{#if extras}
				<PausedInfo {video} visible={showPausedInfo} />
				{#if video.endscreen?.length}
					<EndScreen elements={video.endscreen} {time} {ended} />
				{/if}
				{#if video.watermark && !endscreenActive}
					<Watermark watermark={video.watermark} {time} raised={showControls} />
				{/if}
				{#if video.cards?.length}
					<InfoCards cards={video.cards} {time} controls={showControls} />
				{/if}
			{/if}

			<CaptionsOverlay track={captions.track} raised={showControls} {playerHeight} />

			<PlayerOverlays {video} loading={waiting && (!paused || starting) && !error && scrubTime == null} {flash} {error} onretry={() => video && load(video, time)} />

			{#if statsOpen}
				<StatsPanel {engine} videoId={video.id} {media} onclose={() => (statsOpen = false)} />
			{/if}

			<SegmentPrompt
				manualSkip={sb.manualSkip}
				poi={sb.poi}
				{time}
				onskip={(segment) => sb.skip(segment, seek)}
				onseek={seek}
			/>

			{#if settingsOpen}
				<div class="absolute end-3 bottom-16 z-30">
					<SettingsPanel
						{qualities}
						quality={settings.quality}
						{activeQuality}
						onquality={setQuality}
						{speed}
						onspeed={setSpeed}
						captions={video.captions}
						captionIndex={captions.index}
						translateTo={captions.translateTo}
						translations={video.translationLanguages}
						oncaptions={(i, t) => captions.choose(i, t)}
						{audioTracks}
						onaudio={(id) => (engine?.setAudioTrack(id), (audioTracks = engine?.audioTracks() ?? []))}
						{sleepAt}
						onsleep={setSleep}
						bind:loop
						music={video.music}
					/>
				</div>
			{/if}

			{#if contextMenu}
				<PlayerContextMenu
					x={contextMenu.x}
					y={contextMenu.y}
					width={root?.clientWidth ?? 300}
					height={root?.clientHeight ?? 300}
					items={contextItems}
					onclose={() => (contextMenu = null)}
				/>
			{/if}

			<PlayerControls
				{video}
				visible={showControls}
				paused={scrubTime != null ? !resumeAfterScrub : paused}
				{ended}
				{fullscreen}
				time={scrubTime ?? time}
				{duration}
				{buffered}
				live={{ start: liveStart, end: liveEnd, atEdge: atLiveEdge }}
				segments={sb.shown}
				hasNext={!embed && !!next}
				{embed}
				captionsOn={captions.index >= 0}
				bind:settingsOpen
				bind:scrubbing
				onseek={seek}
				onscrub={scrubTo}
				ontoggleplay={togglePlay}
				onnext={playNext}
				onprevious={playPrevious}
				oncaptions={toggleCaptions}
				onfullscreen={toggleFullscreen}
				ongolive={() => engine?.goLive()}
			/>
		</div>
	</div>
{/if}
