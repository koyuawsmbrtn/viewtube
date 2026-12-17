import { json, error } from '@sveltejs/kit';
import { clientFor, authedClient, normalizeComment, remember, recall, readCommentAction } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';
import { tvDeleteComment, tvLikeComment, tvEditComment, createdCommentId } from '#lib/server/tv.js';

/** @param {any} page @param {any} yt */
function shape(page, yt) {
	return {
		count: page.header?.count?.toString() ?? page.header?.comments_count?.toString() ?? '',
		comments: (page.contents ?? [])
			.filter((/** @type {any} */ t) => t.comment)
			.map((/** @type {any} */ t) => ({
				...normalizeComment(t.comment),
				// Token for loading replies / replying to this thread.
				thread: remember({ thread: t, yt })
			})),
		continuation: page.has_continuation ? remember({ page, yt }) : null
	};
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies }) {
	const token = url.searchParams.get('continuation');
	if (token) {
		const prev = recall(token);
		if (!prev) error(410, 'Continuation expired');
		return json(shape(await prev.page.getContinuation(), prev.yt));
	}
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	// Fetch with the signed-in client when possible, so replies can be posted.
	const yt = await clientFor(sessionId(cookies, url));
	const sort = url.searchParams.get('sort') === 'new' ? 'NEWEST_FIRST' : 'TOP_COMMENTS';
	try {
		return json(shape(await yt.getComments(params.id, sort), yt));
	} catch (e) {
		const msg = /** @type {Error} */ (e).message;
		if (/disabled|turned off|did not have any content/i.test(msg)) return json({ count: '', comments: [], continuation: null, disabled: true });
		throw e;
	}
}

/** Post a comment, or a reply when `thread` is given. */
/** @type {import('./$types').RequestHandler} */
export async function POST({ params, url, cookies, request }) {
	const yt = await authedClient(sessionId(cookies, url));
	if (!yt) error(401, 'Sign in to comment');
	const { text, thread } = await request.json();
	if (!text?.trim()) error(400, 'Empty comment');
	/** @type {any} */
	let res = null;
	try {
		if (thread) {
			const t = recall(thread);
			if (!t) error(410, 'Comment thread expired, reload comments');
			// The thread may have been loaded anonymously: send the reply
			// endpoint with the signed-in client instead of the thread's own.
			const endpoint = t.thread.comment?.reply_command?.dialog?.reply_button?.endpoint;
			res = endpoint ? await endpoint.call(yt.actions, { commentText: text.trim() }) : await t.thread.comment.reply(text.trim());
		} else {
			if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
			res = await yt.interact.comment(params.id, text.trim());
		}
	} catch (e) {
		if (/** @type {any} */ (e)?.status) throw e;
		error(502, 'YouTube rejected the comment: ' + /** @type {Error} */ (e).message);
	}
	// The real id lets the new comment be deleted right away.
	return json({ ok: true, id: createdCommentId(res) });
}

/** Delete one of the account's own comments. */
/** @type {import('./$types').RequestHandler} */
export async function DELETE({ params, url, cookies, request }) {
	const yt = await authedClient(sessionId(cookies, url));
	if (!yt) error(401, 'Sign in to delete comments');
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const { commentId } = await request.json().catch(() => ({}));
	if (!/^[\w-]+(\.[\w-]+)?$/.test(commentId ?? '')) error(400, 'Bad comment id');
	const removed = await tvDeleteComment(yt, params.id, commentId).catch((e) => {
		error(502, 'YouTube refused to delete the comment: ' + /** @type {Error} */ (e).message);
	});
	if (!removed) error(502, 'YouTube did not delete the comment');
	return json({ ok: true });
}

/** @param {{ params: any, url: URL, cookies: any, request: Request }} event */
async function target({ params, url, cookies, request }) {
	const yt = await authedClient(sessionId(cookies, url));
	if (!yt) error(401, 'Sign in first');
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const body = await request.json().catch(() => ({}));
	if (!/^[\w-]+(\.[\w-]+)?$/.test(body.commentId ?? '')) error(400, 'Bad comment id');
	return { yt, body };
}

/** @type {import('./$types').RequestHandler} */
export async function PUT(event) {
	const { yt, body } = await target(event);
	if (typeof body.action === 'string') {
		const action = readCommentAction(body.action);
		if (!action) error(400, 'Bad action');
		await yt.actions.execute('/comment/perform_comment_action', { actions: [action] }).catch((e) => error(502, 'YouTube refused: ' + e.message));
		return json({ ok: true });
	}
	if (body.like === false) error(501, 'Unliking needs the browser extension');
	await tvLikeComment(yt, event.params.id, body.commentId).catch((e) => error(502, 'YouTube refused the like: ' + e.message));
	return json({ ok: true });
}

/** @type {import('./$types').RequestHandler} */
export async function PATCH(event) {
	const { yt, body } = await target(event);
	const text = String(body.text ?? '').trim();
	if (!text) error(400, 'Empty comment');
	const ok = await tvEditComment(yt, event.params.id, body.commentId, text).catch((e) => error(502, 'YouTube refused the edit: ' + e.message));
	if (!ok) error(502, 'YouTube did not change the comment');
	return json({ ok: true });
}
