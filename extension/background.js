const ALLOWED = /^https:\/\/((www|m|music)\.youtube\.com|youtubei\.googleapis\.com|suggestqueries-clients6\.youtube\.com)\//;
const YOUTUBE = 'https://www.youtube.com';
const RULES = { origin: 1, cors: 2, redirect: 10 };

async function config() {
	const preset = await fetch(chrome.runtime.getURL('config.json'))
		.then((r) => r.json())
		.catch(() => ({}));
	const saved = await chrome.storage.sync.get(['origin', 'redirect']);
	return { origin: saved.origin ?? preset.origin ?? 'http://localhost:5173', redirect: saved.redirect ?? true };
}

async function loggedIn() {
	for (const name of ['SAPISID', '__Secure-3PAPISID']) {
		if (await chrome.cookies.get({ url: YOUTUBE, name })) return true;
	}
	return false;
}

async function sapisid() {
	const c = (await chrome.cookies.get({ url: YOUTUBE, name: 'SAPISID' })) ?? (await chrome.cookies.get({ url: YOUTUBE, name: '__Secure-3PAPISID' }));
	return c?.value ?? '';
}

async function sha1(text) {
	const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(buffer) {
	const bytes = new Uint8Array(buffer);
	let out = '';
	for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(out);
}

function fromBase64(text) {
	const raw = atob(text);
	const bytes = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

async function run(job) {
	if (!ALLOWED.test(job.url)) return { status: 403, headers: {}, body: '' };
	const headers = new Headers(job.headers ?? {});
	if (job.auth) {
		const sid = await sapisid();
		if (sid) {
			const now = Math.floor(Date.now() / 1000);
			const hash = await sha1(`${now} ${sid} ${YOUTUBE}`);
			headers.set('authorization', `SAPISIDHASH ${now}_${hash}`);
			headers.set('x-goog-authuser', '0');
			headers.set('x-origin', YOUTUBE);
		}
	}
	try {
		const res = await fetch(job.url, {
			method: job.method ?? 'GET',
			headers,
			body: job.body ? fromBase64(job.body) : undefined,
			credentials: job.auth ? 'include' : 'omit'
		});
		const out = {};
		res.headers.forEach((v, k) => (out[k] = v));
		return { status: res.status, headers: out, body: toBase64(await res.arrayBuffer()) };
	} catch (e) {
		return { status: 599, headers: {}, body: btoa(String(e?.message ?? e)) };
	}
}

function host(origin) {
	try {
		return new URL(origin).hostname;
	} catch {
		return '';
	}
}

async function apply() {
	const { origin, redirect } = await config();
	const viewtube = host(origin);
	const yt = '^https://(?:www\\.|m\\.)?youtube\\.com';
	const redirects = [
		['^https://youtu\\.be/([\\w-]{11}).*$', `${origin}/watch?v=\\1`],
		[`${yt}/shorts/([\\w-]{11}).*$`, `${origin}/watch?v=\\1`],
		[`${yt}/(@[^/?#]+).*$`, `${origin}/channel/\\1`],
		[`${yt}/(?:channel|c|user)/([^/?#]+).*$`, `${origin}/channel/\\1`],
		[`${yt}/((?:watch|results|playlist|feed/[a-z_]+)(?:\\?.*)?)$`, `${origin}/\\1`],
		[`${yt}/?(?:\\?.*)?$`, `${origin}/`]
	];
	const rules = [
		{
			id: RULES.origin,
			priority: 1,
			action: {
				type: 'modifyHeaders',
				requestHeaders: [
					{ header: 'origin', operation: 'set', value: YOUTUBE },
					{ header: 'referer', operation: 'set', value: `${YOUTUBE}/` }
				]
			},
			condition: { requestDomains: ['youtube.com', 'youtubei.googleapis.com'], initiatorDomains: [chrome.runtime.id], resourceTypes: ['xmlhttprequest', 'other'] }
		}
	];
	if (viewtube) {
		rules.push({
			id: RULES.cors,
			priority: 1,
			action: {
				type: 'modifyHeaders',
				responseHeaders: [
					{ header: 'access-control-allow-origin', operation: 'set', value: origin },
					{ header: 'access-control-expose-headers', operation: 'set', value: '*' }
				]
			},
			condition: { requestDomains: ['googlevideo.com'], initiatorDomains: [viewtube], resourceTypes: ['xmlhttprequest', 'media', 'other'] }
		});
	}
	if (redirect && viewtube) {
		redirects.forEach(([regexFilter, regexSubstitution], i) =>
			rules.push({
				id: RULES.redirect + i,
				priority: 2,
				action: { type: 'redirect', redirect: { regexSubstitution } },
				condition: { regexFilter, resourceTypes: ['main_frame'], excludedInitiatorDomains: [viewtube] }
			})
		);
	}
	const old = await chrome.declarativeNetRequest.getDynamicRules();
	await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules });

	await chrome.scripting.unregisterContentScripts({ ids: ['viewtube'] }).catch(() => {});
	if (viewtube && (await chrome.permissions.contains({ origins: [`${new URL(origin).protocol}//${viewtube}/*`] }))) {
		await chrome.scripting.registerContentScripts([
			{ id: 'viewtube', matches: [`${new URL(origin).protocol}//${viewtube}/*`], js: ['content.js'], runAt: 'document_start', persistAcrossSessions: true }
		]);
	}
}

chrome.runtime.onInstalled.addListener(apply);
chrome.runtime.onStartup.addListener(apply);
chrome.storage.onChanged.addListener(apply);
chrome.permissions.onAdded.addListener(apply);

chrome.cookies.onChanged.addListener(async ({ cookie }) => {
	if (!/youtube\.com$/.test(cookie.domain) || !['SAPISID', '__Secure-3PAPISID'].includes(cookie.name)) return;
	const { origin } = await config();
	const tabs = await chrome.tabs.query({ url: `${new URL(origin).protocol}//${host(origin)}/*` });
	for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: 'hello' }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
	(async () => {
		const { origin } = await config();
		const fromViewTube = sender.origin === origin || sender.url?.startsWith(`${origin}/`);
		if (message.type === 'status') return reply({ loggedIn: await loggedIn(), ...(await config()) });
		if (!fromViewTube) return reply(null);
		if (message.type === 'hello') return reply({ version: chrome.runtime.getManifest().version, loggedIn: await loggedIn() });
		if (message.type === 'fetch') return reply(await run(message.job));
		reply(null);
	})();
	return true;
});
