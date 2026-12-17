// Playback state shared by the watch page, the player and the side panels.

/** @typedef {import('#lib/api.js').Video} Video */

export const playback = $state({
	/** @type {import('#lib/api.js').VideoDetails | null} */
	video: null,
	theater: false,
	/** Videos to play after the current one ("Add to queue"). */
	/** @type {Video[]} */
	queue: [],
	/** Playlist context from ?list= on the watch page. */
	/** @type {{ id: string, title: string, author: string, videos: Video[], index: number, loop: boolean, shuffle: boolean } | null} */
	playlist: null,
	/** Seconds; set to make the player seek (chapters, timestamps in comments). */
	/** @type {number | null} */
	seekRequest: null,
	/** Mirrors the <video> so other components can show it (e.g. chapter highlight). */
	currentTime: 0,
	paused: true
});

/** @param {number} seconds */
export function seekTo(seconds) {
	playback.seekRequest = seconds;
	window.scrollTo({ top: 0, behavior: 'smooth' });
}

/** @param {Video} video */
export function addToQueue(video) {
	if (!playback.queue.some((v) => v.id === video.id)) playback.queue.push($state.snapshot(video));
}

/** The id to play when the current video ends (queue → playlist → autoplay). */
export function upNext() {
	const pl = playback.playlist;
	if (playback.queue.length) return { id: playback.queue[0].id, list: null };
	if (pl) {
		let i = pl.shuffle ? Math.floor(Math.random() * pl.videos.length) : pl.index + 1;
		if (i >= pl.videos.length) i = pl.loop ? 0 : -1;
		if (i >= 0) return { id: pl.videos[i].id, list: pl.id, index: i };
	}
	return playback.video?.nextId ? { id: playback.video.nextId, list: null } : null;
}
