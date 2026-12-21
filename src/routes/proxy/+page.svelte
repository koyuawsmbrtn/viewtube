<script>
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, Icon } from '#lib/components/ui/index.js';
	import { toast } from '#lib/state/toasts.svelte.js';

	const DEPLOY_URL =
		'https://deploy.workers.cloudflare.com/?url=https://github.com/koyuawsmbrtn/viewtube/tree/main/proxy-worker/cloudflare';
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

	<p>
		ViewTube talks to YouTube on your behalf. When many people watch through one server, YouTube starts to see that server as a bot
		and blocks it. A proxy worker lends ViewTube another way out to the internet, so the load is spread over many connections and
		everyone keeps watching.
	</p>
	<p>
		The worker connects to ViewTube by itself, picks up requests for YouTube, fetches them and sends the answers back. It needs no open
		ports, no account and no sign in. It only ever talks to YouTube and Google video hosts.
	</p>
	{#if online !== null}
		<p class="text-fg-muted text-sm">
			{online === 1 ? '1 worker is' : `${online} workers are`} connected to this instance right now.
		</p>
	{/if}

	<h2>Cloudflare Workers</h2>
	<p>
		The quickest way. Press the button, sign in to Cloudflare and confirm. It runs on the free plan, and you can delete it from your
		Cloudflare dashboard at any time.
	</p>
	<p>
		<a href={DEPLOY_URL} target="_blank" rel="noopener noreferrer" class="inline-block">
			<img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare" height="32" />
		</a>
	</p>
	{#if !isDefault}
		<p>
			The worker serves viewtu.be unless told otherwise. To serve this instance, set <code class="font-mono">WORKER_URL</code> to the
			address below while setting it up, or later under Settings, Variables and Secrets of the worker.
		</p>
		{@render code(origin)}
	{/if}
	<p class="text-fg-muted text-sm">
		Cloudflare sends the traffic from its own data centers. That helps spread the load, but YouTube trusts home connections more, so
		running the worker at home helps the most.
	</p>

	<h2>At home or on a server</h2>
	<p>
		Any always on computer with Docker or Podman works: a home server, a Raspberry Pi, a NAS or a spare laptop. Run this one line in a
		terminal. It downloads the worker, builds it for your machine and keeps it running in the background.
	</p>
	{@render code(command)}
	<p>Check that the worker shows up here:</p>
	{@render code(`${origin}/proxy-health`)}

	<h2>Good to know</h2>
	<ul>
		<li>The worker only passes through requests to YouTube and Google. It cannot be used to reach anything else.</li>
		<li>Videos people watch through your worker use your upload bandwidth.</li>
		<li>If your worker goes offline, ViewTube notices within a minute and carries on without it.</li>
		<li>
			The source code of both workers is on <a href="https://codeberg.org/koyuspace/viewtube/src/branch/main/proxy-worker" target="_blank"
				rel="noopener noreferrer">Codeberg</a
			>.
		</li>
	</ul>

	<p class="mt-6">
		<Button variant="outline" icon="external" href="https://codeberg.org/koyuspace/viewtube#proxy-worker" target="_blank" rel="noopener noreferrer"
			>{m.run_a_proxy_docs()}</Button
		>
	</p>
</article>
