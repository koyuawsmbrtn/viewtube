const $ = (id) => document.getElementById(id);

async function render() {
	const s = await chrome.runtime.sendMessage({ type: 'status' });
	$('redirect').checked = s.redirect;
	$('origin').value = s.origin;
	$('status').textContent = s.loggedIn ? 'Signed in to YouTube in this browser' : 'Not signed in to YouTube in this browser';
	$('status').style.setProperty('--dot', s.loggedIn ? '#2ba640' : '#717171');
}

$('redirect').addEventListener('change', (e) => chrome.storage.sync.set({ redirect: e.target.checked }));

$('save').addEventListener('click', async () => {
	let origin;
	try {
		origin = new URL($('origin').value.trim()).origin;
	} catch {
		$('origin').setCustomValidity('Enter an address like https://viewtube.example');
		$('origin').reportValidity();
		return;
	}
	const pattern = `${new URL(origin).protocol}//${new URL(origin).hostname}/*`;
	if (!(await chrome.permissions.request({ origins: [pattern] }))) return;
	await chrome.storage.sync.set({ origin });
	render();
});

$('open').addEventListener('click', async () => {
	const s = await chrome.runtime.sendMessage({ type: 'status' });
	chrome.tabs.create({ url: s.origin });
});

render();
