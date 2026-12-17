import { browser } from '$app/env';
import { invalidateAll } from '$app/navigation';
import { refreshAuth } from './auth.svelte.js';

export const bridge = $state({ available: false, connected: false, loggedIn: false, version: '' });

/** @type {EventSource | null} */
let source = null;

/** @type {() => void} */
let settle = () => {};
const settledPromise = new Promise((r) => (settle = () => r(undefined)));

export function bridgeSettled() {
	return settledPromise;
}

/** @param {Record<string, unknown>} message */
const toExtension = (message) => window.postMessage({ source: 'viewtube-page', ...message }, window.location.origin);

let leader = false;
let claiming = false;
let wanted = false;
/** @type {(() => void) | null} */
let releaseLock = null;
/** @type {ReturnType<typeof setInterval> | undefined} */
let health;

function resign() {
	source?.close();
	source = null;
	clearInterval(health);
	leader = false;
	claiming = false;
	releaseLock?.();
	releaseLock = null;
}

async function verify() {
	if (!leader) return;
	const alive = await checkExtension(1500);
	if (!alive) resign();
}

/** @param {boolean} loggedIn */
function claim(loggedIn) {
	wanted = loggedIn;
	if (leader) return connect(loggedIn);
	follow();
	if (claiming) return;
	claiming = true;
	if (!navigator.locks) {
		leader = true;
		return connect(loggedIn);
	}
	navigator.locks.request('viewtube-bridge', () => {
		leader = true;
		connect(wanted);
		clearInterval(health);
		health = setInterval(verify, 30_000);
		return new Promise((resolve) => (releaseLock = () => resolve(undefined)));
	});
}

async function follow() {
	const state = await refreshAuth();
	if (leader) return;
	bridge.connected = state.method === 'extension';
	settle();
	if (bridge.connected && bridge.loggedIn) import('#lib/components/player/sabr/botguard.js').then((b) => b.warmUp()).catch(() => {});
}

/** @param {boolean} loggedIn */
function connect(loggedIn) {
	source?.close();
	source = new EventSource(`/api/v1/bridge?loggedIn=${loggedIn ? 1 : 0}`);
	source.addEventListener('ready', async () => {
		const changed = !bridge.connected;
		bridge.connected = true;
		await refreshAuth();
		settle();
		if (bridge.loggedIn) import('#lib/components/player/sabr/botguard.js').then((b) => b.warmUp()).catch(() => {});
		if (changed) invalidateAll();
	});
	source.addEventListener('job', (e) => toExtension({ type: 'fetch', ...JSON.parse(e.data) }));
	source.addEventListener('unanswered', () => verify());
	source.onerror = () => (bridge.connected = false);
}

/** @param {MessageEvent} e */
async function onMessage(e) {
	if (e.source !== window || e.data?.source !== 'viewtube-extension') return;
	const msg = e.data;
	if (msg.type === 'hello') {
		for (const r of waiting.splice(0)) r(true);
		const relog = bridge.available && bridge.loggedIn !== !!msg.loggedIn;
		bridge.available = true;
		bridge.version = msg.version ?? '';
		bridge.loggedIn = !!msg.loggedIn;
		if (!source || relog) claim(bridge.loggedIn);
	} else if (msg.type === 'answer') {
		const res = await fetch('/api/v1/bridge', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: msg.id, ...msg.answer })
		}).catch((e) => e);
		if (!(res instanceof Response) || !res.ok) console.warn('ViewTube bridge answer was not accepted', res instanceof Response ? res.status : res);
	}
}

/** @type {((alive: boolean) => void)[]} */
const waiting = [];

/** @param {number} [ms] */
export function checkExtension(ms = 800) {
	if (!browser) return Promise.resolve(false);
	startBridge();
	return new Promise((resolve) => {
		const done = (/** @type {boolean} */ alive) => {
			clearTimeout(timer);
			const i = waiting.indexOf(done);
			if (i >= 0) waiting.splice(i, 1);
			if (!alive) {
				if (leader) resign();
				source?.close();
				source = null;
				bridge.available = false;
				bridge.connected = false;
				bridge.loggedIn = false;
			}
			resolve(alive);
		};
		const timer = setTimeout(() => done(false), ms);
		waiting.push(done);
		toExtension({ type: 'hello' });
	});
}

let started = false;

export function startBridge() {
	if (!browser || started) return;
	started = true;
	window.addEventListener('message', onMessage);
	toExtension({ type: 'hello' });
	setTimeout(() => !bridge.available && settle(), 600);
	setTimeout(settle, 8000);
}
