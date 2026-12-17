<script>
	// "Sign in with Google" using Google's device flow (enter a code at
	// google.com/device — the way TVs sign in), so ViewTube never sees your
	// password and needs no API key. Cookie sign-in is offered as a fallback.
	import { Dialog, Button, Spinner, Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { auth, refreshAuth, startGoogleSignIn, signInWithCookie } from '#lib/state/auth.svelte.js';
	import { loadRemoteWatchLater } from '#lib/state/library.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { refreshAll } from '$app/navigation';

	/** @type {'choose' | 'code' | 'cookie'} */
	let step = $state('choose');
	let busy = $state(false);
	let error = $state('');
	let cookie = $state('');
	const pending = $derived(auth.state.pending);

	// Poll while the user enters the code on their phone / other tab.
	$effect(() => {
		if (step !== 'code' || !ui.signInOpen) return;
		const t = setInterval(async () => {
			const s = await refreshAuth();
			if (s.signedIn) done();
			else if (s.pending?.status === 'error') error = s.pending.error ?? m.sign_in_failed();
		}, 3000);
		return () => clearInterval(t);
	});

	function done() {
		ui.signInOpen = false;
		step = 'choose';
		toast(m.toast_signed_in());
		loadRemoteWatchLater();
		refreshAll();
	}

	/** @param {string} code */
	function copyCode(code) {
		navigator.clipboard
			.writeText(code)
			.then(() => toast(m.toast_code_copied()))
			.catch(() => {});
	}

	async function google() {
		busy = true;
		error = '';
		try {
			const p = await startGoogleSignIn();
			step = 'code';
			copyCode(p.code);
		} catch (e) {
			error = /** @type {Error} */ (e).message;
		} finally {
			busy = false;
		}
	}

	async function withCookie() {
		busy = true;
		error = '';
		try {
			const s = await signInWithCookie(cookie);
			if (s.signedIn) done();
		} catch (e) {
			error = /** @type {Error} */ (e).message;
		} finally {
			busy = false;
		}
	}
</script>

<Dialog bind:open={ui.signInOpen} title={m.sign_in()} width="max-w-md">
	{#if step === 'choose'}
		<p class="text-fg-muted mb-6">{m.sign_in_intro()}</p>
		<button
			type="button"
			onclick={google}
			disabled={busy}
			class="border-line hover:bg-tint flex h-11 w-full items-center justify-center gap-3 rounded-full border font-medium transition"
		>
			{#if busy}<Spinner size={20} />{:else}
				<svg viewBox="0 0 48 48" class="size-5" aria-hidden="true">
					<path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
					<path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
					<path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
					<path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
				</svg>
			{/if}
			{m.sign_in_google()}
		</button>
		<button type="button" class="text-link mt-4 w-full text-center text-sm hover:underline" onclick={() => (step = 'cookie')}>
			{m.sign_in_cookie_instead()}
		</button>
	{:else if step === 'code' && pending}
		<ol class="flex flex-col gap-5">
			<li>
				<p class="text-fg-muted text-sm">{m.sign_in_step_open()}</p>
				<a href={pending.url} target="_blank" rel="noopener noreferrer" onclick={() => pending && copyCode(pending.code)} class="text-link inline-flex items-center gap-1 text-lg font-medium hover:underline">
					{pending.url.replace(/^https?:\/\//, '')}<Icon name="external" size={18} />
				</a>
			</li>
			<li>
				<p class="text-fg-muted text-sm">{m.sign_in_step_code()}</p>
				<button
					type="button"
					title={m.copy()}
					class="bg-tint mt-1 w-full rounded-xl py-4 font-mono text-3xl font-bold tracking-[0.2em]"
					onclick={() => (navigator.clipboard.writeText(pending.code), toast(m.toast_code_copied()))}>{pending.code}</button
				>
			</li>
			<li class="text-fg-muted flex items-center gap-3 text-sm"><Spinner size={18} />{m.sign_in_waiting()}</li>
		</ol>
	{:else if step === 'cookie'}
		<p class="text-fg-muted mb-3 text-sm">{m.sign_in_cookie_help()}</p>
		<textarea
			bind:value={cookie}
			rows="4"
			placeholder="SAPISID=…; __Secure-3PSID=…"
			class="border-line w-full rounded-lg border bg-transparent p-3 font-mono text-xs outline-none"
		></textarea>
		<div class="mt-3 flex justify-between">
			<Button variant="ghost" onclick={() => (step = 'choose')}>{m.back()}</Button>
			<Button variant="filled" disabled={!cookie.trim() || busy} onclick={withCookie}>{m.sign_in()}</Button>
		</div>
	{/if}
	{#if error}<p class="text-accent mt-4 text-sm">{error}</p>{/if}
	<p class="text-fg-muted mt-6 text-xs">{m.sign_in_privacy()}</p>
</Dialog>
