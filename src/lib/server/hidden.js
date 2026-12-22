import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { getSession } from './auth.js';
import { accountInfo } from './account.js';

export const HIDE_FOR = 7 * 24 * 60 * 60 * 1000;
const MAX_PER_OWNER = 5000;
const DIR = path.resolve(process.env.VIEWTUBE_DATA ?? '.data');
const FILE = path.join(DIR, 'hidden.json');

/** @type {Map<string, Map<string, number>>} */
const owners = new Map();
/** @type {ReturnType<typeof setTimeout> | null} */
let pendingWrite = null;

function load() {
	try {
		const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
		const now = Date.now();
		for (const [owner, entries] of Object.entries(raw ?? {})) {
			const list = new Map(Object.entries(/** @type {Record<string, number>} */ (entries)).filter(([, until]) => until > now));
			if (list.size) owners.set(owner, list);
		}
	} catch {}
}
load();

function prune() {
	const now = Date.now();
	for (const [owner, list] of owners) {
		for (const [id, until] of list) if (until <= now) list.delete(id);
		if (!list.size) owners.delete(owner);
	}
}

function save() {
	if (pendingWrite) return;
	pendingWrite = setTimeout(() => {
		pendingWrite = null;
		prune();
		const out = Object.fromEntries([...owners].map(([owner, list]) => [owner, Object.fromEntries(list)]));
		try {
			fs.mkdirSync(DIR, { recursive: true });
			const tmp = `${FILE}.${process.pid}.tmp`;
			fs.writeFileSync(tmp, JSON.stringify(out));
			fs.renameSync(tmp, FILE);
		} catch (e) {
			console.error('[viewtube] could not save hidden videos:', e);
		}
	}, 1000);
	pendingWrite.unref?.();
}

/** @param {string} value */
const digest = (value) => createHash('sha256').update(value).digest('base64url');

/** @param {string | undefined} sid @returns {Promise<string | null>} */
export async function ownerKey(sid) {
	if (!sid) return null;
	const s = getSession(sid);
	if (s && (s.cookie || s.tokens)) {
		const { handle } = await accountInfo(sid);
		if (handle) return `a:${digest(handle.trim().toLowerCase())}`;
	}
	return `s:${digest(sid)}`;
}

/** @param {string | null} owner @returns {Map<string, number>} */
function entries(owner) {
	const list = owner ? owners.get(owner) : null;
	if (!list) return new Map();
	const now = Date.now();
	for (const [id, until] of list) if (until <= now) list.delete(id);
	return list;
}

/** @param {string | null} owner */
export const hiddenIds = (owner) => new Set(entries(owner).keys());

/** @param {string | null} owner */
export const hiddenList = (owner) => [...entries(owner)].map(([id, until]) => ({ id, until }));

/** @param {string} owner @param {string} id */
export function hide(owner, id) {
	let list = owners.get(owner);
	if (!list) owners.set(owner, (list = new Map()));
	list.delete(id);
	list.set(id, Date.now() + HIDE_FOR);
	while (list.size > MAX_PER_OWNER) list.delete(/** @type {string} */ (list.keys().next().value));
	save();
	return /** @type {number} */ (list.get(id));
}

/** @param {string} owner @param {string} id */
export function unhide(owner, id) {
	if (owners.get(owner)?.delete(id)) save();
}

/** @template {{ type?: string, id?: string }} T @param {T[]} items @param {Set<string>} hidden */
export const withoutHidden = (items, hidden) => (hidden.size ? items.filter((i) => !(i.type === 'video' && i.id && hidden.has(i.id))) : items);
