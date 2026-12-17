import { randomUUID } from 'node:crypto';

/**
 * @typedef {{ url: string, method: string, headers: Record<string, string>, body: string | null, auth: boolean }} Job
 * @typedef {{ status: number, headers: Record<string, string>, body: string }} Answer
 * @typedef {{
 *   send: (event: string, data: unknown) => void,
 *   pending: Map<string, { resolve: (a: Answer) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout> }>,
 *   loggedIn: boolean,
 *   since: number,
 * }} Link
 */

/** @type {Map<string, Link>} */
const links = (/** @type {any} */ (globalThis).__viewtubeBridgeLinks ??= new Map());
const TIMEOUT_MS = 25_000;
const WEB_CLIENTS = new Set(['WEB', 'MWEB', 'WEB_REMIX', 'WEB_EMBEDDED_PLAYER', 'WEB_CREATOR', 'WEB_KIDS']);
const ALLOWED = /^https:\/\/((www|m|music)\.youtube\.com|youtubei\.googleapis\.com|suggestqueries-clients6\.youtube\.com)\//;

/** @param {string | undefined} sid */
export const bridged = (sid) => !!sid && links.has(sid);

/** @param {string | undefined} sid */
export const bridgeLoggedIn = (sid) => !!sid && !!links.get(sid)?.loggedIn;

/**
 * Open a link for a browser session; the returned stream carries jobs to it.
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
		since: Date.now()
	};
	const ping = setInterval(() => link.send('ping', Date.now()), 15_000);
	const stream = new ReadableStream({
		start(c) {
			controller = c;
			links.set(sid, link);
			link.send('ready', { loggedIn });
		},
		cancel() {
			clearInterval(ping);
			if (links.get(sid) === link) close(sid, link);
			onclose();
		}
	});
	return stream;
}

/** @param {string} sid @param {Link} link */
function close(sid, link) {
	links.delete(sid);
	for (const p of link.pending.values()) {
		clearTimeout(p.timer);
		p.reject(new Error('Bridge closed'));
	}
}

/** @param {string} sid @param {string} id @param {Answer} answer */
export function answer(sid, id, answer) {
	const link = links.get(sid);
	const p = link?.pending.get(id);
	if (!link || !p) return false;
	link.pending.delete(id);
	clearTimeout(p.timer);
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
 * A fetch that runs in the browser of this session through the extension.
 * Requests outside YouTube, or made while no link is open, use the server.
 * @param {string} sid
 * @returns {typeof fetch}
 */
export function bridgeFetch(sid) {
	return async (input, init = {}) => {
		const req = input instanceof Request ? input : new Request(input, init);
		const link = links.get(sid);
		if (!link || !ALLOWED.test(req.url)) return fetch(req);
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
		const id = randomUUID();
		const got = await new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				link.pending.delete(id);
				reject(new Error('The browser bridge did not answer'));
			}, TIMEOUT_MS);
			link.pending.set(id, { resolve, reject, timer });
			link.send('job', { id, ...job });
		});
		const a = /** @type {Answer} */ (got);
		const h = new Headers(a.headers);
		h.delete('content-encoding');
		h.delete('content-length');
		return new Response(a.status === 204 || a.status === 304 ? null : Buffer.from(a.body, 'base64'), { status: a.status, headers: h });
	};
}
