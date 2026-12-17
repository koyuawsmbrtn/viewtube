<script>
	import Spinner from './Spinner.svelte';
	import Button from './Button.svelte';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ onmore: () => Promise<boolean | void>, enabled: boolean }} */
	let { onmore, enabled } = $props();
	let loading = $state(false);
	let failed = $state(false);
	let visible = false;

	const TIMEOUT_MS = 30000;

	/** @returns {Promise<boolean | void>} */
	function attempt() {
		return Promise.race([onmore(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS))]);
	}

	async function pump() {
		if (loading || failed) return;
		loading = true;
		try {
			for (let i = 0; i < 5 && visible && enabled; i++) {
				const grew = await attempt();
				if (grew === false) break;
				await new Promise((r) => requestAnimationFrame(() => r(null)));
			}
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	}

	function retry() {
		failed = false;
		visible = true;
		pump();
	}

	/** @param {HTMLElement} node */
	function sentinel(node) {
		const io = new IntersectionObserver(
			([entry]) => {
				visible = entry.isIntersecting;
				if (visible) pump();
			},
			{ rootMargin: '800px' }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}
</script>

{#if enabled}
	<div use:sentinel class="flex justify-center py-6">
		{#if loading}
			<Spinner />
		{:else if failed}
			<Button onclick={retry}>{m.retry()}</Button>
		{/if}
	</div>
{/if}
