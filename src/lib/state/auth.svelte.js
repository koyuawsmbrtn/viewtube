import { api, post } from '#lib/api.js';

/** @type {{ state: import('#lib/api.js').AuthState, loaded: boolean }} */
export const auth = $state({ state: { signedIn: false }, loaded: false });

/**
 * Whether a comment was written by the signed-in account.
 * @param {{ author: string, mine?: boolean }} c
 */
export function isMine(c) {
	if (!auth.state.signedIn) return false;
	if (c.mine) return true;
	const h = (/** @type {string} */ s) => s.trim().replace(/^@/, '').toLowerCase();
	const handle = auth.state.account?.handle ?? '';
	return !!handle && h(c.author) === h(handle);
}

export async function refreshAuth() {
	auth.state = await api('/auth').catch(() => ({ signedIn: false }));
	auth.loaded = true;
	return auth.state;
}

/** Starts Google's device sign-in; resolves with the code to show. */
export async function startGoogleSignIn() {
	const r = /** @type {{ pending: NonNullable<import('#lib/api.js').AuthState['pending']> }} */ (
		await post('/auth', { action: 'google' })
	);
	auth.state = { signedIn: false, pending: r.pending };
	return r.pending;
}

/** @param {string} cookie */
export async function signInWithCookie(cookie) {
	await post('/auth', { action: 'cookie', cookie });
	return refreshAuth();
}

export async function signOut() {
	await api('/auth', { method: 'DELETE' });
	auth.state = { signedIn: false };
}
