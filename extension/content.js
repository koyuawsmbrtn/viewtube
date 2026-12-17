if (!globalThis.__viewtubeBridge) {
	globalThis.__viewtubeBridge = true;
	const post = (message) => window.postMessage({ source: 'viewtube-extension', ...message }, window.location.origin);

	async function hello() {
		const info = await chrome.runtime.sendMessage({ type: 'hello' }).catch(() => null);
		if (info) post({ type: 'hello', ...info });
	}

	window.addEventListener('message', async (e) => {
		if (e.source !== window || e.data?.source !== 'viewtube-page') return;
		const { type, ...data } = e.data;
		if (type === 'hello') return hello();
		if (type === 'fetch') {
			const { source, ...job } = data;
			const answer = await chrome.runtime.sendMessage({ type: 'fetch', job }).catch(() => ({ status: 599, headers: {}, body: '' }));
			post({ type: 'answer', id: job.id, answer });
		}
	});

	chrome.runtime.onMessage.addListener((message) => {
		if (message.type === 'hello') hello();
	});

	hello();
}
