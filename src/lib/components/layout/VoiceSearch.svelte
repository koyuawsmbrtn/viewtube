<script>
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Dialog, Icon } from '#lib/components/ui/index.js';

	/** @type {{ open: boolean, onresult: (text: string) => void }} */
	let { open = $bindable(), onresult } = $props();

	let transcript = $state('');
	let listening = $state(false);
	let message = $state('');
	/** @type {any} */
	let recognition;

	function start() {
		const Recognition = /** @type {any} */ (window).SpeechRecognition ?? /** @type {any} */ (window).webkitSpeechRecognition;
		if (!Recognition) return (message = m.voice_failed());
		stop();
		const rec = new Recognition();
		rec.lang = getLocale();
		rec.interimResults = true;
		rec.continuous = false;
		rec.maxAlternatives = 1;
		let final = '';
		let failed = false;
		transcript = '';
		message = m.voice_listening();
		rec.onresult = (/** @type {any} */ e) => {
			transcript = Array.from(e.results, (/** @type {any} */ r) => r[0].transcript).join('');
			if (e.results[e.results.length - 1].isFinal) final = transcript.trim();
		};
		rec.onerror = (/** @type {any} */ e) => {
			failed = true;
			if (e.error === 'not-allowed' || e.error === 'service-not-allowed') message = m.voice_denied();
			else if (e.error === 'no-speech') message = m.voice_no_speech();
			else if (e.error !== 'aborted') message = m.voice_failed();
		};
		rec.onend = () => {
			listening = false;
			if (recognition === rec) recognition = undefined;
			if (!failed) final ||= transcript.trim();
			if (final) {
				open = false;
				onresult(final);
			} else if (!failed) message = m.voice_no_speech();
		};
		recognition = rec;
		listening = true;
		try {
			rec.start();
		} catch {
			listening = false;
			message = m.voice_failed();
		}
	}

	function stop() {
		if (!recognition) return;
		recognition.onresult = recognition.onerror = recognition.onend = null;
		recognition.abort();
		recognition = undefined;
		listening = false;
	}

	$effect(() => {
		if (!open) return;
		untrack(start);
		return stop;
	});
</script>

<Dialog bind:open width="max-w-xl">
	<div class="flex min-h-64 flex-col">
		<p class="min-h-16 text-2xl" aria-live="polite">{transcript || message}</p>
		{#if !listening}<p class="text-fg-muted mt-2 text-sm">{m.voice_retry()}</p>{/if}
		<div class="flex flex-1 items-center justify-center py-8">
			<button
				type="button"
				class={['flex size-16 items-center justify-center rounded-full transition-colors', listening ? 'pulse bg-accent text-white' : 'bg-tint text-fg']}
				aria-label={m.voice_search()}
				title={m.voice_search()}
				onclick={() => (listening ? recognition?.stop() : start())}
			>
				<Icon name="mic" size={32} />
			</button>
		</div>
	</div>
</Dialog>

<style>
	.pulse {
		animation: pulse 1.2s ease-out infinite;
	}

	@keyframes pulse {
		from {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent) 45%, transparent);
		}
		to {
			box-shadow: 0 0 0 18px transparent;
		}
	}
</style>
