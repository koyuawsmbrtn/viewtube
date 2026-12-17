import { api } from '#lib/api.js';
import { m } from '#lib/paraglide/messages.js';
import { toast } from './toasts.svelte.js';

/** @type {Record<string, boolean>} */
const overrides = $state({});

/** @param {string} id @param {boolean | null} initial */
export const reminderSet = (id, initial) => overrides[id] ?? !!initial;

/** @param {string} id @param {boolean | null} initial */
export async function toggleReminder(id, initial) {
	const on = !reminderSet(id, initial);
	overrides[id] = on;
	try {
		await api('/reminders', { method: 'POST', body: JSON.stringify({ id, on }) });
		toast(on ? m.toast_reminder_on() : m.toast_reminder_off());
	} catch {
		overrides[id] = !on;
		toast(m.reminder_needs_extension());
	}
}
