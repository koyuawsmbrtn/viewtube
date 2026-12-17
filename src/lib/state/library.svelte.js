// The user's library: Watch later, playlists, subscriptions and history.
// Signed in, Watch later / playlists / subscriptions live on the YouTube
// account. Signed out, everything is kept in this browser.
import { post, api } from '#lib/api.js';
import { m } from '#lib/paraglide/messages.js';
import { auth } from './auth.svelte.js';
import { persisted } from './persisted.svelte.js';
import { settings } from './settings.svelte.js';
import { toast } from './toasts.svelte.js';
import { accountSubs, followsChannel, setFollowed } from './subscriptions.svelte.js';

/**
 * @typedef {import('#lib/api.js').Video} Video
 * @typedef {{ id: string, title: string, thumbnail: string }} ChannelRef
 * @typedef {{ id: string, title: string, created: number, videos: Video[] }} LocalPlaylist
 * @typedef {{ video: Video, position: number, length: number, watchedAt: number }} HistoryEntry
 */

export const local = persisted('vt-library', {
	/** @type {Video[]} */ watchLater: [],
	/** @type {ChannelRef[]} */ subscriptions: [],
	/** @type {HistoryEntry[]} */ history: [],
	/** @type {LocalPlaylist[]} */ playlists: []
});

/** Watch-later ids on the YouTube account (loaded when signed in). */
const remote = $state({ watchLater: /** @type {string[]} */ ([]) });

export async function loadRemoteWatchLater() {
	if (!auth.state.signedIn) return;
	const pl = /** @type {{ videos: Video[] }} */ (await api('/playlists/WL').catch(() => ({ videos: [] })));
	remote.watchLater = pl.videos.map((v) => v.id);
}

// --- Watch later ------------------------------------------------------------

/** @param {string} id */
export function isInWatchLater(id) {
	return auth.state.signedIn ? remote.watchLater.includes(id) : local.watchLater.some((v) => v.id === id);
}

/** @param {Video} video */
export async function addToWatchLater(video) {
	if (isInWatchLater(video.id)) return toast(m.toast_already_watch_later());
	try {
		if (auth.state.signedIn) {
			await post('/playlists/WL', { action: 'add', videoId: video.id });
			remote.watchLater.push(video.id);
		} else {
			local.watchLater.push($state.snapshot(video));
		}
		toast(m.toast_saved_watch_later(), { label: m.undo(), run: () => removeFromWatchLater(video.id) });
	} catch (e) {
		toast(/** @type {Error} */ (e).message);
	}
}

/** @param {string} id */
export async function removeFromWatchLater(id) {
	try {
		if (auth.state.signedIn) {
			await post('/playlists/WL', { action: 'remove', videoId: id });
			remote.watchLater = remote.watchLater.filter((x) => x !== id);
		} else {
			local.watchLater = local.watchLater.filter((v) => v.id !== id);
		}
		toast(m.toast_removed_watch_later());
	} catch (e) {
		toast(/** @type {Error} */ (e).message);
	}
}

// --- Playlists --------------------------------------------------------------

/** @param {string} title @param {Video} [first] */
export async function createPlaylist(title, first) {
	if (auth.state.signedIn) {
		const r = /** @type {{ id: string }} */ (await post('/playlists', { title, videoIds: first ? [first.id] : [] }));
		toast(m.toast_saved_to({ name: title }));
		return r.id;
	}
	const id = 'local-' + crypto.randomUUID().slice(0, 8);
	local.playlists.push({ id, title, created: Date.now(), videos: first ? [$state.snapshot(first)] : [] });
	toast(m.toast_saved_to({ name: title }));
	return id;
}

/** @param {string} playlistId @param {string} name @param {Video} video */
export async function addToPlaylist(playlistId, name, video) {
	try {
		if (playlistId.startsWith('local-')) {
			const pl = local.playlists.find((p) => p.id === playlistId);
			if (pl && !pl.videos.some((v) => v.id === video.id)) pl.videos.push($state.snapshot(video));
		} else {
			await post(`/playlists/${playlistId}`, { action: 'add', videoId: video.id });
		}
		toast(m.toast_saved_to({ name }));
	} catch (e) {
		toast(/** @type {Error} */ (e).message);
	}
}

/** @param {string} playlistId @param {string} videoId */
export async function removeFromPlaylist(playlistId, videoId) {
	if (playlistId === 'WL') return removeFromWatchLater(videoId);
	if (playlistId.startsWith('local-')) {
		const pl = local.playlists.find((p) => p.id === playlistId);
		if (pl) pl.videos = pl.videos.filter((v) => v.id !== videoId);
	} else {
		await post(`/playlists/${playlistId}`, { action: 'remove', videoId });
	}
}

// --- Subscriptions ----------------------------------------------------------

/** Channels subscribed to on the YouTube account during this visit. */
const remoteSubs = $state({ known: /** @type {Record<string, boolean>} */ ({}) });

/** @param {string} id @param {boolean} [serverSays] state reported by the video/channel page */
export function isSubscribed(id, serverSays) {
	if (auth.state.signedIn) return remoteSubs.known[id] ?? serverSays ?? (accountSubs.channels.some((c) => c.id === id) || followsChannel(id)) ?? false;
	return local.subscriptions.some((c) => c.id === id);
}

/** @param {ChannelRef} channel @param {boolean} subscribe */
export async function setSubscribed(channel, subscribe) {
	try {
		if (auth.state.signedIn) {
			await post('/actions', { action: subscribe ? 'subscribe' : 'unsubscribe', id: channel.id });
			remoteSubs.known[channel.id] = subscribe;
			setFollowed(channel.id, subscribe);
			// Keep the guide's list in step without waiting for a reload.
			accountSubs.channels = subscribe
				? [{ id: channel.id, title: channel.title, thumbnail: channel.thumbnail, new: false }, ...accountSubs.channels.filter((c) => c.id !== channel.id)]
				: accountSubs.channels.filter((c) => c.id !== channel.id);
		} else if (subscribe) {
			if (!isSubscribed(channel.id)) local.subscriptions.push(channel);
		} else {
			local.subscriptions = local.subscriptions.filter((c) => c.id !== channel.id);
		}
		toast(subscribe ? m.toast_subscribed() : m.toast_unsubscribed());
	} catch (e) {
		toast(/** @type {Error} */ (e).message);
	}
}

// --- History & resume ------------------------------------------------------

/** @param {Video} video @param {number} position @param {number} length */
export function recordProgress(video, position, length) {
	if (!settings.saveHistory) return;
	const i = local.history.findIndex((h) => h.video.id === video.id);
	const entry = { video: $state.snapshot(video), position, length, watchedAt: Date.now() };
	if (i >= 0) local.history.splice(i, 1);
	local.history.unshift(entry);
	if (local.history.length > 500) local.history.length = 500;
}

/** Fraction watched, for the red bar on thumbnails. @param {string} id */
export function watchedFraction(id) {
	const h = local.history.find((h) => h.video.id === id);
	return h && h.length ? Math.min(1, h.position / h.length) : 0;
}

/** Where to resume, or 0 when (nearly) finished. @param {string} id */
export function resumePosition(id) {
	const h = local.history.find((h) => h.video.id === id);
	if (!h || !settings.resumePlayback) return 0;
	return h.length - h.position < 20 ? 0 : h.position;
}

/** @param {string} id */
export function removeFromHistory(id) {
	local.history = local.history.filter((h) => h.video.id !== id);
}
