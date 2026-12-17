/** @param {string} id */
export function reminderParams(id) {
	const bytes = new Uint8Array([0x0a, 0x0b, ...new TextEncoder().encode(id), 0x32, 0x04, 0x08, 0x00, 0x10, 0x00]);
	return Buffer.from(bytes).toString('base64');
}

/**
 * Whether the signed in web account has a reminder set for a scheduled stream.
 * @param {any} yt a client signed in through the browser bridge
 * @param {string} id
 * @returns {Promise<boolean | null>}
 */
export async function reminderOn(yt, id) {
	const r = await yt.actions.execute('/player', { videoId: id, client: 'WEB', parse: false });
	const slate = r.data?.playabilityStatus?.liveStreamability?.liveStreamabilityRenderer?.offlineSlate?.liveStreamOfflineSlateRenderer;
	const toggle = slate?.actionButtons?.find((/** @type {any} */ b) => b.toggleButtonRenderer)?.toggleButtonRenderer;
	return toggle ? !!toggle.isToggled : null;
}

/**
 * @param {any} yt
 * @param {string} id
 * @param {boolean} on
 */
export function setReminder(yt, id, on) {
	return yt.actions.execute(`/notification/${on ? 'add' : 'remove'}_upcoming_event_reminder`, { params: reminderParams(id), client: 'WEB' });
}
