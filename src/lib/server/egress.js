import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { Agent, Dispatcher, ProxyAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';

const GOOGLE = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|ggpht\.com|google\.com|googleapis\.com|googleusercontent\.com)$/i;
const STICKY_MS = 60 * 60 * 1000;
const MAX_AGENTS = 256;
const DROP_PROXY_HEADERS = new Set([
	'host',
	'connection',
	'keep-alive',
	'transfer-encoding',
	'proxy-authorization',
	'x-proxy-token'
]);

/**
 * @param {any} headers
 * @param {string} workerHost
 * @param {string} token
 * @returns {string[]}
 */
function rewriteProxyHeaders(headers, workerHost, token) {
	/** @type {string[]} */
	const out = [];
	if (Array.isArray(headers)) {
		for (let i = 0; i + 1 < headers.length; i += 2) {
			const k = String(headers[i]);
			if (!DROP_PROXY_HEADERS.has(k.toLowerCase())) out.push(k, String(headers[i + 1]));
		}
	} else if (headers && typeof headers === 'object') {
		for (const [k, v] of Object.entries(headers)) {
			if (v == null || DROP_PROXY_HEADERS.has(k.toLowerCase())) continue;
			if (Array.isArray(v)) {
				for (const item of v) out.push(k, String(item));
			} else {
				out.push(k, String(v));
			}
		}
	}
	out.push('host', workerHost);
	if (token) out.push('x-proxy-token', token);
	return out;
}

/**
 * @param {any} rawHeaders
 * @param {string} name
 */
function headerValue(rawHeaders, name) {
	if (!Array.isArray(rawHeaders)) return '';
	const target = name.toLowerCase();
	for (let i = 0; i + 1 < rawHeaders.length; i += 2) {
		const k = String(rawHeaders[i]).toLowerCase();
		if (k === target) return String(rawHeaders[i + 1]);
	}
	return '';
}

export class WorkerProxyDispatcher extends Dispatcher {
	/**
	 * @param {string} workerUrl
	 * @param {string} token
	 * @param {Dispatcher} fallback
	 * @param {{ timeoutMs?: number, cooldownMs?: number, allowFallback?: boolean }} [opts]
	 */
	constructor(workerUrl, token, fallback, opts = {}) {
		super();
		const parsed = new URL(workerUrl);
		this.workerOrigin = parsed.origin;
		this.workerHost = parsed.host;
		this.basePath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
		this.token = token;
		this.fallback = fallback;
		this.timeoutMs = opts.timeoutMs ?? 8_000;
		this.cooldownMs = opts.cooldownMs ?? 15_000;
		this.allowFallback = opts.allowFallback ?? true;
		this.failures = 0;
		this.openUntil = 0;
		this.workerAgent = new Agent({
			headersTimeout: this.timeoutMs,
			bodyTimeout: 30_000,
			keepAliveTimeout: 30_000,
			connect: { timeout: Math.min(3_000, this.timeoutMs) }
		});
	}

	isOpen() {
		return Date.now() < this.openUntil;
	}

	markSuccess() {
		if (this.failures > 0 || this.openUntil > 0) {
			bumpEgressVersion();
			console.log('[egress] proxy worker recovered; cleared cached YouTube sessions');
		}
		this.failures = 0;
		this.openUntil = 0;
	}

	/** @param {string} reason */
	markFailure(reason) {
		const wasOpen = this.isOpen();
		this.failures += 1;
		const wait = Math.min(this.cooldownMs * this.failures, 60_000);
		this.openUntil = Date.now() + wait;
		if (!wasOpen) {
			console.warn(`[egress] proxy worker unavailable (${reason}); pausing for ${Math.round(wait / 1000)}s`);
		}
	}

