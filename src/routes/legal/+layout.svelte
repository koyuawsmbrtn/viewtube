<script>
	/** @type {{ children: import('svelte').Snippet }} */
	let { children } = $props();
</script>

<article
	class="mx-auto max-w-3xl px-4 py-10 leading-relaxed sm:px-6 [&_a]:text-link [&_a]:underline [&_h1]:mb-6 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-5 [&_h3]:mb-1 [&_h3]:font-medium [&_li]:ms-5 [&_li]:list-disc [&_p]:mb-3 [&_ul]:mb-3"
>
	{@render children()}
</article>
