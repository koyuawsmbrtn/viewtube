import { error, json } from '@sveltejs/kit';

/** @param {string} s */
const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** @param {string} raw @param {string} origin */
function videoId(raw, origin) {
	let u;
	try {
		u = new URL(raw, origin);
	} catch {
		return null;
	}
	const id =
		u.searchParams.get('v') ??
		/^\/(?:embed|shorts|live)\/([\w-]{11})/.exec(u.pathname)?.[1] ??
		(u.hostname === 'youtu.be' ? u.pathname.slice(1) : null);
	return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** @param {Record<string, string | number>} data */
function xml(data) {
	const fields = Object.entries(data).map(([k, v]) => `<${k}>${escape(String(v))}</${k}>`).join('');
	return new Response(`<?xml version="1.0" encoding="utf-8" standalone="yes"?><oembed>${fields}</oembed>`, {
		headers: { 'content-type': 'text/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' }
	});
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, fetch }) {
	const format = url.searchParams.get('format') ?? 'json';
	if (format !== 'json' && format !== 'xml') error(501, 'Format not implemented');
	const id = videoId(url.searchParams.get('url') ?? '', url.origin);
	if (!id) error(404, 'Not found');

	const res = await fetch(`/api/v1/videos/${id}`);
	if (!res.ok) error(res.status === 451 ? 403 : 404, 'Not found');
	const video = /** @type {import('#lib/api.js').VideoDetails} */ (await res.json());

	const maxWidth = Number(url.searchParams.get('maxwidth')) || 0;
	const maxHeight = Number(url.searchParams.get('maxheight')) || 0;
	let width = maxWidth ? Math.min(maxWidth, 1280) : 200;
	let height = Math.round((width * 9) / 16);
	if (maxHeight && height > maxHeight) {
		height = maxHeight;
		width = Math.round((height * 16) / 9);
	}

	const src = `${url.origin}/embed/${id}?feature=oembed`;
	const data = {
		title: video.title,
		author_name: video.author,
		author_url: `${url.origin}/channel/${video.authorId}`,
		type: 'video',
		height,
		width,
		version: '1.0',
		provider_name: 'ViewTube',
		provider_url: `${url.origin}/`,
		thumbnail_height: 360,
		thumbnail_width: 480,
		thumbnail_url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
		html: `<iframe width="${width}" height="${height}" src="${src}" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen title="${escape(video.title)}"></iframe>`
	};
	return format === 'xml' ? xml(data) : json(data, { headers: { 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
