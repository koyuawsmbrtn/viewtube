<script>
	// Plain YouTube text with clickable links, timestamps, #tags and @mentions.
	import { segments } from '#lib/utils/text.js';
	import { seekTo } from '#lib/state/player.svelte.js';

	/** @type {{ text: string, class?: string }} */
	let { text, class: cls = '' } = $props();
	const parts = $derived(segments(text));
</script>

<span class={['break-words whitespace-pre-wrap', cls]}
	>{#each parts as p, i (i)}{#if p.kind === 'text'}{p.text}{:else if p.kind === 'time'}<button
				type="button"
				class="text-link hover:underline"
				onclick={() => seekTo(p.seconds)}>{p.text}</button
			>{:else}<a
				href={p.href}
				class="text-link hover:underline"
				target={p.external ? '_blank' : undefined}
				rel={p.external ? 'noopener noreferrer' : undefined}>{p.text}</a
			>{/if}{/each}</span
>
