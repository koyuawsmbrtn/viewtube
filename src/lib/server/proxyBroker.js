import { randomUUID } from 'node:crypto';

const ONLINE_TTL_MS = 45_000;
const MAX_QUEUED = 128;
const DEFAULT_LONG_POLL_MS = 25_000;
const DEMOTE_MS = 15 * 60_000;
const DROP_REQUEST_HEADERS = new Set([
	'host',
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade',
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
	'upgrade'
]);

/**
 * @param {any} headers
 * @returns {[string, string][]}
 */
function normalizeRequestHeaders(headers) {
	/** @type {[string, string][]} */
	const out = [];
	if (Array.isArray(headers)) {
		for (let i = 0; i + 1 < headers.length; i += 2) {
			const k = String(headers[i]);
			if (!DROP_REQUEST_HEADERS.has(k.toLowerCase())) out.push([k, String(headers[i + 1])]);
		}
	} else if (headers && typeof headers === 'object') {
		for (const [k, v] of Object.entries(headers)) {
			if (v == null || DROP_REQUEST_HEADERS.has(k.toLowerCase())) continue;
			if (Array.isArray(v)) {
				for (const item of v) out.push([k, String(item)]);
			} else {
				out.push([k, String(v)]);
			}
		}
	}
	return out;
}

/**
 * @typedef {{
 *   id: string,
 *   hostname: string,
 *   arch: string,
 *   version: string,
 *   concurrency: number,
 *   inFlight: number,
 *   lastSeenAt: number,
 *   lastIp: string | null
 * }} WorkerInfo
 */

/**
 * @typedef {{
 *   id: string,
 *   method: string,
 *   url: string,
 *   headers: [string, string][],
 *   hasBody: boolean,
 *   body: any,
 *   status: 'queued' | 'claimed' | 'responding' | 'done' | 'cancelled' | 'error',
 *   workerId: string | null,
 *   pinned: string | null,
 *   onClaim: ((workerId: string) => void) | null,
 *   createdAt: number,
 *   headerTimer: ReturnType<typeof setTimeout> | null,
 *   onResponse: (status: number, headers: [string, string][], statusText: string, stream: ReadableStream<Uint8Array> | null) => Promise<void>,
 *   onError: (err: Error & { claimed?: boolean }, retryable: boolean) => void
 * }} ProxyJob
 */

/**
 * @typedef {{
 *   workers: Map<string, WorkerInfo>,
 *   queue: string[],
 *   jobs: Map<string, ProxyJob>,
 *   waiters: Map<(job: ProxyJob | null) => void, string>,
 *   cancelledByWorker: Map<string, Set<string>>,
 *   demoted: Map<string, number>
 * }} BrokerState
 */

const g = /** @type {any} */ (globalThis);
/** @type {BrokerState} */
const state = (g.__viewtubeProxyBroker ??= {
	workers: new Map(),
	queue: [],
	jobs: new Map(),
	waiters: new Map(),
	cancelledByWorker: new Map(),
	demoted: new Map()
});
if (!(state.waiters instanceof Map)) state.waiters = new Map();
state.demoted ??= new Map();

function pruneWorkers() {
	const now = Date.now();
	for (const [id, w] of state.workers) {
		if (now - w.lastSeenAt > ONLINE_TTL_MS * 4) {
			state.workers.delete(id);
			state.cancelledByWorker.delete(id);
		}
	}
}

export function onlineWorkers() {
	const now = Date.now();
	/** @type {WorkerInfo[]} */
	const list = [];
	for (const w of state.workers.values()) {
		if (now - w.lastSeenAt <= ONLINE_TTL_MS) list.push(w);
	}
	return list;
}

export function hasOnlineWorker() {
	const now = Date.now();
	for (const w of state.workers.values()) {
		if (now - w.lastSeenAt <= ONLINE_TTL_MS) return true;
	}
	return false;
}

/**
 * @param {{ id?: unknown, hostname?: unknown, arch?: unknown, version?: unknown, concurrency?: unknown, inFlight?: unknown }} payload
 * @param {string | null} ip
 */
