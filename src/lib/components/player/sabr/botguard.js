import { BotGuardClient, parseChallengeData } from 'bgutils-js/botguard';
import { WebPoMinter, createColdStartToken } from 'bgutils-js/webpo';
import { GOOG_API_KEY } from 'bgutils-js/utils';

const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const LIFETIME_MS = 6 * 60 * 60_000;

/** @param {'Create' | 'GenerateIT'} name @param {unknown} body */
async function jnn(name, body) {
	const res = await fetch(`https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/${name}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json+protobuf', 'x-goog-api-key': GOOG_API_KEY, 'x-user-agent': 'grpc-web-javascript/0.1' },
		body: JSON.stringify(body)
	});
	if (!res.ok) throw new Error(`BotGuard ${name} failed (${res.status})`);
	return res.json();
}

/** @type {Promise<WebPoMinter> | null} */
let minter = null;
let createdAt = 0;
let failedAt = 0;
const RETRY_MS = 60_000;
/** @type {Map<string, Promise<string>>} */
const tokens = new Map();

async function setup() {
	const challenge = parseChallengeData(await jnn('Create', [REQUEST_KEY]));
	if (!challenge) throw new Error('No BotGuard challenge');
	const code = challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
	if (!code) throw new Error('No BotGuard interpreter');
	const hash = challenge.interpreterHash ?? 'viewtube-botguard';
	if (!document.getElementById(hash)) {
		const script = document.createElement('script');
		script.id = hash;
		script.textContent = code;
		document.head.appendChild(script);
	}
	const client = await BotGuardClient.create({ globalObject: globalThis, globalName: challenge.globalName, program: challenge.program });
	/** @type {import('bgutils-js/shared-types').WebPoSignalOutput} */
	const signals = [];
	const snapshot = await client.snapshot({ webPoSignalOutput: signals });
	const answer = await jnn('GenerateIT', [REQUEST_KEY, snapshot]);
	const integrityToken = [answer?.[0], answer?.[3]].find((t) => typeof t === 'string' && t.length > 20);
	if (!integrityToken) throw new Error('No integrity token');
	return WebPoMinter.create({ integrityToken }, signals);
}

export function warmUp() {
	if (!minter && Date.now() - failedAt < RETRY_MS) return Promise.reject(new Error('BotGuard is cooling down'));
	if (!minter || Date.now() - createdAt > LIFETIME_MS) {
		createdAt = Date.now();
		tokens.clear();
		minter = setup();
		minter.catch(() => {
			minter = null;
			failedAt = Date.now();
		});
	}
	return minter;
}

/** @param {string} binding */
export function coldStartToken(binding) {
	return createColdStartToken(binding);
}

/** @param {string} binding */
export function poToken(binding) {
	let t = tokens.get(binding);
	if (!t) {
		t = warmUp().then((m) => m.mintAsWebsafeString(binding));
		t.catch(() => tokens.delete(binding));
		tokens.set(binding, t);
	}
	return t;
}
