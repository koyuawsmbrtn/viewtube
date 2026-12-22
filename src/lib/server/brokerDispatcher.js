import { Dispatcher } from 'undici';
import { cancelJob, enqueueJob } from './proxyBroker.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * @param {any} body
 * @returns {Promise<Buffer | null>}
 */
async function collectBody(body) {
	if (body == null) return null;
	if (typeof body === 'string') return Buffer.from(body);
	if (Buffer.isBuffer(body)) return body;
	if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
	if (body instanceof ArrayBuffer) return Buffer.from(body);
	if (typeof body.arrayBuffer === 'function') return Buffer.from(await body.arrayBuffer());
	if (body[Symbol.asyncIterator] || body[Symbol.iterator]) {
		/** @type {Buffer[]} */
		const parts = [];
		for await (const chunk of body) parts.push(Buffer.from(chunk));
		return Buffer.concat(parts);
	}
	throw new Error('Unsupported request body for proxy worker');
}

/**
 * @typedef {{
 *   aborted: boolean,
 *   finished: boolean,
 *   delegated: boolean,
 *   paused: boolean,
 *   jobId: string | null,
 *   reason: Error | null,
 *   wake: (() => void) | null,
 *   fallbackAbort: ((err?: Error) => void) | null
 * }} Flow
 */

export class BrokerDispatcher extends Dispatcher {
	/**
	 * @param {{ dispatch: (opts: any, handler: any) => boolean }} fallback
	 * @param {{ timeoutMs?: number, allowFallback?: boolean, context?: () => { worker?: string | null } | undefined }} [opts]
	 */
	constructor(fallback, opts = {}) {
		super();
		this.fallback = fallback;
		this.context = opts.context;
		this.timeoutMs = opts.timeoutMs ?? 15_000;
		this.allowFallback = opts.allowFallback ?? true;
	}

	/** @param {any} opts @param {any} handler */
	dispatch(opts, handler) {
		/** @type {Flow} */
		const flow = { aborted: false, finished: false, delegated: false, paused: false, jobId: null, reason: null, wake: null, fallbackAbort: null };
		const fail = (/** @type {Error} */ err) => {
			if (flow.finished) return;
			flow.finished = true;
			handler.onError?.(err);
		};
		handler.onConnect?.((/** @type {Error | undefined} */ err) => {
			if (flow.aborted || flow.finished) return;
			flow.aborted = true;
			flow.reason = err ?? new Error('Request aborted');
			if (flow.delegated) {
				flow.fallbackAbort?.(flow.reason);
				return;
			}
			if (flow.jobId) cancelJob(flow.jobId);
			const wake = flow.wake;
			flow.wake = null;
			wake?.();
			fail(flow.reason);
		});
		this.run(opts, handler, flow, fail, this.context?.()).catch(fail);
		return true;
	}

	/**
	 * @param {any} opts
	 * @param {any} handler
	 * @param {Flow} flow
	 * @param {(err: Error) => void} fail
	 * @param {{ worker?: string | null }} [ctx]
	 */
	async run(opts, handler, flow, fail, ctx) {
		const url = new URL(opts.path, opts.origin).href;
		const method = String(opts.method ?? 'GET').toUpperCase();
		const body = await collectBody(opts.body);
		if (flow.aborted) return;
		flow.jobId = enqueueJob({
			method,
			url,
			headers: opts.headers,
			body,
			timeoutMs: this.timeoutMs,
			pinned: ctx?.worker ?? null,
			onClaim: (workerId) => {
				if (ctx && !ctx.worker) ctx.worker = workerId;
			},
			onResponse: (status, headers, statusText, stream) => this.relay(handler, flow, status, headers, statusText, stream),
			onError: (err, retryable) => {
				if (flow.aborted || flow.finished || flow.delegated) return;
				if (retryable && this.allowFallback && (SAFE_METHODS.has(method) || !err.claimed)) {
					this.delegate({ ...opts, body }, handler, flow);
					return;
				}
				fail(err);
			}
		});
	}

	/**
	 * @param {any} opts
	 * @param {any} handler
	 * @param {Flow} flow
	 */
	delegate(opts, handler, flow) {
		flow.delegated = true;
		this.fallback.dispatch(opts, {
			onConnect: (/** @type {(err?: Error) => void} */ abort) => {
				flow.fallbackAbort = abort;
				if (flow.aborted) abort(flow.reason ?? undefined);
			},
			onResponseStarted: () => handler.onResponseStarted?.(),
			onHeaders: (/** @type {any[]} */ ...args) => handler.onHeaders?.(...args) ?? true,
			onData: (/** @type {Buffer} */ chunk) => handler.onData?.(chunk) ?? true,
			onComplete: (/** @type {any} */ trailers) => {
				if (flow.finished) return;
				flow.finished = true;
				handler.onComplete?.(trailers);
			},
			onError: (/** @type {Error} */ err) => {
				if (flow.finished) return;
				flow.finished = true;
				handler.onError?.(err);
			}
		});
	}

	/**
	 * @param {any} handler
	 * @param {Flow} flow
	 * @param {number} status
	 * @param {[string, string][]} headers
	 * @param {string} statusText
	 * @param {ReadableStream<Uint8Array> | null} stream
	 */
	async relay(handler, flow, status, headers, statusText, stream) {
		if (flow.aborted || flow.finished) {
			await stream?.cancel().catch(() => {});
			return;
		}
		/** @type {Buffer[]} */
		const raw = [];
		for (const [k, v] of headers) raw.push(Buffer.from(k, 'latin1'), Buffer.from(v, 'latin1'));
		const resume = () => {
			flow.paused = false;
			const wake = flow.wake;
			flow.wake = null;
			wake?.();
		};
		handler.onResponseStarted?.();
		if (handler.onHeaders?.(status, raw, resume, statusText) === false) flow.paused = true;

		const reader = stream?.getReader();
		try {
			while (reader && !flow.aborted) {
				while (flow.paused && !flow.aborted) await new Promise((r) => (flow.wake = /** @type {() => void} */ (r)));
				if (flow.aborted) break;
				const { done, value } = await reader.read();
				if (done || flow.aborted) break;
				if (value.byteLength && handler.onData?.(Buffer.from(value.buffer, value.byteOffset, value.byteLength)) === false) flow.paused = true;
			}
		} finally {
			if (flow.aborted) await reader?.cancel().catch(() => {});
			reader?.releaseLock();
		}
		if (flow.aborted || flow.finished) return;
		flow.finished = true;
		handler.onComplete?.([]);
	}

	close() {
		return Promise.resolve();
	}

	destroy() {
		return Promise.resolve();
	}
}