export function recordHeartbeat(payload, ip) {
	pruneWorkers();
	const rawId = typeof payload?.id === 'string' ? payload.id.trim().slice(0, 64) : '';
	const id = rawId && /^[\w.:-]+$/.test(rawId) ? rawId : 'worker-default';
	const prev = state.workers.get(id);
	/** @type {WorkerInfo} */
	const info = {
		id,
		hostname: typeof payload?.hostname === 'string' ? payload.hostname.slice(0, 128) : prev?.hostname ?? '',
		arch: typeof payload?.arch === 'string' ? payload.arch.slice(0, 32) : prev?.arch ?? '',
		version: typeof payload?.version === 'string' ? payload.version.slice(0, 32) : prev?.version ?? '',
		concurrency: Math.max(1, Math.min(256, Number(payload?.concurrency) || prev?.concurrency || 1)),
		inFlight: Math.max(0, Number(payload?.inFlight) || 0),
		lastSeenAt: Date.now(),
		lastIp: ip ?? prev?.lastIp ?? null
	};
	state.workers.set(id, info);

	const cancelled = state.cancelledByWorker.get(id);
	const cancelJobIds = cancelled ? [...cancelled] : [];
	if (cancelled) cancelled.clear();
	return { workerId: id, cancelJobIds };
}

/**
 * @param {string} workerId
 * @param {ProxyJob} job
 */
function markClaimed(workerId, job) {
	job.status = 'claimed';
	job.workerId = workerId;
	const w = state.workers.get(workerId);
	if (w) w.lastSeenAt = Date.now();
	job.onClaim?.(workerId);
}

/** @param {string} id */
function isOnline(id) {
	const w = state.workers.get(id);
	return !!w && Date.now() - w.lastSeenAt <= ONLINE_TTL_MS;
}

/** @param {string} id */
function isDemoted(id) {
	const until = state.demoted.get(id);
	if (until && until <= Date.now()) state.demoted.delete(id);
	return !!until && until > Date.now();
}

/** @param {string} id */
function healthyAlternative(id) {
	for (const w of onlineWorkers()) if (w.id !== id && !isDemoted(w.id)) return true;
	return false;
}

/** @param {string | null | undefined} id */
export function demoteWorker(id) {
	if (!id || !state.workers.has(id)) return;
	state.demoted.set(id, Date.now() + DEMOTE_MS);
	console.log(`[proxy] worker ${id} got a soft block from YouTube, preferring other workers for ${DEMOTE_MS / 60_000} minutes`);
}

/** @param {ProxyJob} job @param {string} workerId */
function mayClaim(job, workerId) {
	if (job.pinned && isOnline(job.pinned)) return job.pinned === workerId;
	return !isDemoted(workerId) || !healthyAlternative(workerId);
}

/** @param {string} workerId */
function nextQueuedJob(workerId) {
	for (let i = 0; i < state.queue.length; i++) {
		const job = state.jobs.get(state.queue[i]);
		if (!job || job.status !== 'queued') {
			state.queue.splice(i--, 1);
			continue;
		}
		if (!mayClaim(job, workerId)) continue;
		state.queue.splice(i, 1);
		return job;
	}
	return null;
}

/**
 * @param {string} workerId
 * @param {AbortSignal} signal
 * @param {number} [timeoutMs]
 */
