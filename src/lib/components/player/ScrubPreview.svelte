<script>
	import { storyboardFrame } from './storyboard.js';

	/**
	 * @type {{
	 *   storyboard: import('#lib/api.js').Storyboard,
	 *   time: number,
	 *   width: number,
	 *   height: number
	 * }}
	 */
	let { storyboard, time, width, height } = $props();

	const frame = $derived(storyboardFrame(storyboard, time));
	const scale = $derived(frame ? Math.min(width / frame.w, height / frame.h) : 1);
</script>

{#if frame}
	<div class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black">
		<div
			class="bg-no-repeat"
			style:width="{frame.w * scale}px"
			style:height="{frame.h * scale}px"
			style:background-image="url({frame.url})"
			style:background-size="{frame.sheetW * scale}px auto"
			style:background-position="-{frame.x * scale}px -{frame.y * scale}px"
		></div>
	</div>
{/if}
