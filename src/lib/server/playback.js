import { Innertube } from 'youtubei.js';
import { bridgeFetch } from './bridge.js';

export const PLAYBACK_CLIENTS = /** @type {const} */ (['VISIONOS', 'IOS', 'ANDROID_VR']);

const MIN_REROLL_MS = 2 * 60_000;

/** @type {Promise<Innertube> | null} */
let current = null;
let createdAt = 0;

function create() {
	createdAt = Date.now();
	const p = Innertube.create({ generate_session_locally: false });
	p.catch(() => (current = null));
	return p;
}

export function playbackClient() {
	return (current ??= create());
}

/** @returns {boolean} */
export function reroll() {
	if (Date.now() - createdAt < MIN_REROLL_MS) return false;
	current = null;
	return true;
}

export const WALL_BYTES = 1_000_000;

/** @type {Map<string, Promise<Innertube>>} */
const browserIdentities = new Map();

/**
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
