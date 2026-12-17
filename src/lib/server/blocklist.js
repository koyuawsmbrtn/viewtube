import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(process.cwd(), 'blocked-videos.json');
/** @type {Set<string>} */
let blocked = new Set();
let mtime = -1;
let checked = 0;

function refresh() {
	if (Date.now() - checked < 10_000) return;
	checked = Date.now();
	try {
		const m = statSync(FILE).mtimeMs;
		if (m === mtime) return;
		mtime = m;
		const list = JSON.parse(readFileSync(FILE, 'utf8'));
		blocked = new Set((Array.isArray(list) ? list : []).map((e) => (typeof e === 'string' ? e : e?.id)).filter((id) => /^[\w-]{11}$/.test(id ?? '')));
	} catch {
		blocked = new Set();
		mtime = -1;
	}
}

/** @param {string | undefined | null} id */
export function isBlocked(id) {
	refresh();
	return !!id && blocked.has(id);
}

/** @template {{ type?: string, id?: string }} T @param {T[]} items */
export const withoutBlocked = (items) =>
	items.filter((i) => (i.type === 'video' ? !isBlocked(i.id) : i.type === 'playlist' && i.id?.startsWith('RD') ? !isBlocked(i.id.slice(2, 13)) : true));
