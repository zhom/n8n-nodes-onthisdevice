// Installs the packed package in a clean n8n container, runs the example workflow against a local
// stand-in for the OpenAI API, and checks what the model got and what the workflow gives back for the
// sample, a second customer and an empty message.
// Needs Docker on Linux and a build. Usage: node test/e2e/run.mjs [n8n version]

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const version = process.argv[2] ?? 'latest';
const root = new URL('../../', import.meta.url).pathname;
const folder = mkdtempSync(join(tmpdir(), 'n8n-e2e-'));
chmodSync(folder, 0o755);
const name = basename(folder);

const PRIVATE = ['Anna', '2048817', '4242', '555-0134', 'anna.berg@example.com', 'Baker', 'NW1'];
const SECOND = {
	customer: 'Tom Reed',
	message: 'Order NL-3059928 is broken. My mail is tom.reed@example.org. Tom Reed',
};
PRIVATE.push('Tom', 'Reed', '3059928', 'tom.reed@example.org');
const requests = [];
const server = createServer(async (request, response) => {
	const body = JSON.parse(Buffer.concat(await request.toArray()).toString());
	requests.push(body);
	const label = (kind) => body.messages.at(-1).content.match(new RegExp(`\\[${kind}_\\d+\\]`))?.[0];
	const content = `Dear ${label('HIDDEN')}, we wrote to ${label('EMAIL')} about order ${label('ID')}. [PHONE_9]`;
	response.setHeader('content-type', 'application/json');
	response.end(
		JSON.stringify({
			id: 'chatcmpl-1',
			object: 'chat.completion',
			created: 0,
			model: body.model,
			choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
			usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
		}),
	);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const SCRIPT = `set -e
mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes
npm install --legacy-peer-deps --ignore-scripts --no-audit --no-fund /files/package.tgz
# n8n 3 makes its encryption key only when the server starts.
n8n start > /tmp/server.log 2>&1 & server=$!
for i in $(seq 60); do wget -qO- http://127.0.0.1:5678/healthz/readiness > /dev/null 2>&1 && break; sleep 1; done
kill $server; wait $server || true
n8n import:credentials --input=/files/credentials.json
n8n import:workflow --input=/files/workflow.json
echo RESULT
n8n execute --id=example --rawOutput`;

try {
	const pack = ['pack', '--silent', '--ignore-scripts', '--pack-destination', folder];
	const file = execFileSync('npm', pack, { cwd: root, encoding: 'utf8' }).trim();
	renameSync(join(folder, file), join(folder, 'package.tgz'));

	const credential = { id: 'model', name: 'Model', type: 'openAiApi' };
	const url = `http://127.0.0.1:${server.address().port}/v1`;
	const data = { apiKey: 'none', url, allowedHttpRequestDomains: 'all' };
	writeFileSync(join(folder, 'credentials.json'), JSON.stringify([{ ...credential, data }]));

	const workflow = JSON.parse(readFileSync(join(root, 'examples/redact-llm-restore.json'), 'utf8'));
	const model = workflow.nodes.find(({ name }) => name === 'OpenAI Chat Model');
	model.credentials = { openAiApi: { id: credential.id, name: credential.name } };
	const message = workflow.nodes.find(({ name }) => name === 'Customer message');
	const sample = Object.fromEntries(
		message.parameters.assignments.assignments.map(({ name, value }) => [name, value]),
	);
	const value = [sample, SECOND, { customer: 'Nobody', message: ' ' }];
	const assignment = {
		id: 'messages',
		name: 'messages',
		value: JSON.stringify(value),
		type: 'array',
	};
	workflow.nodes.push({
		...message,
		id: 'messages',
		name: 'Messages',
		parameters: { assignments: { assignments: [assignment] }, options: {} },
	});
	Object.assign(message, {
		type: 'n8n-nodes-base.splitOut',
		typeVersion: 1,
		parameters: { fieldToSplitOut: 'messages', options: {} },
	});
	workflow.connections.Messages = workflow.connections['Click to start'];
	workflow.connections['Click to start'] = {
		main: [[{ node: 'Messages', type: 'main', index: 0 }]],
	};
	const imported = { ...workflow, id: 'example', versionId: randomUUID(), active: false };
	writeFileSync(join(folder, 'workflow.json'), JSON.stringify(imported));

	// The server runs in this process, so the container must not block it.
	const container = spawn(
		'docker',
		`run --rm --name ${name} --label fleet=1 --network host -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_UNVERIFIED_PACKAGES_ENABLED=true --tmpfs /home/node/.n8n:uid=1000,exec -v ${folder}:/files:ro --entrypoint sh docker.n8n.io/n8nio/n8n:${version} -c`
			.split(' ')
			.concat(SCRIPT),
		{ stdio: ['ignore', 'pipe', 'inherit'] },
	);
	const chunks = await container.stdout.toArray();
	const output = Buffer.concat(chunks).toString();
	const result = output.slice(output.indexOf('RESULT\n') + 7);
	const json = result.slice(result.indexOf('{'), result.lastIndexOf('}') + 1);
	assert.ok(json, output);
	const { runData, error } = JSON.parse(json).data.resultData;
	assert.equal(error, undefined, JSON.stringify(error));
	const outputOf = (node) => runData[node][0].data.main[0].map(({ json }) => json);

	const redacted = outputOf('Redact');
	console.log(redacted);
	// A batch has one numbering, so two customers never get the same label.
	assert.equal(redacted[0].map['[HIDDEN_1]'], 'Anna Berg');
	assert.equal(redacted[1].map['[HIDDEN_2]'], 'Tom Reed');

	assert.equal(requests.length, 2);
	const sent = JSON.stringify(requests);
	console.log(requests.map(({ messages }) => messages));
	for (const value of PRIVATE) assert.ok(!sent.includes(value), `The model got ${value}`);

	const restored = outputOf('Restore');
	console.log(restored);
	assert.deepEqual(restored, [
		{ text: 'Dear Anna Berg, we wrote to anna.berg@example.com about order NL-2048817. [PHONE_9]' },
		{ text: 'Dear Tom Reed, we wrote to tom.reed@example.org about order NL-3059928. [PHONE_9]' },
	]);
	console.log(`ok: n8n ${version}`);
} finally {
	spawnSync('docker', ['rm', '-f', name]);
	server.close();
	server.closeAllConnections();
	rmSync(folder, { recursive: true, force: true });
}
