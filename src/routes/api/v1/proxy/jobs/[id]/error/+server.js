import { json } from '@sveltejs/kit';
import { deliverError } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ params, request }) {
	let payload = {};
	try {
		payload = await request.json();
	} catch {}
	const ok = deliverError(
		params.id,
		request,
		Number(/** @type {any} */ (payload)?.status) || 502,
		String(/** @type {any} */ (payload)?.message ?? 'Upstream error')
	);
	if (!ok) return json({ error: 'Job not active' }, { status: 404 });
	return new Response(null, { status: 204 });
}
