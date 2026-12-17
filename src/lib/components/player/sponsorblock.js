import { m } from '#lib/paraglide/messages.js';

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

/** @param {string} c */
export function categoryName(c) {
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
