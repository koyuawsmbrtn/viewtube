import { clock } from '#lib/utils/format.js';

/** @param {import('#lib/api.js').VideoDetails} v @returns {import('#lib/api.js').Video} */
export function videoItem(v) {
	return {
		type: 'video',
		id: v.id,
		title: v.title,
		author: v.author,
		authorId: v.authorId,
		thumbnail: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
		duration: clock(v.lengthSeconds),
		views: '',
		published: v.relativeDate,
		live: v.live
	};
}
