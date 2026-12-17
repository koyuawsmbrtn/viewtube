import { api } from '#lib/api.js';
import { persisted } from './persisted.svelte.js';

/**
 * @typedef {{ q: string, thumb?: string, at: number }} SearchEntry
 * @typedef {{ text: string, history: boolean, remove?: string, avatar?: string, thumb?: string }} SearchItem
 */

const store = persisted('vt.searchHistory', /** @type {{ entries: SearchEntry[], removed: string[] }} */ ({ entries: [], removed: [] }));

/** @param {string} q */
const key = (q) => q.trim().toLowerCase();

/** @param {string} q @param {string} [thumb] */
export function rememberSearch(q, thumb) {
	const k = key(q);
	if (!k) return;
	const old = store.entries.find((e) => key(e.q) === k);
	store.entries = [{ q: q.trim(), thumb: thumb ?? old?.thumb, at: Date.now() }, ...store.entries.filter((e) => key(e.q) !== k)].slice(0, 100);
	store.removed = store.removed.filter((r) => r !== k);
}

/** @param {string} q */
export const thumbFor = (q) => store.entries.find((e) => key(e.q) === key(q))?.thumb;

/** @param {string} prefix @param {number} [limit] */
export function localMatches(prefix, limit = 8) {
	const p = key(prefix);
	return store.entries.filter((e) => key(e.q).startsWith(p)).slice(0, limit);
}

/** @param {string} q */
export const isRemoved = (q) => store.removed.includes(key(q));

/**
 * Forget a search here, and in the YouTube account when it came from there.
 * @param {string} q
 * @param {string} [remove] YouTube's delete link for the account history entry
 */
export async function forgetSearch(q, remove) {
	const k = key(q);
	store.entries = store.entries.filter((e) => key(e.q) !== k);
	store.removed = [k, ...store.removed.filter((r) => r !== k)].slice(0, 200);
	if (remove) await api('/suggestions', { method: 'DELETE', body: JSON.stringify({ remove }) }).catch(() => {});
}
