<script>
	import { Icon } from '#lib/components/ui/index.js';
	import { m } from '#lib/paraglide/messages.js';
</script>

<span class="mt-1 inline-flex w-fit items-center gap-1 rounded bg-[#107516]/10 px-1.5 py-0.5 text-xs font-medium text-[#107516] dark:bg-[#2ba640]/15 dark:text-[#2ba640]">
	<Icon name="stars" size={14} />
	{m.members_only_badge()}
</span>
