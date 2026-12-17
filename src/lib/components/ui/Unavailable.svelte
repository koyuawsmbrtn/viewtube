<script>
	import { onDestroy } from 'svelte';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	/**
	 * @type {{
	 *   kind?: import('#lib/utils/unavailable.js').UnavailableKind,
	 *   reason?: string,
	 *   videoId?: string,
	 *   channelId?: string,
	 *   compact?: boolean,
	 *   onretry?: () => void,
	 *   }}
	 */
	let { kind = 'other', reason = '', videoId, channelId, compact = false, onretry } = $props();

	/** @type {Record<string, { icon: import('./icons.js').IconName, tone: string, title: () => string, body: () => string }>} */
	const looks = {
		bot: { icon: 'robot', tone: 'from-amber-500/30', title: m.unavail_bot_title, body: m.unavail_bot_body },
		members: { icon: 'star', tone: 'from-emerald-500/30', title: m.unavail_members_title, body: m.unavail_members_body },
		private: { icon: 'lock', tone: 'from-sky-500/30', title: m.unavail_private_title, body: m.unavail_private_body },
		age: { icon: 'block', tone: 'from-rose-500/30', title: m.unavail_age_title, body: m.unavail_age_body },
		region: { icon: 'globe', tone: 'from-violet-500/30', title: m.unavail_region_title, body: m.unavail_region_body },
		blocked: { icon: 'block', tone: 'from-neutral-500/30', title: m.unavail_blocked_title, body: m.unavail_blocked_body },
		removed: { icon: 'delete', tone: 'from-neutral-500/30', title: m.unavail_removed_title, body: m.unavail_removed_body },
		other: { icon: 'info', tone: 'from-neutral-500/30', title: m.unavail_other_title, body: () => '' }
	};
	const look = $derived(looks[kind] ?? looks.other);
	const signedIn = $derived(auth.state.signedIn);
	const offerSignIn = $derived(!signedIn && ['bot', 'members', 'private', 'age'].includes(kind));
	const youtube = $derived(videoId ? `https://www.youtube.com/watch?v=${videoId}` : 'https://www.youtube.com/');

	let wait = $state(0);
	let attempt = 0;
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let timer;

	function schedule() {
		clearInterval(timer);
		if (kind !== 'bot' || !onretry) return;
		wait = Math.min(15 * 2 ** attempt++, 240);
		timer = setInterval(() => {
			if (--wait > 0) return;
			clearInterval(timer);
			onretry?.();
		}, 1000);
	}

	$effect(() => {
		if (kind === 'bot') schedule();
		return () => clearInterval(timer);
	});
	onDestroy(() => clearInterval(timer));
</script>

<div class={['flex flex-col items-center text-center', compact ? 'gap-3 p-6' : 'gap-5 px-6 py-16']}>
	<div class={['flex items-center justify-center rounded-full bg-gradient-to-b to-transparent', look.tone, compact ? 'size-20' : 'size-32']}>
		<Icon name={look.icon} size={compact ? 40 : 64} />
	</div>
	<div class="max-w-lg">
		<h1 class={['font-bold', compact ? 'text-lg' : 'text-2xl']}>{look.title()}</h1>
		{#if look.body()}<p class={['mt-2', compact ? 'text-sm text-white/75' : 'text-fg-muted']}>{look.body()}</p>{/if}
		{#if reason && kind !== 'bot'}<p class={['mt-2 text-xs', compact ? 'text-white/55' : 'text-fg-muted']}>{m.unavail_youtube_says({ reason })}</p>{/if}
	</div>
	<div class="flex flex-wrap justify-center gap-2">
		{#if offerSignIn}
			<Button variant="inverse" icon="account" onclick={() => (ui.signInOpen = true)}>{m.sign_in()}</Button>
		{/if}
		{#if kind === 'bot'}
			<Button variant="tonal" icon="extension" href="/extension">{m.get_extension()}</Button>
		{/if}
		{#if kind === 'members' && channelId}
			<Button variant="tonal" icon="star" href={`https://www.youtube.com/channel/${channelId}/join`} target="_blank" rel="noopener noreferrer">{m.join_channel()}</Button>
		{/if}
		{#if onretry && (kind === 'bot' || kind === 'other')}
			<Button variant="tonal" onclick={() => (clearInterval(timer), (wait = 0), onretry?.())}>{m.try_again()}</Button>
		{/if}
		{#if ['age', 'region', 'members', 'other'].includes(kind)}
			<Button variant="ghost" icon="external" href={youtube} target="_blank" rel="noopener noreferrer">{m.open_on_youtube()}</Button>
		{/if}
		{#if !compact && ['removed', 'private', 'region', 'blocked'].includes(kind)}
			<Button variant="ghost" icon="home" href="/">{m.go_home()}</Button>
		{/if}
	</div>
	{#if wait > 0}<p class={['text-xs', compact ? 'text-white/55' : 'text-fg-muted']}>{m.retrying_in({ seconds: wait })}</p>{/if}
</div>
