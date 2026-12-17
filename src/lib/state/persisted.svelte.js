import { browser } from '$app/env';

/**
 * Deeply reactive state that is saved to localStorage on every change.
 * @template {object} T
 * @param {string} key
 * @param {T} initial
 * @returns {T}
 */
export function persisted(key, initial) {
	let stored = {};
	if (browser) {
		try {
			stored = JSON.parse(localStorage.getItem(key) ?? '{}');
		} catch {}
	}
	const state = $state({ ...structuredClone(initial), ...stored });
	if (browser) {
		$effect.root(() => {
			$effect(() => {
				localStorage.setItem(key, JSON.stringify(state));
			});
		});
	}
	return state;
}