export function waitForJob(workerId, signal, timeoutMs = DEFAULT_LONG_POLL_MS) {
	const immediate = nextQueuedJob(workerId);
	if (immediate) {
		markClaimed(workerId, immediate);
		return Promise.resolve(serializeJob(immediate));
	}
	if (signal.aborted) return Promise.resolve(null);

	return new Promise((resolve) => {
		let settled = false;
		/** @param {ProxyJob | null} job */
		const done = (job) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			state.waiters.delete(waiter);
			signal.removeEventListener('abort', onAbort);
			if (job) {
				markClaimed(workerId, job);
				resolve(serializeJob(job));
			} else {
				resolve(null);
			}
		};
		const waiter = (/** @type {ProxyJob | null} */ job) => done(job);
		const onAbort = () => done(null);
		const timer = setTimeout(() => done(null), timeoutMs);
		state.waiters.set(waiter, workerId);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}

/** @param {ProxyJob} job */
function serializeJob(job) {
	return {
		id: job.id,
		method: job.method,
		url: job.url,
		headers: job.headers,
		hasBody: job.hasBody
	};
}

/** @param {ProxyJob} job */
function cleanupJob(job) {
	if (job.headerTimer) {
		clearTimeout(job.headerTimer);
		job.headerTimer = null;
	}
	state.jobs.delete(job.id);
}

/** @param {string} id */
export function cancelJob(id) {
	const job = state.jobs.get(id);
	if (!job || job.status === 'done' || job.status === 'cancelled' || job.status === 'error') return;
	const prevWorker = job.workerId;
	job.status = 'cancelled';
	cleanupJob(job);
	if (prevWorker) {
		let set = state.cancelledByWorker.get(prevWorker);
		if (!set) {
			set = new Set();
			state.cancelledByWorker.set(prevWorker, set);
		}
		if (set.size > 256) set.clear();
		set.add(id);
	}
}

/**
 * @param {{
 *   method: string,
 *   url: string,
 *   headers: any,
 *   body: any,
 *   timeoutMs: number,
 *   pinned?: string | null,
 *   onClaim?: (workerId: string) => void,
 *   onResponse: ProxyJob['onResponse'],
 *   onError: ProxyJob['onError']
 * }} opts
 */
export function enqueueJob(opts) {
	if (!hasOnlineWorker()) {
		queueMicrotask(() => opts.onError(new Error('No proxy worker online'), true));
		return null;
	}
	if (state.queue.length >= MAX_QUEUED) {
		queueMicrotask(() => opts.onError(new Error('Proxy job queue full'), true));
		return null;
	}

	const id = randomUUID();
	const hasBody = opts.method !== 'GET' && opts.method !== 'HEAD' && opts.body != null;
	/** @type {ProxyJob} */
	const job = {
		id,
		method: opts.method,
		url: opts.url,
		headers: normalizeRequestHeaders(opts.headers),
		hasBody,
		body: hasBody ? opts.body : null,
		status: 'queued',
		workerId: null,
		pinned: opts.pinned && isOnline(opts.pinned) ? opts.pinned : null,
		onClaim: opts.onClaim ?? null,
		createdAt: Date.now(),
		headerTimer: null,
		onResponse: opts.onResponse,
		onError: opts.onError
	};

	job.headerTimer = setTimeout(() => {
		if (job.status === 'queued' || job.status === 'claimed') {
			const claimed = job.status === 'claimed';
			cancelJob(id);
			job.onError(Object.assign(new Error('Proxy worker timed out before sending response'), { claimed }), true);
		}
	}, opts.timeoutMs);

	state.jobs.set(id, job);

	let handed = false;
	for (const [waiter, workerId] of state.waiters) {
		if (!mayClaim(job, workerId)) continue;
		waiter(job);
		handed = true;
		break;
	}
	if (!handed) state.queue.push(id);

	return id;
}

/** @param {string} id */
export function takeJobBody(id) {
	const job = state.jobs.get(id);
	if (!job || job.status === 'cancelled' || !job.hasBody) return { found: false, body: null };
	const body = job.body;
	job.body = null;
	return { found: true, body };
}

/**
 * @param {string} id
 * @param {Request} request
 */
export async function deliverResponse(id, request) {
	const job = state.jobs.get(id);
	if (!job || (job.status !== 'claimed' && job.status !== 'queued')) {
		return { ok: false, status: job?.status === 'cancelled' ? 409 : 404, message: 'Job not active' };
	}

	if (job.headerTimer) {
		clearTimeout(job.headerTimer);
		job.headerTimer = null;
	}
	job.status = 'responding';

	const status = Math.min(599, Math.max(100, Number(request.headers.get('x-proxy-status')) || 502));
	const statusText = request.headers.get('x-proxy-status-text') ?? '';
	/** @type {[string, string][]} */
	let headers = [];
	const encoded = request.headers.get('x-proxy-headers') ?? '';
	if (encoded) {
		try {
			const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
			if (Array.isArray(parsed)) {
				headers = parsed
					.filter((pair) => Array.isArray(pair) && pair.length === 2 && !DROP_RESPONSE_HEADERS.has(String(pair[0]).toLowerCase()))
					.map(([k, v]) => [String(k), String(v)]);
			}
		} catch {}
	}

	try {
		await job.onResponse(status, headers, statusText, request.body);
		if (job.status === 'responding') job.status = 'done';
		return { ok: true, status: 204, message: '' };
	} catch (err) {
		if (job.status === 'responding') {
			job.status = 'error';
			job.onError(/** @type {Error} */ (err), false);
		}
		return { ok: false, status: 500, message: 'Failed to stream response' };
	} finally {
		cleanupJob(job);
	}
}

/**
 * @param {string} id
 * @param {number} status
 * @param {string} message
 */
export function deliverError(id, status, message) {
	const job = state.jobs.get(id);
	if (!job || (job.status !== 'claimed' && job.status !== 'queued')) return false;
	job.status = 'error';
	cleanupJob(job);
	job.onError(Object.assign(new Error(message || 'Proxy worker request failed'), { status: status || 502 }), false);
	return true;
}

export function brokerHealth() {
	const workers = onlineWorkers().map((w) => ({
		id: w.id,
		hostname: w.hostname,
		arch: w.arch,
		version: w.version,
		concurrency: w.concurrency,
		inFlight: w.inFlight,
		lastSeenMsAgo: Math.max(0, Date.now() - w.lastSeenAt)
	}));
	return {
		ok: true,
		onlineWorkers: workers.length,
		queuedJobs: state.queue.length,
		pendingJobs: state.jobs.size,
		workers
	};
}
