import { json } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { charts } from '#lib/server/charts.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, cookies }) {
	const params = url.searchParams.get('params');
	return json(await charts(sessionId(cookies, url), params && /^[\w%=-]+$/.test(params) ? decodeURIComponent(params) : null));
}
