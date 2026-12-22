/** @param {number} field @param {Uint8Array} bytes */
function lengthDelimited(field, bytes) {
	return Buffer.concat([Buffer.from([(field << 3) | 2, bytes.length]), bytes]);
}

/** @param {number} field @param {number} value */
const varint = (field, value) => Buffer.from([field << 3, value]);

/** @param {string} videoId @param {string} channelId */
export function hypeParams(videoId, channelId) {
	const target = Buffer.concat([lengthDelimited(1, Buffer.from(videoId)), lengthDelimited(2, Buffer.from(channelId)), varint(3, 2), varint(4, 1)]);
	return Buffer.from(lengthDelimited(2, target).toString('base64')).toString('base64');
}

/** @param {any} node @param {string} key @returns {any} */
function find(node, key) {
	if (!node || typeof node !== 'object') return null;
	if (key in node) return node[key];
	for (const v of Object.values(node)) {
		const hit = find(v, key);
		if (hit) return hit;
	}
	return null;
}

/**
 * @param {import('youtubei.js').Innertube} yt
 * @param {string} videoId
 * @param {string} channelId
 */
export async function hypeVideo(yt, videoId, channelId) {
	const res = /** @type {any} */ (
		await yt.actions.execute('/pdg/get_pdg_buy_flow', { params: hypeParams(videoId, channelId), client: 'WEB', parse: false })
	);
	const data = res?.data ?? {};
	const flow = find(data, 'hypeBuyFlowViewModel');
	const footer = find(data, 'hypeBuyFlowFooterViewModel');
	const points = find(data, 'hypePointsEntity');
	if (!flow) {
		const message = find(data, 'errorMessage') ?? find(data, 'content');
		throw new Error(typeof message === 'string' ? message : 'YouTube did not accept the hype.');
	}
	return {
		message: flow.subtitle?.content ?? '',
		remaining: footer?.belowButtonText?.content ?? '',
		points: points?.compactRollToNumber?.text ?? flow.rollingNumberTitle?.rollToNumber?.text ?? '',
		attestation: !!find(data, 'runAttestationCommand')
	};
}

/** @param {any} e */
export const hypeRefused = (e) => /FAILED_PRECONDITION/.test(String(e?.info ?? ''));

const HYPE_WINDOW = 7 * 24 * 60 * 60 * 1000;

/** @param {any} info */
export function hypeState(info) {
	const b = info.basic_info ?? {};
	const published = Date.parse(info.page?.[0]?.microformat?.publish_date ?? '');
	if (b.is_live || b.is_upcoming || !(Date.now() - published < HYPE_WINDOW)) return null;
	for (const panel of info.engagement_panels ?? []) {
		for (const item of panel?.content?.items ?? []) {
			for (const f of item?.factoids ?? []) {
				if (f?.type !== 'HypePointsFactoid') continue;
				return { points: f.factoid?.value?.toString() ?? '', label: f.factoid?.label?.toString() ?? '' };
			}
		}
	}
	return { points: '', label: '' };
}
