import { takeJobBody } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, request }) {
	const { found, body } = takeJobBody(params.id, request);
	if (!found || body == null) return new Response(null, { status: 404 });
	return new Response(body, {
		status: 200,
		headers: { 'cache-control': 'no-store', 'content-type': 'application/octet-stream' }
	});
}
