/** @typedef {'bot' | 'members' | 'private' | 'age' | 'region' | 'removed' | 'blocked' | 'other'} UnavailableKind */

/**
 * @param {string | undefined} status
 * @param {string | undefined} reason
 * @returns {UnavailableKind}
 */
export function classify(status, reason) {
	const r = (reason ?? '').toLowerCase();
	if (/\bbot\b|robot|automat/.test(r)) return 'bot';
	if (/member|mitglied|abonnent.*kanal|join this channel/.test(r)) return 'members';
	if (/private|privat/.test(r)) return 'private';
	if (/\bage\b|alter|inappropriate|unangemessen|18/.test(r)) return 'age';
	if (/country|region|land\b|verfügbar in deinem/.test(r)) return 'region';
	if (status === 'ERROR' || /removed|terminated|entfernt|gelöscht|no longer available|nicht mehr verfügbar/.test(r)) return 'removed';
	if (status === 'LOGIN_REQUIRED') return 'bot';
	return 'other';
}
