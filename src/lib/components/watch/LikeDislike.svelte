<script>
	// Segmented like/dislike pill with the dislike count from Return YouTube
	// Dislike and a like-ratio bar underneath.
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { api, post } from '#lib/api.js';
	import { compact } from '#lib/utils/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { settings } from '#lib/state/settings.svelte.js';
	import { toast } from '#lib/state/toasts.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	/** @type {{ videoId: string, likes: number, liked: boolean }} */
	let { videoId, likes, liked } = $props();

	/** @type {'like' | 'dislike' | null} */
	let rating = $state(null);
	/** @type {number | null} */
	let dislikes = $state(null);

	$effect(() => {
		rating = liked ? 'like' : null;
		dislikes = null;
		if (settings.showDislikes) {
			const id = videoId;
			api(`/dislikes/${id}`).then((/** @type {any} */ d) => id === videoId && (dislikes = d.dislikes));
		}
	});

	const likeCount = $derived(likes + (rating === 'like' && !liked ? 1 : 0) - (rating !== 'like' && liked ? 1 : 0));
	const dislikeCount = $derived(dislikes == null ? null : dislikes + (rating === 'dislike' ? 1 : 0));
	const ratio = $derived(dislikeCount == null || likeCount + dislikeCount === 0 ? null : likeCount / (likeCount + dislikeCount));

	/** @param {'like' | 'dislike'} r */
	async function rate(r) {
		if (!auth.state.signedIn) {
			ui.signInOpen = true;
			return;
		}
		const nextRating = rating === r ? null : r;
		const prev = rating;
		rating = nextRating;
		try {
			await post('/actions', { action: nextRating ?? 'removeRating', id: videoId });
			if (nextRating === 'like') toast(m.toast_added_liked());
		} catch (e) {
			rating = prev;
			toast(/** @type {Error} */ (e).message);
		}
	}
</script>

<div class="relative">
	<div class="bg-tint flex h-9 items-center rounded-full">
		<button type="button" class="hover:bg-tint-strong flex h-full items-center gap-2 rounded-s-full ps-3 pe-4 font-medium" aria-pressed={rating === 'like'} title={m.like()} onclick={() => rate('like')}>
			<Icon name={rating === 'like' ? 'likeFilled' : 'like'} size={22} />{compact(likeCount)}
		</button>
		<span class="bg-line h-6 w-px"></span>
		<button type="button" class="hover:bg-tint-strong flex h-full items-center gap-2 rounded-e-full ps-3 pe-4 font-medium" aria-pressed={rating === 'dislike'} title={m.dislike()} onclick={() => rate('dislike')}>
			<Icon name={rating === 'dislike' ? 'likeFilled' : 'like'} flip size={22} />{#if dislikeCount != null}{compact(dislikeCount)}{/if}
		</button>
	</div>
	{#if ratio != null}
		<div class="bg-fg-muted/40 absolute inset-x-4 -bottom-1.5 h-0.5 overflow-hidden rounded" title="{Math.round(ratio * 100)}%">
			<div class="bg-fg h-full" style:width="{ratio * 100}%"></div>
		</div>
	{/if}
</div>
