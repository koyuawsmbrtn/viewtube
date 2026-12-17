import { createSegmentCacheKeyFromMetadata, getUniqueFormatId } from 'googlevideo/utils';
import { SabrUmpProcessor } from 'googlevideo/sabr-streaming-adapter';

/**
 * @typedef {import('googlevideo/sabr-streaming-adapter').SabrPlayerAdapter} SabrPlayerAdapter
 * @typedef {import('googlevideo/sabr-streaming-adapter').SabrRequestMetadata} SabrRequestMetadata
 * @typedef {import('googlevideo/shared-types').SabrFormat} SabrFormat
 */

/** @param {string} url */
function isGoogleVideo(url) {
	if (url.startsWith('sabr://')) return true;
	const [path, query = ''] = url.split('?');
	if (path.endsWith('/videoplayback')) {
		const p = new URLSearchParams(query);
		return p.get('source') === 'youtube' || p.has('sabr') || p.has('lsig') || p.has('expire');
	}
	if (path.includes('/videoplayback/')) {
		const parts = path.split('/');
		return ['videoplayback', 'sabr', 'lsig', 'expire'].some((x) => parts.includes(x));
	}
	return false;
}

/** @param {Headers} headers */
function plain(headers) {
	/** @type {Record<string, string>} */
	const out = {};
	headers.forEach((v, k) => (out[k.trim()] = v));
	return out;
}

export class ShakaAdapter {
	/** @type {any} */ #shaka;
	/** @type {any} */ #player = null;
	/** @type {any} */ #metadata = null;
	/** @type {any} */ #cache = null;
	/** @type {AbortController | undefined} */ #abort;
	/** @type {any} */ #requestFilter;
	/** @type {any} */ #responseFilter;

	/** @param {any} shaka */
	constructor(shaka) {
		this.#shaka = shaka;
	}

	/** @param {any} player @param {any} metadata @param {any} cache */
	initialize(player, metadata, cache) {
		this.#player = player;
		this.#metadata = metadata;
		this.#cache = cache;
		const engine = this.#shaka.net.NetworkingEngine;
		for (const scheme of ['http', 'https', 'sabr']) {
			engine.registerScheme(scheme, this.#parseRequest.bind(this), engine.PluginPriority.PREFERRED);
		}
	}

	/** @param {string} message @param {unknown} [info] */
	#recoverable(message, info) {
		const E = this.#shaka.util.Error;
		return new E(E.Severity.RECOVERABLE, E.Category.NETWORK, E.Code.HTTP_ERROR, message, { info });
	}

