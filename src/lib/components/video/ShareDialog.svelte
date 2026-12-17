<script>
	import { Dialog, Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { clock, parseClock } from '#lib/utils/format.js';
	import { shareUrl, embedCode } from '#lib/utils/share.js';
	import ShareTargets from './ShareTargets.svelte';

	const target = $derived(ui.shareTarget);
	let startAt = $state(false);
	let embed = $state(false);
	let time = $state('0:00');

	$effect(() => {
		if (target) {
			startAt = false;
			embed = false;
			time = clock(target.at);
		}
	});

	const seconds = $derived(Math.max(0, parseClock(time) || 0));
	const at = $derived(startAt ? seconds : 0);
	const url = $derived(target ? shareUrl(target.id, at) : '');
	const code = $derived(target ? embedCode(target.id, at) : '');

	/** @param {string} text */
	async function copy(text) {
		await navigator.clipboard.writeText(text);
		toast(m.toast_link_copied());
	}
</script>

<Dialog bind:open={() => !!target, (v) => !v && (ui.shareTarget = null)} title={embed ? m.share_embed() : m.share()} width="max-w-[460px]">
	{#if target}
		{#if embed}
			<button type="button" class="text-link mb-3 flex items-center gap-1 text-sm" onclick={() => (embed = false)}>
				<Icon name="chevronLeft" size={18} class="rtl:rotate-180" />{m.back()}
			</button>
			<textarea readonly rows="5" class="bg-page border-line w-full resize-none rounded-xl border p-3 font-mono text-xs outline-none" onfocus={(e) => e.currentTarget.select()}>{code}</textarea>
			<div class="mt-3 flex justify-end">
				<button type="button" class="bg-link h-9 rounded-full px-4 text-sm font-medium text-white" onclick={() => copy(code)}>{m.copy()}</button>
			</div>
		{:else}
			<ShareTargets {url} title={target.title} onembed={() => (embed = true)} />
			<div class="bg-page border-line mt-6 flex items-center gap-2 rounded-xl border p-2 ps-4">
				<input readonly value={url} class="min-w-0 flex-1 bg-transparent text-sm outline-none" onfocus={(e) => e.currentTarget.select()} />
				<button type="button" class="bg-link h-9 shrink-0 rounded-full px-4 text-sm font-medium text-white" onclick={() => copy(url)}>{m.copy()}</button>
			</div>
		{/if}
		<hr class="border-line mt-6" />
		<div class="mt-4 flex items-center gap-4 text-sm">
			<label class="flex items-center gap-4">
				<input type="checkbox" class="accent-fg size-5" bind:checked={startAt} />
				<span>{m.share_start_at()}</span>
			</label>
			<input
				bind:value={time}
				oninput={() => (startAt = true)}
				onblur={() => (time = clock(seconds))}
				inputmode="numeric"
				aria-label={m.share_start_at()}
				class={['border-line focus:border-link w-20 border-b bg-transparent py-0.5 outline-none', !startAt && 'text-fg-muted']}
			/>
		</div>
	{/if}
</Dialog>
