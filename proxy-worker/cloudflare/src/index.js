import { DurableObject } from 'cloudflare:workers';

const VERSION = '0.1.0';
const DEFAULT_WORKER_URL = 'https://viewtu.be';
const MAX_REDIRECTS = 5;
const POLL_TIMEOUT_MS = 40_000;
const CONTROL_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 10_000;
const RUN_MS = 5 * 60_000;
const POLLS_PER_RUN = 40;
const MAX_POLLERS = 16;
const STALE_MS = 90_000;

const ALLOWED_SUFFIXES = [
	'youtube.com',
	'youtu.be',
	'youtube-nocookie.com',
	'googlevideo.com',
	'ytimg.com',
	'ggpht.com',
	'google.com',
	'googleapis.com',
	'googleusercontent.com'
];

const DROP_REQUEST_HEADERS = new Set([
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade',
	'host',
	'x-proxy-token',
	'content-length'
]);

const DROP_RESPONSE_HEADERS = new Set([
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade',
	'content-encoding',
	'content-length'
]);

/** @param {any} env */
function baseUrl(env) {
	const raw = String(env.WORKER_URL || '').trim() || DEFAULT_WORKER_URL;
	const url = new URL(raw);
	if (url.protocol === 'wss:') url.protocol = 'https:';
	if (url.protocol === 'ws:') url.protocol = 'http:';
	if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Unsupported WORKER_URL scheme: ${url.protocol}`);
	url.search = '';
	url.hash = '';
	return url;
}

/**
 * @param {any} env
 * @param {string} path
 */
function endpoint(env, path) {
	const url = baseUrl(env);
	url.pathname = url.pathname.replace(/\/+$/, '') + path;
	return url.toString();
}

/** @param {any} env */
function pollerCount(env) {
	const n = Number.parseInt(String(env.POLLERS ?? ''), 10);
	return Math.min(MAX_POLLERS, Math.max(1, Number.isFinite(n) ? n : 4));
}

/** @param {any} env */
function workerId(env) {
	const id = String(env.WORKER_ID || '').trim();
	if (id) return id.slice(0, 64);
	return `cloudflare-${env.POLLER.idFromName('poller-0').toString().slice(0, 12)}`;
}

/** @param {any} env */
function status(env) {
	return {
		id: workerId(env),
		hostname: 'cloudflare-workers',
		arch: 'workerd',
		version: VERSION,
		concurrency: pollerCount(env) * 16,
		inFlight: 0
	};
}

/** @param {string} host */
function isAllowedHost(host) {
	const h = host.replace(/\.$/, '').toLowerCase();
	if (!h || h === 'localhost') return false;
	return ALLOWED_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

/** @param {string} raw */
function allowedUrl(raw) {
	let url;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;
	if (url.port && url.port !== '443') return null;
	if (!isAllowedHost(url.hostname)) return null;
	return url;
}

/** @param {[string, string][]} pairs */
function requestHeaders(pairs) {
	const headers = new Headers();
	for (const [k, v] of Array.isArray(pairs) ? pairs : []) {
		if (DROP_REQUEST_HEADERS.has(String(k).toLowerCase())) continue;
		try {
			headers.append(k, v);
		} catch {}
	}
	headers.set('accept-encoding', 'gzip, br');
	return headers;
}

/** @param {Headers} headers */
function responseHeaders(headers) {
	/** @type {[string, string][]} */
	const out = [];
	for (const [k, v] of headers) {
		const lower = k.toLowerCase();
		if (lower !== 'set-cookie' && !DROP_RESPONSE_HEADERS.has(lower)) out.push([k, v]);
	}
	for (const cookie of headers.getSetCookie()) out.push(['set-cookie', cookie]);
	return out;
}

/** @param {string} s */
function base64url(s) {
	const bytes = new TextEncoder().encode(s);
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class JobError extends Error {
	/**
	 * @param {number} code
	 * @param {string} message
	 */
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

/**
 * @param {any} env
 * @param {{ id: string, method: string, url: string, headers?: [string, string][], hasBody?: boolean }} job
 */
async function execute(env, job) {
	let method = String(job.method || 'GET').toUpperCase();
	let current = allowedUrl(job.url);
	if (!current) throw new JobError(400, 'Disallowed target URL');
	const headers = requestHeaders(job.headers ?? []);

	/** @type {ArrayBuffer | null} */
	let body = null;
	if (job.hasBody) {
		const res = await fetch(endpoint(env, `/api/v1/proxy/jobs/${job.id}/body`), {
			signal: AbortSignal.timeout(CONTROL_TIMEOUT_MS)
		}).catch((e) => {
			throw new JobError(502, `Could not read request body: ${e}`);
		});
		if (!res.ok) throw new JobError(502, `Request body answered HTTP ${res.status}`);
		body = await res.arrayBuffer();
	}

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const res = await fetch(current.toString(), {
			method,
			headers,
			body: body && method !== 'GET' && method !== 'HEAD' ? body : undefined,
			redirect: 'manual',
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
		}).catch((e) => {
			throw new JobError(e?.name === 'TimeoutError' ? 504 : 502, `Upstream request failed: ${e}`);
		});

		const location = res.headers.get('location');
		if ([301, 302, 303, 307, 308].includes(res.status) && location && hop < MAX_REDIRECTS) {
			let next = null;
			try {
				next = allowedUrl(new URL(location, current).toString());
			} catch {}
			if (next) {
				await res.body?.cancel();
				if (next.hostname !== current.hostname) {
					headers.delete('authorization');
					headers.delete('cookie');
				}
				if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
					method = 'GET';
					body = null;
					headers.delete('content-type');
				}
				current = next;
				continue;
			}
		}

		await deliver(env, job.id, method, res);
		return;
	}
	throw new JobError(502, 'Too many redirects');
}

/**
 * @param {any} env
 * @param {string} id
 * @param {string} method
 * @param {Response} res
 */
async function deliver(env, id, method, res) {
	const empty = method === 'HEAD' || res.status === 204 || res.status === 304;
	if (empty) await res.body?.cancel();
	const posted = await fetch(endpoint(env, `/api/v1/proxy/jobs/${id}/response`), {
		method: 'POST',
		headers: {
			'content-type': 'application/octet-stream',
			'x-proxy-status': String(res.status),
			'x-proxy-status-text': res.statusText || '',
			'x-proxy-headers': base64url(JSON.stringify(responseHeaders(res.headers)))
		},
		body: empty || !res.body ? new Uint8Array(0) : res.body
	}).catch((e) => {
		console.error(`[proxy-worker] could not deliver response for ${id}: ${e}`);
		return null;
	});
	if (posted && !posted.ok && posted.status !== 404 && posted.status !== 409) {
		console.error(`[proxy-worker] relay refused response for ${id}: HTTP ${posted.status}`);
	}
	await posted?.body?.cancel();
}

/**
 * @param {any} env
 * @param {string} id
 * @param {number} code
 * @param {string} message
 */
async function reportError(env, id, code, message) {
	const res = await fetch(endpoint(env, `/api/v1/proxy/jobs/${id}/error`), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ status: code, message }),
		signal: AbortSignal.timeout(CONTROL_TIMEOUT_MS)
	}).catch(() => null);
	await res?.body?.cancel();
}

export class Job extends DurableObject {
	/** @type {any} */
	job = null;

	/** @param {any} job */
	async start(job) {
		this.job = job;
		await this.ctx.storage.put('job', job);
		await this.ctx.storage.setAlarm(Date.now());
	}

	async alarm() {
		const job = this.job ?? (await this.ctx.storage.get('job'));
		this.job = null;
		await this.ctx.storage.deleteAll();
		if (!job?.id) return;
		try {
			await execute(this.env, job);
		} catch (e) {
			const err = /** @type {any} */ (e);
			await reportError(this.env, job.id, err?.code ?? 502, String(err?.message ?? err));
		}
	}
}

export class Poller extends DurableObject {
	lastActive = 0;

	async start() {
		if (Date.now() - this.lastActive < STALE_MS) return;
		await this.ctx.storage.setAlarm(Date.now());
	}

	async alarm() {
		this.lastActive = Date.now();
		const until = Date.now() + RUN_MS;
		await this.ctx.storage.setAlarm(until + 30_000);
		let backoff = 1_000;
		let polls = 0;
		while (Date.now() < until && polls < POLLS_PER_RUN) {
			polls++;
			this.lastActive = Date.now();
			try {
				const res = await fetch(endpoint(this.env, '/api/v1/proxy/poll'), {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(status(this.env)),
					signal: AbortSignal.timeout(POLL_TIMEOUT_MS)
				});
				if (res.status === 204) {
					await res.body?.cancel();
					backoff = 1_000;
					continue;
				}
				if (res.status !== 200) {
					await res.body?.cancel();
					throw new Error(`poll answered HTTP ${res.status}`);
				}
				const job = await res.json();
				backoff = 1_000;
				const stub = this.env.JOB.get(this.env.JOB.newUniqueId());
				await stub.start(job);
			} catch (e) {
				console.error(`[proxy-worker] ${e}; retrying in ${backoff}ms`);
				await sleep(backoff);
				backoff = Math.min(backoff * 2, 30_000);
			}
		}
		this.lastActive = 0;
		await this.ctx.storage.setAlarm(Date.now());
	}
}

/** @param {any} env */
async function wake(env) {
	const n = pollerCount(env);
	await Promise.all(
		Array.from({ length: n }, (_, i) => env.POLLER.get(env.POLLER.idFromName(`poller-${i}`)).start())
	);
}

export default {
	/**
	 * @param {Request} request
	 * @param {any} env
	 */
	async fetch(request, env) {
		await wake(env);
		const target = baseUrl(env).origin;
		const s = status(env);
		return new Response(
			`ViewTube proxy worker ${VERSION}\nWorker: ${s.id}\nServing: ${target}\nPollers: ${pollerCount(env)}\n\nCheck that ViewTube sees it: ${target}/proxy-health\n`,
			{ headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }
		);
	},

	/**
	 * @param {any} _controller
	 * @param {any} env
	 */
	async scheduled(_controller, env) {
		await wake(env);
	}
};
