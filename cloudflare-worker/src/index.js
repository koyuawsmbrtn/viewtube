const ALLOWED_HOST =
	/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|ggpht\.com|google\.com|googleapis\.com|googleusercontent\.com)$/i;

const HOP_BY_HOP = new Set([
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
	'cf-connecting-ip',
	'cf-ipcountry',
	'cf-ray',
	'cf-visitor',
	'cf-worker',
	'x-forwarded-for',
	'x-forwarded-host',
	'x-forwarded-proto',
	'x-real-ip'
]);

const RESPONSE_DROP = new Set([
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade'
]);

const MAX_CHUNK_BYTES = 256 * 1024;
const DEFAULT_HEADER_TIMEOUT_MS = 8_000;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_PENDING = 128;
const WORKER_COOLDOWN_MS = 10_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Constant-time string comparison.
 * @param {string} a
 * @param {string} b
 */
function timingSafeEqual(a, b) {
	const ab = encoder.encode(a);
	const bb = encoder.encode(b);
	if (ab.length !== bb.length) return false;
	let diff = 0;
	for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
	return diff === 0;
}

/**
 * @param {Request} request
 * @param {string | undefined} expected
 * @param {boolean} allowQuery
 */
function authorized(request, expected, allowQuery = false) {
	if (!expected) return { ok: false, status: 500, message: 'PROXY_TOKEN is not configured' };
	let provided = request.headers.get('x-proxy-token') ?? '';
	if (!provided) {
		const auth = request.headers.get('authorization') ?? '';
		if (auth.toLowerCase().startsWith('bearer ')) provided = auth.slice(7).trim();
	}
	if (!provided && allowQuery) {
		provided = new URL(request.url).searchParams.get('token') ?? '';
	}
	if (!provided || !timingSafeEqual(provided, expected)) {
		return { ok: false, status: 401, message: 'Unauthorized' };
	}
	return { ok: true, status: 200, message: '' };
}

/** @param {string} raw */
function validateTarget(raw) {
	let target;
	try {
		target = new URL(raw);
	} catch {
		return null;
	}
	if (target.protocol !== 'https:') return null;
	if (target.port && target.port !== '443') return null;
	if (!ALLOWED_HOST.test(target.hostname)) return null;
	return target;
}

/** @param {string} id @param {Uint8Array} payload */
function encodeDataFrame(id, payload) {
	const idBytes = encoder.encode(id);
	const frame = new Uint8Array(1 + idBytes.byteLength + payload.byteLength);
	frame[0] = idBytes.byteLength;
	frame.set(idBytes, 1);
	frame.set(payload, 1 + idBytes.byteLength);
	return frame;
}

/** @param {ArrayBuffer | Uint8Array} raw */
function decodeDataFrame(raw) {
	const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
	if (bytes.byteLength < 2) return null;
	const idLen = bytes[0];
	if (bytes.byteLength < 1 + idLen) return null;
	const id = decoder.decode(bytes.subarray(1, 1 + idLen));
	const payload = bytes.subarray(1 + idLen);
	return { id, payload };
}

/** @param {Headers} headers */
function forwardRequestHeaders(headers) {
	/** @type {[string, string][]} */
	const out = [];
	for (const [k, v] of headers) {
		if (!HOP_BY_HOP.has(k.toLowerCase())) out.push([k, v]);
	}
	return out;
}

/** @param {unknown} message @param {number} status */
function jsonError(message, status) {
	return new Response(JSON.stringify({ error: message }), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
	});
}

/**
 * @param {Request} request
 * @param {URL} target
 */
