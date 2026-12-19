import { Innertube } from 'youtubei.js';
import { egressVersion } from './egress.js';

export const PLAYBACK_CLIENTS = /** @type {const} */ (['VISIONOS', 'IOS', 'ANDROID_VR']);

const MIN_REROLL_MS = 2 * 60_000;

/** @type {Promise<Innertube> | null} */
let current = null;
let createdAt = 0;
let seenEgressVersion = egressVersion();

function create() {
	createdAt = Date.now();
	seenEgressVersion = egressVersion();
	const p = Innertube.create({ generate_session_locally: false });
	p.catch(() => (current = null));
	return p;
}

export function playbackClient() {
	if (egressVersion() !== seenEgressVersion) current = null;
	return (current ??= create());
}

/** @returns {boolean} */
export function reroll() {
	if (Date.now() - createdAt < MIN_REROLL_MS) return false;
	current = null;
	return true;
}

export const WALL_BYTES = 1_000_000;
