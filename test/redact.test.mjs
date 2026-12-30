import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TYPE_INFO } from '../dist/nodes/OnThisDeviceRedact/engine/types.js';
import { DEFAULT_KINDS, KINDS } from '../dist/nodes/OnThisDeviceRedact/kinds.js';
import { describe, find, redact, restore } from '../dist/nodes/OnThisDeviceRedact/redact.js';

const all = new Set(KINDS.map(({ value }) => value));
const run = (texts, { kinds = DEFAULT_KINDS, terms = [] } = {}) =>
	redact(texts.map((text) => ({ text, spans: find(text, new Set(kinds), terms) })));
const one = (text, options) => run([text], options)[0];

const MESSAGE = `Hello, I am Anna Berg. My order is late.
Name: Anna Berg
Write to anna.berg@example.com or call +1 415-555-0134.
I paid with 4242 4242 4242 4242 and the refund goes to DE89 3704 0044 0532 0130 00.
I live at 12 Baker Street, London NW1 6XE, born 14/03/1987.
Our key is ghp_0123456789abcdefghijklmnopqrstuvwxyz, the server is 203.0.113.7.
Copy anna.berg@example.com too.`;

test('hides each kind and gives equal values one label', () => {
	const { text, map } = one(MESSAGE);
	for (const secret of [
		'anna.berg@',
		'555-0134',
		'4242',
		'DE89',
		'Baker',
		'NW1',
		'1987',
		'ghp_',
		'203.0',
	])
		assert.ok(!text.includes(secret), secret);
	assert.equal(text.split('[EMAIL_1]').length, 3);
	assert.equal(map['[EMAIL_1]'], 'anna.berg@example.com');
	assert.equal(map['[NAME_1]'], 'Anna Berg');
	assert.equal(map['[BIRTH_DATE_1]'], '14/03/1987');
	assert.equal(map['[SECRET_1]'], 'ghp_0123456789abcdefghijklmnopqrstuvwxyz');
});

test('Restore gives the original text back', () => {
	const { text, map } = one(MESSAGE, { terms: ['anna', 'LONDON', 'server'], kinds: all });
	assert.notEqual(text, MESSAGE);
	assert.equal(restore(text, map), MESSAGE);
	const jsonMap = JSON.parse(JSON.stringify(map));
	assert.equal(
		restore('Dear [NAME_1], [NAME_2] $& [toString_1]', jsonMap),
		'Dear Anna Berg, [NAME_2] $& [toString_1]',
	);
	assert.equal(
		restore('Use [SECRET_1]', { '[SECRET_1]': '$& $1 [SECRET_1]' }),
		'Use $& $1 [SECRET_1]',
	);
});

test('finds a name only after a title or a label, or as an extra term', () => {
	assert.equal(
		one('Anna Berg from Oslo works at Acme.').text,
		'Anna Berg from Oslo works at Acme.',
	);
	assert.equal(one('Dr Anna Berg called.').text, 'Dr [NAME_1] called.');
	const terms = ['anna berg', 'Oslo', 'Acme'];
	const { text, map } = one('ANNA BERG from Oslo works at Acme, not Acmeville.', { terms });
	assert.equal(text, '[HIDDEN_1] from [HIDDEN_2] works at [HIDDEN_3], not Acmeville.');
	assert.equal(map['[HIDDEN_1]'], 'ANNA BERG');
});

test('a term inside a finding does not uncover the rest of it', () => {
	assert.equal(
		one('Mail anna.berg@example.com, Berg.', { terms: ['Berg', 'example'] }).text,
		'Mail [EMAIL_1], [HIDDEN_1].',
	);
	assert.equal(
		one('At 12 Baker Street London.', { terms: ['Street London'] }).text,
		'At [ADDRESS_1] [HIDDEN_1].',
	);
});

test('a kind that is off does not hide a kind that is on', () => {
	const link = 'See https://example.com/?user=anna@example.com now';
	assert.equal(one(link).text, 'See https://example.com/?user=[EMAIL_1] now');
	assert.equal(one(link, { kinds: all }).text, 'See [URL_1] now');
	assert.equal(one('Mail a@example.com', { kinds: ['PHONE'] }).text, 'Mail a@example.com');
});

test('labels are unique in a run, and each map has only the labels of its text', () => {
	const [a, b] = run(['a@example.com', 'b@example.com and a@example.com']);
	assert.equal(b.text, '[EMAIL_2] and [EMAIL_1]');
	assert.deepEqual(a.map, { '[EMAIL_1]': 'a@example.com' });
	assert.deepEqual(b.map, { '[EMAIL_2]': 'b@example.com', '[EMAIL_1]': 'a@example.com' });
	const [c, d] = run(['c@example.com', 'The label [EMAIL_1] was here, d@example.com']);
	assert.equal(c.text, '[EMAIL_2]');
	assert.equal(d.text, 'The label [EMAIL_1] was here, [EMAIL_3]');
	assert.equal(restore(d.text, d.map), 'The label [EMAIL_1] was here, d@example.com');
});

test('Find gives the place and the name of each finding', () => {
	const text = 'Token ghp_0123456789abcdefghijklmnopqrstuvwxyz of a@example.com and Acme';
	const findings = describe({ text, spans: find(text, new Set(DEFAULT_KINDS), ['Acme']) });
	assert.deepEqual(
		findings.map(({ kind, name }) => [kind, name]),
		[
			['SECRET', 'GitHub token'],
			['EMAIL', 'email'],
			['HIDDEN', 'extra term'],
		],
	);
	for (const { value, start, end } of findings) assert.equal(text.slice(start, end), value);
});

test('the kinds are the ones of the site that need no language model', () => {
	const site = TYPE_INFO.filter(({ type }) => !['ORG', 'LOCATION', 'PRODUCT'].includes(type));
	assert.deepEqual(site.map(({ type }) => type).sort(), [...all].sort());
	const on = site.filter(({ defaultOn }) => defaultOn).map(({ type }) => type);
	assert.deepEqual(on.sort(), [...DEFAULT_KINDS].sort());
});

test('a long or hostile text does not block n8n', () => {
	const size = 100_000;
	const texts = {
		message: `${MESSAGE}\n`,
		words: 'lorem ipsum dolor ',
		digits: '1',
		spaced: '1 ',
		letters: 'a',
		capitals: 'A',
		names: 'Anna ',
		titled: 'Mr Anna Berg ',
		at: 'a@',
		dots: 'a.',
		dashes: 'a-',
		mail: 'a@a.a-',
		colons: 'a:',
		hex: 'ab:',
		equals: 'token=',
		quotes: 'password="',
		slashes: 'https://a:',
		key: '-----BEGIN PRIVATE KEY-----\n',
		jwt: 'eyJaaaaaaaa.',
		street: '1 Main ',
		rue: '1 rue de la ',
		calle: 'Calle de la A ',
		spaces: ' ',
		lines: '\n',
		commas: ', ',
		passport: 'passport ',
		cookie: '__Secure--',
		jwtDash: 'eyJ0000000-',
		openai: 'sk-a' + 'T3BlbkFJ',
		registry: '//a',
		brackets: ')',
		underscore: '_a',
	};
	const starts = { spaces: '1', lines: 'account', brackets: 'https://' };
	for (const [name, part] of Object.entries(texts)) {
		const text = (starts[name] ?? '') + part.repeat(Math.ceil(size / part.length));
		const start = performance.now();
		const result = one(text, { kinds: all });
		const time = performance.now() - start;
		assert.ok(time < 2000, `${name}: ${Math.round(time)} ms`);
		assert.equal(restore(result.text, result.map), text, name);
	}
});
