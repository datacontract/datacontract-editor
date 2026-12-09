import { describe, it, expect } from 'vitest';
import { schemaIndexFromPropertyPath } from './schemaPathBuilder';

describe('schemaIndexFromPropertyPath', () => {
	it('reads the schema index from a top-level property path', () => {
		expect(schemaIndexFromPropertyPath('schema[0].properties[3]')).toBe(0);
		expect(schemaIndexFromPropertyPath('schema[2].properties[0]')).toBe(2);
	});

	it('keeps the schema index for nested and items paths', () => {
		expect(schemaIndexFromPropertyPath('schema[1].properties[2].properties[0]')).toBe(1);
		expect(schemaIndexFromPropertyPath('schema[4].properties[1].items.properties[3]')).toBe(4);
	});

	it('returns null for paths that are not rooted at a schema', () => {
		expect(schemaIndexFromPropertyPath('logicalType')).toBeNull();
		expect(schemaIndexFromPropertyPath(undefined)).toBeNull();
	});
});