async function proxyDirect(request, target) {
	const headers = new Headers();
	for (const [k, v] of forwardRequestHeaders(request.headers)) headers.append(k, v);
	const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
	const res = await fetch(target.href, {
		method: request.method,
		headers,
		body: hasBody ? request.body : undefined,
		redirect: 'manual',
		signal: request.signal
	});
	const out = new Headers();
	for (const [k, v] of res.headers) {
		if (!RESPONSE_DROP.has(k.toLowerCase())) out.append(k, v);
	}
	out.set('x-viewtube-proxy-via', 'direct');
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

/**
 * @typedef {{
 *   ws: WebSocket,
 *   workerId: string,
 *   resolve: (res: Response) => void,
 *   reject: (err: Error & { status?: number, retryable?: boolean }) => void,
 *   controller: ReadableStreamDefaultController<Uint8Array> | null,
 *   started: boolean,
 *   closed: boolean,
 *   headerTimer: ReturnType<typeof setTimeout> | null,
 *   idleTimer: ReturnType<typeof setTimeout> | null,
 *   cleanupAbort: (() => void) | null
 * }} PendingRequest
 */

/**
 * @typedef {{
 *   id: string,
 *   inFlight: number,
 *   cooldownUntil: number,
 *   failures: number
 * }} WorkerMeta
 */

export class ProxyRelay {
	/**
	 * @param {DurableObjectState} ctx
	 * @param {Record<string, any>} env
	 */
	constructor(ctx, env) {
		this.ctx = ctx;
		this.env = env;
		/** @type {Map<string, PendingRequest>} */
		this.pending = new Map();
		/** @type {Map<WebSocket, WorkerMeta>} */
		this.meta = new Map();
		this.rr = 0;

		if (typeof ctx.setWebSocketAutoResponse === 'function' && typeof WebSocketRequestResponsePair === 'function') {
			ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		}
	}

	/** @param {WebSocket} ws */
	#metaFor(ws) {
		let m = this.meta.get(ws);
		if (!m) {
			const att = ws.deserializeAttachment?.() ?? {};
			m = { id: att.id ?? crypto.randomUUID(), inFlight: 0, cooldownUntil: 0, failures: 0 };
			this.meta.set(ws, m);
		}
		return m;
	}

	#connectedSockets() {
		const sockets = this.ctx.getWebSockets();
		/** @type {WebSocket[]} */
		const open = [];
		for (const ws of sockets) {
			if (ws.readyState === WebSocket.OPEN) open.push(ws);
			else this.meta.delete(ws);
		}
		return open;
	}

	/** @param {Set<WebSocket>} exclude */
	#pickWorker(exclude) {
		const now = Date.now();
		const open = this.#connectedSockets().filter((ws) => !exclude.has(ws));
		if (!open.length) return null;

		const healthy = open.filter((ws) => this.#metaFor(ws).cooldownUntil <= now);
		const pool = healthy.length ? healthy : open;

		let best = pool[this.rr % pool.length];
		let bestLoad = this.#metaFor(best).inFlight;
		for (let i = 1; i < pool.length; i++) {
			const ws = pool[(this.rr + i) % pool.length];
			const load = this.#metaFor(ws).inFlight;
			if (load < bestLoad) {
				best = ws;
				bestLoad = load;
			}
		}
		this.rr = (this.rr + 1) % 1_000_000;
		return best;
	}

	/** @param {WebSocket} ws @param {any} msg */
	#sendJson(ws, msg) {
		try {
			if (ws.readyState === WebSocket.OPEN) {
				ws.send(JSON.stringify(msg));
				return true;
			}
		} catch {}
		return false;
	}

	/** @param {string} id @param {PendingRequest} entry */
	#cleanupTimers(entry) {
		if (entry.headerTimer) {
			clearTimeout(entry.headerTimer);
			entry.headerTimer = null;
		}
		if (entry.idleTimer) {
			clearTimeout(entry.idleTimer);
			entry.idleTimer = null;
		}
		if (entry.cleanupAbort) {
			entry.cleanupAbort();
			entry.cleanupAbort = null;
		}
	}

	/** @param {string} id @param {Error & { status?: number, retryable?: boolean }} err @param {boolean} markDegraded */
	#failPending(id, err, markDegraded = false) {
		const entry = this.pending.get(id);
		if (!entry) return;
		this.pending.delete(id);
		this.#cleanupTimers(entry);
		const meta = this.meta.get(entry.ws);
		if (meta) {
			meta.inFlight = Math.max(0, meta.inFlight - 1);
			if (markDegraded) {
				meta.failures += 1;
				meta.cooldownUntil = Date.now() + Math.min(WORKER_COOLDOWN_MS * meta.failures, 60_000);
			}
		}
		entry.closed = true;
		if (!entry.started) {
			entry.reject(err);
		} else {
			try {
				entry.controller?.error(err);
			} catch {}
		}
	}

	/** @param {string} id */
	#finishPending(id) {
		const entry = this.pending.get(id);
		if (!entry) return;
		this.pending.delete(id);
		this.#cleanupTimers(entry);
		const meta = this.meta.get(entry.ws);
		if (meta) {
			meta.inFlight = Math.max(0, meta.inFlight - 1);
			meta.failures = 0;
			meta.cooldownUntil = 0;
		}
		entry.closed = true;
		try {
			entry.controller?.close();
		} catch {}
	}

	/** @param {string} id @param {PendingRequest} entry */
	#resetIdleTimer(id, entry) {
		const idleMs = Number(this.env.IDLE_TIMEOUT_MS) || DEFAULT_IDLE_TIMEOUT_MS;
		if (entry.idleTimer) clearTimeout(entry.idleTimer);
		entry.idleTimer = setTimeout(() => {
			this.#sendJson(entry.ws, { type: 'cancel', id });
			this.#failPending(id, Object.assign(new Error('Worker stream timed out'), { status: 504 }), true);
		}, idleMs);
	}

	/** @param {Request} request */
	async fetch(request) {
		const url = new URL(request.url);

		if (url.pathname === '/health' || url.pathname === '/proxy-health') {
			return new Response(
				JSON.stringify({ ok: true, connectedWorkers: this.#connectedSockets().length, pending: this.pending.size }),
				{ headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }
			);
		}

		if (url.pathname === '/connect') {
			if ((request.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') {
				return jsonError('Expected WebSocket upgrade', 426);
			}
			const pair = new WebSocketPair();
			const [client, server] = Object.values(pair);
			const id = url.searchParams.get('id')?.slice(0, 48) || crypto.randomUUID();
			this.ctx.acceptWebSocket(server);
			server.serializeAttachment?.({ id });
			this.meta.set(server, { id, inFlight: 0, cooldownUntil: 0, failures: 0 });
			return new Response(null, { status: 101, webSocket: client });
		}

		if (url.pathname === '/proxy') {
			return this.#handleProxy(request, url);
		}

		return jsonError('Not found', 404);
	}

	/**
	 * @param {Request} request
	 * @param {URL} url
	 */
	async #handleProxy(request, url) {
		const target = validateTarget(url.searchParams.get('url') ?? '');
		if (!target) return jsonError('Invalid or disallowed target URL', 400);

		const maxPending = Number(this.env.MAX_PENDING) || DEFAULT_MAX_PENDING;
		if (this.pending.size >= maxPending) {
			return jsonError('Proxy relay overloaded', 429);
		}

		const canFailover = request.method === 'GET' || request.method === 'HEAD';
		/** @type {Set<WebSocket>} */
		const tried = new Set();
		const maxAttempts = canFailover ? 2 : 1;
		/** @type {(Error & { status?: number }) | null} */
		let lastError = null;

		for (let attempt = 0; attempt < maxAttempts; attempt++) {
			const ws = this.#pickWorker(tried);
			if (!ws) break;
			tried.add(ws);
			try {
				return await this.#forwardViaWorker(ws, request, target);
			} catch (err) {
				const e = /** @type {Error & { status?: number, retryable?: boolean }} */ (err);
				lastError = e;
				if (!canFailover || !e.retryable) break;
			}
		}

		if (this.env.ALLOW_DIRECT === 'true') {
			return proxyDirect(request, target);
		}

		if (lastError) {
			return jsonError(lastError.message, lastError.status ?? 502);
		}
		return jsonError('No proxy worker connected', 503);
	}

	/**
	 * @param {WebSocket} ws
	 * @param {Request} request
	 * @param {URL} target
	 * @returns {Promise<Response>}
	 */
	#forwardViaWorker(ws, request, target) {
		const id = crypto.randomUUID();
		const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body != null;
		const headerTimeoutMs = Number(this.env.HEADER_TIMEOUT_MS) || DEFAULT_HEADER_TIMEOUT_MS;
		const meta = this.#metaFor(ws);

		return new Promise((resolve, reject) => {
			/** @type {PendingRequest} */
			const entry = {
				ws,
				workerId: meta.id,
				resolve,
				reject,
				controller: null,
				started: false,
				closed: false,
				headerTimer: null,
				idleTimer: null,
				cleanupAbort: null
			};

			const onAbort = () => {
				if (entry.closed) return;
				this.#sendJson(ws, { type: 'cancel', id });
				this.#failPending(id, Object.assign(new Error('Client disconnected'), { status: 499 }), false);
			};

			entry.cleanupAbort = () => request.signal.removeEventListener('abort', onAbort);

			entry.headerTimer = setTimeout(() => {
				this.#sendJson(ws, { type: 'cancel', id });
				this.#failPending(
					id,
					Object.assign(new Error('Proxy worker response timed out'), { status: 504, retryable: true }),
					true
				);
			}, headerTimeoutMs);

			this.pending.set(id, entry);
			meta.inFlight += 1;

			if (request.signal.aborted) {
				onAbort();
				return;
			}
			request.signal.addEventListener('abort', onAbort, { once: true });

			const sent = this.#sendJson(ws, {
				type: 'req',
				id,
				method: request.method,
				url: target.href,
				headers: forwardRequestHeaders(request.headers),
				hasBody
			});

			if (!sent) {
				request.signal.removeEventListener('abort', onAbort);
				this.#failPending(
					id,
					Object.assign(new Error('Proxy worker socket unavailable'), { status: 503, retryable: true }),
					true
				);
				return;
			}

			if (hasBody && request.body) {
				this.#pumpRequestBody(ws, id, request.body, entry).catch(() => {
					this.#sendJson(ws, { type: 'cancel', id });
					this.#failPending(
						id,
						Object.assign(new Error('Failed to forward request body'), { status: 502 }),
						false
					);
				});
			}
		});
	}

	/**
	 * @param {WebSocket} ws
	 * @param {string} id
	 * @param {ReadableStream<Uint8Array>} body
	 * @param {PendingRequest} entry
	 */
	async #pumpRequestBody(ws, id, body, entry) {
		const reader = body.getReader();
		try {
			while (!entry.closed) {
				const { done, value } = await reader.read();
				if (done) break;
				if (!value?.byteLength) continue;
				for (let offset = 0; offset < value.byteLength; offset += MAX_CHUNK_BYTES) {
					if (entry.closed) return;
					const slice = value.subarray(offset, offset + MAX_CHUNK_BYTES);
					ws.send(encodeDataFrame(id, slice));
				}
			}
			if (!entry.closed) this.#sendJson(ws, { type: 'req_end', id });
		} finally {
			reader.releaseLock();
		}
	}

	/**
	 * @param {WebSocket} ws
	 * @param {string | ArrayBuffer} message
	 */
	async webSocketMessage(ws, message) {
		if (typeof message !== 'string') {
			const frame = decodeDataFrame(message);
			if (!frame) return;
			const entry = this.pending.get(frame.id);
			if (!entry || entry.ws !== ws || !entry.started || entry.closed) return;
			this.#resetIdleTimer(frame.id, entry);
			try {
				entry.controller?.enqueue(frame.payload);
			} catch {
				this.#sendJson(ws, { type: 'cancel', id: frame.id });
				this.#failPending(frame.id, Object.assign(new Error('Client stream closed'), { status: 499 }), false);
			}
			return;
		}

		if (message === 'ping') {
			try {
				ws.send('pong');
			} catch {}
			return;
		}

		/** @type {any} */
		let msg;
		try {
			msg = JSON.parse(message);
		} catch {
			return;
		}
		if (!msg || typeof msg.id !== 'string') return;
		const entry = this.pending.get(msg.id);
		if (!entry || entry.ws !== ws) return;

		if (msg.type === 'res' && !entry.started) {
			if (entry.headerTimer) {
				clearTimeout(entry.headerTimer);
				entry.headerTimer = null;
			}
			entry.started = true;
			const headers = new Headers();
			if (Array.isArray(msg.headers)) {
				for (const pair of msg.headers) {
					if (Array.isArray(pair) && pair.length === 2 && !RESPONSE_DROP.has(String(pair[0]).toLowerCase())) {
						headers.append(String(pair[0]), String(pair[1]));
					}
				}
			}
			headers.set('x-viewtube-proxy-via', 'worker');
			const stream = new ReadableStream({
				start: (controller) => {
					entry.controller = controller;
					this.#resetIdleTimer(msg.id, entry);
				},
				cancel: () => {
					if (entry.closed) return;
					this.#sendJson(ws, { type: 'cancel', id: msg.id });
					this.#failPending(msg.id, Object.assign(new Error('Client cancelled stream'), { status: 499 }), false);
				}
			});
			entry.resolve(
				new Response(msg.status === 204 || msg.status === 304 ? null : stream, {
					status: Number(msg.status) || 502,
					statusText: String(msg.statusText ?? ''),
					headers
				})
			);
			if (msg.status === 204 || msg.status === 304) {
				this.#finishPending(msg.id);
			}
			return;
		}

		if (msg.type === 'end') {
			this.#finishPending(msg.id);
			return;
		}

		if (msg.type === 'error') {
			this.#failPending(
				msg.id,
				Object.assign(new Error(String(msg.message ?? 'Upstream error')), {
					status: Number(msg.status) || 502,
					retryable: false
				}),
				false
			);
		}
	}

	/** @param {WebSocket} ws */
	#dropWorker(ws) {
		this.meta.delete(ws);
		for (const [id, entry] of [...this.pending]) {
			if (entry.ws === ws) {
				this.#failPending(
					id,
					Object.assign(new Error('Proxy worker disconnected'), { status: 503, retryable: true }),
					false
				);
			}
		}
	}

	/** @param {WebSocket} ws */
	async webSocketClose(ws) {
		this.#dropWorker(ws);
	}

	/** @param {WebSocket} ws */
	async webSocketError(ws) {
		this.#dropWorker(ws);
	}
}

