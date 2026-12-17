import { goto } from '$app/navigation';
import { playback, upNext } from '#lib/state/player.svelte.js';

export function playNext() {
	const n = upNext();
	if (!n) return;
	if (playback.queue[0]?.id === n.id) playback.queue.shift();
	goto(n.list ? `/watch?v=${n.id}&list=${n.list}&index=${(n.index ?? 0) + 1}` : `/watch?v=${n.id}`);
}

/** @param {number} time @param {(t: number) => void} seek */
export function playPrevious(time, seek) {
	if (time > 3 || !playback.playlist) return seek(0);
	const i = Math.max(0, playback.playlist.index - 1);
	goto(`/watch?v=${playback.playlist.videos[i].id}&list=${playback.playlist.id}&index=${i + 1}`);
}
