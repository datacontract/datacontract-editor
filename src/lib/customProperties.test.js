import { describe, expect, it } from 'vitest';
import { applyCustomPropertyUpdate } from './customProperties.js';

// ODCS CustomProperty fields the form does not edit: id, description, vendor.
const RETENTION_CLASS = {
	property: 'retentionClass',
	value: 'long',
	vendor: 'acme',
	id: 'retention-class',
	description: 'How long the data is kept.',
};

describe('applyCustomPropertyUpdate', () => {
	it('keeps vendor, id and description when the property value is edited', () => {
		const result = applyCustomPropertyUpdate([RETENTION_CLASS], 'retentionClass', 'short');

		expect(result).toEqual([
			{
				property: 'retentionClass',
				value: 'short',
				vendor: 'acme',
				id: 'retention-class',
				description: 'How long the data is kept.',
			},
		]);
	});

	it('round-trips the annotated entry through an edit of another property', () => {
		const current = [RETENTION_CLASS, { property: 'owner', value: 'data-team' }];

		const result = applyCustomPropertyUpdate(current, 'owner', 'analytics');

		expect(result).toEqual([RETENTION_CLASS, { property: 'owner', value: 'analytics' }]);
	});

	it('does not add empty vendor, id or description to an entry that never had them', () => {
		const result = applyCustomPropertyUpdate([{ property: 'owner', value: 'data-team' }], 'owner', 'analytics');

		expect(result).toEqual([{ property: 'owner', value: 'analytics' }]);
		expect(Object.keys(result[0])).toEqual(['property', 'value']);
	});

	it('creates a new entry with only property and value', () => {
		const result = applyCustomPropertyUpdate([], 'retentionClass', 'short');

		expect(result).toEqual([{ property: 'retentionClass', value: 'short' }]);
		expect(Object.keys(result[0])).toEqual(['property', 'value']);
	});

	it('removes the entry when the value is undefined', () => {
		const result = applyCustomPropertyUpdate([RETENTION_CLASS, { property: 'owner', value: 'data-team' }], 'retentionClass', undefined);

		expect(result).toEqual([{ property: 'owner', value: 'data-team' }]);
	});

	it('returns undefined when the last entry is removed', () => {
		expect(applyCustomPropertyUpdate([RETENTION_CLASS], 'retentionClass', undefined)).toBeUndefined();
	});

	it('reads the legacy object form into array entries', () => {
		const result = applyCustomPropertyUpdate({ owner: 'data-team' }, 'owner', 'analytics');

		expect(result).toEqual([{ property: 'owner', value: 'analytics' }]);
	});

	it('does not mutate the array or the entry it updates', () => {
		const current = [RETENTION_CLASS];

		applyCustomPropertyUpdate(current, 'retentionClass', 'short');

		expect(current).toEqual([RETENTION_CLASS]);
		expect(RETENTION_CLASS.value).toBe('long');
	});
});
