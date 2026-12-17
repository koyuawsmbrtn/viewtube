<script>
	import { Button } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { isSubscribed, setSubscribed } from '#lib/state/library.svelte.js';

	/** @type {{ channel: { id: string, title: string, thumbnail: string }, initial?: boolean }} */
	let { channel, initial } = $props();
	const subscribed = $derived(isSubscribed(channel.id, initial));
</script>

<Button
	variant={subscribed ? 'tonal' : 'inverse'}
	icon={subscribed ? 'subscriptions' : undefined}
	onclick={() => setSubscribed(channel, !subscribed)}>{subscribed ? m.subscribed() : m.subscribe()}</Button
>
