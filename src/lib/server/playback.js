// Playback identity: who we are when we ask YouTube for stream URLs.
//
// YouTube "walls" some (visitor, client) pairs: their media is refused past
// ~60 s of stream position (HTTP 403), which looks like a video that loads
// forever after one minute. What gets through (see NewTube's player-sources
// notes) is the VISIONOS client with a visitor ID issued by YouTube itself, so
// playback uses its own client with a real session, separate from browsing,
// and gets a fresh visitor ID ("re-roll") when a wall is seen.

import { Innertube } from 'youtubei.js';
import { bridgeFetch } from './bridge.js';

/** Tried in order; VISIONOS needs neither a PO token nor signature solving. */
export const PLAYBACK_CLIENTS = /** @type {const} */ (['VISIONOS', 'IOS', 'ANDROID_VR']);

const MIN_REROLL_MS = 2 * 60_000;

/** @type {Promise<Innertube> | null} */
let current = null;
let createdAt = 0;

function create() {
	createdAt = Date.now();
	// A real (server-issued) session: VISIONOS refuses locally generated
	// visitors. Deliberately no `cache` option: with one, VISIONOS answers
	// LOGIN_REQUIRED every time (measured 5/5 vs 0/5 without).
	const p = Innertube.create({ generate_session_locally: false });
	p.catch(() => (current = null));
	return p;
}

export function playbackClient() {
	return (current ??= create());
}

/**
 * Drop the current identity so the next manifest uses a fresh visitor ID.
 * Rate-limited so a burst of 403s causes one re-roll, not many.
 * @returns {boolean} whether a re-roll happened
 */
export function reroll() {
	if (Date.now() - createdAt < MIN_REROLL_MS) return false;
	current = null;
	return true;
}

/** googlevideo serves the first ~1 MB to anyone; a 403 past that is the wall. */
export const WALL_BYTES = 1_000_000;

/** @type {Map<string, Promise<Innertube>>} */
const browserIdentities = new Map();

/**
 * Playback identity that lives in this session's browser (extension bridge),
 * so stream URLs are issued for the viewer's own IP.
 * @param {string} sid
 * @param {boolean} [fresh]
 */
export function browserPlaybackClient(sid, fresh = false) {
	if (fresh) browserIdentities.delete(sid);
	let p = browserIdentities.get(sid);
	if (!p) {
		p = Innertube.create({ generate_session_locally: false, fetch: bridgeFetch(sid) });
		p.catch(() => browserIdentities.delete(sid));
		browserIdentities.set(sid, p);
	}
	return p;
}
