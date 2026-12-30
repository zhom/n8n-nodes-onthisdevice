// Copies the text rules of onthisdevice.com into the node, unchanged.
// Usage: node scripts/sync-engine.mjs <full commit of zhom/onthisdevice, or the path of a clone>

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const FILES = ['checks.ts', 'merge.ts', 'pii-rules.ts', 'secret-rules.ts', 'types.ts'];
const SOURCE = 'src/lib/ml/text';
const target = new URL('../nodes/OnThisDeviceRedact/engine/', import.meta.url);

const [source] = process.argv.slice(2);
if (!source) {
	console.error('Give a full commit of zhom/onthisdevice, or the path of a clone.');
	process.exit(1);
}

const isCommit = /^[\da-f]{40}$/.test(source);
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' });
const commit = isCommit ? source : git('rev-parse', 'HEAD').trim();

async function read(file) {
	if (!isCommit) return git('show', `${commit}:${SOURCE}/${file}`);
	const url = `https://raw.githubusercontent.com/zhom/onthisdevice/${commit}/${SOURCE}/${file}`;
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url} answered ${response.status}. Is the commit pushed?`);
	return response.text();
}

const texts = await Promise.all(FILES.map(read));
FILES.forEach((file, i) => writeFileSync(new URL(file, target), texts[i]));
writeFileSync(new URL('COMMIT', target), `${commit}\n`);
console.log(`Copied ${FILES.length} files of ${commit}`);
