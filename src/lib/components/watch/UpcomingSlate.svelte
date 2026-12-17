<script>
	import { invalidateAll } from '$app/navigation';
	import { api } from '#lib/api.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Icon } from '#lib/components/ui/index.js';
	import { reminderSet, toggleReminder } from '#lib/state/reminders.svelte.js';

	/** @type {{ video: import('#lib/api.js').VideoDetails }} */
	let { video } = $props();

	let now = $state(Date.now());
	const left = $derived(video.startsAt ? Math.max(0, video.startsAt - now) : null);
	const on = $derived(reminderSet(video.id, video.reminder));

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(t);
	});

	$effect(() => {
		if (left !== 0 && left !== null) return;
		const id = video.id;
		const t = setInterval(async () => {
			const v = /** @type {any} */ (await api(`/videos/${id}`).catch(() => null));
			if (v && !v.upcoming) invalidateAll();
		}, 15000);
		return () => clearInterval(t);
	});

	/** @param {number} ms */
	function countdown(ms) {
		const s = Math.floor(ms / 1000);
		if (s >= 86400) return unit(Math.floor(s / 86400), 'day');
		const hh = Math.floor(s / 3600);
		const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
		const ss = String(s % 60).padStart(2, '0');
		return hh ? `${hh}:${mm}:${ss}` : `${Math.floor(s / 60)}:${ss}`;
	}

	/** @param {number} n @param {string} u */
	const unit = (n, u) => new Intl.NumberFormat(getLocale(), { style: 'unit', unit: u, unitDisplay: 'long' }).format(n);

	const when = $derived(
		video.startsAt ? new Intl.DateTimeFormat(getLocale(), { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(video.startsAt) : ''
	);
	const premiere = $derived(video.lengthSeconds > 0);
</script>

<div class="relative flex size-full items-center justify-center overflow-hidden bg-black text-white sm:rounded-xl">
	<img src="https://i.ytimg.com/vi/{video.id}/maxresdefault.jpg" alt="" referrerpolicy="no-referrer" class="absolute inset-0 size-full object-cover opacity-40 blur-sm" onerror={(e) => (/** @type {HTMLImageElement} */ (e.currentTarget).src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`)} />
	<div class="relative flex flex-col items-center gap-2 px-6 text-center">
		{#if left}
			<p class="text-lg font-medium sm:text-2xl">
				{premiere ? m.upcoming_premiere_in({ time: countdown(left) }) : m.upcoming_live_in({ time: countdown(left) })}
			</p>
			<p class="text-sm text-white/80 sm:text-base">{when}</p>
		{:else}
			<p class="text-lg font-medium sm:text-2xl">{m.upcoming_starting({ author: video.author })}</p>
			<p class="text-sm text-white/80">{m.upcoming_starting_hint()}</p>
		{/if}
		{#if video.reminder !== null}
			<button
				type="button"
				class={['mt-4 flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition', on ? 'bg-white/20 hover:bg-white/30' : 'bg-white text-black hover:bg-white/90']}
				onclick={() => toggleReminder(video.id, video.reminder)}
			>
				<Icon name={on ? 'bellRing' : 'bell'} size={20} />{on ? m.notification_on() : m.notify_me()}
			</button>
		{/if}
	</div>
</div>
