import { json } from '@sveltejs/kit';
import { recordHeartbeat } from '#lib/server/proxyBroker.js';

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
	if (!res.ok) return json({ error: res.message }, { status: res.status });
	return json({ ok: true, workerId: res.workerId, cancelJobIds: res.cancelJobIds }, { headers: { 'cache-control': 'no-store' } });
}
