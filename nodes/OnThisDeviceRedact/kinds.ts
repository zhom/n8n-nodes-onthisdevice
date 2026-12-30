import type { INodePropertyOptions } from 'n8n-workflow';

import type { EntityType } from './engine/types';

interface Kind extends INodePropertyOptions {
	value: EntityType;
}

/** The kinds that the rules find. The other kinds of the engine come from a language model. */
export const KINDS: Kind[] = [
	{
		name: 'Bank Accounts',
		value: 'IBAN',
		description: 'IBANs with a correct check number',
	},
	{
		name: 'Birth Dates',
		value: 'DOB',
		description: 'Dates after words such as born, DOB or date of birth',
	},
	{
		name: 'Card Numbers',
		value: 'CARD',
		description: 'Payment card numbers with a correct check digit',
	},
	{ name: 'Email Addresses', value: 'EMAIL' },
	{
		name: 'ID Numbers',
		value: 'ID',
		description:
			'National ID and passport numbers, and numbers after words such as account, customer, policy, invoice or order',
	},
	{ name: 'IP Addresses', value: 'IP' },
	{
		name: 'Keys and Passwords',
		value: 'SECRET',
		description:
			'API keys, tokens, private keys, passwords in URLs and in configuration lines, and long random strings',
	},
	{
		name: 'Links and Internal Host Names',
		value: 'URL',
	},
	{ name: 'MAC Addresses', value: 'MAC' },
	{
		name: 'Names After a Title or a Label',
		value: 'PERSON',
		description:
			'Names in forms such as "Dr Anna Berg" and "Name: Anna Berg". Put all other names in Extra Terms.',
	},
	{ name: 'Other Dates', value: 'DATE' },
	{ name: 'Phone Numbers', value: 'PHONE' },
	{ name: 'Postal Codes', value: 'POSTCODE' },
	{ name: 'Street Addresses', value: 'ADDRESS' },
	{
		name: 'Usernames',
		value: 'USERNAME',
		description: 'Handles such as @anna_b, and names after words such as user or login',
	},
];

export const DEFAULT_KINDS: EntityType[] = [
	'ADDRESS',
	'CARD',
	'DOB',
	'EMAIL',
	'IBAN',
	'ID',
	'IP',
	'MAC',
	'PERSON',
	'PHONE',
	'POSTCODE',
	'SECRET',
	'USERNAME',
];
