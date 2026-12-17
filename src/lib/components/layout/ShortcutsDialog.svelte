<script>
	import { Dialog } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ui } from '#lib/state/ui.svelte.js';

	const groups = $derived([
		{
			title: m.shortcuts_playback(),
			keys: [
				['k / Space', m.sc_play_pause()],
				['j / l', m.sc_seek_10()],
				['← / →', m.sc_seek_5()],
				[', / .', m.sc_frame()],
				['0 – 9', m.sc_percent()],
				['Shift + N / P', m.sc_next_prev()],
				['< / >', m.sc_speed()]
			]
		},
		{
			title: m.shortcuts_general(),
			keys: [
				['f', m.fullscreen()],
				['t', m.theater_mode()],
				['m', m.sc_mute()],
				['↑ / ↓', m.sc_volume()],
				['c', m.subtitles()],
				['+ / -', m.caption_size()],
				['?', m.keyboard_shortcuts()]
			]
		}
	]);
</script>

<Dialog bind:open={ui.shortcutsOpen} title={m.keyboard_shortcuts()} width="max-w-2xl">
	<div class="grid gap-8 sm:grid-cols-2">
		{#each groups as g (g.title)}
			<section>
				<h3 class="text-fg-muted mb-2 text-xs font-medium tracking-wide uppercase">{g.title}</h3>
				<dl class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
					{#each g.keys as [k, label] (k)}
						<dt><kbd class="bg-tint rounded px-2 py-0.5 font-mono text-xs">{k}</kbd></dt>
						<dd>{label}</dd>
					{/each}
				</dl>
			</section>
		{/each}
	</div>
</Dialog>
