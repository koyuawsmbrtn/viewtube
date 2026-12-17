// Streaming engine: shaka-player (DASH over Media Source Extensions) without
// its UI. The player UI is ours; this module just exposes what it needs.

/**
 * @typedef {{ height: number, label: string, fps: number }} Quality
 * @typedef {{ id: string, label: string, language: string, active: boolean }} AudioOption
 */

/** @type {Promise<any> | null} */
let shakaModule = null;
function loadShaka() {
	shakaModule ??= import('shaka-player').then((mod) => {
		const shaka = /** @type {any} */ (mod).default ?? mod;
		shaka.polyfill.installAll();
		return shaka;
	});
	return shakaModule;
}

export class Engine {
	/** @type {any} */ #player = null;
	/** @type {HTMLVideoElement} */ #video;

	/** @param {HTMLVideoElement} video */
	constructor(video) {
		this.#video = video;
	}

	/** @type {((e: Error & { status?: number }) => void) | undefined} */
	#onerror;
	/** @type {{ dispose: () => void } | null} */
	#sabr = null;
	/** @type {any} */
	#liveFilter = null;

	/**
	 * @param {string} manifestUrl
	 * @param {{ start?: number, live?: boolean, liveDirect?: boolean, sabr?: string, maxHeight?: number | 'auto', onerror?: (e: Error & { status?: number }) => void, onadaptation?: () => void }} opts
	 */
	async load(manifestUrl, opts = {}) {
		this.#onerror = opts.onerror;
		const shaka = await loadShaka();
		if (!shaka.Player.isBrowserSupported()) throw new Error('This browser does not support Media Source Extensions.');
		if (!this.#player) {
			this.#player = new shaka.Player();
			await this.#player.attach(this.#video);
			this.#player.configure({
				preferredDecodingAttributes: ['smooth', 'powerEfficient'],
				streaming: { bufferingGoal: 60, rebufferingGoal: 2, bufferBehind: 30, retryParameters: { maxAttempts: 4 } },
				abr: { enabled: true, defaultBandwidthEstimate: 5_000_000 }
			});
			this.#player.addEventListener('error', (/** @type {any} */ e) => this.#onerror?.(explain(e.detail)));
			this.#player.addEventListener('adaptation', () => opts.onadaptation?.());
			this.#player.addEventListener('variantchanged', () => opts.onadaptation?.());
		}
		this.#sabr?.dispose();
		this.#sabr = null;
		if (this.#liveFilter) this.#player.getNetworkingEngine()?.unregisterResponseFilter(this.#liveFilter);
		this.#liveFilter = null;
		if (opts.liveDirect) {
			const { liveFilter } = await import('./sabr/session.js');
			this.#liveFilter = liveFilter(shaka);
			this.#player.getNetworkingEngine()?.registerResponseFilter(this.#liveFilter);
		}
		if (opts.sabr) {
			const { sabrSession } = await import('./sabr/session.js');
			const session = await sabrSession(shaka, this.#player, opts.sabr);
			this.#sabr = session.adapter;
			manifestUrl = session.manifest;
		}
		try {
			if (opts.live) await this.#player.load(manifestUrl, null, 'application/x-mpegurl');
			else await this.#player.load(manifestUrl, opts.start || 0, 'application/dash+xml');
		} catch (e) {
			throw explain(e);
		}
		this.#preferOriginalAudio();
		if (opts.maxHeight && opts.maxHeight !== 'auto') this.setQuality(opts.maxHeight);
	}

	/** Distinct resolutions, best first. @returns {Quality[]} */
	qualities() {
		if (!this.#player) return [];
		/** @type {Map<number, Quality>} */
		const byHeight = new Map();
		for (const t of this.#player.getVariantTracks()) {
			if (!t.height) continue;
			const fps = Math.round(t.frameRate ?? 30);
			if (!byHeight.has(t.height)) byHeight.set(t.height, { height: t.height, fps, label: `${t.height}p${fps > 30 ? fps : ''}` });
		}
		return [...byHeight.values()].sort((a, b) => b.height - a.height);
	}

	/** @param {number | 'auto'} height */
	setQuality(height) {
		if (!this.#player) return;
		if (height === 'auto') {
			this.#player.configure({ abr: { enabled: true } });
			return;
		}
		this.#player.configure({ abr: { enabled: false } });
		const tracks = this.#player.getVariantTracks();
		const audio = tracks.find((/** @type {any} */ t) => t.active)?.audioId;
		// Highest bitrate at this height, keeping the current audio track.
		const pick = tracks
			.filter((/** @type {any} */ t) => t.height === height && (audio == null || t.audioId === audio))
			.sort((/** @type {any} */ a, /** @type {any} */ b) => b.bandwidth - a.bandwidth)[0];
		if (pick) this.#player.selectVariantTrack(pick, true);
	}

	/** Lowest video rendition, used by the music player (only audio matters). */
	preferLowestVideo() {
		const q = this.qualities();
		if (q.length) this.setQuality(q[q.length - 1].height);
	}

	/** Current resolution, e.g. "1080p60". */
	activeQuality() {
		const t = this.#player?.getVariantTracks().find((/** @type {any} */ t) => t.active);
		return t?.height ? `${t.height}p${Math.round(t.frameRate ?? 30) > 30 ? Math.round(t.frameRate) : ''}` : '';
	}

	/** Dubbed / original / descriptive audio tracks. @returns {AudioOption[]} */
	audioTracks() {
		if (!this.#player) return [];
		return this.#player.getAudioTracks().map((/** @type {any} */ t, /** @type {number} */ i) => ({
			id: String(t.id ?? i),
			label: t.label || t.language || 'Default',
			language: t.language,
			active: t.active
		}));
	}

	/** Start on the original audio (DASH role "main"), not a dub. */
	#preferOriginalAudio() {
		const tracks = this.#player?.getAudioTracks() ?? [];
		if (tracks.length < 2) return;
		const original = tracks.find((/** @type {any} */ t) => t.roles?.includes('main'));
		if (original && !original.active) this.#player.selectAudioTrack(original);
	}

	/** @param {string} id */
	setAudioTrack(id) {
		const tracks = this.#player?.getAudioTracks() ?? [];
		const t = tracks.find((/** @type {any} */ t, /** @type {number} */ i) => String(t.id ?? i) === id);
		if (t) this.#player.selectAudioTrack(t);
	}

	/** Numbers for "Stats for nerds". */
	stats() {
		const s = this.#player?.getStats();
		const active = this.#player?.getVariantTracks().find((/** @type {any} */ t) => t.active);
		return s
			? {
					resolution: `${s.width}×${s.height}`,
					codecs: active ? `${active.videoCodec ?? ''} / ${active.audioCodec ?? ''}` : s.currentCodecs,
					bandwidth: s.estimatedBandwidth,
					streamBandwidth: s.streamBandwidth,
					droppedFrames: s.droppedFrames,
					decodedFrames: s.decodedFrames,
					bufferHealth: this.bufferAhead()
				}
			: null;
	}

	/** DVR window of a live stream, in media time. */
	seekRange() {
		return this.#player?.seekRange() ?? { start: 0, end: 0 };
	}

	/** Whether playback is (within a few seconds of) the live edge. */
	atLiveEdge() {
		const { end } = this.seekRange();
		return end - this.#video.currentTime < 12;
	}

	goLive() {
		this.#video.currentTime = this.seekRange().end;
	}

	bufferAhead() {
		const v = this.#video;
		for (let i = 0; i < v.buffered.length; i++) {
			if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) return v.buffered.end(i) - v.currentTime;
		}
		return 0;
	}

	async destroy() {
		this.#sabr?.dispose();
		this.#sabr = null;
		await this.#player?.destroy();
		this.#player = null;
	}
}

/**
 * A shaka error as a readable Error. HTTP failures (1001) carry the status
 * and our server's JSON answer, whose message is YouTube's own reason.
 * @param {any} e
 * @returns {Error & { status?: number }}
 */
function explain(e) {
	const status = e?.code === 1001 ? Number(e.data?.[1]) || 0 : 0;
	let message = '';
	if (status) {
		try {
			const body = e.data?.[2];
			message = JSON.parse(typeof body === 'string' ? body : new TextDecoder().decode(body))?.message ?? '';
		} catch {}
	}
	return Object.assign(new Error(message || `Playback error ${e?.code ?? ''}`.trim()), { status });
}
