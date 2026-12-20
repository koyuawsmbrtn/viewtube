/**
 * @param {import('#lib/api.js').Storyboard | null} sb
 * @param {number} t
 */
export function storyboardFrame(sb, t) {
  if (!sb) return null;
  const index = Math.min(
    Math.max(Math.floor(t / sb.interval), 0),
    sb.count - 1,
  );
  const perSheet = sb.columns * sb.rows;
  const sheet = Math.floor(index / perSheet);
  const pos = index % perSheet;
  return {
    url: sb.template.replace("$M", String(sheet)),
    x: (pos % sb.columns) * sb.width,
    y: Math.floor(pos / sb.columns) * sb.height,
    w: sb.width,
    h: sb.height,
    sheetW: sb.columns * sb.width,
  };
}
