// Per-browser sign-in state. The browser only holds a random session id
// (httpOnly cookie "vt_sid"). Google OAuth tokens / YouTube cookies live on
// the server in .data/sessions.json (mode 0600) and never go back to the browser.
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(process.env.VIEWTUBE_DATA ?? '.data');
const FILE = path.join(DIR, 'sessions.json');

/**
 * @typedef {{ cookie?: string, tokens?: any, created: number }} Session
 * @type {Record<string, Session>}
 */
let sessions = {};
try {
	sessions = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
	sessions = {};
}

function save() {
	fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
	fs.writeFileSync(FILE, JSON.stringify(sessions), { mode: 0o600 });
}

/** @param {string | undefined} sid */
export function getSession(sid) {
	return sid ? sessions[sid] ?? null : null;
}

/** @param {string} sid @param {Partial<Session>} data */
export function setSession(sid, data) {
	sessions[sid] = { created: Date.now(), ...data };
	save();
}

/** @param {string} sid @param {any} tokens */
export function updateTokens(sid, tokens) {
	if (!sessions[sid]) return;
	sessions[sid].tokens = tokens;
	save();
}

/** @param {string} sid */
export function clearSession(sid) {
	delete sessions[sid];
	save();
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
			maxAge: 60 * 60 * 24 * 365
		});
	}
	return sid;
}
