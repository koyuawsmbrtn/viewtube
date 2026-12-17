import { json, error } from '@sveltejs/kit';
import { Innertube, UniversalCache } from 'youtubei.js';
import { sessionId, getSession, setSession, clearSession } from '#lib/server/auth.js';
import { authedClient, forgetAuthed } from '#lib/server/yt.js';
import { bridgeLoggedIn } from '#lib/server/bridge.js';

/**
 * Google device sign-in in progress, per browser session.
 * @type {Map<string, {code: string, url: string, expires: number, status: 'pending'|'error', error?: string}>}
 */
const pending = new Map();
/** @type {Map<string, {name: string, photo: string, handle: string, at: number}>} */
const accounts = new Map();

/** @param {string} sid */
async function accountInfo(sid) {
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

/** @type {import('./$types').RequestHandler} */
export async function GET({ cookies, url }) {
	const sid = sessionId(cookies, url);
	const s = getSession(sid);
	if (sid && bridgeLoggedIn(sid)) {
		const { name, photo, handle } = await accountInfo(sid);
		return json({ signedIn: true, method: 'extension', account: { name, photo, handle } });
	}
	if (sid && s && (s.tokens || s.cookie)) {
		const { name, photo, handle } = await accountInfo(sid);
		return json({ signedIn: true, method: s.cookie ? 'cookie' : 'google', account: { name, photo, handle } });
	}
	const p = sid ? pending.get(sid) : null;
	if (p && p.expires < Date.now()) pending.delete(/** @type {string} */ (sid));
	return json({ signedIn: false, pending: p && p.expires >= Date.now() ? p : null });
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ cookies, url, request }) {
	const sid = /** @type {string} */ (sessionId(cookies, url, true));
	const body = await request.json().catch(() => ({}));

	if (body.action === 'cookie') {
		const cookie = String(body.cookie ?? '').trim();
		if (!/SAPISID=|__Secure-3PAPISID=/.test(cookie)) {
			error(400, 'That does not look like a youtube.com cookie (SAPISID is missing).');
		}
		forgetAuthed(sid);
		accounts.delete(sid);
		setSession(sid, { cookie });
		return json({ ok: true });
	}

	if (body.action === 'google') {
		// Uses YouTube's own TV sign-in (the same "enter this code at
		// google.com/device" flow a smart TV uses), so no API key is needed.
		const yt = await Innertube.create({ generate_session_locally: true, cache: new UniversalCache(false) });
		const started = new Promise((resolve, reject) => {
			yt.session.on('auth-pending', (d) => {
				const p = {
					code: d.user_code,
					url: d.verification_url,
					expires: Date.now() + d.expires_in * 1000,
					status: /** @type {const} */ ('pending')
				};
				pending.set(sid, p);
				resolve(p);
			});
			yt.session.on('auth', ({ credentials }) => {
				pending.delete(sid);
				forgetAuthed(sid);
				accounts.delete(sid);
				setSession(sid, { tokens: credentials });
			});
			yt.session.on('auth-error', (e) => {
				pending.set(sid, { code: '', url: '', expires: Date.now() + 60000, status: 'error', error: e.message });
				reject(e);
			});
			yt.session.signIn().catch(reject);
		});
		const p = await Promise.race([started, new Promise((_, r) => setTimeout(() => r(new Error('Google did not answer')), 15000))]).catch(
			(e) => error(502, e.message)
		);
		return json({ pending: p });
	}

	error(400, 'Unknown action');
}

/** @type {import('./$types').RequestHandler} */
export async function DELETE({ cookies, url }) {
	const sid = sessionId(cookies, url);
	if (sid) {
		const yt = await authedClient(sid).catch(() => null);
		if (getSession(sid)?.tokens) await yt?.session.signOut().catch(() => {});
		forgetAuthed(sid);
		accounts.delete(sid);
		pending.delete(sid);
		clearSession(sid);
	}
	return json({ ok: true });
}
