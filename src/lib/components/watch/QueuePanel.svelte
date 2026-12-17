<script>
	import { IconButton } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { playback } from '#lib/state/player.svelte.js';
</script>

{#if playback.queue.length}
	<section class="border-line mb-4 overflow-hidden rounded-xl border">
		<header class="bg-tint flex items-center justify-between px-4 py-2">
			<h2 class="font-bold">{m.queue()} · {playback.queue.length}</h2>
			<IconButton icon="delete" size="sm" label={m.clear_queue()} onclick={() => (playback.queue = [])} />
		</header>
		<ol class="scrollbar-thin max-h-72 overflow-y-auto py-2">
			{#each playback.queue as v, i (v.id)}
				<li class="hover:bg-tint flex items-center gap-2 py-1 pe-2 ps-3">
					<a href="/watch?v={v.id}" class="flex min-w-0 flex-1 items-center gap-2" onclick={() => playback.queue.splice(i, 1)}>
						<img src="https://i.ytimg.com/vi/{v.id}/mqdefault.jpg" alt="" class="aspect-video w-24 shrink-0 rounded-lg object-cover" />
						<div class="min-w-0">
							<p class="line-clamp-2 text-sm font-medium">{v.title}</p>
							<p class="text-fg-muted truncate text-xs">{v.author}</p>
						</div>
					</a>
					<IconButton icon="close" size="sm" label={m.remove()} onclick={() => playback.queue.splice(i, 1)} />
				</li>
			{/each}
		</ol>
	</section>
{/if}
