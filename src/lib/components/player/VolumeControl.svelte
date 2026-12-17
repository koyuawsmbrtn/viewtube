<script>
	import { IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';

	/** @type {{ volume: number, muted: boolean }} */
	let { volume = $bindable(), muted = $bindable() } = $props();
	const icon = $derived(muted || volume === 0 ? 'volumeOff' : volume < 0.5 ? 'volumeDown' : 'volumeUp');
</script>

<div class="group/vol flex items-center">
	<IconButton icon={icon} label={muted ? m.unmute() + ' (m)' : m.mute() + ' (m)'} onclick={() => (muted = !muted)} />
	<input
		type="range"
		min="0"
		max="1"
		step="0.01"
		aria-label={m.volume()}
		value={muted ? 0 : volume}
		oninput={(e) => {
			volume = Number(e.currentTarget.value);
			muted = volume === 0;
		}}
		class="h-1 w-0 cursor-pointer accent-white opacity-0 transition-all duration-200 group-hover/vol:me-2 group-hover/vol:w-16 group-hover/vol:opacity-100 focus:w-16 focus:opacity-100"
	/>
</div>
