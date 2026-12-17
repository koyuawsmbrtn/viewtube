import { json, error } from '@sveltejs/kit';
import { clientFor, authedClient, isTvSession } from '#lib/server/yt.js';
import { sessionId } from '#lib/server/auth.js';

/** ARGB integer → CSS colour. @param {number | undefined} n */
const argb = (n) => (n == null ? undefined : `#${(n >>> 0).toString(16).padStart(8, '0').slice(2)}`);

/**
 * Message runs → text and emoji. Standard emoji become plain Unicode text so the
 * OS emoji font draws them; only channel-specific (custom) emoji stay images.
 * @param {any} message
 */
function runs(message) {
	return (message?.runs ?? []).map((/** @type {any} */ r) =>
		r.emoji && !r.emoji.is_custom
			? { text: r.emoji.emoji_id || r.text || '' }
			: r.emoji
			? { emoji: r.emoji.image?.at?.(-1)?.url ?? r.emoji.image?.[0]?.url ?? '', alt: r.emoji.shortcuts?.[0] ?? r.text ?? '' }
			: { text: r.text ?? '' }
	);
}

/** @param {any} author */
function badges(author) {
	return (author?.badges ?? []).map((/** @type {any} */ b) => {
		const icon = String(b.icon_type ?? b.style ?? '').toUpperCase();
		const kind = icon.includes('OWNER') ? 'owner' : icon.includes('MODERATOR') ? 'moderator' : icon.includes('VERIFIED') ? 'verified' : b.custom_thumbnail ? 'member' : 'other';
		return { kind, label: b.tooltip ?? '', icon: b.custom_thumbnail?.at?.(-1)?.url ?? '' };
	});
}

/** Normalised chat item, or null for things we don't show. @param {any} it */
function item(it) {
	const base = {
		id: it.id,
		author: it.author?.name ?? '',
		authorId: it.author?.id ?? '',
		photo: it.author?.thumbnails?.[0]?.url ?? '',
		badges: badges(it.author),
		message: runs(it.message),
		time: Number(it.timestamp) || Date.now()
	};
	switch (it.type) {
		case 'LiveChatTextMessage':
			return { kind: 'text', ...base };
		case 'LiveChatPaidMessage':
			return { kind: 'paid', ...base, amount: it.purchase_amount ?? '', color: argb(it.body_background_color), headerColor: argb(it.header_background_color) };
		case 'LiveChatPaidSticker':
			return { kind: 'sticker', ...base, amount: it.purchase_amount ?? '', color: argb(it.background_color), sticker: it.sticker?.at?.(-1)?.url ?? '' };
		case 'LiveChatMembershipItem':
			return { kind: 'member', ...base, header: it.header_subtext?.toString() ?? it.header_primary_text?.toString() ?? '' };
		default:
			return null;
	}
}

/** Live chat as Server-Sent Events: "chat" (items) and "meta" (viewers…). */
/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url, cookies, request }) {
	if (!/^[\w-]{11}$/.test(params.id)) error(400, 'Bad video id');
	const yt = await clientFor(sessionId(cookies, url));
	const info = await yt.getInfo(params.id);
	let chat;
	try {
		chat = info.getLiveChat();
	} catch {
		error(404, 'Live chat is not available');
	}
	const encoder = new TextEncoder();

	const stream = new ReadableStream({
		start(controller) {
			const send = (/** @type {string} */ event, /** @type {unknown} */ data) => {
				try {
					controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
				} catch {}
			};
			/** @type {any[]} */
			let batch = [];
			const flush = setInterval(() => {
				if (batch.length) send('chat', batch.splice(0));
			}, 250);
			chat.on('chat-update', (action) => {
				if (action.type === 'AddChatItemAction') {
					const n = item(/** @type {any} */ (action).item);
					if (n) batch.push(n);
				}
			});
			chat.on('metadata-update', (md) => send('meta', { viewers: md.views?.view_count?.toString?.() ?? '', likes: md.likes?.default_text ?? '' }));
			chat.on('error', (e) => send('error', { message: /** @type {Error} */ (e).message }));
			chat.on('end', () => send('end', {}));
			chat.start();
			send('ready', {});
			request.signal.addEventListener('abort', () => {
				clearInterval(flush);
				chat.stop();
				try {
					controller.close();
				} catch {}
			});
		},
		cancel() {
			chat.stop();
		}
	});
	return new Response(stream, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }
	});
}

/** Send a chat message as the signed-in user. */
/** @type {import('./$types').RequestHandler} */
export async function POST({ params, url, cookies, request }) {
	const sid = sessionId(cookies, url);
	if (isTvSession(sid)) error(501, 'Chatting needs a youtube.com cookie sign-in; Google sign-in (TV) cannot send chat messages.');
	const yt = await authedClient(sid);
	if (!yt) error(401, 'Sign in to chat');
	const { text } = await request.json();
	if (!text?.trim()) error(400, 'Empty message');
	const info = await yt.getInfo(params.id);
	try {
		await info.getLiveChat().sendMessage(text.trim().slice(0, 200));
	} catch (e) {
		error(502, /** @type {Error} */ (e).message);
	}
	return json({ ok: true });
}
