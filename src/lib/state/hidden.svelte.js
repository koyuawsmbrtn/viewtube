import { api, post } from '#lib/api.js';
import { m } from '#lib/paraglide/messages.js';
import { toast } from './toasts.svelte.js';

/** @type {{ until: Record<string, number> }} */
const state = $state({ until: {} });

export async function loadHidden() {
	const r = /** @type {{ hidden: { id: string, until: number }[] }} */ (await api('/hidden').catch(() => ({ hidden: [] })));
	state.until = Object.fromEntries(r.hidden.map((h) => [h.id, h.until]));
}

/** @param {import('#lib/api.js').Item} item */
export const isHidden = (item) => item.type === 'video' && (state.until[item.id] ?? 0) > Date.now();

/** @param {import('#lib/api.js').Video} video */
export async function hideVideo(video) {
	state.until[video.id] = Date.now() + 7 * 24 * 60 * 60 * 1000;
	try {
		const r = /** @type {{ until: number }} */ (await post('/hidden', { action: 'hide', id: video.id }));
		state.until[video.id] = r.until;
		toast(m.toast_video_hidden(), { label: m.undo(), run: () => unhideVideo(video.id) });
	} catch (e) {
		delete state.until[video.id];
		toast(/** @type {Error} */ (e).message);
	}
}

/** @param {string} id */
export async function unhideVideo(id) {
	const before = state.until[id];
	delete state.until[id];
	try {
		await post('/hidden', { action: 'unhide', id });
	} catch (e) {
		if (before) state.until[id] = before;
		toast(/** @type {Error} */ (e).message);
	}
}
