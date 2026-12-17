<script>
	import { Icon, Spinner, Unavailable } from '#lib/components/ui/index.js';

	/**
	 * @type {{
	 *   video: import('#lib/api.js').VideoDetails,
	 *   loading: boolean,
	 *   flash: { icon: import('#lib/components/ui/icons.js').IconName, text?: string, key: number } | null,
	 *   error: string,
	 *   onretry: () => void
	 * }}
	 */
	let { video, loading, flash, error, onretry } = $props();
</script>

{#if loading}
	<div class="pointer-events-none absolute inset-0 flex items-center justify-center"><Spinner size={56} /></div>
{/if}

{#if flash}
	{#key flash.key}
		<div class="animate-pop pointer-events-none absolute top-1/2 left-1/2 flex size-16 flex-col items-center justify-center rounded-full bg-black/60">
			<Icon name={flash.icon} size={flash.text ? 24 : 36} />
			{#if flash.text}<span class="text-xs font-medium">{flash.text}</span>{/if}
		</div>
	{/key}
{/if}

{#if error}
	<div class="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/85 text-white">
		<Unavailable compact kind={video.unplayable?.kind ?? 'other'} reason={error} videoId={video.id} channelId={video.authorId} onretry={video.unplayable ? undefined : onretry} />
	</div>
{/if}
