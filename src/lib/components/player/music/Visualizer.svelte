<script>
	// Mirrored spectrum bars plus a "bass" value that makes the artwork breathe.
	import { analyserFor } from './audioGraph.js';

	/** @type {{ media: HTMLVideoElement, bass?: number, class?: string }} */
	let { media, bass = $bindable(0), class: cls = '' } = $props();
	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();

	$effect(() => {
		const el = canvas;
		if (!el || !media) return;
		const analyser = analyserFor(media);
		const data = new Uint8Array(analyser.frequencyBinCount);
		const c2d = /** @type {CanvasRenderingContext2D} */ (el.getContext('2d'));
		let raf = 0;

		const draw = () => {
			raf = requestAnimationFrame(draw);
			const w = (el.width = el.clientWidth * devicePixelRatio);
			const h = (el.height = el.clientHeight * devicePixelRatio);
			analyser.getByteFrequencyData(data);
			c2d.clearRect(0, 0, w, h);

			// Log-spaced bands from ~40 Hz to ~16 kHz, mirrored from the centre.
			const bands = 48;
			const nyquist = analyser.context.sampleRate / 2;
			const barW = w / (bands * 2);
			let low = 0;
			for (let i = 0; i < bands; i++) {
				const f0 = 40 * Math.pow(16000 / 40, i / bands);
				const f1 = 40 * Math.pow(16000 / 40, (i + 1) / bands);
				const a = Math.floor((f0 / nyquist) * data.length);
				const b = Math.max(a + 1, Math.floor((f1 / nyquist) * data.length));
				let sum = 0;
				for (let k = a; k < b; k++) sum += data[k];
				const v = sum / (b - a) / 255;
				if (i < 6) low += v / 6;
				const barH = Math.pow(v, 1.6) * h;
				const alpha = 0.25 + v * 0.55;
				c2d.fillStyle = `rgba(255,255,255,${alpha})`;
				const r = Math.min(barW * 0.35, 6);
				for (const x of [w / 2 + i * barW, w / 2 - (i + 1) * barW]) {
					c2d.beginPath();
					c2d.roundRect(x + barW * 0.15, h - barH, barW * 0.7, barH, [r, r, 0, 0]);
					c2d.fill();
				}
			}
			bass = low;
		};
		draw();
		return () => cancelAnimationFrame(raf);
	});
</script>

<canvas bind:this={canvas} class={['pointer-events-none', cls]} aria-hidden="true"></canvas>
