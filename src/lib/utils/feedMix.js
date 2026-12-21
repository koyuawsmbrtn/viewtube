const SEEN = 50;
const POOL = 80;
const PER_PAGE = 12;

/** @param {string} s */
const seconds = (s) => s.split(':').map(Number).reduce((acc, n) => acc * 60 + (isNaN(n) ? 0 : n), 0);

/** @param {any} v */
export const unseen = (v) => v?.type !== 'video' || (v.watched ?? 0) < SEEN;

/** @param {any} v */
const freshUpload = (v) => v?.type === 'video' && !v.upcoming && unseen(v) && (!v.duration || seconds(v.duration) > 60);

/**
 * @param {any[]} subs
 * @returns {any[]}
 */
export function subscriptionPool(subs) {
	return subs
		.filter(freshUpload)
		.slice(0, POOL)
		.map((v, i) => ({ v, key: Math.random() ** (1 + i / 12) }))
		.sort((a, b) => b.key - a.key)
		.map((x) => x.v);
}

/**
 * @param {any[]} recs
 * @param {any[]} pool
 * @param {Set<string>} [shown]
 */
export function interleave(recs, pool, shown = new Set()) {
	/** @type {any[]} */
	const out = [];
	const push = (/** @type {any} */ v) => {
		if (!v || shown.has(v.id)) return false;
		shown.add(v.id);
		out.push(v);
		return true;
	};
	const queue = recs.filter(unseen);
	let taken = 0;
	let since = 0;
	while (queue.length || (taken < PER_PAGE && pool.length)) {
		if ((since >= 1 || !queue.length) && taken < PER_PAGE && pool.length) {
			if (push(pool.shift())) (taken++, (since = 0));
			continue;
		}
		if (push(queue.shift())) since++;
	}
	return out;
}
