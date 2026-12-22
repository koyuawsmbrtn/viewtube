<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { post } from '#lib/api.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	/** @type {{ videoId: string, channelId: string, points: string }} */
	let { videoId, channelId, points } = $props();

	let shown = $state('');
	let busy = $state(false);
	let hyped = $state(false);

	$effect(() => {
		videoId;
		shown = points;
		hyped = false;
	});

	async function hype() {
		if (!auth.state.signedIn) {
			ui.signInOpen = true;
			return;
		}
		if (busy) return;
		busy = true;
		try {
			const r = /** @type {{ message: string, remaining: string, points: string }} */ (
				await post('/actions', { action: 'hype', id: videoId, channel: channelId })
			);
			hyped = true;
			if (r.points) shown = r.points;
			toast([r.message || m.toast_hyped(), r.remaining].filter(Boolean).join(' • '), undefined, 6000);
		} catch (e) {
			toast(/** @type {Error} */ (e).message);
		} finally {
			busy = false;
		}
	}
</script>

<button
	type="button"
	class={['flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition', hyped ? 'bg-fg text-page' : 'bg-tint hover:bg-tint-strong']}
	aria-pressed={hyped}
	disabled={busy}
	onclick={hype}
>
	<Icon name="star" size={20} />
	{m.hype()}
	{#if shown}<span class="text-fg-muted ms-1 font-normal" class:text-page={hyped}>{shown}</span>{/if}
</button>
