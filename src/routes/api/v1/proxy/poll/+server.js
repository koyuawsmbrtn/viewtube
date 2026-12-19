import { json } from '@sveltejs/kit';
import { recordHeartbeat, waitForJob } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, getClientAddress }) {
	let payload = {};
	try {
		payload = await request.json();
	} catch {}
	let ip = null;
	try {
		ip = getClientAddress();
	} catch {}
	const res = recordHeartbeat(payload, ip);
	if (!res.ok || !res.workerId) return json({ error: res.message ?? 'Rejected' }, { status: res.status });
	const job = await waitForJob(res.workerId, request.signal);
	if (!job) return new Response(null, { status: 204 });
	return json(job, { headers: { 'cache-control': 'no-store' } });
}