export default {
	/**
	 * @param {Request} request
	 * @param {Record<string, any>} env
	 */
	async fetch(request, env) {
		const url = new URL(request.url);

		if (request.method === 'OPTIONS') {
			return new Response(null, {
				status: 204,
				headers: {
					'access-control-allow-origin': '*',
					'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
					'access-control-allow-headers': 'content-type, range, x-proxy-token, authorization'
				}
			});
		}

		if (url.pathname === '/health' || url.pathname === '/proxy-health') {
			const auth = authorized(request, env.PROXY_TOKEN, false);
			if (!auth.ok) {
				return new Response(JSON.stringify({ ok: true }), {
					status: 200,
					headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
				});
			}
			const stub = env.RELAY.get(env.RELAY.idFromName('global'));
			return stub.fetch(request);
		}

		if (url.pathname === '/connect') {
			const auth = authorized(request, env.PROXY_TOKEN, true);
			if (!auth.ok) return jsonError(auth.message, auth.status);
			const stub = env.RELAY.get(env.RELAY.idFromName('global'));
			return stub.fetch(request);
		}

		if (url.pathname === '/proxy') {
			const auth = authorized(request, env.PROXY_TOKEN, false);
			if (!auth.ok) return jsonError(auth.message, auth.status);
			const stub = env.RELAY.get(env.RELAY.idFromName('global'));
			return stub.fetch(request);
		}

		return jsonError('Not found', 404);
	}
};
