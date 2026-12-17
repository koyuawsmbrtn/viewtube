// Web Audio analyser for the music visualiser. A media element can only be
// connected to one MediaElementSource ever, so the graph is created once per
// <video> and reused. Media is served same-origin (/videoplayback) so the
// analyser gets real data.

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
		// Browsers start contexts suspended until a user gesture.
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
