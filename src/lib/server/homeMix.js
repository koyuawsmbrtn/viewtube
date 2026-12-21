import { remember, recall } from './yt.js';
import { interleave } from '#lib/utils/feedMix.js';

export { unseen, subscriptionPool } from '#lib/utils/feedMix.js';

/**
 * @param {any[]} recs
 * @param {any[]} pool
 * @param {string | null} next
 */
export function mixPage(recs, pool, next) {
	const shown = new Set();
	const videos = interleave(recs, pool, shown);
	const continuation = next || pool.length ? `mix:${remember({ next, pool, shown })}` : null;
	return { videos, continuation };
}

/**
 * @param {string} token
 * @param {(next: string) => Promise<{ videos: any[], continuation: string | null }>} load
 */
export async function mixContinuation(token, load) {
	const state = recall(token);
	if (!state) return null;
	const page = state.next ? await load(state.next).catch(() => ({ videos: [], continuation: null })) : { videos: [], continuation: null };
	const videos = interleave(page.videos, state.pool, state.shown);
	const more = page.continuation || state.pool.length;
	return { videos, continuation: more ? `mix:${remember({ next: page.continuation, pool: state.pool, shown: state.shown })}` : null };
}
