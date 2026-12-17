import { settings } from '#lib/state/settings.svelte.js';

/** @typedef {import('#lib/api.js').Segment} Segment */

/** @param {Segment[]} segments */
export function visibleSegments(segments) {
	if (!settings.sponsorBlock.enabled) return [];
	return segments.filter((s) => (settings.sponsorBlock.categories[s.category] ?? 'off') !== 'off');
}

/**
 * @param {Segment[]} segments
 * @param {number} time
 * @param {Set<string>} handled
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

/** @param {Segment[]} segments */
export function highlight(segments) {
	if (!settings.sponsorBlock.enabled || settings.sponsorBlock.categories.poi_highlight === 'off') return null;
	return segments.find((s) => s.action === 'poi') ?? null;
}
