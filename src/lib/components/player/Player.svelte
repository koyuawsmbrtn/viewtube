<script>
	// ViewTube's player, mounted by the watch page. Supports what the YouTube
	// web player does: quality, speed, subtitles (+ auto-translate), audio
	// tracks, chapters, storyboard previews, theater / PiP / fullscreen,
	// keyboard shortcuts,
	// autoplay, loop, sleep timer, stats for nerds — plus
	// SponsorBlock and a music mode for YouTube Music tracks.
	import { goto } from '$app/navigation';
	import { onDestroy, untrack } from 'svelte';
	import { api } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Icon, IconButton, Spinner, Unavailable } from '#lib/components/ui/index.js';
	import { clock } from '#lib/utils/format.js';
	import { playback, upNext } from '#lib/state/player.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import { recordProgress, resumePosition } from '#lib/state/library.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { Engine } from './engine.js';
	import { auth, refreshAuth } from '#lib/state/auth.svelte.js';
	import { startBridge, bridgeSettled } from '#lib/state/bridge.svelte.js';
	import { visibleSegments, segmentAt, highlight } from './sponsorblock.js';
	import ProgressBar from './ProgressBar.svelte';
	import SettingsPanel from './SettingsPanel.svelte';
	import CaptionsOverlay from './CaptionsOverlay.svelte';
	import StatsPanel from './StatsPanel.svelte';
	import VolumeControl from './VolumeControl.svelte';
	import MusicStage from './music/MusicStage.svelte';

	/** @type {{ startAt?: number }} */
	let { startAt = 0 } = $props();
	// startAt is read when a new video loads, not tracked.

	const video = $derived(playback.video);
	let playerWidth = $state(0);

	/** @type {HTMLDivElement | undefined} */ let root = $state();
	/** @type {HTMLVideoElement | undefined} */ let media = $state();
	/** Not reactive on purpose: the engine is an imperative handle. */
	/** @type {Engine | null} */ let engine = $state.raw(null);

	// Media state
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

	// Tracks
	/** @type {import('./engine.js').Quality[]} */ let qualities = $state([]);
	/** @type {import('./engine.js').AudioOption[]} */ let audioTracks = $state([]);
	let activeQuality = $state('');
	let captionIndex = $state(-1);
	let translateTo = $state('');
	/** @type {TextTrack | null} */ let textTrack = $state(null);

	// UI state
	let controlsVisible = $state(true);
	let settingsOpen = $state(false);
	let statsOpen = $state(false);
	let fullscreen = $state(false);
	let scrubbing = $state(false);
	/** @type {{ x: number, y: number } | null} */ let contextMenu = $state(null);
	/** @type {{ icon: import('#lib/components/ui/icons.js').IconName, text?: string, key: number } | null} */ let flash = $state(null);
	/** @type {number | null} */ let sleepAt = $state(null);
	let sleepAtEnd = $state(false);

	// Live streams
	let liveStart = $state(0);
	let liveEnd = $state(0);
	let atLiveEdge = $state(true);

	// SponsorBlock
	/** @type {import('#lib/api.js').Segment[]} */ let segments = $state([]);
	/** @type {Set<string>} */ let handled = new Set();
	/** @type {import('#lib/api.js').Segment | null} */ let manualSkip = $state(null);
	let mutedBySegment = false;

	const shownSegments = $derived(visibleSegments(segments));
	const poi = $derived(highlight(segments));
	const chapters = $derived(video?.chapters ?? []);
	const currentChapter = $derived(chapters.findLast((c) => c.start <= time));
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

	// ---------------------------------------------------------------- loading

	let loadedId = '';
	$effect(() => {
		const v = video;
		if (!v || !media || v.id === loadedId) return;
		loadedId = v.id;
		load(v, startAt || resumePosition(v.id));
	});

	// One-minute wall recovery: on a media 403, reload once with a fresh
	// playback identity from where we are, instead of failing.
	let wallRetries = 0;
	const sabrFailed = new Set();
	let sabrActive = false;

	/** @param {import('#lib/api.js').VideoDetails} v @param {Error & { status?: number }} e */
	function onPlaybackError(v, e) {
		if (sabrActive && v.id === video?.id && !sabrFailed.has(v.id)) {
			sabrFailed.add(v.id);
			load(v, media?.currentTime ?? 0);
			return;
		}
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
		segments = [];
		handled = new Set();
		manualSkip = null;
		qualities = [];
		setCaption(-1);
		if (v.unplayable) {
			error = v.unplayable.reason;
			waiting = false;
			starting = false;
			return;
		}
		engine ??= new Engine(/** @type {HTMLVideoElement} */ (media));
		startBridge();
		await bridgeSettled();
		if (!auth.loaded) await refreshAuth();
		if (v.id !== video?.id) return;
		const viaBrowser = !sabrFailed.has(v.id) && auth.state.method === 'extension';
		const useSabr = !v.hls && viaBrowser;
		sabrActive = viaBrowser;
		try {
			const live = v.hls && viaBrowser ? await import('./sabr/session.js').then((s) => s.liveManifest(v.id)) : v.hls;
			await engine.load(live ?? (fresh ? `${v.dash}?fresh=1` : v.dash), {
				live: !!v.hls,
				liveDirect: !!v.hls && viaBrowser,
				sabr: useSabr ? v.id : undefined,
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
			restoreCaptions(v);
			media?.play().then(
				() => (starting = false),
				() => ((paused = true), (starting = false))
			);
		} catch (e) {
			if (viaBrowser && v.id === video?.id) {
				sabrFailed.add(v.id);
				console.warn('SABR playback failed, using the server path', e);
				return load(v, start, fresh);
			}
			error = /** @type {Error} */ (e).message || m.playback_error();
			starting = false;
		}
		if (v.live) return updateMediaSession(v);
		api(`/sponsorblock/${v.id}`).then((/** @type {any} */ s) => v.id === video?.id && (segments = s)).catch(() => {});
		updateMediaSession(v);
	}

	$effect(() => {
		if (auth.state.method !== 'extension') return;
		untrack(() => {
			if (error && video && !video.unplayable && !sabrFailed.has(video.id)) load(video, media?.currentTime ?? 0);
		});
	});

	onDestroy(() => engine?.destroy());

	// -------------------------------------------------------------- captions

	/** Turn subtitles back on in the user's language if they had them on. @param {import('#lib/api.js').VideoDetails} v */
	function restoreCaptions(v) {
		if (!settings.captions.enabled || !v.captions.length) return;
		const want = settings.captions.lang || getLocale();
		const exact = v.captions.findIndex((c) => c.lang === want && !c.auto);
		const any = v.captions.findIndex((c) => c.lang.split('-')[0] === want.split('-')[0]);
		setCaption(exact >= 0 ? exact : any >= 0 ? any : 0);
	}

	/** @param {number} index @param {string} [tlang] */
	function setCaption(index, tlang = '') {
		media?.querySelectorAll('track').forEach((t) => t.remove());
		textTrack = null;
		captionIndex = index;
		translateTo = tlang;
		const c = video?.captions[index];
		if (!c || !media) return;
		const el = document.createElement('track');
		el.kind = 'subtitles';
		el.srclang = tlang || c.lang;
		el.src = c.url + (tlang ? `&tlang=${tlang}` : '');
		el.default = true;
		media.appendChild(el);
		el.track.mode = 'hidden';
		textTrack = el.track;
	}

	/** @param {number} index @param {string} [tlang] */
	function chooseCaption(index, tlang) {
		setCaption(index, tlang);
		settings.captions.enabled = index >= 0;
		if (index >= 0) settings.captions.lang = tlang || video?.captions[index]?.lang || '';
	}

	function toggleCaptions() {
		if (!video?.captions.length) return;
		if (captionIndex >= 0) chooseCaption(-1);
		else {
			settings.captions.enabled = true;
			restoreCaptions(video);
		}
		showFlash('captions', captionIndex >= 0 ? m.subtitles_on() : m.subtitles_off());
	}

	// --------------------------------------------------------------- playback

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
		media.currentTime = Math.min(Math.max(t, 0), duration || t);
		ended = false;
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

	// External seek requests (chapters, timestamps in description/comments).
	$effect(() => {
		if (playback.seekRequest != null && media) {
			seek(playback.seekRequest);
			media.play();
			playback.seekRequest = null;
		}
	});

	// Mirror for other components.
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

	// ------------------------------------------------------------ time update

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

		// SponsorBlock
		const hit = segmentAt(segments, time, handled);
		manualSkip = hit?.action === 'manual' ? hit.segment : null;
		if (hit?.action === 'skip') {
			handled.add(hit.segment.uuid);
			const from = time;
			seek(hit.segment.end);
			toast(m.sponsor_skipped({ category: categoryName(hit.segment.category) }), {
				label: m.undo(),
				run: () => seek(from - 0.5)
			});
		}
		const inMute = hit?.action === 'mute';
		if (inMute !== mutedBySegment) {
			mutedBySegment = inMute;
			media.muted = inMute || settings.muted;
		}

		// History / resume every 5 s.
		if (Math.abs(time - lastSaved) > 5) {
			lastSaved = time;
			recordProgress(asItem(video), time, duration);
		}

		if (sleepAt && Date.now() >= sleepAt) {
			media.pause();
			sleepAt = null;
			toast(m.sleep_timer_paused());
		}
		if ('mediaSession' in navigator && duration) {
			if (duration > 0 && Number.isFinite(duration)) navigator.mediaSession.setPositionState?.({ duration, position: Math.min(Math.max(time, 0), duration), playbackRate: speed || 1 });
		}
	}

	/** @param {import('#lib/api.js').VideoDetails} v @returns {import('#lib/api.js').Video} */
	function asItem(v) {
		return {
			type: 'video',
			id: v.id,
			title: v.title,
			author: v.author,
			authorId: v.authorId,
			thumbnail: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
			duration: clock(v.lengthSeconds),
			views: '',
			published: v.relativeDate,
			live: v.live
		};
	}

	/** @param {string} c */
	function categoryName(c) {
		/** @type {Record<string, () => string>} */
		const names = {
			sponsor: m.sb_sponsor,
			selfpromo: m.sb_selfpromo,
			interaction: m.sb_interaction,
			intro: m.sb_intro,
			outro: m.sb_outro,
			preview: m.sb_preview,
			music_offtopic: m.sb_music_offtopic,
			filler: m.sb_filler,
			poi_highlight: m.sb_poi_highlight
		};
		return names[c]?.() ?? c;
	}

	// --------------------------------------------------------------- ending

	function onended() {
		ended = true;
		if (sleepAtEnd) {
			sleepAtEnd = false;
			return;
		}
		const n = upNext();
		if (!n) return;
		if (playback.queue.length || n.list) playNext();
	}

	function playNext() {
		const n = upNext();
		if (!n) return;
		if (playback.queue[0]?.id === n.id) playback.queue.shift();
		goto(n.list ? `/watch?v=${n.id}&list=${n.list}&index=${(n.index ?? 0) + 1}` : `/watch?v=${n.id}`);
	}

	function playPrevious() {
		if (time > 3 || !playback.playlist) return seek(0);
		const i = Math.max(0, playback.playlist.index - 1);
		goto(`/watch?v=${playback.playlist.videos[i].id}&list=${playback.playlist.id}&index=${i + 1}`);
	}

	/** @param {number | null} minutes  -1 = end of video */
	function setSleep(minutes) {
		sleepAtEnd = minutes === -1;
		sleepAt = minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null;
		if (minutes) toast(m.sleep_timer_set());
	}

	// ----------------------------------------------------------- view modes

	async function toggleFullscreen() {
		if (document.fullscreenElement) await document.exitFullscreen();
		else await root?.requestFullscreen();
	}

	async function togglePip() {
		if (!media) return;
		if (document.pictureInPictureElement) await document.exitPictureInPicture();
		else await media.requestPictureInPicture().catch(() => {});
	}

	// ------------------------------------------------------- controls & input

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
			// Double tap / click: seek on the sides (touch), fullscreen otherwise.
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
		if (!video || e.ctrlKey || e.metaKey || e.altKey) return;
		const t = /** @type {HTMLElement} */ (e.target);
		if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
		const k = e.key;
		/** @type {Record<string, () => void>} */
		const actions = {
			k: togglePlay,
			' ': togglePlay,
			j: () => seekBy(-10),
			l: () => seekBy(10),
			ArrowLeft: () => seekBy(-5),
			ArrowRight: () => seekBy(5),
			ArrowUp: () => changeVolume(0.05),
			ArrowDown: () => changeVolume(-0.05),
			m: () => ((settings.muted = !settings.muted), showFlash(settings.muted ? 'volumeOff' : 'volumeUp')),
			f: toggleFullscreen,
			t: () => (playback.theater = !playback.theater),
			c: toggleCaptions,
			'+': () => (settings.captions.size = Math.min(settings.captions.size + 0.25, 3)),
			'-': () => (settings.captions.size = Math.max(settings.captions.size - 0.25, 0.5)),
			'>': () => (setSpeed(speed + 0.25), showFlash('speed', `${speed}x`)),
			'<': () => (setSpeed(speed - 0.25), showFlash('speed', `${speed}x`)),
			',': () => paused && seek(time - 1 / 30),
			'.': () => paused && seek(time + 1 / 30),
			Home: () => seek(0),
			End: () => seek(duration),
			N: playNext,
			P: playPrevious,
			'?': () => (ui.shortcutsOpen = true)
		};
		if (/^[0-9]$/.test(k) && duration) return void (e.preventDefault(), seek((Number(k) / 10) * duration));
		// Exact key first (Shift+N, <, ?), then case-insensitive letters.
		const action = actions[k] ?? (k.length === 1 ? actions[k.toLowerCase()] : undefined);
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

	// --------------------------------------------------------- media session

	/** @param {import('#lib/api.js').VideoDetails} v */
	function updateMediaSession(v) {
		if (!('mediaSession' in navigator)) return;
		navigator.mediaSession.metadata = new MediaMetadata({
			title: v.title,
			artist: v.author,
			artwork: [{ src: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }]
		});
		navigator.mediaSession.setActionHandler('play', () => media?.play());
		navigator.mediaSession.setActionHandler('pause', () => media?.pause());
		navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-10));
		navigator.mediaSession.setActionHandler('seekforward', () => seekBy(10));
		navigator.mediaSession.setActionHandler('seekto', (d) => d.seekTime != null && seek(d.seekTime));
		navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
		navigator.mediaSession.setActionHandler('previoustrack', () => playPrevious());
	}

	async function copyUrl(/** @type {boolean} */ atTime) {
		if (!video) return;
		const url = `${location.origin}/watch?v=${video.id}${atTime ? `&t=${Math.floor(time)}` : ''}`;
		await navigator.clipboard.writeText(url);
		toast(m.toast_link_copied());
	}

	const showControls = $derived(controlsVisible || paused || !!error);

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
				'group/player relative aspect-video w-full overflow-hidden bg-black text-white select-none',
				!playback.theater && !fullscreen && 'sm:rounded-xl',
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
			<!-- svelte-ignore a11y_media_has_caption (captions are rendered by CaptionsOverlay) -->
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

			<!-- Click surface -->
			<div class="absolute inset-0" role="presentation" onpointerup={onsurface}></div>

			<!-- Above the click surface, so its lyrics, Credits tab and scrolling work. -->
			{#if video.music && media}
				<MusicStage videoId={video.id} {media} compact={playerWidth < 640} onseek={seek} onbackground={onsurface} />
			{/if}

			<CaptionsOverlay track={textTrack} raised={showControls} {playerHeight} />

			{#if waiting && (!paused || starting) && !error}
				<div class="pointer-events-none absolute inset-0 flex items-center justify-center"><Spinner size={56} /></div>
			{/if}

			{#if flash}
				{#key flash.key}
					<div class="animate-pop pointer-events-none absolute top-1/2 left-1/2 flex size-16 flex-col items-center justify-center rounded-full bg-black/60">
						<Icon name={flash.icon} size={flash.text ? 24 : 36} />
						{#if flash.text}<span class="text-xs font-medium">{flash.text}</span>{/if}
					</div>
				{/key}
			{/if}

			{#if error}
				<div class="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/85 text-white">
					<Unavailable
						compact
						kind={video.unplayable?.kind ?? 'other'}
						reason={error}
						videoId={video.id}
						channelId={video.authorId}
						onretry={video.unplayable ? undefined : () => video && load(video, time)}
					/>
				</div>
			{/if}

			{#if statsOpen}
				<StatsPanel {engine} videoId={video.id} {media} onclose={() => (statsOpen = false)} />
			{/if}

			<!-- SponsorBlock: manual skip / highlight buttons -->
			{#if manualSkip}
				<button
					type="button"
					class="animate-fade-in absolute end-3 bottom-20 flex items-center gap-2 rounded-lg bg-black/80 px-4 py-2.5 text-sm font-medium hover:bg-black"
					onclick={() => manualSkip && (handled.add(manualSkip.uuid), seek(manualSkip.end), (manualSkip = null))}
				>
					{m.skip_segment({ category: categoryName(manualSkip.category) })}<Icon name="skip" size={20} />
				</button>
			{:else if poi && time < poi.start - 2 && time < 30}
				<button type="button" class="animate-fade-in absolute end-3 bottom-20 flex items-center gap-2 rounded-lg bg-black/80 px-4 py-2.5 text-sm font-medium hover:bg-black" onclick={() => poi && seek(poi.start)}>
					<Icon name="star" size={20} />{m.jump_to_highlight()}
				</button>
			{/if}


			<!-- Settings popup -->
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
						{captionIndex}
						{translateTo}
						translations={video.translationLanguages}
						oncaptions={chooseCaption}
						{audioTracks}
						onaudio={(id) => (engine?.setAudioTrack(id), (audioTracks = engine?.audioTracks() ?? []))}
						{sleepAt}
						onsleep={setSleep}
						bind:loop
						music={video.music}
					/>
				</div>
			{/if}

			<!-- Right-click menu -->
			{#if contextMenu}
				<div class="absolute z-40 w-64 rounded-xl bg-black/90 py-2 text-sm backdrop-blur" style:left="{Math.min(contextMenu.x, (root?.clientWidth ?? 300) - 260)}px" style:top="{Math.min(contextMenu.y, (root?.clientHeight ?? 300) - 220)}px">
					{#each contextItems as item (item.label)}
						<button type="button" class="flex w-full items-center gap-4 px-4 py-2 text-start hover:bg-white/10" onclick={() => ((contextMenu = null), item.run())}>
							<Icon name={item.icon} size={20} /><span class="flex-1">{item.label}</span>
							{#if item.checked}<Icon name="check" size={20} />{/if}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Bottom controls -->
			<div
				class={[
					'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pt-10 transition-opacity duration-200',
					showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
				]}
			>
				{#if video.live}
					<ProgressBar
						duration={Math.max(liveEnd - liveStart, 1)}
						time={atLiveEdge ? liveEnd - liveStart : time - liveStart}
						buffered={buffered - liveStart}
						chapters={[]}
						segments={[]}
						storyboard={null}
						onseek={(t) => seek(liveStart + t)}
						onscrubbing={(s) => (scrubbing = s)}
					/>
				{:else}
					<ProgressBar
						{duration}
						{time}
						{buffered}
						{chapters}
						segments={shownSegments}
						storyboard={video.music ? null : video.storyboard}
						onseek={seek}
						onscrubbing={(s) => (scrubbing = s)}
					/>
				{/if}
				<div class="flex h-12 items-center gap-1">
					{#if playback.playlist}
						<IconButton icon="previous" label={m.previous() + ' (Shift+P)'} onclick={playPrevious} />
					{/if}
					<IconButton icon={paused ? (ended ? 'replay' : 'play') : 'pause'} label={(paused ? m.play() : m.pause()) + ' (k)'} onclick={togglePlay} />
					{#if next}
						<IconButton icon="next" label={m.next() + ' (Shift+N)'} onclick={playNext} />
					{/if}
					<VolumeControl bind:volume={settings.volume} bind:muted={settings.muted} />
					{#if video.live}
						<button type="button" class="flex items-center gap-2 px-2 text-[13px] font-medium" title={m.go_live()} onclick={() => engine?.goLive()}>
							<span class={['size-2 rounded-full', atLiveEdge ? 'bg-accent' : 'bg-white/50']}></span>{m.live_badge()}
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
							<IconButton icon="captions" label={m.subtitles() + ' (c)'} onclick={toggleCaptions} class={captionIndex >= 0 ? 'after:bg-accent relative after:absolute after:inset-x-2.5 after:bottom-1.5 after:h-0.5 after:rounded' : ''} />
						{/if}
					<IconButton icon="settings" label={m.settings()} onclick={() => (settingsOpen = !settingsOpen)} class={settingsOpen ? 'rotate-30' : ''} />
					{#if !fullscreen}
						<IconButton icon="theater" label={(playback.theater ? m.default_view() : m.theater_mode()) + ' (t)'} onclick={() => (playback.theater = !playback.theater)} />
					{/if}
					<IconButton icon={fullscreen ? 'fullscreenExit' : 'fullscreen'} label={(fullscreen ? m.exit_fullscreen() : m.fullscreen()) + ' (f)'} onclick={toggleFullscreen} />
				</div>
			</div>
		</div>
	</div>
{/if}