	/** @param {any} opts @param {any} handler */
	dispatch(opts, handler) {
		if (this.isOpen()) {
			if (this.allowFallback) return this.fallback.dispatch(opts, handler);
			queueMicrotask(() => handler.onError?.(new Error('Proxy worker unavailable (circuit open)')));
			return false;
		}

		let targetUrl;
		try {
			targetUrl = new URL(opts.path, opts.origin).href;
		} catch (e) {
			queueMicrotask(() => handler.onError?.(/** @type {Error} */ (e)));
			return false;
		}

		const canRetry = this.allowFallback && (opts.method === 'GET' || opts.method === 'HEAD');
		const proxiedOpts = {
			...opts,
			origin: this.workerOrigin,
			path: `${this.basePath}/proxy?url=${encodeURIComponent(targetUrl)}`,
			headers: rewriteProxyHeaders(opts.headers, this.workerHost, this.token),
			// Don't replay body streams on the proxy path if headers fail.
			idempotent: false
		};

		let connected = false;
		let headersForwarded = false;
		let retrying = false;
		let aborted = false;
		/** @type {((err?: Error) => void) | null} */
		let activeAbort = null;
		/** @type {((err?: Error) => void) | null} */
		let workerAbort = null;

		const retryDirect = () => {
			if (retrying || aborted || headersForwarded) return false;
			retrying = true;
			workerAbort?.();
			workerAbort = null;
			this.fallback.dispatch(opts, {
				/** @param {(err?: Error) => void} abort @param {any} [context] */
				onConnect(abort, context) {
					activeAbort = abort;
					if (aborted) {
						abort();
						return;
					}
					if (!connected) {
						connected = true;
						handler.onConnect?.((/** @type {Error | undefined} */ err) => {
							aborted = true;
							activeAbort?.(err);
						}, context);
					}
				},
				onResponseStarted: (...args) => handler.onResponseStarted?.(...args),
				onHeaders: (...args) => {
					headersForwarded = true;
					return handler.onHeaders?.(...args) ?? true;
				},
				onData: (...args) => handler.onData?.(...args) ?? true,
				onComplete: (...args) => handler.onComplete?.(...args),
				onError: (...args) => handler.onError?.(...args),
				onRequestUpgrade: handler.onRequestUpgrade ? (...args) => handler.onRequestUpgrade(...args) : undefined,
				onUpgrade: handler.onUpgrade ? (...args) => handler.onUpgrade(...args) : undefined
			});
			return true;
		};

		const wrapped = {
			body: opts.body,
			/** @param {(err?: Error) => void} abort @param {any} [context] */
			onConnect(abort, context) {
				workerAbort = abort;
				activeAbort = abort;
				if (aborted) {
					abort();
					return;
				}
				if (!connected) {
					connected = true;
					handler.onConnect?.((/** @type {Error | undefined} */ err) => {
						aborted = true;
						activeAbort?.(err);
					}, context);
				}
			},
			/** @param {any[]} args */
			onResponseStarted(...args) {
				if (!retrying) handler.onResponseStarted?.(...args);
			},
			/** @param {number} statusCode @param {any} rawHeaders @param {any} resume @param {string} statusMessage */
			onHeaders: (statusCode, rawHeaders, resume, statusMessage) => {
				const via = headerValue(rawHeaders, 'x-viewtube-proxy-via');
				const relayMissing = (statusCode === 404 || statusCode === 405) && !via;
				const relayFailure = statusCode === 503 || statusCode === 504 || (statusCode === 502 && via !== 'worker') || relayMissing;
				if (relayFailure) {
					const reason = relayMissing
						? `HTTP ${statusCode} (no proxy relay at ${this.workerOrigin} — is the Cloudflare Worker deployed and the domain orange-clouded/proxied?)`
						: `HTTP ${statusCode}`;
					this.markFailure(reason);
					if (canRetry && retryDirect()) return true;
				} else {
					this.markSuccess();
				}
				headersForwarded = true;
				return handler.onHeaders?.(statusCode, rawHeaders, resume, statusMessage) ?? true;
			},
			/** @param {any} chunk */
			onData(chunk) {
				if (retrying) return false;
				return handler.onData?.(chunk) ?? true;
			},
			/** @param {any} trailers */
			onComplete(trailers) {
				if (retrying) return;
				handler.onComplete?.(trailers);
			},
			/** @param {Error} err */
			onError: (err) => {
				if (retrying) return;
				if (aborted) {
					handler.onError?.(err);
					return;
				}
				this.markFailure(err?.message || 'connection error');
				if (!headersForwarded && canRetry && retryDirect()) return;
				handler.onError?.(err);
			}
		};

		return this.workerAgent.dispatch(proxiedOpts, wrapped);
	}

	close() {
		return this.workerAgent.close();
	}

	destroy() {
		return this.workerAgent.destroy();
	}
}

/** @type {AsyncLocalStorage<{ sid: string | null }>} */
export const egressContext = new AsyncLocalStorage();

const g = /** @type {any} */ (globalThis);

/** @type {{ prefix: string | null, salts: Map<string, number>, agents: Map<string, Agent>, version: number }} */
const state = (g.__viewtubeEgressState ??= {
	prefix: null,
	salts: new Map(),
	agents: new Map(),
	version: 0
});

export function egressVersion() {
	return state.version;
}

function bumpEgressVersion() {
	state.version += 1;
}

/** @param {string} ip */
export function expand(ip) {
	const [head, tail = ''] = ip.split('::');
	const a = head ? head.split(':') : [];
	const b = tail ? tail.split(':') : [];
	const groups = ip.includes('::') ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a;
	return groups.map((g) => g.padStart(4, '0').toLowerCase());
}

/** @param {string} key */
function addressFor(key) {
	const epoch = Math.floor(Date.now() / STICKY_MS);
	const salt = state.salts.get(key) ?? 0;
	const host = createHash('sha256').update(`${key}:${epoch}:${salt}`).digest('hex').slice(0, 16);
	return `${state.prefix}:${host.match(/.{4}/g)?.join(':')}`;
}

