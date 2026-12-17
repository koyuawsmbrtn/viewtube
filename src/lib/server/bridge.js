import { randomUUID } from 'node:crypto';

/**
 * @typedef {{ url: string, method: string, headers: Record<string, string>, body: string | null, auth: boolean }} Job
 * @typedef {{ status: number, headers: Record<string, string>, body: string }} Answer
 * @typedef {{
 *   send: (event: string, data: unknown) => void,
 *   pending: Map<string, { resolve: (a: any) => void, timer: ReturnType<typeof setTimeout> }>,
 *   loggedIn: boolean,
 *   since: number,
 *   end: () => void,
 *   liveUntil: number,
 *   probing: boolean,
 *   }} Link
 */

/** @type {Map<string, Link>} */
const links = (/** @type {any} */ (globalThis).__viewtubeBridgeLinks ??= new Map());
const RELAY_MS = 8_000;
const PROBE_MS = 5_000;
const TRUST_MS = 15_000;
const PROBE_URL = 'https://www.youtube.com/generate_204';
const WEB_CLIENTS = new Set(['WEB', 'MWEB', 'WEB_REMIX', 'WEB_EMBEDDED_PLAYER', 'WEB_CREATOR', 'WEB_KIDS']);
const ALLOWED = /^https:\/\/((www|m|music)\.youtube\.com|youtubei\.googleapis\.com|suggestqueries-clients6\.youtube\.com)\//;

/** @param {string | undefined} sid */
export const bridged = (sid) => !!sid && answering(links.get(sid));

/** @param {string | undefined} sid */
export const bridgeLoggedIn = (sid) => !!sid && answering(links.get(sid)) && !!links.get(sid)?.loggedIn;

/** @param {Link | undefined} link */
const answering = (link) => !!link && link.liveUntil > Date.now();

/**
 * @param {string} sid
 * @param {boolean} loggedIn
 * @param {() => void} onclose
 */
export function openLink(sid, loggedIn, onclose) {
	const old = links.get(sid);
	if (old) close(sid, old);
	/** @type {ReadableStreamDefaultController<Uint8Array>} */
	let controller;
	const encoder = new TextEncoder();
	/** @type {Link} */
	const link = {
		send: (event, data) => {
			try {
				controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
			} catch {}
		},
		pending: new Map(),
		loggedIn,
		liveUntil: 0,
		probing: false,
		since: Date.now(),
		end: () => {
			clearInterval(ping);
			try {
				controller.close();
			} catch {}
		}
	};
	const ping = setInterval(() => link.send('ping', Date.now()), 15_000);
	console.log(`[bridge] link opened (${loggedIn ? 'signed in' : 'signed out'})`);
	const stream = new ReadableStream({
		start(c) {
			controller = c;
			links.set(sid, link);
			link.send('ready', { loggedIn });
			probe(sid, link);
		},
		cancel() {
			console.log('[bridge] link closed by the browser');
			clearInterval(ping);
			if (links.get(sid) === link) close(sid, link);
			onclose();
		}
	});
	return stream;
}

/**
 * @param {Link} link
 * @param {Job} job
 * @param {number} ms
 * @returns {Promise<Answer | null | 'closed'>}
 */
function dispatch(link, job, ms) {
	const id = randomUUID();
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			link.pending.delete(id);
			resolve(null);
		}, ms);
		link.pending.set(id, { resolve, timer });
		link.send('job', { id, ...job });
	});
}

/**
 * Keeps the liveness state fresh out of band, so a user request never waits on a
 * dead browser to find out it is dead. Sends a cheap request the browser answers
 * quickly; a real answer extends the trust window through answer().
 * @param {string} sid
 * @param {Link} link
 */
function probe(sid, link) {
	if (link.probing || links.get(sid) !== link) return;
	link.probing = true;
	dispatch(link, { url: PROBE_URL, method: 'GET', headers: {}, body: null, auth: false }, PROBE_MS).finally(() => {
		link.probing = false;
	});
}

/**
 * @param {string} sid
 * @param {Link} link
 * @param {Job} job
 * @param {number} [attempt]
 * @returns {Promise<Answer | null>}
 */
