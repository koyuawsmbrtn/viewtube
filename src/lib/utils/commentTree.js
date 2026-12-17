// YouTube stores replies as a flat list under each top-level comment; a reply
// to another reply just starts with "@handle". We rebuild the real
// conversation tree from those mentions so it can be shown Reddit-style.

/**
 * @typedef {import('#lib/api.js').Comment} Comment
 * @typedef {Comment & { children: CommentNode[], depth: number }} CommentNode
 */

const MENTION = /^\s*@([\p{L}\p{N}._-]+)/u;

/** @param {string} author */
const handleOf = (author) => author.replace(/^@/, '').toLowerCase();

/**
 * @param {Comment[]} replies in the order YouTube returns them (oldest first)
 * @returns {CommentNode[]} the direct children of the top-level comment
 */
export function buildTree(replies) {
	/** @type {CommentNode[]} */
	const roots = [];
	/** Latest node written by each handle, so a mention attaches to the most recent comment of that person. */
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

/** Number of comments in a subtree (for "n more replies" when collapsed). @param {CommentNode} node @returns {number} */
export function countDescendants(node) {
	return node.children.reduce((n, c) => n + 1 + countDescendants(c), 0);
}
