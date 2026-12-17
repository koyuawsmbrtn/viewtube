import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { zip } from '#lib/server/zip.js';

const ROOT = join(process.cwd(), 'extension');

/** @param {string} dir @returns {Promise<string[]>} */
async function walk(dir) {
	const out = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...(await walk(path)));
		else out.push(path);
	}
	return out;
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
	const origin = url.origin;
	const pattern = `${url.protocol}//${url.hostname}/*`;
	const files = [];
	for (const path of await walk(ROOT)) {
		const name = relative(ROOT, path).split('\\').join('/');
		let data = await readFile(path);
		if (name === 'manifest.json') {
			const manifest = JSON.parse(data.toString());
			manifest.host_permissions = [...new Set([...manifest.host_permissions, pattern])];
			manifest.content_scripts = [{ matches: [pattern], js: ['content.js'], run_at: 'document_start' }];
			data = Buffer.from(JSON.stringify(manifest, null, '\t'));
		}
		files.push({ name: `viewtube-extension/${name}`, data });
	}
	files.push({ name: 'viewtube-extension/config.json', data: Buffer.from(JSON.stringify({ origin })) });
	return new Response(zip(files), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': 'attachment; filename="viewtube-extension.zip"',
			'cache-control': 'no-store'
		}
	});
}
