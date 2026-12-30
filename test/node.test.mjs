import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_KINDS } from '../dist/nodes/OnThisDeviceRedact/kinds.js';
import { OnThisDeviceRedact } from '../dist/nodes/OnThisDeviceRedact/OnThisDeviceRedact.node.js';

/** Runs the node with one set of parameters for each item. */
async function execute(items, { continueOnFail = false } = {}) {
	const context = {
		getInputData: () => items.map(() => ({ json: {} })),
		getNode: () => ({ name: 'Redact', type: 'onThisDeviceRedact', parameters: {} }),
		getNodeParameter: (name, item, fallback) =>
			items[item][name] ?? (name === 'options' ? {} : fallback),
		continueOnFail: () => continueOnFail,
	};
	const [output] = await new OnThisDeviceRedact().execute.call(context);
	return output;
}

test('Redact, then Restore', async () => {
	const messages = ['I am a@example.com', 'I am Anna, b@example.com', 'Nothing here'];
	const redacted = await execute(
		messages.map((text) => ({ operation: 'redact', text, options: { terms: 'Anna\n' } })),
	);
	assert.deepEqual(redacted, [
		{
			json: {
				counts: { EMAIL: 1 },
				text: 'I am [EMAIL_1]',
				map: { '[EMAIL_1]': 'a@example.com' },
			},
			pairedItem: { item: 0 },
		},
		{
			json: {
				counts: { HIDDEN: 1, EMAIL: 1 },
				text: 'I am [HIDDEN_1], [EMAIL_2]',
				map: { '[HIDDEN_1]': 'Anna', '[EMAIL_2]': 'b@example.com' },
			},
			pairedItem: { item: 1 },
		},
		{ json: { counts: {}, text: 'Nothing here', map: {} }, pairedItem: { item: 2 } },
	]);
	const restored = await execute(
		redacted.map(({ json }, i) => ({
			operation: 'restore',
			text: json.text,
			// An expression gives an object, and a person types a text.
			map: i ? JSON.stringify(json.map) : json.map,
		})),
	);
	assert.deepEqual(
		restored.map(({ json }) => json),
		messages.map((text) => ({ text })),
	);
});

test('Find leaves the text out', async () => {
	const [{ json }] = await execute([
		{ operation: 'find', text: 'I am a@example.com', options: { kinds: ['EMAIL'] } },
	]);
	const finding = { kind: 'EMAIL', name: 'email', value: 'a@example.com', start: 5, end: 18 };
	assert.deepEqual(json, { findings: [finding], counts: { EMAIL: 1 } });
});

test('a wrong value stops the run and names no data', async () => {
	const secret = 'a@example.com';
	const wrong = [
		{ operation: 'redact' },
		{ operation: 'redact', text: 42 },
		{ operation: 'redact', text: 'x', options: { terms: null } },
		{ operation: 'redact', text: 'x', options: { kinds: 'EMAIL' } },
		{ operation: 'redact', text: 'x', options: { kinds: ['email'] } },
		{ operation: 'restore', text: 'x' },
		{ operation: 'restore', text: 'x', map: `{ "${secret}` },
		{ operation: 'restore', text: 'x', map: [secret] },
		{ operation: 'restore', text: 'x', map: { '[EMAIL_1]': { secret } } },
	];
	for (const item of wrong) {
		await assert.rejects(execute([item]), (error) => {
			assert.equal(error.name, 'NodeOperationError');
			assert.equal(error.context.itemIndex, 0);
			assert.match(error.message, /is not a (text|map|list)/);
			assert.ok(!JSON.stringify([error.message, error.description]).includes(secret));
			return true;
		});
	}
	const items = [{ operation: 'redact' }, { operation: 'redact', text: secret }];
	const output = await execute(items, { continueOnFail: true });
	assert.deepEqual(output[0], { json: { error: 'Text is not a text' }, pairedItem: { item: 0 } });
	assert.equal(output[1].json.text, '[EMAIL_1]');
});

test('the list of kinds starts with the usual ones', () => {
	const { properties } = new OnThisDeviceRedact().description;
	const { options } = properties.find(({ name }) => name === 'options');
	assert.deepEqual(options.find(({ name }) => name === 'kinds').default, DEFAULT_KINDS);
});

test('an AI agent cannot use the node as a tool', () => {
	assert.equal(new OnThisDeviceRedact().description.usableAsTool, undefined);
});
