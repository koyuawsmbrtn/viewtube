import { api } from '#lib/api.js';
import { m } from '#lib/paraglide/messages.js';
import { settings } from '#lib/state/settings.svelte.js';
import { toast } from '#lib/state/toasts.svelte.js';
import { visibleSegments, segmentAt, highlight, categoryName } from './sponsorblock.js';

export class Segments {
	/** @type {import('#lib/api.js').Segment[]} */
	list = $state([]);
	/** @type {import('#lib/api.js').Segment | null} */
	manualSkip = $state(null);
	shown = $derived(visibleSegments(this.list));
	poi = $derived(highlight(this.list));
	/** @type {Set<string>} */
	handled = new Set();
	muted = false;

	reset() {
		this.list = [];
		this.handled = new Set();
		this.manualSkip = null;
	}

	/** @param {string} videoId @param {() => boolean} stillCurrent */
	load(videoId, stillCurrent) {
		api(`/sponsorblock/${videoId}`)
			.then((/** @type {any} */ s) => stillCurrent() && (this.list = s))
			.catch(() => {});
	}

	/**
	 * @param {number} time
	 * @param {HTMLVideoElement} media
	 * @param {(t: number) => void} seek
	 */
	tick(time, media, seek) {
		const hit = segmentAt(this.list, time, this.handled);
		this.manualSkip = hit?.action === 'manual' ? hit.segment : null;
		if (hit?.action === 'skip') {
			this.handled.add(hit.segment.uuid);
			seek(hit.segment.end);
			toast(m.sponsor_skipped({ category: categoryName(hit.segment.category) }), { label: m.undo(), run: () => seek(time - 0.5) });
		}
		const inMute = hit?.action === 'mute';
		if (inMute !== this.muted) {
			this.muted = inMute;
			media.muted = inMute || settings.muted;
		}
	}

	/** @param {import('#lib/api.js').Segment} segment @param {(t: number) => void} seek */
	skip(segment, seek) {
		this.handled.add(segment.uuid);
		seek(segment.end);
		this.manualSkip = null;
	}
}
