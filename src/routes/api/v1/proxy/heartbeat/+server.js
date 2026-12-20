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
	const { workerId, cancelJobIds } = recordHeartbeat(payload, ip);
	return json({ ok: true, workerId, cancelJobIds }, { headers: { 'cache-control': 'no-store' } });
}
