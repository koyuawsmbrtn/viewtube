import { api } from '#lib/api.js';
import { persisted } from './persisted.svelte.js';
import { toast } from './toasts.svelte.js';
import { m } from '#lib/paraglide/messages.js';

const liked = persisted('vt.commentLikes', /** @type {{ ids: string[] }} */ ({ ids: [] }));
const overrides = $state(/** @type {Record<string, boolean>} */ ({}));
/** @type {Record<string, boolean>} */
const baseline = {};

/** @param {{ id: string, liked?: boolean }} c */
export const hasLiked = (c) => overrides[c.id] ?? c.liked ?? liked.ids.includes(c.id);

/** @param {{ id: string, liked?: boolean, likeAction?: string, unlikeAction?: string }} c */
export const canUnlike = (c) => !!c.unlikeAction;

/** @param {string} videoId @param {{ id: string, liked?: boolean, likeAction?: string, unlikeAction?: string }} c */
export async function toggleCommentLike(videoId, c) {
	const like = !hasLiked(c);
	if (!like && !c.unlikeAction) return;
	const action = like ? c.likeAction : c.unlikeAction;
	if (!(c.id in baseline)) baseline[c.id] = !like;
	overrides[c.id] = like;
	try {
		await api(`/comments/${videoId}`, { method: 'PUT', body: JSON.stringify({ commentId: c.id, action, like }) });
		liked.ids = like ? [c.id, ...liked.ids.filter((i) => i !== c.id)].slice(0, 2000) : liked.ids.filter((i) => i !== c.id);
	} catch (e) {
		overrides[c.id] = !like;
		toast(/** @type {Error} */ (e).message || m.toast_failed());
	}
}

/** @param {string} count @param {number} delta */
function shift(count, delta) {
	if (!/^\d+$/.test(count || '0')) return count;
	return String(Math.max(0, Number(count || 0) + delta));
}

/**
 * The like count to show, following the heart.
 * @param {{ id: string, liked?: boolean, likes: string, likeCounts?: { off: string, on: string } }} c
 */
export function likeCount(c) {
	const now = hasLiked(c);
	if (c.likeCounts) return (now ? c.likeCounts.on : c.likeCounts.off) || '';
	const before = baseline[c.id] ?? now;
	if (now === before) return c.likes;
	return shift(c.likes, now ? 1 : -1) || '';
}
