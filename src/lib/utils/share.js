import { siWhatsapp, siFacebook, siX, siReddit, siBluesky, siTelegram, siThreads, siTumblr, siPinterest, siVk } from 'simple-icons';

/** @param {string} id @param {number} [at] */
export const shareUrl = (id, at) => `https://youtu.be/${id}${at ? `?t=${Math.floor(at)}` : ''}`;

/** @param {string} id @param {number} [at] */
export const embedCode = (id, at) =>
	`<iframe width="560" height="315" src="https://www.youtube.com/embed/${id}${at ? `?start=${Math.floor(at)}` : ''}" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;

const enc = encodeURIComponent;

/**
 * @typedef {{ name: string, path: string, color: string, fg?: string, href: (url: string, title: string) => string }} ShareTarget
 * @type {ShareTarget[]}
 */
export const targets = [
	{ name: 'WhatsApp', path: siWhatsapp.path, color: '#25D366', href: (u, t) => `https://wa.me/?text=${enc(`${t} ${u}`)}` },
	{ name: 'Facebook', path: siFacebook.path, color: '#0866FF', href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${enc(u)}` },
	{ name: 'X', path: siX.path, color: '#000000', href: (u, t) => `https://x.com/intent/post?url=${enc(u)}&text=${enc(t)}` },
	{ name: 'Bluesky', path: siBluesky.path, color: '#1185FE', href: (u, t) => `https://bsky.app/intent/compose?text=${enc(`${t} ${u}`)}` },
	{ name: 'Reddit', path: siReddit.path, color: '#FF4500', href: (u, t) => `https://www.reddit.com/submit?url=${enc(u)}&title=${enc(t)}` },
	{ name: 'Telegram', path: siTelegram.path, color: '#26A5E4', href: (u, t) => `https://t.me/share/url?url=${enc(u)}&text=${enc(t)}` },
	{ name: 'Threads', path: siThreads.path, color: '#000000', href: (u, t) => `https://www.threads.net/intent/post?text=${enc(`${t} ${u}`)}` },
	{ name: 'Tumblr', path: siTumblr.path, color: '#36465D', href: (u, t) => `https://www.tumblr.com/widgets/share/tool?canonicalUrl=${enc(u)}&title=${enc(t)}&posttype=link` },
	{ name: 'Pinterest', path: siPinterest.path, color: '#BD081C', href: (u, t) => `https://pinterest.com/pin/create/button/?url=${enc(u)}&description=${enc(t)}` },
	{ name: 'VK', path: siVk.path, color: '#0077FF', href: (u, t) => `https://vk.com/share.php?url=${enc(u)}&title=${enc(t)}` }
];
