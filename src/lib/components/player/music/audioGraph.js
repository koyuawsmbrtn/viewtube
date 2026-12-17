/** @type {WeakMap<HTMLMediaElement, { ctx: AudioContext, analyser: AnalyserNode }>} */
const graphs = new WeakMap();

/** @param {HTMLMediaElement} media */
export function analyserFor(media) {
	let g = graphs.get(media);
	if (!g) {
		const ctx = new AudioContext();
		const source = ctx.createMediaElementSource(media);
		const analyser = ctx.createAnalyser();
		analyser.fftSize = 2048;
		analyser.smoothingTimeConstant = 0.8;
		source.connect(analyser);
		analyser.connect(ctx.destination);
		const resume = () => ctx.state !== 'running' && ctx.resume();
		media.addEventListener('play', resume);
		window.addEventListener('pointerdown', resume);
		window.addEventListener('keydown', resume);
		resume();
		g = { ctx, analyser };
		graphs.set(media, g);
	}
	return g.analyser;
}
