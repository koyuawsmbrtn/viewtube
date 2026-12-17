import { getLocale } from '#lib/paraglide/runtime.js';
import { settings } from '#lib/state/settings.svelte.js';

export class Captions {
	index = $state(-1);
	translateTo = $state('');
	/** @type {TextTrack | null} */
	track = $state.raw(null);

	/**
	 * @param {() => HTMLVideoElement | undefined} media
	 * @param {() => import('#lib/api.js').VideoDetails | null} video
	 */
	constructor(media, video) {
		this.media = media;
		this.video = video;
	}

	/** @param {number} index @param {string} [tlang] */
	set(index, tlang = '') {
		const media = this.media();
		media?.querySelectorAll('track').forEach((t) => t.remove());
		this.track = null;
		this.index = index;
		this.translateTo = tlang;
		const c = this.video()?.captions[index];
		if (!c || !media) return;
		const el = document.createElement('track');
		el.kind = 'subtitles';
		el.srclang = tlang || c.lang;
		el.src = c.url + (tlang ? `&tlang=${tlang}` : '');
		el.default = true;
		media.appendChild(el);
		el.track.mode = 'hidden';
		this.track = el.track;
	}

	/** @param {import('#lib/api.js').VideoDetails} v */
	restore(v) {
		if (!settings.captions.enabled || !v.captions.length) return;
		const want = settings.captions.lang || getLocale();
		const exact = v.captions.findIndex((c) => c.lang === want && !c.auto);
		const any = v.captions.findIndex((c) => c.lang.split('-')[0] === want.split('-')[0]);
		this.set(exact >= 0 ? exact : any >= 0 ? any : 0);
	}

	/** @param {number} index @param {string} [tlang] */
	choose(index, tlang) {
		this.set(index, tlang);
		settings.captions.enabled = index >= 0;
		if (index >= 0) settings.captions.lang = tlang || this.video()?.captions[index]?.lang || '';
	}

	toggle() {
		const v = this.video();
		if (!v?.captions.length) return false;
		if (this.index >= 0) this.choose(-1);
		else {
			settings.captions.enabled = true;
			this.restore(v);
		}
		return this.index >= 0;
	}
}
