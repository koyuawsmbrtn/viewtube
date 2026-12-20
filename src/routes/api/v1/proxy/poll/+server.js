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
	const { workerId } = recordHeartbeat(payload, ip);
	const job = await waitForJob(workerId, request.signal);
	if (!job) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
	return json(job, { headers: { 'cache-control': 'no-store' } });
}
