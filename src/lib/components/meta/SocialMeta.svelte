<script>
	import { page } from '$app/state';
	import { excerpt } from '#lib/utils/text.js';

	/**
	 * @type {{
	 *   title: string,
	 *   description?: string,
	 *   path: string,
	 *   image?: string,
	 *   imageWidth?: number,
	 *   imageHeight?: number,
	 *   type?: string,
	 *   card?: 'summary' | 'summary_large_image' | 'player',
	 *   player?: string,
	 *   keywords?: string[],
	 *   oembed?: boolean
	 * }}
	 */
	let { title, description = '', path, image = '', imageWidth, imageHeight, type = 'website', card = 'summary', player = '', keywords = [], oembed = false } = $props();

	const origin = $derived(page.url.origin);
	const url = $derived(origin + path);
	const summary = $derived(excerpt(description, 160));
	const playerUrl = $derived(player && origin + player);
	const oembedUrl = $derived(`${origin}/oembed?url=${encodeURIComponent(url)}`);
</script>

<svelte:head>
	<link rel="canonical" href={url} />
	{#if oembed}
		<link rel="alternate" type="application/json+oembed" href="{oembedUrl}&format=json" {title} />
		<link rel="alternate" type="text/xml+oembed" href="{oembedUrl}&format=xml" {title} />
	{/if}
	<meta name="title" content={title} />
	{#if summary}<meta name="description" content={summary} />{/if}
	{#if keywords.length}<meta name="keywords" content={keywords.join(', ')} />{/if}

	<meta property="og:site_name" content="ViewTube" />
	<meta property="og:url" content={url} />
	<meta property="og:title" content={title} />
	{#if image}
		<meta property="og:image" content={image} />
		{#if imageWidth}<meta property="og:image:width" content={String(imageWidth)} />{/if}
		{#if imageHeight}<meta property="og:image:height" content={String(imageHeight)} />{/if}
	{/if}
	{#if summary}<meta property="og:description" content={summary} />{/if}
	<meta property="og:type" content={type} />
	{#if playerUrl}
		<meta property="og:video:url" content={playerUrl} />
		<meta property="og:video:secure_url" content={playerUrl} />
		<meta property="og:video:type" content="text/html" />
		<meta property="og:video:width" content="1280" />
		<meta property="og:video:height" content="720" />
		{#each keywords as tag (tag)}<meta property="og:video:tag" content={tag} />{/each}
	{/if}

	<meta name="twitter:card" content={card} />
	<meta name="twitter:url" content={url} />
	<meta name="twitter:title" content={title} />
	{#if summary}<meta name="twitter:description" content={summary} />{/if}
	{#if image}<meta name="twitter:image" content={image} />{/if}
	{#if playerUrl}
		<meta name="twitter:player" content={playerUrl} />
		<meta name="twitter:player:width" content="1280" />
		<meta name="twitter:player:height" content="720" />
	{/if}
</svelte:head>
