<script>
	import { navigating } from '$app/state';

	let width = $state(0);
	let visible = $state(false);
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let timer;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let hide;

	function start() {
		clearTimeout(hide);
		clearInterval(timer);
		visible = true;
		width = 8;
		timer = setInterval(() => (width += (90 - width) * 0.08), 120);
	}

	function finish() {
		clearInterval(timer);
		if (!visible) return;
		width = 100;
		hide = setTimeout(() => {
			visible = false;
			width = 0;
		}, 300);
	}

	$effect(() => {
		if (navigating.to) start();
		else finish();
	});
</script>

<div
	class="bg-accent pointer-events-none fixed start-0 top-0 z-[100] h-[3px] transition-[width,opacity] duration-200 ease-out"
	style:width="{width}%"
	style:opacity={visible ? 1 : 0}
	role="progressbar"
	aria-hidden={!visible}
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={Math.round(width)}
></div>