async function relay(sid, link, job, attempt = 0) {
	const result = await dispatch(link, job, RELAY_MS);
	if (result === null) {
		if (links.get(sid) === link) {
			link.liveUntil = 0;
			link.send('unanswered', {});
			console.warn('[bridge] the browser stopped answering, serving from the server');
		}
		return null;
	}
	if (result !== 'closed') return result;
	if (attempt >= 2) return null;
	const next = await nextLink(sid, link);
	return next ? relay(sid, next, job, attempt + 1) : null;
}

/**
 * @param {string} sid
 * @param {Link} old
 * @returns {Promise<Link | null>}
 */
async function nextLink(sid, old) {
	for (let i = 0; i < 25; i++) {
		const link = links.get(sid);
		if (link && link !== old) return link;
		await new Promise((r) => setTimeout(r, 200));
	}
	return null;
}

/** @param {string} sid @param {Link} link */
function close(sid, link) {
	if (links.get(sid) === link) links.delete(sid);
	link.end();
	for (const p of link.pending.values()) {
		clearTimeout(p.timer);
		p.resolve('closed');
	}
}

/** @param {string} sid @param {string} id @param {Answer} answer */
export function answer(sid, id, answer) {
	const link = links.get(sid);
	const p = link?.pending.get(id);
	if (!link || !p) return false;
	link.pending.delete(id);
	clearTimeout(p.timer);
	link.liveUntil = Date.now() + TRUST_MS;
	p.resolve(answer);
	return true;
}

/** @param {any} body */
function clientName(body) {
	if (typeof body !== 'string') return '';
	try {
		return JSON.parse(body)?.context?.client?.clientName ?? '';
	} catch {
		return '';
	}
}

/** @param {any} body @returns {Promise<string | null>} */
async function encodeBody(body) {
	if (body == null) return null;
	if (typeof body === 'string') return Buffer.from(body).toString('base64');
	if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return Buffer.from(/** @type {any} */ (body)).toString('base64');
	return Buffer.from(await new Response(body).arrayBuffer()).toString('base64');
}

/**
 * @param {Request} req
 * @param {string} reason
 */
async function fallback(req, reason) {
	console.warn(`[bridge] ${reason}, sending ${new URL(req.url).pathname} from the server instead`);
	const headers = new Headers(req.headers);
	for (const h of ['authorization', 'cookie', 'x-goog-authuser', 'x-origin']) headers.delete(h);
	const body = req.body ? await req.clone().arrayBuffer() : undefined;
	return fetch(req.url, { method: req.method, headers, body });
}

/**
 * @param {string} sid
 * @returns {typeof fetch}
 */
export function bridgeFetch(sid) {
	return async (input, init = {}) => {
		const req = input instanceof Request ? input : new Request(input, init);
		const link = links.get(sid);
		if (!ALLOWED.test(req.url)) return fetch(req);
		if (!link) return fallback(req, 'no browser link');
		if (!answering(link)) {
			probe(sid, link);
			return fallback(req, 'the browser is not answering');
		}
		const text = init.body ?? (req.body ? await req.clone().text() : null);
		/** @type {Record<string, string>} */
		const headers = {};
		new Headers(init.headers ?? req.headers).forEach((v, k) => {
			if (!/^(cookie|authorization|user-agent|origin|referer|host|content-length|x-goog-authuser|x-origin)$/i.test(k)) headers[k] = v;
		});
		const name = clientName(text);
		/** @type {Job} */
		const job = {
			url: req.url,
			method: req.method,
			headers,
			body: await encodeBody(text),
			auth: link.loggedIn && (!name || WEB_CLIENTS.has(name))
		};
		const got = await relay(sid, link, job).catch(() => null);
		if (!got) return fallback(req, 'the browser did not answer');
		const a = got;
		if (a.status >= 400) console.warn(`[bridge] YouTube answered ${a.status} through the browser for ${new URL(req.url).pathname}: ${Buffer.from(a.body ?? '', 'base64').toString('utf8').slice(0, 300)}`);
		const h = new Headers(a.headers);
		h.delete('content-encoding');
		h.delete('content-length');
		return new Response(a.status === 204 || a.status === 304 ? null : Buffer.from(a.body, 'base64'), { status: a.status, headers: h });
	};
}
