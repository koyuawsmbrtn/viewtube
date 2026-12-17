/**
 * @param {any} node
 * @param {string} key
 * @returns {Generator<any>}
 */
function* find(node, key) {
	if (!node || typeof node !== 'object') return;
	for (const [k, v] of Object.entries(node)) {
		if (k === key) yield v;
		yield* find(v, key);
	}
}

/** @param {string} url */
const https = (url) => (url?.startsWith('//') ? `https:${url}` : (url ?? ''));

/** @param {any} t */
const text = (t) => t?.simpleText ?? t?.runs?.map((/** @type {any} */ r) => r.text).join('') ?? t?.content ?? '';

/** @param {any} yt */
async function allChannels(yt) {
	/** @type {{ id: string, title: string, thumbnail: string, new: boolean }[]} */
	const channels = [];
	const seen = new Set();
	let res = await yt.actions.execute('/browse', { browseId: 'FEchannels' });
	for (let page = 0; page < 20; page++) {
		for (const c of find(res.data, 'channelRenderer')) {
			if (!c.channelId || seen.has(c.channelId)) continue;
			seen.add(c.channelId);
			channels.push({ id: c.channelId, title: text(c.title), thumbnail: https(c.thumbnail?.thumbnails?.at(-1)?.url), new: false });
		}
		const token = [...find(res.data, 'continuationCommand')].map((c) => c.token).find(Boolean);
		if (!token) break;
		res = await yt.actions.execute('/browse', { continuation: token });
	}
	return channels;
}

/** @param {any} yt */
async function liveNow(yt) {
	const res = await yt.actions.execute('/browse', { browseId: 'FEsubscriptions' });
	/** @type {{ videoId: string, title: string, channel: string, channelId: string, avatar: string, viewers: string }[]} */
	const live = [];
	const seen = new Set();
	for (const lockup of find(res.data, 'lockupViewModel')) {
		if (!JSON.stringify(lockup.contentImage ?? {}).includes('BADGE_STYLE_LIVE')) continue;
		const meta = lockup.metadata?.lockupMetadataViewModel ?? {};
		const raw = JSON.stringify(meta);
		const channelId = /"browseId":"(UC[\w-]{22})"/.exec(raw)?.[1];
		if (!channelId || seen.has(channelId)) continue;
		seen.add(channelId);
		const parts = [...find(meta.metadata, 'text')].map(text).filter(Boolean);
		const viewers = parts.findLast((p) => /\d/.test(p)) ?? '';
		live.push({
			videoId: lockup.contentId,
			title: text(meta.title),
			channel: parts.find((p) => p !== viewers) ?? '',
			channelId,
			avatar: https(/"url":"(https:\/\/yt3[^"]+)"/.exec(raw)?.[1] ?? ''),
			viewers
		});
	}
	return live;
}

/**
 * The account's subscriptions (YouTube's "All subscriptions" page) and who
 * of them is live (the subscriptions feed), for sessions signed in on the web.
 * @param {any} yt
 */
export async function webSubscriptions(yt) {
	const [channels, live] = await Promise.all([allChannels(yt), liveNow(yt).catch(() => [])]);
	const names = new Map(channels.map((c) => [c.id, c]));
	for (const l of live) {
		const c = names.get(l.channelId);
		if (!c) continue;
		const parts = [l.channel, l.viewers];
		l.channel = c.title;
		l.viewers = parts.find((p) => p && p !== c.title) ?? l.viewers;
		l.avatar ||= c.thumbnail;
	}
	return { channels, live };
}
