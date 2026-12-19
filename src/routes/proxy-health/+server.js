import { json } from '@sveltejs/kit';
import { brokerHealth } from '#lib/server/proxyBroker.js';

/** @type {import('./$types').RequestHandler} */
export async function GET() {
	return json(brokerHealth(), { headers: { 'cache-control': 'no-store' } });
}
