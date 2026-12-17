<script>
	// "Stats for nerds".
	import { m } from '#lib/paraglide/messages.js';
	import { IconButton } from '#lib/components/ui/index.js';

	/** @type {{ engine: import('./engine.js').Engine | null, videoId: string, media: HTMLVideoElement | undefined, onclose: () => void }} */
	let { engine, videoId, media, onclose } = $props();
	/** @type {ReturnType<import('./engine.js').Engine['stats']>} */
	let stats = $state(null);

	$effect(() => {
		const t = setInterval(() => (stats = engine?.stats() ?? null), 500);
		return () => clearInterval(t);
	});
	const kbps = (/** @type {number} */ b) => `${Math.round(b / 1000).toLocaleString()} Kbps`;
</script>

<div class="absolute start-3 top-3 z-20 rounded bg-black/75 p-3 pe-10 font-mono text-[11px] leading-4 text-white">
	<IconButton icon="close" size="sm" label={m.close()} class="absolute end-0.5 top-0.5" onclick={onclose} />
	{#if stats}
		<dl class="grid grid-cols-[auto_1fr] gap-x-3">
			<dt class="text-end font-bold">Video ID</dt><dd>{videoId}</dd>
			<dt class="text-end font-bold">Viewport</dt><dd>{media?.clientWidth}×{media?.clientHeight}</dd>
			<dt class="text-end font-bold">Current</dt><dd>{stats.resolution}</dd>
			<dt class="text-end font-bold">Dropped</dt><dd>{stats.droppedFrames} / {stats.decodedFrames}</dd>
			<dt class="text-end font-bold">Codecs</dt><dd>{stats.codecs}</dd>
			<dt class="text-end font-bold">Connection</dt><dd>{kbps(stats.bandwidth)}</dd>
			<dt class="text-end font-bold">Stream</dt><dd>{kbps(stats.streamBandwidth)}</dd>
			<dt class="text-end font-bold">Buffer</dt><dd>{stats.bufferHealth.toFixed(2)} s</dd>
		</dl>
	{/if}
</div>
