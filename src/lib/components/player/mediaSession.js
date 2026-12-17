/**
 * @param {import('#lib/api.js').VideoDetails} v
 * @param {{ play: () => void, pause: () => void, seekBy: (d: number) => void, seek: (t: number) => void, next: () => void, previous: () => void }} on
 */
export function updateMediaSession(v, on) {
	if (!('mediaSession' in navigator)) return;
	navigator.mediaSession.metadata = new MediaMetadata({
		title: v.title,
		artist: v.author,
		artwork: [{ src: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }]
	});
	navigator.mediaSession.setActionHandler('play', on.play);
	navigator.mediaSession.setActionHandler('pause', on.pause);
	navigator.mediaSession.setActionHandler('seekbackward', () => on.seekBy(-10));
	navigator.mediaSession.setActionHandler('seekforward', () => on.seekBy(10));
	navigator.mediaSession.setActionHandler('seekto', (d) => d.seekTime != null && on.seek(d.seekTime));
	navigator.mediaSession.setActionHandler('nexttrack', on.next);
	navigator.mediaSession.setActionHandler('previoustrack', on.previous);
}

/** @param {number} time @param {number} duration @param {number} speed */
export function updatePosition(time, duration, speed) {
	if (!('mediaSession' in navigator) || !(duration > 0) || !Number.isFinite(duration)) return;
	navigator.mediaSession.setPositionState?.({ duration, position: Math.min(Math.max(time, 0), duration), playbackRate: speed || 1 });
}
