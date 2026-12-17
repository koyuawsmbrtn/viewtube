import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { sequence } from '@sveltejs/kit/hooks';
import { json } from '@sveltejs/kit';
import { isBlocked } from '#lib/server/blocklist.js';
import { egressContext } from '#lib/server/egress.js';
import { sessionId } from '#lib/server/auth.js';

const g = /** @type {any} */ (globalThis);
if (!g.__viewtubeSafetyNet) {
	g.__viewtubeSafetyNet = true;
	process.on('unhandledRejection', (reason) => console.error('[viewtube] unhandled rejection:', reason));
	process.on('uncaughtException', (err) => console.error('[viewtube] uncaught exception:', err));
}

const PER_VIDEO = /^\/api\/v1\/(?:videos|manifest\/dash|manifest\/hls|music|comments|replies|livechat|captions|dislikes|sponsorblock)\/([\w-]{11})(?:\/|$)/;

/** @type {import('@sveltejs/kit/hooks').Handle} */
const handleBlocklist = ({ event, resolve }) => {
	const id = PER_VIDEO.exec(event.url.pathname)?.[1] ?? event.url.searchParams.get('v');
	if (id && isBlocked(id) && event.url.pathname.startsWith('/api/')) {
		return json({ message: 'This video is not available on this ViewTube.', kind: 'blocked', videoId: id }, { status: 451 });
	}
	return resolve(event);
};

/** @type {import('@sveltejs/kit/hooks').Handle} */
const handleParaglide = ({ event, resolve }) => paraglideMiddleware(event.request, ({ request, locale }) => {
	return resolve({ ...event, request }, {
		transformPageChunk: ({ html }) => html.replace('%paraglide.lang%', locale).replace('%paraglide.dir%', getTextDirection(locale))
	});
});

/** @type {import('@sveltejs/kit/hooks').Handle} */
const handleEgress = ({ event, resolve }) => egressContext.run({ sid: sessionId(event.cookies, event.url) ?? null }, () => resolve(event));

export /** @type {import('@sveltejs/kit/hooks').Handle} */ const handle = sequence(handleEgress, handleBlocklist, handleParaglide);
