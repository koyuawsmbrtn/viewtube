import { json } from '@sveltejs/kit';
import { deliverResponse } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ params, request }) {
	const res = await deliverResponse(params.id, request);
	if (res.ok) return new Response(null, { status: 204 });
	return json({ error: res.message }, { status: res.status });
}
