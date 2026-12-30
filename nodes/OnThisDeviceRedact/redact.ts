import { filterTypes, findListed, mergeSpans } from './engine/merge';
import { findPii } from './engine/pii-rules';
import { findSecrets } from './engine/secret-rules';
import { TYPE_BY_ID, type EntityType, type Span } from './engine/types';

export interface FoundText {
	text: string;
	/** Sorted, with no overlaps. */
	spans: Span[];
}

export type Counts = Record<string, number>;
/** From a label such as `[EMAIL_1]` to the value that it replaced. */
export type LabelMap = Record<string, string>;

const LABEL = /\[[A-Z]+(?:_[A-Z]+)*_\d+\]/g;

function kindOf(span: Span): string {
	return span.source === 'list' ? 'HIDDEN' : TYPE_BY_ID[span.type].tag.replaceAll(' ', '_');
}

/** The parts of a span that are outside all the others. */
function uncovered(span: Span, others: Span[]): Span[] {
	const parts: Span[] = [];
	let { start } = span;
	for (const other of others) {
		if (other.end <= start || other.start >= span.end) continue;
		if (other.start > start) parts.push({ ...span, start, end: other.start });
		start = other.end;
	}
	if (start < span.end) parts.push({ ...span, start });
	return parts;
}

export function find(text: string, kinds: ReadonlySet<EntityType>, terms: string[]): Span[] {
	// The other kinds go before the merge: a link that stays visible must not win over the email
	// address in it.
	const rules = [...findPii(text), ...findSecrets(text, { hosts: true })];
	const chosen = mergeSpans(text, filterTypes(rules, kinds));
	// The merge lets a term win over the email address that contains it, and the rest of the address
	// stays visible.
	const listed = findListed(text, terms).flatMap((span) => uncovered(span, chosen));
	return mergeSpans(text, [...chosen, ...listed]);
}

export function countKinds(spans: Span[]): Counts {
	const counts: Counts = {};
	for (const span of spans) counts[kindOf(span)] = (counts[kindOf(span)] ?? 0) + 1;
	return counts;
}

export function describe({ text, spans }: FoundText) {
	return spans.map((span) => ({
		kind: kindOf(span),
		name: span.source === 'list' ? 'extra term' : (span.label ?? TYPE_BY_ID[span.type].one),
		value: text.slice(span.start, span.end),
		start: span.start,
		end: span.end,
	}));
}

/**
 * Replaces the findings in all texts of one run. Equal values get the same label in each text, and
 * the map of a text has only the labels of that text.
 */
export function redact(inputs: FoundText[]): Array<{ text: string; map: LabelMap }> {
	// A label that a text already contains is not used again: Restore could not tell the two apart.
	const used = new Set(inputs.flatMap(({ text }) => text.match(LABEL) ?? []));
	const labels = new Map<string, string>();
	const last: Counts = {};

	const nextLabel = (kind: string): string => {
		last[kind] = (last[kind] ?? 0) + 1;
		const label = `[${kind}_${last[kind]}]`;
		return used.has(label) ? nextLabel(kind) : label;
	};
	const labelOf = (kind: string, value: string): string => {
		const label = labels.get(value) ?? nextLabel(kind);
		labels.set(value, label);
		return label;
	};

	return inputs.map(({ text, spans }) => {
		const map: LabelMap = {};
		let output = '';
		let at = 0;
		for (const span of spans) {
			const value = text.slice(span.start, span.end);
			const label = labelOf(kindOf(span), value);
			map[label] = value;
			output += text.slice(at, span.start) + label;
			at = span.end;
		}
		return { text: output + text.slice(at), map };
	});
}

export function restore(text: string, map: LabelMap): string {
	return text.replace(LABEL, (label) => (Object.hasOwn(map, label) ? map[label] : label));
}
