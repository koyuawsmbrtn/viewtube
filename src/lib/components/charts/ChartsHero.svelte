<script>
	import { onMount } from 'svelte';

	/** @typedef {{ id: string, title: string, description: string, action: string, image: string, fallback: string }} Hero */
	/** @type {{ items: Hero[] }} */
	let { items } = $props();

	let index = $state(0);
	let paused = $state(false);
	const current = $derived(items[index] ?? items[0]);

	onMount(() => {
		const timer = setInterval(() => {
			if (!paused && items.length > 1) index = (index + 1) % items.length;
		}, 7500);
		return () => clearInterval(timer);
	});

	/** @param {Event} e @param {Hero} item */
	function fallback(e, item) {
		const img = /** @type {HTMLImageElement} */ (e.currentTarget);
		if (img.src !== item.fallback) img.src = item.fallback;
	}
</script>

{#if current}
	<section
		class="relative isolate flex aspect-[16/9] max-h-[520px] w-full overflow-hidden rounded-2xl bg-black text-white sm:aspect-[21/8]"
		onmouseenter={() => (paused = true)}
		onmouseleave={() => (paused = false)}
		aria-roledescription="carousel"
		aria-label={current.title}
	>
		{#key current.id}
			<img
				src={current.image}
				alt=""
				referrerpolicy="no-referrer"
				class="absolute inset-y-0 end-0 -z-10 h-full w-full object-cover sm:w-[64%]"
				onerror={(e) => fallback(e, current)}
			/>
		{/key}
		<div class="absolute inset-0 -z-10 bg-gradient-to-r from-black via-black/80 to-transparent sm:via-35% sm:to-60% rtl:bg-gradient-to-l"></div>
		<div class="flex w-full flex-col justify-end gap-4 p-5 sm:w-[42%] sm:justify-center sm:p-10">
			<a href="/watch?v={current.id}" class="font-heading line-clamp-2 text-2xl leading-tight font-bold sm:text-4xl">{current.title}</a>
			{#if current.description}
				<p class="hidden text-base leading-snug text-white/80 sm:line-clamp-4">{current.description}</p>
			{/if}
			<a href="/watch?v={current.id}" class="self-start rounded-full bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90">{current.action}</a>
			{#if items.length > 1}
				<div class="scrollbar-none mt-4 hidden gap-2 overflow-x-auto sm:flex">
					{#each items as item, i (item.id)}
						<button
							type="button"
							class={['relative w-24 shrink-0 overflow-hidden rounded-md transition', i === index ? 'opacity-100' : 'opacity-60 hover:opacity-90']}
							aria-label={item.title}
							aria-current={i === index}
							onclick={() => (index = i)}
						>
							<img src="https://i.ytimg.com/vi/{item.id}/mqdefault.jpg" alt="" class="aspect-video w-full object-cover" referrerpolicy="no-referrer" />
							{#if i === index}<span class="absolute inset-x-0 bottom-0 h-0.5 bg-white"></span>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</section>
{/if}