/** @param {string} address */
function agentFor(address) {
	let agent = state.agents.get(address);
	if (agent) {
		state.agents.delete(address);
		state.agents.set(address, agent);
		return agent;
	}
	agent = new Agent({ localAddress: address, connect: { family: 6 }, keepAliveTimeout: 30_000 });
	state.agents.set(address, agent);
	if (state.agents.size > MAX_AGENTS) {
		const [oldest, old] = state.agents.entries().next().value ?? [];
		if (oldest) state.agents.delete(oldest);
		old?.close().catch(() => {});
	}
	return agent;
}

/** @param {string | null | undefined} sid */
export function rotate(sid) {
	if (!state.prefix) return;
	const key = sid ?? 'anonymous';
	state.salts.set(key, (state.salts.get(key) ?? 0) + 1);
}

class Router extends Dispatcher {
	/**
	 * @param {Dispatcher} fallback
	 * @param {Dispatcher | null} proxy
	 */
	constructor(fallback, proxy) {
		super();
		this.fallback = fallback;
		this.proxy = proxy;
	}

	/** @param {any} opts @param {any} handler */
	dispatch(opts, handler) {
		let host = '';
		try {
			host = new URL(opts.origin).hostname;
		} catch {}
		if (!GOOGLE.test(host)) return this.fallback.dispatch(opts, handler);
		if (this.proxy) return this.proxy.dispatch(opts, handler);
		if (!state.prefix) return this.fallback.dispatch(opts, handler);
		const key = egressContext.getStore()?.sid ?? 'anonymous';
		return agentFor(addressFor(key)).dispatch(opts, handler);
	}

	close() {
		return Promise.all([this.fallback.close(), this.proxy?.close(), ...[...state.agents.values()].map((a) => a.close())]).then(() => {});
	}

	destroy() {
		return Promise.all([this.fallback.destroy(), this.proxy?.destroy(), ...[...state.agents.values()].map((a) => a.destroy())]).then(() => {});
	}
}

async function publicPrefix() {
	const probe = new Agent({ connect: { family: 6 } });
	try {
		const res = await fetch('https://ifconfig.me/ip', /** @type {any} */ ({ dispatcher: probe, signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'curl/8' } }));
		const ip = (await res.text()).trim();
		if (isIP(ip) !== 6) throw new Error(`ifconfig.me answered ${ip.slice(0, 60)}`);
		return expand(ip).slice(0, 4).join(':');
	} finally {
		probe.close().catch(() => {});
	}
}

const DEFAULT_PROXY_WORKER = 'https://viewtu.be';

async function start() {
	const base = getGlobalDispatcher();
	const workerToken = process.env.VIEWTUBE_PROXY_TOKEN ?? '';
	const workerUrl = process.env.VIEWTUBE_PROXY_WORKER?.trim() || (workerToken ? DEFAULT_PROXY_WORKER : '');
	const proxyUrl = process.env.VIEWTUBE_PROXY?.trim();
	const rotation = process.env.VIEWTUBE_IPV6_ROTATION === '1';

	/** @type {Dispatcher | null} */
	let proxy = null;
	if (workerUrl) {
		try {
			const timeoutMs = Math.max(1_000, Number(process.env.VIEWTUBE_PROXY_TIMEOUT_MS) || 8_000);
			const cooldownMs = Math.max(1_000, Number(process.env.VIEWTUBE_PROXY_COOLDOWN_MS) || 15_000);
			const allowFallback = process.env.VIEWTUBE_PROXY_FALLBACK !== '0';
			proxy = new WorkerProxyDispatcher(workerUrl, workerToken, base, { timeoutMs, cooldownMs, allowFallback });
			console.log(`[egress] YouTube traffic goes through proxy worker (${new URL(workerUrl).host}, fallback=${allowFallback ? 'on' : 'off'})`);
		} catch (e) {
			console.error('[egress] invalid VIEWTUBE_PROXY_WORKER:', /** @type {Error} */ (e).message);
		}
	} else if (proxyUrl) {
		proxy = new ProxyAgent(proxyUrl);
		console.log('[egress] YouTube traffic goes through the configured proxy');
	}

	setGlobalDispatcher(new Router(base, proxy));
	if (!rotation || proxy) return;
	try {
		const fixed = process.env.VIEWTUBE_IPV6_PREFIX;
		state.prefix = fixed ? expand(`${fixed.split('/')[0].replace(/::$/, '')}::`).slice(0, 4).join(':') : await publicPrefix();
		const test = addressFor('selftest');
		const seen = await (await fetch('https://ifconfig.me/ip', /** @type {any} */ ({ dispatcher: agentFor(test), signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'curl/8' } }))).text();
		if (expand(seen.trim()).join(':') !== expand(test).join(':')) throw new Error(`sent from ${test} but the internet saw ${seen.trim().slice(0, 60)}; is net.ipv6.ip_nonlocal_bind set to 1 on the host?`);
		console.log(`[egress] rotating YouTube traffic across ${state.prefix}::/64`);
	} catch (e) {
		console.error('[egress] IPv6 rotation is off:', /** @type {Error} */ (e).message);
		state.prefix = null;
	}
}

g.__viewtubeEgress ??= start();
export const egressReady = /** @type {Promise<void>} */ (g.__viewtubeEgress);
