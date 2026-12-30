import {
	jsonParse,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import type { EntityType } from './engine/types';
import { DEFAULT_KINDS, KINDS } from './kinds';
import {
	countKinds,
	describe,
	find,
	redact,
	restore,
	type FoundText,
	type LabelMap,
} from './redact';

/** An expression can give a value of another type. */
interface Options {
	kinds?: unknown;
	terms?: unknown;
}

function notText(this: IExecuteFunctions, parameter: string, item: number): NodeOperationError {
	return new NodeOperationError(this.getNode(), `${parameter} is not a text`, {
		itemIndex: item,
		description: 'Check that the expression points to a field that exists and contains text.',
	});
}

/** An unknown kind stops the run: the text would go on with the data that the user wants to hide. */
function readKinds(this: IExecuteFunctions, kinds: unknown, item: number): Set<EntityType> {
	const known = new Set<unknown>(KINDS.map(({ value }) => value));
	if (Array.isArray(kinds) && kinds.every((kind) => known.has(kind))) return new Set(kinds);
	throw new NodeOperationError(this.getNode(), 'Kinds of Data is not a list of known kinds', {
		itemIndex: item,
		description: `Use a list with some of these values: ${[...known].join(', ')}.`,
	});
}

function readMap(this: IExecuteFunctions, item: number): LabelMap {
	const value = this.getNodeParameter('map', item, null);
	const map =
		typeof value === 'string' ? jsonParse<unknown>(value, { fallbackValue: null }) : value;
	const isMap =
		typeof map === 'object' &&
		map !== null &&
		!Array.isArray(map) &&
		Object.values(map).every((original) => typeof original === 'string');
	if (isMap) return map as LabelMap;
	throw new NodeOperationError(this.getNode(), 'Map is not a map of labels to values', {
		itemIndex: item,
		description: 'Use the "map" field that the Redact operation returned.',
	});
}

export class OnThisDeviceRedact implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'OnThisDevice Redact',
		name: 'onThisDeviceRedact',
		icon: {
			light: 'file:../../icons/onthisdevice.svg',
			dark: 'file:../../icons/onthisdevice.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] }}',
		description:
			'Hide personal data and secrets in a text before it goes to an LLM, then restore them in the answer',
		defaults: { name: 'OnThisDevice Redact' },
		// A tool returns all of its output to the model, and here that includes the original values.
		usableAsTool: undefined,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Find',
						value: 'find',
						action: 'Find personal data in a text',
						description: 'List personal data and secrets, and change nothing',
					},
					{
						name: 'Redact',
						value: 'redact',
						action: 'Redact a text',
						description: 'Replace personal data and secrets by labels such as [EMAIL_1]',
					},
					{
						name: 'Restore',
						value: 'restore',
						action: 'Restore a redacted text',
						description: 'Replace the labels in a text by the original values',
					},
				],
				default: 'redact',
			},
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				placeholder: 'e.g. {{ $json.message }}',
				description: 'The text to work on. Drag a field here from the input.',
			},
			{
				displayName:
					'Names in running text, places and companies are not found: add them in <b>Extra Terms</b>. The <b>map</b> field of the output has the original values, so send only the <b>text</b> field to an LLM.',
				name: 'redactNotice',
				type: 'notice',
				default: '',
				displayOptions: { show: { operation: ['redact'] } },
			},
			{
				displayName: 'Map',
				name: 'map',
				type: 'json',
				required: true,
				default: '',
				placeholder: "e.g. {{ $('OnThisDevice Redact').item.json.map }}",
				description: 'The "map" field that the Redact operation returned',
				displayOptions: { show: { operation: ['restore'] } },
			},
			{
				displayName: 'Additional Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { operation: ['find', 'redact'] } },
				options: [
					{
						displayName: 'Extra Terms',
						name: 'terms',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						placeholder: 'e.g. Anna Berg',
						description:
							'Names of people, places or companies, or other words to look for. Write one on each line, with 2 characters or more. Upper and lower case are equal.',
					},
					{
						displayName: 'Kinds of Data',
						name: 'kinds',
						type: 'multiOptions',
						options: KINDS,
						default: [...DEFAULT_KINDS],
						description: 'The kinds of data to look for',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const operation = this.getNodeParameter('operation', 0) as string;
		const output = this.getInputData().map((_, item) => ({
			json: {} as IDataObject,
			pairedItem: { item },
		}));
		const toRedact: Array<FoundText & { json: IDataObject }> = [];

		for (const [item, { json }] of output.entries()) {
			try {
				const text = this.getNodeParameter('text', item, null);
				if (typeof text !== 'string') throw notText.call(this, 'Text', item);
				if (operation === 'restore') {
					json.text = restore(text, readMap.call(this, item));
					continue;
				}
				const options = this.getNodeParameter('options', item) as Options;
				const { terms = '' } = options;
				if (typeof terms !== 'string') throw notText.call(this, 'Extra Terms', item);
				const kinds = readKinds.call(this, options.kinds ?? DEFAULT_KINDS, item);
				const found = { text, spans: find(text, kinds, terms.split('\n')) };
				if (operation === 'redact') toRedact.push({ ...found, json });
				else Object.assign(json, { findings: describe(found), counts: countKinds(found.spans) });
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: item });
				}
				json.error = (error as Error).message;
			}
		}
		redact(toRedact).forEach((result, i) => {
			const { json, spans } = toRedact[i];
			Object.assign(json, result, { counts: countKinds(spans) });
		});

		return [output];
	}
}
