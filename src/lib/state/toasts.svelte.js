/** @typedef {{ id: number, text: string, action?: { label: string, run: () => void } }} Toast */

/** @type {Toast[]} */
export const toasts = $state([]);
let next = 0;

/**
 * Show a snackbar at the bottom left, like YouTube's "Saved to Watch later".
 * @param {string} text
 * @param {Toast['action']} [action]
 */
export function toast(text, action, ms = 4000) {
	const id = ++next;
	toasts.push({ id, text, action });
	setTimeout(() => dismiss(id), ms);
}

/** @param {number} id */
export function dismiss(id) {
	const i = toasts.findIndex((t) => t.id === id);
	if (i >= 0) toasts.splice(i, 1);
}
