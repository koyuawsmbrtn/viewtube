<script>
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, Icon, Unavailable } from '#lib/components/ui/index.js';

	const err = $derived(page.error);
	const missing = $derived(page.status === 404 && !err?.kind);
</script>

<svelte:head><title>{missing ? m.page_not_found_title() : (err?.message ?? 'ViewTube')} • ViewTube</title></svelte:head>

<div class="mx-auto max-w-3xl">
	{#if missing}
		<div class="flex flex-col items-center gap-5 px-6 py-24 text-center">
			<div class="flex size-32 items-center justify-center rounded-full bg-gradient-to-b from-neutral-500/30 to-transparent">
				<Icon name="search" size={64} />
			</div>
			<h1 class="text-2xl font-bold">{m.page_not_found_title()}</h1>
			<p class="text-fg-muted">{m.page_not_found_body()}</p>
			<Button variant="inverse" icon="home" href="/">{m.go_home()}</Button>
		</div>
	{:else}
		<Unavailable kind={err?.kind ?? 'other'} reason={err?.message} videoId={err?.videoId} channelId={err?.channelId} onretry={() => invalidateAll()} />
	{/if}
</div>
