<script>
	import { toasts, dismiss } from '#lib/state/toasts.svelte.js';
</script>

<div class="pointer-events-none fixed start-4 bottom-4 z-[100] flex flex-col gap-2" aria-live="polite">
	{#each toasts as t (t.id)}
		<div class="bg-inverse text-on-inverse animate-slide-up pointer-events-auto flex min-w-72 items-center justify-between gap-6 rounded-lg px-4 py-3 shadow-lg">
			<span>{t.text}</span>
			{#if t.action}
				<button
					type="button"
					class="text-link font-medium dark:text-[#065fd4]"
					onclick={() => {
						t.action?.run();
						dismiss(t.id);
					}}>{t.action.label}</button
				>
			{/if}
		</div>
	{/each}
</div>
