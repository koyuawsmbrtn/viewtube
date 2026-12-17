import { error } from '@sveltejs/kit';
import { sessionId } from '#lib/server/auth.js';
import { bridged, bridgeFetch } from '#lib/server/bridge.js';
import { GOOG_API_KEY } from 'bgutils-js/utils';

/** @type {import('./$types').RequestHandler} */
export async function POST({ url, cookies, request }) {
	const sid = sessionId(cookies, url);
	if (!sid || !bridged(sid)) error(409, 'No browser bridge');
	const name = url.searchParams.get('name');
	if (name !== 'Create' && name !== 'GenerateIT') error(400, 'Unknown call');
	const res = await bridgeFetch(sid)(`https://www.youtube.com/api/jnn/v1/${name}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json+protobuf', 'x-user-agent': 'grpc-web-javascript/0.1', 'x-goog-api-key': GOOG_API_KEY },
		body: await request.text()
	});
	return new Response(await res.arrayBuffer(), { status: res.status, headers: { 'content-type': 'application/json' } });
}
