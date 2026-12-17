<script>
	// "Add a comment…" box. Signed out, focusing it opens the sign-in dialog.
	import { untrack } from 'svelte';
	import { Avatar, Button } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import CommentGifs from './CommentGifs.svelte';

	/**
	 * @type {{
	 *   placeholder: string,
	 *   initial?: string,
	 *   compact?: boolean,
	 *   autofocus?: boolean,
	 *   submitLabel?: string,
	 *   onsubmit: (text: string) => Promise<void>,
	 *   oncancel?: () => void,
	 * }}
	 */
	let { placeholder, initial = '', compact = false, autofocus = false, submitLabel, onsubmit, oncancel } = $props();
	// Seeded once from the props (e.g. "@handle " when replying to a reply).
	let text = $state(untrack(() => initial));
	let active = $state(untrack(() => autofocus));
	let busy = $state(false);

	async function submit() {
		if (!text.trim() || busy) return;
		busy = true;
		try {
			await onsubmit(text.trim());
			text = '';
			active = false;
			oncancel?.();
		} finally {
			busy = false;
		}
	}

	/** Grow the textarea with its content. @param {HTMLTextAreaElement} el */
	function autosize(el) {
		const fit = () => ((el.style.height = 'auto'), (el.style.height = el.scrollHeight + 'px'));
		el.addEventListener('input', fit);
		fit();
		if (autofocus) el.focus(), el.setSelectionRange(el.value.length, el.value.length);
		return { destroy: () => el.removeEventListener('input', fit) };
	}
</script>

<div class="flex gap-3">
	<Avatar src={auth.state.account?.photo} name={auth.state.account?.name ?? '?'} size={compact ? 24 : 40} />
	<div class="flex-1">
		<textarea
			use:autosize
			bind:value={text}
			rows="1"
			{placeholder}
			aria-label={placeholder}
			onfocus={(e) => {
				if (!auth.state.signedIn) {
					e.currentTarget.blur();
					ui.signInOpen = true;
				} else active = true;
			}}
			onkeydown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}
			class="border-line focus:border-fg w-full resize-none border-b bg-transparent pb-1 outline-none"
		></textarea>
		<CommentGifs {text} />
		{#if active}
			<div class="mt-2 flex justify-end gap-2">
				<Button variant="ghost" onclick={() => ((active = false), (text = ''), oncancel?.())}>{m.cancel()}</Button>
				<Button variant="filled" disabled={!text.trim() || busy} onclick={submit}>{submitLabel ?? (compact ? m.reply() : m.comment())}</Button>
			</div>
		{/if}
	</div>
</div>
