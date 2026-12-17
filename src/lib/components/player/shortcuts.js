/**
 * @typedef {{
 *   togglePlay: () => void, seekBy: (d: number) => void, seek: (t: number) => void, changeVolume: (d: number) => void,
 *   toggleMute: () => void, toggleFullscreen: () => void, toggleTheater: () => void, toggleCaptions: () => void,
 *   captionSize: (d: number) => void, changeSpeed: (d: number) => void, frame: (d: number) => void,
 *   next: () => void, previous: () => void, help: () => void, duration: () => number
 * }} ShortcutActions
 */

/**
 * @param {KeyboardEvent} e
 * @param {ShortcutActions} a
 * @returns {(() => void) | null}
 */
export function shortcutFor(e, a) {
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const t = /** @type {HTMLElement} */ (e.target);
	if (t.closest?.('input, textarea, select, [contenteditable="true"]')) return null;
	const k = e.key;
	if (/^[0-9]$/.test(k) && a.duration()) return () => a.seek((Number(k) / 10) * a.duration());
	/** @type {Record<string, () => void>} */
	const map = {
		k: a.togglePlay,
		' ': a.togglePlay,
		j: () => a.seekBy(-10),
		l: () => a.seekBy(10),
		ArrowLeft: () => a.seekBy(-5),
		ArrowRight: () => a.seekBy(5),
		ArrowUp: () => a.changeVolume(0.05),
		ArrowDown: () => a.changeVolume(-0.05),
		m: a.toggleMute,
		f: a.toggleFullscreen,
		t: a.toggleTheater,
		c: a.toggleCaptions,
		'+': () => a.captionSize(0.25),
		'-': () => a.captionSize(-0.25),
		'>': () => a.changeSpeed(0.25),
		'<': () => a.changeSpeed(-0.25),
		',': () => a.frame(-1),
		'.': () => a.frame(1),
		Home: () => a.seek(0),
		End: () => a.seek(a.duration()),
		N: a.next,
		P: a.previous,
		'?': a.help
	};
	return map[k] ?? (k.length === 1 ? map[k.toLowerCase()] : undefined) ?? null;
}
