import fs from 'node:fs';
import path from 'node:path';
import { getRequestEvent } from '$app/server';

fs.rmSync(path.join(path.resolve(process.env.VIEWTUBE_DATA ?? '.data'), 'sessions.json'), { force: true });

const AUTH = 'vt_auth';
const CHUNK = 3500;
const MAX_CHUNKS = 3;
const MAX_AGE = 60 * 60 * 24 * 365;

/**
 * @typedef {{ cookie?: string, tokens?: any, created: number }} Session
 */

/** @param {number} i */
const chunkName = (i) => (i ? `${AUTH}${i}` : AUTH);

function event() {
	try {
		return getRequestEvent();
	} catch {
		return null;
	}
}

/** @param {any} tokens */
function slimTokens(tokens) {
	if (!tokens) return undefined;
	const { access_token, refresh_token, expiry_date } = tokens;
	return { access_token, refresh_token, expiry_date };
}

/** @param {import('@sveltejs/kit').Cookies} cookies */
function readCookie(cookies) {
	let raw = '';
	for (let i = 0; i < MAX_CHUNKS; i++) {
		const part = cookies.get(chunkName(i));
		if (!part) break;
		raw += part;
	}
	if (!raw) return null;
	try {
		const s = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
		return s && (s.cookie || s.tokens) ? /** @type {Session} */ (s) : null;
	} catch {
		return null;
	}
}

/** @param {import('@sveltejs/kit').RequestEvent} ev @param {Session | null} session */
function writeCookie(ev, session) {
	const raw = session ? Buffer.from(JSON.stringify(session), 'utf8').toString('base64url') : '';
	const parts = raw ? raw.match(new RegExp(`.{1,${CHUNK}}`, 'g')) ?? [] : [];
	if (parts.length > MAX_CHUNKS) throw new Error('The sign in data is too large to keep in your browser.');
	const opts = { path: '/', httpOnly: true, sameSite: /** @type {const} */ ('lax'), secure: ev.url.protocol === 'https:' };
	for (let i = 0; i < MAX_CHUNKS; i++) {
		if (parts[i]) ev.cookies.set(chunkName(i), parts[i], { ...opts, maxAge: MAX_AGE });
		else if (ev.cookies.get(chunkName(i))) ev.cookies.delete(chunkName(i), opts);
	}
}

/** @param {string | undefined} sid */
export function getSession(sid) {
	const ev = event();
	if (!sid || !ev || ev.cookies.get('vt_sid') !== sid) return null;
	return readCookie(ev.cookies);
}

/** @param {string} sid @param {Partial<Session>} data */
export function setSession(sid, data) {
	const ev = event();
	if (!ev || ev.cookies.get('vt_sid') !== sid) throw new Error('No request to attach the sign in to.');
	writeCookie(ev, { created: Date.now(), ...data, tokens: slimTokens(data.tokens) });
}

/** @param {string} sid @param {any} tokens */
export function updateTokens(sid, tokens) {
	const s = getSession(sid);
	const ev = event();
	if (!s || !ev) return;
	try {
		writeCookie(ev, { ...s, tokens: slimTokens(tokens) });
	} catch {}
}

/** @param {string} sid */
export function clearSession(sid) {
	const ev = event();
	if (!ev || ev.cookies.get('vt_sid') !== sid) return;
	writeCookie(ev, null);
}

/**
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {URL} url
 */
export function sessionId(cookies, url, create = false) {
	let sid = cookies.get('vt_sid');
	if (!sid && create) {
		sid = crypto.randomUUID() + crypto.randomUUID();
		cookies.set('vt_sid', sid, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: MAX_AGE
		});
	}
	return sid;
}
