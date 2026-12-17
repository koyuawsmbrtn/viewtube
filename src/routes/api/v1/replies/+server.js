import { json, error } from '@sveltejs/kit';
import { fetchReplies, repliesEndpoint, remember, recall } from '#lib/server/yt.js';

/** GET ?thread=<token> loads replies; ?continuation=<token> loads more. */
/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
	const cont = recall(url.searchParams.get('continuation'));
	const thread = cont ? null : recall(url.searchParams.get('thread'));
	if (!cont && !thread) error(410, 'Comments expired, reload the page');

	const yt = cont?.yt ?? thread.yt;
	const endpoint = cont?.endpoint ?? repliesEndpoint(thread.thread);
	if (!endpoint) return json({ replies: [], continuation: null });

	const { replies, next } = await fetchReplies(yt, endpoint);
	return json({ replies, continuation: next ? remember({ yt, endpoint: next }) : null });
}
