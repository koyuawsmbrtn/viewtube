// Decides what happens when playback enters a SponsorBlock segment.
import { settings } from '#lib/state/settings.svelte.js';

/** @typedef {import('#lib/api.js').Segment} Segment */

/** Segments drawn on the progress bar (everything not turned off). @param {Segment[]} segments */
export function visibleSegments(segments) {
	if (!settings.sponsorBlock.enabled) return [];
	return segments.filter((s) => (settings.sponsorBlock.categories[s.category] ?? 'off') !== 'off');
}

/**
 * The segment at `time` that wants an action, if any.
 * @param {Segment[]} segments
 * @param {number} time
 * @param {Set<string>} handled UUIDs already skipped / dismissed in this view
 * @returns {{ segment: Segment, action: 'skip' | 'manual' | 'mute' } | null}
 */
export function segmentAt(segments, time, handled) {
	if (!settings.sponsorBlock.enabled) return null;
	for (const segment of segments) {
		if (segment.action === 'poi' || handled.has(segment.uuid)) continue;
		if (time < segment.start || time >= segment.end - 0.3) continue;
		const pref = settings.sponsorBlock.categories[segment.category] ?? 'off';
		if (segment.action === 'mute' && pref !== 'off' && pref !== 'show') return { segment, action: 'mute' };
		if (pref === 'skip') return { segment, action: 'skip' };
		if (pref === 'manual') return { segment, action: 'manual' };
	}
	return null;
}

/** The "highlight" (point of interest) to offer a jump to. @param {Segment[]} segments */
export function highlight(segments) {
	if (!settings.sponsorBlock.enabled || settings.sponsorBlock.categories.poi_highlight === 'off') return null;
	return segments.find((s) => s.action === 'poi') ?? null;
}