	/**
	 * @param {Record<string, string>} headers
	 * @param {ArrayBuffer | Uint8Array} data
	 * @param {number} status
	 * @param {string} uri
	 * @param {string} responseUrl
	 * @param {any} request
	 * @param {number} type
	 */
	#response(headers, data, status, uri, responseUrl, request, type) {
		if (status >= 200 && status <= 299 && status !== 202) {
			return { uri: responseUrl || uri, originalUri: uri, data, status, headers, originalRequest: request, fromCache: !!headers['x-shaka-from-cache'] };
		}
		/** @type {string | null} */
		let text = null;
		try {
			text = this.#shaka.util.StringUtils.fromBytesAutoDetect(data);
		} catch {}
		const E = this.#shaka.util.Error;
		const severity = status === 401 || status === 403 ? E.Severity.CRITICAL : E.Severity.RECOVERABLE;
		throw new E(severity, E.Category.NETWORK, E.Code.BAD_HTTP_STATUS, uri, status, text, headers, type, responseUrl || uri);
	}

	/**
	 * @param {string} uri
	 * @param {any} request
	 * @param {number} type
	 * @param {any} progress
	 * @param {any} headersReceived
	 * @param {any} config
	 */
	#parseRequest(uri, request, type, progress, headersReceived, config) {
		const headers = new Headers();
		for (const [k, v] of Object.entries(request.headers ?? {})) headers.append(k, /** @type {string} */ (v));
		const controller = new AbortController();
		this.#abort = controller;
		/** @type {RequestInit} */
		const init = {
			body: request.body || undefined,
			headers,
			method: request.method,
			signal: controller.signal,
			credentials: request.allowCrossSiteCredentials ? 'include' : undefined
		};
		const status = { canceled: false, timedOut: false };
		const pending = this.#request(uri, request, type, init, controller, status, progress, headersReceived, config.minBytesForProgressEvents || 0);
		const op = new this.#shaka.util.AbortableOperation(pending, () => {
			status.canceled = true;
			controller.abort();
			return Promise.resolve();
		});
		const timeout = request.retryParameters?.timeout;
		if (timeout) {
			const timer = new this.#shaka.util.Timer(() => {
				status.timedOut = true;
				controller.abort();
			});
			timer.tickAfter(timeout / 1000);
			op.finally(() => timer.stop());
		}
		return op;
	}

	/** @param {SabrRequestMetadata} meta @param {string} uri @param {any} request @param {any} progress @param {any} headersReceived @param {number} type */
	#fromCache(meta, uri, request, progress, headersReceived, type) {
		if (!meta.byteRange || !this.#cache) return null;
		const key = createSegmentCacheKeyFromMetadata(meta);
		let buffer = (meta.isInit ? this.#cache.getInitSegment(key) : this.#cache.getSegment(key))?.buffer;
		if (!buffer) return null;
		if (meta.isInit) buffer = buffer.slice(meta.byteRange.start, meta.byteRange.end + 1);
		const headers = {
			'content-type': meta.format?.mimeType?.split(';')[0] || '',
			'content-length': String(buffer.byteLength),
			'x-shaka-from-cache': 'true'
		};
		headersReceived(headers);
		progress(0, buffer.byteLength, 0);
		return this.#response(headers, buffer, 200, uri, uri, request, type);
	}

	/**
	 * @param {Response} response
	 * @param {SabrRequestMetadata} meta
	 * @param {string} uri
	 * @param {any} request
	 * @param {number} type
	 * @param {any} progress
	 * @param {AbortController} controller
	 * @param {number} minBytes
	 */
	async #ump(response, meta, uri, request, type, progress, controller, minBytes) {
		let lastTime = Date.now();
		const reader = new SabrUmpProcessor(meta, this.#cache);
		/** @param {any} result */
		const check = (result) => {
			if (!result.data && (!!meta.error || meta.streamInfo?.streamProtectionStatus?.status === 3) && !meta.streamInfo?.sabrContextUpdate) {
				throw this.#recoverable('Server streaming error', meta);
			}
		};
		const emptyOk = () => meta.isSABR && (meta.streamInfo?.redirect || meta.streamInfo?.sabrContextUpdate);
		/** @param {ArrayBuffer | Uint8Array | undefined} data */
		const done = (data) => this.#response(plain(response.headers), data || new ArrayBuffer(0), response.status, uri, response.url, request, type);
		try {
			if (!response.body) {
				const buffer = await response.arrayBuffer();
				progress(Date.now() - lastTime, buffer.byteLength, 0);
				const result = await reader.processChunk(new Uint8Array(buffer));
				if (result) {
					check(result);
					return done(result.data);
				}
				if (emptyOk()) return done(undefined);
				throw this.#recoverable('Empty response with no redirect information', meta);
			}
			const body = response.body.getReader();
			let loaded = 0;
			let lastLoaded = 0;
			/** @type {string | undefined} */
			let length;
			while (!controller.signal.aborted) {
				/** @type {ReadableStreamReadResult<Uint8Array>} */
				let chunk;
				try {
					chunk = await body.read();
				} catch {
					break;
				}
				if (chunk.done) {
					if (emptyOk()) return done(undefined);
					throw this.#recoverable('Empty response with no redirect information', meta);
				}
				const result = await reader.processChunk(chunk.value);
				const info = reader.getSegmentInfo();
				if (info) {
					length ??= info.mediaHeader.segmentLengthBytes;
					loaded += info.lastChunkSize || 0;
					info.lastChunkSize = 0;
				}
				const now = Date.now();
				const size = loaded - lastLoaded;
				if ((now - lastTime > 100 && size >= minBytes) || result) {
					if (result) check(result);
					if (length) {
						try {
							progress(now - lastTime, size, result ? 0 : parseInt(length) - loaded);
						} catch {
						} finally {
							lastLoaded = loaded;
							lastTime = now;
						}
					}
				}
				if (result) {
					controller.abort();
					return done(result.data);
				}
			}
			throw this.#recoverable('UMP stream ended without a result', meta);
		} finally {
			reader.dispose();
		}
	}

	/**
	 * @param {string} uri
	 * @param {any} request
	 * @param {number} type
	 * @param {RequestInit} init
	 * @param {AbortController} controller
	 * @param {{ canceled: boolean, timedOut: boolean }} status
	 * @param {any} progress
	 * @param {any} headersReceived
	 * @param {number} minBytes
	 */
	async #request(uri, request, type, init, controller, status, progress, headersReceived, minBytes) {
		const E = this.#shaka.util.Error;
		try {
			const meta = this.#metadata?.getRequestMetadata(uri);
			if (meta) {
				const cached = this.#fromCache(meta, uri, request, progress, headersReceived, type);
				if (cached) return cached;
			}
			const response = await fetch(uri, init);
			headersReceived(plain(response.headers));
			if (meta && init.method !== 'HEAD' && response.headers.get('content-type') === 'application/vnd.yt-ump') {
				return await this.#ump(response, meta, uri, request, type, progress, controller, minBytes);
			}
			const started = Date.now();
			const buffer = await response.arrayBuffer();
			progress(Date.now() - started, buffer.byteLength, 0);
			return this.#response(plain(response.headers), buffer, response.status, uri, response.url, request, type);
		} catch (error) {
			if (error instanceof E) throw error;
			if (status.canceled) throw new E(E.Severity.RECOVERABLE, E.Category.NETWORK, E.Code.OPERATION_ABORTED, uri, type);
			if (status.timedOut) throw new E(E.Severity.RECOVERABLE, E.Category.NETWORK, E.Code.TIMEOUT, uri, type);
			throw new E(E.Severity.RECOVERABLE, E.Category.NETWORK, E.Code.HTTP_ERROR, uri, error, type);
		}
	}

	getPlayerTime() {
		return this.#player?.getMediaElement()?.currentTime || 0;
	}

	getPlaybackRate() {
		return this.#player?.getPlaybackRate() ?? 1;
	}

	getBandwidthEstimate() {
		return this.#player?.getStats().estimatedBandwidth ?? 0;
	}

	/** @param {SabrFormat} active @param {SabrFormat[]} formats */
	getActiveTrackFormats(active, formats) {
		const variant = this.#player
			?.getVariantTracks()
			.find((/** @type {any} */ t) => getUniqueFormatId(active) === (active.width ? t.originalVideoId : t.originalAudioId));
		if (!variant) return { videoFormat: undefined, audioFormat: undefined };
		const byId = new Map(formats.map((f) => [getUniqueFormatId(f), f]));
		return {
			videoFormat: variant.originalVideoId ? byId.get(variant.originalVideoId) : undefined,
			audioFormat: variant.originalAudioId ? byId.get(variant.originalAudioId) : undefined
		};
	}

	/** @param {import('googlevideo/sabr-streaming-adapter').RequestFilter} interceptor */
	registerRequestInterceptor(interceptor) {
		const net = this.#player?.getNetworkingEngine();
		if (!net) return;
		const SEGMENT = this.#shaka.net.NetworkingEngine.RequestType.SEGMENT;
		this.#requestFilter = async (/** @type {number} */ type, /** @type {any} */ request, /** @type {any} */ context) => {
			if (type !== SEGMENT || !isGoogleVideo(request.uris[0])) return;
			const changed = await interceptor({
				headers: request.headers,
				url: request.uris[0],
				method: request.method,
				segment: { getStartTime: () => context?.segment?.getStartTime() ?? null, isInit: () => !context?.segment },
				body: request.body
			});
			if (changed) {
				request.uris = changed.url ? [changed.url] : request.uris;
				request.method = changed.method || request.method;
				request.headers = changed.headers || request.headers;
				request.body = changed.body || request.body;
			}
		};
		net.registerRequestFilter(this.#requestFilter);
	}

	/** @param {import('googlevideo/sabr-streaming-adapter').ResponseFilter} interceptor */
	registerResponseInterceptor(interceptor) {
		const net = this.#player?.getNetworkingEngine();
		if (!net) return;
		const Engine = this.#shaka.net.NetworkingEngine;
		this.#responseFilter = async (/** @type {number} */ type, /** @type {any} */ response, /** @type {any} */ context) => {
			if (type !== Engine.RequestType.SEGMENT || !isGoogleVideo(response.uri)) return;
			const changed = await interceptor({
				url: response.originalRequest.uris[0],
				method: response.originalRequest.method,
				headers: response.headers,
				data: response.data,
				makeRequest: async (url, headers) => {
					const redirect = Engine.makeRequest([url], this.#player.getConfiguration().streaming.retryParameters);
					Object.assign(redirect.headers, headers);
					const res = await net.request(type, redirect, context).promise;
					return { url: res.uri, method: res.originalRequest.method, headers: res.headers, data: res.data };
				}
			});
			if (changed) {
				response.data = changed.data ?? response.data;
				Object.assign(response.headers, changed.headers);
			}
		};
		net.registerResponseFilter(this.#responseFilter);
	}

	dispose() {
		this.#abort?.abort();
		this.#abort = undefined;
		const net = this.#player?.getNetworkingEngine();
		if (net && this.#requestFilter) net.unregisterRequestFilter(this.#requestFilter);
		if (net && this.#responseFilter) net.unregisterResponseFilter(this.#responseFilter);
		const Engine = this.#shaka.net.NetworkingEngine;
		Engine.unregisterScheme('sabr');
		for (const scheme of ['http', 'https']) {
			Engine.registerScheme(scheme, this.#shaka.net.HttpFetchPlugin.parse, Engine.PluginPriority.PREFERRED);
		}
		this.#player = null;
	}
}
