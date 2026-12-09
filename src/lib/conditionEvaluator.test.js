import { describe, it, expect, vi } from 'vitest';

// The evaluator imports the store, which feature-detects on window at module load.
vi.hoisted(() => {
	globalThis.window ??= {};
});

import { evaluateCondition } from './conditionEvaluator';

// Shape mirrors what the property drawer sees: `schema` is a list at the root,
// and the owning schema carries standard fields plus `{ property, value }` custom entries.
const yamlParts = {
	apiVersion: 'v3.0.2',
	description: { purpose: 'orders' },
	schema: [
		{
			name: 'orders',
			physicalType: 'table',
			customProperties: [{ property: 'retentionClass', value: 'long' }],
		},
	],
};

describe('condition Evaluator - property-level schema reference', () => {
	it("resolves schema.<field> against the property's own schema", () => {
		const context = { name: 'order_id', schema: yamlParts.schema[0] };
		expect(evaluateCondition("schema.physicalType == 'table'", yamlParts, context)).toBe(true);
	});

	it('resolves a custom property of the owning schema by name', () => {
		const context = { schema: yamlParts.schema[0] };
		expect(evaluateCondition("schema.retentionClass == 'long'", yamlParts, context)).toBe(true);
	});

	it('still resolves every other dotted path from the root', () => {
		expect(evaluateCondition("description.purpose == 'orders'", yamlParts, {})).toBe(true);
		expect(evaluateCondition("schema[0].physicalType == 'table'", yamlParts, {})).toBe(true);
	});

	it('leaves schema.<field> unresolved at root level when no schema context is given', () => {
		expect(evaluateCondition("schema.physicalType == 'table'", yamlParts, { name: 'x' })).toBe(false);
	});
});
