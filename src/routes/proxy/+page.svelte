<script>
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, Icon } from '#lib/components/ui/index.js';
	import { toast } from '#lib/state/toasts.svelte.js';

	const DEPLOY_URL =
		'https://deploy.workers.cloudflare.com/?url=https://github.com/koyuawsmbrtn/viewtube/tree/main/proxy-worker/cloudflare';
	const SOURCE_LINK =
		'<a href="https://codeberg.org/koyuspace/viewtube/src/branch/main/proxy-worker" target="_blank" rel="noopener noreferrer">Codeberg</a>';
	const SETUP_URL = 'https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh';

	const origin = $derived(page.url.origin);
	const isDefault = $derived(origin === 'https://viewtu.be');
	const command = $derived(isDefault ? `curl -fsSL ${SETUP_URL} | sh` : `curl -fsSL ${SETUP_URL} | WORKER_URL=${origin} sh`);

	/** @type {number | null} */
	let online = $state(null);

	$effect(() => {
		fetch('/proxy-health')
			.then((r) => r.json())
			.then((h) => (online = Number(h.onlineWorkers) || 0))
			.catch(() => (online = null));
	});

	/** @param {string} text */
	async function copy(text) {
		await navigator.clipboard.writeText(text);
		toast(m.toast_copied());
	}
</script>

<svelte:head><title>{m.run_a_proxy()} • ViewTube</title></svelte:head>

{#snippet code(/** @type {string} */ text)}
	<div class="bg-tint my-3 flex items-start gap-2 rounded-xl p-3">
		<code class="min-w-0 flex-1 font-mono text-sm break-all">{text}</code>
		<button type="button" class="hover:bg-tint shrink-0 rounded-full p-1" title={m.copy()} aria-label={m.copy()} onclick={() => copy(text)}>
			<Icon name="copy" size={20} />
		</button>
	</div>
{/snippet}

<article
	class="mx-auto max-w-3xl px-4 py-10 leading-relaxed sm:px-6 [&_a]:text-link [&_h1]:mb-6 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_li]:ms-5 [&_li]:list-disc [&_p]:mb-3 [&_ul]:mb-3"
>
	<h1>{m.run_a_proxy()}</h1>

	<p>{m.proxy_intro()}</p>
	<p>{m.proxy_how()}</p>
	{#if online !== null}
		<p class="text-fg-muted text-sm">
			{online === 1 ? m.proxy_online_one() : m.proxy_online({ count: online })}
		</p>
	{/if}

	<h2>Cloudflare Workers</h2>
	<p>{m.proxy_cloudflare_text()}</p>
	<p>
		<a href={DEPLOY_URL} target="_blank" rel="noopener noreferrer" class="inline-block">
			<img src="https://deploy.workers.cloudflare.com/button" alt={m.proxy_deploy_alt()} height="32" />
		</a>
	</p>
	{#if !isDefault}
		<p>{@html m.proxy_cloudflare_instance({ variable: '<code class="font-mono">WORKER_URL</code>' })}</p>
		{@render code(origin)}
	{/if}
	<p class="text-fg-muted text-sm">{m.proxy_cloudflare_note()}</p>

	<h2>{m.proxy_home_title()}</h2>
	<p>{m.proxy_home_text()}</p>
	{@render code(command)}
	<p>{m.proxy_home_check()}</p>
	{@render code(`${origin}/proxy-health`)}

	<h2>{m.proxy_good_to_know()}</h2>
	<ul>
		<li>{m.proxy_fact_scope()}</li>
		<li>{m.proxy_fact_bandwidth()}</li>
		<li>{m.proxy_fact_offline()}</li>
		<li>{@html m.proxy_fact_source({ link: SOURCE_LINK })}</li>
	</ul>

	<p class="mt-6">
		<Button variant="outline" icon="external" href="https://codeberg.org/koyuspace/viewtube#proxy-worker" target="_blank" rel="noopener noreferrer"
			>{m.run_a_proxy_docs()}</Button
		>
	</p>
</article>
