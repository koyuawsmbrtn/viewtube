import { persisted } from './persisted.svelte.js';

/** What to do when playback reaches a SponsorBlock segment of a category. */
/** @typedef {'skip' | 'manual' | 'show' | 'off'} SegmentAction */

export const SEGMENT_CATEGORIES = /** @type {const} */ ([
	'sponsor',
	'selfpromo',
	'interaction',
	'intro',
	'outro',
	'preview',
	'music_offtopic',
	'filler',
	'poi_highlight'
]);

/** Colours SponsorBlock uses for each category on the progress bar. */
export const SEGMENT_COLORS = /** @type {Record<string, string>} */ ({
	sponsor: '#00d400',
	selfpromo: '#ffff00',
	interaction: '#cc00ff',
	intro: '#00ffff',
	outro: '#0202ed',
	preview: '#008fd6',
	music_offtopic: '#ff9900',
	filler: '#7300ff',
	poi_highlight: '#ff1684'
});

export const settings = persisted('vt-settings', {
	/** @type {'system' | 'dark' | 'light'} */
	theme: 'system',
	showDislikes: true,
	resumePlayback: true,
	saveHistory: true,
	/** @type {'auto' | number} preferred max height */
	quality: /** @type {'auto' | number} */ ('auto'),
	speed: 1,
	volume: 1,
	muted: false,
	captions: { enabled: false, lang: '', size: 1, background: 0.75 },
	sponsorBlock: {
		enabled: true,
		/** @type {Record<string, SegmentAction>} */
		categories: {
			sponsor: 'skip',
			selfpromo: 'skip',
			interaction: 'skip',
			intro: 'manual',
			outro: 'manual',
			preview: 'show',
			music_offtopic: 'skip',
			filler: 'show',
			poi_highlight: 'show'
		}
	}
});
