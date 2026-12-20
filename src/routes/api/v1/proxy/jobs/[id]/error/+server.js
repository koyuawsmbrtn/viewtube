import { json } from '@sveltejs/kit';
import { deliverError } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ params, request }) {
	/** @type {any} */
	let payload = {};
	try {
		payload = await request.json();
	} catch {}
	const ok = deliverError(params.id, Number(payload?.status) || 502, String(payload?.message ?? 'Upstream error').slice(0, 500));
	if (!ok) return json({ error: 'Job not active' }, { status: 404 });
	return new Response(null, { status: 204 });
}
