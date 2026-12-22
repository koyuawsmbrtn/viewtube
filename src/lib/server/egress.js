import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { Agent, Dispatcher, ProxyAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import { BrokerDispatcher } from './brokerDispatcher.js';
import { hasOnlineWorker, demoteWorker } from './proxyBroker.js';

const GOOGLE = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|ggpht\.com|google\.com|googleapis\.com|googleusercontent\.com)$/i;
const STICKY_MS = 60 * 60 * 1000;
const MAX_AGENTS = 256;
/** @type {AsyncLocalStorage<{ sid: string | null, worker?: string | null }>} */
export const egressContext = new AsyncLocalStorage();

const g = /** @type {any} */ (globalThis);

/** @type {{ prefix: string | null, salts: Map<string, number>, agents: Map<string, Agent>, version: number, viaWorker: boolean }} */
const state = (g.__viewtubeEgressState ??= {
	prefix: null,
	salts: new Map(),
	agents: new Map(),
	version: 0,
	viaWorker: false
});

export const PIN_PARAM = 'vtw';

/** @param {string | null | undefined} worker */
export function pinWorker(worker) {
	const store = egressContext.getStore();
	if (store && worker && /^[\w.:-]{1,64}$/.test(worker)) store.worker = worker;
}

export function distrustWorker() {
	const store = egressContext.getStore();
	if (!store) return;
	demoteWorker(store.worker);
	store.worker = null;
	rotate(store.sid);
}

export function pinnedWorker() {
	return egressContext.getStore()?.worker ?? null;
}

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
	 * @param {{ timeoutMs: number, allowFallback: boolean }} brokerOpts
	 */
	constructor(fallback, proxy, brokerOpts) {
		super();
		this.fallback = fallback;
		this.proxy = proxy;
		this.allowFallback = brokerOpts.allowFallback;
		this.broker = new BrokerDispatcher({ dispatch: (opts, handler) => this.direct(opts, handler) }, { ...brokerOpts, context: () => egressContext.getStore() });
	}

	/** @param {any} opts @param {any} handler */
	dispatch(opts, handler) {
		let host = '';
		try {
			host = new URL(opts.origin).hostname;
		} catch {}
		if (!GOOGLE.test(host)) return this.fallback.dispatch(opts, handler);
		const viaWorker = hasOnlineWorker();
		if (viaWorker !== state.viaWorker) {
			state.viaWorker = viaWorker;
			bumpEgressVersion();
			console.log(viaWorker ? '[egress] proxy worker online, YouTube traffic goes through it' : '[egress] no proxy worker online, YouTube traffic goes direct');
		}
		if (viaWorker) return this.broker.dispatch(opts, handler);
		if (!this.allowFallback) {
			queueMicrotask(() => handler.onError?.(new Error('No proxy worker online')));
			return false;
		}
		return this.direct(opts, handler);
	}

	/** @param {any} opts @param {any} handler */
	direct(opts, handler) {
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

async function start() {
	const base = getGlobalDispatcher();
	const proxyUrl = process.env.VIEWTUBE_PROXY?.trim();
	const rotation = process.env.VIEWTUBE_IPV6_ROTATION === '1';
	const timeoutMs = Math.max(1_000, Number(process.env.VIEWTUBE_PROXY_TIMEOUT_MS) || 15_000);
	const allowFallback = process.env.VIEWTUBE_PROXY_FALLBACK !== '0';

	/** @type {Dispatcher | null} */
	let proxy = null;
	if (proxyUrl) {
		proxy = new ProxyAgent(proxyUrl);
		console.log('[egress] YouTube traffic goes through the configured proxy when no proxy worker is online');
	}

	setGlobalDispatcher(new Router(base, proxy, { timeoutMs, allowFallback }));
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
