import { authedClient } from './yt.js';

/** @type {Map<string, {name: string, photo: string, handle: string, at: number}>} */
const accounts = new Map();

/** @param {string} sid */
export async function accountInfo(sid) {
	const hit = accounts.get(sid);
	if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit;
	const fallback = { name: 'Signed in', photo: '', handle: '', at: Date.now() };
	try {
		const yt = await authedClient(sid);
		const info = /** @type {any} */ (await yt?.account.getInfo());
		const h = info?.contents?.contents?.[0] ?? info?.contents?.[0];
		const acc = {
			name: h?.account_name?.toString() ?? fallback.name,
			photo: h?.account_photo?.[0]?.url ?? '',
			handle: h?.channel_handle?.toString() ?? '',
			at: Date.now()
		};
		accounts.set(sid, acc);
		return acc;
	} catch {
		return fallback;
	}
}

/** @param {string} sid */
export function forgetAccount(sid) {
	accounts.delete(sid);
}
