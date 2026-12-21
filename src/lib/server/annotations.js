/** @param {any} t */
const txt = (t) => (t == null ? '' : typeof t === 'string' ? t : (t.toString?.() ?? ''));

/** @param {any[] | undefined} thumbs */
function best(thumbs) {
	const t = [...(thumbs ?? [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0];
	if (!t?.url) return '';
	return t.url.startsWith('//') ? 'https:' + t.url : t.url;
}

/** @param {string} url */
function external(url) {
	try {
		const u = new URL(url, 'https://www.youtube.com');
		if (!/^https?:$/.test(u.protocol)) return '';
		if (u.hostname.endsWith('youtube.com') && u.pathname === '/redirect') return external(u.searchParams.get('q') ?? '');
		if (u.hostname.endsWith('youtube.com') || u.hostname === 'youtu.be') return u.pathname + u.search;
		return u.href;
	} catch {
		return '';
	}
}

/**
 * @param {any} endpoint
 * @returns {{ href: string, external: boolean } | null}
 */
function target(endpoint) {
	const p = endpoint?.payload ?? {};
	if (p.videoId) return { href: `/watch?v=${p.videoId}${p.playlistId ? `&list=${p.playlistId}` : ''}`, external: false };
	if (p.playlistId) return { href: `/playlist?list=${p.playlistId}`, external: false };
	if (p.browseId?.startsWith('VL')) return { href: `/playlist?list=${p.browseId.slice(2)}`, external: false };
	if (p.browseId?.startsWith('UC')) return { href: `/channel/${p.browseId}`, external: false };
	const url = p.url ?? endpoint?.metadata?.url;
	if (!url) return null;
	const href = external(url);
	if (!href) return null;
	return { href, external: /^https?:/.test(href) };
}

/** @param {any} info */
export function endscreen(info) {
	const elements = info.endscreen?.elements ?? [];
	return elements
		.map((/** @type {any} */ e) => {
			const link = target(e.endpoint);
			if (!link) return null;
			return {
				style: String(e.style ?? 'VIDEO'),
				title: txt(e.title),
				metadata: txt(e.metadata),
				image: best(e.image),
				icon: best(e.icon),
				duration: txt(e.thumbnail_overlays?.find((/** @type {any} */ o) => o.text)?.text),
				playlistLength: txt(e.playlist_length),
				left: e.left || 0,
				top: e.top || 0,
				width: e.width || 0.2,
				aspect: e.aspect_ratio || 16 / 9,
				start: (e.start_ms || 0) / 1000,
				end: (e.end_ms || 0) / 1000,
				...link
			};
		})
		.filter(Boolean);
}

/** @param {any} content */
function cardContent(content) {
	switch (content?.type) {
		case 'VideoInfoCardContent':
			return {
				kind: 'video',
				title: txt(content.title),
				subtitle: [txt(content.channel_name), txt(content.view_count)].filter(Boolean).join(' • '),
				image: best(content.video_thumbnails),
				badge: txt(content.duration)
			};
		case 'PlaylistInfoCardContent':
			return {
				kind: 'playlist',
				title: txt(content.title),
				subtitle: txt(content.channel_name),
				image: best(content.thumbnails),
				badge: txt(content.video_count)
			};
		case 'CollaboratorInfoCardContent':
			return {
				kind: 'channel',
				title: txt(content.channel_name),
				subtitle: [txt(content.custom_text), txt(content.subscriber_count)].filter(Boolean).join(' • '),
				image: best(content.channel_avatar),
				badge: ''
			};
		case 'SimpleCardContent':
			return {
				kind: 'link',
				title: txt(content.title),
				subtitle: txt(content.display_domain),
				image: best(content.image),
				badge: ''
			};
		default:
			return null;
	}
}

/** @param {any} info */
export function cards(info) {
	const list = info.cards?.cards ?? [];
	return list
		.map((/** @type {any} */ c) => {
			const body = cardContent(c.content);
			const link = target(c.content?.endpoint);
			if (!body || !link) return null;
			const cue = c.cue_ranges?.[0] ?? {};
			return {
				...body,
				...link,
				teaser: txt(c.teaser?.message),
				start: (Number(cue.start_card_active_ms) || 0) / 1000,
				teaserFor: (Number(cue.teaser_duration_ms) || 6000) / 1000
			};
		})
		.filter(Boolean);
}

/** @param {any} info */
export function watermark(info) {
	const featured = (info.annotations ?? []).map((/** @type {any} */ a) => a?.featured_channel).find(Boolean);
	const image = best(featured?.watermark);
	if (!image) return null;
	const channelId = featured.endpoint?.payload?.browseId ?? '';
	return {
		image,
		channel: txt(featured.channel_name),
		href: channelId ? `/channel/${channelId}` : '',
		start: (Number(featured.start_time_ms) || 0) / 1000,
		end: (Number(featured.end_time_ms) || 0) / 1000
	};
}
