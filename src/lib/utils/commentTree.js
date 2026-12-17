/**
 * @typedef {import('#lib/api.js').Comment} Comment
 * @typedef {Comment & { children: CommentNode[], depth: number }} CommentNode
 */

const MENTION = /^\s*@([\p{L}\p{N}._-]+)/u;

/** @param {string} author */
const handleOf = (author) => author.replace(/^@/, '').toLowerCase();

/**
 * @param {Comment[]} replies
 * @returns {CommentNode[]}
 */
export function buildTree(replies) {
	/** @type {CommentNode[]} */
	const roots = [];
	/** @type {Map<string, CommentNode>} */
	const latestBy = new Map();

	for (const reply of replies) {
		/** @type {CommentNode} */
		const node = { ...reply, children: [], depth: 1 };
		const mention = reply.content.match(MENTION)?.[1]?.toLowerCase();
		const parent = mention ? latestBy.get(mention) : undefined;
		if (parent && parent.id !== node.id) {
			node.depth = parent.depth + 1;
			parent.children.push(node);
		} else {
			roots.push(node);
		}
		latestBy.set(handleOf(reply.author), node);
	}
	return roots;
}

/** @param {CommentNode} node @returns {number} */
export function countDescendants(node) {
	return node.children.reduce((n, c) => n + 1 + countDescendants(c), 0);
}
