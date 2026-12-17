// App-wide UI state: guide (sidebar), and dialogs that can be opened from anywhere.

export const ui = $state({
	/** Full guide on wide screens / drawer on small screens. */
	guideOpen: true,
	drawerOpen: false,
	signInOpen: false,
	/** @type {import('#lib/api.js').Video | null} video for the "Save to…" dialog */
	saveTarget: null,
	/** @type {{ id: string, title: string, at: number } | null} */
	shareTarget: null,
	shortcutsOpen: false
});

/** @param {import('#lib/api.js').Video} video */
export function openSave(video) {
	ui.saveTarget = video;
}

/** @param {string} id @param {string} title @param {number} [at] */
export function openShare(id, title, at) {
	ui.shareTarget = { id, title, at: Math.floor(at ?? 0) };
}
