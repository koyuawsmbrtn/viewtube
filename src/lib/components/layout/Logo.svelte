<script>
	// ViewTube's own mark: a red lens with a play triangle.
	/** @type {{ class?: string }} */
	let { class: cls = '' } = $props();
</script>

<span class={['inline-flex items-center gap-1 select-none', cls]}>
	<svg viewBox="0 0 32 24" class="h-6 w-8" aria-hidden="true">
		<defs>
			<linearGradient id="vt-logo" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" stop-color="#ff4e45" />
				<stop offset="1" stop-color="#e00030" />
			</linearGradient>
		</defs>
		<path d="M16 1C8 1 2.5 7 1 12c1.5 5 7 11 15 11s13.5-6 15-11C29.5 7 24 1 16 1z" fill="url(#vt-logo)" />
		<path d="M13 7.5v9l7.5-4.5z" fill="#fff" />
	</svg>
	<span class="text-[19px] font-bold tracking-[-0.06em]">ViewTube</span>
</span>
